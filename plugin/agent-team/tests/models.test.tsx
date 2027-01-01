import { expect } from 'claude-code/testing'
import { test, openActions } from './support'
import type { Engine } from 'claude-code/testing'

import { DEFAULT_MODELS, MODELS_KEY, MODELS_SHAPE, TEAM_DELEGATION, chosenFor, isCostlier, isCostliest, modelsEntry, modelsFrom, teamDelegation, withTeamDelegation } from '../hooks/state'
import { PANE, SURFACES, boot, finish, spawn, start, usage } from './support'
import type { World } from './support'

const ENGLISH = { LANG: 'en_US.UTF-8' } as const

/** The texts and button labels of the team tab's models block, row by row as drawn. */
const block = async ($: Engine, surface: (typeof SURFACES)[number] = 'desktop') => {
  const ui = await $.ui.mount({ ...PANE, surface })
  const label = async (key: string): Promise<string | undefined> => {
    const found = await ui.find({ type: 'Button', key })
    return found === undefined ? undefined : String(found.props.label)
  }
  // A model or effort button's label is its value ("Sonnet", "medium").
  const value = async (key: string): Promise<string | undefined> => (await label(key))?.split(': ').pop()
  const roles: Record<string, { model?: string; effort?: string }> = {}
  const labels: Record<string, string | undefined> = {}
  for (const role of ['explorer', 'implementer', 'tester', 'reviewer']) {
    roles[role] = { model: await value(`model-${role}`), effort: await value(`effort-${role}`) }
    labels[`model-${role}`] = await label(`model-${role}`)
    labels[`effort-${role}`] = await label(`effort-${role}`)
  }
  const texts = (await ui.findAll({ type: 'Text' })).map(n => String((n as unknown as { text?: string }).text ?? ''))
  const reset = await label('models-reset')
  await ui.unmount()

  return { roles, labels, texts, reset }
}

const press = async ($: Engine, key: string, times = 1): Promise<void> => {
  for (let i = 0; i < times; i += 1) {
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    await ui.press({ key })
    await ui.unmount()
  }
}

/** Calls the Agent tool as Claude would, and returns the input the engine beneath received. */
const callAgent = async ($: Engine, world: World, input: Record<string, unknown>): Promise<Record<string, unknown>> => {
  let seen: Record<string, unknown> = {}
  world.toolResult = e => {
    seen = { ...e }

    return { result: { status: 'async_launched' } }
  }
  await $.tool.call({ tool: 'Agent', description: 'A job', prompt: 'Goal: x. Why: y.', ...input } as never)

  return seen
}

// ------------------------------------------------------------ the store

test('a missing, older or damaged stored value reads as the defaults; a good one is kept, field by field', () => {
  expect(modelsFrom(undefined)).toEqual(DEFAULT_MODELS)
  expect(modelsFrom(null)).toEqual(DEFAULT_MODELS)
  expect(modelsFrom('opus')).toEqual(DEFAULT_MODELS)
  // another shape tag, or none, is an earlier version's: declined whole
  expect(modelsFrom({ shape: 'models-0', roles: { tester: { model: 'opus', effort: 'max' } } })).toEqual(DEFAULT_MODELS)
  expect(modelsFrom({ roles: { tester: { model: 'opus', effort: 'max' } } })).toEqual(DEFAULT_MODELS)
  // a field that is not one of the offered values is that field's default
  expect(
    modelsFrom({ shape: MODELS_SHAPE, roles: { tester: { model: 'opus', effort: 'turbo' }, reviewer: { model: 'fable' }, explorer: 7 } }),
  ).toEqual({ ...DEFAULT_MODELS, tester: { model: 'opus', effort: 'medium' } })
})

test('a value stored under models-2 keeps its choices, and a reviewer left on the old default moves to the new one', () => {
  expect(MODELS_SHAPE).toBe('models-3')
  // any change stored all four roles: a reviewer on Opus at high was the default then, not a choice
  expect(
    modelsFrom({ shape: 'models-2', roles: { ...DEFAULT_MODELS, explorer: { model: 'sonnet', effort: 'low' }, reviewer: { model: 'opus', effort: 'high' } } }),
  ).toEqual({ ...DEFAULT_MODELS, explorer: { model: 'sonnet', effort: 'low' } })
  // a reviewer moved off that default is kept
  expect(modelsFrom({ shape: 'models-2', roles: { reviewer: { model: 'opus', effort: 'xhigh' } } }).reviewer).toEqual({ model: 'opus', effort: 'xhigh' })
  expect(modelsFrom({ shape: 'models-2', roles: { reviewer: { model: 'sonnet', effort: 'high' } } }).reviewer).toEqual({ model: 'sonnet', effort: 'high' })
  // under models-3, Opus at high is the person's own choice
  expect(modelsFrom({ shape: 'models-3', roles: { reviewer: { model: 'opus', effort: 'high' } } }).reviewer).toEqual({ model: 'opus', effort: 'high' })
  expect(modelsEntry(DEFAULT_MODELS).shape).toBe('models-3')
})

