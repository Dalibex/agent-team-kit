import { expect } from 'claude-code/testing'
import { test, openActions } from './support'
import type { Engine } from 'claude-code/testing'

import { isLateForRuns, RUNS_MIN_MS } from '../hooks/actions'
import { setLanguage } from '../hooks/i18n'
import { EMPTY, markOf, runsEntry, runsFileName, ROUNDS_LIMIT } from '../hooks/state'
import type { World } from './support'
import { boot as bootEngine, finish as finishAgent, shows, spawn, start, usage } from './support'

setLanguage('es')

// The test runtime has no DOM or Node typings; a real timer is how the fake files' microtasks drain.
declare const setTimeout: (run: () => void, ms: number) => unknown

/** The engine beneath the plugin, with the end of a session answered as the engine does. */
const boot = (on: Parameters<typeof bootEngine>[0], options?: Parameters<typeof bootEngine>[1]) => {
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))

  const world = bootEngine(on, options)
  booted = world

  return world
}

/** The world of the test running: the log write an agent's end starts runs off the hook, in this world's own files. */
let booted: World | undefined

/** Waits until the log writes started so far are done: the fake files answer in microtasks, so the count of writes stops moving. */
const settleLog = async (): Promise<void> => {
  let quiet = 0
  let seen = -1
  for (let tick = 0; tick < 200 && quiet < 3; tick += 1) {
    await new Promise<void>(resolve => setTimeout(resolve, 0))
    const now = booted?.written.length ?? 0
    quiet = now === seen ? quiet + 1 : 0
    seen = now
  }
}

/** An agent's end, then a wait for the log write it starts off the hook's path. */
const finish = async (...args: Parameters<typeof finishAgent>) => {
  const done = await finishAgent(...args)
  await settleLog()

  return done
}

const CONFIG = '/fake/config'
/** The session log: one file per session in this folder. */
const RUNS = `${CONFIG}/agent-team/runs`
/** Where 0.8.6 and before kept the whole log in one file. */
const OLD_LOG = `${CONFIG}/agent-team/runs.md`
const env = { CLAUDE_CONFIG_DIR: CONFIG }

/** The session files written, in the order they were. */
const logFiles = (world: World): string[] => world.written.filter(path => path.startsWith(`${RUNS}/`))
/** Everything the session files hold. */
const logText = (world: World): string => logFiles(world).map(path => world.files[path] ?? '').join('')

const endSession = ($: Engine) => $.session.end({ reason: 'other', sessionId: 's1', resume: { id: 's1' } })

/** One continuation as the engine raises it: the resume spawn, then the agent's own turn. */
const wake = async ($: Engine, id: string, type: string) => {
  await spawn($, id, type, { prompt: 'again', resume: { agentId: id } })
  await $.turn.start({ text: 'again', turnId: `t-${id}`, agentId: id } as never)
}

// ------------------------------------------------------------ rounds

test('a continuation counts one round, and rounds survive the wake-up reset', async ($, on) => {
  boot(on)
  await start($)
  await openActions($)
  await spawn($, 'a1', 'agent-team:implementer')
  await finish($, 'a1', 'answer', usage('claude-sonnet-5-5', 10, 10))
  expect(await shows($, 'desktop', /↻/)).toBe(false)

  await wake($, 'a1', 'agent-team:implementer')
  expect(await shows($, 'desktop', /↻1$/, 'Text', 'team')).toBe(true)
  await finish($, 'a1')
  await wake($, 'a1', 'agent-team:implementer')
  expect(await shows($, 'desktop', /↻2$/, 'Text', 'team')).toBe(true)
  expect(await shows($, 'desktop', /rondas/)).toBe(false)
})

test('from three rounds the row warns in words', async ($, on) => {
  boot(on)
  await start($)
  await openActions($)
  await spawn($, 'a1', 'agent-team:implementer')
  for (let i = 0; i < ROUNDS_LIMIT; i++) {
    await finish($, 'a1')
    await wake($, 'a1', 'agent-team:implementer')
  }
  expect(await shows($, 'desktop', /^⚠ 3 rondas: Claude debería parar y preguntarte$/, 'Text', 'team')).toBe(true)
})

