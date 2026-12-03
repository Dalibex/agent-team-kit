import { expect } from 'claude-code/testing'
import { test } from './support'
import type { Engine } from 'claude-code/testing'

import { figure, scaleOfModel, teamDrawing } from '../hooks/drawing'
import type { Leaf, Pose } from '../hooks/drawing'
import { setLanguage } from '../hooks/i18n'
import { MOTION_OFF, MOTION_ON, pixelWord, wordWidth } from '../hooks/look'

/** The "?" mark in a box's top-right corner. */
const QMARK = pixelWord('?', 119, 9, 2)
import { AFTERGLOW_MS, EMPTY, FRAME_HOLD_MS, MOTION_KEY, PULSE_MS, SETTLE_MS } from '../hooks/state'
import type { AgentRow, MainLoop, Role, Team, Usage } from '../types'
import { PANE, boot, drawing, drawingLeaves, spawn, start } from './support'

setLanguage('es')

const AT = 1_000_000
const USAGE: Usage = { at: 0, windows: [] }
const ROLES: Role[] = ['main', 'explorer', 'implementer', 'tester', 'reviewer', 'other']
const POSES: Pose[] = ['working', 'idle', 'asking', 'done']

const animations = (svg: string): number => (svg.match(/<animate(?:Transform|Motion)? /g) ?? []).length

const team = (main: Partial<MainLoop> = {}, agents: AgentRow[] = []): Team => ({
  ...EMPTY,
  main: { ...EMPTY.main, since: AT - 5000, ...main },
  agents,
})
const agent = (extra: Partial<AgentRow> = {}): AgentRow => ({
  id: 'a1', type: 'Explore', role: 'explorer', description: 'look', prompt: '', startedAt: AT - 100_000, calls: 0, lastActiveAt: 0, status: 'running', ...extra,
})

/** The drawing's images by key, drawn at `at`. */
const leaves = (squad: Team, at = AT, isMotionOn = true): Map<string, string> => {
  const d = teamDrawing(squad, at, USAGE, isMotionOn)

  return new Map([d.header, d.lead, ...d.slots].map((leaf: Leaf) => [leaf.key, leaf.source]))
}
const slotOf = (squad: Team, role: Role, isMotionOn = true): string => leaves(squad, AT, isMotionOn).get(`drawing-${role}`) ?? ''

// ------------------------------------------------------------ the poses

test('each role has a pose per state, all different, and none of them moves', () => {
  for (const role of ROLES) {
    const drawn = POSES.map(pose => figure(role, pose, 70, 86))
    // the done check is the slot's, in its corner: the figure sits as idle does
    expect(new Set(drawn).size).toBe(POSES.length - 1)
    for (const one of drawn) expect(animations(one)).toBe(0)
  }
})

test('working stands with its tool, idle sits with half-shut eyes, asking raises a hand with a "?", done sits with a mark', () => {
  // the tool raised: the implementer's hammer, the explorer's lantern beam, the tester's tube, the reviewer's clipboard
  expect(figure('implementer', 'working', 70, 86)).toContain('rotate(-25 54.5 33)')
  expect(figure('explorer', 'working', 70, 86)).toContain('url(#dx-beam)')
  expect(figure('tester', 'working', 70, 86)).toContain('fill="#7cf29a"')
  expect(figure('reviewer', 'working', 70, 86)).toContain('fill="#b07a45"')
  // seated with its prop: the lantern's glow, the sandwich, the wand's bubble, the tea, Claude's note
  expect(figure('explorer', 'idle', 70, 86)).toContain('url(#dx-lamp)')
  expect(figure('implementer', 'idle', 70, 86)).toContain('fill="#7cc35a"')
  expect(figure('tester', 'idle', 70, 86)).toContain('stroke="#c8f7ff"')
  expect(figure('reviewer', 'idle', 70, 86)).toContain('fill="#c98a4b"')
  expect(figure('main', 'idle', 70, 86)).toContain('>♪</text>')
  // the lids come half way down: 55 % of an eye 11 high
  expect(figure('explorer', 'idle', 70, 86)).toContain('height="6.05"')
  expect(figure('explorer', 'working', 70, 86)).not.toContain('height="6.05"')
  for (const role of ROLES) {
    const asking = figure(role, 'asking', 70, 86)
    expect(asking).toContain('M 13 34 L 5 15')
    expect(asking).toContain('>?</text>')
    const done = figure(role, 'done', 70, 86)
    expect(done).toBe(figure(role, 'idle', 70, 86))
  }
})

