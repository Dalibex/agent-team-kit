import { expect } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'

import { clampCompactWindow, compactLabel, COMPACT_PRESETS, compactMax, parseCompactWindow } from '../hooks/state'
import { AGENT_TEAM_COMMAND, boot, onTab, openUsageFolds, PANE, start, test } from './support'
import type { World } from './support'

const ENGLISH = { LANG: 'en_US.UTF-8' } as const

// ------------------------------------------------------------ the pure part

test('a typed window reads as 300k, 300000 or 0.3M, in any case, and nothing else', () => {
  expect(parseCompactWindow('300k')).toBe(300_000)
  expect(parseCompactWindow('300000')).toBe(300_000)
  expect(parseCompactWindow('0.3M')).toBe(300_000)
  expect(parseCompactWindow(' 1m ')).toBe(1_000_000)
  expect(parseCompactWindow('450K')).toBe(450_000)
  for (const bad of ['', 'abc', '-5k', '0', 'k', '3 x']) expect(parseCompactWindow(bad), bad).toBeUndefined()
})

test('a window rounds to the nearest 100k and stays within 100k and the smaller of 1M and the model window', () => {
  expect(clampCompactWindow(340_000, 1_000_000)).toBe(300_000)
  expect(clampCompactWindow(350_000, 1_000_000)).toBe(400_000)
  expect(clampCompactWindow(20_000, 1_000_000)).toBe(100_000)
  expect(clampCompactWindow(5_000_000, 2_000_000)).toBe(1_000_000)
  expect(clampCompactWindow(800_000, 400_000)).toBe(400_000)
  // the model's window is not known yet: the 1M ceiling alone
  expect(clampCompactWindow(900_000, 0)).toBe(900_000)
  expect(compactMax(200_000)).toBe(200_000)
  expect(compactMax(0)).toBe(1_000_000)
})

test('the presets are 200k to 1M, and those above the model window are the disabled ones', () => {
  expect(COMPACT_PRESETS).toEqual([200_000, 400_000, 600_000, 800_000, 1_000_000])
  expect(COMPACT_PRESETS.filter(v => v > compactMax(400_000))).toEqual([600_000, 800_000, 1_000_000])
  expect(COMPACT_PRESETS.filter(v => v > compactMax(1_000_000))).toEqual([])
  expect(COMPACT_PRESETS.map(compactLabel)).toEqual(['200k', '400k', '600k', '800k', '1M'])
})

// ------------------------------------------------------------ the engine beneath

type Mocked = {
  /** What the context is measured against. */
  window: number
  modelWindow: number
  source: string
  model: string
  /** Each `/autocompact` the plugin ran, by its args. */
  runs: string[]
  /** The text `/autocompact` answers. */
  answer: string
  /** A message that makes `/autocompact` throw. */
  throws: string | undefined
}

/** The engine answers the breakdown with a window, and `/autocompact <tokens>` changes it. */
const engine = (on: On, world: World, over: Partial<Mocked> = {}, isListed = true): Mocked => {
  const m: Mocked = { window: 1_000_000, modelWindow: 1_000_000, source: 'model-default', model: 'claude-opus-5-5', runs: [], answer: 'Auto-compact window set.', throws: undefined, ...over }
  if (isListed) world.commands = [{ name: 'autocompact', description: 'Set the auto-compact window', source: 'builtin' }] as never
  on('session.usage', (_, e) => ({
    value: {
      startedAt: 0,
      rateLimits: [],
      context: {
        window: m.modelWindow,
        tokens: 350_000,
        percent: Math.round(350_000 / (m.modelWindow / 100)),
        ...(e.breakdown === undefined
          ? {}
          : {
              breakdown: {
                categories: [],
                totalTokens: 350_000,
                maxTokens: m.window,
                rawMaxTokens: m.window,
                autocompactSource: m.source,
                model: m.model,
                memoryFiles: [],
                mcpTools: [],
                agents: [],
                isAutoCompactEnabled: false,
              },
            }),
      },
    } as never,
  }))
  on('command.run', { command: 'autocompact' }, (_, e) => {
    m.runs.push(e.args)
    if (m.throws !== undefined) throw new Error(m.throws)
    if (!m.answer.startsWith("Couldn't")) {
      m.window = Number(e.args)
      m.source = 'settings'
    }

    return { text: m.answer }
  })

  return m
}