test('a value stored under models-1 is ignored whole, and an effort that is not offered falls back to the role default', () => {
  expect(
    modelsFrom({ shape: 'models-1', roles: { implementer: { model: 'sonnet', effort: 'xhigh' }, explorer: { model: 'opus', effort: 'low' } } }),
  ).toEqual(DEFAULT_MODELS)
  // under models-2 xhigh and max are offered and kept; only an unknown effort is that role's default
  expect(
    modelsFrom({
      shape: 'models-2',
      roles: { implementer: { model: 'opus', effort: 'xhigh' }, explorer: { model: 'sonnet', effort: 'turbo' }, reviewer: { model: 'opus', effort: 'max' } },
    }),
  ).toEqual({
    ...DEFAULT_MODELS,
    implementer: { model: 'opus', effort: 'xhigh' },
    explorer: { model: 'sonnet', effort: 'low' },
    reviewer: { model: 'opus', effort: 'max' },
  })
})

test('the defaults are what the agent files say', () => {
  expect(DEFAULT_MODELS).toEqual({
    explorer: { model: 'haiku', effort: 'low' },
    implementer: { model: 'sonnet', effort: 'medium' },
    tester: { model: 'sonnet', effort: 'medium' },
    reviewer: { model: 'opus', effort: 'medium' },
  })
})

test('a choice made in the pane is stored, and the next session starts with it', async ($, on) => {
  const world = boot(on)
  await start($)
  await openActions($)
  await press($, 'model-tester', 2)
  await press($, 'effort-explorer')
  expect(world.stored[MODELS_KEY]).toEqual({
    shape: MODELS_SHAPE,
    roles: { ...DEFAULT_MODELS, tester: { model: 'haiku', effort: 'medium' }, explorer: { model: 'haiku', effort: 'medium' } },
  })
})

test('a session whose store holds choices draws them and runs on them', async ($, on) => {
  const world = boot(on, { store: { [MODELS_KEY]: { shape: MODELS_SHAPE, roles: { ...DEFAULT_MODELS, implementer: { model: 'opus', effort: 'high' } } } } })
  await start($)
  await openActions($)
  expect((await block($)).roles.implementer).toEqual({ model: 'Opus', effort: 'high' })
  const sent = await callAgent($, world, { subagent_type: 'agent-team:implementer' })
  expect(sent.model).toBe('opus')
  expect(sent.effort).toBe('high')
})

// ------------------------------------------------------------ the Agent call

test("a role moved off its defaults runs on the person's choice, whatever the call names", () => {
  const models = { ...DEFAULT_MODELS, tester: { model: 'opus', effort: 'high' }, reviewer: { model: 'opus', effort: 'xhigh' } } as const
  expect(chosenFor({ subagent_type: 'agent-team:tester' }, models)).toEqual({ model: 'opus', effort: 'high' })
  expect(chosenFor({ subagent_type: 'agent-team:tester', model: 'sonnet' }, models)).toEqual({ model: 'opus', effort: 'high' })
  expect(chosenFor({ subagent_type: 'agent-team:tester', model: 'haiku', effort: 'low' }, models)).toEqual({ model: 'opus', effort: 'high' })
  // only the effort was moved: the model shown beside it is the person's too
  expect(chosenFor({ subagent_type: 'agent-team:reviewer', model: 'sonnet' }, models)).toEqual({ model: 'opus', effort: 'xhigh' })
  // a role on its defaults, another agent type, the old bare names or no type: the call is left as it came
  expect(chosenFor({ subagent_type: 'agent-team:implementer' }, models)).toBeUndefined()
  expect(chosenFor({ subagent_type: 'agent-team:implementer', model: 'opus' }, models)).toBeUndefined()
  expect(chosenFor({ subagent_type: 'general-purpose' }, models)).toBeUndefined()
  expect(chosenFor({ subagent_type: 'tester' }, models)).toBeUndefined()
  expect(chosenFor({}, models)).toBeUndefined()
})

