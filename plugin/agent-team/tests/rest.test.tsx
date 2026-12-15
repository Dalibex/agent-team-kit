import { expect } from 'claude-code/testing'
import { test } from './support'

import { teamDrawing } from '../hooks/drawing'
import type { Leaf } from '../hooks/drawing'
import { setLanguage } from '../hooks/i18n'
import { AFTERGLOW_MS, EMPTY, restEdgeOf } from '../hooks/state'
import type { AgentRow, Role, Team, Usage } from '../types'

setLanguage('es')

// Looping figures cost the desktop's renderer and GPU about a core at rest (measured 2026-12-12: ~111 % of one core
// with animations on, ~16 % off), so after a quiet stretch the person picks the figures hold their still poses.

const AT = 5_000_000
const MIN = 60_000
const USAGE: Usage = { at: 0, windows: [] }
const ROLES: Exclude<Role, 'main'>[] = ['explorer', 'implementer', 'tester', 'reviewer']

const animations = (svg: string): number => (svg.match(/<animate(?:Transform|Motion)? /g) ?? []).length

const agent = (role: Exclude<Role, 'main'>, endedAt: number): AgentRow => ({
  id: `a-${role}`, type: role, role, description: 'job', prompt: '', startedAt: endedAt - 60_000, calls: 0, lastActiveAt: 0, status: 'done', endedAt,
})

/** A team whose agents ended `quiet` ms before AT, Claude's turn too, the pane opened an hour before. */
const quietFor = (quiet: number, extra: Partial<Team> = {}): Team => ({
  ...EMPTY,
  main: { ...EMPTY.main, since: AT - quiet - 60_000, endedAt: AT - quiet, openedAt: AT - 3_600_000 },
  agents: ROLES.map(role => agent(role, AT - quiet)),
  ...extra,
})

const figures = (squad: Team, restMs: number | undefined, at = AT): Leaf[] => {
  const d = teamDrawing(squad, at, USAGE, true, {}, restMs)

  return [d.lead, ...d.slots]
}

test('after the chosen quiet stretch every figure holds its still pose', () => {
  for (const leaf of figures(quietFor(3 * MIN), 2 * MIN)) expect(animations(leaf.source), leaf.key).toBe(0)
})

test('before the quiet stretch is over the figures still loop', () => {
  for (const leaf of figures(quietFor(1 * MIN), 2 * MIN)) expect(animations(leaf.source), leaf.key).toBeGreaterThan(0)
})

test('with no rest chosen the figures loop however long the quiet', () => {
  for (const leaf of figures(quietFor(60 * MIN), undefined)) expect(animations(leaf.source), leaf.key).toBeGreaterThan(0)
})

test('a pane opened on a team that never worked loops for the stretch from its opening, then rests', () => {
  const fresh: Team = { ...EMPTY, main: { ...EMPTY.main, openedAt: AT - 30_000 } }
  for (const leaf of figures(fresh, 2 * MIN)) expect(animations(leaf.source), leaf.key).toBeGreaterThan(0)
  for (const leaf of figures(fresh, 2 * MIN, AT + 2 * MIN)) expect(animations(leaf.source), leaf.key).toBe(0)
})

test('a working Claude wakes every figure, however long the quiet before', () => {
  const woken = quietFor(30 * MIN)
  woken.main = { ...woken.main, status: 'working', since: AT - 1000, endedAt: undefined }
  for (const leaf of figures(woken, 2 * MIN)) expect(animations(leaf.source), leaf.key).toBeGreaterThan(0)
})

test('the rest edge is the end of the quiet stretch while it is ahead, and none once resting, while live or with no rest', () => {
  // an agent's afterglow is live too: the quiet stretch begins as it ends
  expect(restEdgeOf(quietFor(30_000), AT, 2 * MIN)).toBe(AT - 30_000 + AFTERGLOW_MS + 2 * MIN)
  expect(restEdgeOf(quietFor(3 * MIN), AT, 2 * MIN)).toBeUndefined()
  expect(restEdgeOf(quietFor(30_000), AT, undefined)).toBeUndefined()
  const live = quietFor(30_000)
  live.main = { ...live.main, status: 'working', since: AT - 1000, endedAt: undefined }
  expect(restEdgeOf(live, AT, 2 * MIN)).toBeUndefined()
})
