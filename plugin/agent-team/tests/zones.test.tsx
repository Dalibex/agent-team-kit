import { expect } from 'claude-code/testing'
import { test } from './support'
import type { Engine } from 'claude-code/testing'

import { briefPaths, derivedPurpose, isInZone, packContext, packReminder, packsFrom, pickedSkills, teamContext, zoneBookFrom } from '../hooks/state'
import { boot, shows, spawn } from './support'

const startIn = ($: Engine, cwd: string) => $.session.start({ cwd, surface: 'desktop', isInteractive: true })

/** Calls the model's pack tool. */
const packTool = ($: Engine, input: Record<string, unknown>) => $.tool.call({ tool: 'mcp__agent-team__skill_packs', ...input } as never)

/** The text a tool call answered the model with, an error's too. */
const answered = (ran: unknown): string => {
  const r = ran as { text?: string; deny?: string; result?: unknown }

  return r.text ?? r.deny ?? (typeof r.result === 'string' ? r.result : '')
}

const WEB = { id: 'p1', name: 'Web', skills: ['web-a', 'web-b'] }
const BACK = { id: 'p2', name: 'Backend', skills: ['java-a', 'java-b'] }
const COMMANDS = [
  { name: 'web-a', description: 'Web A does pages.', source: 'plugin' },
  { name: 'web-b', description: 'Web B does forms.', source: 'plugin' },
  { name: 'java-a', description: 'Java A does endpoints.', source: 'plugin' },
  { name: 'java-b', description: 'Java B does queries.', source: 'plugin' },
  { name: 'loose', description: 'Loose does reviews.', source: 'user' },
]
const LOAD_FIRST = 'Load first, with the Skill tool, those of these that fit your task; when in doubt, load it. Do it before your first other tool call:'

/** A session in `cwd` with both packs and the loose skill picked there, and `zones` kept for `key`. */
const bootPicked = (on: Parameters<typeof boot>[0], key: string, zones?: Record<string, string[]>) => {
  const world = boot(on, {
    store: {
      skillSlots: ['loose', null, null, null, null, null, null, null],
      skillPacks2: [WEB, BACK],
      armedByProject: { [key]: { skills: ['loose'], packs: ['p1', 'p2'], at: 1 } },
      ...(zones === undefined ? {} : { packZones: { [key]: zones } }),
    },
  })
  world.commands = COMMANDS as never

  return world
}

// ------------------------------------------------------------ the brief

test("a brief touching a pack's zone gets that pack's skills first, the other packs by name only", async ($, on) => {
  const world = bootPicked(on, '/work', { p1: ['web/src/**'], p2: ['backend/**'] })
  await startIn($, '/work')
  await spawn($, 'a1', 'agent-team:implementer', { prompt: 'Goal: fix the form.\nFiles: `web/src/Form.tsx:40-60`.' })

  const brief = world.spawned.at(-1)?.prompt ?? ''
  expect(brief).toContain(`${LOAD_FIRST}\n"Web":\n- "web-a": Web A does pages.\n- "web-b": Web B does forms.\n`)
  expect(brief).toContain('Also picked in the pane (load with the Skill tool only those this task needs):\n- "loose": Loose does reviews.\n"Backend" (Java A does endpoints; Java B does queries): java-a, java-b\n')
  expect(brief).not.toContain('- "java-a"')
  expect(brief.endsWith('</team-context>')).toBe(true)
})

test('with no zones, or a brief that touches none, the block is as it was', async ($, on) => {
  const world = bootPicked(on, '/work', { p1: ['web/src/**'] })
  await startIn($, '/work')
  await spawn($, 'a1', 'agent-team:implementer', { prompt: 'Goal: fix the query in backend/Repo.java.' })
  const brief = world.spawned.at(-1)?.prompt ?? ''
  expect(brief).not.toContain(LOAD_FIRST)
  expect(brief).toContain(
    'only those this task needs):\n- "loose": Loose does reviews.\n- "web-a": Web A does pages.\n- "web-b": Web B does forms.\n' +
      '- "java-a": Java A does endpoints.\n- "java-b": Java B does queries.\n</team-context>',
  )

  // the pure output, zones or not, when nothing matches
  const picked = pickedSkills(['loose'], [WEB, BACK], ['p1', 'p2'], COMMANDS)
  const where = { folder: '/work', branch: 'main' }
  const before = teamContext(where, picked, COMMANDS)
  expect(teamContext(where, picked, COMMANDS, {}, 'Goal: edit web/src/a.ts')).toBe(before)
  expect(teamContext(where, picked, COMMANDS, { p1: ['web/src/**'] }, 'Goal: edit docs/a.md')).toBe(before)
  expect(teamContext(where, picked, COMMANDS, { p1: ['web/src/**'] }, 'Goal: no paths at all')).toBe(before)
})

