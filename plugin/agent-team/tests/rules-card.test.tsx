import { expect } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { textHash } from '../hooks/state'
import { RULES_END, RULES_START, RULES_TEXT, rulesBlock, SHIPPED_BEFORE, SLIM_TEXT } from '../hooks/rules'
import { AGENT_TEAM_COMMAND, boot, PANE, start, test } from './support'
import type { World } from './support'

/** The card that offers the plugin's new team rules to a CLAUDE.md that holds older ones. */

const HOME = '/home/ana'
const FILE = `${HOME}/.claude/CLAUDE.md`
const blockOf = (inner: string): string => `${RULES_START}\n${inner}\n${RULES_END}`
/** A file with the person's own text around the block. */
const fileWith = (inner: string): string => `# Mine\n\nBe brief.\n\n${blockOf(inner)}\n\n## After\n`
const OLDER = SHIPPED_BEFORE.at(-1) ?? ''
const EDITED = `${OLDER}\n\nNever on Fridays.`

const buttons = async ($: Engine): Promise<Record<string, string>> => {
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const found = (await ui.findAll({ type: 'Button' })).map(b => [String(b.props.key ?? ''), String(b.props.label)] as const)
  await ui.unmount()

  return Object.fromEntries(found.filter(([key]) => key.startsWith('rules-')))
}

const press = async ($: Engine, key: string): Promise<void> => {
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key })
  await ui.unmount()
}

const backupsOf = (world: World): string[] => world.written.filter(path => path.includes('.agent-team-'))

test('every text shipped before raises the card, whatever the line breaks; one press puts the new one in and leaves a copy', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  for (const inner of [...SHIPPED_BEFORE, OLDER.replace(/\n/g, '\r\n')]) {
    const isCrlf = inner.includes('\r\n')
    const before = isCrlf ? fileWith(OLDER).replace(/\n/g, '\r\n') : fileWith(inner)
    world.files[FILE] = before
    world.written.length = 0
    await start($)
    expect(await buttons($)).toEqual({ 'rules-update': 'Actualizar reglas', 'rules-later': 'Ahora no' })
    // nothing is written before the press
    expect(world.written).toEqual([])
    await press($, 'rules-update')
    expect(world.files[FILE]).toBe(isCrlf ? fileWith(RULES_TEXT).replace(/\n/g, '\r\n') : fileWith(RULES_TEXT))
    expect(backupsOf(world)).toHaveLength(1)
    expect(world.files[backupsOf(world)[0] ?? '']).toBe(before)
    expect(world.toasts.at(-1)).toContain('actualizadas')
    expect(await buttons($)).toEqual({})
    delete world.stored.rulesSeen
    // the clock stands still here, so a copy's name would be used again
    for (const path of backupsOf(world)) delete world.files[path]
  }
})

test('rules up to date, the one-line pointer, no rules and no file raise nothing', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  for (const text of [`${rulesBlock()}\n`, fileWith(SLIM_TEXT), '# Mine\n', `${RULES_START}\nno end\n`, undefined]) {
    if (text === undefined) delete world.files[FILE]
    else world.files[FILE] = text
    await start($)
    expect(await buttons($)).toEqual({})
  }
  expect(world.written).toEqual([])
})

test('Not now keeps the card away until the rules change again, and writes nothing in the file', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files[FILE] = fileWith(OLDER)
  await start($)
  await press($, 'rules-later')
  expect(await buttons($)).toEqual({})
  await start($)
  expect(await buttons($)).toEqual({})
  expect(world.files[FILE]).toBe(fileWith(OLDER))
  // the next version ships another text: what was answered was for this one
  world.stored.rulesSeen = ['an earlier text']
  await start($)
  expect(Object.keys(await buttons($))).toContain('rules-update')
})

test('a block the person edited is told apart: the card says the update would replace their edits, once per text', async ($, on) => {
  const world = boot(on, { env: { HOME, LANG: 'en_US.UTF-8' } })
  world.files[FILE] = fileWith(EDITED)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const card = await ui.find({ type: 'Box', key: 'rules-offer' })
  expect(card).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /your own edits/ })).toBeDefined()
  await ui.unmount()
  expect(await buttons($)).toEqual({ 'rules-update': 'Replace my edits', 'rules-later': 'Keep mine' })
  await press($, 'rules-later')
  await start($)
  expect(await buttons($)).toEqual({})
  expect(world.files[FILE]).toBe(fileWith(EDITED))
})

test('a block edited after it was up to date is the person’s business: no card until the plugin ships other rules', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files[FILE] = fileWith(RULES_TEXT)
  await start($)
  world.files[FILE] = fileWith(`${RULES_TEXT}\n\nNever on Fridays.`)
  await start($)
  expect(await buttons($)).toEqual({})
})

