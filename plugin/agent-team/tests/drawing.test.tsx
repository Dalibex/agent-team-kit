import { expect } from 'claude-code/testing'
import { test } from './support'

import { drawTeam, FAILED_RESTING, SHAKE, teamDrawing, toolKindOf } from '../hooks/drawing'
import { setLanguage } from '../hooks/i18n'
import { pixelWord } from '../hooks/look'
import { AFTERGLOW_MS, EMPTY, FRAME_HOLD_MS, isAlive, MAIN_END_MS, PULSE_MS, SETTLE_MS } from '../hooks/state'
import type { AgentRow, MainLoop, Team, Usage } from '../types'
import { boot, drawing, spawn, start } from './support'

setLanguage('es')

const AT = 1_000_000
const USAGE: Usage = { at: 0, windows: [] }

const animations = (svg: string): number => (svg.match(/<animate(?:Transform|Motion)? /g) ?? []).length

/** A team whose last activity was `ago` ms before AT, with Claude's loop changed as asked. */
const team = (main: Partial<MainLoop> = {}, agents: AgentRow[] = [], ago = 5_000): Team => ({
  ...EMPTY,
  main: { ...EMPTY.main, since: AT - ago, ...main },
  agents,
})
const working = (main: Partial<MainLoop> = {}, agents: AgentRow[] = []): Team => team({ status: 'working', ...main }, agents)

const agent = (extra: Partial<AgentRow> = {}): AgentRow => ({
  id: 'a1', type: 'Explore', role: 'explorer', description: 'look', prompt: '', startedAt: AT - 100_000, calls: 0, lastActiveAt: 0, status: 'running', ...extra,
})

// ------------------------------------------------------------------ idle

/** One image of the drawing by its key. */
const leafOf = (squad: Team, key: string, isMotionOn = true): string => {
  const d = teamDrawing(squad, AT, USAGE, isMotionOn)

  return [d.header, d.lead, ...d.slots].find(leaf => leaf.key === key)?.source ?? ''
}

test('an idle Claude sits with its headset on and its eyes shut; a working one stands with its mic', async () => {
  const idle = leafOf(team(), 'drawing-claude')
  expect(idle).toContain('>♪</text>')
  expect(idle).not.toContain('M 49 26 Q 48 35 37 36.5')

  const busy = leafOf(working(), 'drawing-claude')
  expect(busy).toContain('M 49 26 Q 48 35 37 36.5')
  expect(busy).not.toContain('>♪</text>')
})

test('an agent nobody sent work to idles with its loops, and draws the same on the next tick', async () => {
  for (const key of ['drawing-explorer', 'drawing-implementer', 'drawing-tester', 'drawing-reviewer']) {
    expect(animations(leafOf(team(), key))).toBeGreaterThan(0)
    expect(teamDrawing(team(), AT + 1000, USAGE).slots.find(s => s.key === key)?.source).toBe(leafOf(team(), key))
  }
})

test('the idle pane animates fewer elements than before the change (32), its empty slots idling included', async () => {
  expect(animations(drawTeam(team(), AT, USAGE))).toBeLessThanOrEqual(26)
})

// ------------------------------------------------------------ after the afterglow

