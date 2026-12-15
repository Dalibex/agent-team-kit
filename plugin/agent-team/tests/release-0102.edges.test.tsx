import { expect } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import type { AgentRow } from '../types'
import {
  AGENT_COST_WARN,
  agentCost,
  briefPaths,
  costCauseOf,
  costNote,
  isContinuedTooOften,
  isOverCost,
  questionsOf,
} from '../hooks/state'
import { boot, finish, PANE, spawn, start, test, usage, openActions } from './support'

const ENGLISH = { LANG: 'en_US.UTF-8' } as const

const find = async ($: Engine, query: Record<string, unknown>) => {
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const found = await ui.find(query as never)
  await ui.unmount()

  return found
}
const has = async ($: Engine, text: RegExp) => (await find($, { type: 'Text', text })) !== undefined
const wake = async ($: Engine, id: string, type: string) => {
  await spawn($, id, type, { prompt: 'again', resume: { agentId: id } })
  await $.turn.start({ text: 'again', turnId: `t-${id}-${Math.random()}`, agentId: id } as never)
}
const send = async ($: Engine, to: string, message: string): Promise<string[]> =>
  ((await $.tool.call({ tool: 'SendMessage', to, message } as never)) as { context?: string[] }).context ?? []
const report = ($: Engine, id: string, answer: string) =>
  $.turn.complete({ answer, durationMs: 1000, isAborted: false, turnId: `q-${id}`, agentId: id, reason: 'answer' } as never)
const ask = ($: Engine, text: string) => $.prompt.submit({ text, origin: { kind: 'composer' }, wait: false } as never)
const packTool = ($: Engine, input: Record<string, unknown>) => $.tool.call({ tool: 'mcp__agent-team__skill_packs', ...input } as never)
const answered = (ran: unknown): string => {
  const r = ran as { text?: string; deny?: string; result?: unknown }

  return r.text ?? r.deny ?? (typeof r.result === 'string' ? r.result : '')
}

const row = (more: Partial<AgentRow>): AgentRow => ({
  id: 'a1',
  type: 'agent-team:implementer',
  role: 'implementer',
  description: 'Fix it',
  prompt: '',
  startedAt: 0,
  lastActiveAt: 0,
  calls: 0,
  status: 'done',
  ...more,
})
const out = (output: number, more: Partial<{ input: number; cacheRead: number; cacheWrite: number }> = {}) => ({
  input: 0,
  output,
  cacheRead: 0,
  cacheWrite: 0,
  ...more,
})
/** Output tokens on Opus worth `usd` (output at $20 per million). */
const opusUsd = (usd: number) => out(Math.round(usd * 50_000))
const MARK_OUTPUT = AGENT_COST_WARN * 50_000

// ------------------------------------------------------------ the QUESTIONS header

const ACCEPTED = [
  'QUESTIONS:',
  '**QUESTIONS:**',
  '**QUESTIONS**:',
  '## QUESTIONS',
  '## QUESTIONS:',
  'QUESTIONS (about X):',
  'QUESTIONS (a (nested) note):',
  '**QUESTIONS (about X):**',
  'PREGUNTAS:',
  'PREGUNTAS (sobre la deriva):',
  '## PREGUNTAS',
  'QUESTIONS',
  '  QUESTIONS:',
]

for (const head of ACCEPTED) {
  test(`the header "${head}" reads as asking, and answering it with SendMessage counts no fix round`, async ($, on) => {
    boot(on, { env: ENGLISH })
    expect(questionsOf(`${head}\n1. Which file?`)).toEqual(['Which file?'])
    await start($)
    await openActions($)
    await spawn($, 'a1', 'agent-team:implementer')
    await report($, 'a1', `${head}\n1. Which file?`)
    expect(await send($, 'a1', 'The file is a.ts.')).toEqual([])
    await wake($, 'a1', 'agent-team:implementer')
    expect(await has($, /↻/)).toBe(false)
  })
}

