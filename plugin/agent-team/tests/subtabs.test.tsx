import { expect } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import type { AgentRow } from '../types'
import { AGENT_COST_WARN, agentCacheCost, agentCost, costCauseOf, costNote, FIRST_SUB_TABS, isNewStep, isOverCost, projectKeyOf, subTabsFrom, SUB_TABS_KEY } from '../hooks/state'
import { boot, finish, PANE, spawn, test, usage } from './support'

const ENGLISH = { LANG: 'en_US.UTF-8' } as const
const CONFIG = '/fake/config'
const FOLDER = '/work/app'
const MESSAGES = [{ role: 'user', text: 'hi', toolUses: [] }]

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
/** One continuation as the engine raises it: the resume spawn, then the agent's own turn. */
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

// ------------------------------------------------------------ switching and the store

test('a sub-tab press shows it and is kept in the store; the next session opens on it', { options: { language: 'en' } }, async ($, on) => {
  const world = boot(on, { env: ENGLISH })
  await startIn($)
  expect(await labelOf($, 'sub-team-all')).toBe('All')
  expect((await find($, { type: 'Button', key: 'sub-team-all' }))?.props.variant).toBe('primary')
  await press($, 'sub-team-reviewer')
  expect((await find($, { type: 'Button', key: 'sub-team-reviewer' }))?.props.variant).toBe('primary')
  expect((await find($, { type: 'Button', key: 'sub-team-all' }))?.props.variant).toBeUndefined()
  await press($, 'tab-project', 'sub-project-session')
  expect(world.stored[SUB_TABS_KEY]).toEqual({ project: 'session', team: 'reviewer' })
  // the Team card keeps its own sub-tab while the Project card changes
  await press($, 'tab-team')
  expect((await find($, { type: 'Button', key: 'sub-team-reviewer' }))?.props.variant).toBe('primary')
})

test('a stored sub-tab choice is read back at the start, tolerantly', { options: { language: 'en' } }, async ($, on) => {
  boot(on, { env: ENGLISH, store: { [SUB_TABS_KEY]: { team: 'tester', project: 'plugins' }, tab: 'project' } })
  await startIn($)
  expect((await find($, { type: 'Button', key: 'sub-project-plugins' }))?.props.variant).toBe('primary')
  expect(subTabsFrom({ team: 'tester', project: 'plugins' })).toEqual({ project: 'plugins', team: 'tester' })
  expect(subTabsFrom({ team: 'boss', project: 7 })).toEqual(FIRST_SUB_TABS)
  expect(subTabsFrom({ team: 'main' })).toEqual({ project: 'summary', team: 'main' })
  expect(subTabsFrom('team')).toEqual(FIRST_SUB_TABS)
  expect(subTabsFrom(null)).toEqual(FIRST_SUB_TABS)
  expect(subTabsFrom([])).toEqual(FIRST_SUB_TABS)
})

test('the sub-tab rows wrap in a narrow pane instead of sitting fixed pieces side by side', { options: { language: 'en' } }, async ($, on) => {
  boot(on, { env: ENGLISH })
  await startIn($)
  const team = await find($, { type: 'Box', key: 'subs-team' }, 24)
  expect(team?.props.flexWrap).toBe('wrap')
  await press($, 'tab-project')
  const project = await find($, { type: 'Box', key: 'subs-project' }, 24)
  expect(project?.props.flexWrap).toBe('wrap')
})

// ------------------------------------------------------------ the Team card

test('Team sub-tab labels carry ● while one runs, ?N while some ask, else the run count', { options: { language: 'en' } }, async ($, on) => {
  boot(on, { env: ENGLISH })
  await startIn($)
  expect(await labelOf($, 'sub-team-implementer')).toBe('Implementer')
  expect(await labelOf($, 'sub-team-main')).toBe('Claude')
  await spawn($, 'i1', 'agent-team:implementer')
  await spawn($, 't1', 'agent-team:tester')
  await spawn($, 't2', 'agent-team:tester')
  expect(await labelOf($, 'sub-team-implementer')).toBe('Implementer ●')
  await ask($, 't1')
  await ask($, 't2')
  expect(await labelOf($, 'sub-team-tester')).toBe('Tester ?2')
  await finish($, 'i1')
  expect(await labelOf($, 'sub-team-implementer')).toBe('Implementer 1')
  expect(await labelOf($, 'sub-team-explorer')).toBe('Explorer')
  // the tab button keeps its own badges
  expect(await labelOf($, 'tab-team')).toBe('Team ?2')
})

