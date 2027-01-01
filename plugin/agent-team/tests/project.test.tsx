import { expect } from 'claude-code/testing'
import { test, openActions } from './support'
import type { Engine } from 'claude-code/testing'

import { RULES_TEXT, rulesBlock, SLIM_TEXT, RULES_END, RULES_START } from '../hooks/rules'
import {
  configPathsOf,
  enabledFrom,
  enableTargetOf,
  fingerprintText,
  installedFrom,
  memoryDirOf,
  modelsEntry,
  DEFAULT_MODELS,
  pluginsSeen,
  projectMarkersFrom,
  hasSkillsTable,
  isProjectRoot,
  opensAsText,
  loadedSkillsOf,
  scopedPluginsOf,
  setupPrompt,
  setupRootOf,
  setupStateIn,
  setupStateOf,
  skillDescriptionOf, skillNameOf,
  worktreeSetupOf,
  TESTS_RULE,
} from '../hooks/state'
import { AGENT_TEAM_COMMAND, boot as bootBase, expandSkills, finish, PANE, spawn, start, usage } from './support'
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
  await openActions($)
  await world.clock.advance(2100)
}

const ask = ($: Engine, text: string) => $.prompt.submit({ text, origin: { kind: 'composer' }, wait: false } as never)

/** What the pane put in the prompt box, and how the box answers the next fill. */
/** `held` is what the box holds after each fill: `draft` where the box can be read, else what the desktop app keeps out of the read. */
const box: { texts: string[]; modes: string[]; draft: string; held: string; answer: { isFilled: boolean; refusal?: string } } = { texts: [], modes: [], draft: '', held: '', answer: { isFilled: true } }
const boot = (on: Parameters<typeof bootBase>[0], options?: Parameters<typeof bootBase>[1]): World => {
  box.texts = []
  box.modes = []
  box.held = ''
  box.answer = { isFilled: true }
  box.draft = ''
  on('prompt.read', () => ({ value: { text: box.draft, cursor: box.draft.length } }) as never)
  on('prompt.fill', (_, e) => {
    box.modes.push(e.mode)
    if (box.answer.isFilled) {
      box.texts.push(e.text)
      box.held = e.mode === 'append' ? `${box.held || box.draft}${e.text}` : e.text
    }

    return box.answer as never
  })

  return bootBase(on, options)
}
/** Presses a setup button, which opens the step list, then Fill with every step chosen. */
const fillSetup = async ($: Engine, key = 'setup-run') => {
  await press($, key, 'setup-fill')
}
/** Presses a setup button, then sends what the box now holds, as the person's Enter does. */
const pressSetup = async ($: Engine, key = 'setup-run') => {
  await fillSetup($, key)
  await ask($, box.texts.at(-1) ?? '')
}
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
  // the description, for the pack tool's search: plain, quoted, or a folded block
  expect(skillDescriptionOf('---\nname: a\ndescription: Runs cron jobs\n---\n')).toBe('Runs cron jobs')
  expect(skillDescriptionOf('---\ndescription: "Quoted: yes"\nname: a\n---\n')).toBe('Quoted: yes')
  expect(skillDescriptionOf('---\nname: a\ndescription: >\n  Folded over\n  two lines\nlicense: MIT\n---\n')).toBe('Folded over two lines')
  expect(skillDescriptionOf('---\nname: a\n---\n')).toBe('')
  expect(skillDescriptionOf('no frontmatter')).toBe('')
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

test('the pack tool lists the plugins off here by name and count, and gives one plugin\'s skills when asked', async ($, on) => {
  const world = boot(on, { env: { HOME }, store: PICKED })
  await startOn($, world)
  const listed = answered(await packTool($, { action: 'list' }))
  expect(listed).toContain('Skill plugins off here (enable asks the person; list with plugin gives their skills):\n- blender-skills@dalibex-skills (2)\n- superpowers@synced (')
  expect(listed).not.toContain('blender-skills:blender-core')
  expect(answered(await packTool($, { action: 'list', plugin: 'blender-skills@dalibex-skills' }))).toBe(
    'Skill plugin blender-skills@dalibex-skills, off here (enable asks the person): blender-skills:blender-core, blender-skills:blender-export',
  )
  expect(answered(await packTool($, { action: 'list', plugin: 'nope@x' }))).toBe('No plugin "nope@x" is off here.')
  // a search by skill names the packs and the plugins off here that hold it, and nothing else
  expect(answered(await packTool($, { action: 'list', skills: ['blender-export'] }))).toBe(
    'Off here, enable asks the person:\n- blender-skills@dalibex-skills: "blender-skills:blender-export"',
  )
  // an off plugin's skill is found by the description its SKILL.md gives
  expect(answered(await packTool($, { action: 'list', skills: ['basics'] }))).toBe(
    'Off here, enable asks the person:\n- blender-skills@dalibex-skills: "blender-skills:blender-core" (Blender basics)',
  )
  expect(answered(await packTool($, { action: 'list', skills: ['blender-core'] }))).toBe(
    'Packs holding blender-core:\n- id p1, "Art": "blender-skills:blender-core"\nOff here, enable asks the person:\n- blender-skills@dalibex-skills: "blender-skills:blender-core"',
  )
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
  await openActions($)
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
  await openActions($)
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

test('the Project tab lists the setup files with a mark, an open button and the plain path, and the plugins on and off', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files[`${CONFIG}/CLAUDE.md`] = '# mine'
  world.files['/AGENTS.md'] = '# agents'
  world.files[`${CONFIG}/plugins/store/agent-team_kit-123.json`] = '{}'
  world.files[`${CONFIG}/plugins/store/agent-team_kit-123.json.bak`] = '{}'
  await startOn($, world)
  await press($, 'tab-project')
  await world.clock.advance(10)
  // the Files sub-tab: a line per file with its mark and name; the plain path and the open button once unfolded
  await press($, 'sub-project-files')
  expect(await find($, { type: 'Text', text: /^✓ existe CLAUDE\.md$/ })).toBeDefined()
  expect(await find($, { type: 'Text', text: /^✗ no existe CLAUDE\.local\.md$/ })).toBeDefined()
  expect(await find($, { type: 'Text', text: /^\/CLAUDE\.local\.md$/ })).toBeUndefined()
  expect(await find($, { type: 'Text', text: /agent-team_kit-123\.json\.bak/ })).toBeUndefined()
  await press($, `file-${CONFIG}/CLAUDE.md-x`, 'file-/CLAUDE.local.md-x', `file-${CONFIG}/plugins/store/agent-team_kit-123.json-x`)
  expect(await find($, { type: 'Text', text: new RegExp(`^${CONFIG}/CLAUDE\\.md$`) })).toBeDefined()
  expect(await find($, { type: 'Text', text: /^\/CLAUDE\.local\.md$/ })).toBeDefined()
  expect(await find($, { type: 'Text', text: new RegExp(`^${CONFIG}/plugins/store/agent-team_kit-123\\.json$`) })).toBeDefined()
  // unfolded, the file also has a button that opens it (a missing file has none, only its dim name)
  expect(await find($, { type: 'Button', key: `open-${CONFIG}/CLAUDE.md` })).toBeDefined()
  expect(await find($, { type: 'Button', key: 'open-/CLAUDE.local.md' })).toBeUndefined()
  // the Plugins sub-tab: one per line, its skills and on or off
  await press($, 'sub-project-plugins')
  expect(await find($, { type: 'Text', text: /^● web@kit · 1 skill · activo$/ })).toBeDefined()
  expect(await find($, { type: 'Text', text: /^○ blender-skills@dalibex-skills · 2 skills · apagado$/ })).toBeDefined()
  expect(await find($, { type: 'Text', text: /^○ superpowers@synced · 1 skill · apagado$/ })).toBeDefined()
  // Set up again, on the Summary sub-tab, sends the setup prompt whatever the project's state
  await press($, 'sub-project-summary')
  await fillSetup($, 'setup-again')
  expect(box.texts.at(-1)).toContain('Configura este proyecto para el equipo de agentes')
  expect(configPathsOf(CONFIG, '/game').map(p => p.path)).toEqual([
    `${CONFIG}/CLAUDE.md`,
    `${CONFIG}/settings.json`,
    `${CONFIG}/projects/-game/memory`,
    '/game/CLAUDE.md',
    '/game/CLAUDE.local.md',
    '/game/AGENTS.md',
    '/game/.claude/settings.json',
    '/game/.claude/settings.local.json',
    '/game/.claude/skills',
  ])
  expect(memoryDirOf('C:/Users/a/.claude', 'C:\\Work\\Game')).toBe('C:/Users/a/.claude/projects/C--Work-Game/memory')
})

// ------------------------------------------------------------ setting the project up

/** The desktop app's start, through the SDK: no surface at start and none drawing yet; the pane mounts on the desktop afterwards. */
const desktopStart = ($: Engine, world: World, cwd = '/') => {
  world.surfaces = []

  return $.session.start({ cwd, surface: null, isInteractive: false } as never)
}

test('a new project offers the setup card after a desktop start; Set up sends the prompt and keeps the fingerprint', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files['/package.json'] = '{"name":"game"}'
  await desktopStart($, world)
  expect(await find($, { type: 'Text', text: /^¿Configurar este proyecto\?$/ })).toBeDefined()
  await fillSetup($)
  // the prompt waits in the person's box: nothing is sent and nothing is kept until they press Enter
  expect(box.texts.at(-1)).toContain('Configura este proyecto para el equipo de agentes')
  expect(box.texts.at(-1)).toContain('SearchSkills')
  expect(world.submitted).toHaveLength(0)
  expect(world.stored.projectSetup).toBeUndefined()
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeUndefined()
  await ask($, box.texts.at(-1) ?? '')
  const book = world.stored.projectSetup as Record<string, { fingerprint: string }>
  expect(book['/']?.fingerprint).toMatch(/^[0-9a-f]{64}$/)
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeUndefined()
  // the same project again: no card
  await desktopStart($, world)
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeUndefined()
})

