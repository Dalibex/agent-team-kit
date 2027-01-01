import { expect } from 'claude-code/testing'
import { test, openActions } from './support'
import type { Engine } from 'claude-code/testing'

import { gaugesOf } from '../hooks/drawing'
import { LEVEL_COLOR } from '../hooks/look'
import { TESTS_RULE, compactNotes, EMPTY, hasCommandOutput, packContext, packsFrom, roundNote, teamRowAddressed, textHash } from '../hooks/state'
import { contextLimitOf, contextOfUsage } from '../hooks/usage'
import type { AgentRow } from '../types'
import { boot, PANE, shows, spawn, start } from './support'

/** Sends a prompt the way the person's Enter does. */
const ask = ($: Engine, text: string) => $.prompt.submit({ text, origin: { kind: 'composer' }, wait: false } as never)

/** Calls the model's pack tool. */
const packTool = ($: Engine, input: Record<string, unknown>) => $.tool.call({ tool: 'mcp__agent-team__skill_packs', ...input } as never)

/** The text a tool call answered the model with, an error's too. */
const answered = (ran: unknown): string => {
  const r = ran as { text?: string; deny?: string; result?: unknown }

  return r.text ?? r.deny ?? (typeof r.result === 'string' ? r.result : '')
}

/** Ends an agent's turn with `answer` as its report. */
const report = ($: Engine, agentId: string, answer: string) =>
  $.turn.complete({ answer, durationMs: 1000, isAborted: false, turnId: `turn-${agentId}`, agentId, reason: 'answer' } as never)

/** One continuation as the engine raises it: the resume spawn, then the agent's own turn. */
const wake = async ($: Engine, id: string, type: string) => {
  await spawn($, id, type, { prompt: 'again', resume: { agentId: id } })
  await $.turn.start({ text: 'again', turnId: `t-${id}-${Math.random()}`, agentId: id } as never)
}

const COMMANDS = [
  { name: 'code-review', description: 'Reviews', source: 'user' },
  { name: 'frontend-design:frontend-design', description: 'Design', source: 'plugin' },
]

// ------------------------------------------------------------ the pack tool

test('the pack tool is registered at session start with a short description and its actions', async ($, on) => {
  const world = boot(on)
  await start($)
  await openActions($)
  const tool = world.tools.find(one => one.name === 'skill_packs')
  expect(tool).toBeDefined()
  expect((tool?.description ?? '').length).toBeLessThan(450)
  expect(JSON.stringify(tool?.inputSchema)).toContain('"enum":["list","create","rename","add","remove","set","split","audit","delete","enable","zone","about","group","move"]')
})

test('the pack tool creates, lists, adds, removes, sets, renames and deletes packs in the store the pane reads', async ($, on) => {
  const world = boot(on, { store: { tab: 'skills' } })
  world.commands = COMMANDS as never
  await start($)
  await openActions($)

  const made = await packTool($, { action: 'create', name: '  Web   work ', skills: ['code-review'] })
  expect(answered(made)).toContain('Created:')
  const id = packsFrom(world.stored.skillPacks2)[0]?.id ?? ''
  expect(packsFrom(world.stored.skillPacks2)[0]).toEqual({ id, name: 'Web work', skills: ['code-review'] })
  // the pane shows it at once
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(String((await ui.find({ type: 'Button', key: 'pack-btn-0' }))?.props.label)).toBe('Web work (1)')
  await ui.unmount()

  await packTool($, { action: 'add', pack: 'Web work', skills: ['frontend-design:frontend-design', 'code-review'] })
  expect(packsFrom(world.stored.skillPacks2)[0]?.skills).toEqual(['code-review', 'frontend-design:frontend-design'])
  // the list names the pack without its skills; asked for the pack, it gives them exactly
  const listed = answered(await packTool($, { action: 'list' }))
  expect(listed).toContain(`- id ${id}, "Web work" (2)`)
  expect(listed).not.toContain('"code-review"')
  expect(answered(await packTool($, { action: 'list', pack: 'Web work' }))).toBe(`Skill pack:\n- id ${id}, "Web work" (2): "code-review", "frontend-design:frontend-design"`)
  expect(answered(await packTool($, { action: 'list', pack: 'ghost' }))).toBe('No pack "ghost".')

  await packTool($, { action: 'remove', pack: id, skills: ['code-review'] })
  expect(packsFrom(world.stored.skillPacks2)[0]?.skills).toEqual(['frontend-design:frontend-design'])
  await packTool($, { action: 'set', pack: id, skills: ['code-review'] })
  expect(packsFrom(world.stored.skillPacks2)[0]?.skills).toEqual(['code-review'])
  await packTool($, { action: 'rename', pack: id, name: 'Review' })
  expect(packsFrom(world.stored.skillPacks2)[0]?.name).toBe('Review')

  // a delete asks the person on a card in the pane; their Delete deletes it
  const deleted = answered(await packTool($, { action: 'delete', pack: 'Review' }))
  expect(deleted).toContain('"Review"')
  expect(packsFrom(world.stored.skillPacks2)[0]?.name).toBe('Review')
  await pressPane($, `pack-delete-yes-${id}`)
  expect(packsFrom(world.stored.skillPacks2)[0]).toBeNull()
})

test('the pack tool leaves out skills the session does not have, says which, and does the rest', async ($, on) => {
  const world = boot(on)
  world.commands = COMMANDS as never
  await start($)
  await openActions($)
  const made = answered(await packTool($, { action: 'create', name: 'Mixed', skills: ['code-review', 'gone'] }))
  expect(made).toContain('Not installed in this session, left out: gone.')
  expect(packsFrom(world.stored.skillPacks2)[0]?.skills).toEqual(['code-review'])
})