test('an absolute path in the brief is matched against the project folder', async ($, on) => {
  const world = bootPicked(on, 'c:/repo', { p2: ['backend/**'] })
  await startIn($, 'C:\\Repo')
  await spawn($, 'a1', 'agent-team:tester', { prompt: 'Goal: cover C:\\Repo\\backend\\src\\Main.java (lines 3-9).' })
  expect(world.spawned.at(-1)?.prompt).toContain(`${LOAD_FIRST}\n"Backend":\n- "java-a": Java A does endpoints.\n- "java-b": Java B does queries.\n`)

  expect(briefPaths('See /work/web/src/a.ts, /other/web/src/b.ts and https://x.io/web/src/c.ts.', '/work')).toEqual(['web/src/a.ts'])
  expect(briefPaths('Read **`./web/App.tsx:12`** and state.ts:~1785.', '/work')).toEqual(['web/App.tsx', 'state.ts'])
})

test('zone globs match within segments, across them with **, and below a plain folder', () => {
  expect(isInZone(['web/src/**'], ['web/src/a/b.tsx'])).toBe(true)
  expect(isInZone(['web/src/**'], ['web/src'])).toBe(true)
  expect(isInZone(['web/src/**'], ['web/srcx/a.ts'])).toBe(false)
  expect(isInZone(['**/*.java'], ['backend/x/Repo.java'])).toBe(true)
  expect(isInZone(['backend'], ['backend/pom.xml'])).toBe(true)
  expect(isInZone(['src/*.ts'], ['src/deep/a.ts'])).toBe(false)
  expect(isInZone(['a/**/b'], ['a/b', 'x'])).toBe(true)
})

// ------------------------------------------------------------ the pack tool

test('skill_packs sets and clears a zone for this project, lists it, and refuses a malformed glob', async ($, on) => {
  const world = bootPicked(on, '/work')
  await startIn($, '/work')

  const set = await packTool($, { action: 'zone', pack: 'Web', globs: ['./web/src/**/', 'web\\lib'] })
  expect(answered(set)).toBe('Zone of "Web" in this project: web/src/**, web/lib.')
  expect(world.stored.packZones).toEqual({ '/work': { p1: ['web/src/**', 'web/lib'] } })
  expect(answered(await packTool($, { action: 'list' }))).toContain('- id p1, "Web" (2): "web-a", "web-b"; zone here: web/src/**, web/lib')

  for (const bad of ['../web', '/abs/web', 'C:/web', 'web/a**', 'web//x', 'web/{a,b}']) {
    const refused = await packTool($, { action: 'zone', pack: 'p1', globs: ['ok/**', bad] })
    expect(answered(refused)).toContain('Not usable as zone globs, nothing changed')
  }
  expect(answered(await packTool($, { action: 'zone', pack: 'p1', globs: 'web/**' }))).toContain('Give the globs as a list')
  expect(answered(await packTool($, { action: 'zone', pack: 'Nope', globs: ['x'] }))).toBe('No pack "Nope".')
  expect(world.stored.packZones).toEqual({ '/work': { p1: ['web/src/**', 'web/lib'] } })

  expect(answered(await packTool($, { action: 'zone', pack: 'p1', globs: [] }))).toBe('Zone of "Web" cleared in this project.')
  expect(world.stored.packZones).toEqual({})
  expect(answered(await packTool($, { action: 'list' }))).not.toContain('zone here')
})