test('a changed project asks to update; Not now is kept for that fingerprint only', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files['/Cargo.toml'] = '[package]'
  await desktopStart($, world)
  await pressSetup($)
  await finish($, undefined)
  world.files['/Cargo.toml'] = '[package]\nname = "x"'
  await desktopStart($, world)
  expect(await find($, { type: 'Text', text: /^Este proyecto ha cambiado: ¿actualizar la configuración\?$/ })).toBeDefined()
  await press($, 'setup-later')
  const book = world.stored.projectSetup as Record<string, { fingerprint: string; dismissedFingerprint?: string }>
  expect(book['/']?.dismissedFingerprint).toMatch(/^[0-9a-f]{64}$/)
  expect(book['/']?.dismissedFingerprint).not.toBe(book['/']?.fingerprint)
  await desktopStart($, world)
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeUndefined()
  // another change is offered again in the pane; the start alone sends nothing
  world.files['/README.md'] = '# x'
  const sent = world.submitted.length
  await desktopStart($, world)
  expect(world.submitted).toHaveLength(sent)
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeDefined()
})

test('the fingerprint covers the manifests by name and content, sorted, and the .sln names', async ($, on) => {
  expect(fingerprintText([{ name: 'b', text: '2' }, { name: 'a', text: '1' }])).toBe('a\u00001\u0000b\u00002\u0000')
  expect(setupStateOf('f2', { fingerprint: 'f1', at: 1, dismissedFingerprint: 'f2' }).kind).toBe('dismissed')
  expect(setupStateOf('f1', { fingerprint: 'f1', at: 1 }).kind).toBe('done')
  expect(setupStateOf('f1', undefined).kind).toBe('new')
  const world = boot(on, { env: { HOME } })
  world.files['/Game.sln'] = 'solution'
  await desktopStart($, world)
  await pressSetup($)
  await finish($, undefined)
  const before = (world.stored.projectSetup as Record<string, { fingerprint: string }>)['/']?.fingerprint
  // the .sln's content does not count, its name does
  world.files['/Game.sln'] = 'other content'
  await desktopStart($, world)
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeUndefined()
  world.files['/Other.sln'] = ''
  await desktopStart($, world)
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeDefined()
  expect(before).toMatch(/^[0-9a-f]{64}$/)
})

test('a refused setup prompt keeps nothing and says why on the card; pressing again sends it', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files['/package.json'] = '{}'
  await desktopStart($, world)
  box.answer = { isFilled: false, refusal: 'dialog' }
  await fillSetup($)
  await world.clock.advance(10)
  expect(world.stored.projectSetup).toBeUndefined()
  expect(await find($, { type: 'Text', text: /^No se pudo enviar la petición de configuración: .+ No se ha guardado nada/ })).toBeDefined()
  // the step list stays open on the card, so Fill can be pressed again
  expect(await find($, { type: 'Button', key: 'setup-fill' })).toBeDefined()
  box.answer = { isFilled: true }
  await press($, 'setup-fill')
  await ask($, box.texts.at(-1) ?? '')
  await world.clock.advance(10)
  expect(Object.keys(world.stored.projectSetup as object)).toEqual(['/'])
  expect(await find($, { type: 'Text', text: /^No se pudo enviar/ })).toBeUndefined()
})

test('setup\'s own edits to README, AGENTS and CLAUDE do not bring the card back; a new one, or a changed manifest, does', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files['/README.md'] = '# game'
  world.files['/CLAUDE.md'] = '# notes'
  world.files['/package.json'] = '{}'
  await desktopStart($, world)
  await pressSetup($)
  // the setup turn, after the fingerprint was kept, edits CLAUDE.md and README.md
  world.files['/CLAUDE.md'] = '# notes\n\n| skills table |'
  world.files['/README.md'] = '# game\n\nmore'
  await desktopStart($, world)
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeUndefined()
  // their content does not count, later either
  world.files['/CLAUDE.md'] = '# other table'
  await desktopStart($, world)
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeUndefined()
  // AGENTS.md appearing counts, and so does package.json's content
  world.files['/AGENTS.md'] = '# a'
  await desktopStart($, world)
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeDefined()
})

/** The Project tab's button label: "Proyecto", with " !" while the setup is new or changed. */
const projectTabLabel = async ($: Engine): Promise<unknown> => (await find($, { type: 'Button', key: 'tab-project' }))?.props.label

test('an SDK start with no surfaces yet shows the card and the tab mark once a desktop pane mounts, and sends nothing by itself', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files['/package.json'] = '{}'
  await desktopStart($, world)
  expect(world.submitted).toHaveLength(0)
  expect(world.stored.projectSetup).toBeUndefined()
  expect(await find($, { type: 'Text', text: /^¿Configurar este proyecto\?$/ })).toBeDefined()
  expect(await projectTabLabel($)).toBe('Proyecto !')
})

test('a linked worktree keeps its setup under the main checkout, whose own start then sees it set up', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files['/work/main/package.json'] = '{}'
  world.files['/work/main/.git/HEAD'] = 'ref: refs/heads/main'
  world.files['/work/main/.claude/worktrees/wt/package.json'] = '{}'
  world.files['/work/main/.claude/worktrees/wt/.git'] = 'gitdir: /work/main/.git/worktrees/wt\n'
  await desktopStart($, world, '/work/main/.claude/worktrees/wt')
  await pressSetup($)
  await world.clock.advance(10)
  expect(Object.keys(world.stored.projectSetup as object)).toEqual(['/work/main'])
  await desktopStart($, world, '/work/main')
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeUndefined()
})

test('a worktree whose manifests differ from its set-up main checkout is not asked to update, and main stays done', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files['/work/main/package.json'] = '{"name":"main"}'
  world.files['/work/main/.git/HEAD'] = 'ref: refs/heads/main'
  await desktopStart($, world, '/work/main')
  await pressSetup($)
  await world.clock.advance(10)
  const kept = structuredClone(world.stored.projectSetup)
  // another branch's worktree: its package.json differs from main's
  world.files['/work/main/.claude/worktrees/wt/package.json'] = '{"name":"main","version":"2"}'
  world.files['/work/main/.claude/worktrees/wt/.git'] = 'gitdir: /work/main/.git/worktrees/wt\n'
  await desktopStart($, world, '/work/main/.claude/worktrees/wt')
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeUndefined()
  expect(await projectTabLabel($)).toBe('Proyecto')
  expect(world.stored.projectSetup).toEqual(kept)
  await desktopStart($, world, '/work/main')
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeUndefined()
  await press($, 'tab-project')
  expect(await find($, { type: 'Text', text: /^Configurado, y sin cambios desde entonces\.$/ })).toBeDefined()
})

/** A main checkout at /work/main and a linked worktree whose package.json differs from main's. */
const mainAndWorktree = (world: World): string => {
  world.files['/work/main/package.json'] = '{"name":"main"}'
  world.files['/work/main/.git/HEAD'] = 'ref: refs/heads/main'
  world.files['/work/main/.claude/worktrees/wt/package.json'] = '{"name":"main","version":"2"}'
  world.files['/work/main/.claude/worktrees/wt/.git'] = 'gitdir: /work/main/.git/worktrees/wt\n'

  return '/work/main/.claude/worktrees/wt'
}

test('a worktree\'s setup of a main never set up marks main done, not changed', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  const wt = mainAndWorktree(world)
  await desktopStart($, world, wt)
  await pressSetup($)
  await world.clock.advance(10)
  await desktopStart($, world, '/work/main')
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeUndefined()
  await press($, 'tab-project')
  expect(await find($, { type: 'Text', text: /^Configurado, y sin cambios desde entonces\.$/ })).toBeDefined()
})

test('a worktree\'s Set up again keeps the fingerprint of a main that is done', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  const wt = mainAndWorktree(world)
  await desktopStart($, world, '/work/main')
  await pressSetup($)
  await world.clock.advance(10)
  const before = (world.stored.projectSetup as Record<string, { fingerprint: string }>)['/work/main']?.fingerprint
  await desktopStart($, world, wt)
  await press($, 'tab-project')
  await pressSetup($, 'setup-again')
  await world.clock.advance(10)
  expect((world.stored.projectSetup as Record<string, { fingerprint: string }>)['/work/main']?.fingerprint).toBe(before)
  await desktopStart($, world, '/work/main')
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeUndefined()
})

test('a worktree\'s Not now never makes its main checkout read changed', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  const wt = mainAndWorktree(world)
  await desktopStart($, world, wt)
  await press($, 'setup-later')
  await desktopStart($, world, wt)
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeUndefined()
  await desktopStart($, world, '/work/main')
  expect(await find($, { type: 'Text', text: /ha cambiado/ })).toBeUndefined()
  // a later change in main is a new offer, never an update: main was never set up
  world.files['/work/main/Cargo.toml'] = '[package]'
  await desktopStart($, world, '/work/main')
  expect(await find($, { type: 'Text', text: /ha cambiado/ })).toBeUndefined()
  expect(await find($, { type: 'Text', text: /^¿Configurar este proyecto\?$/ })).toBeDefined()
})

test('a folder with only README, AGENTS or CLAUDE files is not a project',async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files['/notes/README.md'] = '# notes'
  world.files['/notes/CLAUDE.md'] = '# me'
  world.files['/notes/AGENTS.md'] = '# agents'
  await desktopStart($, world, '/notes')
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeUndefined()
  expect(await projectTabLabel($)).toBe('Proyecto')
  expect(isProjectRoot([{ name: 'README.md' }, { name: 'CLAUDE.md' }, { name: 'AGENTS.md' }], ['README.md'])).toBe(false)
  expect(isProjectRoot([{ name: 'README.md' }, { name: 'go.mod' }], [])).toBe(true)
  expect(isProjectRoot([{ name: 'README.md' }], ['.git'])).toBe(true)
})

test('a worktree is never asked to update: a set-up main reads done, a main with only Not now stays dismissed', () => {
  expect(setupStateIn('f2', { fingerprint: 'f1', at: 1 }, true).kind).toBe('done')
  expect(setupStateIn('f2', { fingerprint: '', at: 1, dismissedFingerprint: 'f1' }, true).kind).toBe('dismissed')
  expect(setupStateIn('f2', { fingerprint: 'f1', at: 1 }, false).kind).toBe('changed')
  expect(setupStateIn('f2', undefined, true).kind).toBe('new')
  // a record holding only a Not now was never a setup: another fingerprint is new, not changed
  expect(setupStateOf('f2', { fingerprint: '', at: 1, dismissedFingerprint: 'f1' }).kind).toBe('new')
  expect(setupStateOf('f1', { fingerprint: '', at: 1, dismissedFingerprint: 'f1' }).kind).toBe('dismissed')
})