test('the tester’s coat and the reviewer’s vest are clipped to the body', () => {
  for (const pose of ['working', 'idle'] as const) {
    expect(figure('tester', pose, 70, 86)).toMatch(/<clipPath id="dx-coat">.*clip-path="url\(#dx-coat\)"/)
    expect(figure('reviewer', pose, 70, 86)).toMatch(/<clipPath id="dx-vest">.*clip-path="url\(#dx-vest\)"/)
  }
})

test('a slot takes the pose of its state: running works, asking asks, freshly done is done, anything else idles', () => {
  const working = slotOf(team({}, [agent()]), 'explorer')
  expect(working).toContain('url(#dx-beam)')

  const asking = slotOf(team({}, [agent({ status: 'done', endedAt: AT - 1000, questions: ['a?'] })]), 'explorer')
  expect(asking).toContain('M 13 34 L 5 15')

  const done = slotOf(team({}, [agent({ status: 'done', endedAt: AT - 1000 })]), 'explorer')
  expect(done).toContain('fill="#3fbf7f"')
  expect(done).toContain('url(#dx-lamp)')

  const rested = slotOf(team({}, [agent({ status: 'done', endedAt: AT - AFTERGLOW_MS - 1000 })]), 'explorer')
  expect(rested).not.toContain('fill="#3fbf7f"')
  expect(rested).toContain('url(#dx-lamp)')

  for (const status of ['failed', 'stopped'] as const) {
    expect(slotOf(team({}, [agent({ status, endedAt: AT - 1000 })]), 'explorer')).toContain('url(#dx-lamp)')
  }
  expect(slotOf(team(), 'explorer')).toContain('url(#dx-lamp)')
})

test('the state is never told by the figure alone: the "?", the ×2 and the name stay as text', () => {
  const asking = slotOf(team({}, [agent({ status: 'done', endedAt: AT - 1000, questions: ['a?'] })]), 'explorer')
  expect(asking).toContain(QMARK)
  const two = slotOf(team({}, [agent(), agent({ id: 'a2' })]), 'explorer')
  expect(two).toContain(pixelWord('×2', 70 - wordWidth('×2', 1.6) / 2, 104.5, 1.6))
  expect(two).toContain(pixelWord('EXPLORER', 70 - wordWidth('EXPLORER', 1.5) / 2, 91, 1.5))
})

test('a figure is 0.88 of its size on Haiku, 1.08 on Opus, as is on Sonnet or an unknown model', () => {
  expect(scaleOfModel('claude-haiku-4-5')).toBe(0.88)
  expect(scaleOfModel('claude-opus-5-5')).toBe(1.08)
  expect(scaleOfModel('claude-sonnet-5-5')).toBe(1)
  expect(scaleOfModel(undefined)).toBe(1)
  expect(slotOf(team({}, [agent({ model: 'claude-haiku-4-5' })]), 'explorer')).toContain('scale(0.88)')
  expect(slotOf(team({}, [agent({ model: 'claude-opus-5-5' })]), 'explorer')).toContain('scale(1.08)')
  expect(slotOf(team({}, [agent({ model: 'claude-sonnet-5-5' })]), 'explorer')).toContain('scale(1)')
})

// ------------------------------------------------------------ one image per agent

