import { expect } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import type { AgentRow } from '../types'
import { CATALOG } from '../hooks/i18n'
import type { Key } from '../hooks/i18n'
import { AGENT_COST_WARN, costNote, FIRST_SUB_TABS, isNewStep, isOverCost, subTabsFrom, SUB_TABS_KEY } from '../hooks/state'
import { boot, finish, PANE, spawn, test, usage } from './support'

const ENGLISH = { LANG: 'en_US.UTF-8' } as const
const FOLDER = '/work/app'

const startIn = ($: Engine, cwd = FOLDER) => $.session.start({ cwd, surface: 'desktop', isInteractive: true })
const press = async ($: Engine, ...keys: string[]) => {
  for (const key of keys) {
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    await ui.press({ key })
    await ui.unmount()
  }
}
const find = async ($: Engine, query: Record<string, unknown>, bodyColumns: number = PANE.props.bodyColumns) => {
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop', props: { ...PANE.props, bodyColumns } } as never)
  const found = await ui.find(query as never)
  await ui.unmount()

  return found
}
const has = async ($: Engine, text: RegExp, type = 'Text') => (await find($, { type, text })) !== undefined
const labelOf = async ($: Engine, key: string) => String((await find($, { type: 'Button', key }))?.props.label)
const isPrimary = async ($: Engine, key: string) => (await find($, { type: 'Button', key }))?.props.variant === 'primary'
const wake = async ($: Engine, id: string, type: string) => {
  await spawn($, id, type, { prompt: 'again', resume: { agentId: id } })
  await $.turn.start({ text: 'again', turnId: `t-${id}`, agentId: id } as never)
}
const send = async ($: Engine, to: string, message: string): Promise<string[]> =>
  ((await $.tool.call({ tool: 'SendMessage', to, message } as never)) as { context?: string[] }).context ?? []
const ask = ($: Engine, id: string) =>
  $.turn.complete({ answer: 'QUESTIONS:\n1. Which file?', durationMs: 1000, isAborted: false, turnId: `q-${id}`, agentId: id, reason: 'answer' } as never)
const post = ($: Engine, text: string) => $.tool.call({ tool: 'mcp__agent-team__team_board', action: 'post', text } as never)

const row = (more: Partial<AgentRow>): AgentRow => ({
  id: 'a1',
  type: 'agent-team:implementer',
  role: 'implementer',
  description: 'Fix it',
  prompt: '',
  startedAt: 0,
  lastActiveAt: 0,
  calls: 0,
  status: 'done',
  ...more,
})
/** Tokens worth `usd` on Opus (output at $20 per million): a row with no model is priced as Opus. */
const opusUsd = (usd: number) => ({ input: 0, output: Math.round(usd * 50_000), cacheRead: 0, cacheWrite: 0 })
/** Output tokens on Opus that reach the cost mark exactly. */
const MARK_OUTPUT = AGENT_COST_WARN * 50_000

// ------------------------------------------------------------ what the store may hold

const JUNK: [string, unknown][] = [
  ['a string', 'team'],
  ['a number', 42],
  ['null', null],
  ['an array', ['project', 'team']],
  ['a boolean', true],
  ['wrong types inside', { project: 7, team: null }],
  ['unknown ids', { project: 'bogus', team: 'boss' }],
  ['ids of the other card', { project: 'tester', team: 'summary' }],
  ['empty strings', { project: '', team: '' }],
]

for (const [name, junk] of JUNK) {
  test(`a store holding ${name} for subTabs opens on Summary and All`, { options: { language: 'en' } }, async ($, on) => {
    boot(on, { env: ENGLISH, store: { [SUB_TABS_KEY]: junk } })
    await startIn($)
    expect(subTabsFrom(junk)).toEqual(FIRST_SUB_TABS)
    expect(await isPrimary($, 'sub-team-all')).toBe(true)
    await press($, 'tab-project')
    expect(await isPrimary($, 'sub-project-summary')).toBe(true)
  })
}