test('the pack tool keeps a skill that ships with Claude Code', async ($, on) => {
  const world = boot(on)
  world.commands = [...COMMANDS, { name: 'plugin-authoring', description: 'Mods', source: 'builtin' }] as never
  await start($)
  await openActions($)
  const made = answered(await packTool($, { action: 'create', name: 'Mods', skills: ['plugin-authoring'] }))
  expect(made).not.toContain('Not installed')
  expect(packsFrom(world.stored.skillPacks2)[0]?.skills).toEqual(['plugin-authoring'])
  const added = answered(await packTool($, { action: 'add', pack: 'Mods', skills: ['code-review'] }))
  expect(added).not.toContain('Not installed')
  expect(packsFrom(world.stored.skillPacks2)[0]?.skills).toEqual(['plugin-authoring', 'code-review'])
})

test('the pack tool refuses what it cannot do, with a reason', async ($, on) => {
  const full = Array.from({ length: 48 }, (_, i) => ({ id: `p${i}`, name: `P${i}`, skills: [] }))
  const world = boot(on, { store: { skillPacks: [{ id: 'a', name: 'Same', skills: [] }, { id: 'b', name: 'Same', skills: [] }] } })
  await start($)
  await openActions($)
  expect(answered(await packTool($, { action: 'add', pack: 'Same', skills: ['x'] }))).toContain('Several packs are named "Same": use its id.')
  expect(answered(await packTool($, { action: 'delete', pack: 'nope' }))).toContain('No pack "nope".')
  expect(answered(await packTool($, { action: 'create', name: 'Same' }))).toContain('A pack is already named "Same".')
  expect(answered(await packTool($, { action: 'create', name: '   ' }))).toContain('Give the pack a name.')
  world.stored.skillPacks2 = full
  expect(answered(await packTool($, { action: 'create', name: 'One more' }))).toContain('All 48 pack slots are taken')
})

/** Presses one button of the pane, on the desktop. */
const pressPane = async ($: Engine, key: string) => {
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key })
  await ui.unmount()
}

/** Finds one element of the pane, on the desktop. */
const findPane = async ($: Engine, query: Record<string, unknown>) => {
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const found = await ui.find(query as never)
  await ui.unmount()

  return found
}

test('the tool\'s delete deletes nothing: it raises a card with the pack, its skills and the projects that use it, and tells the model to wait', async ($, on) => {
  const world = boot(on, {
    store: {
      skillPacks: [{ id: 'p1', name: 'Web', skills: ['code-review', 'frontend-design:frontend-design'] }],
      armedByProject: { '/': { skills: [], packs: ['p1'], at: 1 }, '/other': { skills: [], packs: ['p1'], at: 1 }, '/none': { skills: [], packs: [], at: 1 } },
      packZones: { '/third': { p1: ['src/**'] }, '/other': { p1: ['web/**'] } },
    },
  })
  world.commands = COMMANDS as never
  await start($)
  await openActions($)
  const ran = answered(await packTool($, { action: 'delete', pack: 'Web' }))
  expect(ran).toContain('Asked the person to delete the pack "Web" in the agent-team pane')
  expect(ran).toContain('Wait for them.')
  expect(packsFrom(world.stored.skillPacks2)[0]?.name).toBe('Web')
  expect(await findPane($, { type: 'Text', text: /^Claude pide borrar el pack "Web"$/ })).toBeDefined()
  expect(await findPane($, { type: 'Text', text: /^Skills: 2 · proyectos que lo eligen o le dan una zona: 3$/ })).toBeDefined()
  expect(await findPane($, { type: 'Button', key: 'pack-delete-yes-p1' })).toBeDefined()
  // an unknown pack is refused as before, and raises no card
  expect(answered(await packTool($, { action: 'delete', pack: 'nope' }))).toContain('No pack "nope".')
  expect(await findPane($, { type: 'Button', key: 'pack-delete-yes-nope' })).toBeUndefined()
})

test('Delete on the card deletes the pack through the pane\'s own path, and the model hears so on the next prompt', async ($, on) => {
  const world = boot(on, { store: { skillPacks: [{ id: 'p1', name: 'Web', skills: ['code-review'] }], armedByProject: { '/': { skills: [], packs: ['p1'], at: 1 } }, packZones: { '/': { p1: ['src/**'] } } } })
  world.commands = COMMANDS as never
  await start($)
  await openActions($)
  await packTool($, { action: 'delete', pack: 'p1' })
  await pressPane($, 'pack-delete-yes-p1')
  expect(packsFrom(world.stored.skillPacks2)[0]).toBeNull()
  expect(world.stored.packZones).toEqual({})
  expect(await findPane($, { type: 'Button', key: 'pack-delete-yes-p1' })).toBeUndefined()
  await ask($, 'hola')
  expect(world.submitted.at(-1)?.context).toContain('The person deleted the pack "Web" in the agent-team pane.')
  await ask($, 'otra')
  expect((world.submitted.at(-1)?.context ?? []).some(line => line.includes('deleted the pack'))).toBe(false)
})

test('Keep on the card drops it and keeps the pack, and the model hears so on the next prompt', async ($, on) => {
  const world = boot(on, { store: { skillPacks: [{ id: 'p1', name: 'Web', skills: [] }] } })
  world.commands = COMMANDS as never
  await start($)
  await openActions($)
  await packTool($, { action: 'delete', pack: 'p1' })
  await pressPane($, 'pack-delete-no-p1')
  expect(packsFrom(world.stored.skillPacks2)[0]?.name).toBe('Web')
  expect(await findPane($, { type: 'Button', key: 'pack-delete-yes-p1' })).toBeUndefined()
  await ask($, 'hola')
  expect(world.submitted.at(-1)?.context).toContain('The person kept the pack "Web": it was not deleted.')
})