test('the drawing is a header, Claude and one image per slot, each its own document, with no wires', () => {
  const d = teamDrawing(team(), AT, USAGE)
  expect([d.header.key, d.lead.key, ...d.slots.map(s => s.key)]).toEqual([
    'drawing-header',
    'drawing-claude',
    'drawing-explorer',
    'drawing-implementer',
    'drawing-tester',
    'drawing-reviewer',
  ])
  expect(Object.keys(d)).not.toContain('wires')
  for (const leaf of [d.header, d.lead, ...d.slots]) {
    expect(leaf.source.startsWith(`<svg xmlns="http://www.w3.org/2000/svg" id="${leaf.key}"`)).toBe(true)
    expect(leaf.source.endsWith('</svg>')).toBe(true)
    expect(leaf.alt.length).toBeGreaterThan(0)
    expect(leaf.source).not.toContain('stroke-dasharray')
  }
})

test('in one state every image is the same markup on every tick, motion on or off', () => {
  const squads = [
    team(),
    team({ status: 'working' }),
    team({ status: 'working', lastTool: 'Bash' }, [agent(), agent({ id: 'a2', role: 'tester', type: 'agent-team:tester' })]),
    team({}, [agent({ status: 'done', endedAt: AT - AFTERGLOW_MS - 5000, questions: ['a?'] })]),
  ]
  for (const squad of squads) {
    for (const isMotionOn of [true, false]) {
      // past the settle redraws, the one change a state's images make at rest
      const first = leaves(squad, AT + SETTLE_MS, isMotionOn)
      for (const later of [1000, 2000, 3000]) expect(leaves(squad, AT + SETTLE_MS + later, isMotionOn)).toEqual(first)
    }
  }
})

test("an agent's change redraws its own image alone; Claude, the header and the other slots keep theirs", () => {
  const running = (implementer: Partial<AgentRow>): Team =>
    team({ status: 'working', lastTool: 'Read' }, [
      agent({ startedAt: AT - 60_000 }),
      agent({ id: 'a2', role: 'implementer', type: 'agent-team:implementer', startedAt: AT - 60_000, ...implementer }),
    ])
  const before = leaves(running({}))
  const after = leaves(running({ status: 'done', endedAt: AT - AFTERGLOW_MS / 2 }))

  expect(after.get('drawing-implementer')).not.toBe(before.get('drawing-implementer'))
  // Claude hops as the report lands and is redrawn at that hop's edges, its loops in phase; with motion off it keeps its image
  expect(after.get('drawing-claude')).not.toBe(before.get('drawing-claude'))
  expect(leaves(running({ status: 'done', endedAt: AT - AFTERGLOW_MS / 2 }), AT, false).get('drawing-claude')).toBe(leaves(running({}), AT, false).get('drawing-claude'))
  for (const key of ['drawing-header', 'drawing-explorer', 'drawing-tester', 'drawing-reviewer']) {
    expect(after.get(key)).toBe(before.get(key))
  }

  // a question from the tester touches the tester's image alone
  const quiet = team({}, [agent({ id: 't1', role: 'tester', type: 'agent-team:tester', status: 'done', endedAt: AT - AFTERGLOW_MS - 5000 })])
  const asks = team({}, [agent({ id: 't1', role: 'tester', type: 'agent-team:tester', status: 'done', endedAt: AT - AFTERGLOW_MS - 5000, questions: ['a?'] })])
  const [a, b] = [leaves(quiet), leaves(asks)]
  const changed = [...a.keys()].filter(key => a.get(key) !== b.get(key))
  expect(changed).toEqual(['drawing-tester'])
})

// ------------------------------------------------------------ motion off

