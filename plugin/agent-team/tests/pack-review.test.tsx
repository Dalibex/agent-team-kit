import { expect } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { setupPrompt } from '../hooks/state'
import { boot as bootBase, PANE, SPANISH, test } from './support'
import type { World } from './support'

/** What the prompt box was filled with. */
const box: { texts: string[] } = { texts: [] }
const boot = (on: Parameters<typeof bootBase>[0], options: Parameters<typeof bootBase>[1] = {}): World => {
  box.texts = []
  on('prompt.read', () => ({ value: { text: '', cursor: 0 } }) as never)
  on('prompt.fill', (_, e) => {
    box.texts.push(e.text)

    return { isFilled: true } as never
  })

  return bootBase(on, { ...options, env: { ...SPANISH, ...options.env }, store: { tab: 'skills', ...options.store } })
}

/** Calls the model's pack tool as the main session does. */
const packTool = ($: Engine, input: Record<string, unknown>) => $.tool.call({ tool: 'mcp__agent-team__skill_packs', ...input } as never)

/** Presses the Buttons keyed `keys` in turn, each on a fresh drawing, as clicks in the pane do. */
const press = async ($: Engine, ...keys: string[]): Promise<void> => {
  for (const key of keys) {
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    await ui.press({ key })
    await ui.unmount()
  }
}

/** Whether the pane draws a Text matching `text` now. */
const draws = async ($: Engine, text: RegExp): Promise<boolean> => {
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const found = (await ui.find({ type: 'Text', text })) !== undefined
  await ui.unmount()

  return found
}

const COMMANDS = [
  { name: 'java-build', description: 'Builds Java', source: 'plugin' },
  { name: 'docker-compose', description: 'Compose files', source: 'plugin' },
]

const STORE = {
  skillPacks2: [{ id: 'java', name: 'Backend Java', skills: ['java-build', 'docker-compose'] }],
  armedByProject: {
    '/jarvis': { skills: [], packs: ['java'], at: 2 },
    '/web': { skills: [], packs: ['java'], at: 1 },
  },
  packZones: { '/urban': { java: ['api/**'] } },
  // set up already, so no setup card stands in the way
  projectSetup: { '/jarvis': { fingerprint: 'x', at: 1, never: true } },
}

test('a split marks every other project it carried picks or zones to for a review, naming the packs that came', async ($, on) => {
  const world = boot(on, { store: structuredClone(STORE) })
  world.commands = COMMANDS as never
  await $.session.start({ cwd: '/web', surface: 'desktop', isInteractive: true })
  await packTool($, { action: 'split', pack: 'java', skills: ['docker-compose'], into: 'Docker' })
  // the project the split was made in is not marked: the person is there
  expect(world.stored.packReview).toEqual({ '/jarvis': { packs: ['Docker'], at: expect.any(Number) }, '/urban': { packs: ['Docker'], at: expect.any(Number) } })
  expect(answeredText(await packTool($, { action: 'split', pack: 'java', skills: ['java-build'], into: 'Java' }))).toContain('will offer to review')
  expect((world.stored.packReview as Record<string, { packs: string[] }>)['/jarvis']?.packs).toEqual(['Docker', 'Java'])
})

const answeredText = (ran: unknown): string => {
  const r = ran as { text?: string; result?: unknown }

  return r.text ?? (typeof r.result === 'string' ? r.result : '')
}

test('a project marked for review shows a card that fills the setup prompt with its packs step and clears the mark', async ($, on) => {
  const world = boot(on, { store: { ...structuredClone(STORE), packReview: { '/jarvis': { packs: ['Docker', 'Java'], at: 5 } } } })
  await $.session.start({ cwd: '/jarvis', surface: 'desktop', isInteractive: true })
  expect(await draws($, /Tus packs se reorganizaron: este proyecto ahora también elige Docker, Java/)).toBe(true)
  await press($, 'review-run')
  expect(box.texts.at(-1)?.trim()).toBe(setupPrompt('es', ['packs']))
  expect(world.stored.packReview).toEqual({})
  expect(await draws($, /Tus packs se reorganizaron/)).toBe(false)
})

test('Not now on the review card clears the mark without filling anything', async ($, on) => {
  const world = boot(on, { store: { ...structuredClone(STORE), packReview: { '/jarvis': { packs: ['Docker'], at: 5 }, '/urban': { packs: ['Docker'], at: 5 } } } })
  await $.session.start({ cwd: '/jarvis', surface: 'desktop', isInteractive: true })
  await press($, 'review-later')
  expect(box.texts).toEqual([])
  // another project's mark stays
  expect(world.stored.packReview).toEqual({ '/urban': { packs: ['Docker'], at: 5 } })
})

test('the setup prompt compares with the audit too and points to the organizer for messy packs', () => {
  expect(setupPrompt('en')).toContain('use skill_packs list and skill_packs audit')
  expect(setupPrompt('en')).toContain('Organize packs')
  expect(setupPrompt('es')).toContain('usa skill_packs list y skill_packs audit')
  expect(setupPrompt('es')).toContain('Organizar packs')
})