test('edits made while the card waits are never replaced by that press: the card changes to say so', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files[FILE] = fileWith(OLDER)
  await start($)
  world.files[FILE] = fileWith(EDITED)
  await press($, 'rules-update')
  expect(world.files[FILE]).toBe(fileWith(EDITED))
  expect((await buttons($))['rules-update']).toBe('Sustituir lo mío')
  // now the button says what it does
  await press($, 'rules-update')
  expect(world.files[FILE]).toBe(fileWith(RULES_TEXT))
  expect(world.files[backupsOf(world)[0] ?? '']).toBe(fileWith(EDITED))
})

/** What another version of the plugin keeps once it saw `text`, its own rules, in the file. */
const seenBy = (text: string): string => textHash(text)
const LATER = `${RULES_TEXT}\n\nA rule of a later version.`

test('the rules a later version put in are not taken for the person’s edits, so an older window never offers its own back', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files[FILE] = fileWith(LATER)
  world.stored.rulesSeen = [seenBy(LATER)]
  await start($)
  expect(await buttons($)).toEqual({})
})

test('what a later version was answered stays answered while an older window finds its own rules up to date', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  // the person kept these rules when a later version offered its own
  world.files[FILE] = fileWith(RULES_TEXT)
  world.stored.rulesSeen = [seenBy(LATER)]
  await start($)
  expect(world.stored.rulesSeen).toEqual([seenBy(LATER), seenBy(RULES_TEXT)])
})

test('a press in one window after Not now in another still updates, and one that writes nothing says why', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files[FILE] = fileWith(OLDER)
  await start($)
  // Not now, pressed in another window
  world.stored.rulesSeen = [seenBy(RULES_TEXT)]
  await press($, 'rules-update')
  expect(world.files[FILE]).toBe(fileWith(RULES_TEXT))
  // the file cannot be read at the press
  world.files[FILE] = fileWith(OLDER)
  delete world.stored.rulesSeen
  await start($)
  world.failRead = path => path === FILE
  world.toasts.length = 0
  await press($, 'rules-update')
  expect(world.toasts).toEqual(['Las reglas de tu CLAUDE.md ya no están como decía la tarjeta: no he cambiado nada.'])
  world.failRead = undefined
  expect(world.files[FILE]).toBe(fileWith(OLDER))
})

test('a card left open in an older window never writes over the rules a later version put in meanwhile', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  for (const before of [OLDER, EDITED]) {
    world.files[FILE] = fileWith(before)
    delete world.stored.rulesSeen
    await start($)
    // the other window, on a later version, is the one that updates the block
    world.files[FILE] = fileWith(LATER)
    world.stored.rulesSeen = [seenBy(LATER)]
    world.toasts.length = 0
    await press($, 'rules-update')
    expect(world.files[FILE]).toBe(fileWith(LATER))
    expect(world.toasts).toHaveLength(1)
    expect(await buttons($)).toEqual({})
  }
})

test('a store that cannot be read raises no card over unknown rules, and its press writes nothing', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files[FILE] = fileWith(LATER)
  world.stored.rulesSeen = [seenBy(RULES_TEXT), seenBy(LATER)]
  world.failStoreGet = key => key === 'rulesSeen'
  await start($)
  expect(await buttons($)).toEqual({})
  // the card was there before the store failed
  world.failStoreGet = undefined
  world.files[FILE] = fileWith(EDITED)
  delete world.stored.rulesSeen
  await start($)
  world.failStoreGet = key => key === 'rulesSeen'
  await press($, 'rules-update')
  expect(world.files[FILE]).toBe(fileWith(EDITED))
  world.failStoreGet = undefined
  await press($, 'rules-update')
  expect(world.files[FILE]).toBe(fileWith(RULES_TEXT))
})

test('a write that fails keeps the card and says why', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files[FILE] = fileWith(OLDER)
  await start($)
  world.failWrite = path => path === FILE
  await press($, 'rules-update')
  expect(world.toasts.at(-1)).toContain(FILE)
  expect(Object.keys(await buttons($))).toContain('rules-update')
})

test('the command that updates the rules takes the card away too', async ($, on) => {
  const world = boot(on, { env: { HOME } })
  world.files[FILE] = fileWith(OLDER)
  await start($)
  await $.command.run({ ...AGENT_TEAM_COMMAND, args: 'rules' })
  expect(world.files[FILE]).toBe(fileWith(RULES_TEXT))
  expect(await buttons($)).toEqual({})
})
