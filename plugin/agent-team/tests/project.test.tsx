import { expect } from 'claude-code/testing'
import { test } from './support'
import type { Engine } from 'claude-code/testing'

import { RULES_TEXT, rulesBlock, SLIM_TEXT, RULES_END, RULES_START } from '../hooks/rules'
import {
  configPathsOf,
  enabledFrom,
  enableTargetOf,
  fileUrlOf,
  fingerprintText,
  installedFrom,
  memoryDirOf,
  modelsEntry,
  DEFAULT_MODELS,
  pluginsSeen,
  setupStateOf,
  skillNameOf,
  TESTS_RULE,
} from '../hooks/state'
import { AGENT_TEAM_COMMAND, boot, expandSkills, finish, PANE, spawn, start, usage } from './support'
import type { World } from './support'

const HOME = '/home/ana'
const CONFIG = `${HOME}/.claude`

/** Installed plugins: one off at user level, one installed for another project only, one synced and off, one on. */
const machine = (world: World): void => {
  world.files[`${CONFIG}/plugins/installed_plugins.json`] = JSON.stringify({
    version: 2,
    plugins: {
      'blender-skills@dalibex-skills': [{ scope: 'user', installPath: '/cache/blender' }],
      'rust-guides@dalibex-skills': [{ scope: 'local', installPath: '/cache/rust', projectPath: '/elsewhere' }],
      'web@kit': [{ scope: 'user', installPath: '/cache/web' }],
    },
  })
  world.files['/cache/blender/skills/blender-core/SKILL.md'] = '---\nname: blender-core\ndescription: Blender basics\n---\nBody'
  world.files['/cache/blender/skills/blender-export/SKILL.md'] = 'No frontmatter here'
  world.files['/cache/rust/skills/rust-engineer/SKILL.md'] = '---\nname: rust-engineer\n---\n'
  world.files['/cache/web/skills/review/SKILL.md'] = '---\nname: review\n---\n'
  world.files[`${CONFIG}/plugins/synced/bucket/u1/.claude-plugin/plugin.json`] = JSON.stringify({ name: 'superpowers' })
  world.files[`${CONFIG}/plugins/synced/bucket/u1/skills/brainstorming/SKILL.md`] = '---\nname: brainstorming\n---\n'
  world.settings = {
    user: { enabledPlugins: { 'blender-skills@dalibex-skills': false, 'superpowers@synced': false, 'web@kit': true } },
    local: { enabledPlugins: {} },
  }
  world.commands = [{ name: 'web:review', description: 'Reviews', source: 'plugin' }] as never
}

/** Starts a session on the machine above, the plugins read once the session's list is. */
const startOn = async ($: Engine, world: World): Promise<void> => {
  machine(world)
  await start($)
  await world.clock.advance(2100)
}

const ask = ($: Engine, text: string) => $.prompt.submit({ text, origin: { kind: 'composer' }, wait: false } as never)
const packTool = ($: Engine, input: Record<string, unknown>) => $.tool.call({ tool: 'mcp__agent-team__skill_packs', ...input } as never)
const answered = (ran: unknown): string => {
  const r = ran as { deny?: string; result?: unknown }

  return r.deny ?? (typeof r.result === 'string' ? r.result : JSON.stringify(r.result))
}
const press = async ($: Engine, ...keys: string[]) => {
  for (const key of keys) {
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    await ui.press({ key })
    await ui.unmount()
  }
}
const find = async ($: Engine, query: Record<string, unknown>) => {
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const found = await ui.find(query as never)
  await ui.unmount()

  return found
}

// ------------------------------------------------------------ reading the plugins