test('a store holding only the team key keeps it and opens Project on Summary', { options: { language: 'en' } }, async ($, on) => {
  const world = boot(on, { env: ENGLISH, store: { [SUB_TABS_KEY]: { team: 'tester' } } })
  await startIn($)
  expect(await isPrimary($, 'sub-team-tester')).toBe(true)
  await press($, 'tab-project')
  expect(await isPrimary($, 'sub-project-summary')).toBe(true)
  // the next press writes both keys back
  await press($, 'sub-project-files')
  expect(world.stored[SUB_TABS_KEY]).toEqual({ project: 'files', team: 'tester' })
})

test('a store holding only the project key keeps it and opens Team on All', { options: { language: 'en' } }, async ($, on) => {
  boot(on, { env: ENGLISH, store: { [SUB_TABS_KEY]: { project: 'files' } } })
  await startIn($)
  expect(await isPrimary($, 'sub-team-all')).toBe(true)
  await press($, 'tab-project')
  expect(await isPrimary($, 'sub-project-files')).toBe(true)
})

test('one valid key beside one junk key keeps the valid one', { options: { language: 'en' } }, async ($, on) => {
  boot(on, { env: ENGLISH, store: { [SUB_TABS_KEY]: { project: 'session', team: 'boss' } } })
  await startIn($)
  expect(await isPrimary($, 'sub-team-all')).toBe(true)
  await press($, 'tab-project')
  expect(await isPrimary($, 'sub-project-session')).toBe(true)
})

test('each card keeps its sub-tab across a visit to the other tabs', { options: { language: 'en' } }, async ($, on) => {
  boot(on, { env: ENGLISH })
  await startIn($)
  await press($, 'sub-team-explorer', 'tab-project', 'sub-project-plugins', 'tab-skills', 'tab-usage')
  await press($, 'tab-team')
  expect(await isPrimary($, 'sub-team-explorer')).toBe(true)
  await press($, 'tab-project')
  expect(await isPrimary($, 'sub-project-plugins')).toBe(true)
  expect(await isPrimary($, 'sub-project-summary')).toBe(false)
})

// ------------------------------------------------------------ the Team card

test('a role with no runs has a bare label and a header of zeros', { options: { language: 'en' } }, async ($, on) => {
  boot(on, { env: ENGLISH })
  await startIn($)
  expect(await labelOf($, 'sub-team-reviewer')).toBe('Reviewer')
  await press($, 'sub-team-reviewer')
  expect(await has($, /^Reviewer · .+ · 0 runs · 0 tokens · 0 rounds$/)).toBe(true)
  expect(await has($, /^No Reviewer runs this session\.$/)).toBe(true)
})

test('one running and one asking agent of a role: the label shows the dot, and ?N once none runs', { options: { language: 'en' } }, async ($, on) => {
  boot(on, { env: ENGLISH })
  await startIn($)
  await spawn($, 't1', 'agent-team:tester')
  await spawn($, 't2', 'agent-team:tester')
  await ask($, 't1')
  expect(await labelOf($, 'sub-team-tester')).toBe('Tester ●')
  // the other agent ends: only the asking one is left
  await finish($, 't2')
  expect(await labelOf($, 'sub-team-tester')).toBe('Tester ?1')
  // the tab still counts the question
  expect(await labelOf($, 'tab-team')).toBe('Team ?1')
})

test('the board shows all of five notes and only the newest five of twelve', { options: { language: 'en' } }, async ($, on) => {
  boot(on, { env: ENGLISH })
  await startIn($)
  expect(await has($, /^No notes on the board yet\.$/)).toBe(true)
  for (let i = 1; i <= 5; i += 1) await post($, `note ${i}`)
  for (let i = 1; i <= 5; i += 1) expect(await has($, new RegExp(`^claude: note ${i}$`))).toBe(true)
  expect(await has($, /^No notes on the board yet\.$/)).toBe(false)
  for (let i = 6; i <= 12; i += 1) await post($, `note ${i}`)
  for (let i = 1; i <= 7; i += 1) expect(await has($, new RegExp(`^claude: note ${i}$`))).toBe(false)
  for (let i = 8; i <= 12; i += 1) expect(await has($, new RegExp(`^claude: note ${i}$`))).toBe(true)
})