const REJECTED = [
  'We still have QUESTIONS: about the file',
  'All done, no QUESTIONS: here',
  'QUESTIONSX:',
  'QUESTIONSX',
  'QUESTIONS (unclosed',
  'QUESTIONS (unclosed:',
  'QUESTIONS (a (nested) note:',
  'MY QUESTIONS:',
]

for (const head of REJECTED) {
  test(`"${head}" is no asking header: the report asks nothing and a SendMessage after it is a fix round`, async ($, on) => {
    boot(on, { env: ENGLISH })
    expect(questionsOf(`${head}\n1. Which file?`)).toBeUndefined()
    await start($)
    await openActions($)
    await spawn($, 'a1', 'agent-team:implementer')
    await report($, 'a1', `${head}\n1. Which file?`)
    expect(await send($, 'a1', 'Fix the test.')).toEqual([expect.stringContaining('starts fix round 1 of 3')])
  })
}

test('a header alone with nothing after it asks nothing, and a header on a later line does not count', () => {
  expect(questionsOf('QUESTIONS:')).toBeUndefined()
  expect(questionsOf('Done.\nQUESTIONS:\n1. Which file?')).toBeUndefined()
  expect(questionsOf(undefined)).toBeUndefined()
  expect(questionsOf('')).toBeUndefined()
})

// ------------------------------------------------------------ briefPaths

const ROOTS = ['src', 'docs', 'plugin', 'README.md']

test('briefPaths drops word pairs with a slash when the root names are known, and without them too', () => {
  const brief = 'Use and/or, EN/ES, read/write and input/output in the text.'
  expect(briefPaths(brief, '/work', ROOTS)).toEqual([])
  expect(briefPaths(brief, '/work')).toEqual([])
  expect(briefPaths(brief, '/work', [])).toEqual([])
})

test('with the roots known a folder token counts from a root name, in any case, and keeps its spelling', () => {
  expect(briefPaths('see src/hooks and SRC/Hooks, ./docs/guide', '/work', ROOTS)).toEqual(['src/hooks', 'SRC/Hooks', 'docs/guide'])
  expect(briefPaths('see lib/hooks and tools/x', '/work', ROOTS)).toEqual([])
})

test('with the roots known a token with an extension counts only when its first segment is at the root', () => {
  expect(briefPaths('edit src/a.ts and lib/b.ts and a/b/c/d.ts', '/work', ROOTS)).toEqual(['src/a.ts'])
  // without roots the extension is enough
  expect(briefPaths('edit src/a.ts and lib/b.ts', '/work')).toEqual(['src/a.ts', 'lib/b.ts'])
})

test('a bare file name with an extension counts with or without roots', () => {
  expect(briefPaths('open README.md and x.ts', '/work', ROOTS)).toEqual(['README.md', 'x.ts'])
  expect(briefPaths('open README.md', '/work')).toEqual(['README.md'])
})

test('with the roots unknown a token with no extension counts only with a trailing slash, a ./ or ../ start, or three segments', () => {
  expect(briefPaths('see foo/bar', '/work')).toEqual([])
  expect(briefPaths('see foo/', '/work')).toEqual(['foo'])
  expect(briefPaths('see ./foo/bar', '/work')).toEqual(['foo/bar'])
  expect(briefPaths('see ./foo', '/work')).toEqual(['foo'])
  expect(briefPaths('see a/b/c', '/work')).toEqual(['a/b/c'])
  expect(briefPaths('see a//b', '/work')).toEqual([])
})

test('an absolute path inside a folder with spaces counts in both slash styles and any case', () => {
  const folder = 'C:\\My Projects\\App'
  const brief = 'edit C:\\My Projects\\App\\src\\x.ts, c:/my projects/app/src/y.ts and C:/MY PROJECTS/APP/docs/'
  expect(briefPaths(brief, folder, ROOTS)).toEqual(['src/x.ts', 'src/y.ts', 'docs'])
  expect(briefPaths(brief, 'c:/my projects/app/', ROOTS)).toEqual(['src/x.ts', 'src/y.ts', 'docs'])
  expect(briefPaths('edit /home/me/my app/src/x.ts.', '/home/me/my app', ROOTS)).toEqual(['src/x.ts'])
  expect(briefPaths('edit /home/me/my app/src/x.ts', '/home/me/my app')).toEqual(['src/x.ts'])
})