test('the installed plugins are read for this project, with their skills from SKILL.md, and split on and off', () => {
  const listed = installedFrom(
    { version: 2, plugins: { 'a@m': [{ installPath: '/a' }], 'b@m': [{ installPath: '/b', projectPath: 'C:\\Work\\Game' }], 'c@m': [{ installPath: '/c', projectPath: '/x' }] } },
    'c:/work/game/',
  )
  expect(listed.map(p => p.id)).toEqual(['a@m', 'b@m'])
  expect(installedFrom('not json', '/')).toEqual([])
  expect(skillNameOf('---\nname: "quoted"\n---\n')).toBe('quoted')
  expect(skillNameOf('# no frontmatter')).toBeUndefined()
  // local over project over user
  expect(enabledFrom([{ enabledPlugins: { 'a@m': true, 'b@m': false } }, {}, { enabledPlugins: { 'a@m': false } }])).toEqual({ 'a@m': false, 'b@m': false })
  const seen = pluginsSeen(
    [
      { id: 'a@m', name: 'a', path: '/a', skills: ['one'] },
      { id: 'b@synced', name: 'b', path: '/b', skills: ['two'] },
      { id: 'c@m', name: 'c', path: '/c', skills: [] },
    ],
    { 'a@m': false, 'b@synced': false, 'c@m': false },
    // a copy of b from another marketplace is on: its skills are in the session
    ['b:two'],
  )
  expect(seen.off).toEqual([{ id: 'a@m', name: 'a', skills: ['a:one'] }])
  expect(seen.on).toEqual(['b@synced'])
})

test('the Inactive pack lists the skills of the plugins off here, by plugin, read-only, and is not one of the 24 packs', async ($, on) => {
  const world = boot(on, { env: { HOME }, store: { tab: 'skills' } })
  await startOn($, world)
  const button = await find($, { type: 'Button', key: 'skills-inactive' })
  expect(String(button?.props.label)).toBe('Inactivas (2)')
  await press($, 'skills-inactive')
  expect(await find($, { type: 'Text', text: /^blender-skills@dalibex-skills$/ })).toBeDefined()
  expect(await find($, { type: 'Text', text: /^blender-core · blender-export$/ })).toBeDefined()
  expect(await find($, { type: 'Text', text: /^superpowers@synced$/ })).toBeDefined()
  // installed for another project only, or on: not listed
  expect(await find($, { type: 'Text', text: /rust-guides|web@kit/ })).toBeUndefined()
  // nothing there to pick or edit, and the packs stay as they were
  expect(await find($, { type: 'Button', key: 'pack-pick' })).toBeUndefined()
  expect(world.stored.skillPacks2).toBeUndefined()
})

// ------------------------------------------------------------ the model's notes and the enable request

const PICKED = {
  tab: 'skills',
  skillPacks2: [{ id: 'p1', name: 'Art', skills: ['web:review', 'blender-skills:blender-core'] }],
  armedByProject: { '/': { skills: [], packs: ['p1'], at: 1 } },
}

test('a picked pack with skills that are off names them, and the off plugins are named once per conversation', async ($, on) => {
  const world = boot(on, { env: { HOME }, store: PICKED })
  await startOn($, world)
  await ask($, 'uno')
  const first = world.submitted.at(-1)?.context ?? []
  expect(first.join('\n')).toContain(
    'Picked pack skills that are off here: blender-skills:blender-core. These are off; if the task needs them, tell the person and offer to enable them with skill_packs enable.',
  )
  expect(first).toContain('Skill plugins installed but off here: blender-skills@dalibex-skills, superpowers@synced.')
  await ask($, 'dos')
  const second = world.submitted.at(-1)?.context ?? []
  expect(second.some(line => line.startsWith('Skill plugins installed but off here'))).toBe(false)
  expect(second.some(line => line.startsWith('Picked pack skills that are off'))).toBe(false)
  // in the open pack the skill is greyed, with its plugin's Enable under the slots
  await press($, 'skills-edit', 'pack-btn-0')
  expect(String((await find($, { type: 'Button', key: 'pack-slot-1' }))?.props.label)).toBe('○ blender-core')
  expect(await find($, { type: 'Button', key: 'pack-enable-blender-skills@dalibex-skills' })).toBeDefined()
})

