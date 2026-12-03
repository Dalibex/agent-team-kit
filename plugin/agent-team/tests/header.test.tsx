import { expect } from 'claude-code/testing'
import { test } from './support'

import { clockParts } from '../hooks/clock'
import { LEAD_W, LEAF_H, LEAF_W, NATURAL_W, SLOT_H, SLOT_W, teamDrawing } from '../hooks/drawing'
import { setLanguage } from '../hooks/i18n'
import { SVG_SOURCE_MAX, crossFaded, EMPTY } from '../hooks/state'
import type { AgentRow, Team, Usage } from '../types'
import { boot, PANE, spawn, start } from './support'

setLanguage('es')

// a minute that starts on a whole minute, local time
const MINUTE = new Date(2026, 11, 3, 21, 55).getTime()
const USAGE: Usage = { at: 0, windows: [] }
const live = (agents: AgentRow[] = []): Team => ({ ...EMPTY, main: { ...EMPTY.main, status: 'working', since: MINUTE - 5000 }, agents })
const other = (id: string): AgentRow => ({
  id, type: 'Custom', role: 'other', description: 'job', prompt: '', startedAt: MINUTE - 1000, calls: 0, lastActiveAt: 0, status: 'running',
})
const usage = (at: number): Usage => ({
  at,
  windows: [
    { kind: 'five_hour', percent: 40 },
    { kind: 'seven_day', percent: 20 },
  ],
  context: { window: 200_000, tokens: 62_000, percent: 31 },
} as unknown as Usage)

test('the header is NATURAL_W wide whatever the slots, and draws the clock, the time over the date, in its top-right corner', () => {
  const four = teamDrawing(live(), MINUTE + 5000, USAGE)
  const six = teamDrawing(live([other('o1'), other('o2')]), MINUTE + 5000, USAGE)
  expect(six.slots.length).toBe(6)
  for (const d of [four, six]) {
    expect(d.header.width).toBe(NATURAL_W)
    expect(d.header.source).toContain(`viewBox="0 0 ${NATURAL_W} `)
  }
  expect(six.header.source).toBe(four.header.source)
  const { time, date } = clockParts(MINUTE)
  expect([time, date]).toEqual(['21:55', 'jue 3 dic'])
  // the time a size up, the date under it, both right-aligned in the top-right corner
  expect(four.header.source).toContain(`<text x="${NATURAL_W - 22}" y="30" text-anchor="end" font-size="18" font-weight="bold" fill="#c9c5e6">${time}</text>`)
  expect(four.header.source).toContain(`<text x="${NATURAL_W - 22}" y="44" text-anchor="end" font-size="11" fill="#8f8bb0">${date}</text>`)
  expect(four.header.alt).toContain(clockParts(MINUTE).alt)
  expect('clockCell' in four).toBe(false)
})

test('the gauges are 3 tiles across the full width, with no tile kept for the clock', () => {
  const header = teamDrawing(live(), MINUTE, usage(MINUTE)).header.source
  const tiles = header.match(/fill-opacity="0.025"/g) ?? []
  expect(tiles.length).toBe(3)
})

test('the minute turning redraws the header with the next minute, and nothing else changes', () => {
  const a = teamDrawing(live(), MINUTE + 5000, USAGE)
  const b = teamDrawing(live(), MINUTE + 5000 + 1000, USAGE)
  expect(b.header.source).toBe(a.header.source)
  const next = teamDrawing(live(), MINUTE + 60_000 + 500, USAGE)
  expect(next.header.source).not.toBe(a.header.source)
  expect(next.header.source).toContain('21:56')
  expect(next.lead.source).toBe(a.lead.source)
  expect(next.slots.map(s => s.source)).toEqual(a.slots.map(s => s.source))
})

/** The loops of a header drawn at `at`: their laps and their begins, in order. */
const loopsAt = (at: number): { dur: number; begin: number }[] =>
  [...teamDrawing(live(), at, USAGE).header.source.matchAll(/<animate(?:Transform)?[^>]*repeatCount="indefinite"[^>]*>/g)].map(m => ({
    dur: Number(/ dur="([\d.]+)s"/.exec(m[0])?.[1]),
    begin: Number(/ begin="(-?[\d.]+)s"/.exec(m[0])?.[1] ?? '0'),
  }))