test('an agent outside the team, woken again, shows no rounds', async ($, on) => {
  boot(on)
  await start($)
  await openActions($)
  await spawn($, 'x1', 'Explore')
  await finish($, 'x1')
  await wake($, 'x1', 'Explore')
  await finish($, 'x1')
  expect(await shows($, 'desktop', /^✓ Explorer$/, 'Text', 'team')).toBe(true)
  expect(await shows($, 'desktop', /↻/)).toBe(false)
})

/** An agent's turn ending as the engine reports one whose start this plugin never heard. */
const endAlone = ($: Engine, id: string, turnId: string, tokens: ReturnType<typeof usage>) =>
  $.turn.complete({ answer: 'second report', durationMs: 4000, isAborted: false, turnId, agentId: id, usage: tokens, reason: 'answer' })

test('a turn.complete without its turn.start, for an agent that had ended, counts the missed round', async ($, on) => {
  const world = boot(on, { env })
  await start($)
  await openActions($)
  await spawn($, 'a1', 'agent-team:implementer')
  await $.turn.start({ text: 'go', turnId: 'first', agentId: 'a1' } as never)
  await world.clock.advance(10_000)
  await $.turn.complete({ answer: 'first report', durationMs: 10_000, isAborted: false, turnId: 'first', agentId: 'a1', usage: usage('claude-sonnet-5-5', 1000, 500), reason: 'answer' })
  await world.clock.advance(60_000)
  await endAlone($, 'a1', 'second', usage('claude-sonnet-5-5', 2000, 250))

  expect(await shows($, 'desktop', /↻1$/, 'Text', 'team')).toBe(true)
  // the same end heard twice counts once
  await endAlone($, 'a1', 'second', usage('claude-sonnet-5-5', 2000, 250))
  expect(await shows($, 'desktop', /↻1$/, 'Text', 'team')).toBe(true)
  await endSession($)

  const log = logText(world)
  expect(log).toContain('rondas: 1')
  expect(log).toContain('tiempo: 14s')
  expect(log).toContain('tokens: 3.0k entrada · 750 salida · 0 caché escrita · 0 caché leída')
  expect(log).toContain('Implementer 2.3k ×1')
})

/** A report that opens with QUESTIONS: is an agent waiting for answers. */
const ask = ($: Engine, id: string) =>
  $.turn.complete({ answer: 'QUESTIONS:\n1. Which file?', durationMs: 1000, isAborted: false, turnId: `q-${id}`, agentId: id, reason: 'answer' } as never)

test('waking an agent that asked, to answer it, counts no round; the next wake does', async ($, on) => {
  boot(on)
  await start($)
  await openActions($)
  await spawn($, 'a1', 'agent-team:implementer')
  await ask($, 'a1')
  await wake($, 'a1', 'agent-team:implementer')
  expect(await shows($, 'desktop', /↻/)).toBe(false)
  await finish($, 'a1')
  await wake($, 'a1', 'agent-team:implementer')
  expect(await shows($, 'desktop', /↻1$/, 'Text', 'team')).toBe(true)
})

test('answering a report headed "QUESTIONS (…):" counts no round either', async ($, on) => {
  boot(on)
  await start($)
  await openActions($)
  await spawn($, 'a1', 'agent-team:implementer')
  const answer = 'QUESTIONS (about the 1 s drift; the rest is done):\n1. Which clock?'
  await $.turn.complete({ answer, durationMs: 1000, isAborted: false, turnId: 'q-a1', agentId: 'a1', reason: 'answer' } as never)
  await wake($, 'a1', 'agent-team:implementer')
  expect(await shows($, 'desktop', /↻/)).toBe(false)
})

// ------------------------------------------------------------ the session log

