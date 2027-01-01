import { expect } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import { MEASURE_KEY } from '../hooks/state'
import { AGENT_TEAM_COMMAND, PANE, boot as bootEngine, finish, onTab, spawn, start, test, usage, openUsageFolds } from './support'

/** The engine beneath the plugin, with the end of a session answered as the engine does. */
const boot = (on: Parameters<typeof bootEngine>[0], options?: Parameters<typeof bootEngine>[1]) => {
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))

  return bootEngine(on, options)
}

const CONFIG = '/fake/config'
const LEDGER = `${CONFIG}/agent-team/runs/ledger.jsonl`
const env = { CLAUDE_CONFIG_DIR: CONFIG }

const endSession = ($: Engine, sessionId = 's1') => $.session.end({ reason: 'other', sessionId, resume: { id: sessionId } })

/** The ledger's lines, each parsed. */
const ledgerOf = (world: ReturnType<typeof boot>): Record<string, unknown>[] =>
  (world.files[LEDGER] ?? '')
    .split('\n')
    .filter(line => line !== '')
    .map(line => JSON.parse(line) as Record<string, unknown>)

/** A press on a button of the pane, as a click does. */
const press = async ($: Engine, key: string): Promise<void> => {
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key })
  await ui.unmount()
}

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

// ------------------------------------------------------------ the toggle

test('measuring turned on in an earlier session shows on the status line from the start', async ($, on) => {
  const world = boot(on, { store: { [MEASURE_KEY]: true } })
  await start($)
  await world.clock.settle()
  expect(world.statuses[world.statuses.length - 1]).toBe('agent team: 📏 medición activa')
})

test('the Usage tab has a Measurement row whose button turns measuring on and off, kept in the store', async ($, on) => {
  const world = boot(on)
  await start($)
  await onTab($, 'usage')
  await openUsageFolds($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /^Medición$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /ledger\.jsonl/ })).toBeDefined()
  expect(String((await ui.find({ type: 'Button', key: 'toggle-measure' }))?.props.label)).toBe('Activar')
  await ui.unmount()

  await press($, 'toggle-measure')
  expect(world.stored[MEASURE_KEY]).toBe(true)
  expect(world.statuses[world.statuses.length - 1]).toBe('agent team: 📏 medición activa')
  const after = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(String((await after.find({ type: 'Button', key: 'toggle-measure' }))?.props.label)).toBe('Desactivar')
  await after.unmount()

  await press($, 'toggle-measure')
  expect(world.stored[MEASURE_KEY]).toBe(false)
  expect(world.statuses[world.statuses.length - 1]).toBeUndefined()
})

