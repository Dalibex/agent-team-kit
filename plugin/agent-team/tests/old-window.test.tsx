import { expect } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { boot, MANIFEST_VERSION, PANE, start, test } from './support'
import type { World } from './support'

/** A window left open on an older version while another one runs a newer one: it says so, and offers to reload. */

const NEWER = '9.9.0'

/** A window on `version` starts a session now, as its own start leaves it in the store. */
const startsElsewhere = async (world: World, version: string): Promise<void> => {
  await world.clock.advance(1000)
  world.stored.runningVersion = { version, at: world.clock.now() }
}

const ask = ($: Engine) => $.prompt.submit({ text: 'go', origin: { kind: 'composer' }, wait: false } as never)

/** The strip's line about the other window, and whether its button is there. */
const strip = async ($: Engine): Promise<{ line: string | undefined; canReload: boolean; canUpdate: boolean }> => {
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const line = (await ui.find({ type: 'Text', text: /Otra ventana/ }))?.text
  const canReload = (await ui.find({ type: 'Button', key: 'window-reload' })) !== undefined
  const canUpdate = (await ui.find({ type: 'Button', key: 'update-now' })) !== undefined
  await ui.unmount()

  return { line, canReload, canUpdate }
}

test('a start leaves its version in the store; an older one never takes a newer one’s place', async ($, on) => {
  const world = boot(on)
  await start($)
  expect(world.stored.runningVersion).toEqual({ version: MANIFEST_VERSION, at: expect.any(Number) })
  const newer = { version: NEWER, at: 1 }
  world.stored.runningVersion = newer
  await start($)
  expect(world.stored.runningVersion).toEqual(newer)
})

test('a window on an older version says so at its next prompt, once in a toast, and a press reloads the plugins', async ($, on) => {
  const world = boot(on)
  let reloads = 0
  on('command.run', { command: 'reload-plugins' }, () => {
    reloads += 1

    return { text: '' }
  })
  await start($)
  expect((await strip($)).line).toBeUndefined()
  await startsElsewhere(world, NEWER)
  await ask($)
  expect(await strip($)).toEqual({ line: `Otra ventana usa agent-team ${NEWER} y esta sigue en la ${MANIFEST_VERSION}.`, canReload: true, canUpdate: false })
  await ask($)
  // a store that cannot be read at one prompt is no answer: the notice stays, and is not said again after it
  world.failStoreGet = key => key === 'runningVersion'
  await ask($)
  expect((await strip($)).canReload).toBe(true)
  world.failStoreGet = undefined
  await ask($)
  expect(world.toasts.filter(text => text.includes(NEWER))).toHaveLength(1)
  // a /clear starts a session in the same process, still on the old code
  await start($)
  expect((await strip($)).canReload).toBe(true)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'window-reload' })
  await ui.unmount()
  await world.clock.advance(1)
  await world.clock.settle()
  expect(reloads).toBe(1)
})

test('the same version, an older one, and a newer one used before this window opened say nothing', async ($, on) => {
  const world = boot(on, { store: { runningVersion: { version: NEWER, at: 1 } } })
  await start($)
  await ask($)
  // gone back to an older version on purpose: the newer one ran before, not now
  expect((await strip($)).line).toBeUndefined()
  for (const version of [MANIFEST_VERSION, '0.1.0', 'nightly']) {
    await startsElsewhere(world, version)
    await ask($)
    expect((await strip($)).line).toBeUndefined()
  }
  expect(world.toasts).toEqual([])
})
