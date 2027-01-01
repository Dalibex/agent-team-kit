import { expect } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { armedBookFrom, packsFrom, zoneBookFrom } from '../hooks/state'
import { boot as bootAt, PANE, test } from './support'

/** The engine beneath the plugin, the pane opening on the skills tab. */
const boot: typeof bootAt = (on, options = {}) => bootAt(on, { ...options, store: { tab: 'skills', ...options.store } })

/** Calls the model's pack tool as the main session does. */
const packTool = ($: Engine, input: Record<string, unknown>) => $.tool.call({ tool: 'mcp__agent-team__skill_packs', ...input } as never)

/** The text a tool call answered the model with, an error's too. */
const answered = (ran: unknown): string => {
  const r = ran as { text?: string; deny?: string; result?: unknown }

  return r.text ?? r.deny ?? (typeof r.result === 'string' ? r.result : '')
}

/** Sends a prompt the way the person's Enter does. */
const ask = ($: Engine, text: string) => $.prompt.submit({ text, origin: { kind: 'composer' }, wait: false } as never)

/** Presses the Buttons keyed `keys` in turn, each on a fresh drawing, as clicks in the pane do. */
const press = async ($: Engine, ...keys: string[]): Promise<void> => {
  for (const key of keys) {
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    await ui.press({ key })
    await ui.unmount()
  }
}

const COMMANDS = [
  { name: 'java-build', description: 'Builds Java', source: 'plugin' },
  { name: 'java-testing', description: 'Tests Java', source: 'plugin' },
  { name: 'spring-boot', description: 'Spring Boot apps', source: 'plugin' },
  { name: 'docker-compose', description: 'Compose files', source: 'plugin' },
  { name: 'tdd', description: 'Test first', source: 'user' },
]

/** The Backend Java case of 2026-12-19: one pack, picked and zoned in two projects, a third that picks another pack. */
const BACKEND = {
  skillPacks2: [
    { id: 'java', name: 'Backend Java', skills: ['java-build', 'java-testing', 'spring-boot', 'docker-compose'], groupId: 'g1' },
    { id: 'base', name: 'Base', skills: ['tdd'] },
  ],
  packGroups: [{ id: 'g1', name: 'Backend' }],
  armedByProject: {
    '/urban': { skills: [], packs: ['java', 'base'], at: 3 },
    '/jarvis': { skills: [], packs: ['java'], at: 2 },
    '/web': { skills: [], packs: ['base'], at: 1 },
  },
  packZones: {
    '/urban': { java: ['api/**'] },
    '/jarvis': { java: ['server/**', 'docker/**'], base: ['**'] },
  },
}

const started = async ($: Engine, cwd = '/web'): Promise<void> => {
  await $.session.start({ cwd, surface: 'desktop', isInteractive: true })
}

test('split into a new pack takes the skills out and carries every project’s picks and zones to it', async ($, on) => {
  const world = boot(on, { store: structuredClone(BACKEND) })
  world.commands = COMMANDS as never
  await started($)
  const said = answered(await packTool($, { action: 'split', pack: 'Backend Java', skills: ['java-build', 'java-testing'], into: 'Java núcleo' }))
  const list = packsFrom(world.stored.skillPacks2)
  const made = list.find(p => p?.name === 'Java núcleo')
  expect(list[0]?.skills).toEqual(['spring-boot', 'docker-compose'])
  // the new pack holds the skills in their order, in the source's group
  expect(made?.skills).toEqual(['java-build', 'java-testing'])
  expect(made?.groupId).toBe('g1')
  const picks = armedBookFrom(world.stored.armedByProject)
  expect(picks['/urban']?.packs).toEqual(['java', 'base', made?.id])
  expect(picks['/jarvis']?.packs).toEqual(['java', made?.id])
  // a project that did not pick the source is left as it was
  expect(picks['/web']?.packs).toEqual(['base'])
  const zones = zoneBookFrom(world.stored.packZones)
  expect(zones['/urban']?.[made?.id ?? '']).toEqual(['api/**'])
  expect(zones['/jarvis']?.[made?.id ?? '']).toEqual(['server/**', 'docker/**'])
  expect(zones['/jarvis']?.java).toEqual(['server/**', 'docker/**'])
  expect(said).toContain('Split 2 skills from "Backend Java" into "Java núcleo"')
  expect(said).toContain('Carried: picked in 2 projects, zone in 2.')
})