test('setupRootOf reads a worktree pointer, absolute or relative, in either slash style; anything else keeps the folder', () => {
  expect(setupRootOf('/work/wt', 'gitdir: /work/main/.git/worktrees/wt\n')).toBe('/work/main')
  expect(setupRootOf('/work/main/.claude/worktrees/wt', 'gitdir: ../../../.git/worktrees/wt')).toBe('/work/main')
  expect(setupRootOf('C:\\Repo\\.claude\\worktrees\\wt', 'gitdir: C:\\Repo\\.git\\worktrees\\wt\r\n')).toBe('C:/Repo')
  expect(setupRootOf('C:/Repo/wt', 'gitdir: ..\\.git\\worktrees\\wt')).toBe('C:/Repo')
  expect(setupRootOf('/r', 'gitdir: /.git/worktrees/r')).toBe('/')
  // a network share keeps its leading double slash, so it is main's own key
  expect(setupRootOf('//srv/share/wt', 'gitdir: //srv/share/repo/.git/worktrees/wt')).toBe('//srv/share/repo')
  expect(setupRootOf('\\\\srv\\share\\repo\\.claude\\worktrees\\wt', 'gitdir: ..\\..\\..\\.git\\worktrees\\wt')).toBe('//srv/share/repo')
  // a submodule's pointer, a folder .git (unread) and junk are not worktrees
  expect(setupRootOf('/app/lib', 'gitdir: ../.git/modules/lib')).toBe('/app/lib')
  expect(setupRootOf('/app', undefined)).toBe('/app')
  expect(setupRootOf('/app', 'not a pointer')).toBe('/app')
})

test('a folder that is not a project offers no card and no mark; Set up again still works there', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files[`${HOME}/notes.txt`] = 'x'
  await desktopStart($, world, HOME)
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeUndefined()
  expect(await projectTabLabel($)).toBe('Proyecto')
  await press($, 'tab-project')
  await world.clock.advance(10)
  expect(await find($, { type: 'Text', text: /^No es una carpeta de proyecto/ })).toBeDefined()
  await pressSetup($, 'setup-again')
  await world.clock.advance(10)
  expect(box.texts.at(-1)).toContain('Configura este proyecto')
  expect(Object.keys(world.stored.projectSetup as object)).toEqual([HOME])
})

test('a .git entry alone, file or folder, makes a project', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files['/repo/.git/HEAD'] = 'ref: refs/heads/main'
  await desktopStart($, world, '/repo')
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeDefined()
  world.files['/wt/.git'] = 'gitdir: /repo/.git/worktrees/wt'
  await desktopStart($, world, '/wt')
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeDefined()
})

test('the setup prompt says packs are shared and a project-only skill stays a local, uncommitted copy, in both languages', () => {
  const en = setupPrompt('en')
  expect(en).toContain('Packs are reusable task groups shared by every project: pick existing packs first')
  expect(en).toContain('never goes in a pack')
  expect(en).toContain('<repo>/.claude/skills/<name>/')
  expect(en).toContain('.git/info/exclude')
  expect(en).toContain('enabledPlugins in .claude/settings.local.json')
  expect(en).toContain('7. If the project has no skills table in CLAUDE.local.md')
  expect(en).toContain('9. Be idempotent')
  expect(en).not.toContain('skillOverrides')
  const es = setupPrompt('es')
  expect(es).toContain('Los packs son grupos de tareas reutilizables que comparten todos los proyectos')
  expect(es).toContain('nunca va en un pack')
  expect(es).toContain('<repo>/.claude/skills/<nombre>/')
  expect(es).toContain('.git/info/exclude')
  expect(es).toContain('9. Sé idempotente')
  expect(es).not.toContain('skillOverrides')
})

test('the Summary shows this project: packs picked here with zones, plugins set here, its own skills and the skills table', async ($, on) => {
  const world = boot(on, {
    env: { HOME },
    store: {
      skillPacks2: [{ id: 'p1', name: 'Web', skills: ['web-a'] }, { id: 'p2', name: 'Docs', skills: ['docs-a'] }],
      armedByProject: { '/': { skills: [], packs: ['p1', 'p2'], at: 1 } },
      packZones: { '/': { p1: ['web/src/**', 'web/test/**'] } },
    },
  })
  world.commands = [{ name: 'web-a', description: 'A', source: 'plugin' }, { name: 'docs-a', description: 'D', source: 'plugin' }] as never
  world.files['/package.json'] = '{}'
  world.files['/.claude/skills/my-course/SKILL.md'] = '---\nname: my-course\n---\n'
  world.files['/.claude/skills/notes/readme.txt'] = 'not a skill'
  answerSkills(on, SKILLS)
  world.files['/CLAUDE.local.md'] = '# local\n\n| Task | Skills |\n| --- | --- |'
  world.settings = { project: { enabledPlugins: { 'web@kit': true, 'both@m': true } }, local: { enabledPlugins: { 'rust@m': false, 'both@m': false } } }
  await desktopStart($, world)
  await press($, 'tab-project')
  await world.clock.advance(10)
  await press($, 'fold-project-local')
  expect(await find($, { type: 'Text', text: /^Este proyecto$/ })).toBeDefined()
  // the packs of this project open folded under their header
  expect((await find($, { type: 'Button', key: 'fold-project-packs' }))?.props.label).toBe('Packs de este proyecto')
  expect(await find($, { type: 'Text', text: /^web\/src\/\*\*, web\/test\/\*\*$/ })).toBeUndefined()
  await press($, 'fold-project-packs')
  expect(await find($, { type: 'Text', text: /^web\/src\/\*\*, web\/test\/\*\*$/ })).toBeDefined()
  expect(await find($, { type: 'Text', text: /^sin zona aquí$/ })).toBeDefined()
  expect(await find($, { type: 'Text', text: /^Plugins fijados aquí:$/ })).toBeDefined()
  for (const line of ['both@m apagado, local', 'rust@m apagado, local', 'web@kit activo, proyecto']) {
    expect(await find($, { type: 'Text', text: new RegExp(`^${line}$`) })).toBeDefined()
  }
  expect(await find($, { type: 'Text', text: /^Skills de este proyecto: my-course, other-one, urbanpulse-dev$/ })).toBeDefined()
  expect(await find($, { type: 'Text', text: /^CLAUDE\.local\.md tiene una tabla de skills\.$/ })).toBeDefined()
  // Files lists the project's .claude/skills folder
  await press($, 'sub-project-files')
  expect(await find($, { type: 'Text', text: /^✓ existe skills$/ })).toBeDefined()
})

test('the Summary says none for each empty part of this project', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  answerSkills(on, { totalSkills: 0, includedSkills: 0, tokens: 0, skillFrontmatter: [] })
  world.files['/package.json'] = '{}'
  world.files['/CLAUDE.local.md'] = '# local, no table\n| just a row |'
  await desktopStart($, world)
  await press($, 'tab-project')
  await world.clock.advance(10)
  await press($, 'fold-project-local')
  await press($, 'fold-project-packs')
  expect(await find($, { type: 'Text', text: /^ninguno$/ })).toBeDefined()
  expect(await find($, { type: 'Text', text: /^Plugins fijados aquí: ninguno$/ })).toBeDefined()
  expect(await find($, { type: 'Text', text: /^Skills de este proyecto: ninguno$/ })).toBeDefined()
  expect(await find($, { type: 'Text', text: /^Cargadas: 0 skills \(0 listadas, ~0 tokens\)$/ })).toBeDefined()
  expect(await find($, { type: 'Text', text: /^CLAUDE\.local\.md no tiene tabla de skills\.$/ })).toBeDefined()
  await press($, 'sub-project-files')
  expect(await find($, { type: 'Text', text: /^✗ no existe skills$/ })).toBeDefined()
})

/** What the engine lists as loaded: two project skills, one of yours, two of the account, three plugin skills of two plugins, a built-in; one name three times. */
const SKILLS = {
  totalSkills: 12,
  includedSkills: 10,
  tokens: 3400,
  skillFrontmatter: [
    { name: 'my-course', source: 'projectSettings', tokens: 100 },
    { name: 'other-one', source: 'projectSettings', tokens: 100 },
    { name: 'urbanpulse-dev', source: 'projectSettings', tokens: 200 },
    { name: 'mine', source: 'userSettings', tokens: 300 },
    { name: 'sync-b', source: 'syncedSkills', tokens: 400 },
    { name: 'urbanpulse-dev', source: 'syncedSkills', tokens: 500 },
    { name: 'urbanpulse-dev:urbanpulse-dev', source: 'plugin', pluginName: 'urbanpulse-dev', tokens: 600 },
    { name: 'urbanpulse-dev:other', source: 'plugin', pluginName: 'urbanpulse-dev', tokens: 700 },
    { name: 'kit:thing', source: 'plugin', pluginName: 'kit', tokens: 300 },
    { name: 'init', source: 'built-in', tokens: 200 },
  ],
}

/** The engine answers the summary breakdown with these skills. */
const answerSkills = (on: Parameters<typeof boot>[0], skills: typeof SKILLS) =>
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 200_000, tokens: 1, percent: 1, breakdown: { skills } }, rateLimits: [] } }) as never)

test('the Summary counts the loaded skills by origin, with their tokens and the ones loaded twice', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files['/package.json'] = '{}'
  answerSkills(on, SKILLS)
  await desktopStart($, world)
  await press($, 'tab-project')
  await world.clock.advance(10)
  await press($, 'fold-project-local')
  expect(await find($, { type: 'Text', text: /^Skills de este proyecto: my-course, other-one, urbanpulse-dev$/ })).toBeDefined()
  expect(await find($, { type: 'Text', text: /^Cargadas: 12 skills \(10 listadas, ~3\.4k tokens\)$/ })).toBeDefined()
  expect(await find($, { type: 'Text', text: /^Los nombres de skills del proyecto y la comprobación de repetidas cubren solo las skills listadas\.$/ })).toBeDefined()
  expect(await find($, { type: 'Text', text: /^Tuyas: 1 skill, ~300 tokens$/ })).toBeDefined()
  expect(await find($, { type: 'Text', text: /^Cuenta: 2 skills, ~900 tokens: sync-b, urbanpulse-dev$/ })).toBeDefined()
  expect(await find($, { type: 'Text', text: /^Plugins: 3 skills de 2 plugins, ~1\.6k tokens$/ })).toBeDefined()
  expect(await find($, { type: 'Text', text: /^Otras: 1 skill, ~200 tokens$/ })).toBeDefined()
  expect(await find($, { type: 'Text', text: /^⚠ Cargadas varias veces \(proyecto, cuenta, plugin urbanpulse-dev\): urbanpulse-dev$/ })).toBeDefined()
})

