import { expect } from 'claude-code/testing'
import { test } from './support'
import type { Engine } from 'claude-code/testing'

import { FRAME_FADE_MS, FRAME_HOLD_MS, holdEndOf, nextFrames, shiftedSmil, SVG_SOURCE_MAX } from '../hooks/state'
import type { Picture } from '../hooks/state'
import { frameKeys, framesOf } from '../hooks/actions'
import { boot, PANE, start } from './support'
import type { World } from './support'

const HOUR = 60 * 60 * 1000

/** A drawn element as `ui.drawn()` hands it. */
type Drawn = { type: string; props?: Record<string, unknown>; hover?: Record<string, unknown>; children?: unknown[] }

const elementsOf = (nodes: unknown[] | undefined): Drawn[] =>
  (nodes ?? []).filter((n): n is Drawn => typeof n === 'object' && n !== null && 'type' in n)

/** Every Svg of the tree with its ancestors, outermost first. */
const svgPaths = (root: Drawn): { svg: Drawn; path: Drawn[] }[] => {
  const found: { svg: Drawn; path: Drawn[] }[] = []
  const walk = (node: Drawn, path: Drawn[]): void => {
    if (node.type === 'Svg') found.push({ svg: node, path })
    for (const child of elementsOf(node.children)) walk(child, [...path, node])
  }
  walk(root, [])

  return found
}

/** A hover card: a placed Box hidden until the pointer is over its anchor. */
const isHoverCard = (node: Drawn): boolean =>
  node.type === 'Box' && node.props?.position === 'absolute' && node.props?.display === 'none' && node.hover?.display === 'flex'

const keyOf = (node: Drawn): unknown => node.props?.key

/** The keyed Boxes a hover card hangs from: each card's nearest keyed Box ancestor. */
const anchorsOf = (root: Drawn): Set<Drawn> => {
  const anchors = new Set<Drawn>()
  const walk = (node: Drawn, path: Drawn[]): void => {
    if (isHoverCard(node)) {
      const anchor = [...path].reverse().find(a => a.type === 'Box' && typeof keyOf(a) === 'string')
      if (anchor !== undefined) anchors.add(anchor)
    }
    for (const child of elementsOf(node.children)) walk(child, [...path, node])
  }
  walk(root, [])

  return anchors
}

const findKeyed = (root: Drawn, key: string): Drawn | undefined => {
  if (keyOf(root) === key) return root
  for (const child of elementsOf(root.children)) {
    const hit = findKeyed(child, key)
    if (hit !== undefined) return hit
  }

  return undefined
}

const drawnPane = async ($: Engine): Promise<Drawn> => {
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const tree = (await ui.drawn()) as unknown as Drawn
  await ui.unmount()

  return tree
}

/** A five-hour reading at `percent`: it changes the header's markup. */
const measure = (world: World, $: Engine, percent: number): Promise<unknown> =>
  $.session.measure({
    context: { window: 200_000, tokens: 62_000, percent: 31 },
    rateLimits: [{ kind: 'five_hour', percentUsed: percent, resetsAt: new Date(world.clock.now() + 2 * HOUR).toISOString() }],
    changed: ['rateLimits', 'context'],
  } as never)

/** The frames of a leaf's stack, each slot Box with its one Svg. */
const slotsOf = (stack: Drawn | undefined): Drawn[] => elementsOf(stack?.children)
const sourceIn = (slot: Drawn | undefined): string => String(elementsOf(slot?.children)[0]?.props?.source ?? '')

const picture = (source: string): Picture => ({ source, alt: 'a', width: 10, height: 10 })

