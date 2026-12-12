import { expect } from 'claude-code/testing'
import { test } from './support'
import type { Engine } from 'claude-code/testing'

import { armedBookFrom, contextFor, hiddenSkillsFrom, hiddenSkillsNote, packsFrom, pickedSkills, projectKeyOf, shortAbout, slotsFrom, withArmed, withPackSkill } from '../hooks/state'
import { boot as bootAt, PANE, shows } from './support'


/** The engine beneath the plugin, the pane opening on the skills tab. */
const boot: typeof bootAt = (on, options = {}) => bootAt(on, { ...options, store: { tab: 'skills', ...options.store } })

/** Sends a prompt the way the person's Enter does. */
const ask = ($: Engine, text: string) => $.prompt.submit({ text, origin: { kind: 'composer' }, wait: false } as never)

/** Starts a session in `cwd` with the skills tab on the loose skills. */
const startIn = async ($: Engine, cwd: string): Promise<void> => {
  await $.session.start({ cwd, surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'skills-loose' })
  await ui.unmount()
}

/** Presses the Buttons keyed `keys` in turn, each on a fresh drawing, as clicks in the pane do. */
const press = async ($: Engine, ...keys: string[]): Promise<void> => {
  for (const key of keys) {
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    await ui.press({ key })
    await ui.unmount()
  }
}

const PACK = {
  id: 'p1',
  name: 'UrbanPulse',
  skills: ['urbanpulse-dev:urbanpulse-dev', 'code-review', null, null, null, null, null, null, null, null, null, null],
}

// ------------------------------------------------------------ migration from 0.7

test('the 0.7 slots come back as the loose skills, all eight kept', async ($, on) => {
  const slots = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']
  boot(on, { store: { skillSlots: slots } })
  await startIn($, '/work')
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  for (let i = 0; i < 8; i += 1) {
    const found = await ui.find({ type: 'Button', key: `slot-btn-${i}` })
    expect(String(found?.props.label)).toBe(slots[i])
  }
  await ui.unmount()
})

test('a 0.7 store with no packs and no picks starts with nothing picked', async ($, on) => {
  const world = boot(on, { store: { skillSlots: ['a', null, null, null, null, null, null, null] } })
  await startIn($, '/work')
  await ask($, 'hola')
  expect(world.submitted.at(-1)?.context).toEqual([])
})

// ------------------------------------------------------------ picks kept per project

test('picking a skill keeps it for the project in the store, unpicking it clears it', async ($, on) => {
  const store: Record<string, unknown> = { skillSlots: ['code-review', null, null, null, null, null, null, null] }
  const world = boot(on, { store })
  await startIn($, 'C:\\Users\\Ana\\proyecto\\')
  await press($, 'slot-btn-0')
  expect(armedBookFrom(world.stored.armedByProject)['c:/users/ana/proyecto']?.skills).toEqual(['code-review'])
  // unpicking it leaves nothing kept for the project
  await press($, 'slot-btn-0')
  expect(armedBookFrom(world.stored.armedByProject)).toEqual({})
})

test('picks stored for a project come back for it and not for another', async ($, on) => {
  const store = {
    skillSlots: ['code-review', null, null, null, null, null, null, null],
    skillPacks: [PACK],
    armedByProject: { '/work': { skills: ['code-review'], packs: ['p1'], at: 5 } },
  }
  const world = boot(on, { store })
  await startIn($, '/elsewhere')
  await ask($, 'hola')
  expect(world.submitted.at(-1)?.context).toEqual([])
})

test('picks stored for the project ride along with its prompts', async ($, on) => {
  const store = {
    skillSlots: ['code-review', null, null, null, null, null, null, null],
    skillPacks: [PACK],
    armedByProject: { '/work': { skills: ['code-review'], packs: ['p1'], at: 5 } },
  }
  const world = boot(on, { store })
  await startIn($, '/work/')
  await ask($, 'hola')
  const context = world.submitted.at(-1)?.context ?? []
  expect(context).toHaveLength(2)
  expect(context[0]).toContain('"code-review"')
  // the pack offers what the loose pick does not already load
  expect(context[1]).toContain('- "UrbanPulse":\n  - "urbanpulse-dev:urbanpulse-dev"\n')
  expect(context[1]).not.toContain('"code-review"')
  expect(context[1]).not.toContain('when in doubt')
})

