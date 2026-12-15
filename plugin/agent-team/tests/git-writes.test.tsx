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

test('reading git is not a git write', () => {
  expect(isGitWrite('git status')).toBe(false)
  expect(isGitWrite('git diff --stat')).toBe(false)
  expect(isGitWrite('git log --oneline -5')).toBe(false)
  expect(isGitWrite('git show HEAD:src/a.ts')).toBe(false)
  expect(isGitWrite('ls -la')).toBe(false)
  expect(isGitWrite('')).toBe(false)
})

test('staging, pulling and removing are git writes: the team leaves its changes unstaged', () => {
  expect(isGitWrite('git add src/a.ts')).toBe(true)
  expect(isGitWrite('git add -A')).toBe(true)
  expect(isGitWrite('git pull --rebase')).toBe(true)
  expect(isGitWrite('git rm --cached a.ts')).toBe(true)
  expect(isGitWrite('git add --help')).toBe(false)
})

test('deleting, forcing or moving a branch is a git write, listing branches is not', () => {
  expect(isGitWrite('git branch -d feat/x')).toBe(true)
  expect(isGitWrite('git branch -D feat/x')).toBe(true)
  expect(isGitWrite('git branch -f main HEAD~2')).toBe(true)
  expect(isGitWrite('git branch -M old new')).toBe(true)
  expect(isGitWrite('git branch --delete feat/x')).toBe(true)
  expect(isGitWrite('git branch --force main HEAD~2')).toBe(true)
  expect(isGitWrite('git branch --move old new')).toBe(true)
  // a force-copy overwrites a branch; pruning drops unreachable work
  expect(isGitWrite('git branch -C feat/x main')).toBe(true)
  expect(isGitWrite('git prune')).toBe(true)
  expect(isGitWrite('git gc --prune=now')).toBe(true)
  expect(isGitWrite('git gc')).toBe(false)
  // a heredoc fed to a shell is commands, and a `<<` inside a quote that spans lines opens no heredoc
  expect(isGitWrite("bash <<'EOF'\ngit push\nEOF")).toBe(true)
  expect(isGitWrite('sh -s <<EOF\ngit commit -m x\nEOF')).toBe(true)
  expect(isGitWrite('echo "a << b\nc"\ngit push')).toBe(true)
  // a rename, and short flags run together
  expect(isGitWrite('git branch -m old new')).toBe(true)
  expect(isGitWrite('git branch -df feat/x')).toBe(true)
  expect(isGitWrite('git tag -fa v1 -m "moved"')).toBe(true)
  // a new annotated tag moves nothing; a branch copy or a verbose list is no write
  expect(isGitWrite('git tag -a v1 -m "first"')).toBe(false)
  expect(isGitWrite('git branch -c feat/x feat/y')).toBe(false)
  expect(isGitWrite('git branch -vv')).toBe(false)
  expect(isGitWrite('git branch')).toBe(false)
  expect(isGitWrite('git branch -a')).toBe(false)
  expect(isGitWrite('git branch --show-current')).toBe(false)
})

test('deleting or forcing a tag is a git write, listing tags is not', () => {
  expect(isGitWrite('git tag -d v1.0.0')).toBe(true)
  expect(isGitWrite('git tag --delete v1.0.0')).toBe(true)
  expect(isGitWrite('git tag -f v1.0.0')).toBe(true)
  expect(isGitWrite('git tag --force v1.0.0')).toBe(true)
  expect(isGitWrite('git tag')).toBe(false)
  expect(isGitWrite('git tag -l "v1.*"')).toBe(false)
})

test('removing or pruning worktrees, moving refs and expiring the reflog are git writes', () => {
  expect(isGitWrite('git worktree remove ../wt')).toBe(true)
  expect(isGitWrite('git worktree prune')).toBe(true)
  expect(isGitWrite('git update-ref -d refs/heads/x')).toBe(true)
  expect(isGitWrite('git reflog expire --expire=now --all')).toBe(true)
  expect(isGitWrite('git reflog delete HEAD@{1}')).toBe(true)
  expect(isGitWrite('git worktree list')).toBe(false)
  expect(isGitWrite('git reflog')).toBe(false)
  expect(isGitWrite('git reflog show -5')).toBe(false)
})

test('a heredoc body is text, not commands; a command after it still counts', () => {
  expect(isGitWrite("cat > a.md <<'EOF'\ngit commit -m x\nEOF")).toBe(false)
  expect(isGitWrite('cat > a.md <<EOF\ngit push\nEOF')).toBe(false)
  expect(isGitWrite('cat > a.md <<-"EOF"\n\tgit reset --hard\n\tEOF')).toBe(false)
  expect(isGitWrite("cat > a.md <<'EOF'\ngit commit -m x\nEOF\ngit push")).toBe(true)
  expect(isGitWrite('git commit -F - <<EOF\nmessage\nEOF')).toBe(true)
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
  expect(await denyOf($, { command: 'git diff a.ts', agentId: 'impl-1' })).toBeUndefined()
  expect(await denyOf($, { command: 'git add a.ts', agentId: 'impl-1' })).toBe(pushed)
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