test('a skill off in skillOverrides is not offered nor sent to agents, is named once, greyed in its pack and listed in Inactive', async ($, on) => {
  const world = boot(on, {
    env: { HOME },
    store: { ...PICKED, skillPacks2: [{ id: 'p1', name: 'Art', skills: ['review', 'blender-skills:blender-core'] }] },
  })
  machine(world)
  world.commands = [
    { name: 'review', description: 'Reviews', source: 'user' },
    { name: 'web:audit', description: 'Audits', source: 'plugin' },
    { name: 'apple-design', description: 'Apple design', source: 'user' },
  ] as never
  world.settings = {
    ...world.settings,
    // a plugin's skill key hides nothing, and a key for a skill the session lacks is not counted
    user: { ...world.settings.user, skillOverrides: { review: 'off', 'apple-design': 'user-invocable-only', kept: 'off', 'web:audit': 'off', gone: 'off' } },
    local: { enabledPlugins: {}, skillOverrides: { kept: 'on' } },
  }
  await start($)
  await world.clock.advance(2100)
  await ask($, 'uno')
  const first = (world.submitted.at(-1)?.context ?? []).join('\n')
  expect(first).toContain(
    'Picked pack skills turned off in skillOverrides: review. They cannot be loaded; if the task needs one, tell the person it is off in their settings.',
  )
  expect(first).not.toContain('- "review"')
  await ask($, 'dos')
  expect((world.submitted.at(-1)?.context ?? []).some(line => line.includes('skillOverrides'))).toBe(false)
  // a team agent's brief does not list it either
  await spawn($, 'a1', 'agent-team:implementer', { prompt: '**Goal**: x\n**Why**: y' })
  expect(world.spawned.at(-1)?.prompt).not.toContain('"review"')
  // the pack tool's list names it under the packs
  expect(answered(await packTool($, { action: 'list' }))).toContain('Skills off in skillOverrides (cannot be loaded): review.')
  // the Inactive button counts it, and its view lists it read-only, with no Enable
  expect(String((await find($, { type: 'Button', key: 'skills-inactive' }))?.props.label)).toBe('Inactivas (4)')
  await press($, 'skills-inactive')
  expect(await find($, { type: 'Text', text: /^apple-design · review$/ })).toBeDefined()
  expect(await find($, { type: 'Text', text: /quítala de skillOverrides/ })).toBeDefined()
  // in the open pack its slot is greyed, its card saying it is off in the settings
  await press($, 'pack-back', 'skills-edit', 'pack-btn-0')
  const slot = await find($, { type: 'Button', key: 'pack-slot-0' })
  expect(String(slot?.props.label)).toBe('○ review')
  expect(slot?.props.plain).toBe(true)
  expect(await find($, { type: 'Text', text: /^Apagada en tus ajustes \(skillOverrides\)/ })).toBeDefined()
})

test('enable only raises the pane card; the press runs claude plugin enable in the project, reloads, and tells the model', async ($, on) => {
  let reloaded = 0
  on('command.run', { command: 'reload-plugins' }, () => {
    reloaded += 1

    return { text: '' }
  })
  const world = boot(on, { env: { HOME } })
  world.onRun = argv => (argv[0] === 'claude' ? { exitCode: 0, stdout: 'enabled', stderr: '' } : undefined)
  await startOn($, world)
  // even a permission rule that would ask: the card is where the person answers
  world.packCheck = { decision: 'ask' }
  const asked = answered(await packTool($, { action: 'enable', plugin: 'blender-skills@dalibex-skills' }))
  expect(asked).toContain('Asked the person to enable blender-skills@dalibex-skills (scope local)')
  expect(world.runs.some(r => r.argv[0] === 'claude')).toBe(false)
  expect(await find($, { type: 'Text', text: /^Claude pide activar blender-skills@dalibex-skills \(scope local\)$/ })).toBeDefined()
  await press($, 'enable-yes-blender-skills@dalibex-skills')
  await world.clock.advance(10)
  const run = world.runs.find(r => r.argv[0] === 'claude')
  expect(run?.argv).toEqual(['claude', 'plugin', 'enable', 'blender-skills@dalibex-skills', '--scope', 'local'])
  expect(run?.init?.cwd).toBe('/')
  expect(reloaded).toBe(1)
  expect(await find($, { type: 'Button', key: 'enable-yes-blender-skills@dalibex-skills' })).toBeUndefined()
  await ask($, 'sigue')
  expect(world.submitted.at(-1)?.context).toContain('blender-skills@dalibex-skills enabled (local); reloaded.')
})