test('an absolute path outside the project is dropped, spaces or not, and so is its tail', () => {
  expect(briefPaths('see C:\\Other Dir\\proj\\src\\x.ts', 'C:\\work', ROOTS)).toEqual([])
  expect(briefPaths('see /srv/other dir/proj/src/x.ts', '/work', ROOTS)).toEqual([])
  expect(briefPaths('see /elsewhere/x.ts', '/work', ROOTS)).toEqual([])
  // a sibling folder whose name starts like the project is not inside it
  expect(briefPaths('see /work2/src/x.ts', '/work', ROOTS)).toEqual([])
  expect(briefPaths('see C:\\work2\\src\\x.ts', 'C:\\work', ROOTS)).toEqual([])
})

test('paths with .. are dropped, inside the project or not, with the roots known or not', () => {
  expect(briefPaths('see ../secret.ts and src/../x.ts and /work/src/../x.ts', '/work', ROOTS)).toEqual([])
  expect(briefPaths('see ../secret.ts and src/../x.ts and ../up/', '/work')).toEqual([])
})

test('URLs are ignored whatever their path looks like', () => {
  expect(briefPaths('see https://example.com/src/x.ts and http://a.b/docs/ and file:///work/src/y.ts', '/work', ROOTS)).toEqual([])
  expect(briefPaths('see https://example.com/src/x.ts', '/work')).toEqual([])
})

test(':line, :range and #L suffixes are stripped, and trailing punctuation too', () => {
  const brief = 'src/a.ts:12 src/b.ts:3-9 src/c.ts#L10-L20 src/d.ts:12. (src/e.ts:~5), "src/g.ts"'
  expect(briefPaths(brief, '/work', ROOTS)).toEqual(['src/a.ts', 'src/b.ts', 'src/c.ts', 'src/d.ts', 'src/e.ts', 'src/g.ts'])
  expect(briefPaths('/work/src/a.ts:12 and /work/src/b.ts#L3', '/work', ROOTS)).toEqual(['src/a.ts', 'src/b.ts'])
})

test('a :line:column suffix is stripped whole', () => {
  expect(briefPaths('see src/f.ts:7:3', '/work', ROOTS)).toEqual(['src/f.ts'])
})

test('the same path named twice is listed once and an empty brief names nothing', () => {
  expect(briefPaths('src/a.ts then ./src/a.ts then /work/src/a.ts', '/work', ROOTS)).toEqual(['src/a.ts'])
  expect(briefPaths('', '/work', ROOTS)).toEqual([])
  expect(briefPaths('no paths here at all', '/work', ROOTS)).toEqual([])
})

// ------------------------------------------------------------ the cost warning

test('the cost mark: $3.00 warns and one cent below does not', () => {
  const atMark = row({ tokens: out(MARK_OUTPUT) })
  const oneCentBelow = row({ tokens: out(MARK_OUTPUT - 500) })
  expect(agentCost(atMark).toFixed(4)).toBe('3.0000')
  expect(agentCost(oneCentBelow).toFixed(4)).toBe('2.9900')
  expect(isOverCost(atMark)).toBe(true)
  expect(isOverCost(oneCentBelow)).toBe(false)
})

test('the cost sums the earlier rounds and the last one, and is zero with no tokens at all', () => {
  expect(isOverCost(row({ spent: opusUsd(2), tokens: opusUsd(1) }))).toBe(true)
  expect(isOverCost(row({ spent: opusUsd(2), tokens: opusUsd(0.99) }))).toBe(false)
  // woken: the running round has no tokens yet, the earlier ones still count
  expect(isOverCost(row({ status: 'running', spent: opusUsd(3), tokens: undefined }))).toBe(true)
  expect(agentCost(row({}))).toBe(0)
  expect(isOverCost(row({}))).toBe(false)
})

