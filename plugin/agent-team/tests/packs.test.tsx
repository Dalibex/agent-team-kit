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
  expect(packsFrom(undefined)).toHaveLength(48)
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

test('the skills tab opens on one empty pack slot, with the loose skills a press away', async ($, on) => {
  boot(on)
  await startOnPacks($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.findAll({ type: 'Button', text: /^＋$/ })).toHaveLength(1)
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
  expect(await ui.findAll({ type: 'Button', text: /^＋$/ })).toHaveLength(1)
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

test('a move into a subfolder of the same git repository keeps the project and its picks', { options: { setupOffer: false } }, async ($, on) => {
  const store = {
    skillSlots: ['code-review', null, null, null, null, null, null, null],
    armedByProject: { '/repo': { skills: ['code-review'], packs: [], at: 1 } },
  }
  const world = boot(on, { store })
  world.files['/repo/.git/HEAD'] = 'ref: refs/heads/main\n'
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  world.root = '/repo/plugin/sub'
  await ask($, 'hola')
  expect(world.submitted.at(-1)?.context?.[0]).toContain('"code-review"')
  // unpicked and picked again from the subfolder: the repository's entry is the one written
  await press($, 'skills-loose', 'slot-btn-0', 'slot-btn-0')
  const book = armedBookFrom(world.stored.armedByProject)
  expect(book['/repo']?.skills).toEqual(['code-review'])
  expect(book['/repo/plugin/sub']).toBeUndefined()
})

test('a session that starts in a subfolder of a git repository gets the repository’s picks', { options: { setupOffer: false } }, async ($, on) => {
  const store = {
    skillSlots: ['code-review', null, null, null, null, null, null, null],
    armedByProject: { '/repo': { skills: ['code-review'], packs: [], at: 1 } },
  }
  const world = boot(on, { store })
  world.files['/repo/.git/HEAD'] = 'ref: refs/heads/main\n'
  world.root = '/repo/plugin/sub'
  await $.session.start({ cwd: '/repo/plugin/sub', surface: 'desktop', isInteractive: true })
  await ask($, 'hola')
  expect(world.submitted.at(-1)?.context?.[0]).toContain('"code-review"')
})

test('a session started in a subfolder that holds picks of its own keeps them, as 0.10.5 stored them', { options: { setupOffer: false } }, async ($, on) => {
  const store = {
    skillSlots: ['code-review', 'tdd', null, null, null, null, null, null],
    armedByProject: { '/repo': { skills: ['tdd'], packs: [], at: 2 }, '/repo/web': { skills: ['code-review'], packs: [], at: 1 } },
  }
  const world = boot(on, { store })
  world.files['/repo/.git/HEAD'] = 'ref: refs/heads/main\n'
  world.root = '/repo/web'
  await $.session.start({ cwd: '/repo/web', surface: 'desktop', isInteractive: true })
  await ask($, 'hola')
  expect(world.submitted.at(-1)?.context?.[0]).toContain('"code-review"')
  expect(world.submitted.at(-1)?.context?.[0]).not.toContain('"tdd"')
  // a cd elsewhere in the same repository moves nothing
  world.root = '/repo/api'
  await ask($, 'otra')
  await press($, 'skills-loose', 'slot-btn-1')
  const book = armedBookFrom(world.stored.armedByProject)
  expect(book['/repo/web']?.skills).toEqual(['code-review', 'tdd'])
  expect(book['/repo']?.skills).toEqual(['tdd'])
})

test('a pick made before the first prompt of a session started in a subfolder is still picked after it', { options: { setupOffer: false } }, async ($, on) => {
  const world = boot(on, { store: { skillSlots: ['code-review', null, null, null, null, null, null, null] } })
  world.files['/repo/.git/HEAD'] = 'ref: refs/heads/main\n'
  world.root = '/repo/web'
  await $.session.start({ cwd: '/repo/web', surface: 'desktop', isInteractive: true })
  await press($, 'skills-loose', 'slot-btn-0')
  await ask($, 'hola')
  expect(world.submitted.at(-1)?.context?.[0]).toContain('"code-review"')
  expect(Object.keys(armedBookFrom(world.stored.armedByProject))).toEqual(['/repo'])
})

test('leaving a worktree that is then removed goes back to the repository and its picks', { options: { setupOffer: false } }, async ($, on) => {
  const world = boot(on, { store: { skillSlots: ['code-review', 'tdd', null, null, null, null, null, null], armedByProject: { '/repo': { skills: ['tdd'], packs: [], at: 2 } } } })
  world.files['/repo/.git/HEAD'] = 'ref: refs/heads/main\n'
  world.files['/repo/.claude/worktrees/x/.git'] = 'gitdir: /repo/.git/worktrees/x\n'
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  world.root = '/repo/.claude/worktrees/x'
  await ask($, 'in the worktree')
  delete world.files['/repo/.claude/worktrees/x/.git']
  world.root = '/repo'
  await ask($, 'back')
  expect(world.submitted.at(-1)?.context?.[0]).toContain('"tdd"')
  await press($, 'skills-loose', 'slot-btn-0')
  expect(Object.keys(armedBookFrom(world.stored.armedByProject))).toEqual(['/repo'])
})

for (const [from, shell] of [
  ['/repo/web', '/repo/web/src'],
  ['/repo', '/repo/web'],
] as const) {
  test(`a plugin reload keeps the session's project: started in ${from}, the shell in ${shell}`, { options: { setupOffer: false } }, async ($, on) => {
    const armedByProject = { '/repo': { skills: ['tdd'], packs: [], at: 2 }, '/repo/web': { skills: ['code-review'], packs: [], at: 1 } }
    const world = boot(on, { store: { skillSlots: ['code-review', 'tdd', null, null, null, null, null, null], armedByProject } })
    world.files['/repo/.git/HEAD'] = 'ref: refs/heads/main\n'
    world.root = from
    await $.session.start({ cwd: from, surface: 'desktop', isInteractive: true })
    await ask($, 'uno')
    // the reload runs the start again, its cwd where the shell went
    await $.session.start({ cwd: shell, surface: 'desktop', isInteractive: true })
    await ask($, 'dos')
    await press($, 'skills-loose')
    expect([await labelOf($, 'slot-btn-0'), await labelOf($, 'slot-btn-1')]).toEqual(from === '/repo' ? ['code-review', '● tdd'] : ['● code-review', 'tdd'])
  })
}

test('a start whose stored entries cannot be read stays in its own folder', { options: { setupOffer: false } }, async ($, on) => {
  const world = boot(on, { store: { skillSlots: ['code-review', null, null, null, null, null, null, null], armedByProject: { '/repo/web': { skills: ['code-review'], packs: [], at: 1 } } } })
  world.files['/repo/.git/HEAD'] = 'ref: refs/heads/main\n'
  world.root = '/repo/web'
  let isFailing = true
  world.failStoreGet = key => key === 'armedByProject' && isFailing
  await $.session.start({ cwd: '/repo/web', surface: 'desktop', isInteractive: true })
  isFailing = false
  await ask($, 'hola')
  expect(world.submitted.at(-1)?.context?.[0]).toContain('"code-review"')
})

test('a repository in the home folder does not take in the folders below it', { options: { setupOffer: false } }, async ($, on) => {
  const world = boot(on, { env: { HOME: '/home/ana' }, store: { skillSlots: ['code-review', null, null, null, null, null, null, null] } })
  world.files['/home/ana/.git/HEAD'] = 'ref: refs/heads/main\n'
  world.root = '/home/ana/notes'
  await $.session.start({ cwd: '/home/ana/notes', surface: 'desktop', isInteractive: true })
  await press($, 'skills-loose', 'slot-btn-0')
  expect(Object.keys(armedBookFrom(world.stored.armedByProject))).toEqual(['/home/ana/notes'])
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
  expect(line).toContain('whose description fits it and that are not loaded yet in this conversation')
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

// ------------------------------------------------------------ pack groups

/** Calls the model's pack tool as the main session does. */
const packTool = ($: Engine, input: Record<string, unknown>) => $.tool.call({ tool: 'mcp__agent-team__skill_packs', ...input } as never)

/** The text a tool call answered the model with, an error's too. */
const answered = (ran: unknown): string => {
  const r = ran as { text?: string; deny?: string; result?: unknown }

  return r.text ?? r.deny ?? (typeof r.result === 'string' ? r.result : '')
}

const pk = (id: string, name: string, groupId?: string) => ({ id, name, skills: [], ...(groupId === undefined ? {} : { groupId }) })

test('group puts a pack in a group, made at the end when no group has that name; list shows the groups in order, Other last', async ($, on) => {
  const world = boot(on, { store: { skillPacks2: [pk('a', 'A'), pk('b', 'B'), pk('c', 'C')] } })
  await startOnPacks($)
  expect(answered(await packTool($, { action: 'group', pack: 'B', group: '  Juegos ' }))).toContain('"Juegos"')
  await packTool($, { action: 'group', pack: 'c', group: 'Web' })
  // the name matches whatever its case
  await packTool($, { action: 'group', pack: 'a', group: 'juegos' })
  const groups = world.stored.packGroups as { id: string; name: string }[]
  expect(groups.map(g => g.name)).toEqual(['Juegos', 'Web'])
  expect(packsFrom(world.stored.skillPacks2).map(p => p?.groupId).slice(0, 3)).toEqual([groups[0]?.id, groups[0]?.id, groups[1]?.id])
  expect(answered(await packTool($, { action: 'list' }))).toBe(
    'Skill packs (3 of 48); list with pack or group gives their skills, with skills searches skill names:\nGroup "Juegos":\n- id a, "A" (0)\n- id b, "B" (0)\nGroup "Web":\n- id c, "C" (0)',
  )
  // out of its group, a pack shows under Other, after every group
  await packTool($, { action: 'group', pack: 'a', group: '' })
  expect(answered(await packTool($, { action: 'list' }))).toBe(
    'Skill packs (3 of 48); list with pack or group gives their skills, with skills searches skill names:\nGroup "Juegos":\n- id b, "B" (0)\nGroup "Web":\n- id c, "C" (0)\nOther (no group):\n- id a, "A" (0)',
  )
})

test('a group is deleted when its last pack leaves it, by the tool or by a delete in the pane', async ($, on) => {
  const world = boot(on, { store: { skillPacks2: [pk('a', 'A', 'g1'), pk('b', 'B', 'g2')], packGroups: [{ id: 'g1', name: 'Uno' }, { id: 'g2', name: 'Dos' }] } })
  await startOnPacks($)
  await packTool($, { action: 'group', pack: 'a', group: 'Dos' })
  expect(world.stored.packGroups).toEqual([{ id: 'g2', name: 'Dos' }])
  await press($, 'skills-edit', 'pack-btn-0', 'pack-delete', 'pack-delete')
  await press($, 'pack-btn-1', 'pack-delete', 'pack-delete')
  expect(world.stored.packGroups).toEqual([])
})

test('a change that empties no group keeps every group, even ones a window on an older version left without packs', async ($, on) => {
  // a window still on 0.10.5 rewrote the packs without their groups; the groups themselves are still stored
  const groups = [{ id: 'g1', name: 'Uno' }, { id: 'g2', name: 'Dos' }]
  const world = boot(on, { store: { skillPacks2: [pk('a', 'A'), pk('b', 'B')], packGroups: groups } })
  await startOnPacks($)
  await packTool($, { action: 'rename', pack: 'a', name: 'Alfa' })
  expect(world.stored.packGroups).toEqual(groups)
  await press($, 'skills-edit', 'pack-btn-2')
  expect(world.stored.packGroups).toEqual(groups)
})

test('renaming or moving a group keeps the stored groups that have no pack', async ($, on) => {
  const groups = [{ id: 'g1', name: 'Uno' }, { id: 'g2', name: 'Dos' }, { id: 'g3', name: 'Tres' }]
  const world = boot(on, { store: { skillPacks2: [pk('a', 'A', 'g1'), pk('b', 'B', 'g3')], packGroups: groups } })
  await startOnPacks($)
  await packTool($, { action: 'rename', pack: '', group: 'Uno', name: 'One' })
  expect(world.stored.packGroups).toEqual([{ id: 'g1', name: 'One' }, { id: 'g2', name: 'Dos' }, { id: 'g3', name: 'Tres' }])
  await packTool($, { action: 'move', group: 'Tres', position: 1 })
  expect((world.stored.packGroups as { id: string }[]).map(g => g.id)).toEqual(['g3', 'g1', 'g2'])
  // a name an empty group holds is taken
  expect(answered(await packTool($, { action: 'rename', group: 'One', name: 'dos' }))).toContain('already named')
})

test('create takes a group, made when missing; without one the pack has no group', async ($, on) => {
  const world = boot(on, { store: { skillPacks2: [pk('a', 'A', 'g1')], packGroups: [{ id: 'g1', name: 'Juegos' }] } })
  await startOnPacks($)
  await packTool($, { action: 'create', name: 'Unity', group: 'JUEGOS' })
  await packTool($, { action: 'create', name: 'Rust', group: 'Lenguajes' })
  await packTool($, { action: 'create', name: 'Suelto' })
  const kept = packsFrom(world.stored.skillPacks2)
  const groups = world.stored.packGroups as { id: string; name: string }[]
  expect(groups.map(g => g.name)).toEqual(['Juegos', 'Lenguajes'])
  expect(kept[1]?.groupId).toBe('g1')
  expect(kept[2]?.groupId).toBe(groups[1]?.id)
  expect(kept[3]?.groupId).toBeUndefined()
})

test('list with a group gives that group\'s packs with their skills; an unknown group is refused', async ($, on) => {
  boot(on, { store: { skillPacks2: [{ ...pk('a', 'A', 'g1'), skills: ['tdd', 'x:y'] }, pk('b', 'B', 'g2'), pk('c', 'C', 'g1')], packGroups: [{ id: 'g1', name: 'Juegos' }, { id: 'g2', name: 'Web' }] } })
  await startOnPacks($)
  expect(answered(await packTool($, { action: 'list', group: 'juegos' }))).toBe('Group "Juegos":\n- id a, "A" (2): "tdd", "x:y"\n- id c, "C" (0): no skills')
  expect(answered(await packTool($, { action: 'list', group: 'Nada' }))).toBe('No group "Nada".')
})

test('list with skills names each hit\'s group', async ($, on) => {
  boot(on, { store: { skillPacks2: [{ ...pk('a', 'A', 'g1'), skills: ['tdd'] }, { ...pk('b', 'B'), skills: ['tdd'] }], packGroups: [{ id: 'g1', name: 'Juegos' }] } })
  await startOnPacks($)
  expect(answered(await packTool($, { action: 'list', skills: ['tdd'] }))).toBe('Packs holding tdd:\n- id a, "A", group "Juegos": "tdd"\n- id b, "B": "tdd"')
})

test('a 25th group is refused, by group and by create; an existing group still takes packs', async ($, on) => {
  const groups = Array.from({ length: 24 }, (_, i) => ({ id: `g${i}`, name: `G${i}` }))
  const world = boot(on, { store: { skillPacks2: [...groups.map(g => pk(`p${g.id}`, `P${g.id}`, g.id)), pk('z', 'Z')], packGroups: groups } })
  await startOnPacks($)
  expect(answered(await packTool($, { action: 'group', pack: 'Z', group: 'Nueva' }))).toContain('All 24 groups are taken')
  expect(answered(await packTool($, { action: 'create', name: 'Otro', group: 'Nueva' }))).toContain('All 24 groups are taken')
  expect(world.stored.packGroups).toEqual(groups)
  expect(packsFrom(world.stored.skillPacks2).filter(p => p !== null)).toHaveLength(25)
  await packTool($, { action: 'group', pack: 'Z', group: 'G3' })
  expect(packsFrom(world.stored.skillPacks2)[24]?.groupId).toBe('g3')
})

test('move puts a pack at a place in its own group, the other groups’ packs keeping their slots', async ($, on) => {
  const world = boot(on, {
    store: {
      skillPacks2: [pk('a', 'A', 'g1'), pk('x', 'X', 'g2'), pk('b', 'B', 'g1'), null, pk('c', 'C', 'g1'), pk('y', 'Y')],
      packGroups: [{ id: 'g1', name: 'Uno' }, { id: 'g2', name: 'Dos' }],
    },
  })
  await startOnPacks($)
  expect(answered(await packTool($, { action: 'move', pack: 'c', position: 1 }))).toContain('Moved to 1 of 3 in group "Uno"')
  expect(packsFrom(world.stored.skillPacks2).slice(0, 6).map(p => p?.id ?? null)).toEqual(['c', 'x', 'a', null, 'b', 'y'])
  expect(answered(await packTool($, { action: 'move', pack: 'c', position: 4 }))).toContain('Give a position from 1 to 3.')
  // a pack with no group moves among the packs with no group
  expect(answered(await packTool($, { action: 'move', pack: 'y', position: 1 }))).toContain('Moved to 1 of 1')
})

test('move and rename take a group: its place in the list, its name', async ($, on) => {
  const world = boot(on, {
    store: {
      skillPacks2: [pk('a', 'A', 'g1'), pk('b', 'B', 'g2'), pk('c', 'C', 'g3')],
      packGroups: [{ id: 'g1', name: 'Uno' }, { id: 'g2', name: 'Dos' }, { id: 'g3', name: 'Tres' }],
    },
  })
  await startOnPacks($)
  await packTool($, { action: 'move', group: 'tres', position: 1 })
  expect(world.stored.packGroups).toEqual([{ id: 'g3', name: 'Tres' }, { id: 'g1', name: 'Uno' }, { id: 'g2', name: 'Dos' }])
  await packTool($, { action: 'rename', group: 'g1', name: '  Juegos  ' })
  expect((world.stored.packGroups as { name: string }[]).map(g => g.name)).toEqual(['Tres', 'Juegos', 'Dos'])
  expect(answered(await packTool($, { action: 'rename', group: 'Dos', name: 'JUEGOS' }))).toContain('A group is already named "JUEGOS"')
  expect(answered(await packTool($, { action: 'move', group: 'Nada', position: 1 }))).toContain('No group "Nada"')
  // the packs are untouched by either
  expect(packsFrom(world.stored.skillPacks2).slice(0, 3).map(p => p?.id)).toEqual(['a', 'b', 'c'])
})

test('old stored packs without a group load unchanged and list flat, in their order', async ($, on) => {
  const world = boot(on, { store: { skillPacks2: [pk('b', 'B'), null, pk('a', 'A')] } })
  await startOnPacks($)
  expect(answered(await packTool($, { action: 'list' }))).toBe('Skill packs (2 of 48); list with pack or group gives their skills, with skills searches skill names:\n- id b, "B" (0)\n- id a, "A" (0)')
  expect(await labelOf($, 'pack-btn-0')).toBe('B (0)')
  expect(await labelOf($, 'pack-btn-2')).toBe('A (0)')
  expect(world.stored.packGroups).toBeUndefined()
})

const GROUPED = {
  skillPacks2: [pk('a', 'A', 'g2'), pk('b', 'B'), pk('c', 'C', 'g1'), pk('d', 'D', 'g2')],
  packGroups: [{ id: 'g1', name: 'Juegos' }, { id: 'g2', name: 'Web' }],
}

/** The Buttons' keys of a drawing, in the order drawn, of those that start with `prefix`. */
const keysOf = async ($: Engine, prefix: string): Promise<string[]> => {
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const found = await ui.findAll({ type: 'Button' })
  await ui.unmount()

  return found.map(b => String(b.key)).filter(k => k.startsWith(prefix))
}

test('the pane shows the packs under their groups, in order, with Other last and one empty slot there', async ($, on) => {
  boot(on, { store: GROUPED })
  await startOnPacks($)
  expect(await keysOf($, 'pack-group-fold-')).toEqual(['pack-group-fold-g1', 'pack-group-fold-g2', 'pack-group-fold-other'])
  expect(await labelOf($, 'pack-group-fold-g1')).toBe('Juegos')
  expect(await labelOf($, 'pack-group-fold-other')).toBe('Otros')
  const order = (await keysOf($, 'pack-btn-')).slice(0, 5)
  expect(order).toEqual(['pack-btn-2', 'pack-btn-0', 'pack-btn-3', 'pack-btn-1', 'pack-btn-4'])
  // keys 1 to 9 follow the order shown
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Button', key: 'pack-btn-2' }))?.props.hotkey).toBe('1')
  expect((await ui.find({ type: 'Button', key: 'pack-btn-1' }))?.props.hotkey).toBe('4')
  expect(await ui.findAll({ type: 'Button', text: /^＋$/ })).toHaveLength(1)
  await ui.unmount()
})

test('a group folds from its heading, and stays folded in the next session', async ($, on) => {
  const world = boot(on, { store: GROUPED })
  await startOnPacks($)
  await press($, 'pack-group-fold-g2')
  expect(await labelOf($, 'pack-btn-0')).toBeUndefined()
  expect(await labelOf($, 'pack-btn-3')).toBeUndefined()
  expect(await labelOf($, 'pack-btn-2')).toBe('C (0)')
  expect(world.stored.packGroupsFolded).toEqual(['fold-group-g2'])
  // a new session finds it folded
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  expect(await labelOf($, 'pack-btn-0')).toBeUndefined()
  await press($, 'pack-group-fold-g2')
  expect(await labelOf($, 'pack-btn-0')).toBe('A (0)')
  expect(world.stored.packGroupsFolded).toEqual([])
})

test('a group’s box picks all its packs, unpicks them all once all are picked, and shows a mix', async ($, on) => {
  const world = boot(on, { store: GROUPED })
  await startOnPacks($)
  expect(await labelOf($, 'pack-group-pick-g2')).toBe('☐')
  await press($, 'pack-btn-0')
  expect(await labelOf($, 'pack-group-pick-g2')).toBe('⊟')
  await press($, 'pack-group-pick-g2')
  expect(await labelOf($, 'pack-group-pick-g2')).toBe('☑')
  expect(armedBookFrom(world.stored.armedByProject)['/work']?.packs).toEqual(['a', 'd'])
  // the other groups are left as they were
  expect(await labelOf($, 'pack-group-pick-g1')).toBe('☐')
  await press($, 'pack-group-pick-g2')
  expect(await labelOf($, 'pack-group-pick-g2')).toBe('☐')
  expect(armedBookFrom(world.stored.armedByProject)).toEqual({})
})