test('split into an existing pack adds its pick where the source was picked, joins the zones and says what else comes along', async ($, on) => {
  const store = structuredClone(BACKEND)
  store.skillPacks2.push({ id: 'docker', name: 'Docker', skills: ['tdd'] } as never)
  store.packZones['/urban'] = { java: ['api/**'], docker: ['ops/**'] } as never
  const world = boot(on, { store })
  world.commands = COMMANDS as never
  await started($)
  const said = answered(await packTool($, { action: 'split', pack: 'java', skills: ['docker-compose', 'nope'], into: 'Docker' }))
  const list = packsFrom(world.stored.skillPacks2)
  expect(list.find(p => p?.id === 'docker')?.skills).toEqual(['tdd', 'docker-compose'])
  expect(list.find(p => p?.id === 'java')?.skills).toEqual(['java-build', 'java-testing', 'spring-boot'])
  expect(armedBookFrom(world.stored.armedByProject)['/jarvis']?.packs).toEqual(['java', 'docker'])
  // the target's own globs first, then the source's
  expect(zoneBookFrom(world.stored.packZones)['/urban']?.docker).toEqual(['ops/**', 'api/**'])
  expect(said).toContain('Not in the pack, left out: nope.')
  expect(said).toContain('Those 2 projects now also get the 1 other skill of the target pack.')
})

test('split refuses what it cannot do, and changes nothing', async ($, on) => {
  const world = boot(on, { store: structuredClone(BACKEND) })
  world.commands = COMMANDS as never
  await started($)
  const now = () => JSON.stringify({ ...world.stored, skillPacks2: packsFrom(world.stored.skillPacks2) })
  const before = now()
  expect(answered(await packTool($, { action: 'split', pack: 'java', skills: ['tdd'], into: 'X' }))).toContain('None of them is in "Backend Java"')
  expect(answered(await packTool($, { action: 'split', pack: 'java', skills: ['java-build'], into: 'java' }))).toContain('into is the same pack')
  expect(answered(await packTool($, { action: 'split', pack: 'java', skills: ['java-build'] }))).toContain('Give into')
  expect(answered(await packTool($, { action: 'split', pack: 'java', into: 'X' }))).toContain('Give the skills to move')
  expect(now()).toBe(before)
})

test('a split into a new pack can name another group, made when missing', async ($, on) => {
  const world = boot(on, { store: structuredClone(BACKEND) })
  world.commands = COMMANDS as never
  await started($)
  await packTool($, { action: 'split', pack: 'java', skills: ['docker-compose'], into: 'Docker', group: 'Ops' })
  const groups = world.stored.packGroups as { id: string; name: string }[]
  expect(groups.map(g => g.name)).toEqual(['Backend', 'Ops'])
  expect(packsFrom(world.stored.skillPacks2).find(p => p?.name === 'Docker')?.groupId).toBe(groups[1]?.id)
})

test('the session’s own project follows a split at once: its next prompt offers the new pack', async ($, on) => {
  const world = boot(on, { store: structuredClone(BACKEND) })
  world.commands = COMMANDS as never
  await started($, '/jarvis')
  await packTool($, { action: 'split', pack: 'java', skills: ['docker-compose'], into: 'Docker' })
  await ask($, 'hola')
  expect((world.submitted.at(-1)?.context ?? []).join('\n')).toContain('"Docker"')
})

test('a window open in a project whose picks another window carried keeps the carry when it changes a pick', async ($, on) => {
  const world = boot(on, { store: structuredClone(BACKEND) })
  world.commands = COMMANDS as never
  await started($, '/jarvis')
  // another window splits Backend Java meanwhile: the store now has the new pack, picked in /jarvis
  const stored = world.stored as typeof BACKEND
  stored.skillPacks2 = [...stored.skillPacks2.map(p => (p.id === 'java' ? { ...p, skills: ['java-build', 'java-testing', 'spring-boot'] } : p)), { id: 'docker', name: 'Docker', skills: ['docker-compose'] }] as never
  stored.armedByProject = { ...stored.armedByProject, '/jarvis': { skills: [], packs: ['java', 'docker'], at: 9 } }
  // this window picks Base: the pick is added to what the store holds, Docker stays
  await press($, 'pack-btn-1')
  expect(armedBookFrom(world.stored.armedByProject)['/jarvis']?.packs).toEqual(['java', 'docker', 'base'])
})

