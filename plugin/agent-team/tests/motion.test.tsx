import type { On } from 'claude-code'
import { expect } from 'claude-code/testing'
import { test } from './support'

import { figure, frozen, teamDrawing } from '../hooks/drawing'
import type { Leaf, Pose } from '../hooks/drawing'
import { setLanguage } from '../hooks/i18n'
import {
  AFTERGLOW_MS,
  EMPTY,
  MAIN_END_MS,
  edgeToArm,
  nextEdgeOf,
  READ_LIMIT,
  PULSE_MS,
  restMarkOf,
  SETTLE_MS,
  SHELL_DONE_MS,
  SHELL_MS,
  stampTool,
  STILL_MS,
  stillAtOf,
  wokeAtOf,
} from '../hooks/state'
import type { AgentRow, MainLoop, Role, ShellTask, Team, Usage } from '../types'
import { AGENT_TEAM_COMMAND, boot, drawingLeaves, spawn, start } from './support'
import { clockLeaf } from '../hooks/clock'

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

  return new Map([d.header, d.lead, ...d.slots, d.wires].map((leaf: Leaf) => [leaf.key, leaf.source]))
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
  // the rest, and its settle's end
  const quiet = team({ since: AT - 10_000 })
  expect(stillAtOf(quiet)).toBe(AT - 10_000 + STILL_MS)
  expect(nextEdgeOf(quiet, AT)).toBe(AT - 10_000 + STILL_MS)
  expect(nextEdgeOf(quiet, AT - 10_000 + STILL_MS)).toBe(AT - 10_000 + STILL_MS + SETTLE_MS)
  // settled: nothing ahead; working with every window passed: nothing either, the ticker's rest edge waits for the turn's end
  expect(nextEdgeOf(quiet, AT - 10_000 + STILL_MS + SETTLE_MS)).toBeUndefined()
  expect(nextEdgeOf(team({ status: 'working', since: AT - 9000 }), AT)).toBeUndefined()
})

