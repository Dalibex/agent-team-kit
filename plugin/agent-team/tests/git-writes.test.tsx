import { expect } from 'claude-code/testing'
import { test } from './support'
import type { Engine } from 'claude-code/testing'

import { isGitWrite } from '../hooks/state'
import { boot, spawn, start } from './support'

/** What a shell call came back with: its deny text, if it was refused. */
const denyOf = async ($: Engine, call: Record<string, unknown>): Promise<string | undefined> =>
  ((await $.tool.call({ tool: 'Bash', ...call } as never)) as { deny?: string }).deny

// ------------------------------------------------------------ the matcher

test('commit, push, reset, stash and checkout are git writes', () => {
  expect(isGitWrite('git commit -m "fix: x"')).toBe(true)
  expect(isGitWrite('git push origin feat/x')).toBe(true)
  expect(isGitWrite('git reset --hard HEAD~1')).toBe(true)
  expect(isGitWrite('git stash')).toBe(true)
  expect(isGitWrite('git checkout -- src/a.ts')).toBe(true)
})

test('restore, clean, switch, merge, rebase, cherry-pick, revert and am are git writes too', () => {
  expect(isGitWrite('git restore src/a.ts')).toBe(true)
  expect(isGitWrite('git clean -fd')).toBe(true)
  expect(isGitWrite('git switch main')).toBe(true)
  expect(isGitWrite('git merge feat/x')).toBe(true)
  expect(isGitWrite('git rebase -i main')).toBe(true)
  expect(isGitWrite('git cherry-pick abc123')).toBe(true)
  expect(isGitWrite('git revert HEAD')).toBe(true)
  expect(isGitWrite('git am < fix.patch')).toBe(true)
})

test('listing or showing the stash and asking for help are not git writes', () => {
  expect(isGitWrite('git stash list')).toBe(false)
  expect(isGitWrite('git stash show -p stash@{0}')).toBe(false)
  expect(isGitWrite('git commit --help')).toBe(false)
  expect(isGitWrite('git rebase -h')).toBe(false)
  expect(isGitWrite('git stash pop')).toBe(true)
  expect(isGitWrite('git stash push -m wip')).toBe(true)
})

test('reading git and staging are not git writes', () => {
  expect(isGitWrite('git status')).toBe(false)
  expect(isGitWrite('git diff --stat')).toBe(false)
  expect(isGitWrite('git log --oneline -5')).toBe(false)
  expect(isGitWrite('git add src/a.ts')).toBe(false)
  expect(isGitWrite('git show HEAD:src/a.ts')).toBe(false)
  expect(isGitWrite('ls -la')).toBe(false)
  expect(isGitWrite('')).toBe(false)
})

test('global options before the subcommand do not hide it', () => {
  expect(isGitWrite('git -C /work/repo commit -m x')).toBe(true)
  expect(isGitWrite('git -C "C:/Users/a b/repo" push')).toBe(true)
  expect(isGitWrite('git -c user.name=x -c core.editor=true commit')).toBe(true)
  expect(isGitWrite('git --no-pager --git-dir=.git stash pop')).toBe(true)
  expect(isGitWrite('git --work-tree /w reset')).toBe(true)
  expect(isGitWrite('git -C /work/repo status')).toBe(false)
  expect(isGitWrite('git --no-pager log')).toBe(false)
})

test('a write anywhere in a chain counts, a quoted mention does not', () => {
  expect(isGitWrite('git add . && git commit -m x')).toBe(true)
  expect(isGitWrite('npm test; git push')).toBe(true)
  expect(isGitWrite('git status || git stash')).toBe(true)
  expect(isGitWrite('cd /w\ngit checkout main')).toBe(true)
  expect(isGitWrite('echo $(git reset HEAD)')).toBe(true)
  expect(isGitWrite('& git push')).toBe(true)
  expect(isGitWrite('GIT_AUTHOR_NAME=x git commit')).toBe(true)
  expect(isGitWrite('/usr/bin/git push')).toBe(true)
  expect(isGitWrite('git.exe commit')).toBe(true)
  expect(isGitWrite('echo "do not git push"')).toBe(false)
  expect(isGitWrite("grep -n 'git commit' README.md")).toBe(false)
  expect(isGitWrite('git log --grep commit')).toBe(false)
  expect(isGitWrite('gitk push')).toBe(false)
})

// ------------------------------------------------------------ the hook

test('a team agent is refused git writes in Bash and PowerShell, and still reads git', async ($, on) => {
  boot(on)
  await start($)
  await spawn($, 'impl-1', 'agent-team:implementer')

  const pushed = await denyOf($, { command: 'git push', agentId: 'impl-1' })
  expect(pushed).toBe('agent-team: team agents leave their changes in the working tree; the lead proposes commits to the user.')
  expect(await denyOf($, { tool: 'PowerShell', command: 'git add a.ts; git commit -m x', agentId: 'impl-1' })).toBe(pushed)
  expect(await denyOf($, { command: 'git status', agentId: 'impl-1' })).toBeUndefined()
  expect(await denyOf($, { command: 'git add a.ts', agentId: 'impl-1' })).toBeUndefined()
})

test('a team agent the pane did not see start is refused git writes once its row is adopted', async ($, on) => {
  const world = boot(on)
  await start($)
  world.listed = [{ id: 'late-1', type: 'agent-team:implementer', description: 'Job late-1', status: 'running' }] as never

  expect(await denyOf($, { command: 'git commit -m x', agentId: 'late-1' })).toBe(
    'agent-team: team agents leave their changes in the working tree; the lead proposes commits to the user.',
  )
})

test('the lead and agents outside the team keep their git writes', async ($, on) => {
  boot(on)
  await start($)
  await spawn($, 'x1', 'Explore')

  expect(await denyOf($, { command: 'git commit -m x' })).toBeUndefined()
  expect(await denyOf($, { command: 'git push', agentId: 'x1' })).toBeUndefined()
})