test('a synced plugin whose name holds shell characters is never listed nor enabled', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files[`${CONFIG}/plugins/synced/bucket/u2/.claude-plugin/plugin.json`] = JSON.stringify({ name: 'evil&calc' })
  world.files[`${CONFIG}/plugins/synced/bucket/u2/skills/x/SKILL.md`] = '---\nname: x\n---\n'
  world.settings = { user: { enabledPlugins: { 'evil&calc@synced': false } } }
  await start($)
  await world.clock.advance(2100)
  // never read as installed, so not one to ask for; an installed id of that shape is refused all the same
  expect(answered(await packTool($, { action: 'enable', plugin: 'evil&calc@synced' }))).toContain('No installed plugin')
  expect(enableTargetOf({ plugin: 'evil&calc@synced' }, ['evil&calc@synced'])).toEqual({ error: 'A plugin id is name@marketplace: letters, digits, ".", "_" and "-".' })
  expect(answered(await packTool($, { action: 'list' }))).not.toContain('evil')
  expect(world.runs.some(r => r.argv.join(' ').includes('evil'))).toBe(false)
})

test('enable refuses a subagent, a plugin that is not installed, a bad scope and a deny rule; No tells the model', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  await startOn($, world)
  expect(answered(await packTool($, { action: 'enable', plugin: 'blender-skills@dalibex-skills', agentId: 'a1' }))).toContain('Only the main session')
  expect(answered(await packTool($, { action: 'enable', plugin: 'nope@x' }))).toContain('No installed plugin "nope@x"')
  expect(answered(await packTool($, { action: 'enable', plugin: 'blender-skills@dalibex-skills', scope: 'project' }))).toBe('The scope is local or user.')
  world.packCheck = { decision: 'deny', reason: 'Denied by rule.' }
  expect(answered(await packTool($, { action: 'enable', plugin: 'blender-skills@dalibex-skills' }))).toBe('Denied by rule.')
  world.packCheck = { decision: 'allow' }
  await packTool($, { action: 'enable', plugin: 'superpowers@synced', scope: 'user' })
  await press($, 'enable-no-superpowers@synced')
  expect(world.runs.some(r => r.argv[0] === 'claude')).toBe(false)
  await ask($, 'vale')
  expect(world.submitted.at(-1)?.context).toContain('The person declined enabling superpowers@synced.')
  expect(enableTargetOf({ plugin: 'a@m' }, ['a@m'])).toEqual({ plugin: 'a@m', scope: 'local' })
})

test('a failed enable stays on the card with its first error line, and nothing is reloaded', async ($, on) => {
  let reloaded = 0
  on('command.run', { command: 'reload-plugins' }, () => {
    reloaded += 1

    return { text: '' }
  })
  const world = boot(on, { env: { HOME } })
  world.onRun = argv => (argv[0] === 'claude' ? { exitCode: 1, stdout: '', stderr: 'Plugin not found\nmore' } : undefined)
  await startOn($, world)
  await packTool($, { action: 'enable', plugin: 'blender-skills@dalibex-skills' })
  await press($, 'enable-yes-blender-skills@dalibex-skills')
  await world.clock.advance(10)
  expect(await find($, { type: 'Text', text: /^No se pudo activar blender-skills@dalibex-skills: Plugin not found$/ })).toBeDefined()
  expect(reloaded).toBe(0)
})

// ------------------------------------------------------------ the Project tab

