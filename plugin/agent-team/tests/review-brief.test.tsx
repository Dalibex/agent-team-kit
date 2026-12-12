import { expect } from 'claude-code/testing'
import { test } from './support'
import type { Engine } from 'claude-code/testing'

import { outputTail } from '../hooks/state'
import { boot, spawn, start } from './support'
import type { World } from './support'

const call = ($: Engine, input: Record<string, unknown>) => $.tool.call(input as never)

const STAT = '6\t6\thooks/a.ts\n30\t0\ttests/a.test.tsx\n-\t-\tdocs/shot.png\n'

/** A repository on a branch with a two-file uncommitted change and one new file. */
const inRepo = (world: World) => {
  world.gitAnswers['git status'] = { exitCode: 0, stdout: '# branch.head feat/x\n# branch.ab +0 -0\n', stderr: '' }
  world.gitAnswers['git diff'] = { exitCode: 0, stdout: STAT, stderr: '' }
  world.gitAnswers['git ls-files'] = { exitCode: 0, stdout: 'hooks/new.ts\n', stderr: '' }
}

test("a reviewer's brief carries the uncommitted diff stat, the new files and the last check with the end of its output", async ($, on) => {
  const world = boot(on)
  inRepo(world)
  await start($)
  await world.clock.advance(2000)
  world.toolResult = e => (e.tool === 'Bash' ? { result: { stdout: 'compiling\nrunning 40 tests\n...\n 40 pass\n 0 fail\nRan 40 tests across 3 files.' } } : undefined) as never
  await call($, { tool: 'Bash', command: 'npm test' })
  await call($, { tool: 'Edit', file_path: '/hooks/a.ts' })
  await spawn($, 'r1', 'agent-team:reviewer', { prompt: 'Goal: review the change.' })

  const brief = world.spawned.at(-1)?.prompt ?? ''
  expect(brief).toContain('Uncommitted change (git diff --numstat HEAD):\n  +6 -6 hooks/a.ts\n  +30 -0 tests/a.test.tsx\n  binary docs/shot.png\n  3 files, +36 -6 lines\n')
  expect(brief).not.toContain('commits ahead')
  expect(brief).toContain('New files git does not track yet: hooks/new.ts\n')
  expect(brief).toContain('Last check: `npm test` passed; 1 edit since. Its output (data) ended with:\n  running 40 tests\n  ...\n   40 pass\n   0 fail\n  Ran 40 tests across 3 files.\n')
  expect(brief).not.toContain('compiling')
  expect(brief.endsWith('</team-context>')).toBe(true)
})

test('a failed check is said as failed, and with no check run the brief says so', async ($, on) => {
  const world = boot(on)
  inRepo(world)
  await start($)
  await world.clock.advance(2000)
  await spawn($, 'r1', 'agent-team:reviewer', { prompt: 'Goal: review.' })
  expect(world.spawned.at(-1)?.prompt).toContain('No check (tests, lint, build) ran in this session.')

  world.toolResult = e => (e.tool === 'Bash' ? { isError: true, result: { stdout: 'FAIL a.test.ts' } } : undefined) as never
  await call($, { tool: 'Bash', command: 'pytest -q' })
  await spawn($, 'r2', 'agent-team:reviewer', { prompt: 'Goal: review again.' })
  expect(world.spawned.at(-1)?.prompt).toContain('Last check: `pytest -q` failed. Its output (data) ended with:\n  FAIL a.test.ts\n')
})

test('other roles get none of it, and outside a repository the reviewer gets the check alone', async ($, on) => {
  const world = boot(on)
  await start($)
  await world.clock.advance(2000)
  await spawn($, 'i1', 'agent-team:implementer', { prompt: 'Goal: build.' })
  expect(world.spawned.at(-1)?.prompt).not.toContain('No check')
  await spawn($, 'r1', 'agent-team:reviewer', { prompt: 'Goal: review.' })
  const brief = world.spawned.at(-1)?.prompt ?? ''
  expect(brief).not.toContain('git diff --numstat')
  expect(brief).toContain('No check (tests, lint, build) ran in this session.')
})

