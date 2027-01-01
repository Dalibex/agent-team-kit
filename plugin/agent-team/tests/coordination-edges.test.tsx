import { expect } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import type { AgentRow, Team, TeamRun, Tokens } from '../types'
import { CATALOG } from '../hooks/i18n'
import type { Key } from '../hooks/i18n'
import {
  afterAgentCall,
  AGENT_PATHS_MAX,
  costOf,
  EMPTY,
  HANDOFF_CLIP,
  HANDOFF_MAX,
  handoffLines,
  isolationTokens,
  pathsOverlap,
  priceOf,
  repriceSaving,
  rootPath,
  savingsOf,
  savingsTexts,
  spawnWarning,
  briefPaths,
} from '../hooks/state'
import { TEAM_RUNS_KEPT, textsTokens, withTeamRun } from '../hooks/stats'
import { agentInfo, boot, finish, onTab, PANE, shows, spawn, test, unfold, openActions, openUsageFolds } from './support'

const startIn = async ($: Engine, cwd: string) => {
  await $.session.start({ cwd, surface: 'desktop', isInteractive: true })
  await openActions($)
}

const row = (id: string, role: AgentRow['role'], more: Partial<AgentRow> = {}): AgentRow => ({
  id,
  type: role === 'other' || role === 'main' ? 'general-purpose' : `agent-team:${role}`,
  role,
  description: `Job ${id}`,
  prompt: '',
  startedAt: 0,
  lastActiveAt: 0,
  calls: 0,
  status: 'running',
  ...more,
})

const squadOf = (agents: AgentRow[]): Team => ({ ...EMPTY, agents })

const contextOf = async ($: Engine, call: Record<string, unknown>): Promise<string[]> =>
  ((await $.tool.call(call as never)) as { context?: string[] }).context ?? []

const near = (actual: number, expected: number): void => expect(Math.abs(actual - expected) < 1e-9, `${actual} ≈ ${expected}`).toBe(true)

const ZERO: Tokens = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }
const MILLION: Tokens = { input: 1_000_000, output: 1_000_000, cacheRead: 1_000_000, cacheWrite: 1_000_000 }

// ------------------------------------------------------------ paths

test('rootPath reads the shapes a person or model writes', () => {
  expect(rootPath('/work/src/a.ts', '/work')).toBe('src/a.ts')
  expect(rootPath('/work/src/a.ts', '/work/')).toBe('src/a.ts')
  expect(rootPath('C:\\Work\\Src\\', 'C:\\work')).toBe('src')
  expect(rootPath('c:/WORK/src/a.ts', 'C:\\Work')).toBe('src/a.ts')
  expect(rootPath('././src//a.ts', '/work')).toBe('src//a.ts')
  expect(rootPath('src/', '/work')).toBe('src')
  // A sibling folder that merely shares the prefix is outside the project.
  expect(rootPath('/workshop/a.ts', '/work')).toBe('/workshop/a.ts')
  // A drive other than the project's stays as it is.
  expect(rootPath('D:\\work\\a.ts', 'C:\\work')).toBe('d:/work/a.ts')
  // Any `..` segment, wherever it sits, makes the path unusable.
  expect(rootPath('src/../a.ts', '/work')).toBeUndefined()
  expect(rootPath('/work/../etc/a', '/work')).toBeUndefined()
  expect(rootPath('src\\..\\a.ts', '/work')).toBeUndefined()
  expect(rootPath('..', '/work')).toBeUndefined()
  // A file whose name merely contains two dots is fine.
  expect(rootPath('src/a..b.ts', '/work')).toBe('src/a..b.ts')
})

test('a brief’s paths are read from Windows and absolute spellings alike', () => {
  expect(briefPaths('fix C:\\Work\\Src\\A.ts now', 'C:\\work')).toEqual(['src/a.ts'])
  expect(briefPaths('fix /work/src/a.ts and src/b.ts', '/work')).toEqual(['src/a.ts', 'src/b.ts'])
  expect(briefPaths('see /elsewhere/x.ts', '/work')).toEqual([])
})