test('a changed leaf holds its last frame on top, at the same depth as the new one, then draws it away as the hold ends', async ($, on) => {
  const world = boot(on)
  const nowWrites: number[] = []
  on('state.set', (_$, e, next) => {
    const at = e as { plugin?: string; key?: string }
    if (at.plugin === 'agent-team' && at.key === 'now') nowWrites.push(world.clock.now())

    return next(e)
  })
  await start($)
  await measure(world, $, 40)
  await drawnPane($)
  // a hold left from before is drawn away: the header shows one frame
  await world.clock.advance(FRAME_HOLD_MS + 100)
  const before = await drawnPane($)
  expect(slotsOf(findKeyed(before, 'drawing-header-stack'))).toHaveLength(1)
  const oldSource = sourceIn(findKeyed(before, 'drawing-header-shown'))
  expect(oldSource).toContain('id="drawing-header"')

  await measure(world, $, 97)
  const changedAt = world.clock.now()
  const during = await drawnPane($)
  const stack = findKeyed(during, 'drawing-header-stack')
  const [shown, previous] = slotsOf(stack)
  expect(slotsOf(stack)).toHaveLength(2)
  // the new frame in the flow, the last one after it and placed over it
  expect(keyOf(shown as Drawn)).toBe('drawing-header-shown')
  expect(keyOf(previous as Drawn)).toBe('drawing-header-previous')
  expect(sourceIn(shown)).not.toBe(oldSource)
  expect(sourceIn(previous)).toBe(oldSource)
  // the new frame draws the old picture over its own, to fade it off once the hold is over
  expect(sourceIn(shown)).toContain('<g class="dx-cover" pointer-events="none">')
  expect(shown?.props?.position).toBeUndefined()
  expect(previous?.props).toMatchObject({ position: 'absolute', top: 0, left: 0 })
  // both frames sit at the same depth under the same tags, so the old frame is kept as the one on top
  const header = svgPaths(during).filter(({ svg }) => String(svg.props?.source).includes('id="drawing-header"'))
  expect(header).toHaveLength(2)
  expect(header.every(({ svg }) => svg.props?.isInteractive === true)).toBe(true)
  expect(header[0]?.path.map(n => n.type)).toEqual(header[1]?.path.map(n => n.type))

  // at rest, the edge timer redraws the pane as the hold ends, and the old frame is gone
  await world.clock.advance(FRAME_HOLD_MS + 50)
  expect(nowWrites.some(at => at >= changedAt + FRAME_HOLD_MS && at < changedAt + FRAME_HOLD_MS + 50)).toBe(true)
  const after = await drawnPane($)
  const settled = slotsOf(findKeyed(after, 'drawing-header-stack'))
  expect(settled).toHaveLength(1)
  expect(sourceIn(settled[0])).toBe(sourceIn(shown))
})

test('every frame of the drawing has the same depth as its leaf’s other frame and no keyed ancestor a hover card hangs from', async ($, on) => {
  const world = boot(on)
  await start($)
  await measure(world, $, 50)
  const tree = await drawnPane($)
  const anchors = anchorsOf(tree)
  const frames = svgPaths(tree).filter(({ svg }) => svg.props?.isInteractive === true)
  expect(frames.length).toBeGreaterThanOrEqual(6)
  for (const { svg, path } of frames) {
    expect(path.some(a => anchors.has(a)), String(svg.props?.alt)).toBe(false)
    // pane, stack, slot, frame: the frame's slot and stack are its two nearest ancestors
    expect(String(keyOf(path.at(-2) as Drawn))).toMatch(/-stack$/)
    expect(String(keyOf(path.at(-1) as Drawn))).toMatch(/-(shown|previous)$/)
  }
  // the header's tip is still there, on its own layer over the header
  const tipLayer = findKeyed(tree, 'drawing-tip')
  expect(tipLayer?.props).toMatchObject({ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 })
  expect(anchors.has(tipLayer as Drawn)).toBe(true)
  expect(elementsOf(tipLayer?.children).some(isHoverCard)).toBe(true)
  expect(anchors.has(findKeyed(tree, 'drawing-top') as Drawn)).toBe(false)
})