test("one project's zones do not leak into another", async ($, on) => {
  const world = bootPicked(on, '/b', { p1: ['web/**'] })
  world.stored.packZones = { '/a': { p1: ['web/**'] } }
  await startIn($, '/b')
  await spawn($, 'a1', 'agent-team:implementer', { prompt: 'Goal: fix web/App.tsx.' })
  expect(world.spawned.at(-1)?.prompt).not.toContain(LOAD_FIRST)
  expect(answered(await packTool($, { action: 'list' }))).not.toContain('zone here')

  await packTool($, { action: 'zone', pack: 'p2', globs: ['api/**'] })
  expect(world.stored.packZones).toEqual({ '/a': { p1: ['web/**'] }, '/b': { p2: ['api/**'] } })
})

test('the zone book keeps only well-formed globs from whatever the store held', () => {
  expect(zoneBookFrom({ '/w': { p1: ['web/**', '../x', 3, 'web/**'], p2: 'x', '': ['a'] }, '/v': null, '/u': { p1: [] } })).toEqual({
    '/w': { p1: ['web/**'] },
  })
  expect(zoneBookFrom([1])).toEqual({})
})

// ------------------------------------------------------------ the pane

test("the Skills tab shows a pack's zone in this project as a line under it", async ($, on) => {
  const world = bootPicked(on, '/work', { p2: ['backend/**', 'api/**'] })
  world.stored.tab = 'skills'
  await startIn($, '/work')
  expect(await shows($, 'desktop', /^Zon[ae] (?:aquí|here): backend\/\*\*, api\/\*\*$/, 'Text', 'skills')).toBe(true)
  await packTool($, { action: 'zone', pack: 'p2', globs: [] })
  expect(await shows($, 'desktop', /^Zon[ae] (?:aquí|here):/, 'Text', 'skills')).toBe(false)
})

// ------------------------------------------------------------ edges

test('globs ignore case, and `**`, `?` and `*` keep their reach', () => {
  expect(isInZone(['Web/SRC/**'], ['web/src/a.ts'])).toBe(true)
  expect(isInZone(['**'], ['any/where/a.ts'])).toBe(true)
  expect(isInZone(['**/pom.xml'], ['pom.xml', 'a/b/pom.xml'])).toBe(true)
  expect(isInZone(['src/?.ts'], ['src/a.ts'])).toBe(true)
  expect(isInZone(['src/?.ts'], ['src/ab.ts'])).toBe(false)
  expect(isInZone(['a.b/*'], ['axb/c'])).toBe(false)
  expect(isInZone([], ['web/a.ts'])).toBe(false)
  expect(isInZone(['web/**'], [])).toBe(false)
})

test('a brief with Windows backslash paths, inside or outside the project, is read as the paths it names', () => {
  expect(briefPaths('Edit web\\src\\a.ts and .\\web\\b.ts', '/work')).toEqual(['web/src/a.ts', 'web/b.ts'])
  expect(briefPaths('Edit D:\\other\\web\\a.ts', 'C:\\Repo')).toEqual([])
  expect(briefPaths('Edit c:\\repo\\web\\a.ts:12-20.', 'C:\\Repo')).toEqual(['web/a.ts'])
  // a sibling folder sharing the project's name as a prefix is outside it
  expect(briefPaths('Edit /work2/web/a.ts', '/work')).toEqual([])
})

test('the zone of a pack that is not picked brings nothing first', async ($, on) => {
  const world = boot(on, {
    store: {
      skillSlots: [null, null, null, null, null, null, null, null],
      skillPacks2: [WEB, BACK],
      armedByProject: { '/work': { skills: [], packs: ['p1'], at: 1 } },
      packZones: { '/work': { p2: ['backend/**'] } },
    },
  })
  world.commands = COMMANDS as never
  await startIn($, '/work')
  await spawn($, 'a1', 'agent-team:implementer', { prompt: 'Goal: fix backend/Repo.java.' })
  const brief = world.spawned.at(-1)?.prompt ?? ''
  expect(brief).not.toContain(LOAD_FIRST)
  expect(brief).not.toContain('java-a')
})