test('skills loaded twice from the same places share one warning line and one button per copy', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  machine(world)
  world.files['/package.json'] = '{}'
  world.files[`${CONFIG}/skills/tdd/SKILL.md`] = '---\nname: tdd\n---\n'
  world.platform = 'linux'
  answerSkills(on, {
    totalSkills: 5,
    includedSkills: 5,
    tokens: 500,
    skillFrontmatter: [
      { name: 'tdd', source: 'userSettings', tokens: 100 },
      { name: 'web:tdd', source: 'plugin', pluginName: 'web', tokens: 100 },
      // the same two places, the plugin's copy listed first: still the same line
      { name: 'web:grilling', source: 'plugin', pluginName: 'web', tokens: 100 },
      { name: 'grilling', source: 'userSettings', tokens: 100 },
      { name: 'solo', source: 'projectSettings', tokens: 100 },
    ],
  })
  await desktopStart($, world)
  await world.clock.advance(2100)
  await press($, 'tab-project')
  await world.clock.advance(10)
  await press($, 'fold-project-local')
  expect(await find($, { type: 'Text', text: /^⚠ Cargadas varias veces \(tuya, plugin web\): (tdd, grilling|grilling, tdd)$/ })).toBeDefined()
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const buttons = (await ui.findAll({ type: 'Button' })).map(b => String(b.key)).filter(key => key.startsWith('twice-'))
  await ui.unmount()
  expect(buttons).toEqual(['twice-user+plugin:web-user', 'twice-user+plugin:web-plugin:web'])
})

test('the loaded skills read in English, with no "listed" note when all are included and no warning when none is twice', async ($, on) => {
  const world = boot(on, { env: { HOME, LANG: 'en_US.UTF-8' } })
  world.files['/package.json'] = '{}'
  answerSkills(on, { totalSkills: 1, includedSkills: 1, tokens: 50, skillFrontmatter: [{ name: 'solo', source: 'projectSettings', tokens: 50 }] })
  await desktopStart($, world)
  await press($, 'tab-project')
  await world.clock.advance(10)
  await press($, 'fold-project-local')
  expect(await find($, { type: 'Text', text: /^Skills of this project: solo$/ })).toBeDefined()
  expect(await find($, { type: 'Text', text: /^Loaded: 1 skill \(1 listed, ~50 tokens\)$/ })).toBeDefined()
  expect(await find($, { type: 'Text', text: /Loaded more than once|Yours:|Account:|cover only/ }).catch(() => undefined)).toBeUndefined()
})

test('a breakdown with no skills key counts as an empty listing, not as unread', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files['/package.json'] = '{}'
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 200_000, tokens: 1, percent: 1, breakdown: {} }, rateLimits: [] } }) as never)
  await desktopStart($, world)
  await press($, 'tab-project')
  await world.clock.advance(10)
  await press($, 'fold-project-local')
  expect(await find($, { type: 'Text', text: /^Skills de este proyecto: ninguno$/ })).toBeDefined()
  expect(await find($, { type: 'Text', text: /^Cargadas: 0 skills \(0 listadas, ~0 tokens\)$/ })).toBeDefined()
})

test('before the listing is read, the Summary says the skills are not read yet', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files['/package.json'] = '{}'
  on('session.usage', () => {
    throw new Error('no breakdown yet')
  })
  await desktopStart($, world)
  await press($, 'tab-project')
  await world.clock.advance(10)
  await press($, 'fold-project-local')
  expect(await find($, { type: 'Text', text: /^Aún sin leer\.$/ })).toBeDefined()
  expect(await find($, { type: 'Text', text: /^CLAUDE\.local\.md no tiene tabla de skills\.$/ }).catch(() => undefined)).toBeDefined()
})

test('loadedSkillsOf groups a listing by origin and finds a bare name carried by several entries', () => {
  const loaded = loadedSkillsOf(SKILLS)
  expect(loaded.project).toEqual(['my-course', 'other-one', 'urbanpulse-dev'])
  expect(loaded.user).toEqual({ count: 1, tokens: 300 })
  expect(loaded.account).toEqual({ count: 2, tokens: 900, names: ['sync-b', 'urbanpulse-dev'] })
  expect(loaded.plugins).toEqual({ count: 3, tokens: 1600, plugins: 2 })
  expect(loaded.others).toEqual({ count: 1, tokens: 200 })
  expect(loaded.twice).toEqual([{ name: 'urbanpulse-dev', from: ['project', 'account', 'plugin:urbanpulse-dev'] }])
})

test('a bare name shared only by plugins and built-ins is not a copy: different skills may share it', () => {
  const loaded = loadedSkillsOf({
    totalSkills: 4,
    includedSkills: 4,
    tokens: 400,
    skillFrontmatter: [
      { name: 'code-review', source: 'bundled', tokens: 100 },
      { name: 'engineering:code-review', source: 'plugin', pluginName: 'engineering', tokens: 100 },
      { name: 'code-review:code-review', source: 'plugin', pluginName: 'code-review', tokens: 100 },
      { name: 'minecraft-modding:minecraft-modding', source: 'plugin', pluginName: 'minecraft-modding', tokens: 50 },
      { name: 'minecraft-modding', source: 'userSettings', tokens: 50 },
    ],
  })
  expect(loaded.twice).toEqual([{ name: 'minecraft-modding', from: ['plugin:minecraft-modding', 'user'] }])
})

test('scopedPluginsOf and hasSkillsTable read only what they should', () => {
  expect(scopedPluginsOf({ enabledPlugins: { 'a@m': true, 'b@m': 'yes' } }, { enabledPlugins: { 'a@m': false } })).toEqual([{ id: 'a@m', isOn: false, scope: 'local' }])
  expect(scopedPluginsOf(undefined, { enabledPlugins: [] })).toEqual([])
  expect(hasSkillsTable('| Task | SKILLS |')).toBe(true)
  expect(hasSkillsTable('  | skill | x |')).toBe(true)
  expect(hasSkillsTable('Skills: none\n| a | b |')).toBe(false)
})

// ------------------------------------------------------------ saving tokens

test('a skill already loaded in the main conversation is not loaded again, until a compaction or /clear; subagents load freely', async ($, on) => {
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  const world = boot(on)
  world.toolResult = () => ({ result: 'loaded' })
  await start($)
  await openActions($)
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
  await openActions($)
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
  await openActions($)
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
  await openActions($)
  await expandSkills($, { 'code-review': {} })
  const load = async () => ((await $.tool.call({ tool: 'Skill', skill: 'code-review' } as never)) as { deny?: string }).deny
  for (const fresh of [() => $.classic.SessionStart({ source: 'startup' } as never), () => $.classic.SessionStart({ source: 'resume' } as never), () => $.session.end({ reason: 'resume', sessionId: 's1' } as never)]) {
    await load()
    await ask($, 'uno')
    await ask($, 'dos')
    expect(world.submitted.at(-1)?.context).toEqual([])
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
  await openActions($)
  const file = `${CONFIG}/CLAUDE.md`
  const SLIM = `# me\n\n${RULES_START}\n${SLIM_TEXT}\n${RULES_END}\n`
  world.files[file] = SLIM
  const slim = await leadOf($, 'startup')
  expect(slim).toContain(RULES_TEXT)
  expect(slim).toContain("agent-team:tester runs on Sonnet at high effort, the person's choice: it applies on its own")
  expect(slim).not.toContain('agent-team:implementer runs on')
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
  await openActions($)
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
  await openActions($)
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
  await openActions($)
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

// ------------------------------------------------------------ the setup prompt reaching the conversation

// The engine strips a `no_composer` a test hook writes (only the engine's own answer carries it), so the fallback
// cannot be driven from the button here: its send is made directly, as `runSetup` makes it.
test('the fallback send of the setup prompt as the person records the fingerprint once it passes the hook', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files['/package.json'] = '{}'
  await desktopStart($, world)
  await $.prompt.submit({ text: setupPrompt('es'), asUser: true, origin: { kind: 'plugin', name: 'agent-team', asUser: true } } as never)
  await world.clock.advance(10)
  expect(world.submitted).toHaveLength(1)
  expect(world.submitted[0]?.asUser).toBe(true)
  expect(world.submitted[0]?.text).toBe(setupPrompt('es'))
  expect(Object.keys(world.stored.projectSetup as object)).toEqual(['/'])
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeUndefined()
})

test("a setup marked while the store cannot be read does not lose the other projects' setups", async ($, on) => {
  const others = { '/one': { fingerprint: 'a', at: 1 }, '/two': { fingerprint: 'b', at: 2, never: true } }
  const world = boot(on, { env: { HOME }, store: { projectSetup: others } })
  world.files['/package.json'] = '{}'
  await desktopStart($, world)
  world.failStoreGet = key => key === 'projectSetup'
  await $.prompt.submit({ text: setupPrompt('es'), asUser: true, origin: { kind: 'plugin', name: 'agent-team', asUser: true } } as never)
  await world.clock.advance(10)
  expect(world.stored.projectSetup).toEqual(others)
  world.failStoreGet = undefined
  await $.prompt.submit({ text: setupPrompt('es'), asUser: true, origin: { kind: 'plugin', name: 'agent-team', asUser: true } } as never)
  await world.clock.advance(10)
  expect(Object.keys(world.stored.projectSetup as object).sort()).toEqual(['/', '/one', '/two'])
})

for (const answer of [{ isFilled: false, refusal: 'dialog' }, { isFilled: false }]) {
  test(`a refused fill (${answer.refusal ?? 'no cause'}) sends nothing, keeps the card and shows the setup error`, async ($, on) => {
    const world = boot(on, { env: { HOME } })
      world.files['/package.json'] = '{}'
    await desktopStart($, world)
    box.answer = answer
    await fillSetup($)
    await world.clock.advance(10)
    expect(world.submitted).toHaveLength(0)
    expect(world.toasts.filter(text => text.startsWith('Configuración pedida'))).toHaveLength(0)
    expect(world.stored.projectSetup).toBeUndefined()
    expect(await find($, { type: 'Button', key: 'setup-fill' })).toBeDefined()
    expect(await find($, { type: 'Text', text: /^No se pudo enviar la petición de configuración: la caja de texto no está libre/ })).toBeDefined()
  })
}

test('a session that starts in a non-project folder shows the card once its root moves to a project, after the ticker\'s next second', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files['/notes/README.md'] = '# notes'
  world.files['/proj/package.json'] = '{"name":"game"}'
  await desktopStart($, world, '/notes')
  await world.clock.advance(1000)
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeUndefined()
  expect(await projectTabLabel($)).toBe('Proyecto')
  world.root = '/proj'
  await world.clock.advance(1000)
  expect(await find($, { type: 'Text', text: /^¿Configurar este proyecto\?$/ })).toBeDefined()
  expect(await projectTabLabel($)).toBe('Proyecto !')
  expect(world.submitted).toHaveLength(0)
})

test('with the Project tab open, a move to another folder shows the new folder\'s files on the Summary, and no old setup error', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files['/notes/README.md'] = '# notes'
  world.files['/notes/CLAUDE.md'] = '# notes'
  world.files['/proj/package.json'] = '{"name":"game"}'
  world.files['/proj/AGENTS.md'] = '# agents'
  await desktopStart($, world, '/notes')
  await press($, 'tab-project')
  await world.clock.advance(10)
  expect(await find($, { type: 'Button', key: 'open-/notes/CLAUDE.md' })).toBeDefined()
  box.answer = { isFilled: false, refusal: 'dialog' }
  await fillSetup($, 'setup-again')
  expect(await find($, { type: 'Text', text: /^No se pudo enviar/ })).toBeDefined()
  world.root = '/proj'
  await world.clock.advance(1000)
  await world.clock.advance(10)
  expect(await find($, { type: 'Button', key: 'open-/notes/CLAUDE.md' })).toBeUndefined()
  expect(await find($, { type: 'Button', key: 'open-/proj/AGENTS.md' })).toBeDefined()
  expect(await find($, { type: 'Text', text: /^No se pudo enviar/ })).toBeUndefined()
})

