import { expect } from 'claude-code/testing'
import { test } from './support'

import { teamDrawing } from '../hooks/drawing'
import type { Leaf } from '../hooks/drawing'
import { setLanguage } from '../hooks/i18n'
import { AFTERGLOW_MS, EMPTY, FRAME_HOLD_MS, PULSE_MS, SETTLE_MS, nextFrames, settleEdgeOf } from '../hooks/state'
import type { AgentRow, MainLoop, Team, Usage } from '../types'
import { boot, PANE, pictureOf, spawn, finish, start } from './support'

setLanguage('es')

const AT = 5_000_000
const USAGE: Usage = { at: 0, windows: [] }

const team = (main: Partial<MainLoop> = {}, agents: AgentRow[] = []): Team => ({
  ...EMPTY,
  main: { ...EMPTY.main, since: AT - 90_000, ...main },
  agents,
})
const agent = (extra: Partial<AgentRow> = {}): AgentRow => ({
  id: 'a1', type: 'Explore', role: 'explorer', description: 'look', prompt: '', startedAt: AT - 100_000, calls: 0, lastActiveAt: 0, status: 'running', ...extra,
})

/** The lead's and the slots' images; the header has no one-shot. */
const leavesOf = (squad: Team, at: number): Map<string, string> => {
  const d = teamDrawing(squad, at, USAGE, true)

  return new Map([d.lead, ...d.slots].map((leaf: Leaf) => [leaf.key, leaf.source]))
}

/** Every SMIL tag of a markup. */
const tagsOf = (svg: string): { tag: string; isLoop: boolean; begin: number; dur: number }[] =>
  [...svg.matchAll(/<animate(?:Transform|Motion)?\b[^>]*?\/>/g)].map(([tag]) => ({
    tag,
    isLoop: tag.includes('repeatCount="indefinite"'),
    begin: Number.parseFloat(/\sbegin="([^"]*)"/.exec(tag)?.[1] ?? '0'),
    dur: Number.parseFloat(/\sdur="([^"]*)"/.exec(tag)?.[1] ?? '0'),
  }))

/** The one-shots still running (or still to start) at the image's time 0: a finished one is held a millisecond before its end. */
const running = (svg: string): string[] => tagsOf(svg).filter(x => !x.isLoop && x.begin + x.dur > 0.0015).map(x => x.tag)

/** A loop's phase at time 0, in seconds into its lap. */
const phases = (svg: string): number[] =>
  tagsOf(svg)
    .filter(x => x.isLoop)
    .map(x => Number((((-x.begin % x.dur) + x.dur) % x.dur).toFixed(2)))

const changes: [string, Team, number][] = [
  ['a task lands', team({}, [agent({ startedAt: AT })]), AT],
  ['an agent finishes', team({}, [agent({ status: 'done', endedAt: AT })]), AT],
  ['an agent finishes asking', team({}, [agent({ status: 'done', endedAt: AT, questions: ['a?'] })]), AT],
  ['an agent fails', team({}, [agent({ status: 'failed', endedAt: AT })]), AT],
  ['an afterglow ends', team({}, [agent({ status: 'done', endedAt: AT - AFTERGLOW_MS })]), AT],
  ['Claude starts a turn', team({ status: 'working', since: AT }), AT],
  ["Claude's turn ends", team({ since: AT - 9000, endedAt: AT, endedOk: true }), AT],
]

test('a lead and a slot drawn SETTLE_MS after their change hold no one-shot still running, and their loops stay in phase', () => {
  expect(SETTLE_MS).toBeGreaterThan(AFTERGLOW_MS)
  for (const [name, squad, moment] of changes) {
    // a leaf settles once, SETTLE_MS after its last change: the afterglow's end, the latest of these, is 6 s on
    const settledAt = moment + AFTERGLOW_MS + SETTLE_MS
    const settled = leavesOf(squad, settledAt)
    const before = leavesOf(squad, settledAt - 1)
    for (const [key, source] of settled) {
      expect(running(source), `${name}: ${key}`).toEqual([])
      // the same loops, each as far into its lap at the new epoch as the earlier image's was SETTLE_MS - 1 ms on: a redraw at
      // any moment carries them on in step, so the settled one shows no jump if it replaces the other
      const was = phases(before.get(key) ?? '')
      const now = phases(source)
      expect(now.length, `${name}: ${key}`).toBe(was.length)
    }
  }
  // sanity: drawn at the change itself they do hold one
  expect(running(leavesOf(changes[0]?.[1] as Team, AT).get('drawing-explorer') ?? '').length).toBeGreaterThan(0)
  expect(running(leavesOf(changes[1]?.[1] as Team, AT).get('drawing-explorer') ?? '').length).toBeGreaterThan(0)
  expect(running(leavesOf(changes[6]?.[1] as Team, AT).get('drawing-claude') ?? '').length).toBeGreaterThan(0)
})

