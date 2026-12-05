import { expect } from 'claude-code/testing'
import { test } from './support'
import type { Engine } from 'claude-code/testing'

import { AGENT_COST_WARN } from '../hooks/state'
import { RULES_END, RULES_START, SLIM_TEXT, rulesBlock } from '../hooks/rules'
import { AGENT_TEAM_COMMAND, boot as bootBase, expandSkills, finish, PANE, spawn, start, usage } from './support'
import type { World } from './support'

const HOME = '/home/ana'
const CONFIG = `${HOME}/.claude`

const ask = ($: Engine, text: string) => $.prompt.submit({ text, origin: { kind: 'composer' }, wait: false } as never)

/** What the pane put in the prompt box. */
const box: { texts: string[] } = { texts: [] }
const boot = (on: Parameters<typeof bootBase>[0], options?: Parameters<typeof bootBase>[1]): World => {
  box.texts = []
  on('prompt.fill', (_, e) => {
    box.texts.push(e.text)

    return { isFilled: true } as never
  })

  return bootBase(on, options)
}
const packTool = ($: Engine, input: Record<string, unknown>) => $.tool.call({ tool: 'mcp__agent-team__skill_packs', ...input } as never)
const answered = (ran: unknown): string => {
  const r = ran as { deny?: string; result?: unknown; text?: string }

  return r.deny ?? r.text ?? (typeof r.result === 'string' ? r.result : JSON.stringify(r.result))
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
const run = async ($: Engine, args: string, kind = 'composer'): Promise<string> =>
  String((await $.command.run({ ...AGENT_TEAM_COMMAND, args, origin: { kind } } as never)).text)

const BLENDER = 'blender-skills@dalibex-skills'

/** One plugin installed and off at user level. */
const machine = (world: World): void => {
  world.files[`${CONFIG}/plugins/installed_plugins.json`] = JSON.stringify({
    version: 2,
    plugins: { [BLENDER]: [{ scope: 'user', installPath: '/cache/blender' }] },
  })
  world.files['/cache/blender/skills/blender-core/SKILL.md'] = '---\nname: blender-core\n---\n'
  world.settings = { user: { enabledPlugins: { [BLENDER]: false } }, local: { enabledPlugins: {} } }
}

const startOn = async ($: Engine, world: World): Promise<void> => {
  machine(world)
  await start($)
  await world.clock.advance(2100)
}

const claudeRuns = (world: World) => world.runs.filter(r => r.argv[0] === 'claude')

// ------------------------------------------------------------ skill_packs enable

test('a tool call to enable runs no process and no reload; it only raises the card', async ($, on) => {
  let reloaded = 0
  on('command.run', { command: 'reload-plugins' }, () => {
    reloaded += 1

    return { text: '' }
  })
  const world = boot(on, { env: { HOME } })
  await startOn($, world)
  await packTool($, { action: 'enable', plugin: BLENDER })
  expect(world.runs).toEqual([])
  expect(reloaded).toBe(0)
  expect(await find($, { type: 'Button', key: `enable-yes-${BLENDER}` })).toBeDefined()
})

test('No sends the declined note on the next prompt only, and runs nothing', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  await startOn($, world)
  await packTool($, { action: 'enable', plugin: BLENDER })
  await press($, `enable-no-${BLENDER}`)
  expect(await find($, { type: 'Button', key: `enable-yes-${BLENDER}` })).toBeUndefined()
  await ask($, 'uno')
  expect(world.submitted.at(-1)?.context).toContain(`The person declined enabling ${BLENDER}.`)
  await ask($, 'dos')
  expect((world.submitted.at(-1)?.context ?? []).some(line => line.includes('declined'))).toBe(false)
  expect(claudeRuns(world)).toEqual([])
})

test('Enable runs claude plugin enable once and reloads once; the enabled note goes out once', async ($, on) => {
  let reloaded = 0
  on('command.run', { command: 'reload-plugins' }, () => {
    reloaded += 1

    return { text: '' }
  })
  const world = boot(on, { env: { HOME } })
  world.onRun = argv => (argv[0] === 'claude' ? { exitCode: 0, stdout: 'ok', stderr: '' } : undefined)
  await startOn($, world)
  await packTool($, { action: 'enable', plugin: BLENDER })
  await press($, `enable-yes-${BLENDER}`)
  await world.clock.advance(10)
  expect(claudeRuns(world).map(r => r.argv)).toEqual([['claude', 'plugin', 'enable', BLENDER, '--scope', 'local']])
  expect(reloaded).toBe(1)
  await ask($, 'uno')
  expect(world.submitted.at(-1)?.context).toContain(`${BLENDER} enabled (local); reloaded.`)
  await ask($, 'dos')
  expect((world.submitted.at(-1)?.context ?? []).some(line => line.includes('enabled ('))).toBe(false)
})