test('a window open in a project reads its picks again at each prompt', async ($, on) => {
  const world = boot(on, { store: structuredClone(BACKEND) })
  world.commands = COMMANDS as never
  await started($, '/jarvis')
  const stored = world.stored as typeof BACKEND
  // a skill in two picked packs is offered by the first only: the split took it out of Backend Java
  stored.skillPacks2 = [...stored.skillPacks2.map(p => (p.id === 'java' ? { ...p, skills: ['java-build'] } : p)), { id: 'docker', name: 'Docker', skills: ['docker-compose'] }] as never
  stored.armedByProject = { ...stored.armedByProject, '/jarvis': { skills: [], packs: ['java', 'docker'], at: 9 } }
  await ask($, 'hola')
  expect((world.submitted.at(-1)?.context ?? []).join('\n')).toContain('"Docker"')
})

test('remove from a pack other projects pick says they lose those skills and names split', async ($, on) => {
  const store = structuredClone(BACKEND)
  store.skillPacks2.push({ id: 'solo', name: 'Solo', skills: ['tdd'] } as never)
  const world = boot(on, { store })
  world.commands = COMMANDS as never
  await started($, '/web')
  const said = answered(await packTool($, { action: 'remove', pack: 'java', skills: ['docker-compose'] }))
  expect(said).toContain('Picked in 2 projects: they lose docker-compose; to keep them in another pack, use split.')
  // a pack no project picks says nothing of it
  expect(answered(await packTool($, { action: 'remove', pack: 'solo', skills: ['tdd'] }))).not.toContain('Picked in')
})

// ------------------------------------------------------------ what a review of the first build found

test('a split into a full pack moves nothing, so it is refused and carries nothing', async ($, on) => {
  const store = structuredClone(BACKEND)
  store.skillPacks2.push({ id: 'full', name: 'Full', skills: Array.from({ length: 99 }, (_, i) => `f-${i}`) } as never)
  const world = boot(on, { store })
  world.commands = COMMANDS as never
  await started($)
  const said = answered(await packTool($, { action: 'split', pack: 'java', skills: ['java-build'], into: 'Full' }))
  expect(said).toContain('Over the 99-skill limit')
  expect(packsFrom(world.stored.skillPacks2)[0]?.skills).toContain('java-build')
  expect(armedBookFrom(world.stored.armedByProject)['/jarvis']?.packs).toEqual(['java'])
})

test('a split whose picks cannot be carried changes no pack and says so', async ($, on) => {
  const world = boot(on, { store: structuredClone(BACKEND) })
  world.commands = COMMANDS as never
  await started($)
  world.failStoreSet = key => key === 'armedByProject'
  const ran = (await packTool($, { action: 'split', pack: 'java', skills: ['java-build'], into: 'Java' })) as { isError?: boolean }
  expect(answered(ran)).toContain('nothing moved')
  expect(packsFrom(world.stored.skillPacks2)[0]?.skills).toContain('java-build')
  // so the same split can be made again once the store takes writes
  world.failStoreSet = undefined
  expect(answered(await packTool($, { action: 'split', pack: 'java', skills: ['java-build'], into: 'Java' }))).toContain('Carried: picked in 2 projects')
})

test('a split whose groups cannot be written leaves the packs as they were', async ($, on) => {
  const world = boot(on, { store: structuredClone(BACKEND) })
  world.commands = COMMANDS as never
  await started($)
  world.failStoreSet = key => key === 'packGroups'
  expect(answered(await packTool($, { action: 'split', pack: 'java', skills: ['java-build'], into: 'Java', group: 'Ops' }))).toContain('could not be saved')
  expect(packsFrom(world.stored.skillPacks2)[0]?.skills).toContain('java-build')
  expect(packsFrom(world.stored.skillPacks2).some(p => p?.name === 'Java')).toBe(false)
})

