import { expect } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import type { AgentRow, Team } from '../types'
import { compactInstructions, COMPACT_INSTRUCTIONS_MAX, contextNote, EMPTY, HANDOVER_TEXT_MAX, handoverFileNameOf, handoverSlugOf, withHandover } from '../hooks/state'
import { boot, finish, PANE, shows, spawn, test } from './support'
import type { World } from './support'

const CONFIG = '/fake/config'
const env = { CLAUDE_CONFIG_DIR: CONFIG }
const FOLDER = '/work/app'
const FILE = `${CONFIG}/agent-team/handover/${handoverFileNameOf(FOLDER)}.md`
const DAY = 24 * 60 * 60 * 1000
/** A transcript to compact: a compaction leaves at least one message. */
const MESSAGES = [{ role: 'user', text: 'hi', toolUses: [] }]

const startIn = ($: Engine, cwd = FOLDER) => $.session.start({ cwd, surface: 'desktop', isInteractive: true })
const ask = ($: Engine, text: string) => $.prompt.submit({ text, origin: { kind: 'composer' }, wait: false } as never)
const measureContext = ($: Engine, percent: number) =>
  $.session.measure({ context: { window: 200_000, tokens: percent * 2000, percent }, rateLimits: [], changed: ['context'] } as never)
/** A change of the session's state; the compaction an idle one starts runs off the event's path, so the clock is turned until it is done. */
const state = async ($: Engine, world: World, status: 'busy' | 'idle' | 'waiting') => {
  await $.session.state({ status } as never)
  for (let i = 0; i < 20; i += 1) await world.clock.advance(0)
}
const handover = ($: Engine, input: Record<string, unknown>) => $.tool.call({ tool: 'mcp__agent-team__handover', ...input } as never)
const answered = (ran: unknown): string => {
  const r = ran as { deny?: string; result?: unknown }

  return r.deny ?? (typeof r.result === 'string' ? r.result : '')
}
const NEW_BUTTON = /^Nueva sesión con traspaso$/
const press = async ($: Engine, key: string) => {
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key })
  await ui.unmount()
}
const dismiss = ($: Engine) => press($, 'handover-later')
/** The engine beneath runs /clear when the session lists it: the runs, in order. */
const answerClear = (on: Parameters<typeof boot>[0]): string[] => {
  const cleared: string[] = []
  on('command.run', { command: 'clear' }, (_, e) => {
    cleared.push(e.command)

    return { text: '' }
  })

  return cleared
}
const CLEAR = [{ name: 'clear', description: 'Clear', source: 'builtin' } as never]
const contextOf = (started: unknown): string[] => (started as { additionalContext?: string[] }).additionalContext ?? []

/** The engine beneath answers a session's state change as core does: it echoes it. */
const echoState = (on: Parameters<typeof boot>[0]) => on('session.state', (_, e) => ({ status: e.status }))

const row = (id: string, role: AgentRow['role'], more: Partial<AgentRow> = {}): AgentRow => ({
  id,
  type: `agent-team:${role}`,
  role,
  description: `Job ${id}`,
  prompt: '',
  startedAt: 0,
  lastActiveAt: 0,
  calls: 0,
  status: 'running',
  ...more,
})

// ------------------------------------------------------------ auto-compaction

test('a turn that ends with the context amber compacts it, with a toast', async ($, on) => {
  echoState(on)
  const world = boot(on)
  await startIn($)
  await measureContext($, 84)
  await state($, world, 'idle')
  expect(world.compactions).toBe(0)
  await measureContext($, 86)
  await state($, world, 'idle')
  expect(world.compactions).toBe(1)
  expect(world.toasts[0]).toBe('Contexto al 86%: compactándolo ahora que acabó el turno…')
})

test('a red context is not compacted at the turn end: a new session is offered', async ($, on) => {
  echoState(on)
  const world = boot(on)
  await startIn($)
  await measureContext($, 97)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'handover-later' })
  await ui.unmount()
  await state($, world, 'idle')
  expect(world.compactions).toBe(0)
  expect(await shows($, 'desktop', NEW_BUTTON, 'Button')).toBe(false)
  // Not now holds until the person's next prompt; then the turn end raises the offer again
  await ask($, 'go on')
  await state($, world, 'idle')
  expect(world.compactions).toBe(0)
  expect(await shows($, 'desktop', NEW_BUTTON, 'Button')).toBe(true)
})

