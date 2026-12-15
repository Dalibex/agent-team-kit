import type { On } from 'claude-code'
import { expect } from 'claude-code/testing'
import { test } from './support'

import { FLIGHT_S, LANDING_S, figure, frozen, teamDrawing, transitionSeconds } from '../hooks/drawing'
import type { Leaf, Pose } from '../hooks/drawing'
import { setLanguage } from '../hooks/i18n'
import {
  REST_KEY,
  AFTERGLOW_MS,
  EMPTY,
  FRAME_HOLD_MS,
  MAIN_END_MS,
  edgeToArm,
  nextEdgeOf,
  READ_LIMIT,
  PULSE_MS,
  SHELL_DONE_MS,
  SETTLE_MS,
  SHELL_MS,
  stampTool,
} from '../hooks/state'
import type { AgentRow, MainLoop, Role, ShellTask, Team, Usage } from '../types'
import { AGENT_TEAM_COMMAND, boot, drawingLeaves, spawn, start } from './support'
import { clockParts } from '../hooks/clock'
import { LOOK } from '../hooks/look'

setLanguage('es')

const AT = 1_000_000
const USAGE: Usage = { at: 0, windows: [] }
const ROLES: Role[] = ['main', 'explorer', 'implementer', 'tester', 'reviewer', 'other']

const animations = (svg: string): number => (svg.match(/<animate(?:Transform|Motion)? /g) ?? []).length

const team = (main: Partial<MainLoop> = {}, agents: AgentRow[] = [], extra: Partial<Team> = {}): Team => ({
  ...EMPTY,
  main: { ...EMPTY.main, since: AT - 5000, ...main },
  agents,
  ...extra,
})
const agent = (extra: Partial<AgentRow> = {}): AgentRow => ({
  id: 'a1', type: 'Explore', role: 'explorer', description: 'look', prompt: '', startedAt: AT - 100_000, calls: 0, lastActiveAt: 0, status: 'running', ...extra,
})
const shell = (extra: Partial<ShellTask> = {}): ShellTask => ({
  id: 's1', tool: 'Bash', description: 'build', command: 'make', startedAt: AT - 1000, diag: '', ...extra,
}) as ShellTask

const leaves = (squad: Team, at = AT, isMotionOn = true): Map<string, string> => {
  const d = teamDrawing(squad, at, USAGE, isMotionOn)

  return new Map([d.header, d.lead, ...d.slots].map((leaf: Leaf) => [leaf.key, leaf.source]))
}

/** Every SMIL tag of a markup, with its attributes. */
const tags = (svg: string): { values: string[]; dur: number; begin: number; isLoop: boolean; what: string }[] =>
  [...svg.matchAll(/<animate(?:Transform|Motion)?\b([^>]*?)\/>/g)].map(([, attrs = '']) => {
    const attr = (name: string): string | undefined => new RegExp(`\\b${name}="([^"]*)"`).exec(attrs)?.[1]

    return {
      values: (attr('values') ?? '').split(';'),
      dur: Number.parseFloat(attr('dur') ?? '0'),
      begin: Number.parseFloat(attr('begin') ?? '0'),
      isLoop: attrs.includes('repeatCount="indefinite"'),
      what: `${attr('attributeName') ?? ''}|${attr('type') ?? ''}`,
    }
  })
const loops = (svg: string) => tags(svg).filter(x => x.isLoop)
const shots = (svg: string) => tags(svg).filter(x => !x.isLoop)

/** The markup without its motion-only pieces (`<g class="fx">` and all inside it). */
const withoutFx = (svg: string): string => {
  let out = svg
  for (let start = out.indexOf('<g class="fx">'); start >= 0; start = out.indexOf('<g class="fx">')) {
    let depth = 0
    let i = start
    for (const m of out.slice(start).matchAll(/<g\b[^>]*>|<\/g>/g)) {
      depth += m[0] === '</g>' ? -1 : 1
      if (depth === 0) {
        i = start + (m.index ?? 0) + m[0].length
        break
      }
    }
    out = out.slice(0, start) + out.slice(i)
  }

  return out
}

// ------------------------------------------------------------ the still poses

test('every moving figure, its motion taken away, is its still pose: each loop starts and rests there', () => {
  const poses: Pose[] = ['working', 'idle', 'asking']
  for (const role of ROLES) {
    for (const pose of poses) {
      for (const elapsed of [0, 0.4, 3.7]) {
        expect(frozen(withoutFx(figure(role, pose, 70, 86, 1, { elapsed })))).toBe(figure(role, pose, 70, 86))
      }
    }
  }
})

// ------------------------------------------------------------ the edges