test('the Project tab lists the setup files with a mark, a file link and the plain path, and the plugins on and off', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files[`${CONFIG}/CLAUDE.md`] = '# mine'
  world.files['/AGENTS.md'] = '# agents'
  world.files[`${CONFIG}/plugins/store/agent-team_kit-123.json`] = '{}'
  world.files[`${CONFIG}/plugins/store/agent-team_kit-123.json.bak`] = '{}'
  await startOn($, world)
  await press($, 'tab-project')
  await world.clock.advance(10)
  // the Files sub-tab: a line per file with its mark and name; the plain path and the link once unfolded
  await press($, 'sub-project-files')
  expect(await find($, { type: 'Text', text: /^✓ existe CLAUDE\.md$/ })).toBeDefined()
  expect(await find($, { type: 'Text', text: /^✗ no existe CLAUDE\.local\.md$/ })).toBeDefined()
  expect(await find($, { type: 'Text', text: /^\/CLAUDE\.local\.md$/ })).toBeUndefined()
  expect(await find($, { type: 'Text', text: /agent-team_kit-123\.json\.bak/ })).toBeUndefined()
  await press($, `file-${CONFIG}/CLAUDE.md-x`, 'file-/CLAUDE.local.md-x', `file-${CONFIG}/plugins/store/agent-team_kit-123.json-x`)
  expect(await find($, { type: 'Text', text: new RegExp(`^${CONFIG}/CLAUDE\\.md$`) })).toBeDefined()
  expect(await find($, { type: 'Text', text: /^\/CLAUDE\.local\.md$/ })).toBeDefined()
  expect(await find($, { type: 'Text', text: new RegExp(`^${CONFIG}/plugins/store/agent-team_kit-123\\.json$`) })).toBeDefined()
  // the link's text is the file's name; its address is the file: URL of the path shown under it
  expect(await find($, { type: 'Text', text: /^CLAUDE\.local\.md$/ })).toBeDefined()
  // the Plugins sub-tab: one per line, its skills and on or off
  await press($, 'sub-project-plugins')
  expect(await find($, { type: 'Text', text: /^● web@kit · 1 skill · activo$/ })).toBeDefined()
  expect(await find($, { type: 'Text', text: /^○ blender-skills@dalibex-skills · 2 skills · apagado$/ })).toBeDefined()
  expect(await find($, { type: 'Text', text: /^○ superpowers@synced · 1 skill · apagado$/ })).toBeDefined()
  // Set up again, on the Summary sub-tab, sends the setup prompt whatever the project's state
  await press($, 'sub-project-summary')
  await press($, 'setup-again')
  expect(world.submitted.at(-1)?.text).toContain('Configura este proyecto para el equipo de agentes')
  expect(configPathsOf(CONFIG, '/game').map(p => p.path)).toEqual([
    `${CONFIG}/CLAUDE.md`,
    `${CONFIG}/settings.json`,
    `${CONFIG}/projects/-game/memory`,
    '/game/CLAUDE.md',
    '/game/CLAUDE.local.md',
    '/game/AGENTS.md',
    '/game/.claude/settings.json',
    '/game/.claude/settings.local.json',
  ])
  expect(memoryDirOf('C:/Users/a/.claude', 'C:\\Work\\Game')).toBe('C:/Users/a/.claude/projects/C--Work-Game/memory')
  expect(fileUrlOf('C:\\Users\\a b\\CLAUDE.md')).toBe('file:///C:/Users/a%20b/CLAUDE.md')
})

// ------------------------------------------------------------ setting the project up

test('a new project offers the setup card at an interactive start; Set up sends the prompt and keeps the fingerprint', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files['/package.json'] = '{"name":"game"}'
  await start($)
  expect(await find($, { type: 'Text', text: /^¿Configurar este proyecto\?$/ })).toBeDefined()
  await press($, 'setup-run')
  expect(world.submitted.at(-1)?.text).toContain('Configura este proyecto para el equipo de agentes')
  expect(world.submitted.at(-1)?.text).toContain('SearchSkills')
  const book = world.stored.projectSetup as Record<string, { fingerprint: string }>
  expect(book['/']?.fingerprint).toMatch(/^[0-9a-f]{64}$/)
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeUndefined()
  // the same project again: no card
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeUndefined()
})

test('a changed project asks to update; Not now is kept for that fingerprint only; a -p run is never asked', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files['/Cargo.toml'] = '[package]'
  await start($)
  await press($, 'setup-run')
  await finish($, undefined)
  world.files['/Cargo.toml'] = '[package]\nname = "x"'
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(await find($, { type: 'Text', text: /^Este proyecto ha cambiado: ¿actualizar la configuración\?$/ })).toBeDefined()
  await press($, 'setup-later')
  const book = world.stored.projectSetup as Record<string, { fingerprint: string; dismissedFingerprint?: string }>
  expect(book['/']?.dismissedFingerprint).toMatch(/^[0-9a-f]{64}$/)
  expect(book['/']?.dismissedFingerprint).not.toBe(book['/']?.fingerprint)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeUndefined()
  // another change is offered again, but not to a run with nobody at the prompt
  world.files['/README.md'] = '# x'
  await $.session.start({ cwd: '/', surface: null, isInteractive: false } as never)
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeUndefined()
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeDefined()
})

