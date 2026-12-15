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

test('a command that only names a check tool, in a search, a print or a quoted string, is not a check', () => {
  for (const command of ['rg -n "vitest" package.json', 'grep -rn pytest .', 'cat vitest.config.ts', 'git commit -m "fix tsc errors"', 'echo "npm test"', 'Select-String -Pattern jest -Path a.ts']) {
    expect(isCheckCommand(command)).toBe(false)
  }
  for (const command of ['"$CLAUDE_CODE_EXECPATH" plugin test plugin/agent-team', 'cd x && npm test | tail -5', 'CI=1 npm test', 'ls; pytest -q']) {
    expect(isCheckCommand(command)).toBe(true)
  }
})

test('a heredoc body is text, not a check; a check after the heredoc still is one', () => {
  expect(isCheckCommand("cat > NOTES.md <<'EOF'\nRun pytest before merging\nEOF")).toBe(false)
  expect(isCheckCommand('cat > NOTES.md <<EOF\nnpm test\nEOF')).toBe(false)
  expect(isCheckCommand("cat > NOTES.md <<'EOF'\nRun pytest before merging\nEOF\npytest -q")).toBe(true)
})

test('a check sent to the background leaves the chip as it was: its launch is not its result', async ($, on) => {
  boot(on)
  await start($)
  await call($, { tool: 'Bash', command: 'npm test', run_in_background: true })
  expect(await shows($, /checks/)).toBe(false)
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