test('nextEdgeOf gives the next window edge of each kind, the soonest first, and none when nothing is ahead', () => {
  // Claude's stand-up as its turn starts, and its check as the turn ends
  expect(nextEdgeOf(team({ status: 'working', since: AT - 1000 }), AT)).toBe(AT - 1000 + PULSE_MS)
  expect(nextEdgeOf(team({ since: AT - 9000, endedAt: AT - 1000 }), AT)).toBe(AT - 1000 + MAIN_END_MS)
  // an agent's stand-up; its message home, then its afterglow
  expect(nextEdgeOf(team({ since: AT - 90_000 }, [agent({ startedAt: AT - 500 })]), AT)).toBe(AT - 500 + PULSE_MS)
  const ended = team({ since: AT - 90_000 }, [agent({ status: 'done', endedAt: AT - 500 })])
  expect(nextEdgeOf(ended, AT)).toBe(AT - 500 + PULSE_MS)
  expect(nextEdgeOf(ended, AT - 500 + PULSE_MS)).toBe(AT - 500 + AFTERGLOW_MS)
  // a shell's quiet hour while it runs, its afterglow once it ended
  expect(nextEdgeOf(team({ since: AT - 90_000 }, [], { shells: [shell()] }), AT)).toBe(AT - 1000 + SHELL_MS)
  expect(nextEdgeOf(team({ since: AT - 900_000 }, [], { shells: [shell({ startedAt: AT - 900_000, endedAt: AT - 1000 })] }), AT)).toBe(
    AT - 1000 + SHELL_DONE_MS,
  )
  // a quiet team has no edge ahead, not even a minute on: there is no rest to come to; working with every window passed, none either
  expect(nextEdgeOf(team({ since: AT - 10_000 }), AT)).toBeUndefined()
  expect(nextEdgeOf(team({ status: 'working', since: AT - 9000 }), AT)).toBeUndefined()
})

test('toolSince is stamped by the first tool of a turn, another kind of tool, or the reading crossing its limit; not by a tool of the same kind', () => {
  const thinking: MainLoop = { ...EMPTY.main, status: 'working', since: AT - 5000 }
  const first = stampTool(thinking, { ...thinking, lastTool: 'Read' }, AT)
  expect(first.toolSince).toBe(AT)
  const same = stampTool(first, { ...first, lastTool: 'Read' }, AT + 1000)
  expect(same.toolSince).toBe(AT)
  const other = stampTool(same, { ...same, lastTool: 'Grep' }, AT + 2000)
  expect(other.toolSince).toBe(AT + 2000)
  const many = Array.from({ length: 40 }, (_, i) => `/f${i}.ts`)
  const over = stampTool(other, { ...other, lastTool: 'Grep', reads: many }, AT + 3000)
  expect(over.toolSince).toBe(AT + 3000)
})

test('a tool call stamps toolSince in the stored team only when its picture changes', async ($, on) => {
  const world = boot(on)
  world.http = () => ({ status: 404, ok: false, headers: {}, text: '' })
  // the team as last written: the test's view of the stored state
  let last: unknown
  on('state.set', (_$, e, next) => {
    const write = e as { plugin?: string; key?: string; value?: unknown }
    if (write.plugin === 'agent-team' && write.key === 'team') last = write.value

    return next(e)
  })
  await start($)
  const stored = async (): Promise<Team> => {
    const value = last as Team | { value: Team }

    return 'main' in value ? value : value.value
  }
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.tool.call({ tool: 'Read', file_path: '/a.ts' })
  const first = (await stored()).main.toolSince
  expect(first).toBe(world.clock.now())
  await world.clock.advance(700)
  await $.tool.call({ tool: 'Read', file_path: '/b.ts' })
  expect((await stored()).main.toolSince).toBe(first)
  await world.clock.advance(700)
  await $.tool.call({ tool: 'Grep', pattern: 'x' })
  expect((await stored()).main.toolSince).toBe(world.clock.now())
})

// ------------------------------------------------------------ the edge timer

test('the edge timer redraws the pane at the very moment a window closes, not at the next tick', async ($, on) => {
  const world = boot(on)
  world.http = () => ({ status: 404, ok: false, headers: {}, text: '' })
  await start($)
  await world.clock.advance(300)
  await spawn($, 'a1', 'Explore')
  const spawnedAt = world.clock.now()
  await world.clock.advance(1000)
  expect((await drawingLeaves($)).get('drawing-explorer')).toContain('fill="freeze"')
  // 50 ms past the stand-up's window, 150 ms before the next tick
  await world.clock.advance(spawnedAt + PULSE_MS + 50 - world.clock.now())
  expect((await drawingLeaves($)).get('drawing-explorer')).not.toContain('fill="freeze"')
})