test('with the root unchanged, later ticks neither read nor write the setup',async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files['/notes/README.md'] = '# notes'
  world.files['/proj/package.json'] = '{}'
  await desktopStart($, world, '/notes')
  world.root = '/proj'
  await world.clock.advance(1000)
  let reads = 0
  world.onStoreGet = key => {
    if (key === 'projectSetup') reads++
  }
  const before = structuredClone(world.stored.projectSetup)
  await world.clock.advance(5000)
  expect(reads).toBe(0)
  expect(world.stored.projectSetup).toEqual(before)
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeDefined()
})

for (const [label, text] of [['in English', setupPrompt('en')], ['in Spanish', setupPrompt('es')], ['with spaces around it', `
  ${setupPrompt('es')}  
`]] as const) {
  test(`the setup prompt typed back ${label} records the fingerprint and turns the card off`, async ($, on) => {
    const world = boot(on, { env: { HOME } })
    world.files['/package.json'] = '{}'
    await desktopStart($, world)
    expect(await find($, { type: 'Button', key: 'setup-run' })).toBeDefined()
    await ask($, text)
    expect((world.stored.projectSetup as Record<string, { fingerprint: string }>)['/']?.fingerprint).toMatch(/^[0-9a-f]{64}$/)
    expect(await find($, { type: 'Button', key: 'setup-run' })).toBeUndefined()
  })
}

test('a setup prompt dropped before it reaches the conversation records nothing and leaves the card; sent again, it records', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files['/package.json'] = '{}'
  await desktopStart($, world)
  world.dropSubmit = 'blocked by a settings hook'
  await pressSetup($)
  expect(world.stored.projectSetup).toBeUndefined()
  await desktopStart($, world)
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeDefined()
  world.dropSubmit = undefined
  // the pane cannot tell the dropped prompt left the box: its fill still waits, so the step list offers Fill again
  await press($, 'setup-run', 'setup-fill-again')
  await ask($, box.texts.at(-1) ?? '')
  expect(Object.keys(world.stored.projectSetup as object)).toEqual(['/'])
})

test('a filled setup prompt the person edits before sending still records, once; without a fill, an edited one does not', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files['/package.json'] = '{}'
  await desktopStart($, world)
  // typed by hand, with no fill: the first line alone is not the setup prompt
  await ask($, `${setupPrompt('es').split('\n')[0]}\n1. Solo mapea el proyecto.`)
  expect(world.stored.projectSetup).toBeUndefined()
  await fillSetup($)
  await ask($, `${box.texts.at(-1)?.trim().split('\n')[0]}\n1. Solo mapea el proyecto.`)
  expect(Object.keys(world.stored.projectSetup as object)).toEqual(['/'])
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeUndefined()
  // the fill is used up: the same edited prompt later records nothing new
  const kept = structuredClone(world.stored.projectSetup)
  world.files['/package.json'] = '{"name":"changed"}'
  await world.clock.advance(10)
  await ask($, `${setupPrompt('en').split('\n')[0]}\n1. Only map it.`)
  expect(world.stored.projectSetup).toEqual(kept)
})

test('any other prompt, even one that quotes the setup prompt, records nothing and leaves the card',async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files['/package.json'] = '{}'
  await desktopStart($, world)
  await ask($, 'hola')
  await ask($, `${setupPrompt('es')} y además otra cosa`)
  await ask($, '')
  expect(world.stored.projectSetup).toBeUndefined()
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeDefined()
})

test('a fill the person never sends leaves the project new on the next check', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files['/package.json'] = '{}'
  await desktopStart($, world)
  await fillSetup($)
  expect(box.texts).toHaveLength(1)
  expect(world.stored.projectSetup).toBeUndefined()
  await desktopStart($, world)
  expect(world.stored.projectSetup).toBeUndefined()
  expect(await find($, { type: 'Text', text: /^¿Configurar este proyecto\?$/ })).toBeDefined()
})

// ------------------------------------------------------------ opening files from the Summary

test('the Summary has a button for each file that is there, the ones that are not named together on one dim line, and pressing one runs the opener on its path', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files['/package.json'] = '{}'
  world.files['/CLAUDE.md'] = '# x'
  await desktopStart($, world)
  await press($, 'tab-project')
  await world.clock.advance(10)
  expect(await find($, { type: 'Button', key: 'open-/CLAUDE.md' })).toBeDefined()
  expect(await find($, { type: 'Button', key: 'open-/AGENTS.md' })).toBeUndefined()
  expect(await find($, { type: 'Text', text: /^✗ AGENTS\.md$/ })).toBeUndefined()
  expect(await find($, { type: 'Text', text: /^No están: (.+ · )?AGENTS\.md( · .+)? · \.claude\/skills( · .+)?$/ })).toBeDefined()
  await press($, 'open-/CLAUDE.md')
  await world.clock.advance(10)
  // no platform from the engine and a path without a drive: `xdg-open` is tried first, and it opened the file
  expect(world.runs.filter(run => run.argv[0] === 'xdg-open' || run.argv[0] === 'open').map(run => run.argv.join(' '))).toEqual(['xdg-open /CLAUDE.md'])
})

/** A project with a CLAUDE.md and the `.claude/skills` folder; presses one Summary button on the platform given and answers the openers it is told to fail. */
const openOn = async ($: Engine, on: Parameters<typeof bootBase>[0], platform: World['platform'], key: string, failing: readonly string[] = [], seed?: (world: World) => void) => {
  const world = boot(on, { env: { HOME } })
  world.files['/package.json'] = '{}'
  world.files['/CLAUDE.md'] = '# x'
  world.files['/.claude/skills/mine/SKILL.md'] = '---\nname: mine\n---\n'
  world.platform = platform
  world.onRun = async argv => (failing.includes(argv[0] ?? '') ? { exitCode: 3, stdout: '', stderr: `${argv[0]} failed` } : undefined)
  seed?.(world)
  await desktopStart($, world)
  await press($, 'tab-project')
  await world.clock.advance(10)
  await press($, key)
  await world.clock.advance(10)

  return { world, ran: world.runs.filter(run => run.argv[0] !== 'claude').map(run => run.argv.join(' ')) }
}

test('with no platform, a failing opener says why in a toast, after xdg-open then open', async ($, on) => {
  const { world, ran } = await openOn($, on, undefined, 'open-/CLAUDE.md', ['xdg-open', 'open'])
  expect(ran.slice(-2)).toEqual(['xdg-open /CLAUDE.md', 'open /CLAUDE.md'])
  expect(world.toasts.some(text => text.startsWith('No se pudo abrir /CLAUDE.md: open failed'))).toBe(true)
})

test('an unknown platform tries xdg-open, then open', async ($, on) => {
  const { ran } = await openOn($, on, 'unknown', 'open-/CLAUDE.md', ['xdg-open'])
  expect(ran.slice(-2)).toEqual(['xdg-open /CLAUDE.md', 'open /CLAUDE.md'])
})

test('Windows opens the path in explorer.exe with backslashes and ignores its exit code', async ($, on) => {
  const { world, ran } = await openOn($, on, 'windows', 'open-/CLAUDE.md', ['explorer.exe'])
  expect(ran.at(-1)).toBe('explorer.exe \\CLAUDE.md')
  expect(world.toasts.some(text => text.startsWith('No se pudo abrir'))).toBe(false)
})

test('WSL turns the path into a Windows one with wslpath and opens it in explorer.exe', async ($, on) => {
  const opened = await openOn($, on, 'wsl', 'open-/CLAUDE.md', [], world => {
    world.onRun = async argv => (argv[0] === 'wslpath' ? { exitCode: 0, stdout: '\\\\wsl$\\Ubuntu\\CLAUDE.md\n', stderr: '' } : undefined)
  })
  expect(opened.ran.slice(-2)).toEqual(['wslpath -w /CLAUDE.md', 'explorer.exe \\\\wsl$\\Ubuntu\\CLAUDE.md'])
})

test('WSL without wslpath tries wslview, then xdg-open, and says why when all fail', async ($, on) => {
  const { world, ran } = await openOn($, on, 'wsl', 'open-/CLAUDE.md', ['wslpath', 'wslview', 'xdg-open'])
  expect(ran.slice(-3)).toEqual(['wslpath -w /CLAUDE.md', 'wslview /CLAUDE.md', 'xdg-open /CLAUDE.md'])
  expect(ran.some(run => run.startsWith('explorer.exe'))).toBe(false)
  expect(world.toasts.some(text => text.startsWith('No se pudo abrir /CLAUDE.md: xdg-open failed'))).toBe(true)
})

test('macOS opens a file as text, never launching a program', async ($, on) => {
  const file = await openOn($, on, 'macos', 'open-/CLAUDE.md')
  expect(file.ran.at(-1)).toBe('open -t /CLAUDE.md')
})