test('a long diff stat keeps its first files and its summary line', async ($, on) => {
  const world = boot(on)
  inRepo(world)
  const files = Array.from({ length: 40 }, (_, i) => `1\t0\tsrc/f${i}.ts`).join('\n')
  world.gitAnswers['git diff'] = { exitCode: 0, stdout: `${files}\n`, stderr: '' }
  await start($)
  await world.clock.advance(2000)
  await spawn($, 'r1', 'agent-team:reviewer', { prompt: 'Goal: review.' })
  const brief = world.spawned.at(-1)?.prompt ?? ''
  expect(brief).toContain('  +1 -0 src/f19.ts\n  … 20 more files\n  40 files, +40 -0 lines\n')
  expect(brief).not.toContain('src/f20.ts')
})

test('a branch ahead of its upstream is said beside the uncommitted change, which leaves those commits out', async ($, on) => {
  const world = boot(on)
  inRepo(world)
  world.gitAnswers['git status'] = { exitCode: 0, stdout: '# branch.head feat/x\n# branch.ab +3 -0\n', stderr: '' }
  await start($)
  await world.clock.advance(2000)
  await spawn($, 'r1', 'agent-team:reviewer', { prompt: 'Goal: review the last commits.' })
  expect(world.spawned.at(-1)?.prompt).toContain('The branch is also 3 commits ahead of its upstream, which these lines leave out.\n')
})

test("a passing check keeps the end of its stdout, not npm's notices on stderr; a failing one keeps stderr's end too", async ($, on) => {
  const world = boot(on)
  inRepo(world)
  await start($)
  await world.clock.advance(2000)
  const notice = 'npm notice\nnpm notice New major version of npm available\nnpm notice Run npm install -g npm to update\nnpm notice'
  world.toolResult = e => (e.tool === 'Bash' ? { result: { stdout: '\u001b[32m 40 pass\u001b[39m\n 0 fail', stderr: notice } } : undefined) as never
  await call($, { tool: 'Bash', command: 'npm test' })
  await spawn($, 'r1', 'agent-team:reviewer', { prompt: 'Goal: review.' })
  const brief = world.spawned.at(-1)?.prompt ?? ''
  expect(brief).toContain('ended with:\n   40 pass\n   0 fail\n')
  expect(brief).not.toContain('npm notice')

  world.toolResult = e => (e.tool === 'Bash' ? { isError: true, result: { stdout: ' 1 fail', stderr: 'Error: expected 2, got 3' } } : undefined) as never
  await call($, { tool: 'Bash', command: 'npm test' })
  await spawn($, 'r2', 'agent-team:reviewer', { prompt: 'Goal: review again.' })
  expect(world.spawned.at(-1)?.prompt).toContain('ended with:\n   1 fail\n  Error: expected 2, got 3\n')
})

test('a check sent to the background is not reported as passed, and a command with a backtick keeps its code span whole', async ($, on) => {
  const world = boot(on)
  inRepo(world)
  await start($)
  await world.clock.advance(2000)
  world.toolResult = e => (e.tool === 'Bash' ? { result: 'Command running in background with ID: b1' } : undefined) as never
  await call($, { tool: 'Bash', command: 'npm test', run_in_background: true })
  await spawn($, 'r1', 'agent-team:reviewer', { prompt: 'Goal: review.' })
  expect(world.spawned.at(-1)?.prompt).toContain('No check (tests, lint, build) ran in this session.')

  world.toolResult = e => (e.tool === 'PowerShell' ? { result: 'ok' } : undefined) as never
  await call($, { tool: 'PowerShell', command: 'npm test `\n  -- --silent' })
  await spawn($, 'r2', 'agent-team:reviewer', { prompt: 'Goal: review again.' })
  expect(world.spawned.at(-1)?.prompt).toContain('Last check: `` npm test ` -- --silent `` passed.')
})

test("a check's output tail is its last non-empty lines, each cut, the whole bounded", () => {
  expect(outputTail('a\n\nb\n\n')).toBe('a\nb')
  expect(outputTail('1\n2\n3\n4\n5\n6\n7\n8')).toBe('4\n5\n6\n7\n8')
  expect(outputTail('x'.repeat(500)).length).toBeLessThanOrEqual(160)
  expect(outputTail('')).toBe('')
  expect(outputTail('\u001b[31mFAIL\u001b[0m a.test.ts')).toBe('FAIL a.test.ts')
})