test('the delete card shows the pack\'s name as it is now, after a rename', async ($, on) => {
  boot(on, { store: { skillPacks: [{ id: 'p1', name: 'Web', skills: [] }] } })
  await start($)
  await openActions($)
  await packTool($, { action: 'delete', pack: 'p1' })
  await packTool($, { action: 'rename', pack: 'p1', name: 'Review' })
  expect(await findPane($, { type: 'Text', text: /^Claude pide borrar el pack "Review"$/ })).toBeDefined()
  expect(await findPane($, { type: 'Text', text: /^Claude pide borrar el pack "Web"$/ })).toBeUndefined()
})

test('a pack deleted in the pane takes its delete card with it, and no note follows', async ($, on) => {
  const world = boot(on, { store: { tab: 'skills', skillPacks: [{ id: 'p1', name: 'Web', skills: [] }] } })
  await start($)
  await openActions($)
  await packTool($, { action: 'delete', pack: 'p1' })
  await pressPane($, 'skills-edit')
  await pressPane($, 'pack-btn-0')
  await pressPane($, 'pack-delete')
  await pressPane($, 'pack-delete')
  expect(packsFrom(world.stored.skillPacks2)[0]).toBeNull()
  expect(await findPane($, { type: 'Button', key: 'pack-delete-yes-p1' })).toBeUndefined()
  await ask($, 'hola')
  expect((world.submitted.at(-1)?.context ?? []).some(line => line.includes('the pack'))).toBe(false)
})

test('a card answered for a pack another window deleted is dropped with no note', async ($, on) => {
  const world = boot(on, { store: { skillPacks: [{ id: 'p1', name: 'Web', skills: [] }] } })
  await start($)
  await openActions($)
  await packTool($, { action: 'delete', pack: 'p1' })
  world.stored.skillPacks2 = [null]
  await pressPane($, 'pack-delete-no-p1')
  expect(await findPane($, { type: 'Button', key: 'pack-delete-yes-p1' })).toBeUndefined()
  await ask($, 'hola')
  expect((world.submitted.at(-1)?.context ?? []).some(line => line.includes('the pack'))).toBe(false)
})

test('a pack the tool deletes loses its pick, and the pane leaves it if it was open', async ($, on) => {
  const world = boot(on, {
    store: { tab: 'skills', skillPacks: [{ id: 'p1', name: 'Web', skills: ['code-review'] }], armedByProject: { '/': { skills: [], packs: ['p1'], at: 1 } } },
  })
  await start($)
  await openActions($)
  let ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'skills-edit' })
  await ui.unmount()
  ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'pack-btn-0' })
  await ui.unmount()
  await packTool($, { action: 'delete', pack: 'p1' })
  await pressPane($, 'pack-delete-yes-p1')
  ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Button', key: 'pack-delete' })).toBeUndefined()
  await ui.unmount()
  // the prompt offers no pack: only the note that the person deleted it
  await ask($, 'hola')
  expect(world.submitted.at(-1)?.context).toEqual(['The person deleted the pack "Web" in the agent-team pane.'])
})

// ------------------------------------------------------------ after a compaction

/** What a SessionStart hands the model beside the lead's own context (the rules and the tests rule), which every new conversation gets. */
const notesOf = (started: unknown): string[] =>
  ((started as { additionalContext?: string[] }).additionalContext ?? []).filter(text => !text.includes(TESTS_RULE))

test('after a compaction the model reads the skills it had loaded and the agents in fix rounds', async ($, on) => {
  boot(on)
  await start($)
  await openActions($)
  await $.tool.call({ tool: 'Skill', skill: 'code-review' } as never)
  // a skill loaded in an earlier turn still counts: the list outlives the turn
  await $.turn.start({ text: 'next', turnId: 'main-2' } as never)
  await $.tool.call({ tool: 'Skill', skill: 'frontend-design:frontend-design' } as never)
  // a skill whose frontmatter was never seen reloads freely, and moves to the end
  await $.tool.call({ tool: 'Skill', skill: 'code-review' } as never)
  await spawn($, 'implementer-1', 'agent-team:implementer')
  await report($, 'implementer-1', 'Done.\n```\n3 pass\n```')
  await wake($, 'implementer-1', 'agent-team:implementer')
  await spawn($, 'tester-1', 'agent-team:tester')

  const after = await $.classic.SessionStart({ source: 'compact' } as never)
  const context = notesOf(after)
  expect(context).toHaveLength(1)
  expect(context[0]).toBe(
    'Skills loaded before compaction: frontend-design:frontend-design, code-review. Their text may be gone: reload one only if the current task needs it.\n' +
      'agent-team: implementer implementer-1 is on fix round 1 of 3.',
  )
})

test('a compaction with nothing loaded and no rounds, or a start that is not a compaction, adds nothing', async ($, on) => {
  boot(on)
  await start($)
  await openActions($)
  const quiet = await $.classic.SessionStart({ source: 'compact' } as never)
  expect(notesOf(quiet)).toEqual([])
  await $.tool.call({ tool: 'Skill', skill: 'code-review' } as never)
  const resumed = await $.classic.SessionStart({ source: 'resume' } as never)
  expect((resumed as { additionalContext?: string[] }).additionalContext ?? []).toEqual([])
})

// ------------------------------------------------------------ continuing an agent

test('continuing an ended team agent with SendMessage tells the model the fix round it starts', async ($, on) => {
  boot(on)
  await start($)
  await openActions($)
  await spawn($, 'implementer-1', 'agent-team:implementer', { name: 'builder' })
  await report($, 'implementer-1', 'Done.\n```\n3 pass\n```')
  const first = await $.tool.call({ tool: 'SendMessage', to: 'implementer-1', message: 'Fix the null case.' } as never)
  expect((first as { context?: string[] }).context).toEqual([
    'agent-team: implementer implementer-1 (name "builder") starts fix round 1 of 3; stop and ask the user at 3 or when the same failure repeats twice.',
  ])
  await wake($, 'implementer-1', 'agent-team:implementer')
  await report($, 'implementer-1', 'Done.\n```\n4 pass\n```')
  // by the name it was spawned with too
  const second = await $.tool.call({ tool: 'SendMessage', to: 'builder', message: 'Again.' } as never)
  expect((second as { context?: string[] }).context?.[0]).toContain('starts fix round 2 of 3')
})