test('after rapid changes one edge timer is pending: each edge is drawn once, an edge it was armed for and then moved off is not drawn twice', async ($, on) => {
  const world = boot(on)
  world.http = () => ({ status: 404, ok: false, headers: {}, text: '' })
  const writes: number[] = []
  on('state.set', (_$, e, next) => {
    const at = e as { plugin?: string; key?: string }
    if (at.plugin === 'agent-team' && at.key === 'now') writes.push(world.clock.now())

    return next(e)
  })
  await start($)
  const t0 = world.clock.now()
  await world.clock.advance(300)
  await spawn($, 'a1', 'Explore', { prompt: 'look' })
  await world.clock.advance(3600)
  await $.turn.complete({ answer: 'ok', durationMs: 1000, isAborted: false, turnId: 'turn-a1', agentId: 'a1', reason: 'answer' } as never)
  const endedAt = world.clock.now()
  // past the message home, only the afterglow is ahead; a new agent then brings a sooner edge, and another one later
  await world.clock.advance(endedAt + PULSE_MS + 400 - world.clock.now())
  await spawn($, 'a2', 'agent-team:tester', { prompt: 'test' })
  const second = world.clock.now()
  await world.clock.advance(100)
  await spawn($, 'a3', 'agent-team:reviewer', { prompt: 'review' })
  await world.clock.advance(second + 100 + PULSE_MS + 500 - world.clock.now())

  // the afterglow's edge was armed first, then moved off for the new agent's sooner one: still drawn once
  for (const edge of [t0 + 300 + PULSE_MS, endedAt + PULSE_MS, second + PULSE_MS, second + 100 + PULSE_MS, endedAt + AFTERGLOW_MS]) {
    expect(writes.filter(at => at === edge).length).toBe(1)
  }
})

/** The edge timer's waits of `ms`, as the plugin dispatches them: watched by a matcher hook beside the mock clock. */
const waitsOf = (on: On, ms: number): number[] => {
  const seen: number[] = []
  on('clock.after', { ms }, (_$, e, next) => {
    seen.push(e.ms)

    return next(e)
  })

  return seen
}

test('a quiet session that never rests arms no edge timer: nothing but the minute turning redraws it', async ($, on) => {
  const world = boot(on, { store: { [REST_KEY]: 0 } })
  world.http = () => ({ status: 404, ok: false, headers: {}, text: '' })
  const writes: number[] = []
  on('state.set', (_$, e, next) => {
    const at = e as { plugin?: string; key?: string }
    if (at.plugin === 'agent-team' && at.key === 'now') writes.push(world.clock.now())

    return next(e)
  })
  await start($)
  const t0 = world.clock.now()
  await world.clock.advance(2 * 60_000 + 1500)
  // the old rest drew at the quiet minute and again as its settle ended; now only the clock's minute redraws
  expect(writes.filter(at => at > t0).every(at => Math.floor(at / 60_000) !== Math.floor((at - 1000) / 60_000))).toBe(true)
  expect(writes.filter(at => at > t0).length).toBeLessThanOrEqual(3)
})

test('a quiet session redraws as the minute turns and once more as its figures come to rest, two minutes after the pane opened', async ($, on) => {
  const world = boot(on)
  world.http = () => ({ status: 404, ok: false, headers: {}, text: '' })
  const writes: number[] = []
  on('state.set', (_$, e, next) => {
    const at = e as { plugin?: string; key?: string }
    if (at.plugin === 'agent-team' && at.key === 'now') writes.push(world.clock.now())

    return next(e)
  })
  await start($)
  const t0 = world.clock.now()
  await world.clock.advance(3 * 60_000)
  const offMinute = writes.filter(at => at > t0 && Math.floor(at / 60_000) === Math.floor((at - 1000) / 60_000))
  expect(offMinute).toHaveLength(1)
  expect(Math.abs((offMinute[0] ?? 0) - (t0 + 2 * 60_000))).toBeLessThan(1500)
})

test('a session that starts with a window pending arms its edge at once, before the first tick', async ($, on) => {
  // a wait of exactly PULSE_MS can only come from an arming at the agent's very end; a tick's would be shorter
  const armed = waitsOf(on, PULSE_MS)
  const world = boot(on)
  world.http = () => ({ status: 404, ok: false, headers: {}, text: '' })
  await start($)
  const t0 = world.clock.now()
  await world.clock.advance(300)
  await spawn($, 'a1', 'Explore', { prompt: 'look' })
  // past the stand-up's edge, 100 ms after a tick: the agent ends, and no tick has seen it yet
  await world.clock.advance(t0 + 4100 - world.clock.now())
  await $.turn.complete({ answer: 'ok', durationMs: 1000, isAborted: false, turnId: 'turn-a1', agentId: 'a1', reason: 'answer' } as never)
  expect(armed.length).toBe(0)
  // a resume starts the session again before the next tick: the start itself arms the message home's edge
  await start($)
  expect(world.clock.now()).toBeLessThan(t0 + 5000)
  expect(armed.length).toBe(1)
})