/** The explorer's slot of a drawing: its frame's stroke and whether its bar is only the track. */
const explorerSlot = (svg: string): { border: string | undefined; bar: string } => {
  const slot = svg.split('<g><title>').find(part => part.startsWith('Explorer:')) ?? ''

  return { border: /<rect [^>]*rx="12" fill="[^"]+" stroke="([^"]+)"/.exec(slot)?.[1], bar: slot.slice(slot.lastIndexOf('fill="#26222f"')) }
}

test('a done agent is green in its afterglow, then rests like an empty slot: neutral border and the bare track', async () => {
  const done = (ago: number): Team => team({}, [agent({ status: 'done', endedAt: AT - ago })], 0)
  const glowing = explorerSlot(drawTeam(done(1000), AT, USAGE))
  expect(glowing.border).toBe('#3d6b3d')
  expect(glowing.bar).toContain('fill="#4caf50"')

  const after = drawTeam(done(AFTERGLOW_MS + 1000), AT, USAGE)
  const resting = explorerSlot(after)
  expect(resting.border).toBe('#2e2a3a')
  expect(resting.bar).not.toContain('fill="#4caf50"')
  // nothing moves with the clock once it rests: two ticks draw the same
  expect(drawTeam(done(AFTERGLOW_MS + 2000), AT + 1000, USAGE)).toBe(after)
  // the end of the afterglow is the edge the ticker redraws on
  expect(isAlive(done(1000), AT)).toBe(true)
  expect(isAlive(done(AFTERGLOW_MS + 1000), AT)).toBe(false)
})

test('a stopped agent rests too; a failed one keeps a dimmed red border and its red bar', async () => {
  const ended = (status: 'stopped' | 'failed', ago: number): Team => team({}, [agent({ status, endedAt: AT - ago })], 0)
  expect(explorerSlot(drawTeam(ended('stopped', 1000), AT, USAGE)).border).toBe('#5d5a6b')
  const stopped = explorerSlot(drawTeam(ended('stopped', AFTERGLOW_MS + 1000), AT, USAGE))
  expect(stopped.border).toBe('#2e2a3a')
  expect(stopped.bar).not.toContain('fill="#5d5a6b"')

  expect(explorerSlot(drawTeam(ended('failed', 1000), AT, USAGE)).border).toBe('#d9534f')
  const failed = explorerSlot(drawTeam(ended('failed', AFTERGLOW_MS + 1000), AT, USAGE))
  expect(failed.border).toBe(FAILED_RESTING)
  expect(failed.bar).toContain('fill="#d9534f"')
})

// ------------------------------------------------------------ a quiet team

test('a quiet team keeps Claude and the empty slots looping with motion on; the header holds still, and motion off stills it all', async () => {
  const resting = team({}, [], 10 * 60_000)
  const d = teamDrawing(resting, AT, USAGE)
  expect(animations(d.lead.source)).toBeGreaterThan(0)
  // the title has no twinkling stars since 0.9.1; an empty slot idles with its loops
  expect(animations(d.header.source)).toBe(0)
  for (const slot of d.slots) expect(animations(slot.source)).toBeGreaterThan(0)
  expect(animations(drawTeam(resting, AT, USAGE, false))).toBe(0)
})

// ------------------------------------------------------------ thinking and tools

test('a thought bubble shows only while Claude works with no tool running and no agent out', async () => {
  const thinking = drawTeam(working(), AT, USAGE)
  expect(thinking).toContain('id="dx-thinking"')

  expect(drawTeam(working({ lastTool: 'Read' }), AT, USAGE)).not.toContain('dx-thinking')
  expect(drawTeam(team(), AT, USAGE)).not.toContain('dx-thinking')
  expect(drawTeam(working({}, [agent()]), AT, USAGE)).not.toContain('dx-thinking')
})

test('a running tool shows the icon of its kind, and none while Claude is not in a tool', async () => {
  const kinds: Record<string, string> = {
    Read: 'read', NotebookRead: 'read', Edit: 'edit', Write: 'edit', MultiEdit: 'edit', Bash: 'shell', PowerShell: 'shell',
    Grep: 'search', Glob: 'search', WebFetch: 'web', WebSearch: 'web', TodoWrite: 'other', mcp__x__y: 'other',
  }
  for (const [tool, kind] of Object.entries(kinds)) {
    expect(toolKindOf(tool)).toBe(kind)
    const svg = drawTeam(working({ lastTool: tool }), AT, USAGE)
    expect(svg).toContain(`id="dx-tool-${kind}"`)
    expect(svg).not.toContain('dx-thinking')
  }
  // the six pictures are drawn differently from each other
  const pictures = new Set(
    ['Read', 'Edit', 'Bash', 'Grep', 'WebFetch', 'TodoWrite'].map(tool => drawTeam(working({ lastTool: tool }), AT, USAGE)),
  )
  expect(pictures.size).toBe(6)
  // the icon is static: no pop-in scale animation
  expect(drawTeam(working({ lastTool: 'Read' }), AT, USAGE)).not.toContain('1.18')
  expect(drawTeam(team({ lastTool: 'Read' }), AT, USAGE)).not.toContain('dx-tool-')
})

// ------------------------------------------------------------ the markup holds still

test('the markup is the same on every tick of a state', async () => {
  for (const squad of [team(), working(), working({ lastTool: 'Bash' }), working({}, [agent()])]) {
    // past the leaves' settle redraws (SETTLE_MS after each change), the markup's one change at rest
    const first = drawTeam(squad, AT + SETTLE_MS, USAGE)
    expect(drawTeam(squad, AT + SETTLE_MS + 1000, USAGE)).toBe(first)
    expect(drawTeam(squad, AT + SETTLE_MS + 2000, USAGE)).toBe(first)
  }
})

test('a busy pane, limits near their end included, draws the same markup a second and two seconds later', async () => {
  const shell = { id: 'sh1', tool: 'Bash', description: 'Serve', command: 'npm run dev', startedAt: AT - 20_000, diag: '' }
  const job = { id: 'j1', kind: 'build' as const, manager: 'npm', target: 'app', tool: 'Bash', command: 'npm run build', startedAt: AT - 9000, status: 'running' as const }
  const squad: Team = {
    ...working({ lastTool: 'Read' }, [agent({ startedAt: AT - 60_000 }), agent({ id: 'a2', role: 'tester', type: 'agent-team:tester', startedAt: AT - 40_000 })]),
    shells: [shell],
    jobs: [job],
  }
  const busy: Usage = {
    at: AT - 30_000,
    windows: [
      { kind: 'five_hour', percent: 85, resetsAt: AT + 2 * 60 * 60 * 1000 },
      { kind: 'seven_day', percent: 97 },
    ],
    context: { percent: 31, tokens: 62_000, window: 200_000 },
    trail: { points: [[AT - 90 * 60_000, 40], [AT - 30_000, 85]] },
  }
  const first = drawTeam(squad, AT + SETTLE_MS, busy)
  for (const later of [1000, 2000, 3000]) expect(drawTeam(squad, AT + SETTLE_MS + later, busy)).toBe(first)
})

test('every eased animation has a spline per interval and key times from 0 to 1, as many as its values', async () => {
  const shown = [
    drawTeam(working({ lastTool: 'Read' }, [agent(), agent({ id: 'a2', role: 'implementer', type: 'agent-team:implementer' })]), AT, USAGE),
    drawTeam(team({ endedAt: AT - 500, apiError: 'overloaded' }, [agent({ status: 'done', endedAt: AT - 500 })]), AT, USAGE),
    drawTeam(team(), AT, USAGE),
  ].join('')
  const eased = shown.match(/<animate(?:Transform|Motion)? [^>]*calcMode="spline"[^>]*>/g) ?? []
  expect(eased.length).toBeGreaterThan(10)
  for (const tag of eased) {
    const times = /keyTimes="([^"]+)"/.exec(tag)?.[1]?.split(';') ?? []
    const splines = /keySplines="([^"]+)"/.exec(tag)?.[1]?.split(';') ?? []
    const values = /values="([^"]+)"/.exec(tag)?.[1]?.split(';') ?? /keyPoints="([^"]+)"/.exec(tag)?.[1]?.split(';') ?? []
    expect(times[0]).toBe('0')
    expect(times[times.length - 1]).toBe('1')
    expect(times.length).toBe(values.length)
    expect(splines.length).toBe(times.length - 1)
  }
  // the moves are eased: no position, rotation or scale left on a constant speed, save the wire's endless dashes
  const linear = (shown.match(/<animate(?:Transform|Motion)? [^>]*>/g) ?? []).filter(
    tag => !tag.includes('calcMode="spline"') && /attributeName="(transform|x|y|cy|r)"|<animateMotion/.test(tag),
  )
  expect(linear).toEqual([])
})