test('pathsOverlap compares whole segments, both ways, and an empty side never overlaps', () => {
  expect(pathsOverlap(['src/a'], ['src/a'])).toBe(true)
  expect(pathsOverlap(['src/deep/er/a.ts'], ['src'])).toBe(true)
  expect(pathsOverlap(['src'], ['src2'])).toBe(false)
  expect(pathsOverlap(['src2/a.ts'], ['src'])).toBe(false)
  expect(pathsOverlap([], [])).toBe(false)
  expect(pathsOverlap(['a'], [])).toBe(false)
  expect(pathsOverlap(['x', 'src/a.ts'], ['y', 'z', 'src'])).toBe(true)
})

// ------------------------------------------------------------ handoff

test('a report exactly at the clip is kept whole and one past it is clipped', () => {
  const at = (n: number) => handoffLines([row('e1', 'explorer', { status: 'done', endedAt: 1, answer: 'z'.repeat(n) })], 'implementer')[1] ?? ''
  expect(at(HANDOFF_CLIP).endsWith('z'.repeat(HANDOFF_CLIP))).toBe(true)
  expect(at(HANDOFF_CLIP)).not.toContain('clipped')
  expect(at(HANDOFF_CLIP + 1)).toContain('clipped')
})

test('long descriptions and reports keep the whole section under its cap by leaving a report out', () => {
  const answer = 'w'.repeat(HANDOFF_CLIP * 2)
  const description = 'a very long task name '.repeat(20)
  const agents = [
    row('e1', 'explorer', { description, status: 'done', endedAt: 3, answer }),
    row('r1', 'reviewer', { description, status: 'done', endedAt: 2, answer }),
    row('t1', 'tester', { description, status: 'done', endedAt: 1, answer }),
  ]
  const lines = handoffLines(agents, 'implementer')
  expect(lines.join('\n').length).toBeLessThanOrEqual(HANDOFF_MAX)
  // The newest come first and the one that no longer fits is the one left out.
  expect(lines[1]).toContain('explorer e1')
  expect(lines.length).toBeLessThan(4)
})

test('the latest finished report of a role wins, a newer failed or asking one does not hide it, and a tie takes the later row', () => {
  const agents = [
    row('e1', 'explorer', { status: 'done', endedAt: 1, answer: 'first' }),
    row('e2', 'explorer', { status: 'failed', endedAt: 9, answer: 'broke' }),
    row('e3', 'explorer', { status: 'done', endedAt: 8, answer: 'asking', questions: ['which?'] }),
    row('e4', 'explorer', { status: 'stopped' as AgentRow['status'], endedAt: 9, answer: 'cut off' }),
    row('r1', 'reviewer', { status: 'done', endedAt: 4, answer: 'tied one' }),
    row('r2', 'reviewer', { status: 'done', endedAt: 4, answer: '\n  tied two  \n' }),
  ]
  const lines = handoffLines(agents, 'implementer')
  expect(lines).toHaveLength(3)
  expect(lines[1]).toBe('- reviewer r2 ("Job r2"):\ntied two')
  expect(lines[2]).toBe('- explorer e1 ("Job e1"):\nfirst')
})

test('a team agent that is still running or has no report hands nothing over', () => {
  const agents = [row('e1', 'explorer', { answer: 'partial' }), row('r1', 'reviewer', { status: 'done', endedAt: 1 })]
  expect(handoffLines(agents, 'tester')).toEqual([])
})

// ------------------------------------------------------------ clashes, pure

test('a clash is said once per pair and path: a new path, or a second running editor, says it again', () => {
  const squad = squadOf([
    row('i1', 'implementer', { edited: ['src/a.ts', 'src/b.ts'] }),
    row('i2', 'implementer', { edited: ['src/a.ts'] }),
    row('t1', 'tester'),
  ])
  const first = afterAgentCall(squad, 't1', 'src/a.ts')
  expect(first.lines).toHaveLength(2)
  const second = afterAgentCall(first.team, 't1', 'src/b.ts')
  expect(second.lines).toHaveLength(1)
  expect(second.lines[0]).toContain('src/b.ts')
  expect(afterAgentCall(second.team, 't1', 'src/b.ts').lines).toEqual([])
  // Editing a folder another agent edited a file in is not the same file: no clash.
  expect(afterAgentCall(squad, 't1', 'src').lines).toEqual([])
})

