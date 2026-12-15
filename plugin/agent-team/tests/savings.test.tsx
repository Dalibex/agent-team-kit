import { expect } from 'claude-code/testing'
import { test, openUsageFolds, onTab } from './support'

import { setLanguage } from '../hooks/i18n'
import { costOf, EMPTY, isolationTokens, plusTokens, priceOf, PRICES, PRICES_DATE, repriceSaving, runsEntry, savingsOf, savingsTexts, tokensOf } from '../hooks/state'
import { NO_STATS, TEAM_RUNS_KEPT, textsTokens, withTeamRun, withTurnEnd } from '../hooks/stats'
import type { AgentRow, TeamRun, Tokens } from '../types'
import { boot, finish, shows, spawn, start, usage } from './support'

const ENGLISH = { LANG: 'en_US.UTF-8' } as const

const MILLION: Tokens = { input: 1_000_000, output: 1_000_000, cacheRead: 1_000_000, cacheWrite: 1_000_000 }
const OUT: Tokens = { input: 0, output: 1_000_000, cacheRead: 0, cacheWrite: 0 }

/** Two dollar figures equal but for floating-point noise. */
const near = (actual: number, expected: number): void => expect(Math.abs(actual - expected) < 1e-9, `${actual} ≈ ${expected}`).toBe(true)

// ------------------------------------------------------------ cache writes by lifetime

const WRITES: Tokens = { input: 0, output: 0, cacheRead: 0, cacheWrite: 1_000_000 }

test('the part of the cache writes written for an hour costs 2 × input, the rest 1.25 ×', () => {
  // 400k five-minute writes at $5/M and 600k one-hour writes at $8/M on Opus
  near(costOf({ ...WRITES, cacheWrite1h: 600_000 }, 'claude-opus-5-5'), 2 + 4.8)
  near(costOf({ ...WRITES, cacheWrite1h: 1_000_000 }, 'claude-sonnet-5-5'), 4)
  near(costOf({ ...WRITES, cacheWrite1h: 0 }, 'claude-opus-5-5'), 5)
})

test('tokens counted before the split, with no one-hour part, still cost 1.25 × input for every write', () => {
  near(costOf(WRITES, 'claude-opus-5-5'), 5)
})

test('a turn’s usage carries its one-hour writes, and a usage without the breakdown carries none', () => {
  const plain = usage('claude-opus-5-5', 10, 20, 1000, 30)
  expect(tokensOf({ ...plain, ephemeral_5m_input_tokens: 400, ephemeral_1h_input_tokens: 600 })).toEqual({ input: 10, output: 20, cacheRead: 30, cacheWrite: 1000, cacheWrite1h: 600 })
  expect(tokensOf(plain)).toEqual({ input: 10, output: 20, cacheRead: 30, cacheWrite: 1000 })
  expect(tokensOf({ ...plain, ephemeral_5m_input_tokens: 1000, ephemeral_1h_input_tokens: 0 })).toEqual({ input: 10, output: 20, cacheRead: 30, cacheWrite: 1000 })
})

test('one-hour writes add up across rounds and turns, beside counts that have none', () => {
  const hour = { ...WRITES, cacheWrite1h: 600_000 }
  expect(plusTokens(hour, WRITES)).toEqual({ ...WRITES, cacheWrite: 2_000_000, cacheWrite1h: 600_000 })
  expect(plusTokens(hour, hour)?.cacheWrite1h).toBe(1_200_000)
  expect(plusTokens(WRITES, WRITES)).toEqual({ ...WRITES, cacheWrite: 2_000_000 })
  const one = withTurnEnd(NO_STATS, { isMain: true, durationMs: 1, tokens: hour, model: 'claude-opus-5-5' })
  const two = withTurnEnd(one, { isMain: true, durationMs: 1, tokens: WRITES, model: 'claude-opus-5-5' })
  expect(two.byModel?.['claude-opus-5-5']).toEqual({ ...WRITES, cacheWrite: 2_000_000, cacheWrite1h: 600_000 })
  expect(withTurnEnd(NO_STATS, { isMain: true, durationMs: 1, tokens: WRITES, model: 'claude-opus-5-5' }).byModel?.['claude-opus-5-5']).toEqual(WRITES)
})

// ------------------------------------------------------------ the price table

test('the price table is dated, a model is priced by its family, and an unknown one as Opus', () => {
  expect(PRICES_DATE).toBe('2026-12')
  expect(priceOf('claude-opus-5-5')).toEqual({ input: 4, output: 20, cacheRead: 0.2 })
  expect(priceOf('claude-sonnet-5-5')).toEqual({ input: 2, output: 10, cacheRead: 0.1 })
  expect(priceOf('claude-haiku-5-5')).toEqual({ input: 0.1, output: 0.5, cacheRead: 0.01 })
  expect(priceOf('claude-fable-5-2')).toEqual({ input: 8, output: 40, cacheRead: 0.2 })
  expect(priceOf(undefined)).toBe(PRICES.opus)
  expect(priceOf('some-other-model')).toBe(PRICES.opus)
})