test('the zone tool dedupes globs, takes a pack by id, and keeps up to eight', async ($, on) => {
  const world = bootPicked(on, '/work')
  await startIn($, '/work')
  expect(answered(await packTool($, { action: 'zone', pack: 'p1', globs: ['web/**', './web/**/', 'web/**'] }))).toBe('Zone of "Web" in this project: web/**.')
  const nine = Array.from({ length: 9 }, (_, i) => `d${i}/**`)
  expect(answered(await packTool($, { action: 'zone', pack: 'p1', globs: nine }))).toContain('up to 8')
  expect(world.stored.packZones).toEqual({ '/work': { p1: ['web/**'] } })
  expect(answered(await packTool($, { action: 'zone', pack: 'p1', globs: nine.slice(0, 8) }))).toContain('Zone of "Web"')
  expect(answered(await packTool($, { action: 'zone', pack: '' , globs: ['x'] }))).toContain('Name the pack')
})

test('clearing a zone that was never set is not an error and changes nothing', async ($, on) => {
  const world = bootPicked(on, '/work', { p1: ['web/**'] })
  await startIn($, '/work')
  expect(answered(await packTool($, { action: 'zone', pack: 'p2', globs: [] }))).toBe('Zone of "Backend" cleared in this project.')
  expect(world.stored.packZones).toEqual({ '/work': { p1: ['web/**'] } })
})

// ------------------------------------------------------------ review fixes

test('a zone call with no globs is refused, only an explicit empty list clears', async ($, on) => {
  const world = bootPicked(on, '/work', { p1: ['web/**'] })
  await startIn($, '/work')
  expect(answered(await packTool($, { action: 'zone', pack: 'p1' }))).toBe('Give globs; an empty list [] clears the zone.')
  expect(world.stored.packZones).toEqual({ '/work': { p1: ['web/**'] } })
  expect(answered(await packTool($, { action: 'zone', pack: 'p1', globs: [] }))).toBe('Zone of "Web" cleared in this project.')
})

test('a path with a ".." segment is left out of a brief, absolute or relative', () => {
  expect(briefPaths('Edit C:\\Users\\Me\\proj\\..\\other\\web\\a.ts', 'C:\\Users\\Me\\proj')).toEqual([])
  expect(briefPaths('Edit /work/../other/web/a.ts and ../web/b.ts and web/c.ts', '/work')).toEqual(['web/c.ts'])
})

test('a glob with letters beyond ASCII is accepted', async ($, on) => {
  bootPicked(on, '/work')
  await startIn($, '/work')
  expect(answered(await packTool($, { action: 'zone', pack: 'p1', globs: ['diseño/**'] }))).toBe('Zone of "Web" in this project: diseño/**.')
})

test('a zone the store cannot save is reported and leaves the pane as it was', async ($, on) => {
  const world = bootPicked(on, '/work', { p1: ['web/**'] })
  world.stored.tab = 'skills'
  await startIn($, '/work')
  world.failStoreSet = key => key === 'packZones'
  const ran = (await packTool($, { action: 'zone', pack: 'p1', globs: ['api/**'] })) as { isError?: boolean }
  expect(answered(ran)).toBe('The zone could not be saved; nothing changed.')
  expect(world.stored.packZones).toEqual({ '/work': { p1: ['web/**'] } })
  expect(answered(await packTool($, { action: 'list' }))).toContain('zone here: web/**')
})

test('glob reach as documented: * stays in a segment, a match covers what is below it', () => {
  expect(isInZone(['src/*'], ['src/a/b/c.ts'])).toBe(true)
  expect(isInZone(['*.ts'], ['a.ts'])).toBe(true)
  expect(isInZone(['*.ts'], ['src/a.ts'])).toBe(false)
  expect(isInZone(['**/*.ts'], ['src/a.ts'])).toBe(true)
})