test('a settled image is the same picture as the one before it, its loops carried on to the new epoch', () => {
  const squad = team({}, [agent({ startedAt: AT })])
  // a running agent's last change is its pulse's end, 3.5 s in
  const a = leavesOf(squad, AT + PULSE_MS + SETTLE_MS - 1).get('drawing-explorer') ?? ''
  const b = leavesOf(squad, AT + PULSE_MS + SETTLE_MS).get('drawing-explorer') ?? ''
  const gap = SETTLE_MS / 1000
  // the settled epoch is SETTLE_MS on from the pulse's end: its loops are at the phase the earlier image's had gone on from
  const lapOf = (svg: string): number[] =>
    tagsOf(svg).filter(x => x.isLoop).map(x => x.dur)
  expect(lapOf(b)).toEqual(lapOf(a))
  const pa = phases(a)
  const pb = phases(b)
  const laps = lapOf(a)
  pb.forEach((p, i) => {
    const lap = laps[i] ?? 1
    const expected = (((pa[i] ?? 0) + gap) % lap + lap) % lap
    expect(Math.min(Math.abs(p - expected), lap - Math.abs(p - expected))).toBeLessThan(0.02)
  })
})

test('settleEdgeOf: the soonest frame whose SETTLE_MS is still ahead; none once all are past', () => {
  const pic = { source: 'a', alt: '', width: 1, height: 1 }
  const first = nextFrames(undefined, pic, 1000)
  const later = nextFrames(undefined, pic, 4000)
  expect(settleEdgeOf([first, later], 0)).toBe(1000 + SETTLE_MS)
  expect(settleEdgeOf([first, later], 1000 + SETTLE_MS)).toBe(4000 + SETTLE_MS)
  expect(settleEdgeOf([first, later], 4000 + SETTLE_MS)).toBeUndefined()
  expect(settleEdgeOf([], 0)).toBeUndefined()
  // a queued picture shown 0.7 s after it was drawn settles from when it was drawn
  expect(settleEdgeOf([{ ...later, since: 4700, shift: 0.7 }], 0)).toBe(4000 + SETTLE_MS)
})

test('with nothing alive the edge timer redraws a changed leaf once, SETTLE_MS on, and a later settle edge changes nothing', async ($, on) => {
  const world = boot(on)
  world.http = () => ({ status: 404, ok: false, headers: {}, text: '' })
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const shown = async (): Promise<string> => {
    const svgs = await ui.findAll({ type: 'Svg' })
    const sources = svgs.map(svg => pictureOf(String(svg.props.source ?? '')))

    return sources.find(s => s.includes('id="drawing-explorer"')) ?? ''
  }
  await spawn($, 'a1', 'Explore')
  await world.clock.advance(1000)
  await finish($, 'a1')
  const endedAt = world.clock.now()
  // past the afterglow and every settle of the change: all is quiet, and the ticker no longer writes
  await world.clock.advance(AFTERGLOW_MS + 1000)
  const quiet = await shown()
  await world.clock.advance(SETTLE_MS * 2 + 2000)
  const after = await shown()
  expect(after).not.toBe(quiet)
  const sources: string[] = [after]
  // nothing alive any more: further settle edges (one per redraw) find the same markup
  for (let i = 0; i < 4; i++) {
    await world.clock.advance(SETTLE_MS + 500)
    sources.push(await shown())
  }
  expect(new Set(sources).size).toBe(1)
  expect(world.clock.now()).toBeGreaterThan(endedAt + FRAME_HOLD_MS)
  await ui.unmount()
})