test('the Agent call carries the chosen model and effort, also when Claude names others', async ($, on) => {
  const world = boot(on)
  await start($)
  await openActions($)
  // implementer: Sonnet → Opus, medium → high
  await press($, 'model-implementer')
  await press($, 'effort-implementer')

  const plain = await callAgent($, world, { subagent_type: 'agent-team:implementer' })
  expect(plain.model).toBe('opus')
  expect(plain.effort).toBe('high')

  const named = await callAgent($, world, { subagent_type: 'agent-team:implementer', model: 'sonnet' })
  expect(named.model).toBe('opus')
  expect(named.effort).toBe('high')

  const both = await callAgent($, world, { subagent_type: 'agent-team:implementer', model: 'haiku', effort: 'low' })
  expect(both.model).toBe('opus')
  expect(both.effort).toBe('high')
})

test('a role on its defaults and other agent types are called as Claude wrote it', async ($, on) => {
  const world = boot(on)
  await start($)
  await openActions($)
  await press($, 'model-tester')

  const reviewer = await callAgent($, world, { subagent_type: 'agent-team:reviewer' })
  expect('model' in reviewer).toBe(false)
  expect('effort' in reviewer).toBe(false)
  // the team rules let Claude raise a role nobody moved, for one hard task
  const raised = await callAgent($, world, { subagent_type: 'agent-team:implementer', model: 'opus' })
  expect(raised.model).toBe('opus')
  expect('effort' in raised).toBe(false)

  for (const type of ['general-purpose', 'tester', 'Explore']) {
    const other = await callAgent($, world, { subagent_type: type })
    expect('model' in other, type).toBe(false)
    expect('effort' in other, type).toBe(false)
  }
})

test("a call from inside an agent is rewritten too, and the spawned agent's row shows the model it runs on", async ($, on) => {
  const world = boot(on)
  await start($)
  await openActions($)
  await press($, 'model-explorer')
  const sent = await callAgent($, world, { subagent_type: 'agent-team:explorer', agentId: 'impl-1' })
  expect(sent.model).toBe('sonnet')
  expect(sent.effort).toBe('low')

  // The engine spawns with the call's model: the row names it, and keeps it when the turn ends.
  await spawn($, 'e1', 'agent-team:explorer', { model: 'sonnet' })
  const shown = async () => {
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    const found = (await ui.findAll({ type: 'Text' })).map(n => String((n as unknown as { text?: string }).text ?? ''))
    await ui.unmount()

    return found
  }
  const onRow = /(^|· )sonnet( ·|$)/
  expect((await shown()).some(text => onRow.test(text))).toBe(true)
  await finish($, 'e1', 'answer', usage('claude-sonnet-5-5', 10, 10))
  expect((await shown()).some(text => onRow.test(text))).toBe(true)
})

// ------------------------------------------------------------ the block