test('a carry and a pick made at once in two windows both stay', async ($, on) => {
  const world = boot(on, { store: structuredClone(BACKEND) })
  world.commands = COMMANDS as never
  await started($, '/jarvis')
  // while this window reads the picks to add Base, another window's split writes a carry to /urban
  let isRaced = false
  world.onStoreGet = async key => {
    if (key !== 'armedByProject' || isRaced) return
    isRaced = true
    const book = world.stored.armedByProject as Record<string, { skills: string[]; packs: string[]; at: number }>
    world.stored.armedByProject = { ...book, '/urban': { ...book['/urban'], packs: [...(book['/urban']?.packs ?? []), 'docker'] } }
    world.versions.armedByProject = (world.versions.armedByProject ?? 0) + 1
  }
  await press($, 'pack-btn-1')
  const book = armedBookFrom(world.stored.armedByProject)
  expect(book['/jarvis']?.packs).toEqual(['java', 'base'])
  expect(book['/urban']?.packs).toEqual(['java', 'base', 'docker'])
})

test('a press acts on what the pane shows: unpicking a pack another window already unpicked does not pick it again', async ($, on) => {
  const world = boot(on, { store: structuredClone(BACKEND) })
  world.commands = COMMANDS as never
  await started($, '/jarvis')
  // another window in /jarvis unpicked Backend Java; this pane still shows it picked
  world.stored.armedByProject = { ...(world.stored.armedByProject as object), '/jarvis': { skills: [], packs: [], at: 9 } }
  await press($, 'pack-btn-0')
  expect(armedBookFrom(world.stored.armedByProject)['/jarvis']?.packs ?? []).toEqual([])
})

test('a pick the store cannot save is said, and not shown as picked', async ($, on) => {
  const world = boot(on, { store: structuredClone(BACKEND) })
  world.commands = COMMANDS as never
  await started($, '/jarvis')
  world.failStoreSet = key => key === 'armedByProject'
  await press($, 'pack-btn-1')
  expect(world.toasts.at(-1)).toContain('no se pudo guardar')
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(String((await ui.find({ type: 'Button', key: 'pack-btn-1' }))?.props.label)).not.toContain('●')
  await ui.unmount()
})

test('a prompt reads the groups again too: a pack another window put in a new group shows there', async ($, on) => {
  const world = boot(on, { store: structuredClone(BACKEND) })
  world.commands = COMMANDS as never
  await started($, '/jarvis')
  world.stored.packGroups = [{ id: 'g1', name: 'Backend' }, { id: 'g2', name: 'Ops' }]
  world.stored.skillPacks2 = [...(world.stored.skillPacks2 as object[]), { id: 'docker', name: 'Docker', skills: [], groupId: 'g2' }]
  await ask($, 'hola')
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Button', key: 'pack-group-fold-g2' })).toBeDefined()
  await ui.unmount()
})

test('set that drops skills from a pack other projects pick says so, naming them', async ($, on) => {
  const world = boot(on, { store: structuredClone(BACKEND) })
  world.commands = COMMANDS as never
  await started($, '/web')
  const said = answered(await packTool($, { action: 'set', pack: 'java', skills: ['java-build', 'spring-boot'] }))
  expect(said).toContain('Picked in 2 projects: they lose java-testing, docker-compose; to keep them in another pack, use split.')
})

test('a split names bad skill names and a group it cannot use on an existing pack', async ($, on) => {
  const store = structuredClone(BACKEND)
  store.skillPacks2.push({ id: 'docker', name: 'Docker', skills: [] } as never)
  const world = boot(on, { store })
  world.commands = COMMANDS as never
  await started($)
  const said = answered(await packTool($, { action: 'split', pack: 'java', skills: ['docker-compose', 'rm -rf /'], into: 'Docker', group: 'Ops' }))
  expect(said).toContain('Not skill names, left out: "rm -rf /".')
  expect(said).toContain('group is for a new pack: "Docker" stays where it is.')
})

test('a pack change whose packs cannot be written keeps the groups its packs still use', async ($, on) => {
  const world = boot(on, { store: structuredClone(BACKEND) })
  world.commands = COMMANDS as never
  await started($)
  world.failStoreSet = key => key === 'skillPacks2'
  expect(answered(await packTool($, { action: 'group', pack: 'java', group: 'B2' }))).toContain('could not be saved')
  expect((world.stored.packGroups as { name: string }[]).map(g => g.name)).toContain('Backend')
  // once the store takes writes, the emptied group goes
  world.failStoreSet = undefined
  await packTool($, { action: 'group', pack: 'java', group: 'B2' })
  expect((world.stored.packGroups as { name: string }[]).map(g => g.name)).toEqual(['B2'])
})

