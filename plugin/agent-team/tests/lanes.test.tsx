import { expect } from 'claude-code/testing'
import { test } from './support'

import { EMPTY, timelineOf, withSpan } from '../hooks/state'
import { boot, finish, PANE, spawn, start, usage } from './support'
import type { AgentRow, Team } from '../types'

const S = 1000

const row = (id: string, role: AgentRow['role'], startedAt: number, extra: Partial<AgentRow> = {}): AgentRow =>
  ({ id, role, type: `agent-team:${role}`, description: id, prompt: '', startedAt, calls: 0, lastActiveAt: startedAt, status: 'done', ...extra }) as AgentRow

const squad = (agents: AgentRow[], main: Partial<Team['main']> = {}): Team => ({ ...EMPTY, agents, main: { ...EMPTY.main, ...main } })

test('each lane marks the cells its spans cover, from the first team agent to now', () => {
  const team = squad(
    [row('e1', 'explorer', 0, { endedAt: 30 * S }), row('i1', 'implementer', 20 * S, { endedAt: 60 * S })],
    { turns: [[0, 10 * S]], status: 'working', since: 90 * S },
  )
  const lanes = timelineOf(team, 100 * S, 10)
  expect(lanes?.from).toBe(0)
  expect(lanes?.lanes.map(l => [l.role, l.cells])).toEqual([
    ['main', '█········█'],
    ['explorer', '███·······'],
    ['implementer', '··████····'],
  ])
})

test("the axis starts at the first team agent shown: Claude's turns before it fall outside", () => {
  const M = 60 * S
  const team = squad(
    [row('e1', 'explorer', 20 * M, { endedAt: 22 * M }), row('i1', 'implementer', 21 * M, { endedAt: 26 * M })],
    { turns: [[0, 10 * M], [19 * M, 20.5 * M]] },
  )
  const lanes = timelineOf(team, 30 * M, 10)
  expect(lanes?.from).toBe(20 * M)
  expect(lanes?.lanes.map(l => [l.role, l.cells])).toEqual([
    ['main', '█·········'],
    ['explorer', '██········'],
    ['implementer', '·█████····'],
  ])
})

test("an agent's earlier rounds keep their own spans, a running one reaches now, and one asking ends on a mark", () => {
  const team = squad([
    row('i1', 'implementer', 70 * S, { status: 'running', earlier: [[0, 20 * S]] }),
    row('r1', 'reviewer', 30 * S, { endedAt: 50 * S, questions: ['which reading?'] }),
  ])
  const lanes = timelineOf(team, 100 * S, 10)
  expect(lanes?.lanes.map(l => [l.role, l.cells, l.isAsking])).toEqual([
    ['main', '··········', false],
    ['implementer', '██·····███', false],
    ['reviewer', '···██·····', true],
  ])
})

test('with no team agent there is no timeline, and a short session spans a minute at least', () => {
  expect(timelineOf(squad([], { turns: [[0, 5 * S]] }), 10 * S, 10)).toBeUndefined()
  const lanes = timelineOf(squad([row('e1', 'explorer', 50 * S, { endedAt: 55 * S })]), 60 * S, 12)
  expect(lanes?.from).toBe(0)
  expect(lanes?.lanes[1]?.cells).toBe('··········█·')
})

test('spans are bounded, the newest kept', () => {
  let spans: [number, number][] | undefined
  for (let i = 0; i < 30; i += 1) spans = withSpan(spans, i, i + 1)
  expect(spans?.length).toBe(12)
  expect(spans?.at(-1)).toEqual([29, 30])
})

test('the team tab shows the lanes once a team agent ran', async ($, on) => {
  const world = boot(on, { env: { LANG: 'en_US.UTF-8' } })
  await start($)
  await world.clock.advance(5 * S)
  await spawn($, 'e1', 'agent-team:explorer')
  await world.clock.advance(20 * S)
  await finish($, 'e1', 'answer', usage('claude-haiku-5-5', 10, 10))
  await world.clock.advance(5 * S)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const lanes = await ui.find({ type: 'Box', key: 'team-lanes' })
  const explorer = await ui.find({ type: 'Box', key: 'lane-explorer-e1' })
  // One glyph in every cell, lit where the lane ran and dim where it did not: lanes keep one width in any font.
  const lit = await ui.find({ type: 'Text', text: /^━+$/u })
  const mixed = await ui.find({ type: 'Text', text: /^[█·]+$/u })
  await ui.unmount()
  expect(lanes).toBeDefined()
  expect(explorer).toBeDefined()
  expect(lit).toBeDefined()
  expect(mixed).toBeUndefined()
})