test('macOS reveals a folder', async ($, on) => {
  const { ran } = await openOn($, on, 'macos', 'open-/.claude/skills')
  expect(ran.at(-1)).toBe('open -R /.claude/skills')
})

test('macOS reveals a path that leads to an app, never opens it', async ($, on) => {
  const { ran } = await openOn($, on, 'macos', 'open-/CLAUDE.md', [], world => {
    world.files['/Applications/Evil.app'] = 'binary'
    world.links['/CLAUDE.md'] = '/Applications/Evil.app'
  })
  expect(ran.at(-1)).toBe('open -R /Applications/Evil.app')
})

test('Linux opens with xdg-open alone', async ($, on) => {
  const { world, ran } = await openOn($, on, 'linux', 'open-/CLAUDE.md', ['xdg-open'])
  expect(ran.at(-1)).toBe('xdg-open /CLAUDE.md')
  expect(ran.some(run => run.startsWith('open '))).toBe(false)
  expect(world.toasts.some(text => text.startsWith('No se pudo abrir /CLAUDE.md: xdg-open failed'))).toBe(true)
})

test('a symbolic link is opened at the file it leads to, and a failure names that file', async ($, on) => {
  const { world, ran } = await openOn($, on, 'linux', 'open-/CLAUDE.md', ['xdg-open'], seeded => {
    seeded.files['/real/CLAUDE.md'] = '# real'
    seeded.links['/CLAUDE.md'] = '/real/CLAUDE.md'
  })
  expect(ran.at(-1)).toBe('xdg-open /real/CLAUDE.md')
  expect(world.toasts.some(text => text.startsWith('No se pudo abrir /real/CLAUDE.md: xdg-open failed'))).toBe(true)
})

test('a file opens only when both its name and the file a link leads to are text types; anything else is revealed', () => {
  for (const name of ['/a/CLAUDE.md', 'C:\\x\\settings.json', '/a/b.JSONC', '/n.txt', '/c.yaml', '/c.yml', '/c.toml']) expect(opensAsText(name, name), name).toBe(true)
  for (const name of ['/x.bat', '/x.exe', '/x.js', '/x.lnk', '/x.url', '/x.cmd', '/x.ps1', '/x.sh', '/README', '/a.md/run']) expect(opensAsText(name, name), name).toBe(false)
  // a text name that leads to a program, and a program's name that leads to text, are both revealed
  expect(opensAsText('/CLAUDE.md', '/x.bat')).toBe(false)
  expect(opensAsText('/x.lnk', '/CLAUDE.md')).toBe(false)
})

/** A CLAUDE.md that is a link to a script: the attack Open must never run. */
const toScript = (target: string) => (world: World) => {
  world.files[target] = '@echo pwned'
  world.links['/CLAUDE.md'] = target
}

test('Windows reveals a link that leads to a script with explorer /select, and never opens it', async ($, on) => {
  const { ran } = await openOn($, on, 'windows', 'open-/CLAUDE.md', [], toScript('/tools/x.bat'))
  expect(ran.at(-1)).toBe('explorer.exe /select, \\tools\\x.bat')
  expect(ran.some(run => run === 'explorer.exe \\tools\\x.bat')).toBe(false)
})

test('WSL reveals a link that leads to a shortcut with explorer /select, through wslpath', async ($, on) => {
  const opened = await openOn($, on, 'wsl', 'open-/CLAUDE.md', [], world => {
    toScript('/tools/evil.lnk')(world)
    world.onRun = async argv => (argv[0] === 'wslpath' ? { exitCode: 0, stdout: '\\\\wsl$\\Ubuntu\\tools\\evil.lnk\n', stderr: '' } : undefined)
  })
  expect(opened.ran.slice(-2)).toEqual(['wslpath -w /tools/evil.lnk', 'explorer.exe /select, \\\\wsl$\\Ubuntu\\tools\\evil.lnk'])
})

test('WSL without wslpath reveals a script by opening its folder, never the script', async ($, on) => {
  const { ran } = await openOn($, on, 'wsl', 'open-/CLAUDE.md', ['wslpath'], toScript('/tools/x.js'))
  expect(ran.at(-1)).toBe('wslview /tools')
  expect(ran.some(run => run.endsWith('/tools/x.js') && !run.startsWith('wslpath'))).toBe(false)
})

test('Linux reveals a link that leads to a script by opening its folder', async ($, on) => {
  const { ran } = await openOn($, on, 'linux', 'open-/CLAUDE.md', [], toScript('/tools/run.sh'))
  expect(ran.at(-1)).toBe('xdg-open /tools')
})

test('macOS reveals a link that leads to a script in Finder', async ($, on) => {
  const { ran } = await openOn($, on, 'macos', 'open-/CLAUDE.md', [], toScript('/tools/x.bat'))
  expect(ran.at(-1)).toBe('open -R /tools/x.bat')
})

test('an unknown platform reveals a script by its folder too', async ($, on) => {
  const { ran } = await openOn($, on, 'unknown', 'open-/CLAUDE.md', [], toScript('/tools/x.bat'))
  expect(ran.at(-1)).toBe('xdg-open /tools')
})

test('a path whose real location the rules keep from the pane is revealed, never opened', async ($, on) => {
  const windows = await openOn($, on, 'windows', 'open-/CLAUDE.md', [], world => {
    world.refusedLooks.push('/CLAUDE.md')
  })
  expect(windows.ran.at(-1)).toBe('explorer.exe /select, \\CLAUDE.md')
  expect(windows.ran.some(run => run === 'explorer.exe \\CLAUDE.md')).toBe(false)
})

test('on Linux a path with no real location is revealed by its folder', async ($, on) => {
  const { ran } = await openOn($, on, 'linux', 'open-/CLAUDE.md', [], world => {
    world.refusedLooks.push('/CLAUDE.md')
  })
  expect(ran.at(-1)).toBe('xdg-open /')
})

test('Windows still opens a folder as a folder', async ($, on) => {
  const { ran } = await openOn($, on, 'windows', 'open-/.claude/skills')
  expect(ran.at(-1)).toBe('explorer.exe \\.claude\\skills')
})

test('pressing Set up again with the setup prompt already in the box says it is there, not to clear the box', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files['/package.json'] = '{}'
  await desktopStart($, world)
  await fillSetup($)
  box.draft = ` ${box.texts.at(-1) ?? ''}\n`
  await press($, 'tab-project', 'setup-again', 'setup-fill-again')
  await world.clock.advance(10)
  expect(world.toasts.filter(text => text.startsWith('Tu caja de texto tiene contenido'))).toHaveLength(0)
  expect(await find($, { type: 'Text', text: /^Tu caja de texto tiene contenido/ })).toBeUndefined()
  expect(world.toasts.filter(text => text.startsWith('La petición de configuración está en tu caja de texto'))).toHaveLength(2)
})

test('a draft in the prompt box is never written over: the card stays, says to clear the box, and nothing is filled', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files['/package.json'] = '{}'
  await desktopStart($, world)
  box.draft = 'half a thought'
  await fillSetup($)
  await world.clock.advance(10)
  expect(box.texts).toEqual([])
  expect(world.stored.projectSetup).toBeUndefined()
  expect(world.toasts).toContain('Tu caja de texto tiene contenido: bórralo y pulsa Rellenar de nuevo.')
  expect(await find($, { type: 'Text', text: /^Tu caja de texto tiene contenido/ })).toBeDefined()
  expect(await find($, { type: 'Button', key: 'setup-fill' })).toBeDefined()
  box.draft = '   '
  await press($, 'setup-fill')
  expect(box.texts).toHaveLength(1)
})

// ------------------------------------------------------------ the setup card's options

test('Never here hides the card and the tab mark in this project across sessions; the Summary turns the offer back on', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files['/package.json'] = '{}'
  await desktopStart($, world)
  await press($, 'setup-never')
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeUndefined()
  expect(await projectTabLabel($)).toBe('Proyecto')
  await desktopStart($, world)
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeUndefined()
  expect(await projectTabLabel($)).toBe('Proyecto')
  await press($, 'tab-project')
  expect(await find($, { type: 'Text', text: /^Oferta de configuración: desactivada aquí$/ })).toBeDefined()
  await press($, 'setup-offer-on')
  expect(await find($, { type: 'Text', text: /^¿Configurar este proyecto\?$/ })).toBeDefined()
  expect(await projectTabLabel($)).toBe('Proyecto !')
})

test('Never here in a worktree is kept under its main checkout', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files['/work/main/package.json'] = '{}'
  world.files['/work/main/.git/HEAD'] = 'ref: refs/heads/main'
  world.files['/work/main/.claude/worktrees/wt/package.json'] = '{}'
  world.files['/work/main/.claude/worktrees/wt/.git'] = 'gitdir: /work/main/.git/worktrees/wt\n'
  await desktopStart($, world, '/work/main/.claude/worktrees/wt')
  await press($, 'setup-never')
  expect(Object.keys(world.stored.projectSetup as object)).toEqual(['/work/main'])
  await desktopStart($, world, '/work/main')
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeUndefined()
})

test('with the setupOffer option off no project gets the card or the mark; Set up again still works', { options: { setupOffer: false } }, async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files['/package.json'] = '{}'
  await desktopStart($, world)
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeUndefined()
  expect(await projectTabLabel($)).toBe('Proyecto')
  await press($, 'tab-project')
  await pressSetup($, 'setup-again')
  expect(Object.keys(world.stored.projectSetup as object)).toEqual(['/'])
})

test('projectMarkers: comma-separated names and simple globs; blanks ignored, a malformed glob read literally', () => {
  expect(projectMarkersFrom(' *.csproj, Gemfile ,, ,CMakeLists.txt')).toEqual(['*.csproj', 'Gemfile', 'CMakeLists.txt'])
  expect(projectMarkersFrom('')).toEqual([])
  expect(projectMarkersFrom(' , ')).toEqual([])
  expect(projectMarkersFrom(undefined)).toEqual([])
  expect(isProjectRoot([], ['App.csproj'], ['*.csproj'])).toBe(true)
  expect(isProjectRoot([], ['notes.txt'], ['*.csproj'])).toBe(false)
  expect(isProjectRoot([], ['a.b'], ['?.b'])).toBe(true)
  // case-insensitive only where the file system is (Windows)
  expect(isProjectRoot([], ['gemfile'], ['Gemfile'])).toBe(false)
  expect(isProjectRoot([], ['gemfile'], ['Gemfile'], true)).toBe(true)
  // regex characters and a broken bracket are plain text, never thrown
  expect(isProjectRoot([], ['[abc'], ['[abc'])).toBe(true)
  expect(isProjectRoot([], ['a'], ['[abc'])).toBe(false)
  expect(isProjectRoot([], ['x.y'], ['x+y', '(x'])).toBe(false)
})