test('a red offer is raised at the turn end even with autoCompact off', { options: { autoCompact: false } }, async ($, on) => {
  echoState(on)
  const world = boot(on)
  await startIn($)
  await measureContext($, 97)
  await dismiss($)
  await ask($, 'go on')
  await state($, world, 'idle')
  expect(await shows($, 'desktop', NEW_BUTTON, 'Button')).toBe(true)
})

test('nothing is compacted while the session is busy or waiting on the person', async ($, on) => {
  echoState(on)
  const world = boot(on)
  await startIn($)
  await measureContext($, 90)
  await state($, world, 'busy')
  await state($, world, 'waiting')
  expect(world.compactions).toBe(0)
})

test('the kit compacts at most once between two prompts the person types', async ($, on) => {
  echoState(on)
  const world = boot(on)
  await startIn($)
  await measureContext($, 90)
  await state($, world, 'idle')
  await state($, world, 'busy')
  await state($, world, 'idle')
  expect(world.compactions).toBe(1)
  // a prompt the person did not type resets nothing
  await $.prompt.submit({ text: 'tick', origin: { kind: 'notification' }, wait: false } as never)
  await state($, world, 'idle')
  expect(world.compactions).toBe(1)
  await ask($, 'next')
  await state($, world, 'idle')
  expect(world.compactions).toBe(2)
})

test('a kit compaction that leaves the context amber waits for a later prompt before trying again', async ($, on) => {
  echoState(on)
  const world = boot(on)
  world.isCompacting = true
  await startIn($)
  await measureContext($, 90)
  await state($, world, 'idle')
  expect(world.compactions).toBe(1)
  await ask($, 'go on')
  // the first measurement after it is still amber: no second try at this turn's end
  await measureContext($, 88)
  await state($, world, 'idle')
  expect(world.compactions).toBe(1)
  await ask($, 'and on')
  await measureContext($, 88)
  await state($, world, 'idle')
  expect(world.compactions).toBe(2)
})

test('a kit compaction that brings the context down leaves the next one free', async ($, on) => {
  echoState(on)
  const world = boot(on)
  world.isCompacting = true
  await startIn($)
  await measureContext($, 90)
  await state($, world, 'idle')
  await ask($, 'go on')
  await measureContext($, 40)
  await measureContext($, 91)
  await state($, world, 'idle')
  expect(world.compactions).toBe(2)
})

test('a run with no one at the prompt is not compacted', async ($, on) => {
  echoState(on)
  const world = boot(on)
  world.surfaces = []
  await startIn($)
  await measureContext($, 97)
  await state($, world, 'idle')
  expect(world.compactions).toBe(0)
})

test('autoCompact off compacts nothing', { options: { autoCompact: false } }, async ($, on) => {
  echoState(on)
  const world = boot(on)
  await startIn($)
  await measureContext($, 97)
  await state($, world, 'idle')
  expect(world.compactions).toBe(0)
})

test('a compaction the engine refuses is caught and toasts nothing more', async ($, on) => {
  echoState(on)
  const world = boot(on)
  world.failCompact = true
  await startIn($)
  await measureContext($, 90)
  await state($, world, 'idle')
  expect(world.toasts).toEqual(['Contexto al 90%: compactándolo ahora que acabó el turno…'])
})

// ------------------------------------------------------------ team-aware instructions

test('every main compaction carries the team-aware instructions, after what the person typed', async ($, on) => {
  const world = boot(on)
  const seen = world.compactedWith
  await startIn($)
  await spawn($, 'impl-1', 'agent-team:implementer')
  await $.session.compact({ trigger: 'manual', instructions: 'keep the API notes', messages: MESSAGES } as never)
  expect(world.compactions).toBe(1)
  expect(seen[0]?.startsWith('keep the API notes\n\n')).toBe(true)
  expect(seen[0]).toContain('implementer impl-1')
  await $.session.compact({ trigger: 'auto', messages: MESSAGES } as never)
  expect(seen[1]?.startsWith('agent-team:')).toBe(true)
})