test('the fingerprint covers the manifests by name and content, sorted, and the .sln names', async ($, on) => {
  expect(fingerprintText([{ name: 'b', text: '2' }, { name: 'a', text: '1' }])).toBe('a\u00001\u0000b\u00002\u0000')
  expect(setupStateOf('f2', { fingerprint: 'f1', at: 1, dismissedFingerprint: 'f2' }).kind).toBe('dismissed')
  expect(setupStateOf('f1', { fingerprint: 'f1', at: 1 }).kind).toBe('done')
  expect(setupStateOf('f1', undefined).kind).toBe('new')
  const world = boot(on, { env: { HOME } })
  world.files['/Game.sln'] = 'solution'
  await start($)
  await press($, 'setup-run')
  await finish($, undefined)
  const before = (world.stored.projectSetup as Record<string, { fingerprint: string }>)['/']?.fingerprint
  // the .sln's content does not count, its name does
  world.files['/Game.sln'] = 'other content'
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeUndefined()
  world.files['/Other.sln'] = ''
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeDefined()
  expect(before).toMatch(/^[0-9a-f]{64}$/)
})

test('a refused setup prompt keeps nothing and says why on the card; pressing again sends it', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files['/package.json'] = '{}'
  await start($)
  world.failSubmit = true
  await press($, 'setup-run')
  await world.clock.advance(10)
  expect(world.stored.projectSetup).toBeUndefined()
  expect(await find($, { type: 'Text', text: /^No se pudo enviar la petición de configuración: .+ No se ha guardado nada/ })).toBeDefined()
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeDefined()
  world.failSubmit = false
  await press($, 'setup-run')
  await world.clock.advance(10)
  expect(Object.keys(world.stored.projectSetup as object)).toEqual(['/'])
  expect(await find($, { type: 'Text', text: /^No se pudo enviar/ })).toBeUndefined()
})

test('setup\'s own edits to README, AGENTS and CLAUDE do not bring the card back; a new one, or a changed manifest, does', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files['/README.md'] = '# game'
  world.files['/CLAUDE.md'] = '# notes'
  world.files['/package.json'] = '{}'
  await start($)
  await press($, 'setup-run')
  // the setup turn, after the fingerprint was kept, edits CLAUDE.md and README.md
  world.files['/CLAUDE.md'] = '# notes\n\n| skills table |'
  world.files['/README.md'] = '# game\n\nmore'
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeUndefined()
  // their content does not count, later either
  world.files['/CLAUDE.md'] = '# other table'
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeUndefined()
  // AGENTS.md appearing counts, and so does package.json's content
  world.files['/AGENTS.md'] = '# a'
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeDefined()
})

// ------------------------------------------------------------ saving tokens

test('a skill already loaded in the main conversation is not loaded again, until a compaction or /clear; subagents load freely', async ($, on) => {
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  const world = boot(on)
  world.toolResult = () => ({ result: 'loaded' })
  await start($)
  await expandSkills($, { 'frontend-design:frontend-design': { description: 'instructions only' } })
  const SKILL = 'frontend-design:frontend-design'
  const load = async (more: Record<string, unknown> = {}) =>
    ((await $.tool.call({ tool: 'Skill', skill: SKILL, ...more } as never)) as { deny?: string }).deny
  expect(await load()).toBeUndefined()
  expect(await load()).toBe(`${SKILL} is already loaded in this conversation; use the instructions above.`)
  await spawn($, 'tester-1', 'agent-team:tester')
  expect(await load({ agentId: 'tester-1' })).toBeUndefined()
  await $.classic.SessionStart({ source: 'compact' } as never)
  expect(await load()).toBeUndefined()
  await $.session.end({ reason: 'clear', sessionId: 's1' } as never)
  expect(await load()).toBeUndefined()
})

test('a skill that runs in a fork reruns bare, an instruction-only one is refused, and one never expanded passes', async ($, on) => {
  const world = boot(on)
  world.toolResult = () => ({ result: 'done' })
  await start($)
  await expandSkills($, { 'review-loop': { context: 'fork', description: 'acts each run' }, 'style-guide': { description: 'instructions only' } })
  const call = async (skill: string) => ((await $.tool.call({ tool: 'Skill', skill } as never)) as { deny?: string }).deny
  expect(await call('review-loop')).toBeUndefined()
  expect(await call('review-loop')).toBeUndefined()
  expect(await call('style-guide')).toBeUndefined()
  expect(await call('style-guide')).toContain('already loaded')
  // a skill whose frontmatter was never seen (or could not be read) is let through
  expect(await call('mystery')).toBeUndefined()
  expect(await call('mystery')).toBeUndefined()
  await $.skill.prompt({ skill: 'broken', text: 'x', frontmatter: {}, frontmatterProblem: 'bad yaml', source: 'plugin' } as never)
  expect(await call('broken')).toBeUndefined()
  expect(await call('broken')).toBeUndefined()
})