test('a shake glides under a sprite pixel each way instead of jumping whole pixels', async () => {
  const amplitudes = [...SHAKE.matchAll(/(-?[0-9.]+) 0/g)].map(m => Math.abs(Number(m[1])))
  expect(Math.max(...amplitudes)).toBeLessThan(6)
  expect(amplitudes.length).toBeGreaterThan(5)
  expect(SHAKE).toContain('calcMode="spline"')
})

test('tool calls of the same kind, and their count, do not change the markup', async () => {
  const at = (calls: number, tool: string) => drawTeam(working({ calls, lastTool: tool, lastDetail: `${calls}` }), AT, USAGE)

  expect(at(4, 'Read')).toBe(at(1, 'Read'))
  expect(at(9, 'Read')).toBe(at(1, 'NotebookRead'))
  expect(at(3, 'Edit')).toBe(at(30, 'Write'))
  expect(at(3, 'Edit')).not.toBe(at(3, 'Bash'))
  // thinking between two tools is the same markup whatever was counted
  expect(drawTeam(working({ calls: 3 }), AT, USAGE)).toBe(drawTeam(working({ calls: 12 }), AT, USAGE))
})

// ------------------------------------------------------------ the hand-off

test('Claude does not lean towards the slot it just sent work to, during the out pulse or after it', async () => {
  for (const role of ['explorer', 'reviewer'] as const) {
    for (const startedAt of [AT - 500, AT - 5000]) {
      const svg = drawTeam(working({}, [agent({ role, startedAt })]), AT, USAGE)
      expect(svg).not.toContain('keyTimes="0;0.4;1"')
      expect(svg).not.toMatch(/values="0 0;-?[0-9.]+ -2;0 0"/)
    }
  }
})