test('the load-first list shows each skill with its description, or its pack and a load-if-unsure note without one', () => {
  const installed = [
    { name: 'web-a', description: 'Web A does pages.', source: 'plugin' },
    { name: 'web-b', description: '', source: 'plugin' },
  ]
  const picked = pickedSkills([], [{ ...WEB, skills: ['web-a', 'web-b'] }], ['p1'], installed)
  const block = teamContext({ folder: '/work' }, picked, installed as never, { p1: ['web/**'] }, 'Goal: edit web/a.ts')
  expect(block).toContain(`${LOAD_FIRST}
"Web":
- "web-a": Web A does pages.
- "web-b": "Web" (no description; load it if unsure)
`)
})

// ------------------------------------------------------------ the pack's purpose

const PURPOSE = 'Pages and forms of the web client'

test('about sets, shows and clears a pack purpose; too long or multi-line is refused; a subagent is refused', async ($, on) => {
  const world = bootPicked(on, '/work')
  await startIn($, '/work')
  expect(answered(await packTool($, { action: 'about', pack: 'Web', text: `  ${PURPOSE}  ` }))).toContain('About set')
  expect((world.stored.skillPacks2 as { about?: string }[])[0]?.about).toBe(PURPOSE)
  expect(answered(await packTool($, { action: 'list' }))).toContain(`; about: ${PURPOSE}`)
  expect(answered(await packTool($, { action: 'about', pack: 'p1', text: 'x'.repeat(81) }))).toBe('The text is longer than 80 characters.')
  expect(answered(await packTool($, { action: 'about', pack: 'p1', text: 'one\ntwo' }))).toBe('The text must be one line.')
  expect(answered(await packTool($, { action: 'about', pack: 'p1' }))).toContain('Give the text')
  expect((world.stored.skillPacks2 as { about?: string }[])[0]?.about).toBe(PURPOSE)
  expect(answered(await packTool($, { action: 'about', pack: 'p1', text: '' }))).toContain('About cleared')
  expect((world.stored.skillPacks2 as { about?: string }[])[0]).not.toHaveProperty('about')
  expect(answered(await packTool($, { action: 'list' }))).not.toContain('about:')
  expect(answered(await packTool($, { action: 'about', pack: 'p1', text: 'x', agentId: 'a1' }))).toContain('Only the main session')
})

test('a stored about survives packsFrom, trimmed and cut, and an absent one stays absent', () => {
  const [one, two, three] = packsFrom([
    { id: 'x', name: 'n', skills: [], about: `  ${PURPOSE}\n ` },
    { id: 'y', name: 'm', skills: [], about: 7 },
    { id: 'z', name: 'o', skills: [], about: 'y'.repeat(100) },
  ])
  expect(one?.about).toBe(PURPOSE)
  expect(two).toEqual({ id: 'y', name: 'm', skills: [] })
  expect(three?.about).toHaveLength(80)
})

test('the derived purpose is the skills\' descriptions joined and cut to 80, or their names', () => {
  expect(derivedPurpose({ skills: ['a', 'b'], about: { a: 'Does pages.', b: 'Does forms.' } })).toBe('Does pages; Does forms')
  expect(derivedPurpose({ skills: ['a', 'b'] })).toBe('a, b')
  expect(derivedPurpose({ skills: ['a'], about: { a: 'word '.repeat(40) } }).length).toBeLessThanOrEqual(80)
})

test('the purpose rides beside the pack name in the three model texts, the stored one over the derived', () => {
  const stored = { id: 'p1', name: 'Web', skills: ['web-a'], about: { 'web-a': 'Web A does pages.' }, purpose: PURPOSE }
  const derived = { id: 'p2', name: 'Backend', skills: ['java-a'], about: { 'java-a': 'Java A does endpoints.' } }
  expect(packContext([stored, derived])).toContain(`- "Web" (${PURPOSE}):\n  - "web-a"`)
  expect(packContext([stored, derived])).toContain('- "Backend":\n  - "java-a"')
  expect(packReminder([stored, derived])).toContain(`"Web" (${PURPOSE}), "Backend" (Java A does endpoints)`)
  const block = teamContext({ folder: '/work' }, { load: [], offer: [stored, derived] }, [], { p1: ['web/**'] }, 'Goal: edit web/a.ts')
  expect(block).toContain(`"Web" (${PURPOSE}):\n- "web-a"`)
  const bare = teamContext({ folder: '/work' }, { load: [], offer: [derived, { ...stored, purpose: undefined }] }, [], { p2: ['java/**'] }, 'Goal: edit java/a.ts')
  expect(bare).toContain('\n"Backend":\n- "java-a"')
  expect(bare).toContain('"Web" (Web A does pages): web-a')
  expect(block).toContain('"Backend" (Java A does endpoints): java-a')
})