test('a resume that resolves to another type (its definition gone after a reload) keeps the known role', async ($, on) => {
  boot(on)
  await start($)
  await openActions($)
  await spawn($, 'implementer-1', 'agent-team:implementer')
  await report($, 'implementer-1', 'Done.\n```\n3 pass\n```')
  await $.tool.call({ tool: 'SendMessage', to: 'implementer-1', message: 'Fix the null case.' } as never)
  await wake($, 'implementer-1', 'general-purpose')
  await report($, 'implementer-1', 'Done.\n```\n4 pass\n```')
  const second = await $.tool.call({ tool: 'SendMessage', to: 'implementer-1', message: 'Again.' } as never)
  expect((second as { context?: string[] }).context?.[0]).toContain('implementer implementer-1 starts fix round 2 of 3')
})

test('SendMessage to an agent outside the team, to a running one or from a subagent adds nothing', async ($, on) => {
  boot(on)
  await start($)
  await openActions($)
  await spawn($, 'other-1', 'general-purpose')
  await report($, 'other-1', 'ok')
  await spawn($, 'tester-1', 'agent-team:tester')
  const outside = await $.tool.call({ tool: 'SendMessage', to: 'other-1', message: 'Hi.' } as never)
  expect((outside as { context?: string[] }).context ?? []).toEqual([])
  const running = await $.tool.call({ tool: 'SendMessage', to: 'tester-1', message: 'Hi.' } as never)
  expect((running as { context?: string[] }).context ?? []).toEqual([])
  await report($, 'tester-1', '```\n1 pass\n```')
  const fromAgent = await $.tool.call({ tool: 'SendMessage', to: 'tester-1', message: 'Hi.', agentId: 'other-1' } as never)
  expect((fromAgent as { context?: string[] }).context ?? []).toEqual([])
})

// ------------------------------------------------------------ reports without command output

test('a command summary or a fenced block counts as command output; prose does not', () => {
  expect(hasCommandOutput('Tests pass.')).toBe(false)
  expect(hasCommandOutput('All good, verified.')).toBe(false)
  expect(hasCommandOutput(' 571 pass\n 0 fail')).toBe(true)
  expect(hasCommandOutput('Ran 12 tests across 3 files.')).toBe(true)
  expect(hasCommandOutput('Tests: 5 passed, 1 failed')).toBe(true)
  expect(hasCommandOutput('The build exited with code 0.')).toBe(true)
  expect(hasCommandOutput('```\nok\n```')).toBe(true)
})

test("an implementer's report without command output warns on its card and, once, on the next prompt", async ($, on) => {
  const world = boot(on)
  await start($)
  await openActions($)
  await spawn($, 'implementer-1', 'agent-team:implementer')
  await report($, 'implementer-1', 'Changes: done. Tests pass.')
  expect(await shows($, 'desktop', /Informe sin salida de comandos/)).toBe(true)

  await ask($, 'sigue')
  expect(world.submitted.at(-1)?.context).toEqual([
    'agent-team: implementer implementer-1 reported without command output; ask for it before accepting.',
  ])
  await ask($, 'otra')
  expect(world.submitted.at(-1)?.context).toEqual([])
  // the card keeps the warning until the agent is woken again
  expect(await shows($, 'desktop', /Informe sin salida de comandos/)).toBe(true)
  await wake($, 'implementer-1', 'agent-team:implementer')
  expect(await shows($, 'desktop', /Informe sin salida de comandos/)).toBe(false)
})

test('a report with output, one that asks, and reviewer or explorer reports are not flagged', async ($, on) => {
  const world = boot(on)
  await start($)
  await openActions($)
  await spawn($, 'tester-1', 'agent-team:tester')
  await report($, 'tester-1', 'Verification:\n 12 pass\n 0 fail')
  await spawn($, 'implementer-1', 'agent-team:implementer')
  await report($, 'implementer-1', 'QUESTIONS:\n1. Which file?')
  await spawn($, 'reviewer-1', 'agent-team:reviewer')
  await report($, 'reviewer-1', 'Looks right.')
  await spawn($, 'explorer-1', 'agent-team:explorer')
  await report($, 'explorer-1', 'Found it in a.ts.')
  expect(await shows($, 'desktop', /Informe sin salida de comandos/)).toBe(false)
  await ask($, 'sigue')
  expect(world.submitted.at(-1)?.context).toEqual([])
})

test('a /clear forgets the skills loaded before it', async ($, on) => {
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  boot(on)
  await start($)
  await openActions($)
  await $.tool.call({ tool: 'Skill', skill: 'code-review' } as never)
  await $.session.end({ reason: 'clear', sessionId: 's1' } as never)
  const after = await $.classic.SessionStart({ source: 'compact' } as never)
  expect(notesOf(after)).toEqual([])
})

// ------------------------------------------------------------ the context warning

/** The main session's measured context, as the engine pushes it after a turn. */
const measureContext = ($: Engine, percent: number) =>
  $.session.measure({ context: { window: 200_000, tokens: percent * 2000, percent }, rateLimits: [], changed: ['context'] } as never)

test('the prompt carries a context line from amber (85 %) and another from red (95 %), none below', async ($, on) => {
  const world = boot(on)
  await start($)
  await openActions($)
  await measureContext($, 84)
  await ask($, 'uno')
  expect(world.submitted.at(-1)?.context).toEqual([])
  await measureContext($, 85.4)
  await ask($, 'dos')
  expect(world.submitted.at(-1)?.context).toEqual(['Context at 85% (amber): finish the current topic before starting another.'])
  await measureContext($, 96)
  await ask($, 'tres')
  expect(world.submitted.at(-1)?.context).toEqual([
    'Context at 96% (red): write a handover with mcp__agent-team__handover (load it with ToolSearch): decisions, current state, what is pending; ' +
      'the pane then offers the user a new session that receives it.',
  ])
  // it rides on every prompt while the context stays there
  await ask($, 'cuatro')
  expect(world.submitted.at(-1)?.context).toHaveLength(1)
})