for (const [lang, env, words] of [
  ['Spanish', undefined, { title: 'Modelos', mark: 'por defecto', reset: 'Restablecer', costly: /^Opus y un esfuerzo mayor gastan más/, model: 'Sonnet', effort: 'medium' }],
  ['English', ENGLISH, { title: 'Models', mark: 'default', reset: 'Reset', costly: /^Opus and a higher effort use more/, model: 'Sonnet', effort: 'medium' }],
] as const) {
  for (const surface of SURFACES) {
    test(`the models block in ${lang} on ${surface}: one row a role, the default mark, cycling and reset`, async ($, on) => {
      boot(on, env === undefined ? {} : { env })
      await start($)
      await openActions($)

      const fresh = await block($, surface)
      expect(fresh.texts).toContain(words.title)
      expect(fresh.roles).toEqual({
        explorer: { model: 'Haiku', effort: 'low' },
        implementer: { model: 'Sonnet', effort: 'medium' },
        tester: { model: 'Sonnet', effort: 'medium' },
        reviewer: { model: 'Opus', effort: 'medium' },
      })
      for (const role of ['Explorer', 'Implementer', 'Tester', 'Reviewer']) expect(fresh.texts).toContain(role)
      // each button is labelled with its value, which the desktop app draws
      expect(fresh.labels['model-implementer']).toBe(words.model)
      expect(fresh.labels['effort-implementer']).toBe(words.effort)
      expect(fresh.texts.filter(text => text === words.mark)).toHaveLength(4)
      // nothing to reset and nothing costly the person chose: the reviewer's own Opus says nothing
      expect(fresh.reset).toBeUndefined()
      expect(fresh.texts.some(text => words.costly.test(text))).toBe(false)

      // Haiku → Sonnet → Opus → Haiku; low → medium → high → xhigh → max → low
      await press($, 'model-explorer')
      expect((await block($, surface)).roles.explorer).toEqual({ model: 'Sonnet', effort: 'low' })
      await press($, 'model-explorer', 2)
      expect((await block($, surface)).roles.explorer).toEqual({ model: 'Haiku', effort: 'low' })
      const efforts: string[] = []
      for (let i = 0; i < 5; i += 1) {
        await press($, 'effort-explorer')
        efforts.push((await block($, surface)).roles.explorer?.effort ?? '')
      }
      expect(efforts).toEqual(['medium', 'high', 'xhigh', 'max', 'low'])

      // a moved role loses its mark; Opus or an effort above its default says what it spends
      await press($, 'model-tester')
      const moved = await block($, surface)
      expect(moved.texts.filter(text => text === words.mark)).toHaveLength(3)
      expect(moved.reset).toBe(words.reset)
      expect(moved.texts.some(text => words.costly.test(text))).toBe(true)

      await press($, 'models-reset')
      const back = await block($, surface)
      expect(back.roles).toEqual(fresh.roles)
      expect(back.texts.filter(text => text === words.mark)).toHaveLength(4)
      expect(back.reset).toBeUndefined()
    })
  }
}

test('a role moved to a cheaper setting is not called costly, and one moved up is', async ($, on) => {
  boot(on)
  await start($)
  await openActions($)
  // implementer: medium → high → xhigh → max → low, still Sonnet
  await press($, 'effort-implementer', 4)
  const shown = await block($)
  expect(shown.roles.implementer).toEqual({ model: 'Sonnet', effort: 'low' })
  expect(shown.reset).toBe('Restablecer')
  expect(shown.texts.some(text => /gastan más/.test(text))).toBe(false)
  // low → medium is its default again, nothing costly; medium → high is above it
  await press($, 'effort-implementer')
  expect((await block($)).texts.some(text => /gastan más/.test(text))).toBe(false)
  await press($, 'effort-implementer')
  expect((await block($)).texts.some(text => /gastan más/.test(text))).toBe(true)
})

test('reset stores the defaults, so a later session starts on them', async ($, on) => {
  const world = boot(on)
  await start($)
  await openActions($)
  await press($, 'model-reviewer')
  await press($, 'models-reset')
  expect(modelsFrom(world.stored[MODELS_KEY])).toEqual(DEFAULT_MODELS)
  const sent = await callAgent($, world, { subagent_type: 'agent-team:reviewer' })
  expect('model' in sent).toBe(false)
})

// ------------------------------------------------------------ the Agent tool's team paragraph

/** The paragraph on the defaults, byte for byte, with the team offered, not required: what every role on its defaults reads. */
const DEFAULT_PARAGRAPH =
  "**The user's agent team.** The user set up a team for this work: `agent-team:explorer` (Haiku, cheap read-only " +
  'search), `agent-team:implementer` (Sonnet, makes an agreed change and verifies it), `agent-team:tester` (Sonnet, ' +
  'writes and runs tests) and `agent-team:reviewer` (Opus, reviews a finished diff; the costliest, so only for ' +
  'non-trivial changes). The user asks that the reviewer\'s call pass `effort: "high"` when the change touches security, ' +
  'data integrity or a public interface. The team is offered, not required: a spawn rebuilds its context, so use a member, without ' +
  'asking first, where it pays off: reading or searching more than three files you will not edit, independent pieces of a change ' +
  'in parallel, a long test run you need only as failures, or an independent review of a finished change. Work ' +
  "directly for the rest. The team rules in the user's instructions, where present, say more. A spawn starts " +
  'without this conversation, so its brief carries the goal, why, files with lines, done-when and limits. To follow ' +
  'up with an agent that already has the context (an answer to its QUESTIONS, a fix to its own work), continue it ' +
  'with SendMessage instead of spawning a new one. Spawn other agent types only when the user asks.'