// ------------------------------------------------------------ the cost warning at its edges

test('the cost note at the mark: the total warns at the limit, and a last round at the limit blames the brief', () => {
  const continued = row({ continued: 2, spent: opusUsd(AGENT_COST_WARN), tokens: { input: 0, output: MARK_OUTPUT - 1, cacheRead: 0, cacheWrite: 0 } })
  expect(costNote(continued)).toContain('it was continued many times')
  expect(costNote({ ...continued, tokens: opusUsd(AGENT_COST_WARN) })).toContain('give narrower briefs or split the task.')
  // no continuations recorded at all
  const { continued: _continued, ...unrounded } = continued
  expect(costNote(unrounded)).toContain('give narrower briefs or split the task.')
})

test('the cost mark is reached at exactly $3 and not a token below', () => {
  expect(isOverCost(row({ tokens: { input: 0, output: MARK_OUTPUT, cacheRead: 0, cacheWrite: 0 } }))).toBe(true)
  expect(isOverCost(row({ tokens: { input: 0, output: MARK_OUTPUT - 1, cacheRead: 0, cacheWrite: 0 } }))).toBe(false)
  // cache reads alone reach it too: 15M on Opus
  expect(isOverCost(row({ tokens: { input: 0, output: 0, cacheRead: 15_000_000, cacheWrite: 0 } }))).toBe(true)
  // only a team agent is warned
  expect(isOverCost(row({ type: 'general-purpose', tokens: opusUsd(10) }))).toBe(false)
})

test('the cost note with one round over the limit says to narrow the brief, however light the last round', () => {
  const once = row({ continued: 1, spent: opusUsd(AGENT_COST_WARN + 0.02), tokens: opusUsd(0.02) })
  expect(costNote(once)).toContain('give narrower briefs or split the task.')
  expect(costNote(once)).not.toContain('continued many times')
})

test('the row warning appears at exactly $3 and not at one token below', { options: { language: 'en' } }, async ($, on) => {
  boot(on, { env: ENGLISH })
  await startIn($)
  await spawn($, 'i1', 'agent-team:implementer')
  await finish($, 'i1', 'answer', usage('claude-opus-5-5', 0, MARK_OUTPUT - 1))
  expect(await find($, { type: 'Text', text: /^⚠ Cost/ })).toBeUndefined()
  await spawn($, 'i2', 'agent-team:implementer')
  await finish($, 'i2', 'answer', usage('claude-opus-5-5', 0, MARK_OUTPUT))
  expect(await has($, /^⚠ Cost ≈ \$3\.00 est\., 0% from cache reads: narrow the brief$/)).toBe(true)
})

test('two rounds with the last one at the limit still say narrow the brief', { options: { language: 'en' } }, async ($, on) => {
  boot(on, { env: ENGLISH })
  await startIn($)
  await spawn($, 'i1', 'agent-team:implementer')
  await finish($, 'i1', 'answer', usage('claude-opus-5-5', 0, 1000))
  await wake($, 'i1', 'agent-team:implementer')
  await finish($, 'i1', 'answer', usage('claude-opus-5-5', 0, MARK_OUTPUT))
  expect(await has($, /^⚠ Cost ≈ \$3\.02 est\., \$3\.00 in the last round, 0% from cache reads: narrow the brief$/)).toBe(true)
})

// ------------------------------------------------------------ new steps and fix rounds