test('a cost adds input, cache writes at 1.25 × input, cache reads and output', () => {
  near(costOf(MILLION, 'claude-opus-5-5'), 4 + 5 + 0.2 + 20)
  near(costOf(MILLION, 'claude-sonnet-5-5'), 2 + 2.5 + 0.1 + 10)
  near(costOf(MILLION, 'claude-haiku-5-5'), 0.1 + 0.125 + 0.01 + 0.5)
  near(costOf(MILLION, 'claude-fable-5-2'), 8 + 10 + 0.2 + 40)
})

// ------------------------------------------------------------ the two terms

test('repricing saves what Opus would have cost over the agent’s own model, and nothing on Opus', () => {
  near(repriceSaving({ model: 'claude-sonnet-5-5', tokens: MILLION, calls: 0 }), 29.2 - 14.6)
  near(repriceSaving({ model: 'claude-haiku-5-5', tokens: MILLION, calls: 0 }), 29.2 - 0.735)
  expect(repriceSaving({ model: 'claude-opus-5-5', tokens: MILLION, calls: 0 })).toBe(0)
})

test('isolation is (calls + 1) × (main context − the agent’s average context per call), never below zero', () => {
  const tokens: Tokens = { input: 0, output: 0, cacheRead: 200_000, cacheWrite: 0 }
  // Ten requests averaging 20k each, against a 100k main context: 80k spared on each.
  expect(isolationTokens({ tokens, calls: 9, mainContext: 100_000 })).toBe(800_000)
  expect(isolationTokens({ tokens, calls: 9, mainContext: 10_000 })).toBe(0)
  expect(isolationTokens({ tokens, calls: 9 })).toBe(0)
})

// ------------------------------------------------------------ the net saving

test('the net saving is repricing plus isolation less coordination, and its percent is of the cost without the team', () => {
  const team = { a: { model: 'claude-sonnet-5-5', tokens: OUT, calls: 0 } satisfies TeamRun }
  const byModel = { 'claude-sonnet-5-5': OUT, 'claude-opus-5-5': { input: 1_000_000, output: 0, cacheRead: 0, cacheWrite: 0 } }
  // Repriced: 20 − 10 = $10; coordination: 1M tokens of Opus input, $4; the session cost $10 + $4.
  const v = savingsOf({ team, byModel, mainModel: 'claude-opus-5-5', coordination: 1_000_000 })
  near(v.usd, 6)
  expect(v.percent).toBe(30)
  expect(v.tokens).toBe(-1_000_000)
  expect(v.priceTableDate).toBe('2026-12')
  // The isolation term adds its tokens, priced as Opus cache reads.
  const isolated = savingsOf({
    team: { a: { model: 'claude-opus-5-5', tokens: { input: 0, output: 0, cacheRead: 200_000, cacheWrite: 0 }, calls: 9, mainContext: 100_000 } },
  })
  expect(isolated.tokens).toBe(800_000)
  near(isolated.usd, 0.16)
})

test('with no team agent the saving is zero, coordination or not, and nothing divides by zero', () => {
  const none = savingsOf({ coordination: 5000, byModel: { 'claude-opus-5-5': MILLION } })
  expect(none).toEqual({ percent: 0, tokens: 0, usd: 0, priceTableDate: PRICES_DATE })
  expect(savingsOf({})).toEqual({ percent: 0, tokens: 0, usd: 0, priceTableDate: PRICES_DATE })
  // A team agent that used nothing, in a session that cost nothing: no share can be said, and nothing divides by zero.
  const empty = savingsOf({ team: { a: { tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, calls: 0 } } })
  expect(empty.percent).toBeNull()
  expect(empty.usd).toBe(0)
  // Coordination that outweighs the session's whole cost: the cost without the team is below zero, the % undefined, the rest signed.
  const loss = savingsOf({ team: { a: { model: 'claude-opus-5-5', tokens: OUT, calls: 0 } }, coordination: 10_000_000 })
  expect(loss.percent).toBeNull()
  expect(loss.usd).toBeLessThan(0)
  expect(savingsTexts(loss)).toEqual({ percent: '—', tokens: '−10.0M', usd: '−$40.00' })
})