test('with AGENT_TEAM_MEASURE=1 the row says the variable forces it and offers no button', async ($, on) => {
  boot(on, { env: { AGENT_TEAM_MEASURE: '1' } })
  await start($)
  await onTab($, 'usage')
  await openUsageFolds($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Button', key: 'toggle-measure' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /AGENT_TEAM_MEASURE/ })).toBeDefined()
  await ui.unmount()
})

// ------------------------------------------------------------ the ledger

test('with measuring off a session end writes no ledger line', async ($, on) => {
  const world = boot(on, { env })
  await start($)
  await finish($, undefined, 'answer', usage('claude-opus-5-5', 1000, 100))
  await endSession($)
  expect(world.written.filter(path => path === LEDGER)).toEqual([])
})

test('with measuring on, a session without the team still writes its line: the control case', async ($, on) => {
  const world = boot(on, { env, store: { [MEASURE_KEY]: true } })
  await start($)
  await finish($, undefined, 'answer', usage('claude-opus-5-5', 1000, 100))
  await endSession($)

  const lines = ledgerOf(world)
  expect(lines).toHaveLength(1)
  const line = lines[0] as Record<string, unknown>
  expect(line.v).toBe(1)
  expect(line.sessionId).toBe('s1')
  expect(line.folder).toBe('/')
  expect(line.hasTeam).toBe(false)
  expect(line.roles).toEqual({})
  expect(line.turns).toBe(1)
  expect(line.compactions).toBe(0)
  expect(line.coordination).toBe(0)
  expect(typeof line.at).toBe('string')
  expect(new Date(line.at as string).getTime()).toBe(world.clock.now())
  const byModel = line.byModel as Record<string, { tokens: Record<string, number>; usd: number }>
  expect(byModel['claude-opus-5-5']?.tokens).toEqual({ input: 1000, output: 100, cacheRead: 0, cacheWrite: 0 })
  // 1000 input at $4/M and 100 output at $20/M
  expect(byModel['claude-opus-5-5']?.usd).toBe(0.006)
  expect(line.usd).toBe(0.006)
  expect((line.estimatedSavings as { usd: number }).usd).toBe(0)
})

test('with measuring on, a session that ends without a turn or a cost writes no ledger line', async ($, on) => {
  // An old session reopened and closed again ends with nothing to measure: its line would only skew the counts.
  const world = boot(on, { env, store: { [MEASURE_KEY]: true } })
  await start($)
  await endSession($)
  expect(world.written.filter(path => path === LEDGER)).toEqual([])
})

test('with measuring on, the ledger prices one-hour cache writes at 2 × input and keeps them in the tokens', async ($, on) => {
  const world = boot(on, { env, store: { [MEASURE_KEY]: true } })
  await start($)
  await finish($, undefined, 'answer', { ...usage('claude-opus-5-5', 0, 0, 1000), ephemeral_5m_input_tokens: 400, ephemeral_1h_input_tokens: 600 })
  await endSession($)

  const byModel = ledgerOf(world)[0]?.byModel as Record<string, { tokens: Record<string, number>; usd: number }>
  expect(byModel['claude-opus-5-5']?.tokens).toEqual({ input: 0, output: 0, cacheRead: 0, cacheWrite: 1000, cacheWrite1h: 600 })
  // 400 five-minute writes at $5/M and 600 one-hour writes at $8/M
  expect(byModel['claude-opus-5-5']?.usd).toBe(0.0068)
})

test('with measuring on, a session with the team writes each role\'s runs, rounds and tokens; later sessions add lines', async ($, on) => {
  const world = boot(on, { env: { ...env, AGENT_TEAM_MEASURE: '1' } })
  await start($)
  await spawn($, 'a1', 'agent-team:implementer')
  await finish($, 'a1', 'answer', usage('claude-sonnet-5-5', 2000, 500))
  await spawn($, 'x1', 'Explore')
  await finish($, 'x1', 'answer', usage('claude-haiku-5-5', 300, 30))
  await endSession($)

  const [line] = ledgerOf(world)
  expect(line?.hasTeam).toBe(true)
  expect(line?.roles).toEqual({ implementer: { runs: 1, rounds: 0, tokens: 2500, models: { 'claude-sonnet-5-5': { runs: 1, rounds: 0, tokens: 2500 } } } })
  expect(Object.keys(line?.byModel as object).sort()).toEqual(['claude-haiku-5-5', 'claude-sonnet-5-5'])
  expect(line).not.toHaveProperty('prompt')

  await endSession($, 's2')
  const lines = ledgerOf(world)
  expect(lines.map(one => one.sessionId)).toEqual(['s1', 's2'])
})

test('a ledger write that fails is logged to the debug log, and the session end goes on', async ($, on) => {
  const world = boot(on, { env, store: { [MEASURE_KEY]: true } })
  await start($)
  await finish($, undefined, 'answer', usage('claude-opus-5-5', 1000, 100))
  world.failWrite = path => path === LEDGER
  await endSession($)
  expect(world.files[LEDGER]).toBeUndefined()
  expect(world.logs.some(text => text.includes('ledger'))).toBe(true)
})

// ------------------------------------------------------------ what was used

const PACKS = 'mcp__agent-team__skill_packs'
const USAGE = 'mcp__agent-team__usage'

test('with measuring on, the ledger counts the pane\'s functions the session used, and only those', async ($, on) => {
  const world = boot(on, { env, store: { [MEASURE_KEY]: true } })
  await start($)
  await $.tool.call({ tool: PACKS, action: 'list' } as never)
  await $.tool.call({ tool: USAGE } as never)
  await $.tool.call({ tool: USAGE } as never)
  await finish($, undefined, 'answer', usage('claude-opus-5-5', 1000, 100))
  await endSession($)

  const [line] = ledgerOf(world)
  expect(line?.uses).toEqual({ skillPacks: 1, usage: 2 })
})

test('a session that used none of them writes an empty count', async ($, on) => {
  const world = boot(on, { env, store: { [MEASURE_KEY]: true } })
  await start($)
  await finish($, undefined, 'answer', usage('claude-opus-5-5', 1000, 100))
  await endSession($)
  expect(ledgerOf(world)[0]?.uses).toEqual({})
})

test('with measuring off the functions are not counted: a later switch-on starts from zero', async ($, on) => {
  const world = boot(on, { env })
  await start($)
  await $.tool.call({ tool: USAGE } as never)
  await onTab($, 'usage')
  await openUsageFolds($)
  await press($, 'toggle-measure')
  await finish($, undefined, 'answer', usage('claude-opus-5-5', 1000, 100))
  await endSession($)
  expect(ledgerOf(world)[0]?.uses).toEqual({})
})

// ------------------------------------------------------------ reading the ledger back

const line = (more: Record<string, unknown>): string =>
  `${JSON.stringify({ v: 1, hasTeam: false, roles: {}, usd: 0, turns: 0, uses: {}, ...more })}\n`

test('/agent-team ledger summarizes the sessions with and without the team, and each role by model', async ($, on) => {
  const world = boot(on, { env })
  world.files[LEDGER] =
    line({ sessionId: 'a', usd: 1, turns: 10 }) +
    line({ sessionId: 'b', usd: 3, turns: 30 }) +
    line({
      sessionId: 'c',
      hasTeam: true,
      usd: 2,
      turns: 20,
      roles: {
        implementer: {
          runs: 2,
          rounds: 3,
          tokens: 6000,
          models: { 'claude-sonnet-5-5': { runs: 2, rounds: 3, tokens: 6000 } },
        },
      },
      uses: { handover: 2, usage: 1 },
    }) +
    // the same session ending twice counts once, by its last line
    line({ sessionId: 'a', usd: 5, turns: 50 })
  await start($)

  const text = String((await $.command.run({ ...AGENT_TEAM_COMMAND, args: 'ledger' } as never)).text)
  expect(text).toContain('3 sesiones (1 con equipo, 2 sin él)')
  // without the team: sessions a (last line, $5, 50 turns) and b ($3, 30 turns) → average $4, 40 turns
  expect(text).toMatch(/Sin equipo: 2 · media \$4\.00 · 40 vueltas/)
  expect(text).toMatch(/Con equipo: 1 · media \$2\.00 · 20 vueltas/)
  expect(text).toMatch(/implementer en claude-sonnet-5-5: 2 ejecuciones · 1\.5 rondas de media · 3\.0k tokens de media/)
  expect(text).toContain('handover 2')
  expect(text).toContain('usage 1')
})

test('/agent-team ledger with no ledger says so, and skips lines that are not JSON', async ($, on) => {
  const world = boot(on, { env })
  await start($)
  expect(String((await $.command.run({ ...AGENT_TEAM_COMMAND, args: 'ledger' } as never)).text)).toContain('aún no tiene sesiones')

  world.files[LEDGER] = `not json\n${line({ sessionId: 'a', usd: 1, turns: 4 })}`
  expect(String((await $.command.run({ ...AGENT_TEAM_COMMAND, args: 'ledger' } as never)).text)).toContain('1 sesión (0 con equipo, 1 sin él)')
})
