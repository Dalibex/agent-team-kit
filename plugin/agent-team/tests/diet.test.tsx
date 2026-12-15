import { expect } from 'claude-code/testing'
import { test, openUsageFolds } from './support'

import { packContext, shortAbout, teamContext } from '../hooks/state'
import { boot, onTab, PANE, spawn, start, usage } from './support'

// Five packs of seven skills, each described at the length the pane keeps: about what a real pick holds.
const PACKS = Array.from({ length: 5 }, (_, p) => {
  const skills = Array.from({ length: 7 }, (_, s) => `pack${p}-skill-${s}`)
  const about = Object.fromEntries(
    skills.map(n => [n, shortAbout(`${n} does a useful thing for the project, described the way plugin skills usually are, long enough to be cut at the limit`)]),
  )

  return { id: `p${p}`, name: `Pack ${p}`, purpose: `What pack ${p} is for`, skills, about }
})
const INSTALLED = PACKS.flatMap(p => p.skills.map(name => ({ name, description: p.about[name] ?? '', source: 'plugin' as const })))

test('no text the kit injects pushes the model to load a skill when in doubt', () => {
  const brief = teamContext({ folder: '/work' }, { load: [], offer: PACKS }, INSTALLED)
  const zoned = teamContext({ folder: '/work' }, { load: [], offer: PACKS }, INSTALLED, { p0: ['web/**'] }, 'Goal: edit web/a.ts')
  for (const text of [packContext(PACKS), brief, zoned]) {
    expect(text).not.toMatch(/when in doubt|if unsure/i)
  }
})

test("a team brief names the packs' skills without their descriptions; a loose pick keeps its own", () => {
  const loose = { name: 'loose', description: 'Loose does reviews.', source: 'user' as const }
  const brief = teamContext({ folder: '/work' }, { load: ['loose'], offer: PACKS }, [...INSTALLED, loose])
  // measured before the diet: 3909 characters for these packs
  expect(brief.length).toBeLessThan(1500)
  expect(brief).toContain('- "loose": Loose does reviews.\n')
  expect(brief).toContain(`- "Pack 0" (What pack 0 is for): ${PACKS[0]?.skills.join(', ')}\n`)
  expect(brief).not.toContain('does a useful thing')
})

test('the usage tab says what the kit injected per Claude turn on average', async ($, on) => {
  boot(on, { env: { LANG: 'en_US.UTF-8' } })
  await start($)
  await spawn($, 'a1', 'agent-team:implementer', { prompt: 'Goal: fix it\nWhy: bug' })
  for (const turnId of ['t1', 't2']) {
    await $.turn.start({ text: 'go', turnId })
    await $.turn.complete({ answer: 'ok', durationMs: 1000, isAborted: false, turnId, reason: 'answer', usage: usage('claude-opus-5-5', 10, 10) })
  }
  await onTab($, 'usage')
  await openUsageFolds($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const total = await ui.find({ type: 'Box', key: 'usage-coordination' })
  const row = await ui.find({ type: 'Box', key: 'usage-coordination-turn' })
  const label = await ui.find({ type: 'Text', text: 'Kit per Claude turn (average)' })
  await ui.unmount()
  expect(row).toBeDefined()
  expect(label).toBeDefined()
  // the session's kit text, as the row above it counts it, spread over Claude's two turns
  const figure = (text: string | undefined): number => Number(/≈ (\d+)$/.exec(text ?? '')?.[1] ?? Number.NaN)
  expect(figure(total?.text)).toBeGreaterThan(0)
  expect(figure(row?.text)).toBe(Math.round(figure(total?.text) / 2))
})

test("the usage tab points to Claude Code's own measures", async ($, on) => {
  boot(on, { env: { LANG: 'en_US.UTF-8' } })
  await start($)
  await onTab($, 'usage')
  await openUsageFolds($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const line = await ui.find({ type: 'Text', text: /\/usage.*\/doctor prompt-audit.*\/skill-doctor/ })
  await ui.unmount()
  expect(line).toBeDefined()
})