test('a stored pick whose slot or pack is gone is dropped', async ($, on) => {
  const store = {
    skillSlots: [null, null, null, null, null, null, null, null],
    skillPacks: [],
    armedByProject: { '/work': { skills: ['code-review'], packs: ['p1'], at: 5 } },
  }
  const world = boot(on, { store })
  await startIn($, '/work')
  await ask($, 'hola')
  expect(world.submitted.at(-1)?.context).toEqual([])
})

test('a skill the session no longer has is left out of the prompt', async ($, on) => {
  const store = {
    skillSlots: ['gone', 'code-review', null, null, null, null, null, null],
    armedByProject: { '/work': { skills: ['gone', 'code-review'], packs: [], at: 5 } },
  }
  const world = boot(on, { store })
  world.commands = [{ name: 'code-review', description: 'Reviews', source: 'user' }] as never
  await startIn($, '/work')
  await ask($, 'hola')
  const context = world.submitted.at(-1)?.context ?? []
  expect(context).toHaveLength(1)
  expect(context[0]).toContain('"code-review"')
  expect(context[0]).not.toContain('"gone"')
})

test('a skill that ships with Claude Code counts as installed: a picked pack offers it', async ($, on) => {
  const store = {
    skillPacks: [{ id: 'p1', name: 'Bundled', skills: ['simplify', 'gone'] }],
    armedByProject: { '/work': { skills: [], packs: ['p1'], at: 5 } },
  }
  const world = boot(on, { store })
  world.commands = [{ name: 'simplify', description: 'Simplifies', source: 'builtin' }] as never
  await startIn($, '/work')
  await ask($, 'hola')
  const context = world.submitted.at(-1)?.context ?? []
  expect(context).toHaveLength(1)
  expect(context[0]).toContain('"simplify"')
  expect(context[0]).not.toContain('"gone"')
})

// ------------------------------------------------------------ the pure logic

test('packs read back from anything the store held', () => {
  expect(packsFrom(undefined)).toHaveLength(24)
  expect(packsFrom('nope').every(p => p === null)).toBe(true)
  const [one, two] = packsFrom([{ id: 'x', name: '  Mi   pack  ', skills: [' a ', 3, ''] }, { name: 'sin id' }])
  expect(one).toEqual({ id: 'x', name: 'Mi pack', skills: ['a'] })
  expect(two).toBeNull()
})

test('a skill in two picked packs is offered once, by the first', () => {
  const other = { ...PACK, id: 'p2', name: 'Revisión', skills: ['code-review', 'security-review', ...PACK.skills.slice(2)] }
  const picked = pickedSkills([], packsFrom([PACK, other]), ['p1', 'p2'], [])
  expect(picked.offer).toEqual([
    { id: 'p1', name: 'UrbanPulse', skills: ['urbanpulse-dev:urbanpulse-dev', 'code-review'] },
    { id: 'p2', name: 'Revisión', skills: ['security-review'] },
  ])
})

test('an unpicked pack offers nothing', () => {
  expect(pickedSkills([], packsFrom([PACK]), [], []).offer).toEqual([])
})

test('only off and user-invocable-only hide a skill, by bare name; plugin skills are not covered by skillOverrides', () => {
  const hidden = hiddenSkillsFrom({ f: 'off', a: 'off', b: 'on', c: 'user-invocable-only', d: 'name-only', e: 7, 'x:y': 'off' })
  expect(hidden).toEqual(['a', 'c', 'f'])
  expect(hiddenSkillsFrom(undefined)).toEqual([])
  expect(hiddenSkillsFrom(null)).toEqual([])
  expect(hiddenSkillsFrom(['off'])).toEqual([])
  expect(hiddenSkillsFrom({})).toEqual([])
})