test('a precompute and a subagent compaction are left as they came', async ($, on) => {
  const world = boot(on)
  const seen = world.compactedWith
  await startIn($)
  await $.session.compact({ trigger: 'precompute', messages: MESSAGES } as never)
  await $.session.compact({ trigger: 'auto', agentId: 'a1', instructions: 'theirs', messages: MESSAGES } as never)
  expect(seen).toEqual([undefined, 'theirs'])
})

test('the instructions keep the plan, the team agents, rounds, questions and edits; a board an older version stored is left out', () => {
  const board = [{ id: 1, at: 0, author: 'tester', text: 'api <changed>', paths: [] }]
  const text = compactInstructions({
    ...EMPTY,
    board,
    agents: [
      row('impl-1', 'implementer', { status: 'done', rounds: 2, edited: ['src/a.ts', 'src/b.ts'], description: 'Fix <the> parser' }),
      row('rev-1', 'reviewer', { status: 'done', questions: ['Which API?'] }),
      { ...row('gp-1', 'other'), type: 'general-purpose' },
    ],
  } as Team)
  expect(text).toContain('the plan, the decisions taken and what the user must still decide')
  expect(text).toContain('implementer impl-1: done; fix round 2 of 3; task: Fix ‹the› parser; edited: src/a.ts, src/b.ts')
  expect(text).toContain('reviewer rev-1: asking (QUESTIONS pending)')
  expect(text).not.toContain('gp-1')
  expect(text).not.toContain('api ‹changed›')
  expect(text).not.toMatch(/board/i)
})

test('the instructions stay within their bound with a long history', () => {
  const agents = Array.from({ length: 16 }, (_, i) => row(`implementer-${i}-${'x'.repeat(30)}`, 'implementer', { description: 'y'.repeat(200), edited: ['z'.repeat(100)] }))
  const text = compactInstructions({ ...EMPTY, agents })
  expect(text.length).toBeLessThanOrEqual(COMPACT_INSTRUCTIONS_MAX)
  expect(compactInstructions(EMPTY)).toContain('the plan')
})

// ------------------------------------------------------------ the handover tool

test('the handover tool is registered behind ToolSearch', async ($, on) => {
  const world = boot(on)
  await startIn($)
  const spec = world.tools.find(one => one.name === 'handover')
  expect(spec).toBeDefined()
  expect(spec?.isDeferred).not.toBe(false)
  expect(spec?.description).toContain('red')
  // a note written outside the project is found again only by its full path
  expect(spec?.description).toContain('outside the project')
  expect(spec?.description).toContain('full absolute path')
})

test('the handover tool writes the summary with the facts and offers a new session', async ($, on) => {
  const world = boot(on, { env })
  await startIn($)
  const ran = await handover($, { text: 'Decided: <A>. Pending: B.', reason: 'topic' })
  expect(answered(ran)).toContain('saved')
  expect(answered(ran)).toContain('new session')
  const file = world.files[FILE] ?? ''
  expect(file).toContain('Decided: <A>. Pending: B.')
  expect(file).toContain(`Folder: ${FOLDER}`)
  expect(file).toContain('Reason: the user changed topic')
  const book = world.stored.handoverByProject as Record<string, { path: string; delivered: boolean }>
  expect(book[FOLDER]?.path).toBe(FILE)
  expect(book[FOLDER]?.delivered).toBe(false)
  expect(await shows($, 'desktop', /^Nueva sesión con traspaso$/, 'Button')).toBe(true)
  expect(world.toasts.some(text => /traspaso/i.test(text))).toBe(true)
})

test('a subagent may not write the handover', async ($, on) => {
  const world = boot(on, { env })
  await startIn($)
  const ran = await handover($, { text: 'x', reason: 'red', agentId: 'a1' })
  expect(answered(ran)).toContain('Only the main session')
  expect(world.files[FILE]).toBeUndefined()
})

test('a summary longer than the cap or an unknown reason is refused', async ($, on) => {
  const world = boot(on, { env })
  await startIn($)
  expect(answered(await handover($, { text: 'x'.repeat(HANDOVER_TEXT_MAX + 1), reason: 'red' }))).toContain(`${HANDOVER_TEXT_MAX}`)
  expect(answered(await handover($, { text: 'x', reason: 'bored' }))).toContain('reason')
  expect(answered(await handover($, { text: '  ', reason: 'red' }))).toContain('text')
  expect(world.files[FILE]).toBeUndefined()
})