const find = async ($: Engine, query: Record<string, unknown>) => {
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const found = await ui.find(query as never)
  await ui.unmount()

  return found
}
const press = async ($: Engine, key: string) => {
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key })
  await ui.unmount()
}
const texts = async ($: Engine): Promise<string[]> => {
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const nodes = await ui.findAll({ type: 'Text' })
  await ui.unmount()

  return nodes.map(n => String((n as unknown as { text?: string }).text ?? ''))
}
const has = async ($: Engine, text: RegExp): Promise<boolean> => (await texts($)).some(one => text.test(one))
/** The usage tab, its breakdown read. */
const open = async ($: Engine) => {
  await start($)
  await onTab($, 'usage')
  await openUsageFolds($)
}
const typeIn = async ($: Engine, key: string, text: string) => {
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.input({ key, text })
  await ui.unmount()
}
const variantOf = async ($: Engine, key: string) => (await find($, { type: 'Button', key }))?.props.variant

// ------------------------------------------------------------ the folds

test('the usage tab opens with the context bar and its colours shown and the other sections folded; a press unfolds one', async ($, on) => {
  const world = boot(on, { env: ENGLISH })
  engine(on, world)
  await start($)
  await onTab($, 'usage')
  for (const key of ['fold-usage-context', 'fold-usage-compact', 'fold-usage-measure']) expect(await find($, { type: 'Button', key }), key).toBeDefined()
  expect(await find($, { type: 'Box', key: 'usage-bar' })).toBeDefined()
  expect(await find($, { type: 'Button', key: 'compact-200000' })).toBeUndefined()
  expect(await find($, { type: 'Button', key: 'toggle-measure' })).toBeUndefined()

  await press($, 'fold-usage-compact')
  expect(await find($, { type: 'Button', key: 'compact-200000' })).toBeDefined()
  expect(await find($, { type: 'Button', key: 'toggle-measure' })).toBeUndefined()
  await press($, 'fold-usage-compact')
  expect(await find($, { type: 'Button', key: 'compact-200000' })).toBeUndefined()
})

// ------------------------------------------------------------ the row

test('the usage tab has a Compact at row: five presets and Custom, no scope switch, and a line saying what a change applies to', async ($, on) => {
  const world = boot(on, { env: ENGLISH })
  engine(on, world)
  await open($)
  expect(await has($, /^Compact at$/)).toBe(true)
  for (const [key, label] of [['compact-200000', '200k'], ['compact-400000', '400k'], ['compact-600000', '600k'], ['compact-800000', '800k'], ['compact-1000000', '1M'], ['compact-custom', 'Custom']]) {
    expect((await find($, { type: 'Button', key }))?.props.label, key).toBe(label)
  }
  expect(await find($, { type: 'Button', key: 'compact-scope-all' })).toBeUndefined()
  expect(await find($, { type: 'Button', key: 'compact-scope-session' })).toBeUndefined()
  expect(await has($, /^Applies to claude-opus-5-5, in all sessions\.$/)).toBe(true)
  // the row wraps on a narrow pane
  expect((await find($, { type: 'Box', key: 'compact-row' }))?.props.flexWrap).toBe('wrap')
})

test('the value the context is measured against is the marked one; one off the presets marks Custom with its size', async ($, on) => {
  const world = boot(on, { env: ENGLISH })
  const m = engine(on, world, { window: 400_000, source: 'settings' })
  await open($)
  expect(await variantOf($, 'compact-400000')).toBe('primary')
  expect(await variantOf($, 'compact-200000')).toBeUndefined()
  expect(await variantOf($, 'compact-custom')).toBeUndefined()
  m.window = 300_000
  await onTab($, 'team')
  await onTab($, 'usage')
  expect(await variantOf($, 'compact-400000')).toBeUndefined()
  expect(await variantOf($, 'compact-custom')).toBe('primary')
  expect((await find($, { type: 'Button', key: 'compact-custom' }))?.props.label).toBe('Custom · 300k')
})