test('a skill hidden by skillOverrides is neither loaded nor offered', () => {
  const pack = { ...PACK, skills: ['urbanpulse-dev:urbanpulse-dev', 'code-review', 'security-review'] }
  const picked = pickedSkills(['code-review'], packsFrom([pack]), ['p1'], [], ['security-review'])
  expect(picked.load).toEqual(['code-review'])
  expect(picked.offer).toEqual([{ id: 'p1', name: 'UrbanPulse', skills: ['urbanpulse-dev:urbanpulse-dev'] }])
  const hiddenLoose = pickedSkills(['security-review', 'code-review'], [], [], [], ['security-review'])
  expect(hiddenLoose.load).toEqual(['code-review'])
  expect(hiddenSkillsNote(['a', 'b:c'])).toBe(
    'Picked pack skills turned off in skillOverrides: a, b:c. They cannot be loaded; if the task needs one, tell the person it is off in their settings.',
  )
})

test('project keys ignore the slash style and a Windows drive path ignores case', () => {
  expect(projectKeyOf('C:\\Users\\Ana\\Proyecto\\')).toBe('c:/users/ana/proyecto')
  expect(projectKeyOf('/home/ana/Proyecto/')).toBe('/home/ana/Proyecto')
  expect(projectKeyOf('/')).toBe('/')
})

test('a project with nothing picked leaves the book; past the limit the oldest go', () => {
  let book = withArmed({}, '/a', { skills: ['x'], packs: [], at: 1 })
  book = withArmed(book, '/a', { skills: [], packs: [], at: 2 })
  expect(book).toEqual({})
  for (let i = 0; i < 45; i += 1) book = withArmed(book, `/p${i}`, { skills: ['x'], packs: [], at: i })
  expect(Object.keys(book)).toHaveLength(40)
  expect(book['/p0']).toBeUndefined()
  expect(book['/p44']).toBeDefined()
})

// ------------------------------------------------------------ the packs view

const COMMANDS = [
  { name: 'code-review', description: 'Reviews', source: 'user' },
  { name: 'frontend-design:frontend-design', description: 'Design', source: 'plugin' },
]

/** Starts in `/work` on the skills tab's packs view, the one it opens on. */
const startOnPacks = ($: Engine) => $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })

/** The label of the Button keyed `key` on the desktop, if it is drawn. */
const labelOf = async ($: Engine, key: string): Promise<string | undefined> => {
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const found = await ui.find({ type: 'Button', key })
  await ui.unmount()

  return found === undefined ? undefined : String(found.props.label)
}

test('the skills tab opens on twenty-four empty pack slots, with the loose skills a press away', async ($, on) => {
  boot(on)
  await startOnPacks($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.findAll({ type: 'Button', text: /^＋$/ })).toHaveLength(24)
  expect(String((await ui.find({ type: 'Button', key: 'skills-loose' }))?.props.label)).toBe('Skills sueltas')
  await ui.press({ key: 'skills-loose' })
  await ui.unmount()
  expect(await labelOf($, 'slot-btn-0')).toBe('＋')
  await press($, 'skills-packs')
  expect(await labelOf($, 'pack-btn-0')).toBe('＋')
})

test('a new pack is named in its text field and filled with the picker; both are kept', async ($, on) => {
  const world = boot(on)
  world.commands = COMMANDS as never
  await startOnPacks($)
  await press($, 'pack-btn-0')

  let ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.input({ key: 'pack-name', text: '  Revisión   web  ', kind: 'change' })
  await ui.unmount()
  // the empty pack slot picks from the same picker as the loose ones
  await press($, 'pack-slot-0', 'skills-group-0', 'skills-choice-0')
  await press($, 'pack-slot-1', 'skills-group-1', 'skills-choice-0')
  expect(await labelOf($, 'pack-slot-0')).toBe('code-review')
  expect(await labelOf($, 'pack-slot-1')).toBe('frontend-design')

  const kept = packsFrom(world.stored.skillPacks2)[0]
  expect(kept?.name).toBe('Revisión web')
  expect(kept?.skills.slice(0, 2)).toEqual(['code-review', 'frontend-design:frontend-design'])

  await press($, 'pack-back')
  expect(await labelOf($, 'pack-btn-0')).toBe('Revisión web (2)')
  ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.findAll({ type: 'Button', text: /^＋$/ })).toHaveLength(23)
  await ui.unmount()
})