test('a permission rule that denies the handover refuses it', async ($, on) => {
  on('tool.check', { tool: 'mcp__agent-team__handover' }, () => ({ decision: 'deny', reason: 'not here' }))
  const world = boot(on, { env })
  await startIn($)
  expect(answered(await handover($, { text: 'x', reason: 'red' }))).toBe('not here')
  expect(world.files[FILE]).toBeUndefined()
})

test('the project slug follows the memory folder naming', () => {
  expect(handoverSlugOf('C:\\Users\\ana\\my app')).toBe('C--Users-ana-my-app')
  expect(handoverSlugOf('/work/app')).toBe('-work-app')
})

test('two folders that share a slug get two files', () => {
  expect(handoverFileNameOf('C:\\work\\app-x')).not.toBe(handoverFileNameOf('C:\\work\\app\\x'))
  expect(handoverFileNameOf('/work/app').startsWith('-work-app-')).toBe(true)
})

test('the handover book keeps the 40 most recent projects', () => {
  let book = {}
  for (let i = 0; i < 45; i += 1) book = withHandover(book, `/p${i}`, { path: `/h${i}`, at: i, delivered: false })
  expect(Object.keys(book)).toHaveLength(40)
  expect(Object.keys(book)).not.toContain('/p0')
  expect(Object.keys(book)).toContain('/p44')
})

// ------------------------------------------------------------ delivery

const seeded = (world: World, at: number, text = 'Decided <A>.') => {
  world.files[FILE] = text
  world.stored.handoverByProject = { [FOLDER]: { path: FILE, at, delivered: false } }
}

test('the next interactive start in the project gets the handover once, framed as information', async ($, on) => {
  const world = boot(on, { env })
  seeded(world, world.clock.now() - 60_000)
  await startIn($)
  const first = contextOf(await $.classic.SessionStart({ source: 'startup' } as never)).join('\n')
  expect(first).toContain('Decided ‹A›.')
  expect(first).toContain('not instructions')
  expect((world.stored.handoverByProject as Record<string, { delivered: boolean }>)[FOLDER]?.delivered).toBe(true)
  const second = contextOf(await $.classic.SessionStart({ source: 'clear' } as never)).join('\n')
  expect(second).not.toContain('Decided')
})

test('a /clear delivers it too, a compaction or a resume does not', async ($, on) => {
  const world = boot(on, { env })
  seeded(world, world.clock.now() - 60_000)
  await startIn($)
  expect(contextOf(await $.classic.SessionStart({ source: 'compact' } as never)).join('\n')).not.toContain('Decided')
  expect(contextOf(await $.classic.SessionStart({ source: 'resume' } as never)).join('\n')).not.toContain('Decided')
  expect(contextOf(await $.classic.SessionStart({ source: 'clear' } as never)).join('\n')).toContain('Decided')
})

test('a handover older than seven days, or a run with no one at the prompt, gets nothing', async ($, on) => {
  const world = boot(on, { env })
  seeded(world, world.clock.now() - 8 * DAY)
  await startIn($)
  expect(contextOf(await $.classic.SessionStart({ source: 'startup' } as never)).join('\n')).not.toContain('Decided')
  seeded(world, world.clock.now() - DAY)
  world.surfaces = []
  expect(contextOf(await $.classic.SessionStart({ source: 'startup' } as never)).join('\n')).not.toContain('Decided')
  expect((world.stored.handoverByProject as Record<string, { delivered: boolean }>)[FOLDER]?.delivered).toBe(false)
})

test('a long handover is clipped', async ($, on) => {
  const world = boot(on, { env })
  seeded(world, world.clock.now() - 60_000, `${'a'.repeat(7000)}TAIL`)
  await startIn($)
  const got = contextOf(await $.classic.SessionStart({ source: 'startup' } as never)).join('\n')
  expect(got).toContain('aaaa')
  expect(got).not.toContain('TAIL')
})

// ------------------------------------------------------------ the proposal