test('the formatter lays out the heading, one item per team agent and the spend', () => {
  const squad = {
    ...EMPTY,
    agents: [
      {
        id: 'a1', type: 'agent-team:implementer', role: 'implementer' as const, description: 'Add paging', prompt: '',
        startedAt: 0, endedAt: 65_000, calls: 3, lastActiveAt: 0, status: 'done' as const, model: 'claude-sonnet-5-5',
        rounds: 2, warn: 'brief repeated', tokens: { input: 3000, output: 1000, cacheRead: 0, cacheWrite: 0 },
      },
      { id: 'x', type: 'Explore', role: 'explorer' as const, description: 'ignored', prompt: '', startedAt: 0, calls: 0, lastActiveAt: 0, status: 'done' as const },
    ],
    totals: { implementer: { tokens: 4000, runs: 1 } },
  }
  const text = runsEntry(squad, { folder: '/work/app', branch: 'main' }, new Date(2026, 10, 20, 14, 5).getTime())

  expect(text).toBe(
    [
      '## 2026-11-20 14:05 · /work/app (rama main)',
      '',
      '- **implementer (claude-sonnet-5-5): Add paging** <!-- a1 -->',
      '  estado: hecho · tiempo: 1m 5s · rondas: 2 · tokens: 3.0k entrada · 1.0k salida · 0 caché escrita · 0 caché leída · aviso: brief repeated',
      '',
      'Sesión: Implementer 4.0k ×1 · equipo 100%',
      '',
      '',
    ].join('\n'),
  )
  expect(runsEntry({ ...squad, agents: [squad.agents[1]!] }, { folder: '/work/app' }, 0)).toBe('')
})