test('a picked pack lights up, rides with prompts as an offer and is kept for the project', async ($, on) => {
  const world = boot(on, { store: { skillPacks: [PACK] } })
  await startOnPacks($)
  await press($, 'pack-btn-0')
  expect(await labelOf($, 'pack-btn-0')).toBe('● UrbanPulse (2)')
  expect(armedBookFrom(world.stored.armedByProject)['/work']?.packs).toEqual(['p1'])

  await ask($, 'hola')
  expect(world.submitted.at(-1)?.context?.[0]).toContain('- "UrbanPulse":\n  - "urbanpulse-dev:urbanpulse-dev"\n  - "code-review"\n')
  expect(await shows($, 'desktop', /▣ UrbanPulse/)).toBe(true)

  await press($, 'pack-btn-0')
  await ask($, 'otra')
  expect(world.submitted.at(-1)?.context).toEqual([])
})

test('in edit mode a press opens the pack; deleting it takes two presses and drops its pick', async ($, on) => {
  const world = boot(on, { store: { skillPacks: [PACK], armedByProject: { '/work': { skills: [], packs: ['p1'], at: 1 } } } })
  await startOnPacks($)
  await press($, 'skills-edit')
  expect(await labelOf($, 'pack-btn-0')).toBe('✎ UrbanPulse')
  await press($, 'pack-btn-0')
  expect(await labelOf($, 'pack-pick')).toBe('● Marcado')

  await press($, 'pack-delete')
  expect(await labelOf($, 'pack-delete')).toBe('¿Seguro? Pulsa otra vez')
  expect(packsFrom(world.stored.skillPacks2)[0]).not.toBeNull()
  await press($, 'pack-delete')

  expect(packsFrom(world.stored.skillPacks2)[0]).toBeNull()
  expect(armedBookFrom(world.stored.armedByProject)).toEqual({})
  expect(await labelOf($, 'pack-delete')).toBeUndefined()
})

test('a skill the session no longer has is flagged in its slot and its pack', async ($, on) => {
  const world = boot(on, { store: { skillPacks: [PACK], skillSlots: ['gone', null, null, null, null, null, null, null] } })
  world.commands = COMMANDS as never
  await startOnPacks($)
  await world.clock.advance(2500)
  expect(await shows($, 'desktop', /1 no instalada$/)).toBe(true)
  await press($, 'skills-loose')
  expect(await labelOf($, 'slot-btn-0')).toBe('⚠ gone')
})

