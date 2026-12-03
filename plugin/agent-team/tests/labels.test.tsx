import { expect } from 'claude-code/testing'
import { test } from './support'

import { check, LEAF_W, teamDrawing } from '../hooks/drawing'
import { pixelWord, wordWidth } from '../hooks/look'
import { EMPTY, MAIN_END_MS } from '../hooks/state'
import type { AgentRow, MainLoop, Team, Usage } from '../types'

const AT = 1_000_000
const USAGE: Usage = { at: 0, windows: [] }

const team = (main: Partial<MainLoop> = {}, agents: AgentRow[] = []): Team => ({
  ...EMPTY,
  main: { ...EMPTY.main, since: AT - 600_000, ...main },
  agents,
})

const agent = (extra: Partial<AgentRow> = {}): AgentRow => ({
  id: 'a1', type: 'Explore', role: 'explorer', description: 'look', prompt: '', startedAt: AT - 100_000, calls: 0, lastActiveAt: 0, status: 'running', ...extra,
})

const slotOf = (squad: Team, key: string, models: Parameters<typeof teamDrawing>[4] = {}): string =>
  teamDrawing(squad, AT, USAGE, true, models).slots.find(s => s.key === key)?.source ?? ''

// the box is x 4..136, y 2..126 in a leaf LEAF_W wide
const CX = LEAF_W / 2

test('an empty slot shows the model its role is set to, in the pixel font, and none when none is given', async () => {
  const tag = pixelWord('HAIKU', 13, 9, 1.25)
  expect(slotOf(team(), 'drawing-explorer', { explorer: 'haiku' })).toContain(tag)
  expect(slotOf(team(), 'drawing-explorer')).not.toContain(tag)
  // a slot's own agent's model wins over its role's
  const ran = slotOf(team({}, [agent({ status: 'done', endedAt: AT - 100_000, model: 'claude-opus-4' })]), 'drawing-explorer', { explorer: 'haiku' })
  expect(ran).toContain(pixelWord('OPUS', 13, 9, 1.25))
  expect(ran).not.toContain(tag)
})

test('the name is drawn in pixels, centred and inside the box even for the longest role', async () => {
  const src = slotOf(team(), 'drawing-implementer')
  const p = 1.5
  const left = CX - wordWidth('IMPLEMENTER', p) / 2
  expect(src).toContain(pixelWord('IMPLEMENTER', left, 91, p))
  expect(left).toBeGreaterThan(4 + 2)
  expect(left + wordWidth('IMPLEMENTER', p)).toBeLessThan(136 - 2)
  expect(src).not.toContain('>Implementer</text>')
})

test('the count of running agents is drawn under the name, in pixels, and only past one', async () => {
  const two = team({}, [agent({ id: 'a1' }), agent({ id: 'a2' })])
  const src = slotOf(two, 'drawing-explorer')
  expect(src).toContain(pixelWord('×2', CX - wordWidth('×2', 1.6) / 2, 104.5, 1.6))
  expect(src).not.toContain('>×2</text>')
  expect(slotOf(team({}, [agent()]), 'drawing-explorer')).not.toContain(pixelWord('×1', CX - wordWidth('×1', 1.6) / 2, 104.5, 1.6))
})

test('the marks sit in the top-right corner, inside the border', async () => {
  const x = (p: number): number => 136 - 7 - wordWidth('?', p)
  const asking = slotOf(team({}, [agent({ status: 'done', endedAt: AT - 100_000, questions: [{ question: 'q' } as never] })]), 'drawing-explorer')
  expect(asking).toContain(pixelWord('?', x(2), 9, 2))
  const failed = slotOf(team({}, [agent({ status: 'failed', endedAt: AT - 1000 })]), 'drawing-explorer')
  expect(failed).toContain(pixelWord('!', x(2), 9, 2))
  // Claude's failure mark is in the same corner
  const lead = teamDrawing(team({ apiError: 'boom' }), AT, USAGE).lead.source
  expect(lead).toContain(pixelWord('!', x(2), 9, 2))
})

test('Claude\'s check sits in the top-right corner and still fades with its window', async () => {
  const done = team({ status: 'idle', endedOk: true, endedAt: AT - 1000 })
  const lead = teamDrawing(done, AT, USAGE).lead.source
  expect(lead).toContain(check(136 - 7 - 8, 2 + 7 + 14, false))
  expect(lead).toContain('attributeName="opacity"')
  expect(MAIN_END_MS).toBeGreaterThan(1000)
  expect(teamDrawing(done, AT, USAGE, false).lead.source).toContain('stroke="#4caf50"')
})

test('a finished agent\'s check sits in its box\'s top-right corner, and fades with its afterglow', async () => {
  const done = team({}, [agent({ status: 'done', endedAt: AT - 1000 })])
  const src = slotOf(done, 'drawing-explorer')
  expect(src).toContain('<g transform="translate(67.5 9.5)">')
  expect(src).toContain('attributeName="opacity"')
  // outside the figure's own group, and gone with motion off only as an animation
  expect(src).toContain('fill="#3fbf7f"')
  const still = teamDrawing(done, AT, USAGE, false).slots.find(s => s.key === 'drawing-explorer')?.source ?? ''
  expect(still).toContain('translate(67.5 9.5)')
})