test('the edits an agent row keeps are bounded, the oldest leave first and a repeat moves to the end', () => {
  let squad = squadOf([row('t1', 'tester')])
  for (let i = 0; i < AGENT_PATHS_MAX + 5; i += 1) squad = afterAgentCall(squad, 't1', `f${i}.ts`).team
  const edited = squad.agents[0]?.edited ?? []
  expect(edited).toHaveLength(AGENT_PATHS_MAX)
  expect(edited[0]).toBe('f5.ts')
  squad = afterAgentCall(squad, 't1', 'f5.ts').team
  expect(squad.agents[0]?.edited?.at(-1)).toBe('f5.ts')
  expect(squad.agents[0]?.edited).toHaveLength(AGENT_PATHS_MAX)
})

test('a spawn warning needs a path to overlap, and only when both agents may edit', () => {
  const editor = row('i1', 'implementer', { paths: ['src'] })
  expect(spawnWarning([editor], row('t1', 'tester', { paths: [] }), false, '')).toBeUndefined()
  expect(spawnWarning([editor], row('t1', 'tester'), false, '')).toBeUndefined()
  expect(spawnWarning([row('e1', 'explorer', { paths: ['src'] })], row('i2', 'implementer', { paths: ['src/a.ts'] }), false, '')).toBeUndefined()
  expect(spawnWarning([editor], row('r1', 'reviewer', { paths: ['src/a.ts'] }), false, '')).toBeUndefined()
  expect(spawnWarning([editor], row('t2', 'tester', { paths: ['src/a.ts'] }), false, '')).toContain('src/a.ts')
  expect(spawnWarning([row('t3', 'tester', { paths: ['src'] })], row('i2', 'implementer', { paths: ['src/a.ts'] }), false, '')).toContain('src/a.ts')
  // An agent compares to others, not to itself.
  expect(spawnWarning([editor], editor, false, '')).toBeUndefined()
})

// ------------------------------------------------------------ through the hooks

test('a new spawn gets the reports, a resume or a fork does not', async ($, on) => {
  const world = boot(on)
  await startIn($, '/work')
  await spawn($, 'e1', 'agent-team:explorer', { prompt: 'Goal: map src\nWhy: plan' })
  await $.turn.complete({ answer: 'map ready', durationMs: 1, isAborted: false, turnId: 't-e1', agentId: 'e1', reason: 'answer' } as never)
  await spawn($, 'i1', 'agent-team:implementer', { prompt: 'Goal: fix src\nWhy: bug' })
  expect(world.spawned.at(-1)?.prompt).toContain('map ready')
  await spawn($, 'i1', 'agent-team:implementer', { prompt: 'again', resume: { agentId: 'i1' } })
  const resumed = world.spawned.at(-1)?.prompt ?? ''
  expect(resumed).not.toContain("Teammates' reports")
  await spawn($, 'f1', 'agent-team:implementer', { prompt: 'fork it', fork: true })
  const forked = world.spawned.at(-1)?.prompt ?? ''
  expect(forked).not.toContain("Teammates' reports")
})