test('keys 1 to 9 press the first nine packs; an empty slot takes no key', async ($, on) => {
  const many = Array.from({ length: 10 }, (_, i) => ({ ...PACK, id: `p${i}`, name: `Pack ${i}` }))
  boot(on, { store: { skillPacks: [...many, null, null] } })
  await startOnPacks($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Button', key: 'pack-btn-0' }))?.props.hotkey).toBe('1')
  expect((await ui.find({ type: 'Button', key: 'pack-btn-8' }))?.props.hotkey).toBe('9')
  expect((await ui.find({ type: 'Button', key: 'pack-btn-9' }))?.props.hotkey).toBeUndefined()
  expect((await ui.find({ type: 'Button', key: 'pack-btn-10' }))?.props.hotkey).toBeUndefined()
  await ui.unmount()
})

test('an empty pack slot takes no key, so a stray digit makes no pack', async ($, on) => {
  boot(on)
  await startOnPacks($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Button', key: 'pack-btn-0' }))?.props.hotkey).toBeUndefined()
  await ui.unmount()
})

test('a pack another window made meanwhile survives a change made here', async ($, on) => {
  const world = boot(on, { store: { skillPacks: [PACK] } })
  await startOnPacks($)
  // another window adds a pack in the second slot after this session read the store
  world.stored.skillPacks2 = [PACK, { ...PACK, id: 'p2', name: 'Otra ventana' }]
  await press($, 'skills-edit', 'pack-btn-0')
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.input({ key: 'pack-name', text: 'Urban', kind: 'change' })
  await ui.unmount()
  const kept = packsFrom(world.stored.skillPacks2)
  expect(kept[0]?.name).toBe('Urban')
  expect(kept[1]?.name).toBe('Otra ventana')
})

test('a name keeps its spaces while it is typed and is tidied on leaving the pack', async ($, on) => {
  const world = boot(on)
  await startOnPacks($)
  await press($, 'pack-btn-0')
  let before = ''
  for (const typed of ['C', 'Co', 'Code', 'Code ', 'Code R', 'Code Review ']) {
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    expect((await ui.find({ type: 'Input', key: 'pack-name' }))?.props.value).toBe(before)
    await ui.input({ key: 'pack-name', text: typed, kind: 'change' })
    await ui.unmount()
    before = typed
  }
  await press($, 'pack-back')
  expect(packsFrom(world.stored.skillPacks2)[0]?.name).toBe('Code Review')
  expect(await labelOf($, 'pack-btn-0')).toBe('Code Review (0)')
})

test('a pack left unnamed and empty is dropped on leaving it', async ($, on) => {
  const world = boot(on)
  await startOnPacks($)
  await press($, 'pack-btn-0', 'pack-back')
  expect(packsFrom(world.stored.skillPacks2)[0]).toBeNull()
  expect(await labelOf($, 'pack-btn-0')).toBe('＋')
})

test('a delete asked and left waits for two presses again', async ($, on) => {
  const world = boot(on, { store: { skillPacks: [PACK] } })
  await startOnPacks($)
  await press($, 'skills-edit', 'pack-btn-0', 'pack-delete', 'pack-back', 'pack-btn-0')
  expect(await labelOf($, 'pack-delete')).toBe('Borrar pack')
  await press($, 'pack-delete')
  expect(packsFrom(world.stored.skillPacks2)[0]).not.toBeNull()
})

test('a pack with a skill the session no longer has shows ⚠ on its button', async ($, on) => {
  const world = boot(on, { store: { skillPacks: [PACK] } })
  world.commands = COMMANDS as never
  await startOnPacks($)
  await world.clock.advance(2500)
  expect(await labelOf($, 'pack-btn-0')).toBe('⚠ UrbanPulse (2)')
})

test('after /cd the picks are the new project’s, and the old project’s are left as they were', async ($, on) => {
  const store = {
    skillSlots: ['code-review', null, null, null, null, null, null, null],
    armedByProject: { '/a': { skills: ['code-review'], packs: [], at: 1 } },
  }
  const world = boot(on, { store })
  await $.session.start({ cwd: '/a', surface: 'desktop', isInteractive: true })
  world.root = '/b'
  await ask($, 'hola')
  expect(world.submitted.at(-1)?.context).toEqual([])
  await press($, 'skills-loose', 'slot-btn-0')
  const book = armedBookFrom(world.stored.armedByProject)
  expect(book['/a']?.skills).toEqual(['code-review'])
  expect(book['/b']?.skills).toEqual(['code-review'])
  world.root = '/a'
  await ask($, 'otra')
  expect(world.submitted.at(-1)?.context?.[0]).toContain('"code-review"')
})

test('an open pack shows its skills and one ＋ slot, and an old padded pack keeps its skills', async ($, on) => {
  const world = boot(on, { store: { skillPacks: [PACK] } })
  await startOnPacks($)
  await press($, 'skills-edit', 'pack-btn-0')
  expect(await labelOf($, 'pack-slot-0')).toBe('urbanpulse-dev')
  expect(await labelOf($, 'pack-slot-1')).toBe('code-review')
  expect(await labelOf($, 'pack-slot-2')).toBe('＋')
  expect(await labelOf($, 'pack-slot-3')).toBeUndefined()
  // the first read copies the packs to the compact key and leaves the 0.9.3 key as it was
  expect(world.stored.skillPacks).toEqual([PACK])
  expect(packsFrom(world.stored.skillPacks2)[0]?.skills).toEqual(['urbanpulse-dev:urbanpulse-dev', 'code-review'])
})

test('an old store with gaps in a pack keeps every skill, in order, with the gaps squeezed out', async ($, on) => {
  const gapped = { ...PACK, skills: ['a', null, 'b', null, ' ', 'c', ...Array.from({ length: 18 }, () => null)] }
  const world = boot(on, { store: { skillPacks: [null, gapped] } })
  expect(packsFrom([null, gapped])[1]?.skills).toEqual(['a', 'b', 'c'])
  await startOnPacks($)
  expect(await labelOf($, 'pack-btn-1')).toBe('UrbanPulse (3)')
  await press($, 'skills-edit', 'pack-btn-1')
  expect(await labelOf($, 'pack-slot-1')).toBe('b')
  expect(await labelOf($, 'pack-slot-3')).toBe('＋')
  // the first change writes the pack back compact
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.input({ key: 'pack-name', text: 'Urban', kind: 'change' })
  await ui.unmount()
  expect((world.stored.skillPacks2 as { skills: unknown[] }[])[1]?.skills).toEqual(['a', 'b', 'c'])
  // the 0.9.3 key keeps its padded copy, untouched
  expect(world.stored.skillPacks).toEqual([null, gapped])
})

test('a pack keeps at most 99 skills', () => {
  const many = Array.from({ length: 120 }, (_, i) => `s${i}`)
  const kept = packsFrom([{ id: 'x', name: 'Big', skills: many }])[0]
  expect(kept?.skills).toHaveLength(99)
  expect(kept?.skills.at(-1)).toBe('s98')
  const full = many.slice(0, 99)
  expect(withPackSkill(full, null, 'extra')).toEqual(full)
  expect(withPackSkill(full.slice(0, 98), null, 'extra')).toHaveLength(99)
})

test('a pack skill is changed by name: added from the empty slot, replaced, taken out, never twice', () => {
  expect(withPackSkill(['a', 'b'], null, 'c')).toEqual(['a', 'b', 'c'])
  expect(withPackSkill(['a', 'b', 'c'], 'b', null)).toEqual(['a', 'c'])
  expect(withPackSkill(['a', 'b'], 'a', 'z')).toEqual(['z', 'b'])
  expect(withPackSkill(['a', 'b'], null, 'a')).toEqual(['a', 'b'])
  // the skill the slot held is gone meanwhile: the pick goes at the end, nothing else moves
  expect(withPackSkill(['a', 'c'], 'b', 'z')).toEqual(['a', 'c', 'z'])
  expect(withPackSkill(['a', 'c'], 'b', null)).toEqual(['a', 'c'])
})

test('a pane edit replaces the skill its slot showed, even after the tool took out an earlier one', async ($, on) => {
  const world = boot(on, { store: { skillPacks: [{ ...PACK, skills: ['code-review', 'frontend-design:frontend-design', 'x'] }] } })
  world.commands = [...COMMANDS, { name: 'x', description: 'X', source: 'user' }, { name: 'y', description: 'Y', source: 'user' }] as never
  await startOnPacks($)
  // the picker opens on the slot holding frontend-design, the second one
  await press($, 'skills-edit', 'pack-btn-0', 'pack-slot-1', 'skills-group-0')
  // meanwhile the model's tool takes out the first skill: frontend-design moves to the first place
  await $.tool.call({ tool: 'mcp__agent-team__skill_packs', action: 'remove', pack: 'p1', skills: ['code-review'] } as never)
  expect(packsFrom(world.stored.skillPacks2)[0]?.skills).toEqual(['frontend-design:frontend-design', 'x'])
  // "y" is the second skill of the "no plugin" group (code-review, x, y): it replaces frontend-design, not x
  await press($, 'skills-choice-2')
  expect(packsFrom(world.stored.skillPacks2)[0]?.skills).toEqual(['y', 'x'])
})

test('the page buttons name the page they go to, so a pack that shrank on a later page goes back one', async ($, on) => {
  const many = Array.from({ length: 45 }, (_, i) => `s${i}`)
  const world = boot(on, { store: { skillPacks: [{ ...PACK, skills: many }] } })
  world.commands = many.map(name => ({ name, description: '', source: 'user' })) as never
  await startOnPacks($)
  await press($, 'skills-edit', 'pack-btn-0', 'pack-next', 'pack-next')
  expect(await labelOf($, 'pack-slot-40')).toBe('s40')
  // the tool leaves 25 skills: two pages, and the third one shown is clamped to the second
  await $.tool.call({ tool: 'mcp__agent-team__skill_packs', action: 'set', pack: 'p1', skills: many.slice(0, 25) } as never)
  expect(await shows($, 'desktop', /^2 de 2$/)).toBe(true)
  await press($, 'pack-prev')
  expect(await labelOf($, 'pack-slot-0')).toBe('s0')
})

test('the old key holds the 0.9.3 shape while the new one holds 30 skills; a 0.9.3 write to the old key loses nothing', async ($, on) => {
  const thirty = Array.from({ length: 30 }, (_, i) => `s${i}`)
  const world = boot(on, { store: { skillPacks: [PACK], skillPacks2: [{ ...PACK, skills: thirty }] } })
  await startOnPacks($)
  expect(await labelOf($, 'pack-btn-0')).toBe('UrbanPulse (30)')
  // a window still on 0.9.3 writes its padded 24-slot pack to the old key
  world.stored.skillPacks = [{ ...PACK, name: 'Old window' }]
  await press($, 'skills-edit', 'pack-btn-0')
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.input({ key: 'pack-name', text: 'New window', kind: 'change' })
  await ui.unmount()
  const kept = packsFrom(world.stored.skillPacks2)[0]
  expect(kept?.name).toBe('New window')
  expect(kept?.skills).toEqual(thirty)
  // and the old key is left as that window wrote it
  expect(world.stored.skillPacks).toEqual([{ ...PACK, name: 'Old window' }])
})

test('emptying a skill from a pack leaves no gap', async ($, on) => {
  const world = boot(on, { store: { skillPacks: [{ ...PACK, skills: ['code-review', 'frontend-design:frontend-design', 'x'] }] } })
  world.commands = COMMANDS as never
  await startOnPacks($)
  await press($, 'skills-edit', 'pack-btn-0', 'pack-slot-0', 'skills-clear')
  expect(packsFrom(world.stored.skillPacks2)[0]?.skills).toEqual(['frontend-design:frontend-design', 'x'])
  expect(await labelOf($, 'pack-slot-0')).toBe('frontend-design')
  expect(await labelOf($, 'pack-slot-2')).toBe('＋')
})

test('a pack shows its slots twenty a page, the ＋ slot on the page after a full one', async ($, on) => {
  const twenty = Array.from({ length: 20 }, (_, i) => `s${i}`)
  boot(on, { store: { skillPacks: [{ ...PACK, skills: twenty }] } })
  await startOnPacks($)
  await press($, 'skills-edit', 'pack-btn-0')
  expect(await labelOf($, 'pack-slot-19')).toBe('s19')
  expect(await labelOf($, 'pack-slot-20')).toBeUndefined()
  expect(await labelOf($, 'pack-prev')).toBeUndefined()
  expect(await shows($, 'desktop', /^1 de 2$/)).toBe(true)
  await press($, 'pack-next')
  expect(await labelOf($, 'pack-slot-0')).toBeUndefined()
  expect(await labelOf($, 'pack-slot-20')).toBe('＋')
  expect(await labelOf($, 'pack-next')).toBeUndefined()
  await press($, 'pack-prev')
  expect(await labelOf($, 'pack-slot-0')).toBe('s0')
})

test('a full pack of 99 shows no ＋ slot, on five pages', async ($, on) => {
  const full = Array.from({ length: 99 }, (_, i) => `s${i}`)
  boot(on, { store: { skillPacks: [{ ...PACK, skills: full }] } })
  await startOnPacks($)
  await press($, 'skills-edit', 'pack-btn-0', 'pack-next', 'pack-next', 'pack-next', 'pack-next')
  expect(await shows($, 'desktop', /^5 de 5$/)).toBe(true)
  expect(await labelOf($, 'pack-slot-80')).toBe('s80')
  expect(await labelOf($, 'pack-slot-98')).toBe('s98')
  expect(await labelOf($, 'pack-slot-99')).toBeUndefined()
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.findAll({ type: 'Button', text: /^＋$/ })).toHaveLength(0)
  await ui.unmount()
})

test('in a pack, a skill another slot holds is marked and does not go in twice', async ($, on) => {
  const world = boot(on, { store: { skillPacks: [{ ...PACK, skills: ['code-review', ...PACK.skills.slice(2)] }] } })
  world.commands = COMMANDS as never
  await startOnPacks($)
  await press($, 'skills-edit', 'pack-btn-0', 'pack-slot-1', 'skills-group-0')
  expect(await labelOf($, 'skills-choice-0')).toBe('✓ code-review')
  await press($, 'skills-choice-0')
  // the picker stays open and the pack is unchanged
  expect(await labelOf($, 'skills-choice-0')).toBe('✓ code-review')
  expect(packsFrom(world.stored.skillPacks2)[0]?.skills).toEqual(['code-review'])
})

// ------------------------------------------------------------ v0.8.7: audit

test('in the loose skills, a skill another slot holds is marked and does not go in twice', async ($, on) => {
  const world = boot(on, { store: { skillSlots: ['code-review', null, null, null, null, null, null, null] } })
  world.commands = COMMANDS as never
  await startIn($, '/work')
  await press($, 'slot-btn-1', 'skills-group-0')
  expect(await labelOf($, 'skills-choice-0')).toBe('✓ code-review')
  await press($, 'skills-choice-0')
  // the picker stays open and the slot is still empty
  expect(await labelOf($, 'skills-choice-0')).toBe('✓ code-review')
  expect(await labelOf($, 'slot-btn-1')).toBeUndefined()
  expect(slotsFrom(world.stored.skillSlots)[1]).toBeNull()
})

test('a slot’s card is never wider than a narrow pane', async ($, on) => {
  const world = boot(on, { store: { skillSlots: ['code-review', null, null, null, null, null, null, null] } })
  world.commands = COMMANDS as never
  await startIn($, '/work')
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop', props: { ...PANE.props, bodyColumns: 16 } })
  const cards = (await ui.findAll({ type: 'Box' })).filter(box => box.props.display === 'none' && typeof box.props.width === 'number')
  expect(cards.length).toBeGreaterThan(0)
  for (const card of cards) expect(Number(card.props.width)).toBeLessThanOrEqual(14)
  await ui.unmount()
})

// ------------------------------------------------------------ what the model reads for a pack

test('a pack offers each skill with its description, cut on a word, or its bare name without one', () => {
  const long = `Builds ${'very '.repeat(40)}careful things.`
  const installed = [
    { name: 'urbanpulse-dev:urbanpulse-dev', description: 'Working guide for the UrbanPulse project.' },
    { name: 'code-review', description: long },
    { name: 'bare', description: '' },
  ]
  const pack = { id: 'p1', name: 'UrbanPulse', skills: ['urbanpulse-dev:urbanpulse-dev', 'code-review', 'bare'] }
  const [line] = contextFor(pickedSkills([], [pack], ['p1'], installed))
  const cut = shortAbout(long)
  expect(cut.length).toBeLessThanOrEqual(120)
  expect(cut.endsWith('very…')).toBe(true)
  expect(line).toContain(
    `- "UrbanPulse":\n  - "urbanpulse-dev:urbanpulse-dev": Working guide for the UrbanPulse project.\n  - "code-review": ${cut}\n  - "bare"\n`,
  )
  expect(line).toContain('whose description fits the request and that are not loaded yet in this conversation')
  expect(line).not.toContain('when in doubt')
  expect(line).toContain('When you brief a subagent, name the ones that fit its task.')
})

test('with the session’s skill list unknown, a pack offers bare names', () => {
  const [line] = contextFor(pickedSkills([], [{ id: 'p1', name: '', skills: ['a', 'b'] }], ['p1'], []))
  expect(line).toContain('- unnamed pack:\n  - "a"\n  - "b"\n')
})

test('a short description is kept whole, on one line', () => {
  expect(shortAbout('  Reviews\n  code.  ')).toBe('Reviews code.')
})

test('twenty-four packs stay within a narrow pane', async ($, on) => {
  const many = Array.from({ length: 24 }, (_, i) => ({ ...PACK, id: `p${i}`, name: `Pack número ${i}` }))
  boot(on, { store: { skillPacks: many } })
  await startOnPacks($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop', props: { ...PANE.props, bodyColumns: 16 } })
  expect(await ui.find({ type: 'Button', key: 'pack-btn-23' })).toBeDefined()
  const cards = (await ui.findAll({ type: 'Box' })).filter(box => box.props.display === 'none' && typeof box.props.width === 'number')
  expect(cards.length).toBeGreaterThan(0)
  for (const card of cards) expect(Number(card.props.width)).toBeLessThanOrEqual(14)
  await ui.unmount()
})
