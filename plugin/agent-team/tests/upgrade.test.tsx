import { expect } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { boot, PANE, storedGroups, storedPacks, test, writeShelf } from './support'

/**
 * A session opening on the store an earlier version left: nobody has to do
 * anything after the plugin updates, and a window still on the old version
 * goes on without harming the new one.
 */

const started = ($: Engine) => $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })

const press = async ($: Engine, ...keys: string[]): Promise<void> => {
  for (const key of keys) {
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    await ui.press({ key })
    await ui.unmount()
  }
}

/** The labels of the pack buttons the skills tab draws, the picked ones marked, the free slot last. */
const packLabels = async ($: Engine): Promise<string[]> => {
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const labels = (await ui.findAll({ type: 'Button' })).filter(b => /^pack-btn-\d+$/.test(String(b.props.key))).map(b => String(b.props.label))
  await ui.unmount()

  return labels
}

const packTool = ($: Engine, input: Record<string, unknown>) => $.tool.call({ tool: 'mcp__agent-team__skill_packs', ...input } as never)

/** Renames the pack in the first slot from the pane, as the person types it. */
const renameFirst = async ($: Engine, name: string): Promise<void> => {
  await press($, 'skills-edit', 'pack-btn-0')
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.input({ key: 'pack-name', text: name, kind: 'change' })
  await ui.unmount()
}

const slotsOf = (count: number, ...packs: object[]): (object | null)[] => Array.from({ length: count }, (_, i) => packs[i] ?? null)
/** 0.9.3 kept each pack padded to 24 skill slots. */
const padded = (...skills: string[]): (string | null)[] => Array.from({ length: 24 }, (_, i) => skills[i] ?? null)
const MODELS_2 = { shape: 'models-2', roles: { explorer: { model: 'haiku', effort: 'low' }, implementer: { model: 'opus', effort: 'xhigh' }, tester: { model: 'sonnet', effort: 'medium' }, reviewer: { model: 'opus', effort: 'xhigh' } } }

const WEB = { id: 'web', name: 'Frontend web', skills: ['code-review', 'impeccable'] }
const DOCS = { id: 'docs', name: 'Docs', skills: ['unslop'] }
const PICKS = { '/work': { skills: [], packs: ['docs'], at: 1 } }

/** What the store holds after each version, as its own code wrote it: the keys a person's setup lives in. */
const LEFT_BY: Record<string, Record<string, unknown>> = {
  '0.9.3': {
    tab: 'skills',
    isOpen: true,
    skillSlots: [null, null, null, null, null, null, null, null],
    skillPacks: slotsOf(12, { ...WEB, skills: padded(...WEB.skills) }, { ...DOCS, skills: padded(...DOCS.skills) }),
    armedByProject: PICKS,
    teamModels: MODELS_2,
    delegation: true,
  },
  '0.10.4': {
    tab: 'skills',
    isOpen: true,
    skillSlots: [null, null, null, null, null, null, null, null],
    skillPacks: slotsOf(12, { ...WEB, name: 'From 0.9.3', skills: padded('code-review') }),
    skillPacks2: slotsOf(24, { ...WEB, about: 'Web UI' }, DOCS),
    armedByProject: PICKS,
    packZones: { '/work': { web: ['web/**'] } },
    teamModels: MODELS_2,
    subTabs: { project: 'summary', team: 'all' },
  },
  '0.10.5': {
    tab: 'skills',
    isOpen: true,
    skillSlots: [null, null, null, null, null, null, null, null],
    skillPacks2: slotsOf(24, { ...WEB, about: 'Web UI' }, DOCS),
    armedByProject: PICKS,
    packZones: { '/work': { web: ['web/**'] } },
    teamModels: { ...MODELS_2, shape: 'models-3' },
    restAfter: 0,
    updateCheck: { at: 1, version: '0.10.5', url: 'https://example.test' },
  },
  // The 0.10.6 test builds: 48 slots, and the groups under a key of their own.
  'the 0.10.6 test build': {
    tab: 'skills',
    isOpen: true,
    skillSlots: [null, null, null, null, null, null, null, null],
    skillPacks: slotsOf(12, { ...WEB, name: 'From 0.9.3', skills: padded('code-review') }),
    skillPacks2: slotsOf(48, { ...WEB, about: 'Web UI', groupId: 'g1' }, { ...DOCS, groupId: 'g2' }),
    packGroups: [{ id: 'g2', name: 'General' }, { id: 'g1', name: 'Front' }],
    packGroupsFolded: [],
    armedByProject: PICKS,
    packZones: { '/work': { web: ['web/**'] } },
    teamModels: { ...MODELS_2, shape: 'models-3' },
  },
}