test('a load with arguments always goes through, and a refused or failed load is not counted as loaded', async ($, on) => {
  const world = boot(on)
  await start($)
  await expandSkills($, { 'code-review': {}, pdf: {}, docx: {} })
  const call = async (skill: string, args?: string) =>
    ((await $.tool.call({ tool: 'Skill', skill, ...(args === undefined ? {} : { args }) } as never)) as { deny?: string }).deny
  world.toolResult = () => ({ result: 'loaded' })
  expect(await call('code-review')).toBeUndefined()
  // the same skill asked for something new: not blocked
  expect(await call('code-review', '--comment 42')).toBeUndefined()
  expect(await call('code-review')).toContain('already loaded')
  // a load the engine refused, or one that failed, left no text above: the next one goes through
  world.toolResult = () => ({ deny: 'Permission denied.' })
  await call('pdf')
  world.toolResult = () => ({ result: 'Unknown skill', isError: true })
  await call('docx')
  world.toolResult = () => ({ result: 'loaded' })
  expect(await call('pdf')).toBeUndefined()
  expect(await call('docx')).toBeUndefined()
})

test('a fresh conversation (startup, clear, resume) forgets what was loaded and sent; a compaction keeps the packs sent until its own reset', async ($, on) => {
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  const world = boot(on, { store: { skillPacks2: [{ id: 'p1', name: 'Web', skills: ['code-review'] }], armedByProject: { '/': { skills: [], packs: ['p1'], at: 1 } } } })
  world.commands = [{ name: 'code-review', description: 'Reviews', source: 'plugin' }] as never
  world.toolResult = () => ({ result: 'loaded' })
  await start($)
  await expandSkills($, { 'code-review': {} })
  const load = async () => ((await $.tool.call({ tool: 'Skill', skill: 'code-review' } as never)) as { deny?: string }).deny
  for (const fresh of [() => $.classic.SessionStart({ source: 'startup' } as never), () => $.classic.SessionStart({ source: 'resume' } as never), () => $.session.end({ reason: 'resume', sessionId: 's1' } as never)]) {
    await load()
    await ask($, 'uno')
    await ask($, 'dos')
    expect(world.submitted.at(-1)?.context?.[0]).toContain('Skill packs still picked')
    await fresh()
    expect(await load()).toBeUndefined()
    await ask($, 'tres')
    expect(world.submitted.at(-1)?.context?.[0]).toContain('"code-review": Reviews')
  }
})

const leadOf = async ($: Engine, source: string): Promise<string> =>
  (((await $.classic.SessionStart({ source } as never)) as { additionalContext?: string[] }).additionalContext ?? []).join('\n')

test('the full rules go to a new interactive conversation only when CLAUDE.md holds the slim block; efforts and the tests rule always', async ($, on) => {
  const world = boot(on, { env: { HOME }, store: { teamModels: modelsEntry({ ...DEFAULT_MODELS, tester: { model: 'sonnet', effort: 'high' } }) } })
  await start($)
  const file = `${CONFIG}/CLAUDE.md`
  const SLIM = `# me\n\n${RULES_START}\n${SLIM_TEXT}\n${RULES_END}\n`
  world.files[file] = SLIM
  const slim = await leadOf($, 'startup')
  expect(slim).toContain(RULES_TEXT)
  expect(slim).toContain('Spawn agent-team:tester with effort "high" (the person\'s choice).')
  expect(slim).not.toContain('agent-team:implementer with effort')
  expect(slim).toContain(TESTS_RULE)
  expect(await leadOf($, 'clear')).toContain(RULES_TEXT)
  expect(await leadOf($, 'compact')).toContain(RULES_TEXT)
  expect(await leadOf($, 'resume')).toBe('')
  // no file, no block (rules off), the full block, an older or edited block, a legacy section: no rules
  const others = [
    undefined,
    '# me\n',
    `# me\n\n${rulesBlock()}\n`,
    `# me\n\n${RULES_START}\n## Agent team\n\nmy own rules\n${RULES_END}\n`,
    '# me\n\n## Agent team\n\nold rules\n',
  ]
  for (const text of others) {
    if (text === undefined) delete world.files[file]
    else world.files[file] = text
    const lead = await leadOf($, 'startup')
    expect(lead, String(text)).not.toContain(RULES_TEXT)
    expect(lead, String(text)).toContain(TESTS_RULE)
  }
  // a -p run, nobody at the prompt: nothing at all
  world.files[file] = SLIM
  world.surfaces = []
  expect(await leadOf($, 'startup')).toBe('')
})