test('a split whose packs cannot be written takes the carried picks back', async ($, on) => {
  const world = boot(on, { store: structuredClone(BACKEND) })
  world.commands = COMMANDS as never
  await started($)
  world.failStoreSet = key => key === 'skillPacks2'
  expect(answered(await packTool($, { action: 'split', pack: 'java', skills: ['java-build'], into: 'Base' }))).toContain('nothing moved')
  expect(armedBookFrom(world.stored.armedByProject)['/jarvis']?.packs).toEqual(['java'])
  expect(zoneBookFrom(world.stored.packZones)['/urban']?.base).toBeUndefined()
  expect(zoneBookFrom(world.stored.packZones)['/jarvis']?.base).toEqual(['**'])
})

test('a zone set in one window keeps a carry another window wrote meanwhile', async ($, on) => {
  const world = boot(on, { store: structuredClone(BACKEND) })
  world.commands = COMMANDS as never
  await started($, '/web')
  let isRaced = false
  world.onStoreGet = async key => {
    if (key !== 'packZones' || isRaced) return
    isRaced = true
    const book = world.stored.packZones as Record<string, Record<string, string[]>>
    world.stored.packZones = { ...book, '/urban': { ...book['/urban'], docker: ['api/**'] } }
    world.versions.packZones = (world.versions.packZones ?? 0) + 1
  }
  await packTool($, { action: 'zone', pack: 'base', globs: ['web/**'] })
  const book = zoneBookFrom(world.stored.packZones)
  expect(book['/web']?.base).toEqual(['web/**'])
  expect(book['/urban']?.docker).toEqual(['api/**'])
})

test('a group moved is stored in its new order by the first groups write, before the packs', async ($, on) => {
  const store = structuredClone(BACKEND)
  store.skillPacks2[1] = { ...store.skillPacks2[1], groupId: 'g2' } as never
  store.packGroups.push({ id: 'g2', name: 'Base' })
  const world = boot(on, { store })
  world.commands = COMMANDS as never
  await started($)
  // only the first groups write lands: a later one would fail
  let writes = 0
  world.failStoreSet = key => key === 'packGroups' && (writes += 1) > 1
  await packTool($, { action: 'move', group: 'Base', position: 1 })
  expect((world.stored.packGroups as { id: string }[]).map(g => g.id)).toEqual(['g2', 'g1'])
})

test('a carry to one project says so in the singular', async ($, on) => {
  const store = structuredClone(BACKEND)
  store.skillPacks2.push({ id: 'docker', name: 'Docker', skills: ['tdd'] } as never)
  store.armedByProject = { '/jarvis': { skills: [], packs: ['java'], at: 2 } } as never
  const world = boot(on, { store })
  world.commands = COMMANDS as never
  await started($)
  expect(answered(await packTool($, { action: 'split', pack: 'java', skills: ['docker-compose'], into: 'Docker' }))).toContain('That project now also gets the 1 other skill of the target pack.')
})

test('a carried zone that has no room for every glob says which it left out, and where', async ($, on) => {
  const store = structuredClone(BACKEND)
  store.skillPacks2.push({ id: 'docker', name: 'Docker', skills: ['tdd'] } as never)
  store.packZones['/urban'] = { java: ['api/**', 'ops/**'], docker: ['a/**', 'b/**', 'c/**', 'd/**', 'e/**', 'f/**', 'g/**'] } as never
  const world = boot(on, { store })
  world.commands = COMMANDS as never
  await started($)
  const said = answered(await packTool($, { action: 'split', pack: 'java', skills: ['docker-compose'], into: 'Docker' }))
  expect(zoneBookFrom(world.stored.packZones)['/urban']?.docker).toHaveLength(8)
  expect(said).toContain("The target's zone in /urban is full (8 globs): ops/** left out")
})

// ------------------------------------------------------------ what the final review of 0.10.6 found