for (const [version, left] of Object.entries(LEFT_BY)) {
  test(`a session over the store ${version} left shows its packs and picks, and moves them to one entry`, async ($, on) => {
    const world = boot(on, { store: structuredClone(left) })
    await started($)
    expect(await packLabels($)).toEqual(version === 'the 0.10.6 test build' ? ['● Docs (1)', 'Frontend web (2)', '＋'] : ['Frontend web (2)', '● Docs (1)', '＋'])
    expect(storedPacks(world).filter(p => p !== null).map(p => ({ id: p.id, name: p.name, skills: p.skills }))).toEqual([WEB, DOCS])
    expect(storedGroups(world).map(g => g.name)).toEqual(version === 'the 0.10.6 test build' ? ['General', 'Front'] : [])
    expect(world.stored.packShelf).toMatchObject({ shape: 1 })
    // what the old version kept is left as it was, every key of it: a window still on it goes on reading its own
    expect(Object.fromEntries(Object.keys(left).filter(key => key !== 'updateCheck').map(key => [key, world.stored[key]]))).toEqual(Object.fromEntries(Object.entries(left).filter(([key]) => key !== 'updateCheck')))
  })
}

test('a window on the old version writing at the same time changes only its own copy', async ($, on) => {
  const left = structuredClone(LEFT_BY['0.10.5'] ?? {})
  const world = boot(on, { store: left })
  await started($)
  // the old window saves its own list, with a pack less and another name
  const theirs = slotsOf(24, { ...WEB, name: 'Old window' })
  world.stored.skillPacks2 = theirs
  await renameFirst($, 'New window')
  expect(storedPacks(world)[0]?.name).toBe('New window')
  expect(storedPacks(world)[1]?.name).toBe('Docs')
  expect(world.stored.skillPacks2).toEqual(theirs)
  // the picks of its next prompt read the new entry too
  await $.prompt.submit({ text: 'go', origin: { kind: 'composer' }, wait: false } as never)
  expect(storedPacks(world)[1]?.name).toBe('Docs')
})

test('a second window that moved the packs first wins: what it changed meanwhile is not written over', async ($, on) => {
  const world = boot(on, { store: structuredClone(LEFT_BY['the 0.10.6 test build'] ?? {}) })
  // between this window's read of the old keys and its write, the other one moves them and adds a pack
  world.onStoreGet = async key => {
    if (key !== 'skillPacks2' || world.stored.packShelf !== undefined) return
    writeShelf(world, { packs: slotsOf(48, WEB, DOCS, { id: 'new', name: 'Theirs', skills: [] }), groups: [{ id: 'g9', name: 'Nine' }] })
  }
  await started($)
  expect(storedPacks(world)[2]?.name).toBe('Theirs')
  expect(storedGroups(world).map(g => g.name)).toEqual(['Nine'])
  expect(await packLabels($)).toContain('Theirs (0)')
})

test('a pack and its group are saved in one write: another window’s change in between is kept, never half of this one', async ($, on) => {
  const world = boot(on, { store: structuredClone(LEFT_BY['0.10.5'] ?? {}) })
  await started($)
  // it lands after this window's last read, the one its write is compared with
  let reads = 0
  world.onStoreGet = async key => {
    if (key !== 'packShelf' || (reads += 1) !== 2) return
    writeShelf(world, { packs: slotsOf(48, WEB, DOCS, { id: 'new', name: 'Theirs', skills: [] }) })
  }
  await packTool($, { action: 'group', pack: 'docs', group: 'Writing' })
  const groups = storedGroups(world)
  expect(groups.map(g => g.name)).toEqual(['Writing'])
  expect(storedPacks(world).slice(0, 3).map(p => [p?.name, p?.groupId])).toEqual([['Frontend web', undefined], ['Docs', groups[0]?.id], ['Theirs', undefined]])
})

test('groups that could not be read are not lost on the way: the packs move once both can be', async ($, on) => {
  const world = boot(on, { store: structuredClone(LEFT_BY['the 0.10.6 test build'] ?? {}) })
  world.failStoreGet = key => key === 'packGroups'
  await started($)
  expect(world.stored.packShelf).toBeUndefined()
  world.failStoreGet = undefined
  await $.prompt.submit({ text: 'go', origin: { kind: 'composer' }, wait: false } as never)
  expect(storedGroups(world).map(g => g.name)).toEqual(['General', 'Front'])
  expect(storedPacks(world)[0]?.name).toBe('Frontend web')
})

test('an entry a later version wrote in a shape this one does not know is never written over', async ($, on) => {
  const later = { shape: 2, shelves: [{ name: 'Front', packs: ['web'] }] }
  const world = boot(on, { store: { ...structuredClone(LEFT_BY['0.10.5'] ?? {}), packShelf: later } })
  await started($)
  const ran = (await packTool($, { action: 'create', name: 'Mine', skills: [] })) as { isError?: boolean }
  expect(ran.isError).toBe(true)
  expect(world.stored.packShelf).toEqual(later)
})