test('a clash is found across spellings of one file, and a path with .. is never an edit', async ($, on) => {
  boot(on)
  await startIn($, '/work')
  await spawn($, 'a1', 'agent-team:implementer', { prompt: 'Goal: x\nWhy: y' })
  await spawn($, 'a2', 'agent-team:tester', { prompt: 'Goal: x\nWhy: y' })
  expect(await contextOf($, { tool: 'Edit', file_path: '/work/Src/A.ts', agentId: 'a1' })).toEqual([])
  expect(await contextOf($, { tool: 'Edit', file_path: '/work/src/../src/b.ts', agentId: 'a1' })).toEqual([])
  expect(await contextOf($, { tool: 'Edit', file_path: '/work/../elsewhere/c.ts', agentId: 'a1' })).toEqual([])
  expect(await contextOf($, { tool: 'Edit', file_path: '/work/../elsewhere/c.ts', agentId: 'a2' })).toEqual([])
  expect(await contextOf($, { tool: 'Edit', file_path: '/work/src/b.ts', agentId: 'a2' })).toEqual([])
  expect(await contextOf($, { tool: 'Edit', file_path: '/work/src/a.ts', agentId: 'a2' })).toEqual([expect.stringContaining('src/a.ts')])
})

test('a clash with an agent that has ended is not said', async ($, on) => {
  boot(on)
  await startIn($, '/work')
  await spawn($, 'a1', 'agent-team:implementer', { prompt: 'Goal: x\nWhy: y' })
  await spawn($, 'a2', 'agent-team:tester', { prompt: 'Goal: x\nWhy: y' })
  await contextOf($, { tool: 'Edit', file_path: '/work/src/a.ts', agentId: 'a1' })
  await finish($, 'a1')
  expect(await contextOf($, { tool: 'Edit', file_path: '/work/src/a.ts', agentId: 'a2' })).toEqual([])
})

test('a spawn on a running agent’s files is warned in the pane, and two read-only agents are not', async ($, on) => {
  const world = boot(on, { env: { LANG: 'en_US.UTF-8' } })
  world.files['/work/src/a.ts'] = ''
  await startIn($, '/work')
  await spawn($, 'e1', 'agent-team:explorer', { prompt: 'Goal: map docs/guide.md\nWhy: plan' })
  await spawn($, 'r1', 'agent-team:reviewer', { prompt: 'Goal: review docs/guide.md\nWhy: check' })
  expect(await shows($, 'desktop', /same files as the running/, 'Text')).toBe(false)
  await spawn($, 'i1', 'agent-team:implementer', { prompt: 'Goal: fix src/a.ts\nWhy: bug' })
  await spawn($, 'i2', 'agent-team:implementer', { prompt: 'Goal: also fix ./src/a.ts\nWhy: bug' })
  await unfold($, 'i2')
  expect(await shows($, 'desktop', /same files as the running/, 'Text')).toBe(true)
})

const SAME_FILES = /same files as the running/

test('two agents in folders of their own can name the same file: their copies cannot clash', async ($, on) => {
  const world = boot(on, { env: { LANG: 'en_US.UTF-8' } })
  for (const folder of ['/work', '/other']) world.files[`${folder}/src/a.ts`] = ''
  await startIn($, '/work')
  await spawn($, 'i1', 'agent-team:implementer', { prompt: 'Goal: fix src/a.ts\nWhy: bug' })
  // one in a folder the call names, one the engine gave a worktree of its own inside the project
  await spawn($, 'i2', 'agent-team:implementer', { prompt: 'Goal: fix src/a.ts there\nWhy: bug', cwd: '/other' })
  world.listed = [{ ...agentInfo({ id: 'i3', type: 'agent-team:implementer', description: 'Job i3', status: 'running' }), cwd: '/work/.claude/worktrees/agent-i3' }]
  await spawn($, 'i3', 'agent-team:implementer', { prompt: 'Goal: fix /work/src/a.ts apart\nWhy: bug' })
  await unfold($, 'i2')
  await unfold($, 'i3')
  expect(await shows($, 'desktop', SAME_FILES, 'Text')).toBe(false)
  // nor do their edits: each one wrote its own copy
  expect(await contextOf($, { tool: 'Edit', file_path: '/work/src/a.ts', agentId: 'i1' })).toEqual([])
  expect(await contextOf($, { tool: 'Edit', file_path: '/other/src/a.ts', agentId: 'i2' })).toEqual([])
  expect(await contextOf($, { tool: 'Edit', file_path: '/work/.claude/worktrees/agent-i3/src/a.ts', agentId: 'i3' })).toEqual([])
})