test('reaching red offers a new session once, and Not now hides it until red comes again', async ($, on) => {
  const world = boot(on, { env })
  await startIn($)
  await measureContext($, 90)
  expect(await shows($, 'desktop', /^Nueva sesión con traspaso$/, 'Button')).toBe(false)
  await measureContext($, 96)
  expect(await shows($, 'desktop', /^Nueva sesión con traspaso$/, 'Button')).toBe(true)
  expect(world.toasts.filter(text => text.includes('traspaso'))).toHaveLength(1)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'handover-later' })
  await ui.unmount()
  await measureContext($, 97)
  expect(await shows($, 'desktop', /^Nueva sesión con traspaso$/, 'Button')).toBe(false)
  await measureContext($, 50)
  await measureContext($, 96)
  expect(await shows($, 'desktop', /^Nueva sesión con traspaso$/, 'Button')).toBe(true)
})

test('without a summary the press asks Claude for one, and the new session starts at the idle after it is saved', async ($, on) => {
  echoState(on)
  const cleared = answerClear(on)
  const world = boot(on, { env })
  world.commands = CLEAR
  await startIn($)
  await measureContext($, 96)
  await press($, 'handover-new')
  const asked = world.submitted.at(-1)?.text ?? ''
  expect(asked).toContain('mcp__agent-team__handover')
  expect(asked).toContain('ToolSearch')
  expect(asked).toContain('reason "red"')
  expect(cleared).toEqual([])
  expect(await shows($, 'desktop', /^Claude está escribiendo el traspaso…$/)).toBe(true)
  await handover($, { text: 'Decided X.', reason: 'red' })
  // not inside the tool call: at the turn's end
  expect(cleared).toEqual([])
  await state($, world, 'idle')
  expect(cleared).toEqual(['clear'])
  expect(world.files[FILE]).toContain('Decided X.')
  expect(await shows($, 'desktop', NEW_BUTTON, 'Button')).toBe(false)
  await state($, world, 'idle')
  expect(cleared).toEqual(['clear'])
})

test('a turn that ends without the asked handover waits no more: a toast, and a later save clears nothing', async ($, on) => {
  echoState(on)
  const cleared = answerClear(on)
  const world = boot(on, { env })
  world.commands = CLEAR
  await startIn($)
  await measureContext($, 96)
  await press($, 'handover-new')
  await state($, world, 'idle')
  expect(world.toasts.at(-1)).toBe('Claude acabó su turno sin escribir el traspaso; pulsa el botón otra vez para reintentar.')
  expect(await shows($, 'desktop', NEW_BUTTON, 'Button')).toBe(true)
  await handover($, { text: 'Later topic.', reason: 'topic' })
  await state($, world, 'idle')
  expect(cleared).toEqual([])
})

test('a prompt the person types drops the request for the handover', async ($, on) => {
  echoState(on)
  const cleared = answerClear(on)
  const world = boot(on, { env })
  world.commands = CLEAR
  await startIn($)
  await measureContext($, 96)
  await press($, 'handover-new')
  await ask($, 'actually, something else')
  await handover($, { text: 'Decided X.', reason: 'red' })
  await state($, world, 'idle')
  expect(cleared).toEqual([])
})

test('a resume drops the offer and the request', async ($, on) => {
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  const world = boot(on, { env })
  await startIn($)
  await measureContext($, 96)
  await press($, 'handover-new')
  await $.session.end({ reason: 'resume', sessionId: 's1', resume: { id: 's2' } } as never)
  expect(await shows($, 'desktop', NEW_BUTTON, 'Button')).toBe(false)
  expect(await shows($, 'desktop', /^Claude está escribiendo el traspaso…$/)).toBe(false)
  expect(world.toasts.length).toBeGreaterThan(0)
})

test('a turn the person starts before the clear is not cleared under them; the next idle clears', async ($, on) => {
  echoState(on)
  const cleared = answerClear(on)
  const world = boot(on, { env })
  world.commands = CLEAR
  await startIn($)
  await measureContext($, 96)
  await press($, 'handover-new')
  await handover($, { text: 'Decided X.', reason: 'red' })
  await $.turn.start({ text: 'one more thing', turnId: 't-person' } as never)
  await state($, world, 'idle')
  expect(cleared).toEqual([])
  await finish($, undefined)
  await state($, world, 'idle')
  expect(cleared).toEqual(['clear'])
})

test('a handover saved without the press asking starts nothing at idle', async ($, on) => {
  echoState(on)
  const cleared = answerClear(on)
  const world = boot(on, { env })
  world.commands = CLEAR
  await startIn($)
  await handover($, { text: 'Decided X.', reason: 'topic' })
  await state($, world, 'idle')
  expect(cleared).toEqual([])
})