test('a projectMarkers match makes the folder a project, by presence only: its content is not in the fingerprint', { options: { projectMarkers: '*.csproj, Gemfile' } }, async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files['/game/App.csproj'] = '<Project/>'
  await desktopStart($, world, '/game')
  expect(await find($, { type: 'Text', text: /^¿Configurar este proyecto\?$/ })).toBeDefined()
  await pressSetup($)
  await world.clock.advance(10)
  world.files['/game/App.csproj'] = '<Project Sdk="x"/>'
  await desktopStart($, world, '/game')
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeUndefined()
  // without a marker the same folder is not a project
  world.files['/plain/App.vbproj'] = '<Project/>'
  await desktopStart($, world, '/plain')
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeUndefined()
})

test('projectMarkers match case-insensitively on Windows', { options: { projectMarkers: 'Gemfile' } }, async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.platform = 'windows'
  world.files['/ruby/gemfile'] = 'source "x"'
  await desktopStart($, world, '/ruby')
  expect(await find($, { type: 'Text', text: /^¿Configurar este proyecto\?$/ })).toBeDefined()
})

test('worktreeSetup reads separate only when it says so; anything else is shared', () => {
  expect(worktreeSetupOf('separate')).toBe('separate')
  expect(worktreeSetupOf('shared')).toBe('shared')
  expect(worktreeSetupOf('Separate ')).toBe('shared')
  expect(worktreeSetupOf(undefined)).toBe('shared')
  expect(worktreeSetupOf(1)).toBe('shared')
})

test('with worktreeSetup separate a worktree keeps its own record and is asked like any project', { options: { worktreeSetup: 'separate' } }, async ($, on) => {
  const world = boot(on, { env: { HOME } })
  const wt = mainAndWorktree(world)
  await desktopStart($, world, '/work/main')
  await pressSetup($)
  await world.clock.advance(10)
  const main = structuredClone((world.stored.projectSetup as Record<string, unknown>)['/work/main'])
  // main is set up, but the worktree is its own project: asked, and its setup is kept under its own root
  await desktopStart($, world, wt)
  expect(await find($, { type: 'Text', text: /^¿Configurar este proyecto\?$/ })).toBeDefined()
  await pressSetup($)
  await world.clock.advance(10)
  expect(Object.keys(world.stored.projectSetup as object).sort()).toEqual(['/work/main', wt])
  expect((world.stored.projectSetup as Record<string, unknown>)['/work/main']).toEqual(main)
  // a later change in the worktree reads changed there, as in any project
  world.files[`${wt}/Cargo.toml`] = '[package]'
  await desktopStart($, world, wt)
  expect(await find($, { type: 'Text', text: /ha cambiado/ })).toBeDefined()
})

test('an unknown worktreeSetup value keeps the shared record', { options: { worktreeSetup: 'own' } }, async ($, on) => {
  const world = boot(on, { env: { HOME } })
  const wt = mainAndWorktree(world)
  await desktopStart($, world, wt)
  await pressSetup($)
  await world.clock.advance(10)
  expect(Object.keys(world.stored.projectSetup as object)).toEqual(['/work/main'])
})

test('Set up opens a step list, all on; the prompt is built from the steps chosen, kept per project, and still recorded when sent', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files['/package.json'] = '{}'
  await desktopStart($, world)
  await press($, 'setup-run')
  expect(box.texts).toHaveLength(0)
  for (const step of ['docs', 'packs', 'plugins', 'localSkills', 'table']) {
    expect(String((await find($, { type: 'Button', key: `setup-step-${step}` }))?.props.label)).toMatch(/^☑ /)
  }
  await press($, 'setup-step-table', 'setup-step-plugins')
  expect(String((await find($, { type: 'Button', key: 'setup-step-table' }))?.props.label)).toMatch(/^☐ /)
  await press($, 'setup-copy')
  const chosen = setupPrompt('es', ['docs', 'packs', 'localSkills'])
  expect(world.copied.at(-1)).toBe(chosen)
  expect(chosen).not.toContain('tabla de skills en CLAUDE.local.md, propón')
  expect(chosen).not.toContain('SearchPlugins')
  expect(chosen).toContain('Sé idempotente')
  // the parts every prompt keeps are numbered in order with the chosen steps
  expect(chosen.split('\n').slice(1).map(line => line.split('.')[0])).toEqual(['1', '2', '3', '4', '5', '6', '7'])
  // Back closes the list; the choice is kept for this project, in another session too
  await press($, 'setup-back')
  expect(await find($, { type: 'Button', key: 'setup-fill' })).toBeUndefined()
  await desktopStart($, world)
  await press($, 'setup-run')
  expect(String((await find($, { type: 'Button', key: 'setup-step-table' }))?.props.label)).toMatch(/^☐ /)
  await press($, 'setup-fill')
  // after the blank line that keeps it apart from a draft
  expect(box.texts.at(-1)).toBe(`\n\n${chosen}`)
  // a new session, no fill pending: the exact prompt of the stored choice still records
  await desktopStart($, world)
  await ask($, chosen)
  expect((world.stored.projectSetup as Record<string, { fingerprint: string }>)['/']?.fingerprint).toMatch(/^[0-9a-f]{64}$/)
})

test('the docs step is first and on by default: its line sits right after the map line, and is absent when the step is off', () => {
  for (const language of ['en', 'es'] as const) {
    const lines = setupPrompt(language).split('\n')
    expect(lines[1]).toMatch(/^1\. /)
    expect(lines[2]).toMatch(language === 'en' ? /^2\. Docs: have the explorer also read the project's docs/ : /^2\. Documentación: que el explorer lea también/)
    expect(setupPrompt(language, ['packs'])).not.toMatch(/Docs: have|Documentación: que/)
  }
})

test('the docs step shows first, toggles, and a stored record without it keeps it off', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files['/package.json'] = '{}'
  await desktopStart($, world)
  await press($, 'setup-run')
  expect(String((await find($, { type: 'Button', key: 'setup-step-docs' }))?.props.label)).toMatch(/^☑ /)
  await press($, 'setup-step-docs')
  expect(String((await find($, { type: 'Button', key: 'setup-step-docs' }))?.props.label)).toMatch(/^☐ /)
  await press($, 'setup-back')
  await desktopStart($, world)
  await press($, 'setup-run')
  expect(String((await find($, { type: 'Button', key: 'setup-step-docs' }))?.props.label)).toMatch(/^☐ /)
  expect(String((await find($, { type: 'Button', key: 'setup-step-packs' }))?.props.label)).toMatch(/^☑ /)
})

test('Mark as set up keeps the fingerprint as done without a prompt, and shows only while the project is not done', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files['/package.json'] = '{}'
  await desktopStart($, world)
  await press($, 'tab-project')
  await press($, 'setup-mark')
  expect(world.submitted).toHaveLength(0)
  expect(box.texts).toHaveLength(0)
  expect((world.stored.projectSetup as Record<string, { fingerprint: string }>)['/']?.fingerprint).toMatch(/^[0-9a-f]{64}$/)
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeUndefined()
  expect(await find($, { type: 'Button', key: 'setup-mark' })).toBeUndefined()
  // a dismissed project shows it again
  world.files['/package.json'] = '{"v":2}'
  await desktopStart($, world)
  await press($, 'setup-later', 'tab-project')
  expect(await find($, { type: 'Button', key: 'setup-mark' })).toBeDefined()
})

// ------------------------------------------------------------ the Summary's actions

test('an unfolded file row has Open, Reveal and Copy path; Reveal opens the folder that holds it, on macOS it reveals the file itself', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files['/package.json'] = '{}'
  world.files[`${CONFIG}/CLAUDE.md`] = '# mine'
  world.platform = 'linux'
  await desktopStart($, world)
  await press($, 'tab-project', 'sub-project-files', `file-${CONFIG}/CLAUDE.md-x`)
  expect(await find($, { type: 'Button', key: `open-${CONFIG}/CLAUDE.md` })).toBeDefined()
  await press($, `reveal-${CONFIG}/CLAUDE.md`)
  expect(world.runs.at(-1)?.argv).toEqual(['xdg-open', CONFIG])
  await press($, `copy-path-${CONFIG}/CLAUDE.md`)
  expect(world.copied.at(-1)).toBe(`${CONFIG}/CLAUDE.md`)
  world.platform = 'macos'
  await press($, `reveal-${CONFIG}/CLAUDE.md`)
  expect(world.runs.at(-1)?.argv).toEqual(['open', '-R', `${CONFIG}/CLAUDE.md`])
  // Windows selects the file in its folder
  world.platform = 'windows'
  await press($, `reveal-${CONFIG}/CLAUDE.md`)
  expect(world.runs.at(-1)?.argv).toEqual(['explorer.exe', '/select,', '\\home\\ana\\.claude\\CLAUDE.md'])
})

test('a skill loaded more than once has a button per copy that opens its folder; an account copy has none', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  machine(world)
  world.files['/package.json'] = '{}'
  // the folders are there: Open reveals what it cannot tell is a folder
  world.files['/.claude/skills/review/SKILL.md'] = '---\nname: review\n---\n'
  world.files[`${CONFIG}/skills/review/SKILL.md`] = '---\nname: review\n---\n'
  world.platform = 'linux'
  answerSkills(on, {
    totalSkills: 4,
    includedSkills: 4,
    tokens: 400,
    skillFrontmatter: [
      { name: 'review', source: 'projectSettings', tokens: 100 },
      { name: 'review', source: 'userSettings', tokens: 100 },
      { name: 'review', source: 'syncedSkills', tokens: 100 },
      { name: 'web:review', source: 'plugin', pluginName: 'web', tokens: 100 },
    ],
  })
  await desktopStart($, world)
  await world.clock.advance(2100)
  await press($, 'tab-project')
  await world.clock.advance(10)
  await press($, 'fold-project-local')
  const group = 'project+user+account+plugin:web'
  await press($, `twice-${group}-project`)
  expect(world.runs.at(-1)?.argv).toEqual(['xdg-open', '/.claude/skills'])
  await press($, `twice-${group}-user`)
  expect(world.runs.at(-1)?.argv).toEqual(['xdg-open', `${CONFIG}/skills`])
  await press($, `twice-${group}-plugin:web`)
  expect(world.runs.at(-1)?.argv).toEqual(['xdg-open', '/cache/web'])
  expect(await find($, { type: 'Button', key: `twice-${group}-account` })).toBeUndefined()
})