test('a non-zero exit shows the failure on the card and sends no enabled note', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.onRun = argv => (argv[0] === 'claude' ? { exitCode: 2, stdout: '', stderr: 'boom' } : undefined)
  await startOn($, world)
  await packTool($, { action: 'enable', plugin: BLENDER })
  await press($, `enable-yes-${BLENDER}`)
  await world.clock.advance(10)
  expect(await find($, { type: 'Text', text: /No se pudo activar .*: boom$/ })).toBeDefined()
  await ask($, 'uno')
  expect((world.submitted.at(-1)?.context ?? []).some(line => line.includes('enabled ('))).toBe(false)
})

test('names with spaces or shell metacharacters are refused: no card, no process', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  await startOn($, world)
  for (const plugin of [`${BLENDER}; rm -rf /`, `${BLENDER} --scope user`, '$(whoami)@x', 'a b@c', `${BLENDER}\n`.concat('x'), '`id`@x', 'a|b@c', 'a&b@c']) {
    expect(answered(await packTool($, { action: 'enable', plugin }))).toContain('No installed plugin')
  }
  expect(answered(await packTool($, { action: 'enable', plugin: '   ' }))).toBe('Name the plugin as name@marketplace.')
  expect(answered(await packTool($, { action: 'enable' }))).toBe('Name the plugin as name@marketplace.')
  expect(world.runs).toEqual([])
  expect(await find($, { type: 'Button', key: `enable-yes-${BLENDER}` })).toBeUndefined()
})

test('a subagent or a deny from the permission check raises no card', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  await startOn($, world)
  expect(answered(await packTool($, { action: 'enable', plugin: BLENDER, agentId: 'a1' }))).toContain('Only the main session')
  expect(await find($, { type: 'Button', key: `enable-yes-${BLENDER}` })).toBeUndefined()
  world.packCheck = { decision: 'deny', reason: 'Denied by rule.' }
  expect(answered(await packTool($, { action: 'enable', plugin: BLENDER }))).toBe('Denied by rule.')
  expect(await find($, { type: 'Button', key: `enable-yes-${BLENDER}` })).toBeUndefined()
  expect(world.runs).toEqual([])
})

// ------------------------------------------------------------ the reload block

test('a skill not yet loaded passes; a second load in the main session is refused; a subagent loading it first does not block the main session', async ($, on) => {
  const world = boot(on)
  world.toolResult = () => ({ result: 'loaded' })
  // both add instructions only: a bare rerun would repeat them
  await start($)
  await expandSkills($, { 'code-review': {}, 'frontend-design:frontend-design': {} })
  const denied = async (skill: string, agentId?: string) =>
    ((await $.tool.call({ tool: 'Skill', skill, ...(agentId === undefined ? {} : { agentId }) } as never)) as { deny?: string }).deny
  await spawn($, 'tester-1', 'agent-team:tester')
  expect(await denied('code-review', 'tester-1')).toBeUndefined()
  expect(await denied('code-review', 'tester-1')).toBeUndefined()
  expect(await denied('code-review')).toBeUndefined()
  expect(await denied('code-review')).toContain('already loaded')
  // another skill is not blocked by the first
  expect(await denied('frontend-design:frontend-design')).toBeUndefined()
  // and the subagent still loads freely after the main session did
  expect(await denied('code-review', 'tester-1')).toBeUndefined()
})

// ------------------------------------------------------------ the setup card

test('Set up fills the prompt box once and records the fingerprint when the person sends it', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files['/package.json'] = '{"name":"game"}'
  await start($)
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeDefined()
  // Set up opens the step list; Fill puts the prompt in the box
  await press($, 'setup-run')
  await press($, 'setup-fill')
  expect(box.texts.filter(text => text.includes('Configura este proyecto'))).toHaveLength(1)
  // filled, not sent: nothing is kept until the prompt reaches the conversation
  expect(world.submitted).toHaveLength(0)
  expect(world.stored.projectSetup).toBeUndefined()
  await ask($, box.texts.at(-1) ?? '')
  expect(Object.keys(world.stored.projectSetup as object)).toEqual(['/'])
  // the card is gone, so a second press has nothing to press and fills nothing more
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeUndefined()
  expect(box.texts.filter(text => text.includes('Configura este proyecto'))).toHaveLength(1)
})