// ------------------------------------------------------------ the end of a turn

test('a turn that ended on its own shows a check over Claude for about two seconds', async () => {
  const ended = team({ endedAt: AT - 500, endedOk: true })

  expect(drawTeam(ended, AT, USAGE)).toContain('stroke="#4caf50"')
  expect(drawTeam(team({ endedAt: AT - MAIN_END_MS - 100, endedOk: true }), AT, USAGE)).not.toContain('stroke="#4caf50"')
  expect(drawTeam(team(), AT, USAGE)).not.toContain('stroke="#4caf50"')
  expect(drawTeam(team({ endedAt: AT - 500, endedOk: false }), AT, USAGE)).not.toContain('stroke="#4caf50"')
  // the ticker keeps drawing through the window, and stops after it
  expect(isAlive(ended, AT)).toBe(true)
  expect(isAlive(team({ endedAt: AT - MAIN_END_MS - 1, endedOk: true }), AT)).toBe(false)
})

test('an API error shakes Claude and marks it with a red !, and no check', async () => {
  const failed = team({ endedAt: AT - 500, apiError: 'overloaded' })
  const svg = drawTeam(failed, AT, USAGE)

  expect(svg).toContain(SHAKE)
  expect(svg).toContain(pixelWord('!', 119, 9, 2))
  expect(svg).not.toContain('stroke="#4caf50"')
  // later the shake is gone and the mark stays until the next turn
  const later = drawTeam(team({ endedAt: AT - 5000, apiError: 'overloaded' }), AT, USAGE)
  expect(later).not.toContain(SHAKE)
  expect(later).toContain(pixelWord('!', 119, 9, 2))
})

// ------------------------------------------------------------ the cost

test('a working pane animates fewer elements than before the change (54)', async () => {
  expect(animations(drawTeam(working({ lastTool: 'Read' }), AT, USAGE))).toBeLessThan(54)
  expect(animations(drawTeam(working(), AT, USAGE))).toBeLessThan(54)
})

// ------------------------------------------------------------ through the hooks

/** The drawing's markup on the desktop: its images one after another. */
const sourceOf = drawing