test('two agents in the same folder of their own, or one file reached from two folders, still clash', async ($, on) => {
  const world = boot(on, { env: { LANG: 'en_US.UTF-8' } })
  for (const path of ['/other/src/a.ts', '/work/packages/web/index.ts']) world.files[path] = ''
  await startIn($, '/work')
  await spawn($, 'i1', 'agent-team:implementer', { prompt: 'Goal: fix src/a.ts\nWhy: bug', cwd: '/other' })
  await spawn($, 'i2', 'agent-team:tester', { prompt: 'Goal: test src/a.ts\nWhy: bug', cwd: '/other' })
  await unfold($, 'i2')
  expect(await shows($, 'desktop', SAME_FILES, 'Text')).toBe(true)
  await finish($, 'i1')
  await finish($, 'i2')
  // a subfolder names the file its own way; it is the project's file all the same
  await spawn($, 'i3', 'agent-team:implementer', { prompt: 'Goal: fix packages/web/index.ts\nWhy: bug' })
  await spawn($, 'i4', 'agent-team:implementer', { prompt: 'Goal: also fix index.ts\nWhy: bug', cwd: '/work/packages/web' })
  await unfold($, 'i4')
  expect(await shows($, 'desktop', /same files as the running.*packages\/web\/index\.ts/, 'Text')).toBe(true)
})

test('two agents sent at once on the same file are warned, whichever starts first', async ($, on) => {
  const world = boot(on, { env: { LANG: 'en_US.UTF-8' } })
  world.files['/work/src/a.ts'] = ''
  await startIn($, '/work')
  await Promise.all(['i1', 'i2'].map(id => spawn($, id, 'agent-team:implementer', { prompt: 'Goal: fix src/a.ts\nWhy: bug' })))
  await unfold($, 'i1')
  await unfold($, 'i2')
  expect(await shows($, 'desktop', SAME_FILES, 'Text')).toBe(true)
})

test('a brief that names a project file by its full path is compared too when its agent works in another folder', async ($, on) => {
  const world = boot(on, { env: { LANG: 'en_US.UTF-8' } })
  for (const path of ['/work/package.json', '/work/packages/api/x.ts', '/work/packages/web/index.ts']) world.files[path] = ''
  await startIn($, '/work')
  for (const file of ['packages/api/x.ts', 'package.json']) {
    await spawn($, `a-${file}`, 'agent-team:implementer', { prompt: `Goal: fix ${file}\nWhy: bug` })
    await spawn($, `b-${file}`, 'agent-team:implementer', { prompt: `Goal: fix /work/${file} too\nWhy: bug`, cwd: '/work/packages/web' })
    await unfold($, `b-${file}`)
    // the row names the agent it may clash with, so the first pair's line does not answer for the second
    expect(await shows($, 'desktop', new RegExp(`same files as the running .*Job a-${file.replaceAll('.', '\\.')}`), 'Text')).toBe(true)
    await finish($, `a-${file}`)
    await finish($, `b-${file}`)
  }
  // a bare name is its own folder's file, not the project's
  await spawn($, 'c1', 'agent-team:implementer', { prompt: 'Goal: fix package.json\nWhy: bug' })
  await spawn($, 'c2', 'agent-team:implementer', { prompt: 'Goal: fix its package.json\nWhy: bug', cwd: '/work/packages/web' })
  await unfold($, 'c2')
  expect(await shows($, 'desktop', /same files as the running.*Job c1/, 'Text')).toBe(false)
})