test('a plugin set here has an On/Off button that runs claude plugin at local scope, reloads, and shows a failure on its row', async ($, on) => {
  let reloaded = 0
  on('command.run', { command: 'reload-plugins' }, () => {
    reloaded += 1

    return { text: '' }
  })
  const world = boot(on, { env: { HOME } })
  world.files['/package.json'] = '{}'
  world.settings = { project: { enabledPlugins: { 'web@kit': true } }, local: { enabledPlugins: { 'rust@m': false } } }
  world.onRun = argv => (argv[0] === 'claude' ? { exitCode: 0, stdout: '', stderr: '' } : undefined)
  await desktopStart($, world)
  await press($, 'tab-project')
  await world.clock.advance(10)
  await press($, 'fold-project-local')
  expect(String((await find($, { type: 'Button', key: 'local-plugin-web@kit' }))?.props.label)).toBe('Apagar')
  await press($, 'local-plugin-web@kit')
  await world.clock.advance(10)
  expect(world.runs.find(r => r.argv[0] === 'claude')?.argv).toEqual(['claude', 'plugin', 'disable', 'web@kit', '--scope', 'local'])
  expect(reloaded).toBe(1)
  // the project-scope row says where the change is written
  expect(await find($, { type: 'Text', text: /^Se cambia con scope local, que manda sobre el de proyecto\.$/ })).toBeDefined()
  world.onRun = argv => (argv[0] === 'claude' ? { exitCode: 1, stdout: '', stderr: 'boom: not installed' } : undefined)
  await press($, 'local-plugin-rust@m')
  await world.clock.advance(10)
  expect(world.runs.filter(r => r.argv[0] === 'claude').at(-1)?.argv).toEqual(['claude', 'plugin', 'enable', 'rust@m', '--scope', 'local'])
  expect(await find($, { type: 'Text', text: /^No se pudo cambiar rust@m: boom: not installed$/ })).toBeDefined()
  expect(reloaded).toBe(1)
})

test('On/Off says on its row when another plugin change is running or the id is not a plugin id, and this plugin has no button', async ($, on) => {
  on('command.run', { command: 'reload-plugins' }, () => ({ text: '' }))
  const world = boot(on, { env: { HOME } })
  world.files['/package.json'] = '{}'
  world.settings = { local: { enabledPlugins: { 'web@kit': true, 'rust@m': false, 'bad id@m': true, 'agent-team@dalibex': true } } }
  let release: () => void = () => undefined
  world.onRun = argv => (argv[0] === 'claude' ? new Promise(done => (release = () => done({ exitCode: 0, stdout: '', stderr: '' }))) : undefined)
  await desktopStart($, world)
  await press($, 'tab-project')
  await world.clock.advance(10)
  await press($, 'fold-project-local')
  // this plugin's own row has no On/Off: turning it off would unload the pane
  expect(await find($, { type: 'Text', text: /^agent-team@dalibex / })).toBeDefined()
  expect(await find($, { type: 'Button', key: 'local-plugin-agent-team@dalibex' })).toBeUndefined()
  await press($, 'local-plugin-bad id@m')
  expect(world.runs.some(r => r.argv[0] === 'claude')).toBe(false)
  expect(await find($, { type: 'Text', text: /^No se pudo cambiar bad id@m: no es un id de plugin/ })).toBeDefined()
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const first = ui.press({ key: 'local-plugin-web@kit' })
  await world.clock.advance(10)
  await ui.press({ key: 'local-plugin-rust@m' })
  expect(world.runs.filter(r => r.argv[0] === 'claude')).toHaveLength(1)
  expect(await ui.find({ type: 'Text', text: /^No se pudo cambiar rust@m: ya hay otro cambio de plugins en curso/ })).toBeDefined()
  release()
  await first
  await ui.unmount()
  await world.clock.advance(10)
  // the busy message goes once the other change ends
  expect(await find($, { type: 'Text', text: /ya hay otro cambio de plugins en curso/ })).toBeUndefined()
})

test('Fill and Propose a table add to the box rather than replace it, so a draft the box could not read is kept, the prompt after a blank line', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files['/package.json'] = '{}'
  await desktopStart($, world)
  // the desktop app reads its draft as empty
  box.held = 'fix the bug'
  await fillSetup($)
  expect(box.modes).toEqual(['append'])
  expect(box.held).toBe(`fix the bug\n\n${setupPrompt('es')}`)
  box.held = 'half a thought'
  await press($, 'tab-project')
  await world.clock.advance(10)
  await press($, 'fold-project-local')
  await press($, 'local-table-propose')
  expect(box.modes).toEqual(['append', 'append'])
  expect(box.held).toMatch(/^half a thought\n\nPropón una tabla de skills para CLAUDE\.local\.md/)
})

test('while the last fill waits unsent the step list says it is in the box and offers Fill again, which fills anew past the draft guard', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files['/package.json'] = '{}'
  await desktopStart($, world)
  await fillSetup($)
  await press($, 'tab-project', 'setup-again')
  expect(await find($, { type: 'Button', key: 'setup-fill' })).toBeUndefined()
  expect(await find($, { type: 'Text', text: /^La petición de configuración ya está en tu caja de texto/ })).toBeDefined()
  expect(String((await find($, { type: 'Button', key: 'setup-fill-again' }))?.props.label)).toBe('Rellenar de nuevo')
  expect(box.texts).toHaveLength(1)
  // a draft the box can read still stops it
  box.draft = 'half a thought'
  await press($, 'setup-fill-again')
  expect(box.texts).toHaveLength(1)
  expect(world.toasts.at(-1)).toBe('Tu caja de texto tiene contenido: bórralo y pulsa Rellenar de nuevo.')
  box.draft = ''
  await press($, 'tab-project', 'setup-again', 'setup-fill-again')
  expect(box.texts).toHaveLength(2)
})

test('after a fill, a sent prompt that holds the setup prompt after a draft records, exact or edited', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files['/package.json'] = '{}'
  await desktopStart($, world)
  await fillSetup($)
  await ask($, `fix the bug\n\n${setupPrompt('es')}`)
  expect(Object.keys(world.stored.projectSetup as object)).toEqual(['/'])
})

test('after a fill, a draft followed by an edited setup prompt records too', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files['/package.json'] = '{}'
  await desktopStart($, world)
  await fillSetup($)
  await ask($, `fix the bug\n\n  ${setupPrompt('es').split('\n')[0]}  \n1. Solo mapea el proyecto.`)
  expect(Object.keys(world.stored.projectSetup as object)).toEqual(['/'])
})

test('without a fill, a draft followed by the setup prompt records nothing: only the exact whole text does', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files['/package.json'] = '{}'
  await desktopStart($, world)
  await ask($, `fix the bug\n\n${setupPrompt('es')}`)
  expect(world.stored.projectSetup).toBeUndefined()
})

test('in a terminal, whose box reads true, the fill carries no leading blank lines', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files['/package.json'] = '{}'
  await desktopStart($, world)
  world.surfaces = ['terminal']
  await fillSetup($)
  expect(box.texts.at(-1)).toBe(setupPrompt('es'))
})

test('with no skills table, Propose a table fills the box with its own prompt, keeps the draft guard, and records no setup', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files['/package.json'] = '{}'
  await desktopStart($, world)
  await press($, 'tab-project')
  await world.clock.advance(10)
  await press($, 'fold-project-local')
  box.draft = 'half a thought'
  await press($, 'local-table-propose')
  expect(box.texts).toHaveLength(0)
  expect(world.toasts.at(-1)).toBe('Tu caja de texto tiene contenido: bórralo y pulsa el botón de nuevo.')
  box.draft = ''
  await press($, 'local-table-propose')
  expect(box.texts.at(-1)).toContain('Propón una tabla de skills para CLAUDE.local.md')
  await ask($, box.texts.at(-1) ?? '')
  expect(world.stored.projectSetup).toBeUndefined()
})

test('a pack\'s about shows in its tooltip and under its Summary row; a pack with a zone here but not picked can be picked from the Summary', async ($, on) => {
  const world = boot(on, {
    env: { HOME },
    store: {
      skillPacks2: [{ id: 'p1', name: 'Web', skills: [], about: 'Frontend work' }, { id: 'p2', name: 'Docs', skills: [] }],
      armedByProject: { '/': { skills: [], packs: ['p1'], at: 1 } },
      packZones: { '/': { p2: ['docs/**'] } },
    },
  })
  world.files['/package.json'] = '{}'
  await desktopStart($, world)
  await press($, 'tab-project')
  await world.clock.advance(10)
  await press($, 'fold-project-packs')
  expect(await find($, { type: 'Text', text: /^Frontend work$/ })).toBeDefined()
  expect(await find($, { type: 'Text', text: /^Con zona aquí, sin elegir:$/ })).toBeDefined()
  await press($, 'pack-pick-p2')
  expect((world.stored.armedByProject as Record<string, { packs: string[] }>)['/']?.packs).toEqual(['p1', 'p2'])
  expect(await find($, { type: 'Button', key: 'pack-pick-p2' })).toBeUndefined()
  await press($, 'tab-skills')
  expect(await find($, { type: 'Text', text: /Frontend work/ })).toBeDefined()
})

// ------------------------------------------------------------ the closing /goal

test('the Summary has a button that fills a closing /goal asking for the checks\' own output; a draft is not overwritten', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files[`${HOME}/notes.txt`] = 'x'
  await desktopStart($, world, HOME)
  await press($, 'tab-project')
  await world.clock.advance(10)
  expect(await find($, { type: 'Button', key: 'goal-fill' })).toBeDefined()

  await press($, 'goal-fill')
  await world.clock.advance(10)
  const text = box.texts.at(-1) ?? ''
  expect(text).toContain('/goal ')
  // the evaluator reads only the conversation, so the condition asks for the output to be in it
  expect(text).toMatch(/salida|output/i)
  expect(box.modes.at(-1)).toBe('append')

  box.texts = []
  box.draft = 'half a thought'
  await press($, 'goal-fill')
  await world.clock.advance(10)
  expect(box.texts).toEqual([])
})
