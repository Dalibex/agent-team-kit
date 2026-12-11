import { expect } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { isCheckCommand } from '../hooks/state'
import { boot, PANE, start, test } from './support'

const call = ($: Engine, input: Record<string, unknown>) => $.tool.call(input as never)

/** Whether the strip draws a checks chip whose text matches. */
const shows = async ($: Engine, text: RegExp): Promise<boolean> => {
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const found = await ui.find({ type: 'Text', text })
  await ui.unmount()

  return found !== undefined
}

test('test, lint, build and validate commands are checks; other commands are not', () => {
  for (const command of ['npm test', 'pnpm run lint', 'npx vitest run', 'pytest -q', 'cargo test', 'go test ./...', 'mvn test', 'claude plugin test plugin/agent-team', 'claude plugin validate .', 'tsc --noEmit', 'cd x && dotnet test']) {
    expect(isCheckCommand(command)).toBe(true)
  }
  for (const command of ['ls -la', 'git status', 'echo test', 'cat tests/a.ts', '']) expect(isCheckCommand(command)).toBe(false)
})

test('before any check ran the strip draws no checks chip', async ($, on) => {
  boot(on)
  await start($)
  await call($, { tool: 'Edit', file_path: '/w/a.ts' })
  expect(await shows($, /checks/)).toBe(false)
})

test('a passing check turns the chip green, and each successful edit after it is counted', async ($, on) => {
  boot(on)
  await start($)
  await call($, { tool: 'Bash', command: 'npm test' })
  expect(await shows($, /^✔ checks$/)).toBe(true)

  await call($, { tool: 'Edit', file_path: '/w/a.ts' })
  await call($, { tool: 'Write', file_path: '/w/b.ts' })
  expect(await shows($, /^✔ checks · 2 ediciones después$/)).toBe(true)

  await call($, { tool: 'Bash', command: 'npm test' })
  expect(await shows($, /^✔ checks$/)).toBe(true)
})

test('a failing check turns the chip red', async ($, on) => {
  const world = boot(on)
  await start($)
  world.toolResult = e => (e.tool === 'Bash' ? { isError: true, result: 'FAIL' } : undefined) as never
  await call($, { tool: 'Bash', command: 'pytest' })
  expect(await shows($, /^✘ checks fallando$/)).toBe(true)
})