test("the pane's first frame, drawn as it opens, already holds the team: Claude seated, its four slots", async ($, on) => {
  const world = boot(on)
  // A frame asked for as the pane opens, drawn while the start still waits on the engine's agent list.
  let frame: Promise<string> | undefined
  world.onOpen = async () => {
    frame ??= sourceOf($)
  }
  let first: string | undefined
  world.onList = async () => {
    if (frame !== undefined && first === undefined) first = await frame
  }
  await start($)
  await world.clock.settle()

  expect(first).toBeDefined()
  expect(first).toContain('>♪</text>')
  for (const role of ['explorer', 'implementer', 'tester', 'reviewer']) expect(first).toContain(`id="drawing-${role}"`)
})

test('a turn of tools redraws only when the kind of tool changes, and checks off at the end', async ($, on) => {
  const world = boot(on)
  // The clock passes the update check's 3 s: answer it, so no failed fetch lands in this test.
  world.http = () => ({ status: 404, ok: false, headers: {}, text: '' })
  await start($)
  await $.turn.start({ text: 'go', turnId: 't1' })
  const seen = [await sourceOf($)]
  expect(seen[0]).toContain('id="dx-thinking"')

  // the model thinks for longer than any gap between tools: the icon of the last tool stays
  const tools = [
    { tool: 'Read', file_path: '/a.ts' },
    { tool: 'Read', file_path: '/b.ts' },
    { tool: 'Grep', pattern: 'x' },
    { tool: 'Grep', pattern: 'y' },
    { tool: 'Read', file_path: '/c.ts' },
  ] as const
  for (const call of tools) {
    await $.tool.call(call)
    await world.clock.advance(1500)
    seen.push(await sourceOf($))
  }
  // changes at each new kind of tool (1, 3, 5) and as the stand-up's window ends (3.5 s, with the third tool's change at 4.5 s), never between two tools of a kind
  const changes = seen.flatMap((source, i) => (i > 0 && source !== seen[i - 1] ? [i] : []))
  expect(changes).toEqual([1, 3, 5])
  expect(seen[1]).toContain('fill="freeze"')
  expect(seen[1]).toContain('id="dx-tool-read"')
  expect(seen[3]).toContain('id="dx-tool-search"')
  expect(seen.slice(1).every(source => !source.includes('dx-thinking'))).toBe(true)

  // the last change is held a second: the end is drawn once that is over
  await world.clock.advance(FRAME_HOLD_MS)
  await $.turn.complete({ answer: 'done', durationMs: 1000, isAborted: false, turnId: 't1', reason: 'answer' })
  expect(await sourceOf($)).toContain('stroke="#4caf50"')
  await world.clock.advance(4000)
  expect(await sourceOf($)).not.toContain('stroke="#4caf50"')
})

test('while Claude, an agent and a background shell work, the ticker redraws the pane with the same drawing every second', async ($, on) => {
  const world = boot(on)
  await start($)
  const at = world.clock.now()
  await $.session.measure({
    context: { window: 200_000, tokens: 62_000, percent: 31 },
    rateLimits: [
      { kind: 'five_hour', percentUsed: 85, resetsAt: new Date(at + 2 * 60 * 60 * 1000).toISOString() },
      { kind: 'seven_day', percentUsed: 97 },
    ],
    changed: ['rateLimits', 'context'],
  } as never)
  await $.turn.start({ text: 'go', turnId: 'm1' } as never)
  await spawn($, 'a1', 'agent-team:implementer')
  world.toolResult = () => ({ result: { stdout: '', stderr: '', interrupted: false, backgroundTaskId: 'b1' }, text: 'Command running in background with ID: b1.' })
  await $.tool.call({ tool: 'Bash', command: 'sleep 100', description: 'Sleep', run_in_background: true } as never)
  world.toolResult = undefined
  // past the out pulse and its settle redraw (SETTLE_MS on from the pulse's end), so no window edge falls in the seconds measured
  await world.clock.advance(PULSE_MS + SETTLE_MS + 1000)
  await world.clock.settle()
  const first = await sourceOf($)
  expect(first).toContain(`stroke="${'#5b8def'}"`)
  for (let k = 0; k < 4; k += 1) {
    await world.clock.advance(1000)
    await world.clock.settle()
    expect(await sourceOf($)).toBe(first)
  }
})
