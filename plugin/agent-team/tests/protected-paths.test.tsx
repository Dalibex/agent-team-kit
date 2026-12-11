import { expect } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { isProtectedPath, isTestPath, PROTECTED_DENY } from '../hooks/state'
import { boot, spawn, start, test } from './support'

const editOf = async ($: Engine, tool: string, file: string, agentId?: string): Promise<string | undefined> =>
  ((await $.tool.call({ tool, file_path: file, ...(agentId === undefined ? {} : { agentId }) } as never)) as { deny?: string }).deny

// ------------------------------------------------------------ the matchers

test('CI workflows, Claude settings and git internals are protected; ordinary source and tests are not', () => {
  expect(isProtectedPath('/work/.github/workflows/ci.yml')).toBe(true)
  expect(isProtectedPath('C:\\work\\.github\\workflows\\release.yaml')).toBe(true)
  expect(isProtectedPath('/work/.claude/settings.json')).toBe(true)
  expect(isProtectedPath('/work/.claude/settings.local.json')).toBe(true)
  expect(isProtectedPath('/work/.git/hooks/pre-commit')).toBe(true)
  expect(isProtectedPath('/work/src/a.ts')).toBe(false)
  expect(isProtectedPath('/work/tests/a.test.ts')).toBe(false)
  expect(isProtectedPath('/work/docs/github/workflows.md')).toBe(false)
  expect(isProtectedPath('/work/.claude/skills/x/SKILL.md')).toBe(false)
})

test('tests are recognized by folder or by name, in several languages', () => {
  for (const file of ['/w/tests/a.ts', '/w/src/__tests__/a.ts', '/w/src/a.test.tsx', '/w/src/a.spec.ts', '/w/pkg/a_test.go', '/w/test_a.py', '/w/src/test/java/ATest.java', '/w/src/AServiceTests.cs', '/w/spec/a_spec.rb']) {
    expect(isTestPath(file)).toBe(true)
  }
  for (const file of ['/w/src/a.ts', '/w/README.md', '/w/hooks/state.ts', '/w/src/latest.ts']) expect(isTestPath(file)).toBe(false)
})

// ------------------------------------------------------------ the hook

test('a team agent cannot edit a protected path, in any editing tool; Claude itself can', async ($, on) => {
  boot(on)
  await start($)
  await spawn($, 'impl-1', 'agent-team:implementer')

  for (const tool of ['Edit', 'Write', 'MultiEdit']) {
    expect(await editOf($, tool, '/work/.github/workflows/ci.yml', 'impl-1')).toBe(PROTECTED_DENY)
  }
  expect(await editOf($, 'Edit', '/work/src/a.ts', 'impl-1')).toBeUndefined()
  expect(await editOf($, 'Edit', '/work/.github/workflows/ci.yml')).toBeUndefined()
})

test('the tester is not blocked outside test files, but the ledger counts it while measuring', async ($, on) => {
  const config = '/fake/config'
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  const world = boot(on, { env: { CLAUDE_CONFIG_DIR: config, AGENT_TEAM_MEASURE: '1' } })
  await start($)
  await spawn($, 't1', 'agent-team:tester')

  expect(await editOf($, 'Edit', '/work/src/a.ts', 't1')).toBeUndefined()
  expect(await editOf($, 'Edit', '/work/tests/a.test.ts', 't1')).toBeUndefined()
  await $.session.end({ reason: 'other', sessionId: 's1', resume: { id: 's1' } })
  const line = JSON.parse((world.files[`${config}/agent-team/runs/ledger.jsonl`] ?? '').trim()) as { uses?: Record<string, number> }
  expect(line.uses?.['guard.testerOutside']).toBe(1)
})