test('a role sub-tab shows its header and only its rows; Claude shows its own row; All has the timeline and settings', { options: { language: 'en' } }, async ($, on) => {
  boot(on, { env: ENGLISH })
  await startIn($)
  await spawn($, 'i1', 'agent-team:implementer')
  await finish($, 'i1', 'answer', usage('claude-sonnet-5', 3000, 1000))
  await wake($, 'i1', 'agent-team:implementer')
  await finish($, 'i1', 'answer', usage('claude-sonnet-5', 1000, 1000))
  await spawn($, 'e1', 'agent-team:explorer')
  // All: the settings, Claude and every agent
  expect(await find($, { type: 'Button', key: 'delegation' })).toBeDefined()
  expect(await find($, { type: 'Button', key: 'agent-i1-x' })).toBeDefined()
  expect(await find($, { type: 'Button', key: 'agent-e1-x' })).toBeDefined()

  await press($, 'sub-team-implementer')
  expect(await has($, /^Implementer · Sonnet · medium · 2 runs · 6\.0k tokens · 1 round$/)).toBe(true)
  expect(await find($, { type: 'Button', key: 'agent-i1-x' })).toBeDefined()
  expect(await find($, { type: 'Button', key: 'agent-e1-x' })).toBeUndefined()
  expect(await find($, { type: 'Button', key: 'main-row-x' })).toBeUndefined()
  expect(await find($, { type: 'Button', key: 'delegation' })).toBeUndefined()

  await press($, 'sub-team-reviewer')
  expect(await has($, /^No Reviewer runs this session\.$/)).toBe(true)

  await press($, 'sub-team-main')
  expect(await has($, /^Claude · 0 turns · 0 tokens$/)).toBe(true)
  expect(await find($, { type: 'Button', key: 'main-row-x' })).toBeDefined()
  expect(await find($, { type: 'Button', key: 'agent-i1-x' })).toBeUndefined()
})

test('All ends with the last five board notes, author and text one line each', { options: { language: 'en' } }, async ($, on) => {
  boot(on, { env: ENGLISH })
  await startIn($)
  expect(await has($, /^Recent board notes$/)).toBe(true)
  expect(await has($, /^No notes on the board yet\.$/)).toBe(true)
  for (let i = 1; i <= 6; i += 1) await post($, `note ${i}`)
  expect(await has($, /^claude: note 1$/)).toBe(false)
  for (let i = 2; i <= 6; i += 1) expect(await has($, new RegExp(`^claude: note ${i}$`))).toBe(true)
  await press($, 'sub-team-tester')
  expect(await has($, /^Recent board notes$/)).toBe(false)
})

// ------------------------------------------------------------ the Project card

test('Project Summary shows the setup, then its files, its packs and how many plugins there are', { options: { language: 'en' } }, async ($, on) => {
  const world = boot(on, { env: { ...ENGLISH, HOME: '/home/ana' } })
  await startIn($)
  await world.clock.advance(2100)
  await press($, 'tab-project')
  expect((await find($, { type: 'Button', key: 'sub-project-summary' }))?.props.variant).toBe('primary')
  expect(await has($, /^Setup$/)).toBe(true)
  expect(await find($, { type: 'Button', key: 'setup-again' })).toBeDefined()
  expect(await has($, /^Files of this project$/)).toBe(true)
  expect(await has($, /^Packs of this project$/)).toBe(true)
  expect(await has($, /^0 skill plugins on here, 0 off$/)).toBe(true)
})

test('Project Plugins: an off plugin names the skills of your packs it costs', { options: { language: 'en' } }, async ($, on) => {
  const world = boot(on, {
    env: { ...ENGLISH, HOME: '/home/ana' },
    store: { skillPacks2: [{ id: 'p1', name: 'Art', skills: ['blender-skills:blender-core', 'web:review'] }] },
  })
  world.files['/home/ana/.claude/plugins/installed_plugins.json'] = JSON.stringify({
    version: 2,
    plugins: { 'blender-skills@dalibex-skills': [{ scope: 'user', installPath: '/cache/blender' }] },
  })
  world.files['/cache/blender/skills/blender-core/SKILL.md'] = '---\nname: blender-core\n---\n'
  world.files['/cache/blender/skills/blender-export/SKILL.md'] = '---\nname: blender-export\n---\n'
  world.settings = { user: { enabledPlugins: { 'blender-skills@dalibex-skills': false } }, local: { enabledPlugins: {} } }
  await startIn($)
  await world.clock.advance(2100)
  await press($, 'tab-project', 'sub-project-plugins')
  expect(await has($, /^○ blender-skills@dalibex-skills · 2 skills · off$/)).toBe(true)
  expect(await has($, /^your packs lose: blender-core$/)).toBe(true)
})

