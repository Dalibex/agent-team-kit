import { expect } from 'claude-code/testing'
import { test } from './support'

import { figure, teamDrawing } from '../hooks/drawing'
import { setLanguage } from '../hooks/i18n'
import { EMPTY, isShellWrite } from '../hooks/state'
import type { MainLoop, Team, Usage } from '../types'

setLanguage('es')

const AT = 1_000_000
const USAGE: Usage = { at: 0, windows: [] }

const HAT = 'M 11 16 C 11 4'
const ANTENNA = 'x1="30" y1="13"'
const TONGUE = 'fill="#ff6b9a"'

const animations = (svg: string): number => (svg.match(/<animate(?:Transform|Motion)? /g) ?? []).length

const team = (main: Partial<MainLoop> = {}): Team => ({ ...EMPTY, main: { ...EMPTY.main, since: AT - 5000, ...main } })
/** Claude's own image in the pane. */
const lead = (squad: Team, isMotionOn = true): string => teamDrawing(squad, AT, USAGE, isMotionOn).lead.source

// ------------------------------------------------------------ the figure

test('Claude building wears the hard hat and the tongue, in place of the antenna', () => {
  const built = figure('main', 'working', 70, 86, 1, undefined, true)
  expect(built).toContain(HAT)
  expect(built).toContain(TONGUE)
  expect(built).not.toContain(ANTENNA)
})

test('Claude not building keeps its antenna and has neither hat nor tongue', () => {
  const plain = figure('main', 'working', 70, 86, 1, undefined, false)
  expect(plain).toContain(ANTENNA)
  expect(plain).not.toContain(HAT)
  expect(plain).not.toContain(TONGUE)
  expect(plain).toBe(figure('main', 'working', 70, 86))
})

test('the hat is only for Claude: a subagent drawn as building stays bare', () => {
  for (const role of ['explorer', 'implementer', 'tester', 'reviewer'] as const) {
    expect(figure(role, 'working', 70, 86, 1, undefined, true)).toBe(figure(role, 'working', 70, 86))
  }
})

test('the hat is for the standing pose only: an idle Claude seated stays bare', () => {
  const idle = figure('main', 'idle', 70, 86, 1, undefined, true)
  expect(idle).not.toContain(HAT)
  expect(idle).not.toContain(TONGUE)
})

test('a still figure with the hat carries no SMIL; moving, the tongue wags', () => {
  expect(animations(figure('main', 'working', 70, 86, 1, undefined, true))).toBe(0)
  const moving = figure('main', 'working', 70, 86, 1, { elapsed: 3 }, true)
  expect(moving).toContain(HAT)
  expect(animations(moving)).toBeGreaterThan(0)
  expect(moving).toContain('rotate')
})

// ------------------------------------------------------------ Claude's image

test('Claude working with an edit tool as its last shows the hard hat', () => {
  for (const tool of ['Edit', 'Write', 'MultiEdit', 'NotebookEdit']) {
    const svg = lead(team({ status: 'working', lastTool: tool }))
    expect(svg).toContain(HAT)
    expect(svg).not.toContain(ANTENNA)
  }
})

test('Claude working with a non-edit tool keeps its antenna', () => {
  for (const tool of ['Read', 'Grep', 'Bash']) {
    const svg = lead(team({ status: 'working', lastTool: tool }))
    expect(svg).not.toContain(HAT)
    expect(svg).toContain(ANTENNA)
  }
})

test('Claude thinking, before any tool, keeps its antenna', () => {
  const svg = lead(team({ status: 'working' }))
  expect(svg).not.toContain(HAT)
  expect(svg).toContain(ANTENNA)
})

test('Claude idle with an edit as its last tool has no hat', () => {
  const svg = lead(team({ status: 'idle', lastTool: 'Edit' }))
  expect(svg).not.toContain(HAT)
  expect(svg).not.toContain(TONGUE)
})

test('with motion off Claude wears the hat with no SMIL', () => {
  const svg = lead(team({ status: 'working', lastTool: 'Edit' }), false)
  expect(svg).toContain(HAT)
  expect(animations(svg)).toBe(0)
})

// ------------------------------------------------------------ writing through a shell

test('a shell command that writes files is told by its text', () => {
  for (const command of [
    'echo hi > out.txt',
    'cat >> log.md <<EOF',
    'npm test 2>&1 | tee run.txt',
    "sed -i 's/a/b/' src/a.ts",
    'cp a.ts b.ts && git status',
    'mv old new',
    'rm -rf build',
    'mkdir -p dist',
    'Set-Content -Path a.txt -Value 1',
    'Get-Date | Out-File now.txt',
    'Remove-Item tmp -Recurse',
    'cd x\nrm -rf build',
    'npm test &> out.txt',
    'ls | xargs rm',
    'find . -name "*.tmp" -delete',
    "sed -E -i 's/a/b/' f",
    'Get-ChildItem *.tmp | ForEach-Object { Remove-Item $_ }',
    'cat > notes.md <<EOF\nsome text\nEOF',
  ]) {
    expect([command, isShellWrite(command)]).toEqual([command, true])
  }
})

test('a shell command that only reads, or sends its output nowhere, is not a write', () => {
  for (const command of [
    'git status',
    'npm test 2>&1',
    'ls > /dev/null',
    'grep -rn foo src 2>/dev/null',
    'Get-ChildItem > $null',
    'cat a.ts | grep cp',
    'echo "a > b"',
    'npm run lint -- --max-warnings=0',
    'git commit -F - <<EOF\nfix: a -> b\nEOF',
    "python - <<'PY'\nif x > 0:\n    print(x)\nPY",
    'cat <<EOF\na => b\nEOF',
    '(( a > b )) && echo yes',
    'echo hi > /dev/stderr',
    'echo hi >&2',
  ]) {
    expect([command, isShellWrite(command)]).toEqual([command, false])
  }
})

test('a heredoc with Windows line ends closes, and a long command is read at once', () => {
  expect(isShellWrite('git commit -F - <<EOF\r\nfix: a > b\r\nEOF\r\n')).toBe(false)
  expect(isShellWrite('cat > notes.md <<EOF\r\ntext\r\nEOF\r\n')).toBe(true)
  const cpp = `@'\n${Array.from({ length: 4000 }, (_, i) => `  std::cout << value_number_${i} << std::endl;`).join('\n')}\n'@ | clang++ -x c++ -`
  const body = `python - <<'PY'\r\n${Array.from({ length: 3000 }, (_, i) => `print(${i} << 2, name_${i})`).join('\r\n')}\r\nPY\r\n`
  expect(isShellWrite(`gh pr create --body "${'a -> b and count > 3 in words. '.repeat(220)}"`)).toBe(false)
  expect(isShellWrite(`node -e '${'if (a > b) c(); '.repeat(400)}'`)).toBe(false)
  const before = performance.now()
  expect(isShellWrite(body)).toBe(false)
  isShellWrite(cpp)
  expect(performance.now() - before).toBeLessThan(150)
})

test('Claude working with a shell command that writes wears the hard hat; one that reads does not', () => {
  for (const tool of ['Bash', 'PowerShell']) {
    expect(lead(team({ status: 'working', lastTool: tool, isShellWriting: true }))).toContain(HAT)
    expect(lead(team({ status: 'working', lastTool: tool, isShellWriting: false }))).not.toContain(HAT)
  }
})