test('the rest marker is set once as the team comes to rest, its wake once it wakes, and both hold over later turns', () => {
  const resting = team({ since: AT - 200_000, endedAt: AT - 190_000 })
  const restAt = AT - 190_000 + STILL_MS
  const rest = restMarkOf(resting, AT)
  expect(rest).toEqual({ at: restAt })
  // asked again, it is the very same marker: nothing is written
  expect(restMarkOf({ ...resting, rest }, AT + 5000)).toBe(rest)
  expect(wokeAtOf({ ...resting, rest }, AT)).toBeUndefined()

  // a turn wakes it: the wake is the turn's start, found before the ticker stored it
  const woken: Team = { ...resting, rest, main: { ...resting.main, status: 'working', since: AT + 1000 } }
  expect(wokeAtOf(woken, AT + 1000)).toBe(AT + 1000)
  const marked = restMarkOf(woken, AT + 1500)
  expect(marked).toEqual({ at: restAt, wokeAt: AT + 1000 })

  // later turns keep both: the same object, the same wake
  const later: Team = { ...woken, rest: marked, main: { ...woken.main, since: AT + 9000, endedAt: AT + 8000 } }
  expect(restMarkOf(later, AT + 9500)).toBe(marked)
  expect(wokeAtOf(later, AT + 9500)).toBe(AT + 1000)

  // the next rest starts a new marker, with no wake yet, carrying the wake before it
  const idleAgain: Team = { ...later, main: { ...later.main, status: 'idle', endedAt: AT + 10_000 } }
  expect(restMarkOf(idleAgain, AT + 10_000 + STILL_MS)).toEqual({ at: AT + 10_000 + STILL_MS, after: AT + 1000 })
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
  await world.clock.advance(2800)
  await $.turn.complete({ answer: 'ok', durationMs: 1000, isAborted: false, turnId: 'turn-a1', agentId: 'a1', reason: 'answer' } as never)
  const endedAt = world.clock.now()
  // past the message home, only the afterglow is ahead; a new agent then brings a sooner edge, and another one later
  await world.clock.advance(endedAt + PULSE_MS + 400 - world.clock.now())
  await spawn($, 'a2', 'agent-team:tester', { prompt: 'test' })
  const second = world.clock.now()
  await world.clock.advance(100)
  await spawn($, 'a3', 'agent-team:reviewer', { prompt: 'review' })
  await world.clock.advance(endedAt + AFTERGLOW_MS + 500 - world.clock.now())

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

test('the edge timer is armed as the session starts, before any tick, and once', async ($, on) => {
  const armed = waitsOf(on, STILL_MS)
  const world = boot(on)
  world.http = () => ({ status: 404, ok: false, headers: {}, text: '' })
  await start($)
  // the rest a quiet minute after the start: armed now, not 59 s ahead by the ticker's first second
  expect(armed.length).toBe(1)
  await world.clock.advance(1500)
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
  // armed for AT + 2500 by a call that saw the turn start; a stale call computes the old quiet minute
  expect(edgeToArm(AT + 2500, AT + 60_000, AT)).toBe(AT + 2500)
  expect(edgeToArm(AT + 2500, undefined, AT)).toBe(AT + 2500)
  // a sooner edge, or nothing pending, or a pending edge already due: the new one
  expect(edgeToArm(AT + 2500, AT + 900, AT)).toBe(AT + 900)
  expect(edgeToArm(undefined, AT + 60_000, AT)).toBe(AT + 60_000)
  expect(edgeToArm(AT - 10, AT + 60_000, AT)).toBe(AT + 60_000)
  expect(edgeToArm(undefined, undefined, AT)).toBeUndefined()
})

test('at rest only the clock is redrawn as the minute turns; every other image stays as it was', async ($, on) => {
  const world = boot(on)
  world.http = () => ({ status: 404, ok: false, headers: {}, text: '' })
  await start($)
  // well into the rest, past its settle
  await world.clock.advance(STILL_MS + SETTLE_MS + 2000)
  const before = await drawingLeaves($)
  const minute = (Math.floor(world.clock.now() / 60_000) + 1) * 60_000
  await world.clock.advance(minute + 1500 - world.clock.now())
  const after = await drawingLeaves($)
  expect(before.get('drawing-clock')).toBe(clockLeaf(minute - 60_000).source)
  expect(after.get('drawing-clock')).toBe(clockLeaf(minute).source)
  for (const key of before.keys()) if (key !== 'drawing-clock') expect(after.get(key)).toBe(before.get(key))
})

// ------------------------------------------------------------ rest after a wake

test('resting again after a wake, the settle starts where the awake loops stood: from the wake, not the old start', () => {
  const endedAt = AT - 200_000
  const woke = AT - 100_000
  const base = team({ since: AT - 300_000, endedAt }, [agent({ status: 'done', startedAt: woke, endedAt: woke + 1000 })])
  const still = stillAtOf(base)
  expect(still).toBe(woke + 1000 + STILL_MS)
  // Claude idles from its turn's end, but its loops ran from the wake: that is where the settle takes them from
  const fromWake = figure('main', 'idle', 76, 86, 1, { elapsed: (still - woke) / 1000, settling: 0 })
  const fromEnd = figure('main', 'idle', 76, 86, 1, { elapsed: (still - endedAt) / 1000, settling: 0 })
  expect(fromWake).not.toBe(fromEnd)
  const old: Team = { ...base, rest: { at: AT - 140_000, wokeAt: woke } }
  const marked = restMarkOf(old, still + 100)
  expect(marked).toEqual({ at: still, after: woke })
  // the same before the ticker rewrites the marker and after
  for (const squad of [old, { ...old, rest: marked }]) expect(leaves(squad, still + 100).get('drawing-claude')).toContain(fromWake)
})

// ------------------------------------------------------------ the over-read badge

test('another file read past the limit leaves Claude’s image as it was: the badge names no count', () => {
  const reading = (n: number): Team =>
    team({ status: 'working', since: AT - 5000, lastTool: 'Read', toolSince: AT - 4000, reads: Array.from({ length: n }, (_, i) => `/f${i}.ts`) })
  const first = leaves(reading(READ_LIMIT + 1)).get('drawing-claude') ?? ''
  expect(first).toContain('<title>')
  expect(leaves(reading(READ_LIMIT + 2)).get('drawing-claude')).toBe(first)
})

// ------------------------------------------------------------ the header

const HOT: Usage = { at: AT - 2000, windows: [{ kind: 'five_hour', percent: 96, resetsAt: AT + 3_600_000 }] }
const headerOf = (squad: Team, u: Usage, at = AT, isMotionOn = true): string => teamDrawing(squad, at, u, isMotionOn).header.source

test('the header is the same markup at every tick while its inputs hold, its loops included', () => {
  const squad = team({ status: 'working', since: AT - 5000 }, [agent({ startedAt: AT - 3000 })])
  const first = headerOf(squad, HOT)
  expect(first).toContain('attributeName="gradientTransform"')
  for (const later of [1000, 2000, 3700, 9000]) expect(headerOf(squad, HOT, AT + later)).toBe(first)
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

test('one-shots play only inside their windows: the stand-up, the jump home, the message along the wire', () => {
  const up = team({ since: AT - 90_000 }, [agent({ startedAt: AT - 500 })])
  expect(leaves(up).get('drawing-explorer')).toContain('fill="freeze"')
  expect(leaves(up, AT - 500 + PULSE_MS + 100).get('drawing-explorer')).not.toContain('fill="freeze"')

  const home = team({ since: AT - 90_000 }, [agent({ status: 'done', endedAt: AT - 500 })])
  expect(leaves(home).get('drawing-wires')).toContain('class="dx-mail"')
  expect(leaves(home, AT - 500 + PULSE_MS + 100).get('drawing-wires')).not.toContain('class="dx-mail"')
  // past the afterglow, the slot has no one-shot left
  expect(leaves(home, AT - 500 + AFTERGLOW_MS + 100).get('drawing-explorer')).not.toContain('fill="freeze"')
})

test('an envelope goes out along the wire and a paper plane comes back, where the pulse dot ran', () => {
  const out = leaves(team({ since: AT - 90_000 }, [agent({ startedAt: AT - 500 })])).get('drawing-wires') ?? ''
  const back = leaves(team({ since: AT - 90_000 }, [agent({ status: 'done', endedAt: AT - 500 })])).get('drawing-wires') ?? ''
  for (const wires of [out, back]) {
    expect(wires).toContain('<g class="dx-mail"')
    expect(wires).toContain('<animateMotion')
    expect(wires).not.toContain('<circle r="6"')
  }
  expect(out).toContain('keyPoints="0;1"')
  expect(back).toContain('keyPoints="1;0"')
  expect(back).toContain('rotate="auto-reverse"')
  expect(out).not.toBe(back)
})

// ------------------------------------------------------------ rest and wake

test('as the team comes to rest every loop eases into its still pose, and past the settle no SMIL is left', () => {
  const squad = team({ since: AT - 200_000 }, [agent({ status: 'done', startedAt: AT - 300_000, endedAt: AT - 200_000 })])
  const still = stillAtOf(squad)
  expect(still).toBe(AT - 200_000 + STILL_MS)
  for (const key of ['drawing-claude', 'drawing-explorer']) {
    const live = leaves(squad, still - 1000).get(key) ?? ''
    const settling = leaves(squad, still + 100).get(key) ?? ''
    const rested = leaves(squad, still + SETTLE_MS + 1).get(key) ?? ''
    expect(loops(live).length).toBeGreaterThan(0)
    // one image through the settle, made of one-shots that end on each loop's first frame, the still pose
    expect(leaves(squad, still + 400).get(key)).toBe(settling)
    expect(loops(settling)).toEqual([])
    const ends = new Set(shots(settling).map(x => `${x.what}|${x.values.at(-1)}`))
    for (const x of loops(live)) expect(ends.has(`${x.what}|${x.values[0]}`)).toBe(true)
    // then nothing moves, and the image is the one drawn with motion off
    expect(animations(rested)).toBe(0)
    expect(rested).toBe(leaves(squad, still + SETTLE_MS + 1, false).get(key))
  }
})

test('waking from a rest the loops start over from their still frame, at the wake, and the new agent stands up', () => {
  const restAt = AT - 10_000
  const woke = AT - 1000
  const squad = team({ since: AT - 200_000 }, [agent({ startedAt: woke })], { rest: { at: restAt } })
  const claude = leaves(squad).get('drawing-claude') ?? ''
  expect(loops(claude).length).toBeGreaterThan(0)
  expect(loops(claude).every(x => x.begin >= 0)).toBe(true)
  // with no rest behind it, the same Claude is drawn deep into its loops
  const unrested = leaves({ ...squad, rest: undefined }).get('drawing-claude') ?? ''
  expect(loops(unrested).some(x => x.begin < 0)).toBe(true)
  expect(leaves(squad).get('drawing-explorer')).toContain('fill="freeze"')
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