test('a session that used the team writes its entry to a file of its own', async ($, on) => {
  const world = boot(on, { env })
  await start($)
  await openActions($)
  await spawn($, 'a1', 'agent-team:tester')
  await finish($, 'a1', 'answer', usage('claude-sonnet-5-5', 100, 50))
  await endSession($)

  const name = runsFileName(world.clock.now(), '')
  expect(world.written).toEqual([`${RUNS}/${name}.md`])
  expect(world.files[`${RUNS}/${name}.md`]).toMatch(/^## .* · \/\n\n- \*\*tester \(.*\): Job a1\*\* <!-- a1 -->\n/)
})

test('an agent that ends writes its entry at once, and the session end does not repeat it', async ($, on) => {
  const world = boot(on, { env })
  await start($)
  await openActions($)
  await spawn($, 'a1', 'agent-team:explorer', { description: 'first job' })
  expect(logFiles(world)).toEqual([])
  await finish($, 'a1', 'answer', usage('claude-haiku-5-5', 3000, 1000))
  expect(new Set(logFiles(world)).size).toBe(1)
  expect((world.files[logFiles(world)[0] ?? ''] ?? '')).toContain('first job')

  // the harness has no session id for an agent's end, so the session ends under the same empty one
  await $.session.end({ reason: 'other', sessionId: '', resume: { id: '' } })
  expect(new Set(logFiles(world)).size).toBe(1)

  // a later agent adds its entry to the same file, and one still running waits for its own end
  await spawn($, 'a2', 'agent-team:tester', { description: 'second job' })
  await spawn($, 'a3', 'agent-team:reviewer', { description: 'third job' })
  await finish($, 'a2', 'answer', usage('claude-sonnet-5-5', 200, 100))
  expect(new Set(logFiles(world)).size).toBe(1)
  const text = (world.files[logFiles(world)[0] ?? ''] ?? '')
  expect(text.match(/^## /gm)).toHaveLength(2)
  expect(text).toContain('first job')
  expect(text).toContain('second job')
  expect(text).not.toContain('third job')

  // the end of the session logs what never ended
  // the harness has no session id for an agent's end, so the session ends under the same empty one
  await $.session.end({ reason: 'other', sessionId: '', resume: { id: '' } })
  expect(new Set(logFiles(world)).size).toBe(1)
  expect((world.files[logFiles(world)[0] ?? ''] ?? '')).toContain('third job')
  expect((world.files[logFiles(world)[0] ?? ''] ?? '').match(/^## /gm)).toHaveLength(3)
})

test('a log that cannot be written does not break the end of an agent', async ($, on) => {
  const world = boot(on, { env })
  world.failWrite = () => true
  await start($)
  await openActions($)
  await spawn($, 'a1', 'agent-team:explorer')
  await finish($, 'a1')
  expect(await shows($, 'desktop', /^✓ Explorer$/, 'Text', 'team')).toBe(true)
})

test('the log line carries input, output, cache written and cache read', () => {
  const squad = {
    ...EMPTY,
    agents: [
      {
        id: 'a1', type: 'agent-team:implementer', role: 'implementer' as const, description: 'Add paging', prompt: '',
        startedAt: 0, endedAt: 1000, calls: 0, lastActiveAt: 0, status: 'done' as const,
        tokens: { input: 668, output: 300_000, cacheRead: 9_000_000, cacheWrite: 120_000 },
      },
    ],
  }
  expect(runsEntry(squad, { folder: '/w' }, 0)).toContain('tokens: 668 entrada · 300k salida · 120k caché escrita · 9.0M caché leída')
})

test('a session file is named by its time and the start of the session id', () => {
  const at = new Date(2026, 10, 20, 14, 5).getTime()
  expect(runsFileName(at, '1a2b3c4d-5e6f-7a8b')).toBe('2026-11-20-1405-1a2b3c4d')
  expect(runsFileName(at, '../x y')).toBe('2026-11-20-1405-xy')
  expect(runsFileName(at, '')).toBe('2026-11-20-1405-session')
})

test('two sessions write two files, neither reading the other', async ($, on) => {
  const world = boot(on, { env })
  await start($)
  await openActions($)
  await spawn($, 'a1', 'agent-team:explorer', { description: 'first window' })
  await $.session.end({ reason: 'other', sessionId: 'aaaa1111', resume: { id: 'aaaa1111' } })
  await spawn($, 'a2', 'agent-team:tester', { description: 'second window' })
  await $.session.end({ reason: 'other', sessionId: 'bbbb2222', resume: { id: 'bbbb2222' } })

  expect(logFiles(world)).toHaveLength(2)
  expect(world.files[logFiles(world)[0] ?? '']).toContain('first window')
  expect(world.files[logFiles(world)[1] ?? '']).toContain('second window')
  expect(world.files[logFiles(world)[1] ?? '']).not.toContain('first window')
})

test('an older runs.md is neither read nor written', async ($, on) => {
  const world = boot(on, { env })
  world.files[OLD_LOG] = 'precious history\n'
  let isRead = false
  world.failRead = path => {
    if (path === OLD_LOG) isRead = true

    return false
  }
  await start($)
  await openActions($)
  await spawn($, 'a1', 'agent-team:explorer')
  await endSession($)

  expect(isRead).toBe(false)
  expect(world.files[OLD_LOG]).toBe('precious history\n')
  expect(world.written).not.toContain(OLD_LOG)
  expect(logFiles(world)).toHaveLength(1)
})

test('with the sessionLog option off nothing is written', { options: { sessionLog: false } }, async ($, on) => {
  const world = boot(on, { env })
  await start($)
  await openActions($)
  await spawn($, 'a1', 'agent-team:explorer')
  await endSession($)

  expect(world.written).toEqual([])
})

test('without a team agent nothing is written', async ($, on) => {
  const world = boot(on, { env })
  await start($)
  await openActions($)
  await spawn($, 'a1', 'general-purpose')
  await endSession($)

  expect(world.written).toEqual([])
})

test('a log that cannot be written does not hold the end back', async ($, on) => {
  const world = boot(on, { env })
  world.failWrite = () => true
  await start($)
  await openActions($)
  await spawn($, 'a1', 'agent-team:explorer')

  expect(await endSession($)).toEqual({ sessionId: 's1' })
})

// ------------------------------------------------------------ what the log must never lose or repeat

test('a session that ends twice (a /clear) appends only what is new to the same file', async ($, on) => {
  const world = boot(on, { env })
  await start($)
  await openActions($)
  await spawn($, 'a1', 'agent-team:explorer', { description: 'first job' })
  await finish($, 'a1', 'answer', usage('claude-haiku-5-5', 3000, 1000))
  await $.session.end({ reason: 'clear', sessionId: 's1', resume: { id: 's1' } })
  const [file = ''] = logFiles(world)
  expect(world.files[file]).toContain('first job')

  await spawn($, 'a2', 'agent-team:tester', { description: 'second job' })
  await finish($, 'a2', 'answer', usage('claude-sonnet-5-5', 200, 100))
  await endSession($)
  expect(new Set(logFiles(world))).toEqual(new Set([file]))
  const text = world.files[file] ?? ''
  expect(text.match(/^## /gm)).toHaveLength(2)
  expect(text.slice(text.indexOf('second job')).toLowerCase()).not.toContain('explorer')
  expect(text).toContain('Tester 300')

  // nothing new since: nothing more is written
  const before = world.written.length
  await endSession($)
  expect(world.written.length).toBe(before)
})

test('an agent woken again logs its time and tokens over all its rounds', async ($, on) => {
  const world = boot(on, { env })
  await start($)
  await openActions($)
  await spawn($, 'a1', 'agent-team:implementer')
  await world.clock.advance(10_000)
  await finish($, 'a1', 'answer', usage('claude-sonnet-5-5', 1000, 500))
  await world.clock.advance(60_000)
  await wake($, 'a1', 'agent-team:implementer')
  await world.clock.advance(5000)
  await finish($, 'a1', 'answer', usage('claude-sonnet-5-5', 2000, 250))
  await endSession($)

  const log = logText(world)
  expect(log).toContain('rondas: 1')
  expect(log).toContain('tiempo: 15s')
  expect(log).toContain('tokens: 3.0k entrada · 750 salida · 0 caché escrita · 0 caché leída')
})

test('the log is where the config folder is: on Windows USERPROFILE before HOME, never the real one', async ($, on) => {
  const world = boot(on, { env: { OS: 'Windows_NT', USERPROFILE: 'C:\\Users\\ana\\', HOME: '/home/ana' } })
  await start($)
  await openActions($)
  await spawn($, 'a1', 'agent-team:explorer')
  await endSession($)
  expect(world.written).toEqual([`/Users/ana/.claude/agent-team/runs/${runsFileName(world.clock.now(), 's1')}.md`])
})

test('the log is under HOME when USERPROFILE is not set', async ($, on) => {
  const world = boot(on, { env: { HOME: '/home/ana' } })
  await start($)
  await openActions($)
  await spawn($, 'a1', 'agent-team:explorer')
  await endSession($)
  expect(world.written).toEqual([`/home/ana/.claude/agent-team/runs/${runsFileName(world.clock.now(), 's1')}.md`])
})

test('off Windows (WSL) the log is under HOME even when USERPROFILE is set', async ($, on) => {
  const world = boot(on, { env: { USERPROFILE: 'C:\\Users\\ana', HOME: '/home/ana' } })
  await start($)
  await openActions($)
  await spawn($, 'a1', 'agent-team:explorer')
  await endSession($)
  expect(world.written).toEqual([`/home/ana/.claude/agent-team/runs/${runsFileName(world.clock.now(), 's1')}.md`])
})

// The harness meters session.end like any hook, its time standing still during `$` calls, so the
// 1.5 s cut cannot be reached from a test: the check writeRuns makes on `next.budget` just before its write is pinned here.
test('an end with little of its budget left writes nothing', () => {
  expect(isLateForRuns(RUNS_MIN_MS - 1)).toBe(true)
  expect(isLateForRuns(0)).toBe(true)
  expect(isLateForRuns(RUNS_MIN_MS)).toBe(false)
  expect(isLateForRuns(Number.POSITIVE_INFINITY)).toBe(false)
})

test('on Windows with neither OS nor HOME set the log is still under USERPROFILE', async ($, on) => {
  const world = boot(on, { env: { USERPROFILE: 'C:\\Users\\ana' } })
  await start($)
  await openActions($)
  await spawn($, 'a1', 'agent-team:explorer')
  await endSession($)
  expect(world.written).toEqual([`/Users/ana/.claude/agent-team/runs/${runsFileName(world.clock.now(), 's1')}.md`])
})

test('a missed round ends like any other: its sound, and a notice when it ran long', async ($, on) => {
  const world = boot(on)
  await start($)
  await openActions($)
  await spawn($, 'a1', 'agent-team:implementer')
  await $.turn.start({ text: 'go', turnId: 'first', agentId: 'a1' } as never)
  await finish($, 'a1')
  await world.clock.advance(60_000)
  await world.clock.settle()
  const clips = world.clips.length
  await $.turn.complete({ answer: 'late report', durationMs: 45_000, isAborted: false, turnId: 'second', agentId: 'a1', reason: 'answer' })
  await world.clock.settle()

  expect(world.clips.slice(clips)).toEqual(['sounds/implementer.wav'])
  expect(world.notified.some(line => line.includes('Job a1'))).toBe(true)
})

// ------------------------------------------------------------ questions, rounds and the log: the edges

/** What the model is told when it continues an agent with SendMessage. */
const contextOfSend = async ($: Engine, to: string): Promise<string[]> =>
  ((await $.tool.call({ tool: 'SendMessage', to, message: 'go on' } as never)) as { context?: string[] }).context ?? []

test('an agent that asked, was answered and then gets a real fix counts one round and is told so', async ($, on) => {
  boot(on)
  await start($)
  await openActions($)
  await spawn($, 'a1', 'agent-team:implementer')
  await ask($, 'a1')
  // while it waits for answers it is told no round
  expect(await contextOfSend($, 'a1')).toEqual([])
  await wake($, 'a1', 'agent-team:implementer')
  expect(await shows($, 'desktop', /↻/)).toBe(false)
  await finish($, 'a1')

  // answered: the first real fix is round 1, not 2
  expect(await contextOfSend($, 'a1')).toEqual([expect.stringContaining('implementer a1 starts fix round 1 of 3')])
  await wake($, 'a1', 'agent-team:implementer')
  expect(await shows($, 'desktop', /↻1$/, 'Text', 'team')).toBe(true)
  await finish($, 'a1')
  expect(await contextOfSend($, 'a1')).toEqual([expect.stringContaining('starts fix round 2 of 3')])
})

test('an agent that asks twice is never charged a round for its answers', async ($, on) => {
  boot(on)
  await start($)
  await openActions($)
  await spawn($, 'a1', 'agent-team:tester')
  await ask($, 'a1')
  await wake($, 'a1', 'agent-team:tester')
  await $.turn.complete({ answer: 'QUESTIONS:\n1. And this?', durationMs: 1000, isAborted: false, turnId: 'q2', agentId: 'a1', reason: 'answer' } as never)
  await wake($, 'a1', 'agent-team:tester')
  expect(await shows($, 'desktop', /↻/)).toBe(false)
})

/** What the session files hold, each file once (an append writes its path again). */
const filesText = (world: World): string => [...new Set(logFiles(world))].map(path => world.files[path] ?? '').join('')
/** The entries in the session files, in order. */
const entriesOf = (world: World): string[] => filesText(world).split(/^(?=## )/m).filter(part => part.startsWith('## '))

test('a remembered session file that was deleted in between gives a new file and overwrites nothing', async ($, on) => {
  const world = boot(on, { env })
  await start($)
  await openActions($)
  await spawn($, 'a1', 'agent-team:explorer', { description: 'first job' })
  await finish($, 'a1')
  const [first = ''] = logFiles(world)
  expect(world.files[first]).toContain('first job')

  delete world.files[first]
  await world.clock.advance(120_000)
  // a file of someone else sits where the new entry would go
  const taken = `${RUNS}/${runsFileName(world.clock.now(), '')}.md`
  world.files[taken] = 'not ours\n'
  await spawn($, 'a2', 'agent-team:tester', { description: 'second job' })
  await finish($, 'a2')

  expect(world.files[taken]).toBe('not ours\n')
  const second = logFiles(world).at(-1) ?? ''
  expect(second).not.toBe(taken)
  expect(second).not.toBe(first)
  expect(world.files[second]).toContain('second job')
  expect(world.files[second]).not.toContain('first job')
})

test('an agent that is asking is logged as asking, and again once answered and ended', async ($, on) => {
  const world = boot(on, { env })
  await start($)
  await openActions($)
  await spawn($, 'a1', 'agent-team:explorer', { description: 'quick job' })
  await spawn($, 'a2', 'agent-team:implementer', { description: 'asking job' })
  await ask($, 'a2')
  await world.clock.advance(5000)
  await finish($, 'a1')

  const before = filesText(world)
  expect(before.match(/asking job/g)).toHaveLength(1)
  expect(before).toContain('estado: preguntando')
  expect(before.match(/quick job/g)).toHaveLength(1)

  await world.clock.advance(5000)
  await wake($, 'a2', 'agent-team:implementer')
  await finish($, 'a2')
  const entries = entriesOf(world)
  const mine = entries.filter(entry => entry.includes('asking job'))
  expect(mine).toHaveLength(2)
  expect(mine[0]).toContain('estado: preguntando')
  expect(mine[1]).toContain('estado: hecho')
  // the one that ended earlier is not repeated
  expect(entries.filter(entry => entry.includes('quick job'))).toHaveLength(1)
})

test('the session end after agent ends repeats no row and counts no total twice', async ($, on) => {
  const world = boot(on, { env })
  await start($)
  await openActions($)
  await spawn($, 'a1', 'agent-team:explorer', { description: 'first job' })
  await spawn($, 'a2', 'agent-team:explorer', { description: 'second job' })
  await spawn($, 'a3', 'agent-team:explorer', { description: 'third job' })
  await finish($, 'a1', 'answer', usage('claude-haiku-5-5', 1000, 0))
  await finish($, 'a2', 'answer', usage('claude-haiku-5-5', 2000, 0))
  expect(entriesOf(world)).toHaveLength(2)
  const written = world.written.length

  // the harness has no session id for an agent's end: the session ends under the same empty one
  await $.session.end({ reason: 'other', sessionId: '', resume: { id: '' } })
  expect(new Set(logFiles(world)).size).toBe(1)
  expect(world.written.length).toBe(written + 1)
  const text = filesText(world)
  expect(text.match(/first job/g)).toHaveLength(1)
  expect(text.match(/second job/g)).toHaveLength(1)
  expect(text.match(/third job/g)).toHaveLength(1)
  // the spend of the first two was reported with them: the last entry carries no spend of theirs
  const last = entriesOf(world).at(-1) ?? ''
  expect(last).toContain('third job')
  expect(last).not.toContain('3.0k')
  expect(last).not.toContain('explorer 1.0k')
  expect(last).not.toContain('explorer 2.0k')

  // and a second end writes nothing
  await $.session.end({ reason: 'other', sessionId: '', resume: { id: '' } })
  expect(world.written.length).toBe(written + 1)
})

test('two agents ending at the same moment each leave their entry once, in one file', async ($, on) => {
  const world = boot(on, { env })
  await start($)
  await openActions($)
  await spawn($, 'a1', 'agent-team:explorer', { description: 'first job' })
  await spawn($, 'a2', 'agent-team:tester', { description: 'second job' })
  await Promise.all([finishAgent($, 'a1', 'answer', usage('claude-haiku-5-5', 100, 10)), finishAgent($, 'a2', 'answer', usage('claude-sonnet-5-5', 200, 20))])
  await settleLog()

  expect(new Set(logFiles(world)).size).toBe(1)
  const text = filesText(world)
  expect(text.match(/first job/g)).toHaveLength(1)
  expect(text.match(/second job/g)).toHaveLength(1)
})

test('a turn that ends unseen for an agent that asked, answering it, counts no round', async ($, on) => {
  boot(on)
  await start($)
  await openActions($)
  await spawn($, 'a1', 'agent-team:implementer')
  await $.turn.start({ text: 'go', turnId: 'first', agentId: 'a1' } as never)
  await $.turn.complete({ answer: 'QUESTIONS:\n1. Which file?', durationMs: 1000, isAborted: false, turnId: 'first', agentId: 'a1', reason: 'answer' } as never)
  await endAlone($, 'a1', 'second', usage('claude-sonnet-5-5', 10, 10))
  expect(await shows($, 'desktop', /↻/)).toBe(false)
})

test('a row the list closed is logged again once its tokens arrive', () => {
  const row = {
    id: 'a1', type: 'agent-team:explorer', role: 'explorer' as const, description: 'job', prompt: '', startedAt: 0, endedAt: 5, calls: 0,
    lastActiveAt: 0, status: 'done' as const, closedByList: true as const,
  }
  const closed = { ...EMPTY, agents: [row] }
  const mark = markOf(closed)
  expect(runsEntry(closed, { folder: '/w' }, 0, mark)).toBe('')
  const filled = { ...EMPTY, agents: [{ ...row, closedByList: undefined, tokens: { input: 5, output: 5, cacheRead: 0, cacheWrite: 0 } }] }
  expect(runsEntry(filled, { folder: '/w' }, 0, mark)).toContain('5 entrada')
})

test('waking an agent keeps the task it had, in the pane and in the log', async ($, on) => {
  const world = boot(on, { env })
  await start($)
  await openActions($)
  await spawn($, 'a1', 'agent-team:implementer', { description: 'Add paging' })
  await finish($, 'a1')
  await spawn($, 'a1', 'agent-team:implementer', { description: 'Job a1', prompt: 'again', resume: { agentId: 'a1' } })
  await $.turn.start({ text: 'again', turnId: 't-a1-2', agentId: 'a1' } as never)
  await finish($, 'a1')

  const text = filesText(world)
  expect(text.match(/Add paging/g)).toHaveLength(2)
  expect(text).not.toContain('Job a1')
})

test('the file comes from the log mark alone, and only for its own session', async ($, on) => {
  const world = boot(on, { env })
  await start($)
  await openActions($)
  await spawn($, 'a1', 'agent-team:explorer', { description: 'first job' })
  await finish($, 'a1')
  const [first = ''] = logFiles(world)

  // the same session appends to the file the mark names: no variable of the module holds it
  await spawn($, 'a2', 'agent-team:explorer', { description: 'second job' })
  await finish($, 'a2')
  expect(new Set(logFiles(world))).toEqual(new Set([first]))

  // another session id never writes into it
  await spawn($, 'a3', 'agent-team:explorer', { description: 'third job' })
  await $.session.end({ reason: 'other', sessionId: 'other-session', resume: { id: 'other-session' } })
  expect(new Set(logFiles(world)).size).toBe(2)
  expect(world.files[first]).not.toContain('third job')
})

test('the third round is the last, and a fourth stops and asks', async ($, on) => {
  boot(on)
  await start($)
  await openActions($)
  await spawn($, 'a1', 'agent-team:implementer')
  for (let i = 1; i <= 2; i++) {
    await finish($, 'a1')
    expect(await contextOfSend($, 'a1')).toEqual([expect.stringContaining(`starts fix round ${i} of 3; stop and ask the user at 3`)])
    await wake($, 'a1', 'agent-team:implementer')
  }
  await finish($, 'a1')
  expect(await contextOfSend($, 'a1')).toEqual([
    expect.stringContaining('starts fix round 3 of 3; this is the last fix round (3 of 3): if it does not fix it, stop and ask the user.'),
  ])
  await wake($, 'a1', 'agent-team:implementer')
  await finish($, 'a1')
  expect(await contextOfSend($, 'a1')).toEqual([
    'agent-team: implementer a1 is past the 3-round limit (round 4): stop and ask the user before continuing, saying what keeps failing.',
  ])
})
