import { expect } from 'claude-code/testing'
import { boot, spawn, start, test } from './support'

test('AGENT_TEAM_MEASURE=1 keeps the measuring flag on the status line, idle or busy', async ($, on) => {
  const world = boot(on, { env: { AGENT_TEAM_MEASURE: '1' } })
  await start($)
  await world.clock.settle()
  expect(world.statuses[world.statuses.length - 1]).toBe('agent team: 📏 medición activa')
  await spawn($, 'a1', 'Explore')
  expect(world.statuses[world.statuses.length - 1]).toBe('agent team: 📏 medición activa · 1 agente trabajando')
})

test('without AGENT_TEAM_MEASURE an idle session pins no status line', async ($, on) => {
  const world = boot(on)
  await start($)
  await world.clock.settle()
  expect(world.statuses.filter(s => s !== undefined)).toEqual([])
})