test('"new step" in the middle of a message is a fix: it gets the round note', { options: { language: 'en' } }, async ($, on) => {
  boot(on, { env: ENGLISH })
  await startIn($)
  await spawn($, 'i1', 'agent-team:implementer')
  await finish($, 'i1')
  expect(await send($, 'i1', 'Please fix the test. New step later.')).toEqual([expect.stringContaining('starts fix round 1 of 5')])
  await wake($, 'i1', 'agent-team:implementer')
  expect(await find($, { type: 'Text', text: /↻1$/ })).toBeDefined()
})

test('"New steps" and "Newstep" are fixes: each gets the round note', { options: { language: 'en' } }, async ($, on) => {
  boot(on, { env: ENGLISH })
  await startIn($)
  await spawn($, 'i1', 'agent-team:implementer')
  await finish($, 'i1')
  expect(await send($, 'i1', 'New steps are listed below.')).toEqual([expect.stringContaining('starts fix round 1 of 5')])
  await wake($, 'i1', 'agent-team:implementer')
  await finish($, 'i1')
  expect(await send($, 'i1', 'Newstep: add X')).toEqual([expect.stringContaining('starts fix round 2 of 5')])
})

test('"**New step**:" and "\\n__new step__" open a step: no round note, no round counted', { options: { language: 'en' } }, async ($, on) => {
  boot(on, { env: ENGLISH })
  await startIn($)
  await spawn($, 'i1', 'agent-team:implementer')
  await finish($, 'i1')
  expect(isNewStep('**New step**:')).toBe(true)
  expect(await send($, 'i1', '**New step**: add the export.')).toEqual([])
  await wake($, 'i1', 'agent-team:implementer')
  await finish($, 'i1')
  expect(await send($, 'i1', '\n__new step__ add the import.')).toEqual([])
  await wake($, 'i1', 'agent-team:implementer')
  expect(await find($, { type: 'Text', text: /↻/ })).toBeUndefined()
})

test('a new-step SendMessage that is denied gives the next wake a fix round, and a later one that works does not', { options: { language: 'en' } }, async ($, on) => {
  const world = boot(on, { env: ENGLISH })
  let isFailing = true
  world.toolResult = e => (e.tool === 'SendMessage' && isFailing ? ({ isError: true, result: 'no such agent' } as never) : { result: { stdout: '', stderr: '', interrupted: false } })
  await startIn($)
  await spawn($, 'i1', 'agent-team:implementer')
  await finish($, 'i1')
  await send($, 'i1', 'New step: go.')
  await wake($, 'i1', 'agent-team:implementer')
  expect(await find($, { type: 'Text', text: /↻1$/ })).toBeDefined()
  await finish($, 'i1')
  // the same agent, the call works this time: the mark is not left over from the failure
  isFailing = false
  expect(await send($, 'i1', 'New step: go again.')).toEqual([])
  await wake($, 'i1', 'agent-team:implementer')
  expect(await find($, { type: 'Text', text: /↻2$/ })).toBeUndefined()
  expect(await find($, { type: 'Text', text: /↻1$/ })).toBeDefined()
})

test('a new-step SendMessage to a running agent is no step: nothing is marked', { options: { language: 'en' } }, async ($, on) => {
  boot(on, { env: ENGLISH })
  await startIn($)
  await spawn($, 'i1', 'agent-team:implementer')
  expect(await send($, 'i1', 'New step: go.')).toEqual([])
  await finish($, 'i1')
  // it ended without a wake in between: the next fix is the first round
  expect(await send($, 'i1', 'Fix the test.')).toEqual([expect.stringContaining('starts fix round 1 of 5')])
})

test('an agent continued twice with "New step" is continued too often, though it ran no fix round', { options: { language: 'en' } }, async ($, on) => {
  boot(on, { env: ENGLISH })
  await startIn($)
  await spawn($, 'i1', 'agent-team:implementer')
  await finish($, 'i1', 'answer', usage('claude-opus-5-5', 0, 60_000))
  for (const tokens of [50_000, 45_000]) {
    expect(await send($, 'i1', 'New step: the next part.')).toEqual([])
    await wake($, 'i1', 'agent-team:implementer')
    await finish($, 'i1', 'answer', usage('claude-opus-5-5', 0, tokens))
  }
  expect(await find($, { type: 'Text', text: /↻/ })).toBeUndefined()
  expect(
    await has($, /^⚠ Cost ≈ \$3\.10 est\., \$0\.90 in the last round, 0% from cache reads: continued 2 times; for a new step a fresh agent with a narrow brief costs less$/),
  ).toBe(true)
})