test('the edge timer is armed as the pane opens, and stays the one pending', async ($, on) => {
  const armed = waitsOf(on, PULSE_MS)
  const world = boot(on)
  world.http = () => ({ status: 404, ok: false, headers: {}, text: '' })
  const writes: number[] = []
  on('state.set', (_$, e, next) => {
    const at = e as { plugin?: string; key?: string }
    if (at.plugin === 'agent-team' && at.key === 'now') writes.push(world.clock.now())

    return next(e)
  })
  await start($)
  const t0 = world.clock.now()
  await world.clock.advance(450)
  await $.turn.start({ text: 'go', turnId: 't1' })
  // hidden and shown again before the first tick: the opening arms the stand-up's edge, 2.5 s ahead
  await $.command.run(AGENT_TEAM_COMMAND)
  await $.command.run(AGENT_TEAM_COMMAND)
  expect(armed.length).toBe(1)
  // one timer, armed by the opening and kept by the ticks after it: the stand-up's edge is drawn once
  await world.clock.advance(t0 + 450 + PULSE_MS + 300 - world.clock.now())
  expect(armed.length).toBe(1)
  expect(writes.filter(at => at === t0 + 450 + PULSE_MS).length).toBe(1)
})

test('a timer keeps its pending edge when a call that read an older team asks for a later one; a sooner edge replaces it', () => {
  // armed for AT + 2500 by a call that saw the turn start; a stale call computes a later edge
  expect(edgeToArm(AT + 2500, AT + 60_000, AT)).toBe(AT + 2500)
  expect(edgeToArm(AT + 2500, undefined, AT)).toBe(AT + 2500)
  // a sooner edge, or nothing pending, or a pending edge already due: the new one
  expect(edgeToArm(AT + 2500, AT + 900, AT)).toBe(AT + 900)
  expect(edgeToArm(undefined, AT + 60_000, AT)).toBe(AT + 60_000)
  expect(edgeToArm(AT - 10, AT + 60_000, AT)).toBe(AT + 60_000)
  expect(edgeToArm(undefined, undefined, AT)).toBeUndefined()
})

test('at rest only the header, which holds the clock, is redrawn as the minute turns; every other image stays as it was', async ($, on) => {
  const world = boot(on)
  world.http = () => ({ status: 404, ok: false, headers: {}, text: '' })
  await start($)
  // well into a quiet stretch
  await world.clock.advance(10 * 60_000)
  const before = await drawingLeaves($)
  const minute = (Math.floor(world.clock.now() / 60_000) + 1) * 60_000
  await world.clock.advance(minute + 1500 - world.clock.now())
  const after = await drawingLeaves($)
  expect(before.get('drawing-header')).toContain(`>${clockParts(minute - 60_000).time}<`)
  expect(after.get('drawing-header')).toContain(`>${clockParts(minute).time}<`)
  expect(after.has('drawing-clock')).toBe(false)
  for (const key of before.keys()) if (key !== 'drawing-header') expect(after.get(key)).toBe(before.get(key))
})

// ------------------------------------------------------------ reading many files

test('reading past the limit leaves Claude’s image as it was: the drawing flags no over-read', () => {
  const reading = (n: number): Team =>
    team({ status: 'working', since: AT - 5000, lastTool: 'Read', toolSince: AT - 4000, reads: Array.from({ length: n }, (_, i) => `/f${i}.ts`) })
  const within = leaves(reading(READ_LIMIT)).get('drawing-claude') ?? ''
  expect(within).not.toBe('')
  expect(leaves(reading(READ_LIMIT + 1)).get('drawing-claude')).toBe(within)
  expect(leaves(reading(READ_LIMIT + 2)).get('drawing-claude')).toBe(within)
})

// ------------------------------------------------------------ the header

const HOT: Usage = { at: AT - 2000, windows: [{ kind: 'five_hour', percent: 96, resetsAt: AT + 3_600_000 }] }
const headerOf = (squad: Team, u: Usage, at = AT, isMotionOn = true): string => teamDrawing(squad, at, u, isMotionOn).header.source

test('the header is the same markup at every tick while its inputs hold, its loops included', () => {
  const squad = team({ status: 'working', since: AT - 5000 }, [agent({ startedAt: AT - 3000 })])
  // from past its settle redraw (SETTLE_MS after its last change), the one change it makes at rest
  const first = headerOf(squad, HOT, AT + SETTLE_MS)
  expect(first).toContain('attributeName="gradientTransform"')
  for (const later of [1000, 2000, 3700, 9000]) expect(headerOf(squad, HOT, AT + SETTLE_MS + later)).toBe(first)
  // idle but hot: the blink alone, the same on every tick too
  const idle = team({ since: AT - 900_000 })
  expect(loops(headerOf(idle, HOT)).length).toBeGreaterThan(0)
  for (const later of [1000, 2000, 3700]) expect(headerOf(idle, HOT, AT + later)).toBe(headerOf(idle, HOT))
  // motion off: no SMIL, phase or not
  expect(animations(headerOf(squad, HOT, AT, false))).toBe(0)
  expect(animations(leaves(team({ endedAt: AT - 500, apiError: 'overloaded', apiErrorAt: AT - 400 }), AT, false).get('drawing-claude') ?? '')).toBe(0)
})