test('the context bar turns amber at 85 % and red, blinking, at 95 %', () => {
  const ctx = (percent: number) =>
    gaugesOf({ at: 1, windows: [], context: { window: 200_000, tokens: percent * 2000, percent } }, 1).find(g => g.label === 'CTX')
  expect(ctx(84)?.color).not.toBe(LEVEL_COLOR.warm)
  expect(ctx(84)?.isHot).toBe(false)
  expect(ctx(85)?.color).toBe(LEVEL_COLOR.warm)
  expect(ctx(95)?.color).toBe(LEVEL_COLOR.hot)
  expect(ctx(95)?.isHot).toBe(true)
})

// ------------------------------------------------------------ fix round: the pack tool's guards

test('the pack tool refuses a subagent: the packs are the main session\'s', async ($, on) => {
  const world = boot(on)
  world.commands = COMMANDS as never
  await start($)
  await openActions($)
  const ran = await packTool($, { action: 'create', name: 'Sneaky', agentId: 'implementer-1' })
  expect(answered(ran)).toContain('Only the main session can use skill_packs')
  expect(packsFrom(world.stored.skillPacks2 ?? []).every(one => one === null)).toBe(true)
})

test('a pack change is served at tool.run, after the permission check: a deny or an unanswered ask stops it, an allow lets it through, and listing needs no permission', async ($, on) => {
  const world = boot(on, { store: { skillPacks: [{ id: 'p1', name: 'Web', skills: [] }] } })
  world.commands = COMMANDS as never
  await start($)
  await openActions($)
  world.packCheck = { decision: 'deny', reason: 'Denied by rule mcp__agent-team__skill_packs.' }
  // a denied call never reaches tool.run, so nothing changes (it would, were the change served at tool.call, ahead of the check)
  expect(answered(await packTool($, { action: 'delete', pack: 'p1' }))).toContain('Denied by rule mcp__agent-team__skill_packs.')
  expect(packsFrom(world.stored.skillPacks2)[0]?.name).toBe('Web')
  // listing is served at tool.call and needs no permission
  expect(answered(await packTool($, { action: 'list' }))).toContain('"Web"')
  // so is the audit, which changes nothing either
  expect(answered(await packTool($, { action: 'audit' }))).toContain('Pack audit: 1 pack')
  // a split changes packs, picks and zones: it waits for the permission like any change
  await packTool($, { action: 'split', pack: 'p1', skills: ['code-review'], into: 'Other' })
  expect(packsFrom(world.stored.skillPacks2).filter(p => p !== null)).toHaveLength(1)
  world.packCheck = { decision: 'ask' }
  // an ask is Claude Code's to settle with a dialog; the test engine has nobody to answer it, so it holds the change, and the kit's own text is not what says so
  expect(answered(await packTool($, { action: 'rename', pack: 'p1', name: 'X' }))).not.toContain("they can make it in the agent-team pane's Skills tab")
  expect(packsFrom(world.stored.skillPacks2)[0]?.name).toBe('Web')
  world.packCheck = { decision: 'allow' }
  expect(answered(await packTool($, { action: 'rename', pack: 'p1', name: 'Y' }))).not.toContain('permission')
  expect(packsFrom(world.stored.skillPacks2)[0]?.name).toBe('Y')
  // the change itself runs at tool.run: called there directly, the tool's body applies it
  await $.tool.run({ tool: 'mcp__agent-team__skill_packs', action: 'rename', pack: 'p1', name: 'Z' } as never)
  expect(packsFrom(world.stored.skillPacks2)[0]?.name).toBe('Z')
  // and a subagent is refused there too
  const refused = await $.tool.run({ tool: 'mcp__agent-team__skill_packs', action: 'rename', pack: 'p1', name: 'Sneaky', agentId: 'implementer-1' } as never)
  expect(answered(refused)).toContain('Only the main session')
  expect(packsFrom(world.stored.skillPacks2)[0]?.name).toBe('Z')
})

test('the pack tool takes only skill-shaped names and says which it left out', async ($, on) => {
  const world = boot(on)
  world.commands = COMMANDS as never
  await start($)
  await openActions($)
  const made = answered(await packTool($, { action: 'create', name: 'Odd', skills: ['code-review', 'rm -rf /', 'x'.repeat(101), 'a/b'] }))
  expect(made).toContain('Not skill names, left out:')
  expect(made).toContain('"rm -rf /"')
  expect(packsFrom(world.stored.skillPacks2)[0]?.skills).toEqual(['code-review'])
})

test('with the session skill list unreadable, the pack tool refuses to add skills', async ($, on) => {
  const world = boot(on, { store: { skillPacks: [{ id: 'p1', name: 'Web', skills: [] }] } })
  // the engine answers no list at all
  world.commands = undefined as never
  await start($)
  await openActions($)
  const ran = answered(await packTool($, { action: 'add', pack: 'p1', skills: ['code-review'] }))
  expect(ran).toContain("The session's skill list could not be read")
  expect(packsFrom(world.stored.skillPacks2)[0]?.skills).toEqual([])
})

test('a pane change and a tool change made at once both land', async ($, on) => {
  const world = boot(on, { store: { tab: 'skills', skillPacks: [{ id: 'p1', name: 'Web', skills: ['code-review'] }] } })
  world.commands = COMMANDS as never
  await start($)
  await openActions($)
  const slow = world.onStoreGet
  // every store read answers late, so the two changes overlap unless they wait their turn
  world.onStoreGet = () => world.clock.advance(5)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'skills-edit' })
  await ui.unmount()
  await Promise.all([
    packTool($, { action: 'add', pack: 'p1', skills: ['frontend-design:frontend-design'] }),
    packTool($, { action: 'rename', pack: 'p1', name: 'Front' }),
  ])
  world.onStoreGet = slow
  const kept = packsFrom(world.stored.skillPacks2)[0]
  expect(kept?.name).toBe('Front')
  expect(kept?.skills).toEqual(['code-review', 'frontend-design:frontend-design'])
})