test('the header loops are locked to the wall clock: the redraw as the next minute turns carries each loop on where it was', () => {
  const before = loopsAt(MINUTE + 5000)
  const after = loopsAt(MINUTE + 60_000 + 500)
  expect(before.length).toBeGreaterThan(0)
  expect(after.length).toBe(before.length)
  // a loop drawn at minute k with begin b is, 60 s later, at lap (60 - b) of its own: the next redraw begins it there
  before.forEach(({ dur, begin }, i) => {
    const gap = (((60 - begin + after[i]!.begin) % dur) + dur) % dur
    expect(Math.min(gap, dur - gap), `loop ${i}`).toBeLessThan(0.002)
  })
})

test('the header with the clock stays under the source limit alone; its cover on top may exceed it, and then the change is a hard cut', () => {
  const before = teamDrawing(live(), MINUTE - 1000, usage(MINUTE)).header
  const after = teamDrawing(live(), MINUTE + 1000, usage(MINUTE)).header
  const pic = (l: typeof before) => ({ source: l.source, alt: l.alt, width: l.width, height: l.height })
  expect(after.source.length).toBeLessThan(SVG_SOURCE_MAX)
  const faded = crossFaded(pic(after), pic(before), 0)
  expect(faded.length).toBeLessThanOrEqual(SVG_SOURCE_MAX)
  expect(faded === after.source || faded.includes('dx-cover')).toBe(true)

  // both branches pinned with controlled sizes: room for the cover, it cross-fades; none, it is the picture alone
  const doc = (pad: number) => ({
    source: `<svg xmlns="http://www.w3.org/2000/svg" id="drawing-x"><text>${'x'.repeat(pad)}</text></svg>`,
    alt: '',
    width: 1,
    height: 1,
  })
  const room = doc(1000)
  expect(crossFaded(room, doc(1000), 0)).toContain('dx-cover')
  const full = doc(SVG_SOURCE_MAX - 1000)
  expect(crossFaded(full, doc(SVG_SOURCE_MAX - 1000), 0)).toBe(full.source)
})

test('no wires are drawn; Claude leads one wrapping row with the slots, a size up from them', async ($, on) => {
  boot(on)
  await start($)
  await spawn($, 'o1', 'Custom', { description: 'one more' })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const svgs = await ui.findAll({ type: 'Svg' })
  const sources = svgs.map(svg => String(svg.props.source ?? ''))
  expect(sources.some(s => s.includes('id="drawing-wires"') || s.includes('id="drawing-clock"') || s.includes('id="drawing-spacer"'))).toBe(false)
  const [row] = await ui.findAll({ key: 'drawing-row' })
  expect(row?.props.flexWrap).toBe('wrap')
  expect(await ui.findAll({ key: 'drawing-slots-0' })).toHaveLength(0)
  // Claude at its full size, a little apart; every slot, the fifth too, in the same row at its smaller size
  const lead = svgs.filter(svg => String(svg.props.source).includes('id="drawing-claude"'))
  expect(lead.map(svg => [svg.props.width, svg.props.height])).toEqual([[LEAD_W, LEAF_H]])
  // the header is exactly as wide as Claude, its gap and four slots
  expect(NATURAL_W).toBe(LEAD_W + 4 * SLOT_W)
  expect(LEAD_W).toBeGreaterThan(LEAF_W)
  const slots = svgs.filter(svg => /id="drawing-(explorer|implementer|tester|reviewer|other-[^"]+)"/.test(String(svg.props.source)))
  expect(slots.length).toBeGreaterThanOrEqual(5)
  for (const svg of slots) expect([svg.props.width, svg.props.height]).toEqual([SLOT_W, SLOT_H])
  expect(SLOT_W).toBeLessThan(LEAF_W)
  // every image at its natural size
  for (const svg of svgs) expect(Number(svg.props.width)).toBeGreaterThan(0)
  expect(await ui.findAll({ type: 'Text', text: /viewport/ })).toHaveLength(0)
  await ui.unmount()
})