test('nextFrames: a change holds the last picture, a change during a hold is queued for its end, a return to the shown one clears the queue', () => {
  const a = picture('a')
  const b = picture('b')
  const c = picture('c')
  const first = nextFrames(undefined, a, 0)
  expect(first).toEqual({ shown: a, since: 0 })
  expect(nextFrames(first, a, 5000)).toBe(first)

  const toB = nextFrames(first, b, 100)
  expect(toB).toEqual({ shown: b, previous: a, previousSince: 0, since: 100 })
  expect(nextFrames(toB, b, 100 + FRAME_HOLD_MS - 1)).toBe(toB)
  expect(nextFrames(toB, b, 100 + FRAME_HOLD_MS)).toEqual({ shown: b, since: 100 })
  // a change while a is still on top: queued, the frames as they are
  expect(nextFrames(toB, c, 300)).toEqual({ ...toB, queued: c, queuedAt: 300 })
  // past the hold, the picture shown is the one held
  expect(nextFrames(toB, c, 100 + FRAME_HOLD_MS)).toEqual({ shown: c, previous: b, previousSince: 100, since: 100 + FRAME_HOLD_MS })
  // a new alt or size is a new frame too
  expect(nextFrames(first, { ...a, alt: 'other' }, 100).previous).toEqual(a)
  expect(nextFrames(first, { ...a, width: 11 }, 100).previous).toEqual(a)

  expect(holdEndOf([first])).toBeUndefined()
  expect(holdEndOf([first, toB, nextFrames(toB, c, 300)])).toBe(100 + FRAME_HOLD_MS)
})

// ------------------------------------------------------------ the cross-fade inside a changed frame

/** A leaf's picture: a clip path, a loop of `lap` seconds and a one-shot of 1.5 s, after `body`. */
const leafPicture = (body: string, lap = 2): Picture =>
  picture(
    `<svg xmlns="http://www.w3.org/2000/svg" id="drawing-x" viewBox="0 0 10 10" width="10" height="10"><defs><clipPath id="dx-coat"><rect x="1" y="1" width="5" height="5"/></clipPath></defs>` +
      `<g clip-path="url(#dx-coat)">${body}<animate attributeName="opacity" values="1;0.5;1" dur="${lap}s" repeatCount="indefinite"/></g>` +
      `<rect><animate attributeName="opacity" values="0;0;1" keyTimes="0;0.6;1" dur="1.5s" begin="0s" fill="freeze"/></rect></svg>`,
  )

/** The cover layer of a frame's source, or undefined when it has none. */
const coverIn = (source: string | undefined): string | undefined => {
  const at = source?.indexOf('<g class="dx-cover" pointer-events="none">') ?? -1

  return source === undefined || at < 0 ? undefined : source.slice(at, source.lastIndexOf('</svg>'))
}

/** The begins of a markup's SMIL tags, in order, in seconds. */
const beginsOf = (markup: string): number[] =>
  [...markup.matchAll(/<animate[^>]*?\/>/g)].map(([tag]) => Number.parseFloat(/\sbegin="([^"]*)"/.exec(tag)?.[1] ?? '0'))

test('a change draws the new picture with the last one over it, held for the hold, then faded off', () => {
  const a = leafPicture('<rect id="pa"/>')
  const b = leafPicture('<rect id="pb"/>')
  const toB = nextFrames(nextFrames(undefined, a, 0), b, 700)
  // the raw pictures are kept: the frame on top is a, and b is what the leaf shows
  expect(toB.shown).toEqual(b)
  expect(toB.previous).toEqual(a)
  expect(toB.previousDrawn).toBeUndefined()
  const drawn = toB.drawn ?? ''
  expect(drawn.startsWith(b.source.slice(0, -'</svg>'.length))).toBe(true)
  expect(drawn.endsWith('</svg>')).toBe(true)
  // a's inner markup, its outer svg stripped and its ids moved aside, so b's clip path and key stay b's own
  const cover = coverIn(drawn) ?? ''
  expect(cover).toContain('<rect id="pa-cover"/>')
  expect(cover).toContain('clip-path="url(#dx-coat-cover)"')
  expect(cover).not.toContain('<svg')
  expect(drawn.match(/id="drawing-x"/g)).toHaveLength(1)
  expect(drawn.match(/id="dx-coat"/g)).toHaveLength(1)
  // opaque for the hold from the frame's load, then faded to nothing over FRAME_FADE_MS
  const fade = /<animate attributeName="opacity" values="1;1;0" keyTimes="([^"]+)"[^>]*dur="([^"]+)s" fill="freeze"\/><\/g>$/.exec(cover)
  expect(fade).not.toBeNull()
  expect(Number(fade?.[2])).toBe((FRAME_HOLD_MS + FRAME_FADE_MS) / 1000)
  expect(Number(fade?.[1]?.split(';')[1])).toBe(Number((FRAME_HOLD_MS / (FRAME_HOLD_MS + FRAME_FADE_MS)).toFixed(3)))
})

