import { expect } from 'claude-code/testing'
import { test, openUsageFolds } from './support'

import { roleModelRows } from '../hooks/state'
import { boot, onTab, PANE, start } from './support'

const CONFIG = '/fake/config'
const RUNS = `${CONFIG}/agent-team/runs`

// One session in Spanish: the same implementer logged twice (after its second round, then its third), a reviewer left asking.
const ES =
  '## 2026-12-11 11:39 · C:\\x\n\n' +
  '- **implementer (claude-sonnet-5-5): Fix A**\n' +
  '  estado: hecho · tiempo: 10s · rondas: 2 · tokens: 1.0k entrada · 2.0k salida · 10k caché escrita · 100k caché leída\n' +
  '- **implementer (claude-sonnet-5-5): Fix A**\n' +
  '  estado: hecho · tiempo: 20s · rondas: 3 · tokens: 2.0k entrada · 4.0k salida · 20k caché escrita · 200k caché leída\n' +
  '- **reviewer (claude-opus-5-5): Review**\n' +
  '  estado: preguntando · tiempo: 5s · rondas: 0 · tokens: 100 entrada · 1.0k salida · 5.0k caché escrita · 50k caché leída\n\n' +
  'Sesión: Claude 50k · 1 turno\n'
// One in English, with a warning after the tokens and an agent the kit does not know.
const EN =
  '## 2026-12-12 09:00 · /work\n\n' +
  '- **implementer (claude-opus-5-5): Fix B**\n' +
  '  status: done · time: 3s · rounds: 1 · tokens: 1.0M in · 1.0k out · 0 cache written · 0 cache read · warning: brief without Why\n' +
  '- **agent (claude-opus-5-5): Other**\n' +
  '  status: done · time: 3s · rounds: 0 · tokens: 5 in · 5 out · 0 cache written · 0 cache read\n'

test('the session log gives one row per role and model: runs, rounds, tokens, list-price cost and the runs left asking', () => {
  const rows = roleModelRows([ES, EN])
  expect(rows).toEqual([
    // the last line of an agent within a session is its total: logged twice, counted once
    { role: 'implementer', model: 'opus', runs: 1, rounds: 1, tokens: 1_001_000, usd: 4.02, asking: 0 },
    { role: 'implementer', model: 'sonnet', runs: 1, rounds: 3, tokens: 226_000, usd: 0.114, asking: 0 },
    { role: 'reviewer', model: 'opus', runs: 1, rounds: 0, tokens: 56_100, usd: 0.0554, asking: 1 },
  ])
})

test('the same task in two sessions is two runs, and text that is not a log adds nothing', () => {
  const rows = roleModelRows([ES, ES, 'hello\n- **implementer** nothing\n'])
  expect(rows.find(r => r.role === 'implementer')).toEqual({ role: 'implementer', model: 'sonnet', runs: 2, rounds: 6, tokens: 452_000, usd: 0.228, asking: 0 })
})

test('two agents of one session with the same role, model and task are two runs, told apart by the id after their heading', () => {
  const twins =
    '- **reviewer (claude-opus-5-5): Review the change** <!-- r1 -->\n' +
    '  status: done · time: 5s · rounds: 0 · tokens: 100 in · 1.0k out · 0 cache written · 0 cache read\n' +
    '- **reviewer (claude-opus-5-5): Review the change** <!-- r2 -->\n' +
    '  status: done · time: 5s · rounds: 1 · tokens: 200 in · 2.0k out · 0 cache written · 0 cache read\n'
  expect(roleModelRows([twins])).toEqual([{ role: 'reviewer', model: 'opus', runs: 2, rounds: 1, tokens: 3300, usd: 0.0612, asking: 0 }])
})

test('an agent logged with no tokens, stopped before any usage, still counts as a run', () => {
  const stopped = '- **tester (claude-sonnet-5-5): Cover it** <!-- t1 -->\n  status: stopped · time: 1s · rounds: 0\n'
  expect(roleModelRows([stopped])).toEqual([{ role: 'tester', model: 'sonnet', runs: 1, rounds: 0, tokens: 0, usd: 0, asking: 0 }])
})

test('the usage tab shows the table from the session log, averages per run, when the tab opens', async ($, on) => {
  const world = boot(on, { env: { CLAUDE_CONFIG_DIR: CONFIG, LANG: 'en_US.UTF-8' } })
  world.files[`${RUNS}/2026-12-11-1139-aaaa.md`] = ES
  world.files[`${RUNS}/2026-12-12-0900-bbbb.md`] = EN
  world.files[`${RUNS}/ledger.jsonl`] = '{}\n'
  await start($)
  await onTab($, 'usage')
  await openUsageFolds($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const table = await ui.find({ type: 'Box', key: 'fold-usage-roles-section' })
  const sonnet = await ui.find({ type: 'Text', text: 'Implementer · Sonnet' })
  const figures = await ui.find({ type: 'Text', text: '1× · ↻ 3.0 · 226k · $0.11' })
  const asking = await ui.find({ type: 'Text', text: '1× · ↻ 0.0 · 56k · $0.06 · ? 1' })
  const method = await ui.find({ type: 'Text', text: /^Per run, from the session log \(2 sessions\)/ })
  await ui.unmount()
  expect(table).toBeDefined()
  expect(sonnet).toBeDefined()
  expect(figures).toBeDefined()
  expect(asking).toBeDefined()
  expect(method).toBeDefined()
})

test('with no session log the table is left out', async ($, on) => {
  boot(on, { env: { CLAUDE_CONFIG_DIR: CONFIG, LANG: 'en_US.UTF-8' } })
  await start($)
  await onTab($, 'usage')
  await openUsageFolds($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const table = await ui.find({ type: 'Box', key: 'fold-usage-roles-section' })
  await ui.unmount()
  expect(table).toBeUndefined()
})
