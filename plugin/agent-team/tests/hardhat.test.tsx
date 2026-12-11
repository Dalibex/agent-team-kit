import { expect } from 'claude-code/testing'
import { test } from './support'

import { figure, teamDrawing } from '../hooks/drawing'
import { setLanguage } from '../hooks/i18n'
import { EMPTY } from '../hooks/state'
import type { MainLoop, Team, Usage } from '../types'

setLanguage('es')

const AT = 1_000_000
const USAGE: Usage = { at: 0, windows: [] }

const HAT = 'M 11 16 C 11 4'
const ANTENNA = 'x1="30" y1="13"'
const TONGUE = 'fill="#ff6b9a"'

const animations = (svg: string): number => (svg.match(/<animate(?:Transform|Motion)? /g) ?? []).length

const team = (main: Partial<MainLoop> = {}): Team => ({ ...EMPTY, main: { ...EMPTY.main, since: AT - 5000, ...main } })
/** Claude's own image in the pane. */
const lead = (squad: Team, isMotionOn = true): string => teamDrawing(squad, AT, USAGE, isMotionOn).lead.source

// ------------------------------------------------------------ the figure

test('Claude building wears the hard hat and the tongue, in place of the antenna', () => {
  const built = figure('main', 'working', 70, 86, 1, undefined, true)
  expect(built).toContain(HAT)
  expect(built).toContain(TONGUE)
  expect(built).not.toContain(ANTENNA)
})

test('Claude not building keeps its antenna and has neither hat nor tongue', () => {
  const plain = figure('main', 'working', 70, 86, 1, undefined, false)
  expect(plain).toContain(ANTENNA)
  expect(plain).not.toContain(HAT)
  expect(plain).not.toContain(TONGUE)
  expect(plain).toBe(figure('main', 'working', 70, 86))
})

test('the hat is only for Claude: a subagent drawn as building stays bare', () => {
  for (const role of ['explorer', 'implementer', 'tester', 'reviewer'] as const) {
    expect(figure(role, 'working', 70, 86, 1, undefined, true)).toBe(figure(role, 'working', 70, 86))
  }
})

test('the hat is for the standing pose only: an idle Claude seated stays bare', () => {
  const idle = figure('main', 'idle', 70, 86, 1, undefined, true)
  expect(idle).not.toContain(HAT)
  expect(idle).not.toContain(TONGUE)
})

test('a still figure with the hat carries no SMIL; moving, the tongue wags', () => {
  expect(animations(figure('main', 'working', 70, 86, 1, undefined, true))).toBe(0)
  const moving = figure('main', 'working', 70, 86, 1, { elapsed: 3 }, true)
  expect(moving).toContain(HAT)
  expect(animations(moving)).toBeGreaterThan(0)
  expect(moving).toContain('rotate')
})

// ------------------------------------------------------------ Claude's image

test('Claude working with an edit tool as its last shows the hard hat', () => {
  for (const tool of ['Edit', 'Write', 'MultiEdit', 'NotebookEdit']) {
    const svg = lead(team({ status: 'working', lastTool: tool }))
    expect(svg).toContain(HAT)
    expect(svg).not.toContain(ANTENNA)
  }
})

test('Claude working with a non-edit tool keeps its antenna', () => {
  for (const tool of ['Read', 'Grep', 'Bash']) {
    const svg = lead(team({ status: 'working', lastTool: tool }))
    expect(svg).not.toContain(HAT)
    expect(svg).toContain(ANTENNA)
  }
})

test('Claude thinking, before any tool, keeps its antenna', () => {
  const svg = lead(team({ status: 'working' }))
  expect(svg).not.toContain(HAT)
  expect(svg).toContain(ANTENNA)
})

test('Claude idle with an edit as its last tool has no hat', () => {
  const svg = lead(team({ status: 'idle', lastTool: 'Edit' }))
  expect(svg).not.toContain(HAT)
  expect(svg).not.toContain(TONGUE)
})

test('with motion off Claude wears the hat with no SMIL', () => {
  const svg = lead(team({ status: 'working', lastTool: 'Edit' }), false)
  expect(svg).toContain(HAT)
  expect(animations(svg)).toBe(0)
})
