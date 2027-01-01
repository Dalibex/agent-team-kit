import { expect } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { packsFrom } from '../hooks/state'
import { boot as bootAt, PANE, test } from './support'

/** The engine beneath the plugin, the pane opening on the skills tab. */
const boot: typeof bootAt = (on, options = {}) => bootAt(on, { ...options, store: { tab: 'skills', ...options.store } })

const started = ($: Engine) => $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })

/** Presses the Buttons keyed `keys` in turn, each on a fresh drawing, as clicks in the pane do. */
const press = async ($: Engine, ...keys: string[]): Promise<void> => {
  for (const key of keys) {
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    await ui.press({ key })
    await ui.unmount()
  }
}

const mount = ($: Engine) => $.ui.mount({ ...PANE, surface: 'desktop' })
type Ui = Awaited<ReturnType<typeof mount>>

/** Runs one thing on a fresh drawing of the pane. */
const onPane = async <T,>($: Engine, act: (ui: Ui) => Promise<T>): Promise<T> => {
  const ui = await mount($)
  const done = await act(ui)
  await ui.unmount()

  return done
}

const keysShown = ($: Engine): Promise<string[]> => onPane($, async ui => (await ui.findAll({ type: 'Button' })).map(b => String(b.props.key ?? '')))

const pk = (id: string, name: string, groupId?: string) => ({ id, name, skills: [], about: 'x', ...(groupId === undefined ? {} : { groupId }) })

const STORE = {
  skillPacks2: [pk('a', 'Alfa', 'g1'), pk('b', 'Beta', 'g1'), pk('c', 'Gamma', 'g2'), pk('d', 'Delta')],
  packGroups: [
    { id: 'g1', name: 'Uno' },
    { id: 'g2', name: 'Dos' },
  ],
}

/** Opens pack `slot` in edit mode. */
const openPack = ($: Engine, slot: number) => press($, 'skills-edit', `pack-btn-${slot}`)

test('an open pack’s group picker lists Other, the groups and a new one; a pick moves the pack', async ($, on) => {
  const world = boot(on, { store: structuredClone(STORE) })
  await started($)
  await openPack($, 3)
  const options = await onPane($, async ui => (await ui.find({ type: 'Select', key: 'pack-group' }))?.props)
  expect(options?.value).toBe('')
  expect((options?.options as { value: string; label: string }[]).map(o => o.label)).toEqual(['Otros', 'Uno', 'Dos', '＋ Grupo nuevo…'])
  await onPane($, ui => ui.select({ key: 'pack-group', value: 'g2' }))
  expect(packsFrom(world.stored.skillPacks2)[3]?.groupId).toBe('g2')
  // back to Other: the pack leaves its group
  await onPane($, ui => ui.select({ key: 'pack-group', value: '' }))
  expect(packsFrom(world.stored.skillPacks2)[3]?.groupId).toBeUndefined()
})

test('a new group is named in a field and made with the pack in it', async ($, on) => {
  const world = boot(on, { store: structuredClone(STORE) })
  await started($)
  await openPack($, 3)
  await onPane($, ui => ui.select({ key: 'pack-group', value: '+new' }))
  await onPane($, ui => ui.input({ key: 'pack-group-name', text: '  Juegos ', kind: 'submit' }))
  const groups = world.stored.packGroups as { id: string; name: string }[]
  expect(groups.map(g => g.name)).toEqual(['Uno', 'Dos', 'Juegos'])
  expect(packsFrom(world.stored.skillPacks2)[3]?.groupId).toBe(groups[2]?.id)
  // the field closes once the group is made
  expect(await onPane($, async ui => ui.find({ type: 'Input', key: 'pack-group-name' }))).toBeUndefined()
})

test('an open pack moves earlier or later in its group; the ends show no button that does nothing', async ($, on) => {
  const world = boot(on, { store: structuredClone(STORE) })
  await started($)
  await openPack($, 0)
  let keys = await keysShown($)
  expect(keys).not.toContain('pack-earlier')
  expect(keys).toContain('pack-later')
  await press($, 'pack-later')
  // its group's packs keep their slots among them: Beta now comes first
  expect(packsFrom(world.stored.skillPacks2).slice(0, 2).map(p => p?.id)).toEqual(['b', 'a'])
  keys = await keysShown($)
  expect(keys).toContain('pack-earlier')
  expect(keys).not.toContain('pack-later')
  // a pack alone in its group shows neither
  await press($, 'pack-back', 'pack-btn-2')
  keys = await keysShown($)
  expect(keys).not.toContain('pack-earlier')
  expect(keys).not.toContain('pack-later')
})

test('in edit mode a group heading moves the group up or down', async ($, on) => {
  const world = boot(on, { store: structuredClone(STORE) })
  await started($)
  await press($, 'skills-edit')
  const keys = await keysShown($)
  expect(keys).not.toContain('group-up-g1')
  expect(keys).toContain('group-down-g1')
  expect(keys).not.toContain('group-down-g2')
  await press($, 'group-down-g1')
  expect((world.stored.packGroups as { id: string }[]).map(g => g.id)).toEqual(['g2', 'g1'])
  // out of edit mode the headings only fold and pick
  await press($, 'skills-edit')
  expect((await keysShown($)).some(key => key.startsWith('group-up-') || key.startsWith('group-down-'))).toBe(false)
})