// ------------------------------------------------------------ fix round: rounds and compaction notes

const row = (over: Partial<AgentRow>): AgentRow =>
  ({ id: 'implementer-1', type: 'agent-team:implementer', role: 'implementer', description: '', prompt: '', startedAt: 0, calls: 0, lastActiveAt: 0, status: 'done', ...over }) as AgentRow

test('an agent waiting on its questions starts no fix round when it is answered', async ($, on) => {
  boot(on)
  await start($)
  await openActions($)
  await spawn($, 'implementer-1', 'agent-team:implementer')
  await report($, 'implementer-1', 'QUESTIONS:\n1. Which file?')
  const sent = await $.tool.call({ tool: 'SendMessage', to: 'implementer-1', message: 'a.ts' } as never)
  expect((sent as { context?: string[] }).context ?? []).toEqual([])
  expect(roundNote(row({ questions: ['Which file?'] }))).toBeUndefined()
})

test('after a compaction only the team agents still in play are named', () => {
  const agents = [
    row({ id: 'implementer-old', rounds: 2, startedAt: 1 }),
    row({ id: 'implementer-new', rounds: 1, startedAt: 5 }),
    row({ id: 'tester-gone', type: 'agent-team:tester', role: 'tester', rounds: 3, status: 'stopped' }),
  ]
  expect(compactNotes({ ...EMPTY, agents })).toEqual(['agent-team: implementer implementer-new is on fix round 1 of 3.'])
})

test('two agents spawned under one name: SendMessage means the newest', () => {
  const agents = [row({ id: 'implementer-1', name: 'builder', startedAt: 1 }), row({ id: 'implementer-2', name: 'builder', startedAt: 9 })]
  expect(teamRowAddressed(agents, 'builder')?.id).toBe('implementer-2')
  expect(teamRowAddressed([...agents].reverse(), 'builder')?.id).toBe('implementer-2')
})

test('after a compaction the context line waits for the next measurement', async ($, on) => {
  const world = boot(on)
  await start($)
  await openActions($)
  await measureContext($, 90)
  await ask($, 'uno')
  expect(world.submitted.at(-1)?.context?.[0]).toContain('(amber)')
  world.isCompacting = true
  await $.session.compact({ trigger: 'manual', messages: [{ role: 'user', text: 'hi', toolUses: [] }] } as never)
  await ask($, 'dos')
  expect(world.submitted.at(-1)?.context).toEqual([])
})

// ------------------------------------------------------------ fix round: the context against its real limit

/** The engine's figures for a 1M model, with the breakdown it gives when asked: a compaction window or not. */
const answerUsage = (on: Parameters<typeof boot>[0], tokens: number, breakdown: { rawMaxTokens: number; autoCompactThreshold?: number }) =>
  on('session.usage', (_, e) => ({
    value: {
      startedAt: 0,
      rateLimits: [],
      context: {
        window: 1_000_000,
        tokens,
        percent: Math.round(tokens / 10_000),
        ...(e.breakdown === undefined ? {} : { breakdown: { ...breakdown, isAutoCompactEnabled: breakdown.autoCompactThreshold !== undefined } as never }),
      },
    },
  }))

test('300k tokens against a 400k compaction window warn amber, and red near its auto-compaction point', async ($, on) => {
  answerUsage(on, 300_000, { rawMaxTokens: 400_000, autoCompactThreshold: 340_000 })
  const world = boot(on)
  await start($)
  await openActions($)
  await $.session.measure({ context: { window: 1_000_000, tokens: 300_000, percent: 30 }, rateLimits: [], changed: ['context'] } as never)
  await ask($, 'uno')
  expect(world.submitted.at(-1)?.context).toEqual(['Context at 88% (amber): finish the current topic before starting another.'])
  expect(contextOfUsage({ window: 1_000_000, tokens: 330_000 }, { tokens: 340_000, kind: 'compact' }).percent).toBe(97)
  const gauge = gaugesOf({ at: 1, windows: [], context: contextOfUsage({ window: 1_000_000, tokens: 300_000 }, { tokens: 340_000, kind: 'compact' }) }, 1).find(
    g => g.label === 'CTX',
  )
  expect(gauge?.value).toBe('300K/340K')
  expect(gauge?.color).toBe(LEVEL_COLOR.warm)
  expect(gauge?.tip).toContain('1M')
})

test('the same 300k tokens with no compaction window, auto-compaction off, stay quiet', async ($, on) => {
  answerUsage(on, 300_000, { rawMaxTokens: 1_000_000 })
  const world = boot(on)
  await start($)
  await openActions($)
  await $.session.measure({ context: { window: 1_000_000, tokens: 300_000, percent: 30 }, rateLimits: [], changed: ['context'] } as never)
  await ask($, 'uno')
  expect(world.submitted.at(-1)?.context).toEqual([])
  expect(contextLimitOf({ rawMaxTokens: 1_000_000, isAutoCompactEnabled: false }, 1_000_000)).toBeUndefined()
  expect(contextLimitOf({ rawMaxTokens: 400_000, isAutoCompactEnabled: false }, 1_000_000)).toEqual({ tokens: 400_000, kind: 'window' })
})

// ------------------------------------------------------------ fix round: the packs' text once per change

const PICKED = {
  skillPacks: [{ id: 'p1', name: 'Web', skills: ['code-review', 'frontend-design:frontend-design'] }],
  armedByProject: { '/': { skills: [], packs: ['p1'], at: 1 } },
}