test('the cost note of a woken agent whose round still runs does not blame continuations', () => {
  const running = row({ status: 'running', continued: 3, spent: opusUsd(AGENT_COST_WARN + 0.02) })
  expect(isOverCost(running)).toBe(true)
  expect(costNote(running)).toContain('give narrower briefs or split the task.')
  expect(costNote(running)).not.toContain('last round')
})

test('a "New step" send that never woke the agent leaves no mark: the next fix counts its round', { options: { language: 'en' } }, async ($, on) => {
  boot(on, { env: ENGLISH })
  await startIn($)
  await spawn($, 'i1', 'agent-team:implementer')
  await finish($, 'i1')
  expect(await send($, 'i1', 'New step: go.')).toEqual([])
  // no wake: the next message is a fix and its wake is a round
  expect(await send($, 'i1', 'Fix the test.')).toEqual([expect.stringContaining('starts fix round 1 of 5')])
  await wake($, 'i1', 'agent-team:implementer')
  expect(await find($, { type: 'Text', text: /↻1$/ })).toBeDefined()
})

test('isNewStep takes "step" followed by a space, colon, bold, a dash or nothing, and not "step-by-step"', () => {
  expect(isNewStep('New step-by-step repro still fails')).toBe(false)
  expect(isNewStep('New step. Fix it')).toBe(false)
  expect(isNewStep('New step')).toBe(true)
  expect(isNewStep('New step - add X')).toBe(true)
  expect(isNewStep('New step-1: add X')).toBe(true)
  expect(isNewStep('New step_ add X')).toBe(true)
  expect(isNewStep('**New step** add X')).toBe(true)
  expect(isNewStep('New step\nadd X')).toBe(true)
})

// ------------------------------------------------------------ the narrow pane

test('the sub-tab rows wrap at 20 columns, in Spanish too', { options: { language: 'es' } }, async ($, on) => {
  boot(on, { env: { LANG: 'es_ES.UTF-8' } })
  await startIn($)
  expect((await find($, { type: 'Box', key: 'subs-team' }, 20))?.props.flexWrap).toBe('wrap')
  await press($, 'tab-project')
  expect((await find($, { type: 'Box', key: 'subs-project' }, 20))?.props.flexWrap).toBe('wrap')
})

// ------------------------------------------------------------ the texts

const NEW_KEYS = (Object.keys(CATALOG.en) as Key[]).filter(key => /^(sub\.|team\.(role|board)\.|warn\.cost|session\.|project\.summary\.|project\.plugin)/.test(key))
const slots = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort()

test('the sub-tab, role, board, session and cost-warning texts exist in English and Spanish with the same slots', () => {
  expect(NEW_KEYS.length).toBeGreaterThan(20)
  for (const key of [
    'sub.project.summary',
    'sub.project.files',
    'sub.project.plugins',
    'sub.project.session',
    'sub.team.all',
    'team.role.empty',
    'team.board.title',
    'team.board.empty',
    'warn.cost',
    'warn.cost.last',
    'warn.cost.brief',
    'warn.cost.cache',
    'warn.cost.continued',
  ] as Key[]) {
    expect(NEW_KEYS).toContain(key)
  }
  for (const key of NEW_KEYS) {
    expect(typeof CATALOG.es[key]).toBe('string')
    expect(CATALOG.es[key].trim()).not.toBe('')
    expect(CATALOG.en[key].trim()).not.toBe('')
    expect(slots(CATALOG.es[key])).toEqual(slots(CATALOG.en[key]))
  }
})