test('on the defaults the team paragraph is the default text, byte for byte', () => {
  expect(teamDelegation(DEFAULT_MODELS)).toBe(DEFAULT_PARAGRAPH)
  expect(TEAM_DELEGATION).toBe(DEFAULT_PARAGRAPH)
  expect(withTeamDelegation('Spawn an agent.')).toBe(`Spawn an agent.\n\n${DEFAULT_PARAGRAPH}`)
})

test('a moved role is named with its chosen model, and its effort when that moved', () => {
  const text = teamDelegation({
    ...DEFAULT_MODELS,
    explorer: { model: 'sonnet', effort: 'low' },
    tester: { model: 'opus', effort: 'high' },
    reviewer: { model: 'sonnet', effort: 'medium' },
  })
  expect(text).toContain('`agent-team:explorer` (Sonnet, cheap read-only search)')
  expect(text).toContain('`agent-team:implementer` (Sonnet, makes an agreed change')
  expect(text).toContain('`agent-team:tester` (Opus at high effort, writes and runs tests)')
  // off Opus the reviewer is no longer called the costliest
  expect(text).toContain('`agent-team:reviewer` (Sonnet, reviews a finished diff; only for non-trivial changes)')
  expect(text).not.toContain('Haiku')
  // the choice applies on its own: Claude is told not to name a model for those roles, and only for those
  expect(text).toContain('The user chose the model and effort of the explorer, the tester and the reviewer: they apply on their own, so name neither in those calls.')
  expect(teamDelegation({ ...DEFAULT_MODELS, implementer: { model: 'opus', effort: 'xhigh' } })).toContain(
    'The user chose the model and effort of the implementer: they apply on their own, so name neither in that call.',
  )
})

test('only a reviewer on its defaults is asked for more effort on a delicate change', () => {
  expect(teamDelegation(DEFAULT_MODELS)).toContain('The user asks that the reviewer\'s call pass `effort: "high"`')
  for (const effort of ['low', 'high', 'xhigh', 'max'] as const) {
    expect(teamDelegation({ ...DEFAULT_MODELS, reviewer: { model: 'opus', effort } }), effort).not.toContain('effort: "high"')
  }
})

test('the Agent tool is described with the models in the store, even before the session read them', async ($, on) => {
  boot(on, { store: { [MODELS_KEY]: { shape: MODELS_SHAPE, roles: { ...DEFAULT_MODELS, explorer: { model: 'opus', effort: 'low' } } } } })
  on('tool.describe', (_, e) => ({ description: e.description }))
  const describe = async () =>
    (await $.tool.describe({ tool: 'Agent', description: 'Launch.', provider: { plugin: 'engine', tier: 'core' } } as never)).description
  // no session.start yet
  expect(await describe()).toContain('`agent-team:explorer` (Opus, cheap read-only search)')

  await start($)

  await openActions($)
  await press($, 'models-reset')
  expect(await describe()).toBe(`Launch.\n\n${DEFAULT_PARAGRAPH}`)
  await press($, 'model-reviewer')
  expect(await describe()).toContain('`agent-team:reviewer` (Haiku, reviews a finished diff; only for')
})

// ------------------------------------------------------------ one store for every window

test("a press applies to what the store holds: another window's choice made since this one started is kept", async ($, on) => {
  const world = boot(on)
  await start($)
  await openActions($)
  // another window moves the tester after this one read the store
  world.stored[MODELS_KEY] = { shape: MODELS_SHAPE, roles: { ...DEFAULT_MODELS, tester: { model: 'opus', effort: 'medium' } } }
  await press($, 'model-explorer')
  expect(modelsFrom(world.stored[MODELS_KEY])).toEqual({
    ...DEFAULT_MODELS,
    tester: { model: 'opus', effort: 'medium' },
    explorer: { model: 'sonnet', effort: 'low' },
  })
  // and this window draws both now
  const shown = await block($)
  expect(shown.roles.tester).toEqual({ model: 'Opus', effort: 'medium' })
  expect(shown.roles.explorer).toEqual({ model: 'Sonnet', effort: 'low' })
})

test('the Agent call runs on what another window stored, as the team paragraph says', async ($, on) => {
  const world = boot(on)
  await start($)
  await openActions($)
  world.stored[MODELS_KEY] = { shape: MODELS_SHAPE, roles: { ...DEFAULT_MODELS, implementer: { model: 'haiku', effort: 'high' } } }
  const sent = await callAgent($, world, { subagent_type: 'agent-team:implementer' })
  expect(sent.model).toBe('haiku')
  expect(sent.effort).toBe('high')
})