for (const [source, words] of [
  ['env', /CLAUDE_CODE_AUTO_COMPACT_WINDOW variable/],
  ['settings', /from your settings/],
  ['clientdata', /set for your account/],
  ['experiment', /Anthropic experiment/],
  ['model-default', /the model's own window/],
  ['unknown-model', /unknown model/],
  ['auto', /chosen automatically/],
] as const) {
  test(`the source line says in words where a ${source} window comes from`, async ($, on) => {
    const world = boot(on, { env: ENGLISH })
    engine(on, world, { source, window: 400_000 })
    await open($)
    expect(await has($, /^Now 400k: /), source).toBe(true)
    expect(await has($, words), source).toBe(true)
  })
}

test('without the autocompact command the buttons and the scope line are gone, the Now line stays', async ($, on) => {
  const world = boot(on, { env: ENGLISH })
  const m = engine(on, world, { window: 400_000, source: 'settings' }, false)
  await open($)
  expect(await has($, /^Compact at$/)).toBe(true)
  expect(await find($, { type: 'Button', key: 'compact-200000' })).toBeUndefined()
  expect(await find($, { type: 'Button', key: 'compact-custom' })).toBeUndefined()
  expect(await find($, { type: 'Box', key: 'compact-row' })).toBeUndefined()
  expect(await has($, /in all sessions/)).toBe(false)
  expect(await has($, /^Now 400k: from your settings/)).toBe(true)
  expect(m.runs).toEqual([])
})

test('a preset above the model window is dimmed with a tooltip saying why, and pressing it runs nothing', async ($, on) => {
  const world = boot(on, { env: ENGLISH })
  const m = engine(on, world, { window: 400_000, modelWindow: 400_000 })
  await open($)
  expect((await find($, { type: 'Button', key: 'compact-600000' }))?.props.dimColor).toBe(true)
  expect((await find($, { type: 'Button', key: 'compact-400000' }))?.props.dimColor).toBeUndefined()
  expect(await has($, /window is 400k: nothing above it/)).toBe(true)
  await press($, 'compact-600000')
  expect(m.runs).toEqual([])
  expect(world.toasts.at(-1)).toMatch(/window is 400k: nothing above it/)
})

test('with CLAUDE_CODE_AUTO_COMPACT_WINDOW set the row says so and the buttons do nothing', async ($, on) => {
  const world = boot(on, { env: { ...ENGLISH, CLAUDE_CODE_AUTO_COMPACT_WINDOW: '500000' } })
  const m = engine(on, world, { window: 500_000, source: 'env' })
  await open($)
  expect(await has($, /Set by the CLAUDE_CODE_AUTO_COMPACT_WINDOW variable/)).toBe(true)
  expect((await find($, { type: 'Button', key: 'compact-200000' }))?.props.dimColor).toBe(true)
  await press($, 'compact-200000')
  expect(m.runs).toEqual([])
  expect(world.toasts.at(-1)).toMatch(/CLAUDE_CODE_AUTO_COMPACT_WINDOW/)
})

// ------------------------------------------------------------ the command

test('a preset runs /autocompact with its tokens, toasts the value and the row then shows it', async ($, on) => {
  const world = boot(on, { env: ENGLISH })
  const m = engine(on, world)
  await open($)
  await press($, 'compact-600000')
  expect(m.runs).toEqual(['600000'])
  expect(world.toasts.at(-1)).toBe('Compaction window set to 600k.')
  expect(await variantOf($, 'compact-600000')).toBe('primary')
  expect(await has($, /^Now 600k: from your settings/)).toBe(true)
})

test("an answer starting with Couldn't is a toast with it and the row keeps its old value", async ($, on) => {
  const world = boot(on, { env: ENGLISH })
  const m = engine(on, world, { window: 400_000, source: 'settings', answer: "Couldn't save setting: EACCES" })
  await open($)
  await press($, 'compact-200000')
  expect(m.runs).toEqual(['200000'])
  expect(world.toasts.at(-1)).toContain("Couldn't save setting: EACCES")
  expect(await variantOf($, 'compact-400000')).toBe('primary')
  expect(await variantOf($, 'compact-200000')).toBeUndefined()
})

test('a command that throws is a toast too', async ($, on) => {
  const world = boot(on, { env: ENGLISH })
  engine(on, world, { throws: 'no such command' })
  await open($)
  await press($, 'compact-200000')
  expect(world.toasts.at(-1)).toContain('Could not set the compaction window: ')
})

test('nothing but the command is run: no config.set of the window', async ($, on) => {
  const world = boot(on, { env: ENGLISH })
  const m = engine(on, world)
  let reads = 0
  on('config.set', (_, e) => {
    reads++

    return { value: e.value }
  })
  await open($)
  await press($, 'compact-400000')
  expect(m.runs).toEqual(['400000'])
  expect(reads).toBe(0)
})

// ------------------------------------------------------------ custom

test('Custom opens a field: 300k, 0.3M and 300000 all run 300000; 340k rounds to 300k; 5M clamps to the model window', async ($, on) => {
  const world = boot(on, { env: ENGLISH })
  const m = engine(on, world)
  await open($)
  expect(await find($, { type: 'Input', key: 'compact-input' })).toBeUndefined()
  await press($, 'compact-custom')
  expect(await find($, { type: 'Input', key: 'compact-input' })).toBeDefined()
  for (const typed of ['300k', '0.3M', '300000', '340k', '5M']) await typeIn($, 'compact-input', typed)
  expect(m.runs).toEqual(['300000', '300000', '300000', '300000', '1000000'])
})

test('Custom clamps to a small model window; text that is no size and a window under 100k are toasts, nothing run', async ($, on) => {
  const world = boot(on, { env: ENGLISH })
  const m = engine(on, world, { window: 400_000, modelWindow: 400_000 })
  await open($)
  await press($, 'compact-custom')
  await typeIn($, 'compact-input', '900k')
  expect(m.runs).toEqual(['400000'])
  await typeIn($, 'compact-input', 'lots')
  expect(m.runs).toHaveLength(1)
  expect(world.toasts.at(-1)).toMatch(/300k, 300000 or 0\.3M/)
  await typeIn($, 'compact-input', '50k')
  expect(m.runs).toHaveLength(1)
  expect(world.toasts.at(-1)).toBe('The window must be at least 100k.')
  await typeIn($, 'compact-input', '99999')
  expect(m.runs).toHaveLength(1)
  expect(world.toasts.at(-1)).toBe('The window must be at least 100k.')
})

// ------------------------------------------------------------ the amber guard

/** What the prompt carries about the context, after the engine measured 350k tokens. */
const contextLine = async ($: Engine, world: World): Promise<string[]> => {
  await $.session.measure({ context: { window: 1_000_000, tokens: 350_000, percent: 35 }, rateLimits: [], changed: ['context'] } as never)
  await $.prompt.submit({ text: 'uno', origin: { kind: 'composer' }, wait: false } as never)

  return [...(world.submitted.at(-1)?.context ?? [])]
}

test('after the window is changed from the pane the amber guard measures against the new one', async ($, on) => {
  const world = boot(on, { env: ENGLISH })
  engine(on, world)
  await open($)
  expect(await contextLine($, world)).toEqual([])
  await press($, 'compact-400000')
  expect(await contextLine($, world)).toEqual(['Context at 88% (amber): finish the current topic before starting another.'])
})

test('a typed /autocompact makes the amber guard measure against the new window; one that could not save leaves it', async ($, on) => {
  const world = boot(on, { env: ENGLISH })
  const m = engine(on, world)
  await open($)
  expect(await contextLine($, world)).toEqual([])
  await $.command.run({ ...AGENT_TEAM_COMMAND, command: 'autocompact', args: '400000' })
  expect(m.runs).toEqual(['400000'])
  expect(await contextLine($, world)).toEqual(['Context at 88% (amber): finish the current topic before starting another.'])

  // the answer says it could not save: the window the engine measures against stays, and so does the limit read
  m.answer = "Couldn't save setting: EACCES"
  m.window = 1_000_000
  await $.command.run({ ...AGENT_TEAM_COMMAND, command: 'autocompact', args: '200000' })
  expect(await contextLine($, world)).toEqual(['Context at 88% (amber): finish the current topic before starting another.'])
})