test('an unknown or absent model is priced as Opus; Sonnet and Haiku cost less', () => {
  const tokens = out(MARK_OUTPUT)
  expect(isOverCost(row({ model: 'mystery-model-9', tokens }))).toBe(true)
  expect(isOverCost(row({ model: '', tokens }))).toBe(true)
  expect(isOverCost(row({ model: undefined, tokens }))).toBe(true)
  expect(isOverCost(row({ model: 'claude-opus-5-5', tokens }))).toBe(true)
  expect(agentCost(row({ model: 'mystery-model-9', tokens }))).toBe(agentCost(row({ model: 'claude-opus-5-5', tokens })))
  expect(isOverCost(row({ model: 'claude-sonnet-5-5', tokens }))).toBe(false)
  expect(isOverCost(row({ model: 'claude-haiku-5', tokens }))).toBe(false)
  expect(isOverCost(row({ model: 'claude-sonnet-5-5', tokens: out(MARK_OUTPUT * 2) }))).toBe(true)
})

test('only a team agent is warned, whatever it cost', () => {
  expect(isOverCost(row({ type: 'Explore', role: 'explorer', tokens: opusUsd(50) }))).toBe(false)
  expect(isOverCost(row({ type: 'agent-team:explorer', role: 'explorer', tokens: opusUsd(50) }))).toBe(true)
})

test('cache-heavy cost blames the long context and an output-heavy one blames the brief', () => {
  const cached = row({ tokens: out(0, { cacheRead: 20_000_000 }) })
  expect(costCauseOf(cached)).toBe('cache')
  expect(costNote(cached)).toContain('its long context was re-read on every call; split the work into steps with fresh agents.')
  expect(costNote(cached)).toContain('100% of it cache reads')
  const wide = row({ tokens: out(MARK_OUTPUT) })
  expect(costCauseOf(wide)).toBe('brief')
  expect(costNote(wide)).toContain('0% of it cache reads: give narrower briefs or split the task.')
  // 60% of the cost from cache reads still blames the cache, 40% does not
  expect(costCauseOf(row({ tokens: out(60_000, { cacheRead: 9_000_000 }) }))).toBe('cache')
  expect(costCauseOf(row({ tokens: out(90_000, { cacheRead: 6_000_000 }) }))).toBe('brief')
})

test('a continued cause wins over the cache one, and only while the last round alone is under the mark', () => {
  const heavyCache = row({ continued: 2, spent: out(0, { cacheRead: 20_000_000 }), tokens: opusUsd(0.5) })
  expect(costCauseOf(heavyCache)).toBe('continued')
  expect(isContinuedTooOften(heavyCache)).toBe(true)
  expect(isContinuedTooOften({ ...heavyCache, continued: 1 })).toBe(false)
  expect(isContinuedTooOften({ ...heavyCache, tokens: opusUsd(AGENT_COST_WARN) })).toBe(false)
  expect(costNote(heavyCache)).toContain('over 2 continuations, its last round ≈ $0.50')
})

test('a continued agent whose round still runs is not called continued', () => {
  const running = row({ status: 'running', continued: 4, spent: opusUsd(AGENT_COST_WARN + 1), tokens: undefined })
  expect(isContinuedTooOften(running)).toBe(false)
  expect(costCauseOf(running)).toBe('brief')
  expect(costNote(running)).not.toContain('continued')
  expect(costNote(running)).not.toContain('continuations')
  const cached = { ...running, spent: out(0, { cacheRead: 20_000_000 }) }
  expect(costCauseOf(cached)).toBe('cache')
  expect(costNote(cached)).not.toContain('continued')
})

test('the pane row of a woken agent still running says narrow the brief, not continued', { options: { language: 'en' } }, async ($, on) => {
  boot(on, { env: ENGLISH })
  await $.session.start({ cwd: '/work/app', surface: 'desktop', isInteractive: true })
  await openActions($)
  await spawn($, 'i1', 'agent-team:implementer')
  await finish($, 'i1', 'answer', usage('claude-opus-5-5', 0, MARK_OUTPUT))
  await wake($, 'i1', 'agent-team:implementer')
  await finish($, 'i1', 'answer', usage('claude-opus-5-5', 0, 1000))
  await wake($, 'i1', 'agent-team:implementer')
  expect(await has($, /^⚠ Cost ≈ \$3\.02 est\., 0% from cache reads: narrow the brief$/)).toBe(true)
  expect(await has($, /continued/)).toBe(false)
})