test('Project Session: context, compactions, auto-compaction, the last handover and the strip controls', { options: { language: 'en', autoCompact: false } }, async ($, on) => {
  const world = boot(on, {
    env: { ...ENGLISH, CLAUDE_CONFIG_DIR: CONFIG },
    store: { handoverByProject: { [projectKeyOf(FOLDER)]: { path: `${CONFIG}/agent-team/handover/none.md`, at: 1, delivered: true } } },
  })
  await startIn($)
  await press($, 'tab-project', 'sub-project-session')
  expect(await has($, /^Context not measured yet\.$/)).toBe(true)
  expect(await has($, /^Compactions this session: 0$/)).toBe(true)
  expect(await has($, /^Auto-compaction at amber: off \(autoCompact option\)$/)).toBe(true)
  expect(await has($, /^Last handover: .+, delivered to a new session$/)).toBe(true)
  await $.session.measure({ context: { window: 200_000, tokens: 150_000, percent: 75 }, rateLimits: [], changed: ['context'] } as never)
  expect(await has($, /^Context 75% · 150k of 200k tokens$/)).toBe(true)
  // the same Compact control as the strip, always here
  expect(await find($, { type: 'Button', key: 'session-compact' })).toBeDefined()
  world.isCompacting = true
  await $.session.compact({ trigger: 'manual', messages: MESSAGES } as never)
  expect(await has($, /^Compactions this session: 1$/)).toBe(true)
  // no handover offered: no new-session control
  expect(await find($, { type: 'Button', key: 'session-handover-new' })).toBeUndefined()
})

test('Project Session: no handover yet, one not delivered, and auto-compaction on by default', { options: { language: 'en' } }, async ($, on) => {
  const world = boot(on, { env: { ...ENGLISH, CLAUDE_CONFIG_DIR: CONFIG } })
  await startIn($)
  await press($, 'tab-project', 'sub-project-session')
  expect(await has($, /^No handover written for this project yet\.$/)).toBe(true)
  expect(await has($, /^Auto-compaction at amber: on$/)).toBe(true)
  await $.tool.call({ tool: 'mcp__agent-team__handover', text: 'Decisions: none.', reason: 'topic' } as never)
  expect(await has($, /^Last handover: .+, not delivered yet$/)).toBe(true)
  // the offer the save raised shows here with the strip's controls
  expect(await find($, { type: 'Button', key: 'session-handover-later' })).toBeDefined()
  expect(Object.keys(world.stored.handoverByProject as object)).toEqual([projectKeyOf(FOLDER)])
})

// ------------------------------------------------------------ the cost warning

test('the cost note blames many continuations when the last round alone is under the mark', () => {
  const continued = row({ continued: 2, spent: opusUsd(AGENT_COST_WARN), tokens: opusUsd(0.4) })
  expect(costNote(continued)).toBe(
    'implementer "Fix it" (a1) cost ≈ $3.40 est. at list prices, 0% of it cache reads, over 2 continuations, its last round ≈ $0.40: ' +
      'it was continued many times; for a new step a fresh agent with a narrow brief costs less than continuing it.',
  )
  // one continuation, or a last round past the mark alone: the brief was too wide
  expect(costNote({ ...continued, continued: 1 })).toContain('give narrower briefs or split the task.')
  expect(costNote({ ...continued, tokens: opusUsd(AGENT_COST_WARN) })).toContain('give narrower briefs or split the task.')
})

