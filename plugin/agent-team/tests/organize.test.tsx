import { expect } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { organizePrompt } from '../hooks/state'
import { AGENT_TEAM_COMMAND, boot as bootBase, PANE, SPANISH, test } from './support'
import type { World } from './support'

/** What the prompt box was filled with, and what it holds before. */
const box: { texts: string[]; draft: string } = { texts: [], draft: '' }
const boot = (on: Parameters<typeof bootBase>[0], options: Parameters<typeof bootBase>[1] = {}): World => {
  box.texts = []
  box.draft = ''
  on('prompt.read', () => ({ value: { text: box.draft, cursor: box.draft.length } }) as never)
  on('prompt.fill', (_, e) => {
    box.texts.push(e.text)

    return { isFilled: true } as never
  })

  return bootBase(on, { ...options, env: { ...SPANISH, ...options.env }, store: { tab: 'skills', ...options.store } })
}

const started = ($: Engine) => $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })

/** Presses the Buttons keyed `keys` in turn, each on a fresh drawing, as clicks in the pane do. */
const press = async ($: Engine, ...keys: string[]): Promise<void> => {
  for (const key of keys) {
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    await ui.press({ key })
    await ui.unmount()
  }
}

const run = async ($: Engine, args: string): Promise<string> => String((await $.command.run({ ...AGENT_TEAM_COMMAND, args } as never)).text)

const STORE = { skillPacks2: [{ id: 'base', name: 'Base', skills: ['tdd'] }] }

test('the organizer prompt runs the audit, proposes one plan with abouts in both languages, and waits for the OK before splitting', () => {
  for (const lang of ['en', 'es'] as const) {
    const text = organizePrompt(lang)
    expect(text).toContain('skill_packs audit')
    expect(text).toContain('skill_packs split')
    expect(text.split('\n').length).toBeGreaterThan(5)
  }
  expect(organizePrompt('es')).toContain('sin cambiar nada hasta que yo diga que sí')
  expect(organizePrompt('es')).toContain('en inglés y en mi idioma')
  expect(organizePrompt('en')).toContain('in English and in my language')
  expect(organizePrompt('en')).toContain('never remove and add')
})

test('in edit mode, Organize packs puts the organizer prompt in the prompt box', async ($, on) => {
  const world = boot(on, { store: STORE })
  await started($)
  await press($, 'skills-edit', 'packs-organize')
  expect(box.texts.at(-1)?.trim()).toBe(organizePrompt('es'))
  expect(world.toasts.at(-1)).toContain('Enter')
})

test('Organize packs never writes over a draft in the prompt box', async ($, on) => {
  const world = boot(on, { store: STORE })
  box.draft = 'mi borrador'
  await started($)
  await press($, 'skills-edit', 'packs-organize')
  expect(box.texts).toEqual([])
  expect(world.toasts.at(-1)).toContain('bórralo')
})

test('/agent-team packs fills the organizer prompt as the button does', async ($, on) => {
  boot(on, { store: STORE })
  await started($)
  expect(await run($, 'packs')).toContain('Enter')
  expect(box.texts.at(-1)?.trim()).toBe(organizePrompt('es'))
})