test('a split whose packs cannot be read at the write changes nothing, takes the carry back and says so', async ($, on) => {
  const world = boot(on, { store: structuredClone(BACKEND) })
  world.commands = COMMANDS as never
  await started($)
  // the dry run reads the packs; the write's own read fails
  let reads = 0
  world.failStoreGet = key => key === 'skillPacks2' && (reads += 1) > 1
  const ran = (await packTool($, { action: 'split', pack: 'java', skills: ['java-build'], into: 'Java' })) as { isError?: boolean }
  expect(answered(ran)).toContain('nothing moved')
  world.failStoreGet = undefined
  expect(packsFrom(world.stored.skillPacks2)[0]?.skills).toContain('java-build')
  expect(armedBookFrom(world.stored.armedByProject)['/jarvis']?.packs).toEqual(['java'])
  expect(Object.keys((world.stored.packReview as Record<string, unknown> | undefined) ?? {})).toEqual([])
})

test('a pack made while the packs or their groups cannot be read is refused, and no other group is written over', async ($, on) => {
  const world = boot(on, { store: structuredClone(BACKEND) })
  world.commands = COMMANDS as never
  await started($)
  world.failStoreGet = key => key === 'skillPacks2'
  expect(answered(await packTool($, { action: 'create', name: 'New' }))).toContain('could not be read')
  // another window made a group since; this one cannot read them
  world.failStoreGet = key => key === 'packGroups'
  world.stored.packGroups = [{ id: 'g1', name: 'Backend' }, { id: 'g9', name: 'Theirs' }]
  expect(answered(await packTool($, { action: 'group', pack: 'base', group: 'Mine' }))).toContain('could not be read')
  world.failStoreGet = undefined
  expect((world.stored.packGroups as { name: string }[]).map(g => g.name)).toEqual(['Backend', 'Theirs'])
  expect(packsFrom(world.stored.skillPacks2).filter(p => p !== null).map(p => p?.name)).toEqual(['Backend Java', 'Base'])
})

test('a split in a project that picks the source shows and offers the new pack at once', async ($, on) => {
  const world = boot(on, { store: structuredClone(BACKEND) })
  world.commands = COMMANDS as never
  await started($, '/jarvis')
  await packTool($, { action: 'split', pack: 'java', skills: ['java-build', 'java-testing'], into: 'Java' })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const labels = (await ui.findAll({ type: 'Button' })).map(b => String(b.props.label))
  await ui.unmount()
  expect(labels).toContain('● Java (2)')
})

test('a delete that could not be saved keeps its card, and the model is not told the person kept the pack', async ($, on) => {
  const world = boot(on, { store: structuredClone(BACKEND) })
  world.commands = COMMANDS as never
  await started($)
  await packTool($, { action: 'delete', pack: 'base' })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const keys = (await ui.findAll({ type: 'Button' })).map(b => String(b.props.key ?? b.key))
  await ui.unmount()
  const key = keys.find(one => /delete/.test(one) && one.includes('base') && !/keep/.test(one))
  expect(key).toBeDefined()
  world.failStoreSet = one => one === 'skillPacks2'
  await press($, String(key))
  world.failStoreSet = undefined
  await ask($, 'hola')
  expect(JSON.stringify(world.submitted.at(-1)?.context ?? [])).not.toContain('kept the pack')
  // the card is still there to press again
  await press($, String(key))
  expect(packsFrom(world.stored.skillPacks2).some(p => p?.id === 'base')).toBe(false)
})

test('a group change is not half saved when the packs cannot be written', async ($, on) => {
  const store = structuredClone(BACKEND)
  store.packGroups.push({ id: 'g2', name: 'Other one' })
  store.skillPacks2[1] = { ...store.skillPacks2[1], groupId: 'g2' } as never
  const world = boot(on, { store })
  world.commands = COMMANDS as never
  await started($)
  const names = () => (world.stored.packGroups as { name: string }[]).map(g => g.name)
  world.failStoreSet = key => key === 'skillPacks2'
  // the order of the groups does not touch the packs, so it needs no write of them
  await packTool($, { action: 'move', group: 'Other one', position: 1 })
  expect(names()).toEqual(['Other one', 'Backend'])
  // a change to both is taken back whole
  expect(answered(await packTool($, { action: 'group', pack: 'base', group: 'New' }))).toContain('could not be saved')
  expect(names()).toEqual(['Other one', 'Backend'])
})