test('the picture drawn over a changed frame is in phase with the frame on top: loops on in their lap, a finished one-shot held at its end', () => {
  const a = leafPicture('<rect id="pa"/>')
  const b = leafPicture('<rect id="pb"/>')
  // a was shown at 0; at 700 ms its loop is 0.7 s into its lap and its one-shot 0.7 s in
  const toB = nextFrames(nextFrames(undefined, a, 0), b, 700)
  expect(beginsOf(coverIn(toB.drawn) ?? '').slice(0, 2)).toEqual([-0.7, -0.7])
  // b on, then c at 3000 ms: b was first shown at 700, so it is 2.3 s on; its 2 s loop is 0.3 s into a lap, its 1.5 s one-shot finished
  const settled = nextFrames(toB, b, 700 + FRAME_HOLD_MS)
  const c = leafPicture('<rect id="pc"/>')
  const toC = nextFrames(settled, c, 3000)
  expect(beginsOf(coverIn(toC.drawn) ?? '').slice(0, 2)).toEqual([-0.3, -1.499])
  // a change while a is still held waits for the hold's end, then covers b, the frame on top, since 700
  const early = nextFrames(toB, c, 1200)
  expect(early).toEqual({ ...toB, queued: c, queuedAt: 1200 })
  const promoted = nextFrames(early, c, 700 + FRAME_HOLD_MS)
  expect(promoted.previous).toEqual(b)
  expect(promoted.previousSince).toBe(700)
  expect(coverIn(promoted.drawn)).toContain('<rect id="pb-cover"/>')
  expect(beginsOf(coverIn(promoted.drawn) ?? '').slice(0, 2)).toEqual([-1, -1])
})

test('a cross-fade stays the frame’s source until the next change, compares by raw pictures, and never nests', () => {
  const a = leafPicture('<rect id="pa"/>')
  const b = leafPicture('<rect id="pb"/>')
  const toB = nextFrames(nextFrames(undefined, a, 0), b, 700)
  // the same raw picture again, during the hold and after it: the cross-fade is kept
  expect(nextFrames(toB, b, 900)).toBe(toB)
  const settled = nextFrames(toB, b, 700 + FRAME_HOLD_MS)
  expect(settled).toEqual({ shown: b, since: 700, drawn: toB.drawn })
  expect(nextFrames(settled, b, 60_000)).toBe(settled)
  // the next change covers with b as it was drawn (the frame the desktop keeps on top) and draws b's raw markup inside c
  const c = leafPicture('<rect id="pc"/>')
  const toC = nextFrames(settled, c, 3000)
  expect(toC.previous).toEqual(b)
  expect(toC.previousDrawn).toBe(toB.drawn)
  expect(toC.drawn?.match(/class="dx-cover"/g)).toHaveLength(1)
  expect(toC.drawn).not.toContain('pa-cover')
  expect(toC.drawn).toContain('<rect id="pb-cover"/>')
  expect(toC.drawn).not.toContain('-cover-cover')
})

test('a change during a hold is queued and shown, with a hold of its own, as the hold ends', () => {
  const a = picture('a')
  const b = picture('b')
  const c = picture('c')
  const toB = nextFrames(nextFrames(undefined, a, 0), b, 100)
  const queued = nextFrames(toB, c, 400)
  expect(queued).toEqual({ ...toB, queued: c, queuedAt: 400 })
  // the same queued picture again changes nothing
  expect(nextFrames(queued, c, 500)).toBe(queued)
  // the hold's end promotes it: b, shown since 100, is covered, and a new hold starts
  const end = 100 + FRAME_HOLD_MS
  const promoted = nextFrames(queued, c, end)
  expect(promoted).toEqual({ shown: c, previous: b, previousSince: 100, since: end, shift: 0.7 })
  expect(holdEndOf([promoted])).toBe(end + FRAME_HOLD_MS)
  // the pane's edge redraw passes the latest picture, so a promoted change does not flip back
  expect(nextFrames(queued, queued.queued ?? queued.shown, end)).toEqual(promoted)
  expect(nextFrames(promoted, promoted.queued ?? promoted.shown, end + FRAME_HOLD_MS)).toEqual({ shown: c, since: end, shift: 0.7 })
})