test('a start with nobody at the prompt sends no setup prompt and keeps nothing, however new the project', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files['/package.json'] = '{"name":"game"}'
  // a -p run: nothing draws, so no pane shows the card; nothing is sent without a press
  world.surfaces = []
  await $.session.start({ cwd: '/', surface: null, isInteractive: false } as never)
  expect(world.submitted.filter(s => s.text.includes('Configura este proyecto'))).toHaveLength(0)
  expect(world.stored.projectSetup).toBeUndefined()
})

test('Not now hides the card until a manifest changes, and a changed manifest brings the changed card back', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files['/package.json'] = '{"name":"game"}'
  await start($)
  await press($, 'setup-later')
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeUndefined()
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeUndefined()
  world.files['/package.json'] = '{"name":"game","version":"2"}'
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(await find($, { type: 'Button', key: 'setup-run' })).toBeDefined()
  expect(world.submitted.filter(s => s.text.includes('Configura este proyecto'))).toHaveLength(0)
})

// ------------------------------------------------------------ the 150k token mark

/** One continuation as the engine raises it: the resume spawn, then the agent's own turn. */
const wake = async ($: Engine, id: string, type: string) => {
  await spawn($, id, type, { prompt: 'again', resume: { agentId: id } })
  await $.turn.start({ text: 'again', turnId: `t-${id}-${Math.random()}`, agentId: id } as never)
}

const toldAbout = (world: World, id: string): string[] =>
  (world.submitted.at(-1)?.context ?? []).filter(line => line.includes(id) && line.includes('cost ≈'))
/** Output tokens on Opus at $20 per million: what reaches the cost mark exactly. */
const MARK_OUTPUT = AGENT_COST_WARN * 50_000

test('the $3 mark fires once per agent across its rounds, and each agent crossing it is told on its own', async ($, on) => {
  const world = boot(on)
  await start($)
  await spawn($, 'implementer-1', 'agent-team:implementer')
  await spawn($, 'tester-1', 'agent-team:tester')
  await finish($, 'implementer-1', 'answer', usage('claude-opus-5-5', 0, MARK_OUTPUT - 1))
  await ask($, 'uno')
  expect(toldAbout(world, 'implementer-1')).toEqual([])
  // a second round takes it over the mark: told once
  await wake($, 'implementer-1', 'agent-team:implementer')
  await finish($, 'implementer-1', 'answer', usage('claude-opus-5-5', 0, 10))
  await ask($, 'dos')
  expect(toldAbout(world, 'implementer-1')).toHaveLength(1)
  // more rounds past the mark: not told again
  await wake($, 'implementer-1', 'agent-team:implementer')
  await finish($, 'implementer-1', 'answer', usage('claude-opus-5-5', 50_000, 0))
  await ask($, 'tres')
  expect(toldAbout(world, 'implementer-1')).toEqual([])
  // another agent crossing later is told on its own
  await finish($, 'tester-1', 'answer', usage('claude-opus-5-5', 0, MARK_OUTPUT))
  await ask($, 'cuatro')
  expect(toldAbout(world, 'tester-1')).toHaveLength(1)
  expect(toldAbout(world, 'implementer-1')).toEqual([])
})

// ------------------------------------------------------------ rules slim

test('rules slim without yes writes nothing; with yes only the marked block changes and the backup holds the original', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  const file = `${CONFIG}/CLAUDE.md`
  const original = `before ${RULES_START} not a block\n\n${rulesBlock()}\n\nafter\n`
  world.files[file] = original
  await start($)
  await run($, 'rules slim')
  await run($, 'rules slim no')
  expect(world.written).toEqual([])
  expect(world.files[file]).toBe(original)
  // another origin may not write either
  await run($, 'rules slim yes', 'plugin')
  expect(world.written).toEqual([])
  await run($, 'rules slim yes')
  const slimmed = world.files[file] ?? ''
  expect(slimmed).toContain(SLIM_TEXT)
  expect(slimmed.startsWith('before ')).toBe(true)
  expect(slimmed.endsWith('\nafter\n')).toBe(true)
  const backup = Object.entries(world.files).find(([path]) => path.startsWith(file) && path !== file)
  expect(backup?.[1]).toBe(original)
  expect(slimmed).toContain(RULES_END)
})

test('rules slim refuses a legacy section without markers and writes nothing', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  const file = `${CONFIG}/CLAUDE.md`
  world.files[file] = '# me\n\n## Agent team\n\nold rules\n'
  await start($)
  expect(await run($, 'rules slim yes')).toContain('sin las marcas')
  expect(world.written).toEqual([])
  expect(world.files[file]).toBe('# me\n\n## Agent team\n\nold rules\n')
})