test('after its inputs change the header’s loops go on in phase: each begins the time between the two changes further on', () => {
  const squad = team({ status: 'working', since: AT - 5000 })
  const before = headerOf(squad, HOT, AT)
  const changed = AT + 3000
  const after = headerOf(squad, { at: changed, windows: [{ kind: 'five_hour', percent: 97, resetsAt: AT + 3_600_000 }] }, changed + 500)
  expect(after).not.toBe(before)
  const [a, b] = [loops(before), loops(after)]
  expect(a.length).toBeGreaterThan(0)
  expect(b.map(x => `${x.what}|${x.dur}`)).toEqual(a.map(x => `${x.what}|${x.dur}`))
  for (const [i, x] of a.entries()) {
    const y = b[i]!
    // the reading before was taken at AT - 2000, the one after at AT + 3000
    const step = (((-y.begin - -x.begin - 5) % x.dur) + x.dur) % x.dur
    expect(Math.min(step, x.dur - step)).toBeLessThan(0.002)
  }
})

test('a compaction that clears the context figures is a change of the header: it is timed from forgotAt', () => {
  const squad = team({ status: 'working', since: AT - 5000 })
  const u: Usage = { at: AT - 2000, windows: HOT.windows, context: { percent: 40, tokens: 80_000, window: 200_000 } }
  const before = headerOf(squad, u)
  const forgot = headerOf(squad, { ...u, context: { window: 200_000 }, forgotAt: AT + 1000 }, AT + 1200)
  // the context bar empties, so its glint goes: the shimmer and the stars are compared
  const header = (svg: string) => loops(svg).filter(x => x.what.startsWith('gradientTransform') || x.values[0] === '0.06')
  const [a, b] = [header(before), header(forgot)]
  expect(a.length).toBe(19)
  expect(b.map(x => x.dur)).toEqual(a.map(x => x.dur))
  for (const [i, x] of a.entries()) {
    const step = (((-b[i]!.begin - -x.begin - 3) % x.dur) + x.dur) % x.dur
    expect(Math.min(step, x.dur - step)).toBeLessThan(0.002)
  }
})

// ------------------------------------------------------------ the API error

test('the shake starts at apiErrorAt, and at the turn’s end when an older state has no apiErrorAt', () => {
  const endedAt = AT - 1000
  // an agent's report landed at AT - 300: Claude's image was last drawn then
  const shakeOf = (main: Partial<MainLoop>, at = AT) =>
    tags(
      leaves(team({ since: AT - 9000, endedAt, apiError: 'overloaded', ...main }, [agent({ status: 'done', startedAt: AT - 50_000, endedAt: AT - 300 })]), at).get(
        'drawing-claude',
      ) ?? '',
    ).find(x => x.values.includes('-2.4 0'))
  expect(Math.abs((shakeOf({ apiErrorAt: AT - 400 })?.begin ?? 9) + 0.1)).toBeLessThan(0.002)
  expect(Math.abs((shakeOf({})?.begin ?? 9) + 0.7)).toBeLessThan(0.002)
  // its window runs from the error, not from the turn's end
  expect(shakeOf({ apiErrorAt: AT - 400 }, endedAt + MAIN_END_MS + 100)).toBeDefined()
  expect(shakeOf({}, endedAt + MAIN_END_MS + 100)).toBeUndefined()
  // and the edge timer redraws at its close
  const failed = team({ since: AT - 9000, endedAt, apiError: 'overloaded', apiErrorAt: AT - 400 })
  expect(nextEdgeOf(failed, endedAt + MAIN_END_MS)).toBe(AT - 400 + MAIN_END_MS)
})

// ------------------------------------------------------------ phase and replay

test('across an edge redraw the loops go on in phase: each begins exactly the time between the two epochs further on', () => {
  const since = AT - 1000
  const squad = team({ status: 'working', since })
  const before = leaves(squad, AT).get('drawing-claude') ?? ''
  const after = leaves(squad, since + PULSE_MS + 400).get('drawing-claude') ?? ''
  // the same image all through each epoch
  expect(leaves(squad, AT + 1000).get('drawing-claude')).toBe(before)
  expect(leaves(squad, since + PULSE_MS + 1400).get('drawing-claude')).toBe(after)

  const [a, b] = [loops(before), loops(after)]
  expect(a.length).toBeGreaterThan(0)
  expect(b.map(x => x.values.join(';'))).toEqual(a.map(x => x.values.join(';')))
  for (const [i, x] of a.entries()) {
    const y = b[i]!
    const step = (((-y.begin - -x.begin - PULSE_MS / 1000) % x.dur) + x.dur) % x.dur
    expect(Math.min(step, x.dur - step)).toBeLessThan(0.002)
  }
})

test('no one-shot replays after a window edge: each is drawn as far in as its start lies behind, or held at its end', () => {
  const endedAt = AT - 500
  const squad = team({ since: AT - 90_000 }, [agent({ status: 'done', endedAt })])
  for (const at of [endedAt + 100, endedAt + PULSE_MS + 100, endedAt + PULSE_MS + 1500]) {
    const slot = leaves(squad, at).get('drawing-explorer') ?? ''
    const epoch = at < endedAt + PULSE_MS ? endedAt : endedAt + PULSE_MS
    for (const x of shots(slot)) {
      const isOver = x.begin + x.dur <= 0.0011
      expect(isOver || Math.abs(x.begin + (epoch - endedAt) / 1000) < 0.002).toBe(true)
    }
  }
})