test('three changes during one hold: only the last is promoted', () => {
  const [a, b, c, d, e] = ['a', 'b', 'c', 'd', 'e'].map(picture) as [Picture, Picture, Picture, Picture, Picture]
  const toB = nextFrames(nextFrames(undefined, a, 0), b, 0)
  const last = nextFrames(nextFrames(nextFrames(toB, c, 100), d, 200), e, 300)
  expect(last.queued).toEqual(e)
  expect(last.shown).toEqual(b)
  expect(nextFrames(last, e, FRAME_HOLD_MS)).toEqual({ shown: e, previous: b, previousSince: 0, since: FRAME_HOLD_MS, shift: 0.7 })
})

test('a change back to the shown picture during a hold clears the queue; one back to the picture on top is queued like any other', () => {
  const a = picture('a')
  const b = picture('b')
  const c = picture('c')
  const toB = nextFrames(nextFrames(undefined, a, 0), b, 0)
  const queued = nextFrames(toB, c, 100)
  expect(nextFrames(queued, b, 200)).toEqual(toB)
  expect(nextFrames(queued, b, 200).queued).toBeUndefined()
  expect(nextFrames(toB, a, 300)).toEqual({ ...toB, queued: a, queuedAt: 300 })
  // a picture that came after the queued one, past the hold: the queued one is shown, the newer one waits behind it
  const behind = nextFrames(queued, b, FRAME_HOLD_MS)
  expect(behind).toEqual({ shown: c, previous: b, previousSince: 0, since: FRAME_HOLD_MS, shift: 0.9, queued: b, queuedAt: FRAME_HOLD_MS })
})

test('a cross-fade that would pass the Svg source limit falls back to the new picture alone, still held under the last one', () => {
  const a = leafPicture(`<text>${'x'.repeat(SVG_SOURCE_MAX - 400)}</text>`)
  const b = leafPicture('<rect id="pb"/>')
  const toB = nextFrames(nextFrames(undefined, a, 0), b, 700)
  expect(toB.drawn).toBeUndefined()
  expect(toB.previous).toEqual(a)
  // under the limit, the same pair cross-fades
  const small = leafPicture(`<text>${'x'.repeat(1000)}</text>`)
  expect((nextFrames(nextFrames(undefined, small, 0), b, 700).drawn ?? '').length).toBeLessThanOrEqual(SVG_SOURCE_MAX)
  expect(nextFrames(nextFrames(undefined, small, 0), b, 700).drawn).toContain('class="dx-cover"')
})

test('shiftedSmil carries loops on in their lap and one-shots further in, a finished one held a millisecond before its end', () => {
  const markup =
    '<animate attributeName="opacity" values="0;1" dur="2s" begin="-0.5s" repeatCount="indefinite"/>' +
    '<animateTransform attributeName="transform" type="translate" values="0 0;1 1" dur="1.9s" begin="-0.4s" fill="freeze"/>' +
    '<animate attributeName="opacity" values="1;0" dur="0.9s" fill="freeze"/>'
  expect(shiftedSmil(markup, 0)).toBe(markup)
  expect(beginsOf(shiftedSmil(markup, 0.5))).toEqual([-1, -0.9, -0.5])
  expect(beginsOf(shiftedSmil(markup, 3))).toEqual([-1.5, -1.899, -0.899])
})

// ------------------------------------------------------------ queued phase, tooltips, pruning, motion off