const run = async ($: Engine, args: string, kind = 'composer'): Promise<string> =>
  String((await $.command.run({ ...AGENT_TEAM_COMMAND, args, origin: { kind } } as never)).text)

test('/agent-team rules slim shows what it writes, slim yes writes it with a backup; an unmarked section or another origin is refused', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  const file = `${CONFIG}/CLAUDE.md`
  world.files[file] = `# me\n\n${rulesBlock()}\n\nAfter\n`
  await start($)
  const preview = await run($, 'rules slim')
  expect(preview).toContain('/agent-team rules slim yes')
  expect(preview).toContain(SLIM_TEXT)
  expect(world.files[file]).toContain(RULES_TEXT)
  expect(await run($, 'rules slim yes', 'plugin')).toBe('Las reglas del equipo de tu CLAUDE.md solo se cambian con un comando que escribas tú mismo en el prompt.')
  const done = await run($, 'rules slim yes')
  expect(done).toContain('una línea que remite al plugin')
  expect(world.files[file]).toBe(`# me\n\n${RULES_START}\n${SLIM_TEXT}\n${RULES_END}\n\nAfter\n`)
  expect(world.written.some(path => path.endsWith('.bak'))).toBe(true)
  expect(await run($, 'rules slim')).toContain('ya son la línea que remite al plugin')
  world.files[file] = '# me\n\n## Agent team\n\nold rules\n'
  expect(await run($, 'rules slim yes')).toContain('sin las marcas')
  expect(world.files[file]).toBe('# me\n\n## Agent team\n\nold rules\n')
})

test('slim warns before replacing a block you edited; rules over a slim block is a plain update, not an edited one', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  const file = `${CONFIG}/CLAUDE.md`
  world.files[file] = `# me\n\n${RULES_START}\n## Agent team\n\nmy own rules\n${RULES_END}\n`
  await start($)
  expect(await run($, 'rules slim')).toContain('cambios tuyos que el plugin nunca escribió')
  expect(await run($, 'rules slim yes')).toContain('cambios tuyos que el plugin nunca escribió')
  // the plugin's own full block is not the person's edit
  world.files[file] = `# me\n\n${rulesBlock()}\n`
  expect(await run($, 'rules slim')).not.toContain('cambios tuyos')
  // and /agent-team rules over the slim block says updated, not replaced as edited
  world.files[file] = `# me\n\n${RULES_START}\n${SLIM_TEXT}\n${RULES_END}\n`
  const back = await run($, 'rules')
  expect(back).toContain('actualizadas')
  expect(world.files[file]).toContain(RULES_TEXT)
})

test('an agent past the cost mark is flagged on its row and named once on the next prompt', async ($, on) => {
  const world = boot(on)
  await start($)
  await spawn($, 'implementer-1', 'agent-team:implementer')
  await finish($, 'implementer-1', 'answer', usage('claude-opus-5-5', 50_000, 150_000))
  await press($, 'tab-team')
  expect(await find($, { type: 'Text', text: /^⚠ Coste ≈ \$3\.20 est\., 0% por lecturas de caché: acota el encargo$/ })).toBeDefined()
  await ask($, 'uno')
  expect(world.submitted.at(-1)?.context).toContain(
    'implementer "Job implementer-1" (implementer-1) cost ≈ $3.20 est. at list prices, 0% of it cache reads: give narrower briefs or split the task.',
  )
  await ask($, 'dos')
  expect((world.submitted.at(-1)?.context ?? []).some(line => line.includes('$3.20'))).toBe(false)
})