test('the pane row names a cache-heavy agent in Spanish, with the cache share', { options: { language: 'es' } }, async ($, on) => {
  boot(on, { env: { LANG: 'es_ES.UTF-8' } })
  await $.session.start({ cwd: '/work/app', surface: 'desktop', isInteractive: true })
  await openActions($)
  await spawn($, 'i1', 'agent-team:implementer')
  await finish($, 'i1', 'answer', usage('claude-opus-5-5', 0, 0, 0, 20_000_000))
  expect(await has($, /^⚠ Coste ≈ \$4\.00 est\., 100% por lecturas de caché: contexto largo releído en cada llamada: divide en pasos con agentes nuevos$/)).toBe(true)
})

test('the cost note reaches the model once per agent, and an agent that crosses later is named alone', async ($, on) => {
  const world = boot(on, { env: ENGLISH })
  await start($)
  await openActions($)
  await spawn($, 'i1', 'agent-team:implementer')
  await finish($, 'i1', 'answer', usage('claude-opus-5-5', 0, MARK_OUTPUT))
  await spawn($, 'i2', 'agent-team:implementer')
  await finish($, 'i2', 'answer', usage('claude-opus-5-5', 0, MARK_OUTPUT - 500))
  await ask($, 'one')
  const first = world.submitted.at(-1)?.context ?? []
  expect(first.filter(line => line.includes('cost ≈ $3.00 est.')).length).toBe(1)
  expect(first.some(line => line.includes('$2.99'))).toBe(false)
  await ask($, 'two')
  expect((world.submitted.at(-1)?.context ?? []).some(line => line.includes('est. at list prices'))).toBe(false)
  // the second agent crosses the mark: only it is named
  await wake($, 'i2', 'agent-team:implementer')
  await finish($, 'i2', 'answer', usage('claude-opus-5-5', 0, 1000))
  await ask($, 'three')
  const third = (world.submitted.at(-1)?.context ?? []).filter(line => line.includes('est. at list prices'))
  expect(third.length).toBe(1)
  expect(third[0]).toContain('(i2)')
  // the first one keeps working past the mark: it was told, so it is not told again
  await wake($, 'i1', 'agent-team:implementer')
  await finish($, 'i1', 'answer', usage('claude-opus-5-5', 0, MARK_OUTPUT))
  await ask($, 'four')
  expect((world.submitted.at(-1)?.context ?? []).some(line => line.includes('est. at list prices'))).toBe(false)
})

test('an agent over the mark is told of once it ended, not while it runs, so its cause is the settled one', async ($, on) => {
  const world = boot(on, { env: ENGLISH })
  await start($)
  await openActions($)
  await spawn($, 'i1', 'agent-team:implementer')
  await finish($, 'i1', 'answer', usage('claude-opus-5-5', 0, MARK_OUTPUT))
  // woken before the next prompt: running, past the mark
  await wake($, 'i1', 'agent-team:implementer')
  await ask($, 'one')
  expect((world.submitted.at(-1)?.context ?? []).some(line => line.includes('est. at list prices'))).toBe(false)
  await finish($, 'i1', 'answer', usage('claude-opus-5-5', 0, 1000))
  await ask($, 'two')
  const told = (world.submitted.at(-1)?.context ?? []).filter(line => line.includes('est. at list prices'))
  expect(told.length).toBe(1)
  expect(told[0]).toContain('(i1)')
})

// ------------------------------------------------------------ pack delete prunes zones

const WEB = { id: 'p1', name: 'Web', skills: ['web-a'] }
const BACK = { id: 'p2', name: 'Backend', skills: ['java-a'] }
const DOCS = { id: 'p3', name: 'Docs', skills: ['doc-a'] }
const COMMANDS = ['web-a', 'java-a', 'doc-a'].map(name => ({ name, description: `${name} does things.`, source: 'plugin' }))