test('a queued picture, shown as the hold ends, is carried on by the wait: its SMIL is in step with the cover, not behind it', () => {
  const a = leafPicture('<rect id="pa"/>')
  const b = leafPicture('<rect id="pb"/>')
  const c = leafPicture('<rect id="pc"/>')
  const toB = nextFrames(nextFrames(undefined, a, 0), b, 100)
  // c came 0.3 s into the hold and waits for its end, 0.7 s more
  const queued = nextFrames(toB, c, 400)
  expect(queued.queuedAt).toBe(400)
  const promoted = nextFrames(queued, c, 100 + FRAME_HOLD_MS)
  expect(promoted.shown).toEqual(c)
  expect(promoted.queuedAt).toBeUndefined()
  const own = (promoted.drawn ?? '').slice(0, (promoted.drawn ?? '').indexOf('<g class="dx-cover"'))
  // the loop and the one-shot are each 0.7 s in
  expect(beginsOf(own)).toEqual([-0.7, -0.7])
  // a change that is not queued is not shifted
  const direct = nextFrames(nextFrames(undefined, a, 0), b, 5000)
  expect(beginsOf((direct.drawn ?? '').slice(0, (direct.drawn ?? '').indexOf('<g class="dx-cover"')))).toEqual([0, 0])
})

test('the cover of a changed frame has no tooltip and takes no pointer; the new picture keeps its own', () => {
  const a = leafPicture('<title>old tip</title><rect id="pa"/>')
  const b = leafPicture('<title>new tip</title><rect id="pb"/>')
  const drawn = nextFrames(nextFrames(undefined, a, 0), b, 100).drawn ?? ''
  const cover = coverIn(drawn) ?? ''
  expect(cover.startsWith('<g class="dx-cover" pointer-events="none">')).toBe(true)
  expect(cover).not.toContain('<title>')
  expect(drawn).toContain('<title>new tip</title>')
  expect(drawn).not.toContain('old tip')
})

test('the frames of leaves no longer drawn are dropped as the next render begins; those still drawn keep their hold', () => {
  const pic = (id: string): Picture => picture(`<svg xmlns="http://www.w3.org/2000/svg" id="${id}"></svg>`)
  framesOf('prune-a', pic('a1'), 0)
  framesOf('prune-gone', pic('g1'), 0)
  // the next render draws only prune-a, which changes and is held
  framesOf('prune-a', pic('a2'), 100)
  expect(frameKeys()).toContain('prune-gone')
  // the one after that begins: the last render's leaves are the ones kept
  const held = framesOf('prune-a', pic('a2'), 200)
  expect(frameKeys()).not.toContain('prune-gone')
  expect(held.previous).toEqual(pic('a1'))
  expect(frameKeys()).toContain('prune-a')
})

test('with motion off a change keeps the old frame on top for the hold but draws no cross-fade', () => {
  const a = leafPicture('<rect id="pa"/>')
  const b = leafPicture('<rect id="pb"/>')
  const c = leafPicture('<rect id="pc"/>')
  const toB = nextFrames(nextFrames(undefined, a, 0, false), b, 100, false)
  expect(toB.previous).toEqual(a)
  expect(toB.drawn).toBeUndefined()
  expect(holdEndOf([toB])).toBe(100 + FRAME_HOLD_MS)
  const queued = nextFrames(toB, c, 300, false)
  const promoted = nextFrames(queued, c, 100 + FRAME_HOLD_MS, false)
  expect(promoted.shown).toEqual(c)
  expect(promoted.previous).toEqual(b)
  expect(promoted.drawn).toBeUndefined()
  // with motion on the same change draws one
  expect(nextFrames(nextFrames(undefined, a, 0), b, 100).drawn).toContain('dx-cover')
})

test('a queued picture keeps its shift: the next change covers it in step with the frame that was on top', () => {
  const a = leafPicture('<rect id="pa"/>')
  const b = leafPicture('<rect id="pb"/>')
  const c = leafPicture('<rect id="pc"/>')
  const d = leafPicture('<rect id="pd"/>')
  const toB = nextFrames(nextFrames(undefined, a, 0), b, 100)
  const promoted = nextFrames(nextFrames(toB, c, 400), c, 1100)
  expect(promoted.shift).toBe(0.7)
  // c's frame loaded at 1100 with its SMIL 0.7 s in; at 3000 it is 1.9 + 0.7 = 2.6 s in: its 2 s loop 0.6 into a lap, its 1.5 s one-shot done
  const toD = nextFrames(promoted, d, 3000)
  expect(beginsOf(coverIn(toD.drawn) ?? '').slice(0, 2)).toEqual([-0.6, -1.499])
  expect(toD.shift).toBeUndefined()
})