test('an agent another agent starts shares the session’s folder, a subfolder of the project included', async ($, on) => {
  const world = boot(on, { env: { LANG: 'en_US.UTF-8' } })
  for (const path of ['/work/.git/HEAD', '/work/packages/web/a.ts']) world.files[path] = ''
  world.root = '/work/packages/web'
  await startIn($, world.root)
  world.listed = ['i1', 'i2'].map(id => ({ ...agentInfo({ id, type: 'agent-team:implementer', description: id, status: 'running' }), cwd: world.root }))
  await spawn($, 'i1', 'agent-team:implementer', { prompt: 'Goal: fix packages/web/a.ts\nWhy: bug' })
  await spawn($, 'i2', 'agent-team:implementer', { prompt: 'Goal: also fix packages/web/a.ts\nWhy: bug', parentAgentId: 'lead' })
  await unfold($, 'i2')
  expect(await shows($, 'desktop', SAME_FILES, 'Text')).toBe(true)
})

// ------------------------------------------------------------ savings

test('a model is priced by its family whatever the case, and anything unfamiliar as Opus, Fable on its own row; cache reads have their own price', () => {
  expect(priceOf('CLAUDE-SONNET-5-5')).toEqual({ input: 2, output: 10, cacheRead: 0.1 })
  expect(priceOf('claude-haiku-4')).toEqual({ input: 0.1, output: 0.5, cacheRead: 0.01 })
  expect(priceOf('')).toEqual({ input: 4, output: 20, cacheRead: 0.2 })
  expect(priceOf('fable-1')).toEqual({ input: 8, output: 40, cacheRead: 0.2 })
  expect(priceOf('mystery-9')).toEqual({ input: 4, output: 20, cacheRead: 0.2 })
  const read = (cacheRead: number): Tokens => ({ ...ZERO, cacheRead })
  near(costOf(read(1_000_000), 'claude-opus-5-5'), 0.2)
  near(costOf(read(1_000_000), 'claude-sonnet-5-5'), 0.1)
  near(costOf(read(1_000_000), 'claude-haiku-5-5'), 0.01)
  near(costOf({ ...ZERO, cacheWrite: 1_000_000 }, 'claude-opus-5-5'), 5)
  expect(costOf(ZERO, 'claude-opus-5-5')).toBe(0)
})

test('an unknown or missing model is repriced as Opus, so it saves nothing', () => {
  expect(repriceSaving({ model: 'mystery-9', tokens: MILLION, calls: 0 })).toBe(0)
  expect(repriceSaving({ tokens: MILLION, calls: 0 })).toBe(0)
  expect(repriceSaving({ model: 'claude-sonnet-5-5', tokens: ZERO, calls: 3 })).toBe(0)
})

test('isolation rounds to whole tokens, adds up across agents, and counts the first request', () => {
  const tokens: Tokens = { ...ZERO, input: 100_001 }
  // 3 requests averaging 33333.67 against a 50000 context.
  expect(isolationTokens({ tokens, calls: 2, mainContext: 50_000 })).toBe(49_999)
  // No tokens at all still spares the main context once.
  expect(isolationTokens({ tokens: ZERO, calls: 0, mainContext: 100_000 })).toBe(100_000)
  expect(isolationTokens({ tokens: ZERO, calls: 0, mainContext: 0 })).toBe(0)
  const total = savingsOf({
    team: { a: { tokens: ZERO, calls: 0, mainContext: 100_000 }, b: { tokens: ZERO, calls: 1, mainContext: 100_000 } },
  })
  expect(total.tokens).toBe(300_000)
  near(total.usd, 0.06)
})

test('with nothing spent the saving is all of its own value, and with nothing at all the percent is none, never NaN or infinite', () => {
  const run: TeamRun = { model: 'claude-sonnet-5-5', tokens: { ...ZERO, output: 1_000_000 }, calls: 0 }
  const v = savingsOf({ team: { a: run }, byModel: {} })
  expect(v.percent).toBe(100)
  near(v.usd, 10)
  for (const figure of [v.percent ?? 0, v.tokens, v.usd]) expect(Number.isFinite(figure)).toBe(true)
  const zero = savingsOf({ team: { a: { tokens: ZERO, calls: 0 } } })
  expect(zero).toEqual({ percent: null, tokens: 0, usd: 0, priceTableDate: '2026-12' })
  expect(savingsTexts(zero).percent).toBe('—')
})