test('the packs go whole with the first prompt, then not at all, and whole again when they change or after a compaction', async ($, on) => {
  const world = boot(on, { store: PICKED })
  world.commands = COMMANDS as never
  await start($)
  await openActions($)
  await ask($, 'uno')
  expect(world.submitted.at(-1)?.context?.[0]).toContain('  - "code-review": Reviews')
  await ask($, 'dos')
  expect(world.submitted.at(-1)?.context).toEqual([])
  // a skill taken out of the pack: the whole text again, then nothing
  await packTool($, { action: 'remove', pack: 'p1', skills: ['code-review'] })
  await ask($, 'tres')
  expect(world.submitted.at(-1)?.context?.[0]).toContain('  - "frontend-design:frontend-design": Design')
  await ask($, 'cuatro')
  expect(world.submitted.at(-1)?.context).toEqual([])
  // a description that changed counts too: the text, and so what was sent, differs
  const offered = { name: 'Web', skills: ['code-review'], about: { 'code-review': 'Reviews' } }
  expect(textHash(packContext([offered]))).not.toBe(textHash(packContext([{ ...offered, about: { 'code-review': 'Reviews, sharper' } }])))
  // a compaction brings the whole text back
  world.isCompacting = true
  await $.session.compact({ trigger: 'manual', messages: [{ role: 'user', text: 'hi', toolUses: [] }] } as never)
  await ask($, 'seis')
  expect(world.submitted.at(-1)?.context?.[0]).toContain('Each time a request falls in a pack')
})

test('a /clear sends the packs whole again', async ($, on) => {
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  const world = boot(on, { store: PICKED })
  world.commands = COMMANDS as never
  await start($)
  await openActions($)
  await ask($, 'uno')
  await ask($, 'dos')
  expect(world.submitted.at(-1)?.context).toEqual([])
  await $.session.end({ reason: 'clear', sessionId: 's1' } as never)
  await ask($, 'tres')
  expect(world.submitted.at(-1)?.context?.[0]).toContain('Each time a request falls in a pack')
})

// ------------------------------------------------------------ the model is told when it works without the picked skills

/** What a tool call answered the model with as extra context. */
const contextOf = async ($: Engine, call: Record<string, unknown>): Promise<string[]> =>
  ((await $.tool.call(call as never)) as { context?: string[] }).context ?? []

test('an edit with a pack picked and none of its skills loaded carries one line, once a turn', async ($, on) => {
  const world = boot(on, { store: PICKED })
  world.commands = COMMANDS as never
  await start($)
  await openActions($)
  await ask($, 'uno')
  await $.turn.start({ text: 'uno', turnId: 't1' } as never)
  const line = "agent-team: editing /src/a.ts with none of the picked packs' skills loaded; load those that fit before more edits."
  expect(await contextOf($, { tool: 'Edit', file_path: '/src/a.ts' })).toEqual([line])
  expect(await contextOf($, { tool: 'Write', file_path: '/src/b.ts' })).toEqual([])
  // a new turn says it again
  await $.turn.start({ text: 'dos', turnId: 't2' } as never)
  expect(await contextOf($, { tool: 'NotebookEdit', notebook_path: '/src/n.ipynb' })).toEqual([expect.stringContaining('editing /src/n.ipynb')])
  // a skill of the pack loaded in this conversation keeps it quiet
  await $.turn.start({ text: 'tres', turnId: 't3' } as never)
  await $.tool.call({ tool: 'Skill', skill: 'code-review' } as never)
  expect(await contextOf($, { tool: 'Edit', file_path: '/src/a.ts' })).toEqual([])
})

test('while measuring, the ledger counts the packs text sent and the edit note given', async ($, on) => {
  const config = '/fake/config'
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  const world = boot(on, { store: PICKED, env: { CLAUDE_CONFIG_DIR: config, AGENT_TEAM_MEASURE: '1' } })
  world.commands = COMMANDS as never
  await start($)
  await openActions($)
  await ask($, 'uno')
  await $.turn.start({ text: 'uno', turnId: 't1' } as never)
  expect(await contextOf($, { tool: 'Edit', file_path: '/src/a.ts' })).toHaveLength(1)
  await $.session.end({ reason: 'other', sessionId: 's1', resume: { id: 's1' } } as never)
  const line = JSON.parse((world.files[`${config}/agent-team/runs/ledger.jsonl`] ?? '').trim()) as { uses?: Record<string, number> }
  expect(line.uses?.['packs.offered']).toBe(1)
  expect(line.uses?.['packs.editNote']).toBe(1)
})

test('a conversation resumed after the app restarts keeps the skills it loaded: its edits carry no note', async ($, on) => {
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  on('session.id', () => ({ value: 's1' }) as never)
  const world = boot(on, { store: PICKED })
  world.commands = COMMANDS as never
  await start($)
  await openActions($)
  await ask($, 'uno')
  await $.turn.start({ text: 'uno', turnId: 't1' } as never)
  await $.tool.call({ tool: 'Skill', skill: 'code-review' } as never)
  // the app closes: what the process held is gone; the same conversation is then resumed
  await $.session.end({ reason: 'resume', sessionId: 's1' } as never)
  await $.classic.SessionStart({ source: 'resume', session_id: 's1' } as never)
  await $.turn.start({ text: 'dos', turnId: 't2' } as never)
  expect(await contextOf($, { tool: 'Edit', file_path: '/src/a.ts' })).toEqual([])
})

test("a store that cannot be read does not lose the other conversations' loaded skills", async ($, on) => {
  on('session.id', () => ({ value: 's1' }) as never)
  const others = { s8: { skills: ['tdd'], at: 1 }, s9: { skills: ['code-review'], at: 2 } }
  const world = boot(on, { store: { ...PICKED, loadedSkills: others } })
  world.commands = COMMANDS as never
  await start($)
  await openActions($)
  await $.turn.start({ text: 'uno', turnId: 't1' } as never)
  world.failStoreGet = key => key === 'loadedSkills'
  await $.tool.call({ tool: 'Skill', skill: 'code-review' } as never)
  await world.clock.advance(0)
  expect(world.stored.loadedSkills).toEqual(others)
  world.failStoreGet = undefined
  await $.tool.call({ tool: 'Skill', skill: 'tdd' } as never)
  await world.clock.advance(0)
  expect(Object.keys(world.stored.loadedSkills as Record<string, unknown>).sort()).toEqual(['s1', 's8', 's9'])
})