test('a pack picked with a stored about offers it in its prompt text', async ($, on) => {
  const world = boot(on, {
    store: {
      skillSlots: [null, null, null, null, null, null, null, null],
      skillPacks2: [WEB, { ...BACK, about: PURPOSE }],
      armedByProject: { '/work': { skills: [], packs: ['p1', 'p2'], at: 1 } },
      packZones: { '/work': { p1: ['web/**'] } },
    },
  })
  world.commands = COMMANDS as never
  await startIn($, '/work')
  await spawn($, 'a1', 'agent-team:implementer', { prompt: 'Goal: fix web/a.ts.' })
  expect(world.spawned.at(-1)?.prompt).toContain(`"Backend" (${PURPOSE}): java-a, java-b`)
})

test("the Skills tab shows a pack's stored about as a dim line, not the derived one", async ($, on) => {
  const world = bootPicked(on, '/work')
  world.stored.skillPacks2 = [{ ...WEB, about: PURPOSE }, BACK]
  world.stored.tab = 'skills'
  await startIn($, '/work')
  expect(await shows($, 'desktop', new RegExp(`^(?:For|Para): ${PURPOSE}$`), 'Text', 'skills')).toBe(true)
  expect(await shows($, 'desktop', /^(?:For|Para): Java/, 'Text', 'skills')).toBe(false)
  await packTool($, { action: 'about', pack: 'p1', text: '' })
  expect(await shows($, 'desktop', /^(?:For|Para): Pages/, 'Text', 'skills')).toBe(false)
})

// ------------------------------------------------------------ second pass: about, derived purpose, dotted paths

const aboutOf = (world: { stored: Record<string, unknown> }, i = 0) => (world.stored.skillPacks2 as { about?: string }[])[i]?.about

test('about takes exactly 80 characters and refuses 81, leaving the stored text', async ($, on) => {
  const world = bootPicked(on, '/work')
  await startIn($, '/work')
  expect(answered(await packTool($, { action: 'about', pack: 'p1', text: 'x'.repeat(80) }))).toContain('About set')
  expect(aboutOf(world)).toBe('x'.repeat(80))
  expect(answered(await packTool($, { action: 'about', pack: 'p1', text: 'y'.repeat(81) }))).toBe('The text is longer than 80 characters.')
  expect(aboutOf(world)).toBe('x'.repeat(80))
})

test('about with only whitespace clears, a trailing line break is trimmed, an inner one is refused', async ($, on) => {
  const world = bootPicked(on, '/work')
  await startIn($, '/work')
  await packTool($, { action: 'about', pack: 'p1', text: 'Pages and forms\r\n' })
  expect(aboutOf(world)).toBe('Pages and forms')
  expect(answered(await packTool($, { action: 'about', pack: 'p1', text: 'one\r\ntwo' }))).toBe('The text must be one line.')
  expect(aboutOf(world)).toBe('Pages and forms')
  expect(answered(await packTool($, { action: 'about', pack: 'p1', text: ' \t \r\n ' }))).toContain('About cleared')
  expect(world.stored.skillPacks2 as object[]).not.toContainEqual(expect.objectContaining({ about: expect.anything() }))
})

test('about finds the pack by id or by exact name, refuses an unknown one, and survives a rename', async ($, on) => {
  const world = bootPicked(on, '/work')
  await startIn($, '/work')
  await packTool($, { action: 'about', pack: 'Backend', text: 'APIs' })
  expect(aboutOf(world, 1)).toBe('APIs')
  await packTool($, { action: 'about', pack: 'p2', text: 'APIs and queries' })
  expect(aboutOf(world, 1)).toBe('APIs and queries')
  const ran = (await packTool($, { action: 'about', pack: 'Nope', text: 'x' })) as { isError?: boolean }
  expect(answered(ran)).toContain('No pack "Nope"')
  await packTool($, { action: 'rename', pack: 'p2', name: 'Server' })
  expect((world.stored.skillPacks2 as unknown[]).slice(0, 2)).toEqual([WEB, { ...BACK, name: 'Server', about: 'APIs and queries' }])
})