test('with motion off no image carries SMIL, nor the one-shot pieces that would stand frozen', () => {
  const fresh: Team = team({ status: 'working', endedAt: AT - 500, apiError: 'overloaded' }, [
    agent({ status: 'done', endedAt: AT - 500 }),
    agent({ id: 'a2', role: 'implementer', type: 'agent-team:implementer', startedAt: AT - 500 }),
    agent({ id: 'a3', role: 'tester', type: 'agent-team:tester', status: 'failed', endedAt: AT - 500 }),
  ])
  const on = [...leaves(fresh, AT, true).values()].join('')
  const off = [...leaves(fresh, AT, false).values()].join('')
  expect(animations(on)).toBeGreaterThan(0)
  // the confetti and the pulses are there with motion on
  expect(on).toContain('fill="freeze"')
  expect(on).toContain('<animateMotion')

  expect(animations(off)).toBe(0)
  // no confetti left standing at its start, no pulse dot left over a slot
  expect(off).not.toContain('width="4" height="4" fill="#ff7a45"')
  expect(off).not.toContain('<circle r="6"')
  // the poses are the same either way: the done mark and the asking hand are still drawn
  expect(off).toContain('fill="#3fbf7f"')
  // the header's words say so
  expect(teamDrawing(fresh, AT, USAGE, false).header.alt).toContain('Animaciones desactivadas')
  expect(teamDrawing(fresh, AT, USAGE, true).header.alt).toContain('Animaciones activadas')
})

// ------------------------------------------------------------ the switch

/** A press on a button of the pane, as a click does. */
const press = async ($: Engine, key: string): Promise<void> => {
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key })
  await ui.unmount()
}

/** The animations switch's label. */
const label = async ($: Engine, surface: 'terminal' | 'desktop' = 'desktop'): Promise<string | undefined> => {
  const ui = await $.ui.mount({ ...PANE, surface })
  const button = await ui.find({ type: 'Button', key: 'toggle-motion' })
  await ui.unmount()

  return button === undefined ? undefined : String(button.props.label)
}

test('the animations switch sits under the bell, on by default, an icon alone', async ($, on) => {
  boot(on)
  await start($)
  expect(await label($)).toBe(MOTION_ON)
  expect(await label($, 'terminal')).toBe(MOTION_ON)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const keys = (await ui.findAll({ type: 'Button' })).map(button => button.key)
  await ui.unmount()
  expect(keys.indexOf('toggle-motion')).toBe(keys.indexOf('toggle-notify') + 1)
})

test('a press turns the animations off, stores it, and the drawing holds still; another turns them on', async ($, on) => {
  const world = boot(on)
  await start($)
  await spawn($, 'a1', 'Explore')
  expect(animations(await drawing($))).toBeGreaterThan(0)

  await world.clock.advance(FRAME_HOLD_MS)
  await press($, 'toggle-motion')
  expect(await label($)).toBe(MOTION_OFF)
  expect(world.stored[MOTION_KEY]).toBe(false)
  expect(animations(await drawing($))).toBe(0)
  // the explorer still works, in its working pose
  expect((await drawingLeaves($)).get('drawing-explorer')).toContain('url(#dx-beam)')

  await world.clock.advance(FRAME_HOLD_MS)
  await press($, 'toggle-motion')
  expect(await label($)).toBe(MOTION_ON)
  expect(world.stored[MOTION_KEY]).toBe(true)
  expect(animations(await drawing($))).toBeGreaterThan(0)
})

test('a session whose store has the animations off starts with them off; anything else starts them on', async ($, on) => {
  boot(on, { store: { [MOTION_KEY]: false } })
  await start($)
  expect(await label($)).toBe(MOTION_OFF)
  await spawn($, 'a1', 'Explore')
  expect(animations(await drawing($))).toBe(0)
})

test('a stored value that is not false starts the animations on', async ($, on) => {
  boot(on, { store: { [MOTION_KEY]: 'no' } })
  await start($)
  expect(await label($)).toBe(MOTION_ON)
})

test('a fresh pulse drops into its slot only with motion on', () => {
  const sent = team({ status: 'working' }, [agent({ startedAt: AT - PULSE_MS / 2 })])
  expect(leaves(sent, AT, true).get('drawing-explorer')).toContain('<animateMotion')
  expect(leaves(sent, AT, false).get('drawing-explorer')).not.toContain('dx-mail')
})