test('the figures are written signed: a loss reads as one', () => {
  expect(savingsTexts({ percent: 34, tokens: 120_000, usd: 1.234, priceTableDate: PRICES_DATE })).toEqual({ percent: '34%', tokens: '120k', usd: '$1.23' })
  expect(savingsTexts({ percent: -3.5, tokens: -1200, usd: -0.031, priceTableDate: PRICES_DATE })).toEqual({ percent: '−3.5%', tokens: '−1.2k', usd: '−$0.03' })
})

// ------------------------------------------------------------ the tallies

test('injected texts weigh their length over four, each rounded up', () => {
  expect(textsTokens(['abcd', 'abcde'])).toBe(3)
  expect(textsTokens([])).toBe(0)
})

test('a turn’s tokens are kept by model, and Claude’s own turn names the main model', () => {
  const one = withTurnEnd(NO_STATS, { isMain: true, durationMs: 1, tokens: OUT, model: 'claude-opus-5-5' })
  const two = withTurnEnd(one, { isMain: false, durationMs: 1, tokens: OUT, model: 'claude-haiku-5-5' })
  expect(two.mainModel).toBe('claude-opus-5-5')
  expect(two.byModel).toEqual({ 'claude-opus-5-5': OUT, 'claude-haiku-5-5': OUT })
})

test('a team agent’s entry is replaced on each end, and the oldest leave past the bound', () => {
  const run: TeamRun = { tokens: OUT, calls: 1 }
  let team = withTeamRun(undefined, 'a', run)
  team = withTeamRun(team, 'a', { ...run, calls: 5 })
  expect(team).toEqual({ a: { ...run, calls: 5 } })
  for (let i = 0; i < TEAM_RUNS_KEPT; i += 1) team = withTeamRun(team, `x${i}`, run)
  expect(Object.keys(team)).toHaveLength(TEAM_RUNS_KEPT)
  expect(team.a).toBeUndefined()
})

test('the session log entry carries the coordination tokens and the savings, readable and as data', () => {
  setLanguage('en')
  const row: AgentRow = {
    id: 'a',
    type: 'agent-team:implementer',
    role: 'implementer',
    description: 'Fix it',
    prompt: '',
    startedAt: 0,
    endedAt: 1000,
    lastActiveAt: 1000,
    calls: 0,
    status: 'done',
    model: 'claude-sonnet-5-5',
    tokens: OUT,
  }
  const text = runsEntry({ ...EMPTY, agents: [row] }, { folder: '/w' }, 0, undefined, true, {
    team: { a: { model: 'claude-sonnet-5-5', tokens: OUT, calls: 0 } },
    byModel: { 'claude-sonnet-5-5': OUT },
    coordination: 2000,
  })
  expect(text).toContain('Kit coordination so far: ≈ 2.0k tokens (est.)')
  expect(text).toContain('Team savings so far (est.): ≈ ')
  const data = JSON.parse(/<!-- agent-team (.*) -->/.exec(text)?.[1] ?? '{}') as { coordinationTokens: number; savings: Record<string, unknown> }
  expect(data.coordinationTokens).toBe(2000)
  expect(Object.keys(data.savings).sort()).toEqual(['percent', 'priceTableDate', 'tokens', 'usd'])
  expect(data.savings.priceTableDate).toBe('2026-12')
  // An undefined share is written as null.
  const none = runsEntry({ ...EMPTY, agents: [row] }, { folder: '/w' }, 0, undefined, true, { team: { a: { tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, calls: 0 } } })
  expect(none).toContain('"percent":null')
  expect(none).toContain('≈ — ·')
})

// ------------------------------------------------------------ the usage tab

test('the usage tab shows the coordination and the savings, each an estimate, with the method in one line', async ($, on) => {
  boot(on, { env: ENGLISH })
  await start($)
  await spawn($, 'a1', 'agent-team:implementer', { prompt: '## Goal\nFix it.\n## Why\nBecause.' })
  await finish($, 'a1', 'answer', usage('claude-sonnet-5-5', 0, 1_000_000))
  await finish($, undefined, 'answer', usage('claude-opus-5-5', 1000, 1000))
  await onTab($, 'usage')
  await openUsageFolds($)
  expect(await shows($, 'desktop', /^Team savings \(estimate\)$/, 'Text', 'usage')).toBe(true)
  expect(await shows($, 'desktop', /^≈ .+% · ≈ .+ tokens · ≈ \$.+ \(est\.\)$/, 'Text', 'usage')).toBe(true)
  expect(await shows($, 'desktop', /^Kit coordination \(estimate\)$/, 'Text', 'usage')).toBe(true)
  expect(await shows($, 'desktop', /^Estimate against the main loop doing it all on Opus.*counted low.*less the kit coordination; list prices of the 5.x models/, 'Text', 'usage')).toBe(true)
})