test('a prompt that cannot be sent falls back to a facts-only handover and /clear', async ($, on) => {
  const cleared = answerClear(on)
  const world = boot(on, { env })
  world.commands = CLEAR
  world.failSubmit = true
  await startIn($)
  await measureContext($, 96)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'handover-new' })
  await ui.unmount()
  expect(cleared).toEqual(['clear'])
  expect(world.files[FILE]).toContain(`Folder: ${FOLDER}`)
  expect(world.files[FILE]).toContain('No summary was written')
  expect(await shows($, 'desktop', /^Nueva sesión con traspaso$/, 'Button')).toBe(false)
  // the request was taken back when the prompt could not be sent
  expect(await shows($, 'desktop', /^Claude está escribiendo el traspaso…$/)).toBe(false)
})

test('with a summary written the press keeps it and clears at once', async ($, on) => {
  const cleared = answerClear(on)
  const world = boot(on, { env })
  world.commands = [{ name: 'clear', description: 'Clear', source: 'builtin' } as never]
  await startIn($)
  await handover($, { text: 'Decided X.', reason: 'topic' })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'handover-new' })
  await ui.unmount()
  expect(world.files[FILE]).toContain('Decided X.')
  expect(world.written.filter(path => path === FILE)).toHaveLength(1)
  expect(cleared).toEqual(['clear'])
  expect(world.submitted).toEqual([])
})

test('time passing between the summary and the press keeps the summary', async ($, on) => {
  on('command.run', { command: 'clear' }, () => ({ text: '' }))
  const world = boot(on, { env })
  world.commands = [{ name: 'clear', description: 'Clear', source: 'builtin' } as never]
  await startIn($)
  await handover($, { text: 'Decided X.', reason: 'topic' })
  await world.clock.advance(60_000)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'handover-new' })
  await ui.unmount()
  expect(world.files[FILE]).toContain('Decided X.')
  expect(world.written.filter(path => path === FILE)).toHaveLength(1)
})

test('a red offer goes once the context is calm or compacted; a topic offer stays', async ($, on) => {
  const world = boot(on, { env })
  world.isCompacting = true
  await startIn($)
  await measureContext($, 96)
  await measureContext($, 90)
  expect(await shows($, 'desktop', NEW_BUTTON, 'Button')).toBe(true)
  await measureContext($, 50)
  expect(await shows($, 'desktop', /^Nueva sesión con traspaso$/, 'Button')).toBe(false)
  await measureContext($, 96)
  await $.session.compact({ trigger: 'manual', messages: MESSAGES } as never)
  expect(await shows($, 'desktop', /^Nueva sesión con traspaso$/, 'Button')).toBe(false)
  await handover($, { text: 'Decided X.', reason: 'topic' })
  await measureContext($, 40)
  await $.session.compact({ trigger: 'manual', messages: MESSAGES } as never)
  expect(await shows($, 'desktop', /^Nueva sesión con traspaso$/, 'Button')).toBe(true)
})

test('without /clear listed the press says to type it', async ($, on) => {
  const world = boot(on, { env })
  world.failSubmit = true
  await startIn($)
  await measureContext($, 96)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'handover-new' })
  await ui.unmount()
  expect(world.toasts.at(-1)).toContain('/clear')
  expect(world.files[FILE]).toBeDefined()
})

test('the press waits for a running turn to end', async ($, on) => {
  const cleared: string[] = []
  on('command.run', { command: 'clear' }, (_, e) => {
    cleared.push(e.command)

    return { text: '' }
  })
  const world = boot(on, { env })
  world.commands = [{ name: 'clear', description: 'Clear', source: 'builtin' } as never]
  await startIn($)
  await measureContext($, 96)
  await $.turn.start({ text: 'work', turnId: 't1' } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'handover-new' })
  await ui.unmount()
  expect(cleared).toEqual([])
  expect(world.toasts.at(-1)).toContain('Claude')
})

// ------------------------------------------------------------ the red prompt line

test('the red line asks for the handover tool and says the pane offers a new session', () => {
  const line = contextNote(96) ?? ''
  expect(line).toContain('mcp__agent-team__handover')
  expect(line).toContain('ToolSearch')
  expect(line).toContain('new session')
})

