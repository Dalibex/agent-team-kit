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
  expect(said).toContain('Picked in 2 projects: they lose these skills; to keep them in another pack, use split.')
  // a pack no project picks says nothing of it
  expect(answered(await packTool($, { action: 'remove', pack: 'solo', skills: ['tdd'] }))).not.toContain('Picked in')
})