test('a stored non-string or blank about is dropped by packsFrom', () => {
  const [a, b, c] = packsFrom([
    { id: 'a', name: 'A', skills: [], about: null },
    { id: 'b', name: 'B', skills: [], about: ['x'] },
    { id: 'c', name: 'C', skills: [], about: '   ' },
  ])
  for (const one of [a, b, c]) expect(one).not.toHaveProperty('about')
})

test('derivedPurpose: no skills is empty, blank descriptions fall back to names, long ones are cut to 80', () => {
  expect(derivedPurpose({ skills: [] })).toBe('')
  expect(derivedPurpose({ skills: ['a', 'b'], about: { a: '  ', b: '' } })).toBe('a, b')
  expect(derivedPurpose({ skills: ['a', 'b'], about: { b: 'Only b.' } })).toBe('Only b')
  const long = derivedPurpose({ skills: ['a', 'b'], about: { a: 'x'.repeat(300), b: 'Second one.' } })
  expect(long.length).toBeLessThanOrEqual(80)
  expect(derivedPurpose({ skills: ['n'.repeat(200)] }).length).toBeLessThanOrEqual(80)
})

test('briefPaths drops paths that climb with "..", and keeps names that merely contain two dots', () => {
  expect(briefPaths('Edit ./a/../b.ts', '/work')).toEqual([])
  expect(briefPaths('Edit ../outside.ts and ..\\other.ts', '/work')).toEqual([])
  expect(briefPaths('Edit a/b/../../c.ts', '/work')).toEqual([])
  expect(briefPaths('Edit a..b.ts and dir/v1..v2/x.ts and ..hidden/y.ts', '/work')).toEqual(['a..b.ts', 'dir/v1..v2/x.ts', '..hidden/y.ts'])
})

test('an about of 72 characters once its spaces collapse is accepted', async ($, on) => {
  const world = bootPicked(on, '/work')
  await startIn($, '/work')
  const text = `${'a'.repeat(40)}${' '.repeat(10)}${'b'.repeat(31)}`
  expect(answered(await packTool($, { action: 'about', pack: 'p1', text }))).toContain('About set')
  expect((world.stored.skillPacks2 as { about?: string }[])[0]?.about).toBe(`${'a'.repeat(40)} ${'b'.repeat(31)}`)
})

test('the other packs of a team context get no names-only purpose', () => {
  const picked = {
    load: [],
    offer: [
      { id: 'p1', name: 'Web', skills: ['web-a'] },
      { id: 'p2', name: 'Backend', skills: ['java-a', 'java-b'] },
    ],
  }
  const block = teamContext({ folder: '/work' }, picked, [], { p1: ['web/**'] }, 'Goal: edit web/a.ts')
  expect(block).toContain('"Backend": java-a, java-b')
  expect(block).not.toContain('"Backend" (')
  expect(derivedPurpose({ skills: ['a'] }, false)).toBe('')
  expect(packReminder(picked.offer)).toContain('"Backend" (java-a, java-b)')
})

test('a pack change the store cannot save answers an error and changes nothing', async ($, on) => {
  const world = bootPicked(on, '/work')
  await startIn($, '/work')
  world.failStoreSet = key => key === 'skillPacks2'
  const ran = await packTool($, { action: 'about', pack: 'p1', text: 'Pages' })
  expect(answered(ran)).toBe('The packs could not be saved; nothing changed.')
  expect((world.stored.skillPacks2 as { about?: string }[])[0]).not.toHaveProperty('about')
  expect(answered(await packTool($, { action: 'list' }))).not.toContain('about:')
  world.failStoreSet = undefined
  expect(answered(await packTool($, { action: 'about', pack: 'p1', text: 'Pages' }))).toContain('About set')
  expect(answered(await packTool($, { action: 'list' }))).toContain('about: Pages')
})