test('the cost note blames a long context when cache reads are at least half the cost', () => {
  // $1 of output and $2.50 of cache reads on Opus
  const cached = row({ model: 'claude-opus-5-5', tokens: { input: 0, output: 50_000, cacheRead: 12_500_000, cacheWrite: 0 } })
  expect(isOverCost(cached)).toBe(true)
  expect(costNote(cached)).toBe(
    'implementer "Fix it" (a1) cost ≈ $3.50 est. at list prices, 71% of it cache reads: ' +
      'its long context was re-read on every call; split the work into steps with fresh agents.',
  )
  // exactly half is enough
  const half = row({ tokens: { input: 0, output: 75_000, cacheRead: 7_500_000, cacheWrite: 0 } })
  expect(agentCost(half)).toBe(AGENT_COST_WARN)
  expect(costCauseOf(half)).toBe('cache')
  // just under half: the brief
  expect(costCauseOf(row({ tokens: { input: 0, output: 75_001, cacheRead: 7_499_999, cacheWrite: 0 } }))).toBe('brief')
  // continued too often wins over the cache
  expect(costCauseOf({ ...cached, continued: 2, spent: opusUsd(AGENT_COST_WARN), tokens: { input: 0, output: 5_000, cacheRead: 1_000_000, cacheWrite: 0 } })).toBe(
    'continued',
  )
})

test('an agent is priced by its own model: Sonnet and Haiku reach the mark later than Opus, an unknown model as Opus', () => {
  const output = (model: string | undefined, n: number) => row({ ...(model === undefined ? {} : { model }), tokens: { input: 0, output: n, cacheRead: 0, cacheWrite: 0 } })
  expect(isOverCost(output('claude-opus-5-5', 150_000))).toBe(true)
  expect(isOverCost(output('claude-sonnet-5', 150_000))).toBe(false)
  expect(isOverCost(output('claude-sonnet-5', 300_000))).toBe(true)
  expect(isOverCost(output('claude-haiku-5', 5_999_999))).toBe(false)
  expect(isOverCost(output('claude-haiku-5', 6_000_000))).toBe(true)
  expect(isOverCost(output(undefined, 150_000))).toBe(true)
  expect(isOverCost(output('mystery-9', 149_999))).toBe(false)
  // the cache reads count at the model's own price
  expect(agentCacheCost(row({ model: 'claude-sonnet-5', tokens: { input: 0, output: 0, cacheRead: 10_000_000, cacheWrite: 0 } }))).toBe(1)
})

test('the row warning shows the cost, the last round beside the total, the cache share and which cause', { options: { language: 'en' } }, async ($, on) => {
  boot(on, { env: ENGLISH })
  await startIn($)
  // one heavy run: the total alone
  await spawn($, 'i1', 'agent-team:implementer')
  await finish($, 'i1', 'answer', usage('claude-opus-5-5', 0, 155_000))
  expect(await has($, /^⚠ Cost ≈ \$3\.10 est\., 0% from cache reads: narrow the brief$/)).toBe(true)
  // a heavy run continued once: the last round beside the total, still the brief
  await wake($, 'i1', 'agent-team:implementer')
  await finish($, 'i1', 'answer', usage('claude-opus-5-5', 0, 10_000))
  expect(await has($, /^⚠ Cost ≈ \$3\.30 est\., \$0\.20 in the last round, 0% from cache reads: narrow the brief$/)).toBe(true)
  // light rounds that add up past the mark: continued too often
  await spawn($, 't1', 'agent-team:tester')
  await finish($, 't1', 'answer', usage('claude-opus-5-5', 0, 100_000))
  await wake($, 't1', 'agent-team:tester')
  await finish($, 't1', 'answer', usage('claude-opus-5-5', 0, 40_000))
  await wake($, 't1', 'agent-team:tester')
  await finish($, 't1', 'answer', usage('claude-opus-5-5', 0, 20_000))
  expect(
    await has($, /^⚠ Cost ≈ \$3\.20 est\., \$0\.40 in the last round, 0% from cache reads: continued 2 times; for a new step a fresh agent with a narrow brief costs less$/),
  ).toBe(true)
  // a run whose cost is mostly cache reads: split into steps
  await spawn($, 'r1', 'agent-team:reviewer')
  await finish($, 'r1', 'answer', usage('claude-opus-5-5', 0, 50_000, 0, 12_500_000))
  expect(await has($, /^⚠ Cost ≈ \$3\.50 est\., 71% from cache reads: long context re-read on every call: split into steps with fresh agents$/)).toBe(true)
})