test('one-shots play only inside their windows: the stand-up, the jump home, the message out of the slot', () => {
  const up = team({ since: AT - 90_000 }, [agent({ startedAt: AT - 500 })])
  expect(leaves(up).get('drawing-explorer')).toContain('fill="freeze"')
  expect(leaves(up, AT - 500 + PULSE_MS + 100).get('drawing-explorer')).not.toContain('fill="freeze"')

  const home = team({ since: AT - 90_000 }, [agent({ status: 'done', endedAt: AT - 500 })])
  expect(leaves(home).get('drawing-explorer')).toContain('class="dx-mail"')
  expect(leaves(home, AT - 500 + PULSE_MS + 100).get('drawing-explorer')).not.toContain('class="dx-mail"')
  // past the afterglow, the slot has no one-shot left
  expect(leaves(home, AT - 500 + AFTERGLOW_MS + 100).get('drawing-explorer')).not.toContain('fill="freeze"')
})

test('an envelope drops from above its slot into the box, and a paper plane rises out of it back through the top edge', () => {
  const out = leaves(team({ since: AT - 90_000 }, [agent({ startedAt: AT - 500 })])).get('drawing-explorer') ?? ''
  const back = leaves(team({ since: AT - 90_000 }, [agent({ status: 'done', endedAt: AT - 500 })])).get('drawing-explorer') ?? ''
  for (const slot of [out, back]) {
    expect(slot).toContain('<g class="dx-mail"')
    // one straight path from above the image's top edge down into the box's top
    expect(slot).toContain('<animateMotion path="M70,-8 L70,20"')
  }
  expect(out).toContain('keyPoints="0;0;1"')
  expect(back).toContain('keyPoints="1;1;0"')
  // the plane points up as it leaves
  expect(back).toContain('rotate="auto-reverse"')
  expect(out).not.toContain('rotate=')
  // no other slot, nor Claude, carries a message
  const sent = leaves(team({ since: AT - 90_000 }, [agent({ startedAt: AT - 500 })]))
  for (const [key, source] of sent) if (key !== 'drawing-explorer') expect(source, key).not.toContain('dx-mail')
})

test('as its task lands a slot switches to running: it holds its old look through the hold and the flight, then changes in 0.2 s', () => {
  const squad = team({ since: AT - 90_000 }, [agent({ startedAt: AT })])
  const slot = leaves(squad).get('drawing-explorer') ?? ''
  const switchAt = FRAME_HOLD_MS / 1000 + LANDING_S
  const switches = timedShots(slot).filter(x => /attributeName="(fill|stroke)"/.test(x.tag))
  // the box's fill and border, and the name's colour
  expect(switches.length).toBe(3)
  for (const x of switches) {
    // the empty slot's look, held, then the running one
    expect(x.values[0]).toBe(x.values[1])
    expect(x.values[2]).not.toBe(x.values[0])
    expect(Math.abs((x.times[1] ?? 0) * x.dur - switchAt)).toBeLessThan(0.002)
    expect(Math.abs(x.dur - switchAt - 0.2)).toBeLessThan(0.002)
    expect(x.tag).toContain('fill="freeze"')
  }
  const stroke = switches.find(x => x.tag.includes('attributeName="stroke"'))
  expect(stroke?.values).toEqual(['#2e2a3a', '#2e2a3a', LOOK.explorer.color])
  // the static colours are the running look, so with motion off it is drawn as it ends
  const still = leaves(squad, AT, false).get('drawing-explorer') ?? ''
  expect(still).toContain(`stroke="${stroke?.values[2]}"`)
  expect(still).not.toContain('dx-mail')
  // the empty slot's bare track lies over the sweeping bar until then, and fades off it
  // (the seated pose's swap is a fade to 0 too, at the top of the hop: the bar's is the one at the landing)
  const fades = timedShots(slot).filter(x => x.tag.includes('attributeName="opacity"') && x.values.join(';') === '1;1;0')
  expect(fades.some(x => Math.abs((x.times[1] ?? 0) * x.dur - switchAt) < 0.002)).toBe(true)

  // the same image all through its window's first stretch
  expect(leaves(squad, AT + 600).get('drawing-explorer')).toBe(slot)
  // drawn again 0.6 s in (an earlier explorer's afterglow ends then), it resumes as far in: no switch starts over
  const earlier = agent({ id: 'old', status: 'done', startedAt: AT - 60_000, endedAt: AT - AFTERGLOW_MS })
  const resumed = leaves(team({ since: AT - 90_000 }, [earlier, agent({ startedAt: AT - 600 })])).get('drawing-explorer') ?? ''
  const again = timedShots(resumed).filter(y => /attributeName="(fill|stroke)"/.test(y.tag))
  expect(again.length).toBe(3)
  for (const x of again) expect(x.begin).toBe(-0.6)
  // past its window, no switch is left: just the running look
  const settled = leaves(squad, AT + PULSE_MS + 100).get('drawing-explorer') ?? ''
  expect(timedShots(settled).filter(x => /attributeName="(fill|stroke)"/.test(x.tag))).toEqual([])
})