test('in edit mode a group is renamed in place; a name another group holds is refused and said', async ($, on) => {
  const world = boot(on, { store: structuredClone(STORE) })
  await started($)
  await press($, 'skills-edit', 'group-rename-g1')
  await onPane($, ui => ui.input({ key: 'group-name-g1', text: 'Primero', kind: 'submit' }))
  expect((world.stored.packGroups as { name: string }[]).map(g => g.name)).toEqual(['Primero', 'Dos'])
  expect(await onPane($, async ui => ui.find({ type: 'Input', key: 'group-name-g1' }))).toBeUndefined()
  await press($, 'group-rename-g1')
  await onPane($, ui => ui.input({ key: 'group-name-g1', text: 'dos', kind: 'submit' }))
  expect((world.stored.packGroups as { name: string }[]).map(g => g.name)).toEqual(['Primero', 'Dos'])
  expect(world.toasts.join('\n')).toContain('Ya hay un grupo llamado "dos".')
})

test('ungrouping takes two presses and leaves the group’s packs under Other', async ($, on) => {
  const world = boot(on, { store: structuredClone(STORE) })
  await started($)
  await press($, 'skills-edit', 'group-ungroup-g1')
  expect(packsFrom(world.stored.skillPacks2)[0]?.groupId).toBe('g1')
  await press($, 'group-ungroup-g1')
  expect(packsFrom(world.stored.skillPacks2).slice(0, 2).map(p => p?.groupId)).toEqual([undefined, undefined])
  expect(world.stored.packGroups).toEqual([{ id: 'g2', name: 'Dos' }])
})

test('a group change the store refuses is said in a toast and changes nothing', async ($, on) => {
  const world = boot(on, { store: structuredClone(STORE) })
  await started($)
  await press($, 'skills-edit')
  world.failStoreSet = key => key === 'packGroups'
  const key = (await keysShown($)).find(one => /down/.test(one) && one.includes('g1'))
  expect(key).toBeDefined()
  await press($, String(key))
  expect((world.stored.packGroups as { name: string }[]).map(g => g.name)).toEqual(['Uno', 'Dos'])
  expect(world.toasts.at(-1)).toBe('Los packs no se pudieron guardar, así que no ha cambiado nada: inténtalo otra vez.')
})

test('groups left without packs make room for a new one', async ($, on) => {
  const unused = Array.from({ length: 24 }, (_, i) => ({ id: `u${i}`, name: `Vacío ${i}` }))
  const world = boot(on, { store: { skillPacks2: [pk('a', 'Alfa')], packGroups: unused } })
  await started($)
  const ran = (await $.tool.call({ tool: 'mcp__agent-team__skill_packs', action: 'group', pack: 'a', group: 'Nuevo' } as never)) as { isError?: boolean }
  expect(ran.isError).not.toBe(true)
  const groups = world.stored.packGroups as { id: string; name: string }[]
  expect(groups.some(g => g.name === 'Nuevo' && g.id === packsFrom(world.stored.skillPacks2)[0]?.groupId)).toBe(true)
  expect(groups.length).toBeLessThanOrEqual(24)
})

test('an ungrouping left half-way asks again: opening a pack or another tab disarms it', async ($, on) => {
  const world = boot(on, { store: structuredClone(STORE) })
  await started($)
  const groups = () => (world.stored.packGroups as { name: string }[]).map(g => g.name)
  await press($, 'skills-edit', 'group-ungroup-g1', 'pack-btn-3', 'pack-back')
  await press($, 'group-ungroup-g1')
  expect(groups()).toEqual(['Uno', 'Dos'])
  // that press armed it again; a visit to another tab disarms it too
  await press($, 'tab-team', 'tab-skills')
  await press($, 'group-ungroup-g1')
  expect(groups()).toEqual(['Uno', 'Dos'])
  await press($, 'group-ungroup-g1')
  expect(groups()).toEqual(['Dos'])
})

test('a group heading’s tools and a section’s count wrap in a narrow pane', async ($, on) => {
  boot(on, { store: structuredClone(STORE) })
  await started($)
  await press($, 'skills-edit')
  const narrow = () => $.ui.mount({ ...PANE, surface: 'desktop', props: { ...PANE.props, bodyColumns: 16 } })
  const ui = await narrow()
  expect((await ui.find({ type: 'Box', key: 'group-tools-g1' }))?.props.flexWrap).toBe('wrap')
  await ui.unmount()
  await press($, 'tab-team')
  const todo = await narrow()
  const head = await todo.find({ type: 'Box', key: 'fold-actions-head' })
  expect(head?.props.flexWrap).toBe('wrap')
  await todo.unmount()
})