test('a net loss is a negative figure in all three, and the percent is of what it would have cost without the team', () => {
  const team = { a: { tokens: ZERO, calls: 0 } }
  // Coordination of 250k Opus-priced tokens is $1; the session cost $11, so $10 without the team: -10%.
  const v = savingsOf({ team, mainModel: 'claude-opus-5-5', coordination: 250_000, byModel: { 'claude-opus-5-5': { ...ZERO, input: 2_750_000 } } })
  near(v.usd, -1)
  expect(v.tokens).toBe(-250_000)
  expect(v.percent).toBe(-10)
  expect(savingsTexts(v)).toEqual({ percent: '−10%', tokens: '−250k', usd: '−$1.00' })
})

test('a loss as large as the session itself gives no percent rather than a division by zero', () => {
  const team = { a: { tokens: ZERO, calls: 0 } }
  const v = savingsOf({ team, mainModel: 'claude-opus-5-5', coordination: 1_000_000, byModel: { 'claude-opus-5-5': { ...ZERO, input: 1_000_000 } } })
  near(v.usd, -4)
  expect(v.percent).toBeNull()
  expect(savingsTexts(v)).toEqual({ percent: '—', tokens: '−1.0M', usd: '−$4.00' })
})

test('the percent has one decimal below 10 and none from 10 up; coordination is priced on the main model', () => {
  const team = { a: { model: 'claude-sonnet-5-5', tokens: { ...ZERO, output: 100_000 }, calls: 0 } }
  // Saving $1 of $30 without the team: 3.3%.
  expect(savingsOf({ team, byModel: { 'claude-sonnet-5-5': { ...ZERO, output: 100_000 }, 'claude-opus-5-5': { ...ZERO, input: 7_000_000 } } }).percent).toBe(3.3)
  // 1M coordination tokens cost $2 on Sonnet, $4 on Opus, and an empty model name is Opus.
  const loss = (mainModel: string | undefined) => savingsOf({ team: { a: { tokens: ZERO, calls: 0 } }, coordination: 1_000_000, ...(mainModel === undefined ? {} : { mainModel }) }).usd
  near(loss('claude-sonnet-5-5'), -2)
  near(loss('claude-opus-5-5'), -4)
  near(loss(undefined), -4)
  near(loss(''), -4)
})

test('an empty model name in the session’s tallies is priced as Opus', () => {
  const team = { a: { model: 'claude-sonnet-5-5', tokens: { ...ZERO, output: 1_000_000 }, calls: 0 } }
  const v = savingsOf({ team, byModel: { '': { ...ZERO, output: 1_000_000 } } })
  // Saved $10; the session cost $20 as Opus; $30 without the team.
  expect(v.percent).toBe(33)
})

test('the signed figures cover zero and a tiny loss without a stray sign', () => {
  expect(savingsTexts({ percent: 0, tokens: 0, usd: 0, priceTableDate: '2026-12' })).toEqual({ percent: '0%', tokens: '0', usd: '$0.00' })
  expect(savingsTexts({ percent: -0, tokens: -0, usd: -0, priceTableDate: '2026-12' })).toEqual({ percent: '0%', tokens: '0', usd: '$0.00' })
  expect(savingsTexts({ percent: 0.4, tokens: 999, usd: 0.004, priceTableDate: '2026-12' })).toEqual({ percent: '0.4%', tokens: '999', usd: '$0.00' })
})

test('injected texts weigh their length over four, rounded up one by one', () => {
  expect(textsTokens([''])).toBe(0)
  expect(textsTokens(['a'])).toBe(1)
  expect(textsTokens(['abcd'])).toBe(1)
  expect(textsTokens(['a', 'b', 'c'])).toBe(3)
  expect(textsTokens(['x'.repeat(200)])).toBe(50)
})