test('a conversation compacted, then resumed after a restart, does not count the skills from before the compaction', async ($, on) => {
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  on('session.id', () => ({ value: 's1' }) as never)
  const world = boot(on, { store: PICKED })
  world.commands = COMMANDS as never
  await start($)
  await openActions($)
  await ask($, 'uno')
  await $.turn.start({ text: 'uno', turnId: 't1' } as never)
  await $.tool.call({ tool: 'Skill', skill: 'code-review' } as never)
  await $.classic.SessionStart({ source: 'compact', session_id: 's1' } as never)
  await $.session.end({ reason: 'resume', sessionId: 's1' } as never)
  await $.classic.SessionStart({ source: 'resume', session_id: 's1' } as never)
  await $.turn.start({ text: 'dos', turnId: 't2' } as never)
  expect(await contextOf($, { tool: 'Edit', file_path: '/src/a.ts' })).toEqual([expect.stringContaining('editing /src/a.ts')])
})

test('the session id the resume event names wins over the one the engine reports', async ($, on) => {
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  let id = 's1'
  on('session.id', () => ({ value: id }) as never)
  const world = boot(on, { store: PICKED })
  world.commands = COMMANDS as never
  await start($)
  await openActions($)
  await ask($, 'uno')
  await $.turn.start({ text: 'uno', turnId: 't1' } as never)
  await $.tool.call({ tool: 'Skill', skill: 'code-review' } as never)
  await $.session.end({ reason: 'resume', sessionId: 's1' } as never)
  // the engine still reports the conversation left, the event names the one resumed
  id = 's2'
  await $.classic.SessionStart({ source: 'resume', session_id: 's1' } as never)
  await $.turn.start({ text: 'dos', turnId: 't2' } as never)
  expect(await contextOf($, { tool: 'Edit', file_path: '/src/a.ts' })).toEqual([])
})

test('resuming another conversation does not take the skills this one loaded', async ($, on) => {
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  let id = 's1'
  on('session.id', () => ({ value: id }) as never)
  const world = boot(on, { store: PICKED })
  world.commands = COMMANDS as never
  await start($)
  await openActions($)
  await ask($, 'uno')
  await $.turn.start({ text: 'uno', turnId: 't1' } as never)
  await $.tool.call({ tool: 'Skill', skill: 'code-review' } as never)
  await $.session.end({ reason: 'resume', sessionId: 's1' } as never)
  id = 's2'
  await $.classic.SessionStart({ source: 'resume', session_id: 's2' } as never)
  await $.turn.start({ text: 'dos', turnId: 't2' } as never)
  expect(await contextOf($, { tool: 'Edit', file_path: '/src/a.ts' })).toEqual([expect.stringContaining('editing /src/a.ts')])
})

test('an edit says nothing when no pack is picked', async ($, on) => {
  const world = boot(on)
  world.commands = COMMANDS as never
  await start($)
  await openActions($)
  await ask($, 'uno')
  await $.turn.start({ text: 'uno', turnId: 't1' } as never)
  expect(await contextOf($, { tool: 'Edit', file_path: '/src/a.ts' })).toEqual([])
})

test('a subagent editing is not told about the picked packs', async ($, on) => {
  const world = boot(on, { store: PICKED })
  world.commands = COMMANDS as never
  await start($)
  await openActions($)
  await ask($, 'uno')
  await spawn($, 'a1', 'agent-team:implementer')
  expect(await contextOf($, { tool: 'Edit', file_path: '/src/a.ts', agentId: 'a1' })).toEqual([])
})

// ------------------------------------------------------------ reading is Claude's own call

test('reading many files carries no note: the team is offered, not required', async ($, on) => {
  boot(on)
  await start($)
  await openActions($)
  await $.turn.start({ text: 'look', turnId: 't1' } as never)
  for (const n of [1, 2, 3, 4, 5, 6, 7, 8]) expect(await contextOf($, { tool: 'Read', file_path: `/src/f${n}.ts` })).toEqual([])
})

test('reading past the limit is quiet once the explorer was sent', async ($, on) => {
  boot(on)
  await start($)
  await openActions($)
  await $.turn.start({ text: 'look', turnId: 't1' } as never)
  await spawn($, 'a1', 'agent-team:explorer')
  for (const n of [1, 2, 3, 4, 5, 6, 7]) expect(await contextOf($, { tool: 'Read', file_path: `/src/f${n}.ts` })).toEqual([])
})

// ------------------------------------------------------------ a refused call carries no note and spends no turn's line

test('a refused edit carries no note and leaves its line for the next call', async ($, on) => {
  const world = boot(on, { store: PICKED })
  world.commands = COMMANDS as never
  await start($)
  await openActions($)
  await ask($, 'uno')
  await $.turn.start({ text: 'uno', turnId: 't1' } as never)
  world.toolResult = () => ({ deny: 'no' }) as never
  expect(await contextOf($, { tool: 'Edit', file_path: '/src/a.ts' })).toEqual([])
  world.toolResult = undefined
  expect(await contextOf($, { tool: 'Edit', file_path: '/src/a.ts' })).toEqual([expect.stringContaining('editing /src/a.ts')])
})

test('the full pack note, sent once, tells the model to load before its first tool call for each request', () => {
  const note = packContext([{ name: 'Web', skills: ['a'] }] as never)
  expect(note).toContain("Each time a request falls in a pack's area")
  expect(note).toContain('before your first tool call for it.')
  expect(note).not.toContain('this turn')
})
