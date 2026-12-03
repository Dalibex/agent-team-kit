import { expect } from 'claude-code/testing'
import { test } from './support'

import { teamDrawing } from '../hooks/drawing'
import type { Leaf } from '../hooks/drawing'
import { setLanguage } from '../hooks/i18n'
import { EMPTY, nextEdgeOf } from '../hooks/state'
import type { AgentRow, Role, Team, Usage } from '../types'

setLanguage('es')

const AT = 5_000_000
const USAGE: Usage = { at: 0, windows: [] }
const IDLE_ROLES: Exclude<Role, 'main'>[] = ['explorer', 'implementer', 'tester', 'reviewer', 'other']

const agent = (role: Exclude<Role, 'main'>, extra: Partial<AgentRow> = {}): AgentRow => ({
  id: `a-${role}`, type: role === 'other' ? 'Custom' : role, role, description: 'job', prompt: '', startedAt: AT - 3_600_000, calls: 0, lastActiveAt: 0, status: 'done', endedAt: AT - 3_500_000, ...extra,
})

/** Claude idle since long ago, one agent of each role done long ago. */
const idleTeam = (extra: Partial<Team> = {}): Team => ({
  ...EMPTY,
  main: { ...EMPTY.main, since: AT - 3_600_000, endedAt: AT - 3_500_000 },
  agents: IDLE_ROLES.map(role => agent(role)),
  ...extra,
})

const leavesOf = (squad: Team, at = AT, isMotionOn = true): Map<string, string> => {
  const d = teamDrawing(squad, at, USAGE, isMotionOn)

  return new Map([d.header, d.lead, ...d.slots].map((leaf: Leaf) => [leaf.key, leaf.source]))
}

test('an idle team with motion on draws every leaf identically a second and 30 seconds on, and every leaf but the header clock 5 minutes on', () => {
  const squad = idleTeam()
  const base = leavesOf(squad)
  expect(base.size).toBeGreaterThan(IDLE_ROLES.length)
  for (const later of [1000, 30_000]) {
    expect(leavesOf(squad, AT + later)).toEqual(base)
  }
  const later = leavesOf(squad, AT + 300_000)
  for (const [key, source] of base) if (key !== 'drawing-header') expect(later.get(key), key).toBe(source)
})

test('an idle team with motion on still loops in Claude and in every slot', () => {
  const base = leavesOf(idleTeam())
  for (const key of ['drawing-claude', ...IDLE_ROLES.filter(r => r !== 'other').map(r => `drawing-${r}`)]) {
    expect(base.get(key) ?? '').toMatch(/repeatCount="indefinite"/)
  }
})

test('an idle team with motion off has no animate, animateTransform or set in any leaf', () => {
  for (const [key, source] of leavesOf(idleTeam(), AT, false)) {
    expect(source, key).not.toMatch(/<animate|<set\b/)
  }
})

test('a new agent of one role changes only its own slot, Claude and the header; the other slots stay byte-identical', () => {
  const before = leavesOf(idleTeam())
  const squad = idleTeam()
  squad.agents = [...squad.agents.filter(a => a.role !== 'tester'), agent('tester', { id: 'a-new', status: 'running', startedAt: AT - 500, endedAt: undefined })]
  const after = leavesOf(squad)
  expect([...after.keys()]).toEqual([...before.keys()])
  expect(after.get('drawing-tester')).not.toBe(before.get('drawing-tester'))
  const allowed = new Set(['drawing-tester', 'drawing-claude', 'drawing-header'])
  for (const key of before.keys()) {
    if (!allowed.has(key)) expect(after.get(key), key).toBe(before.get(key))
  }
})

test('a stored team carrying an old rest object renders the same sources as one without it', () => {
  const squad = idleTeam()
  const stored = { ...squad, rest: { at: AT - 540_000, wokeAt: AT - 100, after: 60_000 } } as unknown as Team
  for (const later of [0, 1000, 300_000]) {
    expect(leavesOf(stored, AT + later)).toEqual(leavesOf(squad, AT + later))
  }
  expect(nextEdgeOf(stored, AT)).toBe(nextEdgeOf(squad, AT))
})

test('nextEdgeOf of a fully idle team is undefined: no rest edge is ahead', () => {
  expect(nextEdgeOf(idleTeam(), AT)).toBeUndefined()
  expect(nextEdgeOf(idleTeam(), AT + 300_000)).toBeUndefined()
})