/** The model's delete, then the person's Delete on the card it raised in the pane. */
const deleteByCard = async ($: Engine, id: string, pack = id) => {
  const ran = await packTool($, { action: 'delete', pack })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: `pack-delete-yes-${id}` })
  await ui.unmount()

  return ran
}

const bootBook = (on: Parameters<typeof boot>[0], book: Record<string, Record<string, string[]>>) => {
  const world = boot(on, { store: { skillPacks2: [WEB, BACK, DOCS], packZones: book } })
  world.commands = COMMANDS as never

  return world
}

test('deleting a pack removes its zones from every project of the book and drops the projects left empty', async ($, on) => {
  const world = bootBook(on, {
    '/a': { p1: ['web/**'], p2: ['api/**'] },
    '/b': { p1: ['site/**'] },
    '/c': { p2: ['svc/**'] },
    '/d/with space': { p1: ['x/**'], p3: ['docs/**'] },
  })
  await $.session.start({ cwd: '/a', surface: 'desktop', isInteractive: true })
  await openActions($)
  expect(answered(await deleteByCard($, 'p1'))).toContain('Asked the person to delete')
  expect(world.stored.packZones).toEqual({ '/a': { p2: ['api/**'] }, '/c': { p2: ['svc/**'] }, '/d/with space': { p3: ['docs/**'] } })
  expect((world.stored.skillPacks2 as unknown[])[0]).toBeNull()
  expect(answered(await packTool($, { action: 'list' }))).toContain('zone here: api/**')
})

test('deleting every pack that has zones empties the book', async ($, on) => {
  const world = bootBook(on, { '/a': { p1: ['web/**'] }, '/b': { p1: ['site/**'], p2: ['api/**'] } })
  await $.session.start({ cwd: '/a', surface: 'desktop', isInteractive: true })
  await openActions($)
  await deleteByCard($, 'p1')
  await deleteByCard($, 'p2', 'Backend')
  expect(world.stored.packZones).toEqual({})
})

test('deleting a pack with no zones anywhere writes nothing to the zone book', async ($, on) => {
  const world = bootBook(on, { '/a': { p1: ['web/**'] }, '/b': { p2: ['api/**'] } })
  let writes = 0
  world.failStoreSet = key => {
    if (key === 'packZones') writes += 1

    return false
  }
  await $.session.start({ cwd: '/a', surface: 'desktop', isInteractive: true })
  await openActions($)
  expect(answered(await deleteByCard($, 'p3'))).toContain('Asked the person to delete')
  expect((world.stored.skillPacks2 as unknown[])[2]).toBeNull()
  expect(writes).toBe(0)
  expect(world.stored.packZones).toEqual({ '/a': { p1: ['web/**'] }, '/b': { p2: ['api/**'] } })
})

test('a zone book write that fails leaves the book as it was and the delete done, across projects', async ($, on) => {
  const book = { '/a': { p1: ['web/**'] }, '/b': { p1: ['site/**'], p2: ['api/**'] } }
  const world = bootBook(on, book)
  world.failStoreSet = key => key === 'packZones'
  await $.session.start({ cwd: '/a', surface: 'desktop', isInteractive: true })
  await openActions($)
  const ran = (await deleteByCard($, 'p1')) as { isError?: boolean }
  expect(answered(ran)).toContain('Asked the person to delete')
  expect(ran.isError).not.toBe(true)
  expect((world.stored.skillPacks2 as unknown[])[0]).toBeNull()
  expect(world.stored.packZones).toEqual(book)
  // the pack tool still works afterwards
  expect(answered(await packTool($, { action: 'list' }))).toContain('Backend')
})

test('a zone book the store cannot read leaves the delete working', async ($, on) => {
  const world = bootBook(on, { '/a': { p1: ['web/**'] } })
  await $.session.start({ cwd: '/a', surface: 'desktop', isInteractive: true })
  await openActions($)
  world.stored.packZones = 'garbage'
  const ran = (await deleteByCard($, 'p1')) as { isError?: boolean }
  expect(answered(ran)).toContain('Asked the person to delete')
  expect(ran.isError).not.toBe(true)
  expect(world.stored.packZones).toBe('garbage')
})