test('a Sonnet agent is warned at its own prices, and one whose round still runs shows the total alone', { options: { language: 'en' } }, async ($, on) => {
  boot(on, { env: ENGLISH })
  await startIn($)
  await spawn($, 'i1', 'agent-team:implementer')
  // $1.50 on Sonnet: $3 on Opus, yet under the mark
  await finish($, 'i1', 'answer', usage('claude-sonnet-5', 0, 150_000))
  expect(await find($, { type: 'Text', text: /^⚠ Cost/ })).toBeUndefined()
  await spawn($, 'i2', 'agent-team:implementer')
  await finish($, 'i2', 'answer', usage('claude-sonnet-5', 0, 300_000))
  expect(await has($, /^⚠ Cost ≈ \$3\.00 est\., 0% from cache reads: narrow the brief$/)).toBe(true)
  // woken again on its own model: its round runs, so no last round and no continuation blamed
  await spawn($, 'i2', 'agent-team:implementer', { prompt: 'again', resume: { agentId: 'i2' }, model: 'claude-sonnet-5' })
  await $.turn.start({ text: 'again', turnId: 't-i2', agentId: 'i2' } as never)
  expect(await has($, /^⚠ Cost ≈ \$3\.00 est\., 0% from cache reads: narrow the brief$/)).toBe(true)
})

test('Spanish: the row warning for an agent continued too often, and for one mostly cache reads', { options: { language: 'es' } }, async ($, on) => {
  boot(on, { env: { LANG: 'es_ES.UTF-8' } })
  await startIn($)
  await spawn($, 't1', 'agent-team:tester')
  await finish($, 't1', 'answer', usage('claude-opus-5-5', 0, 100_000))
  for (const tokens of [40_000, 20_000]) {
    await wake($, 't1', 'agent-team:tester')
    await finish($, 't1', 'answer', usage('claude-opus-5-5', 0, tokens))
  }
  expect(
    await has($, /^⚠ Coste ≈ \$3\.20 est\., \$0\.40 en la última ronda, 0% por lecturas de caché: continuado 2 veces; para un paso nuevo cuesta menos un agente nuevo con un encargo acotado$/),
  ).toBe(true)
  await spawn($, 'r1', 'agent-team:reviewer')
  await finish($, 'r1', 'answer', usage('claude-opus-5-5', 0, 50_000, 0, 12_500_000))
  expect(await has($, /^⚠ Coste ≈ \$3\.50 est\., 71% por lecturas de caché: contexto largo releído en cada llamada: divide en pasos con agentes nuevos$/)).toBe(true)
})

// ------------------------------------------------------------ new steps are not fix rounds

test('a SendMessage that opens a new step counts no round and gets no fix-round note; a later fix does', { options: { language: 'en' } }, async ($, on) => {
  boot(on, { env: ENGLISH })
  await startIn($)
  await spawn($, 'i1', 'agent-team:implementer')
  await finish($, 'i1')
  expect(await send($, 'i1', '  **New step**: add the export.')).toEqual([])
  await wake($, 'i1', 'agent-team:implementer')
  expect(await find($, { type: 'Text', text: /↻/ })).toBeUndefined()
  await finish($, 'i1')
  expect(await send($, 'i1', 'new step: and the import.')).toEqual([])
  await wake($, 'i1', 'agent-team:implementer')
  await finish($, 'i1')
  expect(await find($, { type: 'Text', text: /↻/ })).toBeUndefined()
  // a fix after them is the first round
  expect(await send($, 'i1', 'Fix the failing test; this is not a new step.')).toEqual([expect.stringContaining('starts fix round 1 of 5')])
  await wake($, 'i1', 'agent-team:implementer')
  expect(await find($, { type: 'Text', text: /↻1$/ })).toBeDefined()
})

test('a new-step SendMessage that fails leaves the next wake a fix round', { options: { language: 'en' } }, async ($, on) => {
  on('tool.call', { tool: 'SendMessage' }, () => ({ isError: true, result: 'no such agent' }) as never)
  boot(on, { env: ENGLISH })
  await startIn($)
  await spawn($, 'i1', 'agent-team:implementer')
  await finish($, 'i1')
  await send($, 'i1', 'New step: go.')
  await wake($, 'i1', 'agent-team:implementer')
  expect(await find($, { type: 'Text', text: /↻1$/ })).toBeDefined()
})

test('isNewStep reads "New step" at the start, after spaces or bold, in any case', () => {
  expect(isNewStep('New step: add X')).toBe(true)
  expect(isNewStep('  new STEP — add X')).toBe(true)
  expect(isNewStep('**New step**: add X')).toBe(true)
  expect(isNewStep('\n__New step__ add X')).toBe(true)
  expect(isNewStep('Fix it. New step later.')).toBe(false)
  expect(isNewStep('New steps')).toBe(false)
  expect(isNewStep(undefined)).toBe(false)
  expect(isNewStep({ text: 'New step' })).toBe(false)
})
