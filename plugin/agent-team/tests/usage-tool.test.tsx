import { expect } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { boot, spawn, start, test } from './support'
import type { World } from './support'

const HOUR = 60 * 60 * 1000
const USAGE = 'mcp__agent-team__usage'

/** A measurement as the engine pushes it: the five-hour window at `percent`, the week at 18, a context of 31 %. */
const measure = ($: Engine, world: World, percent: number): Promise<unknown> =>
  $.session.measure({
    context: { window: 200_000, tokens: 62_000, percent: 31 },
    rateLimits: [
      { kind: 'five_hour', percentUsed: percent, resetsAt: new Date(world.clock.now() + 2 * HOUR + 13 * 60_000).toISOString() },
      { kind: 'seven_day', percentUsed: 18 },
    ],
    changed: ['rateLimits', 'context'],
  } as never)

const asked = async ($: Engine): Promise<string> => {
  const ran = (await $.tool.call({ tool: USAGE } as never)) as { deny?: string; result?: unknown }

  return ran.deny ?? (typeof ran.result === 'string' ? ran.result : '')
}

test('the usage tool is registered behind ToolSearch, so it costs no prompt until used', async ($, on) => {
  const world = boot(on)
  await start($)
  expect(world.tools.find(one => one.name === 'usage')?.isDeferred).not.toBe(false)
})

test('the usage tool tells the five-hour window, the week, the context and the time, in English', async ($, on) => {
  const world = boot(on)
  await start($)
  await measure($, world, 42)

  const text = await asked($)
  expect(text).toContain('5-hour window: 42% used, resets in 2 h 13 min')
  expect(text).toContain('Week: 18% used')
  expect(text).toContain('Context: 62k of 200k tokens (31%)')
  expect(text).toMatch(/Time now: \d\d:\d\d/)
})

test('the usage tool names the running team agents by role', async ($, on) => {
  const world = boot(on)
  await start($)
  await measure($, world, 10)
  await spawn($, 'a1', 'agent-team:implementer')
  await spawn($, 'x1', 'agent-team:explorer')

  expect(await asked($)).toContain('Team agents running: 2 (explorer, implementer)')
})

test('before any measurement the usage tool says there are no figures yet instead of inventing them', async ($, on) => {
  boot(on)
  await start($)

  const text = await asked($)
  expect(text).toContain('No usage figures yet')
  expect(text).not.toContain('% used')
})

// The desktop app can drop the last of the tools registered in a row at session start (seen 2026-12-11: the server
// kept three of four), while the same registrations mid-session all land. The first main turn declares them again.
test("the first main turn declares the kit's tools again, once, so one dropped at session start comes back", async ($, on) => {
  const world = boot(on)
  await start($)
  const names = ['skill_packs', 'team_board', 'handover', 'usage']
  const count = (name: string): number => world.tools.filter(one => one.name === name).length
  expect(names.map(count)).toEqual([1, 1, 1, 1])

  await $.turn.start({ text: 'an agent turn', turnId: 'a-1', agentId: 'a1' } as never)
  expect(names.map(count)).toEqual([1, 1, 1, 1])

  await $.turn.start({ text: 'first', turnId: 'main-1' } as never)
  expect(names.map(count)).toEqual([2, 2, 2, 2])

  await $.turn.start({ text: 'second', turnId: 'main-2' } as never)
  expect(names.map(count)).toEqual([2, 2, 2, 2])
})