test('a woken agent holds its purple asking border until the answers land; a failed one before it, its dimmed red', () => {
  const woken = leaves(team({ since: AT - 90_000 }, [agent({ startedAt: AT, answering: true })])).get('drawing-explorer') ?? ''
  const border = (svg: string) => timedShots(svg).find(x => x.tag.includes('attributeName="stroke"'))?.values[0]
  expect(border(woken)).toBe('#e040fb')
  const failedBefore = team({ since: AT - 90_000 }, [
    agent({ id: 'old', status: 'failed', startedAt: AT - 60_000, endedAt: AT - 30_000 }),
    agent({ startedAt: AT }),
  ])
  expect(border(leaves(failedBefore).get('drawing-explorer') ?? '')).toBe('#7a3434')
})

// ------------------------------------------------------------ at rest

test('idle for ten minutes with motion on, Claude and a slot holding an agent still loop, and a tick a second later leaves them as they were', () => {
  const squad = team({ since: AT - 700_000, endedAt: AT - 600_000 }, [agent({ status: 'done', startedAt: AT - 700_000, endedAt: AT - 600_000 })])
  const now = leaves(squad)
  const next = leaves(squad, AT + 1000)
  for (const key of ['drawing-claude', 'drawing-explorer']) {
    const source = now.get(key) ?? ''
    expect(loops(source).length).toBeGreaterThan(0)
    expect(next.get(key)).toBe(source)
  }
  // a rest marker an older version stored is ignored
  const stored = { ...squad, rest: { at: AT - 540_000, wokeAt: AT - 100 } } as Team
  expect(leaves(stored)).toEqual(now)
})

// ------------------------------------------------------------ motion on and off

test('every state moves with motion on and stands still with it off', () => {
  const states: Team[] = [
    team({ status: 'working', since: AT - 30_000 }, [agent({ startedAt: AT - 30_000 })]),
    team({ since: AT - 30_000 }, [agent({ status: 'done', endedAt: AT - 20_000 })]),
    team({ since: AT - 30_000 }, [agent({ status: 'done', endedAt: AT - 20_000, questions: ['a?'] })]),
    team({ since: AT - 30_000 }, [agent({ status: 'done', endedAt: AT - 3000 })]),
  ]
  for (const squad of states) {
    for (const key of ['drawing-claude', 'drawing-explorer']) {
      expect(animations(leaves(squad).get(key) ?? '')).toBeGreaterThan(0)
      expect(animations(leaves(squad, AT, false).get(key) ?? '')).toBe(0)
    }
  }
})

// ------------------------------------------------------------ the frame hold

/** Every one-shot of a markup with its key times. */
const timedShots = (svg: string): { tag: string; values: string[]; times: number[]; dur: number; begin: number }[] =>
  [...svg.matchAll(/<animate(?:Transform|Motion)?\b[^>]*?\/>/g)]
    .map(([tag]) => tag)
    .filter(tag => !tag.includes('repeatCount="indefinite"'))
    .map(tag => {
      const attr = (name: string): string | undefined => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1]

      return {
        tag,
        values: (attr('values') ?? attr('keyPoints') ?? '').split(';'),
        times: (attr('keyTimes') ?? '').split(';').map(Number),
        dur: Number.parseFloat(attr('dur') ?? '0'),
        begin: Number.parseFloat(attr('begin') ?? '0'),
      }
    })

/** The states that start one-shots, each drawn at its very change: every leaf's one-shots begin there. */
const atChange: [string, Team][] = [
  ['an agent starts', team({ since: AT - 90_000 }, [agent({ startedAt: AT })])],
  ['an agent ends done', team({ since: AT - 90_000 }, [agent({ status: 'done', endedAt: AT })])],
  ['an agent ends asking', team({ since: AT - 90_000 }, [agent({ status: 'done', endedAt: AT, questions: ['a?'] })])],
  ['an agent is stopped', team({ since: AT - 90_000 }, [agent({ status: 'stopped', endedAt: AT })])],
  ['an agent fails', team({ since: AT - 90_000 }, [agent({ status: 'failed', endedAt: AT })])],
  ['an asking agent is woken', team({ since: AT - 90_000 }, [agent({ startedAt: AT, answering: true })])],
  ['a turn starts', team({ status: 'working', since: AT })],
  ['a turn ends', team({ since: AT - 9000, endedAt: AT, endedOk: true })],
  ['the API cuts a turn short', team({ since: AT - 9000, endedAt: AT, apiError: 'overloaded', apiErrorAt: AT })],
]