test("a store that cannot be read gives the Agent call this window's choice, and the paragraph the defaults", async ($, on) => {
  const world = boot(on)
  on('tool.describe', (_, e) => ({ description: e.description }))
  await start($)
  await openActions($)
  await press($, 'model-tester')
  world.onStoreGet = key => (key === MODELS_KEY ? Promise.reject(new Error('store is down')) : undefined)
  const described = await $.tool.describe({ tool: 'Agent', description: 'Launch.', provider: { plugin: 'engine', tier: 'core' } } as never)
  expect(described.description).toBe(`Launch.\n\n${DEFAULT_PARAGRAPH}`)
  const sent = await callAgent($, world, { subagent_type: 'agent-team:tester' })
  expect(sent.model).toBe('opus')
})

test('a model the pane does not offer gives way to the choice too, and a fork is called as written', async ($, on) => {
  const world = boot(on)
  await start($)
  await openActions($)
  await press($, 'model-implementer')
  const fable = await callAgent($, world, { subagent_type: 'agent-team:implementer', model: 'fable' })
  expect(fable.model).toBe('opus')
  expect(fable.effort).toBe('medium')
  const fork = await callAgent($, world, { subagent_type: 'fork' })
  expect('model' in fork).toBe(false)
  expect('effort' in fork).toBe(false)
})

// ------------------------------------------------------------ what costs more

test('a role is costlier when moved up to Opus from below, or when its effort is above its default', () => {
  expect(isCostlier('explorer', { model: 'opus', effort: 'low' })).toBe(true)
  expect(isCostlier('implementer', { model: 'sonnet', effort: 'high' })).toBe(true)
  // an effort rise counts for any role, the explorer's low → medium included
  expect(isCostlier('explorer', { model: 'haiku', effort: 'medium' })).toBe(true)
  expect(isCostlier('explorer', { model: 'haiku', effort: 'high' })).toBe(true)
  // the reviewer's default is medium: high is a rise
  expect(isCostlier('reviewer', { model: 'opus', effort: 'high' })).toBe(true)
  // the defaults, a reviewer lowered, or a model below Opus at its default effort
  expect(isCostlier('reviewer', { model: 'opus', effort: 'medium' })).toBe(false)
  expect(isCostlier('reviewer', { model: 'opus', effort: 'low' })).toBe(false)
  expect(isCostlier('reviewer', { model: 'haiku', effort: 'medium' })).toBe(false)
  expect(isCostlier('implementer', { model: 'sonnet', effort: 'low' })).toBe(false)
  expect(isCostlier('explorer', { model: 'sonnet', effort: 'low' })).toBe(false)
})

test('a reviewer lowered to Opus at low says nothing of the limits', async ($, on) => {
  boot(on)
  await start($)
  await openActions($)
  // medium → high → xhigh → max → low
  await press($, 'effort-reviewer', 4)
  const shown = await block($)
  expect(shown.roles.reviewer).toEqual({ model: 'Opus', effort: 'low' })
  expect(shown.reset).toBe('Restablecer')
  expect(shown.texts.some(text => /gastan más/.test(text))).toBe(false)
})

test('"the costliest" stays with the reviewer only while no other role runs on as much', () => {
  expect(isCostliest(DEFAULT_MODELS, 'reviewer')).toBe(true)
  // a tie is no superlative
  const tie = { ...DEFAULT_MODELS, tester: { model: 'opus', effort: 'high' } } as const
  expect(isCostliest(tie, 'reviewer')).toBe(false)
  expect(teamDelegation(tie)).toContain('reviews a finished diff; only for non-trivial changes')
  expect(teamDelegation(tie)).not.toContain('the costliest')
  // another role on more than the reviewer lowered
  const above = { ...DEFAULT_MODELS, reviewer: { model: 'opus', effort: 'low' }, tester: { model: 'opus', effort: 'medium' } } as const
  expect(teamDelegation(above)).not.toContain('the costliest')
  // the reviewer lowered in effort but still alone on top keeps it
  expect(teamDelegation({ ...DEFAULT_MODELS, reviewer: { model: 'opus', effort: 'low' } })).toContain('the costliest, so only for')
})