test('the team’s runs keep exactly the bound, a re-ended agent moves to the newest and keeps the others', () => {
  const run: TeamRun = { tokens: ZERO, calls: 0 }
  let team = withTeamRun(undefined, 'first', run)
  for (let i = 1; i < TEAM_RUNS_KEPT; i += 1) team = withTeamRun(team, `x${i}`, run)
  expect(Object.keys(team)).toHaveLength(TEAM_RUNS_KEPT)
  expect(team.first).toBeDefined()
  // Ending 'first' again at the bound drops nobody and makes it the newest.
  team = withTeamRun(team, 'first', { ...run, calls: 2 })
  expect(Object.keys(team)).toHaveLength(TEAM_RUNS_KEPT)
  expect(Object.keys(team).at(-1)).toBe('first')
  // One more agent drops the oldest, now x1.
  team = withTeamRun(team, 'extra', run)
  expect(Object.keys(team)).toHaveLength(TEAM_RUNS_KEPT)
  expect(team.x1).toBeUndefined()
  expect(team.first?.calls).toBe(2)
})

// ------------------------------------------------------------ coordination count through the hooks

test('the usage tab counts a brief’s team context as coordination', async ($, on) => {
  boot(on, { env: { LANG: 'en_US.UTF-8' } })
  await startIn($, '/work')
  expect(await shows($, 'desktop', /^Kit coordination/, 'Text', 'usage')).toBe(false)
  await spawn($, 'a1', 'agent-team:implementer', { prompt: 'Goal: fix it\nWhy: bug' })
  // the tab shows its figures once a call counted some tokens
  await $.tool.call({ tool: 'Read', file_path: '/work/a.ts' } as never)
  await onTab($, 'usage')
  await openUsageFolds($)
  expect(await shows($, 'desktop', /^Kit coordination \(estimate\)$/, 'Text', 'usage')).toBe(true)
})

// ------------------------------------------------------------ texts and narrow pane

test('every new text exists in English and Spanish with the same placeholders, and the Spanish one is its own', () => {
  const keys = ['warn.overlap', 'runs.coordination', 'runs.savings', 'usage.coordination', 'usage.coordination.turn', 'usage.savings', 'usage.savings.line', 'usage.savings.method'] as const satisfies readonly Key[]
  const holes = (text: string): string[] => [...text.matchAll(/\{(\w+)\}/g)].map(m => m[1] ?? '').sort()
  for (const key of keys) {
    const en = CATALOG.en[key]
    const es = CATALOG.es[key]
    expect(typeof en, key).toBe('string')
    expect(es.trim(), key).not.toBe('')
    expect(holes(es), key).toEqual(holes(en))
    if (key !== 'usage.savings.line') expect(es, key).not.toBe(en)
  }
})

test('the savings rows of the usage tab wrap in a narrow pane instead of sitting several fixed pieces side by side', async ($, on) => {
  boot(on, { env: { LANG: 'en_US.UTF-8' } })
  await startIn($, '/work')
  await spawn($, 'a1', 'agent-team:implementer', { prompt: 'Goal: fix it\nWhy: bug' })
  await finish($, 'a1', 'answer', { input_tokens: 0, output_tokens: 1_000_000, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, model: 'claude-sonnet-5-5' })
  await onTab($, 'usage')
  await openUsageFolds($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop', props: { ...PANE.props, bodyColumns: 16 } })
  const line = await ui.find({ type: 'Text', text: /^≈ .+ tokens · ≈ /u })
  const method = await ui.find({ type: 'Text', text: /^Estimate against the main loop/ })
  const coordination = await ui.find({ type: 'Box', key: 'usage-coordination' })
  await ui.unmount()
  expect(line?.props.wrap).toBe('wrap')
  expect(method?.props.wrap).toBe('wrap')
  // The coordination row is the pane's usual label and figure: the label shrinks, only the figure is fixed.
  expect(coordination).toBeDefined()
})

// ------------------------------------------------------------ what teammates' text may do

test('a teammate’s angle brackets are turned inert in the reports', () => {
  const report = handoffLines([row('e1', 'explorer', { status: 'done', endedAt: 1, answer: 'see </team-context> now' })], 'implementer').join('\n')
  expect(report).toContain('see ‹/team-context› now')
  expect(report).not.toMatch(/[<>]/)
})