test('a one-shot drawn at its change holds its first value for the frame hold before it plays', () => {
  for (const [name, squad] of atChange) {
    const all = [...leaves(squad).values()].flatMap(timedShots)
    expect(all.length, name).toBeGreaterThan(0)
    for (const x of all) {
      expect(x.begin, `${name}: ${x.tag}`).toBe(0)
      // its first value twice: held from the timeline's start until the hold is over
      expect(x.values[1], `${name}: ${x.tag}`).toBe(x.values[0])
      expect(x.times[0], `${name}: ${x.tag}`).toBe(0)
      expect((x.times[1] ?? 0) * x.dur, `${name}: ${x.tag}`).toBeGreaterThan(FRAME_HOLD_MS / 1000 - 0.002)
    }
  }
})

test('every one-shot drawn at its change still ends inside its window, the frame hold included', () => {
  for (const [name, squad] of atChange) {
    for (const x of [...leaves(squad).values()].flatMap(timedShots)) {
      // the done mark and Claude's check fade out as their windows end, timed from the change as before
      const end = x.begin + x.dur
      expect(end <= PULSE_MS / 1000 || end === AFTERGLOW_MS / 1000, `${name}: ${x.tag}`).toBe(true)
    }
  }
  expect(MAIN_END_MS).toBe(PULSE_MS)
  for (const [kind, delay] of [['stand', LANDING_S], ['answer', LANDING_S], ['finish', 0], ['ask', 0], ['sit', 0], ['react', LANDING_S]] as const) {
    expect(transitionSeconds(kind, delay) * 1000).toBeLessThanOrEqual(PULSE_MS)
  }
  expect(FRAME_HOLD_MS + FLIGHT_S * 1000).toBeLessThanOrEqual(PULSE_MS)
})

test('a redraw during the hold or the play resumes each one-shot as far in as its start lies behind, a finished one held at its end', () => {
  // an earlier explorer's afterglow ends at AT: the slot is drawn again while the new one's envelope is 0.5 s in, still in its hold
  const earlier = agent({ id: 'old', status: 'done', startedAt: AT - 60_000, endedAt: AT - AFTERGLOW_MS })
  const squad = team({ since: AT - 90_000 }, [earlier, agent({ startedAt: AT - 500 })])
  const flights = (svg: string | undefined) => timedShots(svg ?? '').filter(x => x.tag.startsWith('<animateMotion'))
  // drawn at its start, then drawn again at the edge 0.5 s in
  expect(flights(leaves(squad, AT - 100).get('drawing-explorer')).map(x => x.begin)).toEqual([0])
  expect(flights(leaves(squad, AT).get('drawing-explorer')).map(x => x.begin)).toEqual([-0.5])
  expect(flights(leaves(squad, AT).get('drawing-explorer'))[0]?.dur).toBe(Number((FRAME_HOLD_MS / 1000 + FLIGHT_S).toFixed(3)))
  // another role's start leaves the slot, and its message, alone
  const tester = agent({ id: 'a2', role: 'tester', type: 'agent-team:tester', startedAt: AT })
  expect(leaves(team({ since: AT - 90_000 }, [earlier, agent({ startedAt: AT - 500 }), tester]), AT).get('drawing-explorer')).toBe(
    leaves(squad, AT).get('drawing-explorer'),
  )
  // a paper plane drawn again 2.4 s after it began: finished, held a millisecond before its end
  const late = team({ since: AT - 90_000 }, [earlier, agent({ status: 'done', startedAt: AT - 50_000, endedAt: AT - 2400 })])
  const held = flights(leaves(late).get('drawing-explorer'))[0]
  expect(Math.abs((held?.begin ?? 0) + (held?.dur ?? 0) - 0.001)).toBeLessThan(0.0005)
})

test('the message into a slot and the receiver’s reaction wait out the same hold, so the figure still jumps as the message lands', () => {
  const squad = team({ since: AT - 90_000 }, [agent({ startedAt: AT })])
  const motion = timedShots(leaves(squad).get('drawing-explorer') ?? '').find(x => x.tag.startsWith('<animateMotion'))
  expect(Math.abs((motion?.times[1] ?? 0) * (motion?.dur ?? 0) - FRAME_HOLD_MS / 1000)).toBeLessThan(0.002)
  // the stand-up's hop starts as the envelope lands: the hold, then the time it takes into the box
  const hop = timedShots(leaves(squad).get('drawing-explorer') ?? '').find(x => x.values.includes('0 -9'))
  expect(Math.abs((hop?.times[1] ?? 0) * (hop?.dur ?? 0) - (FRAME_HOLD_MS / 1000 + LANDING_S))).toBeLessThan(0.002)
  expect(FLIGHT_S).toBeGreaterThanOrEqual(1.2)
  expect(LANDING_S).toBeLessThan(FLIGHT_S)
  expect((hop?.times[1] ?? 0) * (hop?.dur ?? 0)).toBeLessThan(FRAME_HOLD_MS / 1000 + FLIGHT_S)
})
