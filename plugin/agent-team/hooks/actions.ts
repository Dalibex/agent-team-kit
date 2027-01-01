// Everything that acts through `$`: the pane's writes, git and gh, sounds, notices and the skill slots.

import { atom, read, update } from 'claude-code'
import type { EngineInterface, SessionMeasureInput, Timer, UiPressArgument } from 'claude-code'
import { EDGE_MIN_MS, edgeToArm, holdEndOf, nextEdgeOf, nextFrames, settleEdgeOf } from './state'
import type { Frames, Picture } from './state'
import type { AgentRow, ConfigPath, ContextLimit, EnableAsk, EnableScope, ForegroundJob, Pack, PackZones, Role, ShellTask, SkillView, Team, TeamModels, TeamRole, Trail, ZoneBook } from '../types'
import { ciFinished, opsOf, readGit } from './github'
import { classify, progressOf } from './jobs'
import { contextLimitOf, contextOfUsage, extendTrail, newWarnings, pruneWarned, refreshContext, resetText, trailFrom, usageOf, windowName } from './usage'
import { COMPACT_ENV, NO_COMPACT } from './stats'
import { clampCompactWindow, COMPACT_MIN, compactLabel, compactMax, parseCompactWindow } from './state'
import { lang, t, tn } from './i18n'
import { hasSlimRules, NO_RULES_OFFER, planInstall, planRemove, planSlim, RULES_SEEN_KEY, RULES_TEXT, rulesInside, rulesOfferOf, rulesSeenFrom, rulesStanding, SLIM_TEXT, withRulesSeen } from './rules'
import type { UpdateRecord } from './update'
import { isNewer, manifestVersion, recordFrom, releaseFrom, RELEASE_URL, runningFrom, RUNNING_KEY, UPDATE_KEY, UPDATE_MS } from './update'
import { branding, FAIL_SOUND, LOOK, seconds } from './look'
import { OPEN_KEY, PANE } from './state'
import { SETUP_STEPS, stepsOf } from './state'
import type { ArmedEntry, RoleModelRow, SetupStep, SkillChoice } from '../types'
import { NO_PACK_DELETES, packDeleteAskedText, packDeleteNote, packProjectsOf, carriedPicks, carriedZones, packAuditText, groupsInUse, packShelves, organizePrompt, PACK_REVIEW_KEY, reviewBookFrom, withReviews } from './state'
import type { ReviewMark, Shelf } from './state'
import { NO_NEWER_WINDOW, textHash } from './state'
import { ZONE_GLOBS_MAX } from './state'
import type { PackCarry } from './state'
import { afterAgentCall, rootPath, NO_ZONES, ZONES_KEY, zoneBookFrom, zoneToolOn, NO_KINDS, PLUGIN_ID, PRESENCE_ONLY, configPathsOf, choiceLines, enabledFrom, enabledNote, hiddenSkillsFrom, enableAskedText, enableTargetOf, fingerprintText, installedFrom, MANIFESTS, NO_ASKS, NO_PATHS, NO_PLUGINS, NO_SETUP, pluginNameOf, pluginsSeen, SETUP_KEY, setupBookFrom, setupPrompt, skillDescriptionOf, skillNameOf, TESTS_RULE, ARMED_KEY, armedBookFrom, runsFileName, CHIME_GAP_MS, cleanPackName, DELEGATION_KEY, PACK_NAME_MAX, packsFrom, packToolOn, projectKeyOf, reviewWarning, numstatLines, closeRow, COMMAND, cycled, DEFAULT_MODELS, EMPTY, MODELS_KEY, modelsEntry, modelsFrom, TEAM_EFFORTS, TEAM_MODELS, FIRST_TAB, GIT_SHAPE, isShellRunning, jobEndOf, LONG_MS, namesCommittedWork, MOTION_KEY, DEFAULT_REST_MIN, REST_CHOICES, REST_KEY, restEdgeOf, restMsOf, NOTIFY_KEY, SOUND_KEY, needsTail, NO_CHOICES, NO_IDS, NO_PACKS, NO_PICKER, NO_SLOTS, NO_UPDATE, packDeleteAsk, PACKS_VIEW, roleOf, shellOf, shellSound, SKILLS_EDIT, SLOTS_KEY, slotsFrom, STALE_MS, statusOfListed, stopLeftovers, stoppedIdOf, TAB_KEY, TAIL_MAX_BYTES, TEAM_SHAPE, titleOf, TOUCHES_GIT, TRAIL_KEY, USAGE_SHAPE, WARNED_KEY, withArmed, withJob, withPackSkill, withRows, withShell } from './state'
import type { CardId, GitOperation, InstalledPlugin, PackToolOutcome, Ran, SetupRecord, ShellCall } from './state'
import type { SetupState } from '../types'
import type { HandoverReason, HandoverRecord } from '../types'
import { handoverRequest, NO_PENDING } from './state'
import { withoutPackZones } from './state'
import { loadedSkillsOf } from './state'
import { handoverBookFrom, handoverContext, handoverFile, handoverFileNameOf, HANDOVER_DIR, HANDOVER_FRESH_MS, HANDOVER_KEY, NO_GUARD, NO_PROPOSAL, withHandover } from './state'
import { contextLevelOf, percentText } from './usage'
import { NO_USAGE } from './usage'
import { NO_GIT } from './github'
import type { SubTabs } from '../types'
import { FIRST_SUB_TABS, SUB_TABS_KEY } from './state'
import { hasSkillsTable, isProjectRoot, NO_LOCAL, projectMarkersFrom, scopedPluginsOf, setupRootOf, setupStateIn, worktreeSetupOf } from './state'
import { isOwnPlugin, opensAsText } from './state'
import { checkLightAfter, MEASURE_KEY, NO_CHECKS, reviewLines, roleModelRows } from './state'
import { GROUP_FOLD_PREFIX, groupsKept, holdsSkill, NO_PACK_GROUPS, OLD_PACK_GROUPS_KEY, OLD_PACKS_KEYS, PACK_FOLDS_KEY, packGroupsFrom, SHELF_KEY, shelfEntry, shelfFrom, skillsAsked, skillSearchText } from './state'
import type { PackGroup } from '../types'

// The state this module reads or writes; refs written here, starts and shapes from state.ts.
const team = atom({ plugin: 'agent-team', key: 'team' } as const, EMPTY, { shape: TEAM_SHAPE })
const now = atom({ plugin: 'agent-team', key: 'now' } as const, 0)
const expanded = atom({ plugin: 'agent-team', key: 'expanded' } as const, NO_IDS)
const usage = atom({ plugin: 'agent-team', key: 'usage' } as const, NO_USAGE, { shape: USAGE_SHAPE })
const compact = atom({ plugin: 'agent-team', key: 'compact' } as const, NO_COMPACT)
const git = atom({ plugin: 'agent-team', key: 'git' } as const, NO_GIT, { shape: GIT_SHAPE })
const tab = atom({ plugin: 'agent-team', key: 'tab' } as const, FIRST_TAB)
const subTabs = atom({ plugin: 'agent-team', key: 'subTabs' } as const, FIRST_SUB_TABS)
const slots = atom({ plugin: 'agent-team', key: 'slots' } as const, NO_SLOTS)
const armed = atom({ plugin: 'agent-team', key: 'armed' } as const, NO_IDS)
const choices = atom({ plugin: 'agent-team', key: 'choices' } as const, NO_CHOICES)
const picker = atom({ plugin: 'agent-team', key: 'picker' } as const, NO_PICKER)
const packs = atom({ plugin: 'agent-team', key: 'packs' } as const, NO_PACKS)
const armedPacks = atom({ plugin: 'agent-team', key: 'armedPacks' } as const, NO_IDS)
const packGroups = atom({ plugin: 'agent-team', key: 'packGroups' } as const, NO_PACK_GROUPS)
const zones = atom({ plugin: 'agent-team', key: 'zones' } as const, NO_ZONES)
const project = atom({ plugin: 'agent-team', key: 'project' } as const, '')
const skillView = atom({ plugin: 'agent-team', key: 'skillView' } as const, PACKS_VIEW)
const delegation = atom({ plugin: 'agent-team', key: 'delegation' } as const, true)
const cwd = atom({ plugin: 'agent-team', key: 'cwd' } as const, '')
const projectRepo = atom({ plugin: 'agent-team', key: 'projectRepo' } as const, '')
const updateNotice = atom({ plugin: 'agent-team', key: 'update' } as const, NO_UPDATE)
const newerWindow = atom({ plugin: 'agent-team', key: 'newerWindow' } as const, NO_NEWER_WINDOW)
const models = atom({ plugin: 'agent-team', key: 'models' } as const, DEFAULT_MODELS)
const soundOn = atom({ plugin: 'agent-team', key: 'soundOn' } as const, true)
const notifyOn = atom({ plugin: 'agent-team', key: 'notifyOn' } as const, true)
const motionOn = atom({ plugin: 'agent-team', key: 'motionOn' } as const, true)
const restAfter = atom({ plugin: 'agent-team', key: 'restAfter' } as const, DEFAULT_REST_MIN)
const updating = atom({ plugin: 'agent-team', key: 'updating' } as const, false)
const plugins = atom({ plugin: 'agent-team', key: 'plugins' } as const, NO_PLUGINS)
const enableAsks = atom({ plugin: 'agent-team', key: 'enableAsks' } as const, NO_ASKS)
const enableNotes = atom({ plugin: 'agent-team', key: 'enableNotes' } as const, NO_IDS)
const packDeleteAsks = atom({ plugin: 'agent-team', key: 'packDeleteAsks' } as const, NO_PACK_DELETES)
const setup = atom({ plugin: 'agent-team', key: 'setup' } as const, NO_SETUP)
const setupCard = atom({ plugin: 'agent-team', key: 'setupCard' } as const, false)
const packReview = atom({ plugin: 'agent-team', key: 'packReview' } as const, NO_IDS)
const rulesOffer = atom({ plugin: 'agent-team', key: 'rulesOffer' } as const, NO_RULES_OFFER)
const setupError = atom({ plugin: 'agent-team', key: 'setupError' } as const, '')
const setupFilled = atom({ plugin: 'agent-team', key: 'setupFilled' } as const, false)
const paneClosed = atom({ plugin: 'agent-team', key: 'paneClosed' } as const, false)
const setupStepsAt = atom({ plugin: 'agent-team', key: 'setupStepsAt' } as const, '' as '' | 'card' | 'summary')
const setupSteps = atom({ plugin: 'agent-team', key: 'setupSteps' } as const, [...SETUP_STEPS])
const setupOffer = atom({ plugin: 'agent-team', key: 'setupOffer' } as const, true)
const worktreeSetup = atom({ plugin: 'agent-team', key: 'worktreeSetup' } as const, 'shared' as 'shared' | 'separate')
const projectMarkers = atom({ plugin: 'agent-team', key: 'projectMarkers' } as const, [] as string[])
const localPluginErrors = atom({ plugin: 'agent-team', key: 'localPluginErrors' } as const, {} as Record<string, string>)
const skillKinds = atom({ plugin: 'agent-team', key: 'skillKinds' } as const, NO_KINDS)
const configPaths = atom({ plugin: 'agent-team', key: 'configPaths' } as const, NO_PATHS)
const projectLocal = atom({ plugin: 'agent-team', key: 'projectLocal' } as const, NO_LOCAL)
const autoCompactGuard = atom({ plugin: 'agent-team', key: 'autoCompact' } as const, NO_GUARD)
const proposal = atom({ plugin: 'agent-team', key: 'proposal' } as const, NO_PROPOSAL)
const handoverPending = atom({ plugin: 'agent-team', key: 'handoverPending' } as const, NO_PENDING)
const measureOn = atom({ plugin: 'agent-team', key: 'measureOn' } as const, false)
const checkLight = atom({ plugin: 'agent-team', key: 'checkLight' } as const, NO_CHECKS)
const uses = atom({ plugin: 'agent-team', key: 'uses' } as const, {} as Record<string, number>)

/**
 * Whether this process measures a build on trial: `AGENT_TEAM_MEASURE=1` in
 * its environment. Read at each session start; the status line then always
 * says so, so the person knows which sessions count as trial data. The Usage
 * tab's toggle (`measureOn`, kept in the store) turns measuring on too; the
 * variable set, the toggle has no say.
 */
let isMeasureForced = false

export async function readMeasuring($: EngineInterface): Promise<void> {
  isMeasureForced = (await $.env.get('AGENT_TEAM_MEASURE').catch(() => undefined))?.trim() === '1'
}

/** Whether `AGENT_TEAM_MEASURE=1` forces measuring on: the Usage tab's row then only says so. */
export const isMeasuringForced = (): boolean => isMeasureForced

/** Whether this session measures: the variable, or the Usage tab's toggle. */
export async function isMeasuring($: EngineInterface): Promise<boolean> {
  return isMeasureForced || (await read($, measureOn))
}

/**
 * Counts one use of a pane function (a usage read, a compaction...) for the trial ledger.
 * Counted only while measuring, so a session that is not measured writes nothing to state for it. Never throws.
 */
export async function noteUse($: EngineInterface, name: string): Promise<void> {
  await quietly(
    (async () => {
      if (!(await isMeasuring($))) return
      await update($, uses, u => ({ ...u, [name]: (u[name] ?? 0) + 1 }))
    })(),
  )
}

/** Updates the checks light after a finished call. Never throws. */
export async function noteCheck(
  $: EngineInterface,
  call: { tool: string; command?: unknown; isEdit: boolean; isError: boolean; output?: string; isBackground?: boolean },
): Promise<void> {
  await quietly(update($, checkLight, light => checkLightAfter(light, call)))
}

/**
 * The uncommitted change a reviewer is sent on, read once per spawn for its
 * brief and for its size: the change by file (`--numstat`: full paths, no
 * bars), the files git does not track, and the commits the branch is ahead.
 * Undefined outside a repository, for a reviewer working in another folder, and
 * when the brief names committed work; a read that failed is left undefined.
 */
export type ReviewDiff = { numstat?: string; untracked?: string[]; ahead: number }

export async function readReviewDiff($: EngineInterface, spawnCwd: string | undefined, brief: string): Promise<ReviewDiff | undefined> {
  const g = await read($, git)
  const isHere = spawnCwd === undefined || projectKeyOf(spawnCwd) === (await read($, project))
  if (g.state !== 'ok' || !isHere || namesCommittedWork(brief)) return undefined
  const runGit = (argv: string[]) => $.process.run(argv, { timeoutMs: 3000 }).catch(() => ({ exitCode: -1, stdout: '' }))
  const [stat, fresh] = await Promise.all([runGit(['git', 'diff', '--numstat', 'HEAD']), runGit(['git', 'ls-files', '--others', '--exclude-standard'])])

  return {
    ...(stat.exitCode === 0 ? { numstat: stat.stdout } : {}),
    ...(fresh.exitCode === 0 ? { untracked: fresh.stdout.split(/\r?\n/).filter(path => path.trim() !== '') } : {}),
    ahead: g.ahead,
  }
}

/** What a reviewer's brief adds: the change as `readReviewDiff` read it, and the session's last check. */
export async function reviewBriefLines($: EngineInterface, diff: ReviewDiff | undefined): Promise<string[]> {
  return reviewLines(diff?.numstat ?? '', diff?.untracked ?? [], await read($, checkLight), diff?.ahead ?? 0)
}

/** What the session used so far, by function. */
export async function usesOf($: EngineInterface): Promise<Record<string, number>> {
  return read($, uses)
}

/** Turns measuring on or off from the Usage tab; kept in the store for later sessions. Forced by the variable, it does nothing. */
export async function toggleMeasure($: EngineInterface): Promise<void> {
  if (isMeasureForced) return
  const isOn = await update($, measureOn, was => !was)
  await quietly($.store.set(MEASURE_KEY, isOn))
  await quietly(refreshStatus($))
}

/** Pins one line under the prompt with what is alive, and the measuring flag; clears it when idle and not measuring. */
export async function refreshStatus($: EngineInterface): Promise<void> {
  const squad = await read($, team)
  const at = await $.clock.now()
  const agents = squad.agents.filter(a => a.status === 'running').length
  const shells = squad.shells.filter(sh => isShellRunning(sh, at)).length
  const measuring = await isMeasuring($)
  if (agents === 0 && shells === 0 && !measuring) {
    $.ui.status(undefined)

    return
  }
  const parts: string[] = measuring ? [t('status.measuring')] : []
  if (agents > 0) parts.push(tn(agents, 'status.agents.one', 'status.agents.other'))
  if (shells > 0) parts.push(tn(shells, 'status.shells.one', 'status.shells.other'))
  $.ui.status(`${branding.statusPrefix}: ${parts.join(' · ')}`)
}

/**
 * Plays one of the mod's clips and never throws. On Windows the engine has no
 * player, so PowerShell's SoundPlayer plays the file; elsewhere the engine does.
 * Sounds muted in the pane play nothing.
 */
export async function playClip($: EngineInterface, clip: string): Promise<void> {
  try {
    if (!(await read($, soundOn))) return
    if ((await $.env.get('OS')) === 'Windows_NT') {
      // The path travels in an environment variable, so no quoting can break the command.
      const file = `${$.plugin.root}/${clip}`.replace(/\//g, '\\')
      await $.process.run(
        [
          'powershell.exe',
          '-NoProfile',
          '-NonInteractive',
          '-WindowStyle',
          'Hidden',
          '-Command',
          '(New-Object Media.SoundPlayer $env:AGENT_TEAM_CLIP).PlaySync()',
        ],
        { env: { AGENT_TEAM_CLIP: file }, timeoutMs: 10_000 },
      )

      return
    }
    await $.audio.play({ asset: clip })
  } catch {
    // no player here: the pane still shows the end
  }
}

/**
 * Ends the rows whose end the pane missed: the engine says they ended, or no
 * longer lists them and they went quiet. A row active since the list was
 * taken (a tool call, a resume) is newer than the snapshot and left alone; a
 * row closed here still takes its own turn.complete if that arrives late.
 */
export async function reconcile($: EngineInterface, listedAt: number): Promise<void> {
  const listed = new Map((await $.agent.list()).map(a => [a.id, a.status]))
  // A closed row's foreground jobs lost their end with it: left running, they would spin and keep the ticker busy.
  const close = (acc: Team, id: string, end: Parameters<typeof closeRow>[2]): Team => {
    const closed = closeRow(acc, id, end)

    return { ...closed, jobs: stopLeftovers(closed.jobs, id, listedAt) }
  }
  await update($, team, squad =>
    squad.agents.reduce((acc, row) => {
      if (row.status !== 'running' || row.lastActiveAt >= listedAt) return acc
      const status = listed.get(row.id)
      const ended = status === undefined ? undefined : statusOfListed(status)
      if (ended !== undefined) {
        return close(acc, row.id, {
          status: ended,
          endedAt: listedAt,
          endNote: t('end.listed'),
          closedByList: true,
        })
      }
      if (status === undefined && listedAt - row.lastActiveAt > STALE_MS) {
        return close(acc, row.id, {
          status: 'stopped',
          endedAt: listedAt,
          endNote: t('end.quiet', { time: seconds(listedAt - row.lastActiveAt) }),
          closedByList: true,
        })
      }

      return acc
    }, squad),
  )
  await update($, now, () => listedAt)
  await refreshStatus($)
}

/**
 * Closes the shell a task notification is about, by the ids it carries; with
 * `command` (TaskStop's answer names it), the one shell without a task id
 * running it when no id matches. Any shell not ended counts, however old.
 */
export async function closeShell(
  $: EngineInterface,
  task: { id?: string; toolUseId?: string; status?: string; command?: string },
  how: string,
): Promise<ShellTask | undefined> {
  const at = await $.clock.now()
  let hit: ShellTask | undefined
  const key = task.id ?? task.toolUseId ?? ''
  await update($, team, t => {
    hit = undefined
    if (key !== '' && t.seen.includes(key)) return t
    const running = t.shells.filter(sh => sh.endedAt === undefined)
    const squash = (v: string): string => v.replace(/\s+/g, ' ').trim()
    const command = task.command === undefined ? '' : squash(task.command)
    const byCommand = command === '' ? [] : running.filter(sh => sh.taskId === undefined && squash(sh.command) === command)
    const found =
      running.find(sh => task.toolUseId !== undefined && sh.id === task.toolUseId) ??
      running.find(sh => task.id !== undefined && (sh.taskId === task.id || sh.id === task.id)) ??
      (byCommand.length === 1 ? byCommand[0] : undefined)
    if (found === undefined) return t
    const closed: ShellTask = {
      ...found,
      taskId: found.taskId ?? task.id,
      endedAt: at,
      outcome: task.status ?? 'completed',
      diag: `${found.diag}; ${how}`,
    }
    hit = closed
    const keys = [task.id, task.toolUseId].filter((k): k is string => k !== undefined && k !== '')

    return {
      ...t,
      seen: [...t.seen, ...keys].slice(-30),
      shells: t.shells.map(sh => (sh === found ? closed : sh)),
    }
  })
  if (hit !== undefined) await quietly(update($, now, () => at))

  return hit
}

/**
 * A background shell stopped with TaskStop: no task notification follows, so
 * the call's own answer closes its row as stopped, at once.
 */
export async function onTaskStop(
  $: EngineInterface,
  asked: { task_id?: string; shell_id?: string },
  ran: Ran,
): Promise<void> {
  const id = stoppedIdOf(asked, ran)
  if (id === undefined) return
  // A shell whose task id was never read is found by the command the answer names.
  const command = (ran.result as { command?: unknown } | undefined)?.command
  const closed = await closeShell(
    $,
    { id, status: 'killed', ...(typeof command === 'string' ? { command } : {}) },
    'stopped with TaskStop',
  )
  if (closed !== undefined) await quietly(refreshStatus($))
}

/**
 * Handles the text of a task notification, whatever path brought it: closes
 * the shell it is about (by id, by quoted command, or as the only one running)
 * and keeps a trace line for the unfolded rows.
 */
export async function onNoticeText(
  $: EngineInterface,
  text: string,
  via: string,
  loop?: string,
): Promise<ShellTask | undefined> {
  const id = /<task-id>\s*([^<\s]+)\s*<\/task-id>/.exec(text)?.[1]
  const status = /<status>\s*([^<\s]+)\s*<\/status>/.exec(text)?.[1] ?? 'completed'
  const isAboutAnAgent = /subagent|agent\s+"|agentId/i.test(text)
  const at = await $.clock.now()
  let closed: ShellTask | undefined
  const squash = (v: string): string => v.replace(/\s+/g, ' ').trim()
  const flat = squash(text)
  const key = id ?? `text:${flat.slice(0, 200)}`
  await update($, team, t => {
    closed = undefined
    // The same notice can arrive by the delivery event, the transcript row and
    // the turn it wakes: handle it once.
    if (t.seen.includes(key)) return t
    const inLoop = (sh: ShellTask): boolean => (sh.owner?.id ?? undefined) === loop
    // The guesses (by quoted text, as the only one running) count running shells alone; a match by
    // id reaches any shell not ended, however old: one past SHELL_MS may still run, and its end is news.
    const running = t.shells.filter(sh => isShellRunning(sh, at) && inLoop(sh))
    const byId = t.shells
      .filter(sh => sh.endedAt === undefined)
      .find(sh => id !== undefined && (sh.taskId === id || sh.id === id))
    const idIsKnown = id !== undefined && t.shells.some(sh => sh.taskId === id || sh.id === id)
    // By text only when exactly one running shell is quoted: two Maven calls
    // share their first characters, so a prefix is never enough.
    const byText = running.filter(
      sh => flat.includes(squash(sh.command)) || flat.includes(squash(sh.description)),
    )
    let hit = byId ?? (byText.length === 1 ? byText[0] : undefined)
    let how =
      hit === undefined
        ? ''
        : byId !== undefined
          ? `matched by id via ${via}`
          : `matched by its whole command or description via ${via}`
    // A notice that names a task the pane does not know is about something
    // else: never guess from it. Only an id-less notice may fall back.
    if (hit === undefined && id === undefined && running.length === 1 && !isAboutAnAgent && !idIsKnown) {
      hit = running[0]
      how = `matched as the only running shell via ${via}`
    }
    const notice = `${via} · ${status} ${id ?? '(no id)'}: ${text.replace(/\s+/g, ' ').slice(0, 140)}`
    const ended = hit === undefined ? undefined : { ...hit, endedAt: at, outcome: status, diag: `${hit.diag}; ${how}` }
    closed = ended

    return {
      ...t,
      seen: [...t.seen, key].slice(-30),
      notices: [...t.notices, notice].slice(-4),
      shells: hit === undefined ? t.shells : t.shells.map(sh => (sh === hit && ended !== undefined ? ended : sh)),
    }
  })
  await quietly(update($, now, () => at))
  if (closed !== undefined) await quietly(refreshStatus($))

  return closed
}

// ------------------------------------------------------------------ hooks

/**
 * Adopts agents the pane did not see start: the ones already running when
 * the plugin loaded (a /reload-plugins mid-task) or whose spawn it missed.
 * `ids` limits the adoption to those agents; absent, every running agent.
 */
export async function adopt(
  $: EngineInterface,
  ids?: readonly string[],
): Promise<void> {
  const list = await $.agent.list()
  const at = await $.clock.now()
  const running = list.filter(
    a =>
      (a.status === 'running' || a.status === 'pending' || a.status === 'waiting') &&
      (ids === undefined || ids.includes(a.id)),
  )
  if (running.length === 0) return
  await update($, team, squad => {
    const known = new Set(squad.agents.map(a => a.id))
    const rows: AgentRow[] = running
      .filter(a => !known.has(a.id))
      .map(a => ({
        id: a.id,
        type: a.type,
        role: roleOf(a.type),
        description: a.description,
        prompt: t('agent.unseen'),
        startedAt: at,
        lastActiveAt: at,
        calls: 0,
        status: 'running',
      }))

    return rows.length === 0 ? squad : { ...squad, agents: withRows(squad.agents, rows) }
  })
  await update($, now, () => at)
}

/** Runs a state write and swallows its failure: the pane must never block. */
export const quietly = async (write: Promise<unknown>): Promise<void> => {
  try {
    await write
  } catch {
    // a lost redraw is better than a denied tool call
  }
}

// Endings that land together (a notice by two paths, two agents at once) play
// one sound. A module variable: a reload resets it, which costs at most a chime.
export let lastChimeAt = Number.NEGATIVE_INFINITY

/** Plays a clip unless another one just played. */
export async function chime($: EngineInterface, clip: string | undefined): Promise<void> {
  if (clip === undefined) return
  try {
    const at = await $.clock.now()
    if (at - lastChimeAt < CHIME_GAP_MS) return
    lastChimeAt = at
  } catch {
    return
  }
  await playClip($, clip)
}

/** A notice's text, whatever path brought it: close its shell and ring its owner's sound. */
export async function onNotice($: EngineInterface, text: string, via: string, loop?: string): Promise<void> {
  try {
    const closed = await onNoticeText($, text, via, loop)
    if (closed !== undefined) {
      void chime($, shellSound(closed))
      announceShell($, closed)
    }
  } catch {
    // the pane must never hold a delivery up
  }
}

/**
 * Turns the Agent tool's team paragraph on or off. The engine keeps the tool's
 * text for the thread it has sent: dropping the cached answer makes the change
 * reach the next conversation or compaction, the prompt cache left whole.
 */
export async function toggleDelegation($: EngineInterface): Promise<void> {
  const isOn = await update($, delegation, was => !was)
  await quietly($.store.set(DELEGATION_KEY, isOn))
  $.ui.invalidate('tool.describe')
}

/** Mutes the pane's sounds or turns them back on; kept in the store for later sessions. */
export async function toggleSound($: EngineInterface): Promise<void> {
  const isOn = await update($, soundOn, was => !was)
  await quietly($.store.set(SOUND_KEY, isOn))
}

/** Turns the pane's system notifications off or back on; kept in the store for later sessions. */
export async function toggleNotify($: EngineInterface): Promise<void> {
  const isOn = await update($, notifyOn, was => !was)
  await quietly($.store.set(NOTIFY_KEY, isOn))
}

/** Turns the drawing's animations off (a still pose per state) or back on; kept in the store for later sessions. */
export async function toggleMotion($: EngineInterface): Promise<void> {
  const isOn = await update($, motionOn, was => !was)
  await quietly($.store.set(MOTION_KEY, isOn))
}

/** Steps the quiet stretch after which the figures rest to the next choice (never, then 1 to 30 minutes); kept in the store. */
export async function cycleRest($: EngineInterface): Promise<void> {
  const next = await update($, restAfter, was => REST_CHOICES[(REST_CHOICES.indexOf(was as (typeof REST_CHOICES)[number]) + 1) % REST_CHOICES.length] ?? DEFAULT_REST_MIN)
  await quietly($.store.set(REST_KEY, next))
  // the rest's moment moved: the edge timer waits for the new one
  await quietly(armEdge($))
}

// The models' changes, one after another: two quick presses each read the store after the other wrote.
// A module variable: a reload starts an empty queue.
let modelsQueue: Promise<void> = Promise.resolve()

/**
 * Writes the team's models and keeps them in the store; the next spawn of a
 * team agent runs on them. The Agent tool's team paragraph names them: its
 * cached text is dropped, as the Delegate switch does, for the next conversation.
 * Calls are queued, so none reads the store before the one ahead of it wrote;
 * a failed one does not stop the next.
 */
async function setModels($: EngineInterface, change: (models: TeamModels) => TeamModels): Promise<void> {
  const run = modelsQueue.then(() => applyModels($, change))
  modelsQueue = run.catch(() => undefined)

  return run
}

/** One change of the team's models, applied to what the store holds now. */
async function applyModels($: EngineInterface, change: (models: TeamModels) => TeamModels): Promise<void> {
  // The store is the one truth, shared by every window: a change applies to what it holds now, so another
  // window's choice made since this one started is kept. Only a store that cannot be read falls back to the atom.
  const stored = await $.store.get(MODELS_KEY).then(modelsFrom, () => undefined)
  const changed = change(stored ?? (await read($, models)))
  // The store first: a tool call or description reading it back meanwhile must not bring the old value back.
  await quietly($.store.set(MODELS_KEY, modelsEntry(changed)))
  await update($, models, () => changed)
  $.ui.invalidate('tool.describe')
}

/** Moves a role's model to the next one: Haiku, Sonnet, Opus, then Haiku again. */
export async function cycleModel($: EngineInterface, role: TeamRole): Promise<void> {
  await setModels($, m => ({ ...m, [role]: { ...m[role], model: cycled(TEAM_MODELS, m[role].model) } }))
}

/** Moves a role's effort to the next level: low up to max, then low again. */
export async function cycleEffort($: EngineInterface, role: TeamRole): Promise<void> {
  await setModels($, m => ({ ...m, [role]: { ...m[role], effort: cycled(TEAM_EFFORTS, m[role].effort) } }))
}

/** Puts every role back on what its agent file says. */
export async function resetModels($: EngineInterface): Promise<void> {
  await setModels($, () => DEFAULT_MODELS)
}

/** Shows a tab under the drawing; the next session opens on it. An ungrouping or a rename left half-way is forgotten. */
export async function showTab($: EngineInterface, id: CardId): Promise<void> {
  await update($, tab, () => id)
  await update($, expanded, list => list.filter(one => !isGroupHalfWay(one)))
  await quietly($.store.set(TAB_KEY, id))
}

/** Shows one sub-tab of a card; the next session opens on it. */
export async function showSubTab<K extends keyof SubTabs>($: EngineInterface, card: K, id: SubTabs[K]): Promise<void> {
  await update($, subTabs, s => ({ ...s, [card]: id }))
  await quietly($.store.set(SUB_TABS_KEY, await read($, subTabs)))
}

/** Fills the pickers with the session's slash commands and skills, this pane's own left out.
 * Built-ins stay, flagged: bundled skills (`simplify`) count as installed, and
 * the API cannot tell them from built-in commands (`clear`). The pickers skip them. */
export async function loadChoices($: EngineInterface): Promise<void> {
  const listed = await $.command.list()
  const own = new Set([COMMAND])
  const picked = listed
    .filter(c => !own.has(c.name))
    .map(c => (c.source === 'builtin'
      ? { name: c.name, description: c.description, isBuiltin: true as const }
      : { name: c.name, description: c.description }))
    .sort((a, b) => a.name.localeCompare(b.name))
  await update($, choices, () => picked)
}

/**
 * Reads the session's skills again when the list is empty or lacks one of
 * `names`: a plugin listed late must not have its skills dropped as gone.
 */
export async function ensureChoices($: EngineInterface, names: readonly string[]): Promise<void> {
  const known = await read($, choices)
  if (known.length > 0 && names.every(n => known.some(c => c.name === n))) return
  await loadChoices($)
}

/**
 * Makes `folder` the session's project: its folder for the briefs, its key
 * for the picks, and the picks kept for it, as far as a slot or a pack still
 * holds them. Nothing picked there before, nothing picked now.
 */
export async function loadProject($: EngineInterface, folder: string): Promise<void> {
  const key = projectKeyOf(folder)
  await update($, project, () => key)
  await update($, cwd, () => folder)
  // Kept as it is now: the folder may be gone later (a worktree removed), and its repository could not be told from it then.
  const repo = projectKeyOf(await projectFolderOf($, folder))
  await update($, projectRepo, () => repo)
  const kept = await $.store.get(ARMED_KEY).then(book => armedBookFrom(book)[key], () => undefined)
  await showPicks($, { skills: kept?.skills ?? [], packs: kept?.packs ?? [] })
  // A split made elsewhere carried packs here: the review card names them.
  const marks = await $.store.get(PACK_REVIEW_KEY).then(reviewBookFrom, () => ({}) as Record<string, ReviewMark>)
  await update($, packReview, () => marks[key]?.packs ?? [])
  const book = await $.store.get(ZONES_KEY).then(zoneBookFrom, () => undefined)
  await update($, zones, () => book?.[key] ?? NO_ZONES)
}

/**
 * The pack zones of the project at `folder`, as the store holds them now; a
 * store that cannot be read leaves the session's copy, for its own project.
 */
export async function zonesFor($: EngineInterface, folder: string): Promise<PackZones> {
  const key = projectKeyOf(folder)
  const book = await $.store.get(ZONES_KEY).then(zoneBookFrom, () => undefined)
  if (book !== undefined) return book[key] ?? NO_ZONES

  return key === (await read($, project)) ? await read($, zones) : NO_ZONES
}

// The zone changes of this window, one at a time, each over what the store holds then.
// A module variable: a reload starts it over, harmlessly.
let zoneQueue: Promise<void> = Promise.resolve()

/** Sets or clears a pack's zone in the session's project: over the store's book, the session's copy takes the result. */
function changeZones($: EngineInterface, input: Record<string, unknown>): Promise<{ text: string; isError: boolean }> {
  const done = zoneQueue.then(() => applyZones($, input))
  zoneQueue = done.then(
    () => undefined,
    () => undefined,
  )

  return done
}

async function applyZones($: EngineInterface, input: Record<string, unknown>): Promise<{ text: string; isError: boolean }> {
  const key = await read($, project)
  if (key === '') return { text: "The session's project is not known yet; try again in a moment.", isError: true }
  const { list } = await shelfNow($)
  // By compare-and-set: a split's carry another window wrote in between is kept.
  const written = await casStore($, ZONES_KEY, value => {
    const book = zoneBookFrom(value)
    const outcome = zoneToolOn(list, book[key] ?? NO_ZONES, input)
    if (outcome.isError === true) return { result: outcome, isKept: true }
    const rest = Object.fromEntries(Object.entries(book).filter(([one]) => one !== key))

    return { value: Object.keys(outcome.zones).length === 0 ? rest : { ...rest, [key]: outcome.zones }, result: outcome }
  })
  if (written === undefined) return { text: 'The zone could not be saved; nothing changed.', isError: true }
  const outcome = written.result
  if (outcome.isError === true) return { text: outcome.text, isError: true }
  await update($, zones, () => outcome.zones)

  return { text: outcome.text, isError: false }
}

/**
 * The project `folder` belongs to: the nearest folder at or above it that
 * holds a `.git` (a repository, a linked worktree or a submodule), so a `cd`
 * into a subfolder stays in the same project; with none, `folder` itself. A
 * repository in the home folder (dotfiles) does not take in what is below it.
 */
export async function projectFolderOf($: EngineInterface, folder: string): Promise<string> {
  const base = folder.replace(/[\\/]+$/, '')
  const home = projectKeyOf((await homeDir($)) ?? '')
  for (let dir = base; dir !== ''; ) {
    const isHome = dir !== base && projectKeyOf(dir) === home
    if (!isHome && (await $.fs.exists(`${dir}/.git`).catch(() => false))) return dir
    const cut = Math.max(dir.lastIndexOf('/'), dir.lastIndexOf('\\'))
    if (cut <= 0 || /^[a-z]:$/i.test(dir)) break
    dir = dir.slice(0, cut)
  }

  return folder
}

/** The stored books that keep one entry per project, by its key. */
const PROJECT_BOOKS = [ARMED_KEY, ZONES_KEY, SETUP_KEY, HANDOVER_KEY] as const

/**
 * The folder a session at `folder` works on: `folder` itself when the store
 * keeps something for it (0.10.5 and before kept each project under the folder
 * the session started in, a subfolder of a repository too), or cannot say;
 * else projectFolderOf's. A start that runs again in the same repository (a
 * plugin reload, its folder wherever the shell went) keeps the session's.
 */
export async function projectAt($: EngineInterface, folder: string): Promise<string> {
  const around = await projectFolderOf($, folder)
  const was = await read($, cwd)
  if (was !== '' && projectKeyOf(around) === (await read($, projectRepo))) return was
  const key = projectKeyOf(folder)
  for (const one of PROJECT_BOOKS) {
    const readBook = (): Promise<{ book: unknown } | undefined> =>
      $.store.get(one).then(
        book => ({ book }),
        () => undefined,
      )
    const stored = (await readBook()) ?? (await readBook())
    // Unread twice, its entry may well be there: the folder itself loses nothing.
    if (stored === undefined) return folder
    if (typeof stored.book === 'object' && stored.book !== null && Object.hasOwn(stored.book, key)) return folder
  }

  return around
}

/**
 * Follows the session to its new project root after `/cd` or a worktree move;
 * a root it cannot read, or one in the same repository, changes nothing.
 */
export async function followProject($: EngineInterface): Promise<void> {
  const root = await $.session.root().catch(() => undefined)
  if (root === undefined || root === '') return
  if (projectKeyOf(await projectFolderOf($, root)) === (await read($, projectRepo))) return
  const folder = await projectAt($, root)
  await loadProject($, folder)
  // A session may start in a spare folder and reach its project later: setup is asked for the new root.
  await quietly(checkSetup($, folder))
  // ...and the Project tab, when it is the one shown, lists the new root's files, plugins and skills.
  if ((await read($, tab)) === 'project') await quietly(readConfigPaths($))
}

/** One slot changed in a list: a skill another slot already holds does not go in twice, and only a list's first copy of a skill stays. */
const withSlot = (list: readonly (string | null)[], index: number, name: string | null): (string | null)[] => {
  const isElsewhere = name !== null && list.some((one, i) => one === name && i !== index)
  const changed = isElsewhere ? [...list] : list.map((one, i) => (i === index ? name : one))

  return changed.map((one, i) => (one !== null && changed.indexOf(one) !== i ? null : one))
}

// The slot changes of this window, one at a time: each reads the store after the last one wrote it.
// A module variable: a reload starts it over, harmlessly.
let slotQueue: Promise<void> = Promise.resolve()

/**
 * Puts a skill in a slot, or empties it; the store keeps it for every session
 * and project. The change applies over what the store holds now, so a slot
 * another window filled meanwhile is kept, and changes made in this window
 * meanwhile wait their turn; a store that cannot be read keeps the change in
 * this session alone. A skill another slot holds does not go in a second one.
 */
export function setSlot($: EngineInterface, index: number, name: string | null): Promise<void> {
  const done = slotQueue.then(() => changeSlot($, index, name))
  slotQueue = done.catch(() => undefined)

  return done
}

async function changeSlot($: EngineInterface, index: number, name: string | null): Promise<void> {
  const stored = await $.store.get(SLOTS_KEY).then(
    value => ({ isRead: true, list: value === undefined ? undefined : slotsFrom(value) }),
    () => ({ isRead: false, list: undefined }),
  )
  await update($, slots, list => withSlot(stored.list ?? list, index, name))
  const held = await read($, slots)
  if (stored.isRead) await quietly($.store.set(SLOTS_KEY, held))
  // A skill no slot holds any more is no longer picked.
  if ((await read($, armed)).some(one => !held.includes(one))) await changePicks($, picks => ({ ...picks, skills: picks.skills.filter(one => held.includes(one)) }))
}

/** Picks a slot's skill for the prompts to come, or unpicks it; the project keeps the choice. */
export async function toggleArmed($: EngineInterface, name: string): Promise<void> {
  // Judged by what the pane shows, applied over what the store holds.
  const isShown = (await read($, armed)).includes(name)
  await changePicks($, picks => ({ ...picks, skills: isShown ? picks.skills.filter(one => one !== name) : [...picks.skills.filter(one => one !== name), name] }))
}

/**
 * Shows the packs, the loose skills or one pack in the skills tab; any picker
 * closes and any delete waiting for its second press is forgotten. Leaving a
 * pack tidies its name, and drops it when it was never named nor filled.
 */
export async function showSkills($: EngineInterface, view: SkillView): Promise<void> {
  const before = await read($, skillView)
  await update($, picker, () => null)
  await update($, expanded, list => list.filter(one => !one.startsWith(PACK_DELETE_PREFIX) && !one.startsWith(groupNewField('')) && !isGroupHalfWay(one)))
  if (before.kind === 'pack' && !(view.kind === 'pack' && view.id === before.id)) {
    const left = (await read($, packs)).find(one => one?.id === before.id) ?? null
    if (left !== null && cleanPackName(left.name) === '' && left.skills.length === 0) {
      await changePacks($, list => list.map(one => (one?.id === left.id ? null : one)))
    } else if (left !== null && cleanPackName(left.name) !== left.name) {
      await setPackName($, left.id, left.name, true)
    }
  }
  await update($, skillView, () => view)
}

const PACK_DELETE_PREFIX = packDeleteAsk('')

/**
 * The packs and groups the store holds. Before anything wrote SHELF_KEY, what
 * an earlier version left under its own keys, moved there; those keys are
 * never written again, so a window still on that version changes only its own
 * copy. Undefined when no version left packs. Rejects when a key could not be
 * read, so groups that failed are not taken for none, or when a later version
 * wrote the entry in a shape this one does not know.
 */
export async function readShelf($: EngineInterface): Promise<Shelf | undefined> {
  const held = knownShelf(await $.store.get(SHELF_KEY))
  if (held !== undefined) return held
  const [groups, ...lists] = await Promise.all([OLD_PACK_GROUPS_KEY, ...OLD_PACKS_KEYS].map(key => $.store.get(key)))
  const list = lists.find(one => one !== undefined)
  if (list === undefined) return undefined
  const moved: Shelf = { list: packsFrom(list), groups: packGroupsFrom(groups) }
  // Another window may have moved them meanwhile, and changed them since: what it wrote stands.
  const written = await casStore($, SHELF_KEY, value => {
    const theirs = knownShelf(value)

    return theirs === undefined ? { value: shelfEntry(moved), result: moved } : { result: theirs, isKept: true }
  })

  return written?.result ?? moved
}

/** The shelf a stored value holds, or undefined for none; throws on a later version's shape. */
function knownShelf(value: unknown): Shelf | undefined {
  const found = shelfFrom(value)
  if (found.kind === 'newer') throw new Error('a later version of the plugin wrote the packs')

  return found.kind === 'shelf' ? found.shelf : undefined
}

/** The packs and groups as they stand: the store's, or this session's copy when it holds none or cannot be read. */
async function shelfNow($: EngineInterface): Promise<Shelf> {
  return (await readShelf($).catch(() => undefined)) ?? { list: await read($, packs), groups: await read($, packGroups) }
}

/** Takes the store's packs and groups into this session's copy; what cannot be read leaves the copy, in its compact form. */
async function takeShelf($: EngineInterface): Promise<void> {
  const held = await readShelf($).catch(() => undefined)
  // An unread copy an earlier version left in the session may still be padded.
  await update($, packs, list => held?.list ?? packsFrom(list))
  if (held !== undefined) await update($, packGroups, () => held.groups)
}

// The pick changes of this window, one at a time, each over what the store holds then.
// A module variable: a reload starts it over, harmlessly.
let pickQueue: Promise<void> = Promise.resolve()

// The pack changes of this window, one at a time, the pane's and the model's tool's alike:
// each reads the store after the last one wrote it. A module variable: a reload starts it over, harmlessly.
let packQueue: Promise<void> = Promise.resolve()

/**
 * Applies one change to the packs over what the store holds now, not over
 * this session's copy, so a pack another window made or changed meanwhile is
 * kept; the session's copy takes the result. A store that cannot be read or
 * written changes nothing and the answer is false.
 */
async function changePacks($: EngineInterface, change: (list: (Pack | null)[]) => (Pack | null)[]): Promise<boolean> {
  return saidIfUnsaved($, await changeShelf($, shelf => ({ list: change(shelf.list), groups: shelf.groups })))
}

/** A pane change the store refused is said in a toast: the pane goes on showing what is stored. */
function saidIfUnsaved($: EngineInterface, isSaved: boolean): boolean {
  if (!isSaved) $.ui.toast(t('packs.unsaved'), { timeoutMs: 6000 })

  return isSaved
}

/** A change to the packs and their groups at once, queued with the pack changes; a group left with no pack goes. */
function changeShelf($: EngineInterface, change: (shelf: Shelf) => Shelf): Promise<boolean> {
  const done = packQueue.then(() => applyPacks($, change))
  packQueue = done.then(
    () => undefined,
    () => undefined,
  )

  return done
}

async function applyPacks($: EngineInterface, change: (shelf: Shelf) => Shelf): Promise<boolean> {
  // Undefined inside when nothing was stored yet, outside when the read failed: this window's copy is never written over
  // packs or groups it could not read, nor shown as saved.
  const stored = await readShelf($).then(
    shelf => ({ shelf }),
    () => undefined,
  )
  if (stored === undefined) return false
  const mine: Shelf = stored.shelf ?? { list: await read($, packs), groups: await read($, packGroups) }
  const written = await casStore($, SHELF_KEY, value => {
    const was = knownShelf(value) ?? mine
    const changed = change(was)
    const next: Shelf = { list: changed.list, groups: groupsKept(was.list, changed.list, changed.groups) }

    return JSON.stringify(next) === JSON.stringify(was) ? { result: next, isKept: true } : { value: shelfEntry(next), result: next }
  }).catch(() => undefined)
  if (written === undefined) return false
  await update($, packs, () => written.result.list)
  await update($, packGroups, () => written.result.groups)

  return true
}

/** Makes an empty pack in the slot pressed, or the first free one if another window took it, and opens it. */
export async function createPack($: EngineInterface, index: number): Promise<void> {
  const at = await $.clock.now()
  const id = `pack-${at.toString(36)}-${Math.random().toString(36).slice(2, 7)}`
  const made: Pack = { id, name: '', skills: [] }
  await changePacks($, list => {
    const free = list[index] === null ? index : list.indexOf(null)

    return free < 0 ? list : list.map((one, i) => (i === free ? made : one))
  })
  if (!(await read($, packs)).some(one => one?.id === id)) return
  await showSkills($, { kind: 'pack', id })
}

/**
 * Renames a pack. While it is typed the text is kept as typed (one line, cut
 * to fit), so a space at its end survives the redraw; `isDone` tidies it.
 */
export async function setPackName($: EngineInterface, id: string, typed: string, isDone = false): Promise<void> {
  const name = isDone ? cleanPackName(typed) : typed.replace(/[\r\n]+/g, ' ').slice(0, PACK_NAME_MAX)
  await changePacks($, list => list.map(one => (one?.id === id ? { ...one, name } : one)))
}

/**
 * Puts `next` in the place of `old` in a pack, adds it when `old` is null or
 * gone, or takes `old` out; by name, on what the store holds now, so a list
 * another window or the model's tool changed meanwhile is not shifted.
 */
export async function setPackSkill($: EngineInterface, id: string, old: string | null, next: string | null): Promise<void> {
  await changePacks($, list => list.map(one => (one?.id === id ? { ...one, skills: withPackSkill(one.skills, old, next) } : one)))
}

/** Shows a page of the open pack's slots, the one the button names: the render keeps it within range. */
export async function turnPackPage($: EngineInterface, page: number): Promise<void> {
  await update($, skillView, v => (v.kind === 'pack' ? { ...v, page: Math.max(0, page) } : v))
}

/** Picks a pack for the prompts to come, or unpicks it; the project keeps the choice. */
export async function togglePack($: EngineInterface, id: string): Promise<void> {
  // Judged by what the pane shows, applied over what the store holds: a press never undoes what it did not show.
  const isShown = (await read($, armedPacks)).includes(id)
  await changePicks($, picks => ({ ...picks, packs: isShown ? picks.packs.filter(one => one !== id) : [...picks.packs.filter(one => one !== id), id] }))
}

/**
 * A group's box: when every pack in `ids` is picked, unpicks them all;
 * otherwise picks the ones that are not. The project keeps the choice.
 */
export async function toggleGroupPicks($: EngineInterface, ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return
  // Judged by what the pane shows, applied over what the store holds.
  const shown = await read($, armedPacks)
  const isAll = ids.every(id => shown.includes(id))
  await changePicks($, picks => ({ ...picks, packs: isAll ? picks.packs.filter(one => !ids.includes(one)) : [...picks.packs, ...ids.filter(id => !picks.packs.includes(id))] }))
}

/** Folds or unfolds a pack group's heading (`fold` from packGroupFold); the folds are kept in the store, like the sub-tabs. */
export async function toggleGroupFold($: EngineInterface, fold: string): Promise<void> {
  await update($, expanded, list => (list.includes(fold) ? list.filter(one => one !== fold) : [...list, fold]))
  const folded = (await read($, expanded)).filter(one => one.startsWith(GROUP_FOLD_PREFIX))
  await quietly($.store.set(PACK_FOLDS_KEY, folded))
}

/** Reads the packs, their groups and the folded ones at the start; a store that cannot be read leaves the session's copies. */
export async function loadPacks($: EngineInterface): Promise<void> {
  await takeShelf($)
  const stored = await $.store.get(PACK_FOLDS_KEY).then(
    value => (Array.isArray(value) ? value.filter((one): one is string => typeof one === 'string' && one.startsWith(GROUP_FOLD_PREFIX)) : []),
    () => undefined,
  )
  if (stored !== undefined && stored.length > 0) await update($, expanded, list => [...list.filter(one => !stored.includes(one)), ...stored])
}

// ------------------------------------------------------------ pack groups in the pane

/** The `expanded` id that opens the new-group field of the pack `id`. */
export const groupNewField = (id: string): string => `group-new-${id}`
/** The `expanded` id that opens the rename field of the group `id`. */
export const groupRenameField = (id: string): string => `group-rename-${id}`
/** The `expanded` id that asks a group's ungrouping to be pressed again. */
export const groupUngroupAsk = (id: string): string => `group-ungroup-${id}`
/** Whether an `expanded` id is a group's rename field left open or its ungrouping waiting for the second press. */
const isGroupHalfWay = (one: string): boolean => one.startsWith(groupRenameField('')) || one.startsWith(groupUngroupAsk(''))

/**
 * One group change from the pane, through the pack tool's own rules (`group`,
 * `move`, `rename`), queued with every pack change and applied over what the
 * store holds now. A refusal (a name another group holds, all groups taken)
 * is said in a toast and changes nothing.
 */
async function shelfByTool($: EngineInterface, input: Record<string, unknown>): Promise<boolean> {
  const at = await $.clock.now()
  const id = `pack-${at.toString(36)}-${Math.random().toString(36).slice(2, 7)}`
  const made: { outcome?: PackToolOutcome } = {}
  const isSaved = await changeShelf($, shelf => {
    made.outcome = packToolOn(shelf.list, input, [], id, NO_ZONES, shelf.groups)

    return made.outcome.isError === true ? shelf : { list: made.outcome.list, groups: made.outcome.groups }
  })
  if (made.outcome?.isError === true) {
    $.ui.toast(groupRefusal(made.outcome))

    return false
  }

  return saidIfUnsaved($, isSaved) && made.outcome !== undefined
}

/** The tool's refusal in the pane's words, by its code; another refusal in the tool's own text. */
const groupRefusal = (outcome: PackToolOutcome): string =>
  outcome.refusal?.kind === 'groupTaken' ? t('group.taken', { name: outcome.refusal.name }) : outcome.refusal?.kind === 'groupsFull' ? t('group.full') : outcome.text

/** Puts a pack in a group by its id, out of any with '', or in a new group by its name, made last. */
export async function setPackGroup($: EngineInterface, pack: string, group: string): Promise<void> {
  if (await shelfByTool($, { action: 'group', pack, group })) await update($, expanded, list => list.filter(one => one !== groupNewField(pack)))
}

/** Shows or hides an open pack's new-group field. */
export async function toggleGroupNew($: EngineInterface, pack: string, isOpen: boolean): Promise<void> {
  await update($, expanded, list => [...list.filter(one => one !== groupNewField(pack)), ...(isOpen ? [groupNewField(pack)] : [])])
}

/** Moves a pack one place earlier (-1) or later (1) among its group's packs; at an end it stays. */
export async function movePackBy($: EngineInterface, pack: string, by: -1 | 1): Promise<void> {
  const shelf = packShelves(await read($, packs), await read($, packGroups)).find(one => one.packs.some(held => held.pack.id === pack))
  const at = shelf?.packs.findIndex(held => held.pack.id === pack) ?? -1
  if (shelf === undefined || at + by < 0 || at + by >= shelf.packs.length) return
  await shelfByTool($, { action: 'move', pack, position: at + by + 1 })
}

/** Moves a group one place up (-1) or down (1) among the groups shown; at an end it stays. */
export async function moveGroupBy($: EngineInterface, group: string, by: -1 | 1): Promise<void> {
  const shown = groupsInUse(await read($, packs), await read($, packGroups))
  const at = shown.findIndex(one => one.id === group)
  if (at < 0 || at + by < 0 || at + by >= shown.length) return
  await shelfByTool($, { action: 'move', group, position: at + by + 1 })
}

/** Opens or closes a group's rename field; one field at a time. */
export async function toggleGroupRename($: EngineInterface, group: string): Promise<void> {
  const field = groupRenameField(group)
  await update($, expanded, list => (list.includes(field) ? list.filter(one => one !== field) : [...list.filter(one => !one.startsWith(groupRenameField(''))), field]))
}

/** Renames a group from its field; a blank name or a refused one keeps the field open. */
export async function renameGroup($: EngineInterface, group: string, typed: string): Promise<void> {
  if (cleanPackName(typed) === '') return
  if (await shelfByTool($, { action: 'rename', group, name: typed })) await update($, expanded, list => list.filter(one => one !== groupRenameField(group)))
}

/** Ungroups on the second press: the first one only asks. The group's packs go under Other, and the group with them. */
export async function ungroup($: EngineInterface, group: string): Promise<void> {
  const ask = groupUngroupAsk(group)
  if (!(await read($, expanded)).includes(ask)) {
    await update($, expanded, list => [...list, ask])

    return
  }
  await update($, expanded, list => list.filter(one => one !== ask))
  await changePacks($, list =>
    list.map(one => {
      if (one?.groupId !== group) return one
      const { groupId: _gone, ...bare } = one

      return bare
    }),
  )
}

/** Deletes a pack on the second press: the first one only asks. Its pick goes with it. */
export async function deletePack($: EngineInterface, id: string): Promise<void> {
  const ask = packDeleteAsk(id)
  if (!(await read($, expanded)).includes(ask)) {
    await update($, expanded, list => [...list, ask])

    return
  }
  await update($, expanded, list => list.filter(one => one !== ask))
  await removePack($, id)
}

/** The delete itself, the pane's second press and the delete card's alike: the pack, its pick and its zones go. False when the packs could not be saved. */
async function removePack($: EngineInterface, id: string): Promise<boolean> {
  if (!(await changePacks($, list => list.map(one => (one?.id === id ? null : one))))) return false
  // a delete card Claude raised for it goes too: there is nothing left to answer
  await update($, packDeleteAsks, asks => asks.filter(a => a.id !== id))
  await forgetPack($, id)
  // The pack open in the pane closes with it; another view (a card's press from any tab) stays as it is.
  const shown = await read($, skillView)
  if (shown.kind === 'pack' && shown.id === id) await showSkills($, PACKS_VIEW)

  return true
}

/**
 * The pack tool's `delete`: never deletes anything itself. It checks the pack
 * exists and raises the pane's card, with its skills and the projects that
 * pick it or give it a zone; the person's Delete is the OK. The answer tells
 * the model to wait.
 */
export async function requestPackDelete($: EngineInterface, input: Record<string, unknown>): Promise<{ text: string; isError?: true }> {
  const { list } = await shelfNow($)
  // The same lookup and refusals as every other action, run over the list without keeping its result.
  const outcome = packToolOn(list, { ...input, action: 'delete' }, [], '')
  const pack = list.find(one => one !== null && one.id === outcome.deleted)
  if (outcome.isError === true || pack === undefined || pack === null) return { text: outcome.text, isError: true }
  const armedBook = await $.store.get(ARMED_KEY).then(armedBookFrom, () => ({}))
  const zoneBook = (await $.store.get(ZONES_KEY).then(zoneBookFrom, () => undefined)) ?? {}
  const asked = { id: pack.id, name: pack.name, skills: pack.skills.length, projects: packProjectsOf(pack.id, armedBook, zoneBook) }
  await update($, packDeleteAsks, asks => [...asks.filter(a => a.id !== pack.id), asked])

  return { text: packDeleteAskedText(pack.name === '' ? pack.id : pack.name) }
}

/**
 * The person's answer on a delete card: Delete runs the pane's own delete, Keep
 * drops the card; the model hears which on the next prompt, by the pack's name
 * as it is now. A pack gone meanwhile (another window deleted it) drops the
 * card with no note.
 */
export async function answerPackDelete($: EngineInterface, id: string, isDeleting: boolean): Promise<void> {
  const ask = (await read($, packDeleteAsks)).find(a => a.id === id)
  await update($, packDeleteAsks, asks => asks.filter(a => a.id !== id))
  if (ask === undefined) return
  const { list } = await shelfNow($)
  const pack = list.find(one => one !== null && one.id === id)
  if (pack === undefined || pack === null) return
  // A delete that could not be saved was said in a toast: the card comes back to be pressed again.
  if (isDeleting && !(await removePack($, id))) {
    await update($, packDeleteAsks, asks => (asks.some(a => a.id === id) ? asks : [...asks, ask]))

    return
  }
  await update($, enableNotes, notes => [...notes, packDeleteNote(pack.name === '' ? pack.id : pack.name, isDeleting)])
}

/** What goes with a deleted pack: its pick, for this project, and its zones, in every project. */
async function forgetPack($: EngineInterface, id: string): Promise<void> {
  await changePicks($, picks => ({ ...picks, packs: picks.packs.filter(one => one !== id) }))
  await pruneZones($, id)
}

/** Takes a deleted pack's zones out of the stored book and the session's copy; a store that fails leaves the book as it was. */
function pruneZones($: EngineInterface, id: string): Promise<void> {
  const done = zoneQueue.then(async () => {
    await casStore($, ZONES_KEY, value => {
      const book = zoneBookFrom(value)

      return Object.values(book).some(one => id in one) ? { value: withoutPackZones(book, id), result: undefined } : { result: undefined, isKept: true }
    })
    await update($, zones, list => {
      if (!(id in list)) return list
      const { [id]: _gone, ...rest } = list

      return rest
    })
  })
  zoneQueue = done.then(
    () => undefined,
    () => undefined,
  )

  return done.catch(() => undefined)
}

/**
 * Serves the model's pack tool: the same packs, store and helpers as the pane,
 * so the pane shows the change at once and a pack another window changed is
 * kept. A pack open in the pane when the tool deletes it closes.
 */
export async function runPackTool($: EngineInterface, input: Record<string, unknown>): Promise<{ text: string; isError: boolean }> {
  await noteUse($, 'skillPacks')
  // A search's words are not skill names: it, like the audit, only needs the session's list read once.
  const isSearch = input.action === 'list' || input.action === 'audit'
  const named = !isSearch && Array.isArray(input.skills) ? input.skills.filter((n): n is string => typeof n === 'string') : []
  // A list that could not be read counts as unknown: the tool then refuses to add rather than take any name.
  const isListed = isSearch ? await ensureChoices($, []).then(() => true, () => false) : named.length === 0 || (await ensureChoices($, named).then(() => true, () => false))
  const installed = isListed ? await read($, choices) : []
  const at = await $.clock.now()
  const id = `pack-${at.toString(36)}-${Math.random().toString(36).slice(2, 7)}`
  if (input.action === 'zone') return changeZones($, input)
  if (isSearch && !(await read($, plugins)).isRead) await quietly(readPlugins($))
  if (input.action === 'audit') return { text: await auditPacks($, installed), isError: false }
  // A pack is deleted only by the person: from whichever path, the tool's delete raises the pane's card.
  if (input.action === 'delete') return requestPackDelete($, input).then(asked => ({ text: asked.text, isError: asked.isError === true }))
  if (input.action === 'list') {
    const off = (await read($, plugins)).off
    // One plugin that is off here, with its skills, so a fit can be added to a pack or asked for with enable.
    const askedPlugin = typeof input.plugin === 'string' ? input.plugin.trim() : ''
    if (askedPlugin !== '') {
      const one = off.find(p => p.id === askedPlugin)

      return one === undefined
        ? { text: `No plugin "${askedPlugin}" is off here.`, isError: true }
        : { text: `Skill plugin ${one.id}, off here (enable asks the person): ${one.skills.join(', ')}`, isError: false }
    }
    const { list, groups: groupList } = await shelfNow($)
    // The plain list names the plugins that are off here, with how many skills each has; a search looks in them too; one pack or group names none.
    const isDetail = (typeof input.pack === 'string' && input.pack.trim() !== '') || (typeof input.group === 'string' && input.group.trim() !== '')
    const asked = isDetail ? [] : skillsAsked(input)
    const outcome =
      asked.length > 0
        ? { text: skillSearchText({ asked, list, groups: groupList, installed, off }) }
        : packToolOn(list, input, installed, id, await zonesFor($, await read($, cwd)), groupList)
    if ('isError' in outcome && outcome.isError === true) return { text: outcome.text, isError: true }
    const offText =
      isDetail || asked.length > 0 || off.length === 0
        ? []
        : ['Skill plugins off here (enable asks the person; list with plugin gives their skills):', ...off.map(p => `- ${p.id} (${p.skills.length})`)]
    // The packs' skills skillOverrides hides: listed in a pack, yet never loadable; in a search, only those it found.
    const inPacks = new Set(list.flatMap(p => p?.skills ?? []))
    const hidden = ((await read($, plugins)).hidden ?? []).filter(n => inPacks.has(n) && (asked.length === 0 || holdsSkill(n, asked)))
    const hiddenText = hidden.length === 0 ? [] : [`Skills off in skillOverrides (cannot be loaded): ${hidden.join(', ')}.`]

    return { text: [outcome.text, ...offText, ...hiddenText].join('\n'), isError: false }
  }
  if (input.action === 'split') return splitPacks($, input, installed, id)
  // Set inside the change, which runs over what the store holds then.
  const made: { outcome?: PackToolOutcome } = {}
  const isSaved = await changeShelf($, shelf => {
    made.outcome = packToolOn(shelf.list, input, installed, id, NO_ZONES, shelf.groups)

    return { list: made.outcome.list, groups: made.outcome.groups }
  })
  const outcome = made.outcome
  if (outcome === undefined) return { text: 'The packs could not be read.', isError: true }
  // A refused call names its own reason, even when the unchanged list could not be written back.
  if (outcome.isError) return { text: outcome.text, isError: true }
  if (!isSaved) return { text: 'The packs could not be saved; nothing changed.', isError: true }
  const emptied = outcome.emptied
  if (emptied !== undefined) {
    // Skills taken out of a pack other projects pick leave those projects too: said, so the model can split instead.
    const book = await $.store.get(ARMED_KEY).then(armedBookFrom, () => ({}) as Record<string, ArmedEntry>)
    const picking = Object.values(book).filter(entry => entry.packs.includes(emptied.pack)).length
    const note = picking === 0 ? [] : [`Picked in ${picking} project${picking === 1 ? '' : 's'}: they lose ${emptied.skills.join(', ')}; to keep them in another pack, use split.`]

    return { text: [outcome.text, ...note].join('\n'), isError: false }
  }

  return { text: outcome.text, isError: false }
}

/**
 * The pack tool's split, in an order that never loses a project's skills. A
 * dry run over what the store holds settles the refusals and the carry; then
 * the additive part goes first, picks and zones for the target in every
 * project; only then do the skills move. A failure there undoes the carry.
 */
async function splitPacks($: EngineInterface, input: Record<string, unknown>, installed: readonly SkillChoice[], id: string): Promise<{ text: string; isError: boolean }> {
  const shelf = await shelfNow($)
  const dry = packToolOn(shelf.list, input, installed, id, NO_ZONES, shelf.groups)
  if (dry.isError === true || dry.carry === undefined) return { text: dry.text, isError: dry.isError === true }
  const links = await carryLinks($, dry.carry)
  if (links === undefined) return { text: 'The store could not save the carried picks or zones, so nothing moved; try again.', isError: true }
  const made: { outcome?: PackToolOutcome } = {}
  const isSaved = await changeShelf($, shelf => {
    made.outcome = packToolOn(shelf.list, input, installed, id, NO_ZONES, shelf.groups)

    return made.outcome.isError === true ? shelf : { list: made.outcome.list, groups: made.outcome.groups }
  })
  const outcome = made.outcome
  const carry = outcome?.carry
  if (outcome === undefined || outcome.isError === true || !isSaved || carry === undefined) {
    const isUndone = await uncarry($, dry.carry, links)
    const why = outcome?.isError === true ? outcome.text : 'The packs could not be saved, so nothing moved; try again.'

    return { text: isUndone ? why : `${why}\nThe carried picks or zones could not be taken back: some projects may now pick the target pack too.`, isError: true }
  }
  // The carry ran before the new pack was there, so this project's copy of the picks left it out: read them again.
  await refreshPicks($)
  // Another window changed the packs between the dry run and the write: the carry goes where the skills went.
  if (carry.to !== dry.carry.to || carry.from !== dry.carry.from) {
    await uncarry($, dry.carry, links)
    const moved = await carryLinks($, carry)

    return { text: [outcome.text, ...(await carryText($, carry, moved))].join('\n'), isError: false }
  }

  return { text: [outcome.text, ...(await carryText($, carry, links))].join('\n'), isError: false }
}

/** The audit over what the store holds now: the packs, every project's picks and zones, and this project's own skills. */
async function auditPacks($: EngineInterface, installed: readonly SkillChoice[]): Promise<string> {
  const { list } = await shelfNow($)
  const armedBook = await $.store.get(ARMED_KEY).then(armedBookFrom, () => ({}))
  const zoneBook = (await $.store.get(ZONES_KEY).then(zoneBookFrom, () => undefined)) ?? {}
  const root = await read($, cwd)
  const local = root === '' ? [] : await $.fs.list(`${root.replace(/[\\/]+$/, '')}/.claude/skills`).then(entries => entries.map(entry => entry.name), () => [])

  return packAuditText({ list, installed, local, armed: armedBook, zoneBook, off: (await read($, plugins)).off })
}

/** What a carry did: the projects that took the pick, by project the target's zone before it, and the globs its zone had no room for. */
type Carried = { picked: string[]; zoned: Record<string, string[] | undefined>; cut: Record<string, string[]> }

/**
 * A split's carry, in code, over every project the store keeps: the projects
 * that pick the source pick the target too, and it takes the source's zone in
 * each. The session's own copies follow. Undefined when the store failed; a
 * zone failure takes the picks back first.
 */
async function carryLinks($: EngineInterface, carry: PackCarry): Promise<Carried | undefined> {
  const picked = await changePickBook($, book => carriedPicks(book, carry))
  if (picked === undefined) return undefined
  const zoned = await changeZoneBook($, book => {
    const changed = carriedZones(book, carry)

    return { ...changed, before: Object.fromEntries(changed.projects.map(key => [key, book[key]?.[carry.to]])) }
  })
  if (zoned === undefined) {
    await uncarry($, carry, { picked: picked.projects, zoned: {}, cut: {} })

    return undefined
  }

  return { picked: picked.projects, zoned: zoned.before, cut: zoned.cut }
}

/** Takes a carry back: the picks it added, and each project's zone for the target as it stood. False when the store failed. */
async function uncarry($: EngineInterface, carry: PackCarry, carried: Carried): Promise<boolean> {
  let isDone = true
  if (carried.picked.length > 0) {
    isDone = (await changePickBook($, book => ({
      book: Object.fromEntries(
        Object.entries(book).map(([key, entry]) => [key, carried.picked.includes(key) ? { ...entry, packs: entry.packs.filter(one => one !== carry.to) } : entry] as const),
      ),
      projects: carried.picked,
    }))) !== undefined
  }
  const zoned = Object.keys(carried.zoned)
  if (zoned.length > 0) {
    isDone = (await changeZoneBook($, book => ({
      book: Object.fromEntries(
        Object.entries(book).map(([key, zones]) => {
          if (!zoned.includes(key)) return [key, zones] as const
          const { [carry.to]: _added, ...rest } = zones
          const before = carried.zoned[key]

          return [key, before === undefined ? rest : { ...rest, [carry.to]: before }] as const
        }),
      ),
      projects: zoned,
    }))) !== undefined && isDone
  }

  return isDone
}

/** What a carry says to the model, and the review marks of the other projects it reached. */
async function carryText($: EngineInterface, carry: PackCarry, carried: Carried | undefined): Promise<string[]> {
  if (carried === undefined) return ['The store could not save the carried picks or zones: projects other than this one may not follow.']
  const count = (n: number): string => `${n} project${n === 1 ? '' : 's'}`
  const zoned = Object.keys(carried.zoned)
  const said = [`Carried: picked in ${count(carried.picked.length)}, zone in ${zoned.length}.`]
  if (carry.extra > 0 && carried.picked.length > 0) {
    const who = carried.picked.length === 1 ? 'That project now also gets' : `Those ${count(carried.picked.length)} now also get`
    said.push(`${who} the ${carry.extra} other skill${carry.extra === 1 ? '' : 's'} of the target pack.`)
  }
  // A zone that had no room for every glob: the project and what was left out, so the model can widen it with zone.
  for (const [key, globs] of Object.entries(carried.cut)) {
    said.push(`The target's zone in ${key} is full (${ZONE_GLOBS_MAX} globs): ${globs.join(', ')} left out; set a wider one with zone there if those folders matter.`)
  }
  // The other projects carried to offer, in their next session, to review their packs; this one's person is here.
  const here = await read($, project)
  const others = [...new Set([...carried.picked, ...zoned])].filter(key => key !== here)
  const target = (await read($, packs)).find(p => p?.id === carry.to)
  if (others.length > 0 && target !== undefined && target !== null && (await markReview($, others, target.name === '' ? target.id : target.name))) {
    said.push(`Those projects will offer to review their packs in their next session.`)
  }

  return said
}

/** Marks projects for a review of their packs, naming the pack that came; false when the store failed. */
async function markReview($: EngineInterface, projects: readonly string[], name: string): Promise<boolean> {
  const at = await $.clock.now()

  return (await casStore($, PACK_REVIEW_KEY, value => ({ value: withReviews(reviewBookFrom(value), projects, name, at), result: true }))) !== undefined
}

/** Takes this project's review mark away: in the store, and the card with it. */
async function clearReview($: EngineInterface): Promise<void> {
  await update($, packReview, () => [])
  const key = await read($, project)
  await casStore($, PACK_REVIEW_KEY, value => {
    const book = reviewBookFrom(value)
    if (!(key in book)) return { result: undefined, isKept: true }
    const { [key]: _gone, ...rest } = book

    return { value: rest, result: undefined }
  })
}

/** How many times a compare-and-set reads again after another window wrote between its read and its write. */
const CAS_TRIES = 5

/**
 * One store key changed by compare-and-set, so a write another window made
 * between this read and this write is never lost: the change runs again over
 * what stands then. `change` gets the value read and answers the value to
 * write and what to return, or `isKept` to write nothing. Undefined when the
 * store failed, or kept changing past CAS_TRIES reads.
 */
export async function casStore<T>($: EngineInterface, key: string, change: (value: unknown) => { value?: unknown; result: T; isKept?: true }): Promise<{ result: T } | undefined> {
  for (let tries = 0; tries < CAS_TRIES; tries += 1) {
    const held = await $.store.get(key, { isVersioned: true }).catch(() => undefined)
    if (held === undefined) return undefined
    const next = change(held.value)
    if (next.isKept === true) return { result: next.result }
    const written = await $.store.set(key, next.value, { ifVersion: held.version }).catch(() => undefined)
    if (written === undefined) return undefined
    if (written.isSet) return { result: next.result }
  }

  return undefined
}

/**
 * The review card's Review: the setup prompt with only its Packs step goes in
 * the box, to check this project's picks and zones after a reorganization;
 * once it is there, the mark goes. A draft is never written over.
 */
export async function reviewPacks($: EngineInterface): Promise<void> {
  const outcome = await fillPromptBox($, setupPrompt(lang, ['packs']))
  if (outcome.kind === 'filled' || outcome.kind === 'sent') await clearReview($)
  const said =
    outcome.kind === 'filled'
      ? t('review.filled')
      : outcome.kind === 'sent'
        ? t('review.sent')
        : outcome.kind === 'draft'
          ? t('review.draft')
          : outcome.kind === 'unanswered'
            ? t('review.unanswered')
            : t('review.failed', { reason: outcome.reason })
  $.ui.toast(said, { timeoutMs: 6000 })
}

/** The review card's Not now: the mark goes, nothing is filled. */
export async function dismissReview($: EngineInterface): Promise<void> {
  await clearReview($)
}

/** A change to every project's picks, by compare-and-set, queued with this window's pick changes; what it answered, or undefined when the store failed. */
function changePickBook<T extends { book: Record<string, ArmedEntry>; projects: string[] }>($: EngineInterface, change: (book: Record<string, ArmedEntry>) => T): Promise<T | undefined> {
  const done = pickQueue.then(async () => {
    const written = await casStore($, ARMED_KEY, value => {
      const changed = change(armedBookFrom(value))

      return changed.projects.length === 0 ? { result: changed, isKept: true } : { value: changed.book, result: changed }
    })
    if (written === undefined) return undefined
    const here = await read($, project)
    const mine = written.result.book[here]
    if (written.result.projects.includes(here)) await showPicks($, { skills: mine?.skills ?? [], packs: mine?.packs ?? [] })

    return written.result
  })
  pickQueue = done.then(
    () => undefined,
    () => undefined,
  )

  return done.catch(() => undefined)
}

/** A change to every project's zones, by compare-and-set, queued with this window's zone changes; what it answered, or undefined when the store failed. */
function changeZoneBook<T extends { book: ZoneBook; projects: string[] }>($: EngineInterface, change: (book: ZoneBook) => T): Promise<T | undefined> {
  const done = zoneQueue.then(async () => {
    const written = await casStore($, ZONES_KEY, value => {
      const changed = change(zoneBookFrom(value))

      return changed.projects.length === 0 ? { result: changed, isKept: true } : { value: changed.book, result: changed }
    })
    if (written === undefined) return undefined
    const here = await read($, project)
    if (written.result.projects.includes(here)) await update($, zones, () => written.result.book[here] ?? NO_ZONES)

    return written.result
  })
  zoneQueue = done.then(
    () => undefined,
    () => undefined,
  )

  return done.catch(() => undefined)
}

/**
 * Marks a reviewer's row when the change it was sent on is small: the lines
 * `git diff --numstat HEAD` counts, staged and not, as `readReviewDiff` read
 * them for the brief. Nothing is said when git was not read or did not answer,
 * nor when the work may be committed (the branch is ahead, or the brief names a
 * commit range or a PR), which the uncommitted lines do not measure, nor beside
 * new files the diff does not count, which may be most of the change.
 */
export async function checkReviewSize($: EngineInterface, id: string, diff: ReviewDiff | undefined): Promise<void> {
  if (diff?.numstat === undefined || diff.untracked === undefined || diff.untracked.length > 0 || diff.ahead > 0) return
  const warn = reviewWarning(numstatLines(diff.numstat))
  if (warn === undefined) return
  await update($, team, t => ({ ...t, agents: t.agents.map(a => (a.id === id && a.warn === undefined ? { ...a, warn } : a)) }))
}

/** One project's picks: the loose skills and the pack ids. */
type Picks = { skills: string[]; packs: string[] }

/**
 * Changes this project's picks and keeps them in the store, for its next
 * sessions. The change applies over what the store holds for the project now,
 * not over this session's copy: another window in the same project, or a
 * split's carry, may have changed it meanwhile, and that is kept. A store that
 * cannot be read or written leaves the picks as they were and says so; before
 * the session knows its project, nothing is stored.
 */
export function changePicks($: EngineInterface, change: (picks: Picks) => Picks): Promise<void> {
  const done = pickQueue.then(() => applyPicks($, change))
  pickQueue = done.then(
    () => undefined,
    () => undefined,
  )

  return done.catch(() => undefined)
}

async function applyPicks($: EngineInterface, change: (picks: Picks) => Picks): Promise<void> {
  const where = await read($, project)
  const mine = { skills: await read($, armed), packs: await read($, armedPacks) }
  if (where === '') {
    await showPicks($, change(mine))

    return
  }
  const at = await $.clock.now()
  const written = await casStore($, ARMED_KEY, value => {
    const book = armedBookFrom(value)
    const base = { skills: book[where]?.skills ?? [], packs: book[where]?.packs ?? [] }
    const next = change(base)

    return JSON.stringify(next) === JSON.stringify(base) ? { result: next, isKept: true } : { value: withArmed(book, where, { ...next, at }), result: next }
  })
  if (written === undefined) {
    // Not kept: the pane says so and shows the picks as they were, so no prompt goes out with a pick nobody saved.
    $.ui.toast(t('picks.unsaved'), { timeoutMs: 6000 })
    await showPicks($, mine)

    return
  }
  await showPicks($, written.result)
}

/** The session's copy of the picks: those its slots and packs hold, as the pane draws and the prompts offer them. */
async function showPicks($: EngineInterface, picks: Picks): Promise<void> {
  const heldSkills = await read($, slots)
  const heldPacks = (await read($, packs)).flatMap(p => (p === null ? [] : [p.id]))
  await update($, armed, () => picks.skills.filter(n => heldSkills.includes(n)))
  await update($, armedPacks, () => picks.packs.filter(id => heldPacks.includes(id)))
}

/**
 * Reads the packs and this project's picks again from the store, before a
 * prompt: another window may have changed them (a split carried a pick here).
 * A store that cannot be read leaves the session's copies.
 */
export function refreshPicks($: EngineInterface): Promise<void> {
  // After this window's own pack and pick changes, so a press made just before Enter is not drawn over.
  const picksBefore = pickQueue
  const done = packQueue.then(() => picksBefore).then(async () => {
    const where = await read($, project)
    if (where === '') return
    await takeShelf($)
    const book = await $.store.get(ARMED_KEY).then(armedBookFrom, () => undefined)
    if (book !== undefined) await showPicks($, { skills: book[where]?.skills ?? [], packs: book[where]?.packs ?? [] })
  })
  pickQueue = done.then(
    () => undefined,
    () => undefined,
  )

  return done.catch(() => undefined)
}

/** Enters or leaves edit mode, where a press on a slot opens its picker; leaving closes any picker. */
export async function toggleSkillEdit($: EngineInterface): Promise<void> {
  const isEditing = (await read($, expanded)).includes(SKILLS_EDIT)
  if (isEditing) await update($, picker, () => null)
  // Leaving edit mode drops a rename field left open and an ungrouping waiting for its second press.
  const isGroupEdit = (one: string): boolean => isGroupHalfWay(one) || one.startsWith(groupNewField(''))
  await update($, expanded, list => (isEditing ? list.filter(one => one !== SKILLS_EDIT && !isGroupEdit(one)) : [...list, SKILLS_EDIT]))
}

/**
 * Opens a slot's picker on its groups, the choices read afresh: a loose slot's,
 * or one of a pack's, with the skill it holds (`name`), which a pick replaces.
 */
export async function openPicker($: EngineInterface, slot: number, pack?: string, name?: string): Promise<void> {
  await quietly(loadChoices($))
  await update($, picker, () => ({ slot, ...packOf({ pack, name }), page: 0 }))
}

/** The pack a picker fills and the skill it replaces, kept as it steps between groups and pages. */
const packOf = (p: { pack?: string; name?: string }): { pack?: string; name?: string } =>
  p.pack === undefined ? {} : { pack: p.pack, ...(p.name === undefined ? {} : { name: p.name }) }

/** One step back in the picker: from a group's skills to the groups, from the groups out. */
export async function pickerBack($: EngineInterface): Promise<void> {
  await update($, picker, p => (p === null || p.group === undefined ? null : { slot: p.slot, ...packOf(p), page: 0 }))
}

/** Shows a group's skills, from their first page. */
export async function pickGroup($: EngineInterface, group: string): Promise<void> {
  await update($, picker, p => (p === null ? null : { slot: p.slot, ...packOf(p), group, page: 0 }))
}

/** Turns the picker's page; the render keeps it within range. */
export async function turnPage($: EngineInterface, delta: number): Promise<void> {
  await update($, picker, p => (p === null ? null : { ...p, page: Math.max(0, p.page + delta) }))
}

/** Fills the open picker's slot (or empties it) and closes the picker. */
export async function choose($: EngineInterface, name: string | null): Promise<void> {
  const open = await read($, picker)
  if (open === null) return
  if (open.pack === undefined) await setSlot($, open.slot, name)
  else if (name === null || name === open.name || !(await read($, packs)).find(one => one?.id === open.pack)?.skills.includes(name)) {
    // A skill the pack holds in another slot does not go in twice.
    await setPackSkill($, open.pack, open.name ?? null, name)
  }
  await update($, picker, () => null)
}

/** Puts an agent's conversation in the main view; says why when the engine will not. */
export async function viewAgent($: EngineInterface, agentId: string): Promise<void> {
  try {
    const shown = (await $.ui.view({ agentId })) as { deny?: string }
    if (shown.deny !== undefined) $.ui.toast(t('toast.view.denied', { reason: shown.deny }))
  } catch {
    $.ui.toast(t('toast.view.failed'))
  }
}

// One compaction at a time: a second press while one runs does nothing.
export let isCompacting = false

/** Compacts the conversation, as /compact does; it waits for no turn, so a running one refuses it. */
export async function compactNow($: EngineInterface): Promise<void> {
  if (isCompacting) return
  isCompacting = true
  await noteUse($, 'compact')
  $.ui.toast(t('toast.compact.working'))
  try {
    const done = await $.session.compact()
    $.ui.toast(
      'skip' in done && done.skip !== undefined ? t('toast.compact.skipped', { reason: done.skip }) : t('toast.compact.done'),
    )
  } catch {
    $.ui.toast(t('toast.compact.busy'))
  } finally {
    isCompacting = false
  }
}

// ------------------------------------------------------------ sessions: auto-compaction and handover

/**
 * At a turn's end with nothing running, in an interactive session: a handover
 * Claude saved for the press starts the new session; else, at amber, the main
 * conversation is compacted (when `mayCompact`, the autoCompact option): once
 * between two prompts the person typed, and not again while the last kit
 * compaction left it amber (until a later prompt). At red nothing is
 * compacted: a red offer of a new session is made, unless the person answered
 * Not now to one since their last prompt. A compaction the engine refuses (a
 * turn started meanwhile) does not count: that turn's end may try again.
 */
export async function autoCompact($: EngineInterface, mayCompact = true): Promise<void> {
  const pending = await read($, handoverPending)
  if (pending === 'saved') {
    await update($, handoverPending, () => 'none')
    await clearForHandover($)

    return
  }
  // The turn the press asked for ended without a handover: nothing is waited on any more; the offer stays.
  if (pending === 'asked') {
    await update($, handoverPending, () => 'none')
    $.ui.toast(t('toast.handover.none'), { timeoutMs: 8000 })
  }
  if (isCompacting) return
  // Taken before any wait: a press of the pane's Compact meanwhile does nothing, and this run alone clears it.
  isCompacting = true
  try {
    // A run with no one at the prompt (-p, the SDK) is left as it is.
    if ((await $.session.surfaces().catch(() => [])).length === 0) return
    const percent = await contextPercentNow($).catch(() => undefined)
    if (percent === undefined) return
    const level = contextLevelOf(percent)
    const guard = await read($, autoCompactGuard)
    // Red: the work goes on in a new session that carries Claude's handover, not in a compacted one.
    if (level === 'hot') {
      if (guard.isRedDeclined !== true) await propose($, 'red')

      return
    }
    if (level !== 'warm' || !mayCompact || guard.isDone || guard.isStuck) return
    await update($, autoCompactGuard, g => ({ ...g, isDone: true }))
    $.ui.toast(t('toast.autoCompact.working', { percent: percentText(percent) }))
    const done = await $.session.compact()
    const isSkipped = 'skip' in done && done.skip !== undefined
    // A compaction that stood is judged by the next measurement.
    if (!isSkipped) await update($, autoCompactGuard, g => ({ ...g, isChecking: true }))
    $.ui.toast(isSkipped ? t('toast.compact.skipped', { reason: done.skip ?? '' }) : t('toast.compact.done'))
  } catch {
    // A turn started meanwhile and nothing was compacted: that turn's end may try again.
    await quietly(update($, autoCompactGuard, g => ({ ...g, isDone: false })))
  } finally {
    isCompacting = false
  }
}

/** A prompt the person typed: the kit may compact once more, and a compaction that left the context amber is forgiven. */
export async function noteTypedPrompt($: EngineInterface): Promise<void> {
  // A request for Claude's handover is not kept past the person's own next words.
  await update($, handoverPending, pending => (pending === 'asked' ? 'none' : pending))
  await update($, autoCompactGuard, g =>
    g.isDone || g.isStuck || g.isRedDeclined === true ? { ...g, isDone: false, isStuck: false, isRedDeclined: false } : g,
  )
}

/**
 * After a measurement: the first one after a kit compaction says whether it
 * left the context amber or red; and reaching red from below offers a new
 * session. `before` is the percent the last measurement had.
 */
export async function noteMeasured($: EngineInterface, before: number | undefined): Promise<void> {
  const percent = (await read($, usage)).context?.percent
  if (percent === undefined) return
  const level = contextLevelOf(percent)
  if ((await read($, autoCompactGuard)).isChecking) {
    await update($, autoCompactGuard, g => ({ ...g, isChecking: false, isStuck: level !== 'calm' }))
  }
  if (level === 'hot' && (before === undefined || contextLevelOf(before) !== 'hot')) await propose($, 'red')
  // Back to calm: an offer made for red goes (a topic offer stays).
  if (level === 'calm') await dropRedProposal($)
}

/** The offer made because the context was red, gone once it no longer is; a topic offer stays. */
export async function dropRedProposal($: EngineInterface): Promise<void> {
  await update($, proposal, offer => (offer?.reason === 'red' ? null : offer))
}

/**
 * Offers a new session with a handover, with a toast; an offer already shown
 * stays as it is. `at` is when it dates from: the handover's own write time
 * when one was just written, else now.
 */
export async function propose($: EngineInterface, reason: HandoverReason, at?: number): Promise<void> {
  if ((await read($, proposal)) !== null) return
  const since = at ?? (await $.clock.now())
  await update($, proposal, () => ({ reason, at: since }))
  $.ui.toast(t(reason === 'red' ? 'toast.handover.red' : 'toast.handover.topic'), { timeoutMs: 8000 })
}

/** "Not now": the offer goes until the next reason, a request for Claude's handover with it; a red one is not raised again before the person's next prompt. */
export async function dismissProposal($: EngineInterface): Promise<void> {
  const offer = await read($, proposal)
  await update($, proposal, () => null)
  await update($, handoverPending, () => 'none')
  if (offer?.reason === 'red') await update($, autoCompactGuard, g => ({ ...g, isRedDeclined: true }))
}

/** A handover saved by the main session: when the press asked Claude for it, the new session starts at the next idle. */
export async function noteHandoverSaved($: EngineInterface): Promise<void> {
  await update($, handoverPending, pending => (pending === 'asked' ? 'saved' : pending))
}

/** The session's project folder: as the pane keeps it, else as the engine says. */
async function projectRoot($: EngineInterface): Promise<string> {
  return (await read($, cwd)) || ((await $.session.root().catch(() => '')) ?? '')
}

// The handover writes, one at a time. A module variable: a reload starts it over, harmlessly.
let handoverChain: Promise<unknown> = Promise.resolve()

/** Runs one handover change after the ones before it: the file and the store's book are never written by two at once. */
function inHandoverQueue<T>(work: () => Promise<T>): Promise<T> {
  const run = handoverChain.then(work)
  handoverChain = run.catch(() => undefined)

  return run
}

/**
 * Sets one project's handover record over the book the store holds now, the
 * other projects as they are; a book that cannot be read is not written over.
 */
async function storeHandover($: EngineInterface, key: string, record: HandoverRecord): Promise<void> {
  const book = await $.store.get(HANDOVER_KEY).then(handoverBookFrom, () => undefined)
  if (book === undefined) throw new Error('the handover list could not be read')
  await $.store.set(HANDOVER_KEY, withHandover(book, key, record))
}

/**
 * Writes this project's handover file under the config folder (its folders
 * made when missing): Claude's summary, or none, and the facts the pane knows;
 * then keeps it in the store as not delivered. Answers the record kept;
 * rejects when it could not be written.
 */
export function writeHandover($: EngineInterface, text: string | undefined, reason: HandoverReason): Promise<HandoverRecord> {
  return inHandoverQueue(() => saveHandover($, text, reason))
}

async function saveHandover($: EngineInterface, text: string | undefined, reason: HandoverReason): Promise<HandoverRecord> {
  const dir = await configDir($)
  if (dir === undefined) throw new Error('the Claude config folder is not known')
  const root = await projectRoot($)
  const g = await read($, git)
  const at = await $.clock.now()
  const path = `${dir}/${HANDOVER_DIR}/${handoverFileNameOf(root)}.md`
  const isRead = g.state === 'ok'
  await $.fs.write(
    path,
    handoverFile({
      text,
      reason,
      at,
      folder: root,
      branch: isRead && g.detached !== true ? g.branch : undefined,
      dirty: isRead ? g.dirty : undefined,
      squad: await read($, team),
    }),
  )
  const record: HandoverRecord = { path, at, delivered: false }
  await storeHandover($, projectKeyOf(root), record)

  return record
}

/** This project's last handover, as the store keeps it; none when none was written or the store cannot be read. */
export async function lastHandover($: EngineInterface): Promise<HandoverRecord | undefined> {
  const key = projectKeyOf(await projectRoot($))
  const book = await $.store.get(HANDOVER_KEY).then(handoverBookFrom, () => undefined)

  return book?.[key]
}

/**
 * The handover a new conversation in this project gets: one not yet
 * delivered, written within HANDOVER_FRESH_MS, read from its file (the person
 * may have edited it), then marked delivered. None otherwise.
 */
export function takeHandover($: EngineInterface): Promise<string | undefined> {
  return inHandoverQueue(() => deliverHandover($))
}

async function deliverHandover($: EngineInterface): Promise<string | undefined> {
  const key = projectKeyOf(await projectRoot($))
  const book = await $.store.get(HANDOVER_KEY).then(handoverBookFrom, () => undefined)
  const record = book?.[key]
  if (book === undefined || record === undefined || record.delivered) return undefined
  if ((await $.clock.now()) - record.at > HANDOVER_FRESH_MS) return undefined
  const text = await $.fs.read(record.path).catch(() => undefined)
  if (text === undefined || text.trim() === '') return undefined
  await storeHandover($, key, { ...record, delivered: true })

  return handoverContext(text)
}

/**
 * "New session with handover": not while a turn runs; a handover is written
 * with the facts alone when none was since the offer; then /clear, when the
 * session lists it, or a toast asking the person to type it.
 */
export async function pressNewSession($: EngineInterface): Promise<void> {
  const offer = await read($, proposal)
  if (offer === null) return
  if ((await read($, team)).main.status === 'working') {
    $.ui.toast(t('toast.handover.busy'))

    return
  }
  if ((await read($, handoverPending)) !== 'none') return
  const key = projectKeyOf(await projectRoot($))
  const record = (await $.store.get(HANDOVER_KEY).then(handoverBookFrom, () => ({}) as Record<string, HandoverRecord>))[key]
  if (record === undefined || record.delivered || record.at < offer.at) {
    // Claude writes its own summary first; the new session starts once it is saved, at the next idle.
    // Marked before the prompt goes, so a save in its turn finds it; taken back when the prompt cannot be sent.
    await update($, handoverPending, () => 'asked')
    const isAsked = await $.prompt.submit({ text: handoverRequest(offer.reason) }).then(
      () => true,
      () => false,
    )
    if (isAsked) return
    await update($, handoverPending, () => 'none')
    // The prompt could not be sent: the facts the pane knows go alone.
    try {
      await writeHandover($, undefined, offer.reason)
    } catch (error) {
      $.ui.toast(t('toast.handover.failed', { reason: error instanceof Error ? error.message : String(error) }))

      return
    }
  }
  await clearForHandover($)
}

/** Starts the new session that receives the handover: /clear when the session lists it, else a toast asking for it. */
async function clearForHandover($: EngineInterface): Promise<void> {
  const listed = await $.command.list().catch(() => [])
  if (!listed.some(c => c.name === 'clear')) {
    $.ui.toast(t('toast.handover.typeClear'), { timeoutMs: 10_000 })

    return
  }
  // A turn the person started meanwhile is not cleared under them: the next idle tries again.
  if ((await read($, team)).main.status === 'working') {
    await update($, handoverPending, () => 'saved')

    return
  }
  try {
    await $.command.run({ command: 'clear' })
    await update($, proposal, () => null)
  } catch {
    $.ui.toast(t('toast.handover.typeClear'), { timeoutMs: 10_000 })
  }
}

/** A system notification for something long that ended, unless the pane's are off; never throws. Toasts are not these. */
export async function announce($: EngineInterface, text: string): Promise<void> {
  try {
    if (!(await read($, notifyOn))) return
    await $.ui.notify(text, { title: branding.title })
  } catch {
    // notifications off or no channel: the pane still shows the end
  }
}

/** Copies a text to the clipboard of the surface that was pressed. */
export async function copyText($: EngineInterface, text: string, press: UiPressArgument): Promise<void> {
  try {
    const copied = await $.ui.copy({ text, surface: press.surface })
    $.ui.toast(copied.isCopied ? t('toast.copy.done') : t('toast.copy.failed'))
  } catch {
    $.ui.toast(t('toast.copy.failed'))
  }
}

/** Ends a foreground job once, with how it ended. */
export async function endJob($: EngineInterface, id: string, status: ForegroundJob['status']): Promise<void> {
  const at = await $.clock.now()
  await update($, team, t => ({
    ...t,
    jobs: t.jobs.map(j => (j.id === id && j.status === 'running' ? { ...j, status, endedAt: at } : j)),
  }))
  await update($, now, () => at)
}

/**
 * Runs a foreground shell call; an install, build or download gets a row of
 * its own while it runs and its outcome after. One moved to the background
 * mid-way (ctrl+b, or its timeout) carries on as a background shell.
 */
export async function runTracked<R extends Ran>(
  $: EngineInterface,
  e: ShellCall,
  run: () => Promise<R>,
  at: number,
  owner?: { id: string; role: Role },
): Promise<R> {
  const match = classify(e.command)
  if (match === undefined) {
    const ran = await run()
    afterShell($, e.command, ran, at)

    return ran
  }
  const id = e.tool_use_id ?? `job-${at}`
  const job: ForegroundJob = {
    ...match,
    id,
    tool: e.tool,
    command: e.command.slice(0, 400),
    startedAt: at,
    status: 'running',
    ...(owner === undefined ? {} : { owner }),
  }
  await quietly(update($, team, t => ({ ...t, jobs: withJob(t.jobs, job) })))
  await quietly(update($, now, () => at))
  let ran: R
  try {
    ran = await run()
  } catch (error) {
    await quietly(endJob($, id, 'failed'))
    throw error
  }
  const backgroundId = (ran.result as { backgroundTaskId?: unknown } | undefined)?.backgroundTaskId
  if (typeof backgroundId === 'string') {
    const shell = shellOf(e, ran, at, owner)
    await quietly(
      update($, team, t => ({ ...t, jobs: t.jobs.filter(j => j.id !== id), shells: withShell(t.shells, shell) })),
    )
    await quietly(refreshStatus($))
  } else {
    const status = jobEndOf(ran)
    await quietly(endJob($, id, status))
    const took = (await $.clock.now()) - at
    if (status !== 'stopped' && took >= LONG_MS) {
      void announce($, t(status === 'done' ? 'notify.done' : 'notify.failed', { what: titleOf(match), time: seconds(took) }))
    }
  }
  afterShell($, e.command, ran, at)

  return ran
}

/** A background shell that ran long and ended on its own: a system notification says how. */
export function announceShell($: EngineInterface, sh: ShellTask): void {
  const took = (sh.endedAt ?? sh.startedAt) - sh.startedAt
  if (took < LONG_MS || (sh.outcome !== 'completed' && sh.outcome !== 'failed')) return
  const what = sh.job === undefined ? sh.description : titleOf(sh.job)
  void announce($, t(sh.outcome === 'completed' ? 'notify.done' : 'notify.failed', { what, time: seconds(took) }))
}

/**
 * After a shell call: records what it did with git, as the tool reported it,
 * and reads the repository again shortly. GitHub is asked again only when
 * the call could have changed something there.
 */
export function afterShell($: EngineInterface, command: string, ran: Ran, at: number): void {
  const op = (ran.result as { gitOperation?: GitOperation } | undefined)?.gitOperation
  const ops = opsOf(op, at)
  if (ops.length > 0) {
    void quietly(update($, git, g => ({ ...g, ops: [...g.ops, ...ops].slice(-4) })))
    scheduleGit($, op?.push !== undefined || op?.pr !== undefined || op?.branch !== undefined)

    return
  }
  if (TOUCHES_GIT.test(command)) {
    scheduleGit($, /\b(push|pull|fetch|merge|checkout|switch|pr|run)\b/.test(command))
  }
}

/** Output file sizes last read, by shell id: an unchanged file is not read again. */
export const tailSizes = new Map<string, number>()

/**
 * Reads the output files of running background shells for the last
 * percentage they printed. A file that grew is news: its shell still runs.
 * A file that did not grow, or is too big to copy every two seconds, is not read.
 */
export async function readTails($: EngineInterface): Promise<void> {
  const t = await read($, team)
  const at = await $.clock.now()
  const found = new Map<string, number | undefined>()
  const grew = new Set<string>()
  for (const sh of t.shells.filter(one => needsTail(one, at))) {
    try {
      const stat = await $.fs.stat(sh.outputPath as string)
      const before = tailSizes.get(sh.id)
      if (before === stat.size) continue
      tailSizes.set(sh.id, stat.size)
      // A file first seen (a new shell, or any after a reload) says nothing of when it last grew.
      if (before !== undefined) grew.add(sh.id)
      if (stat.size > TAIL_MAX_BYTES) continue
      found.set(sh.id, progressOf(await $.fs.read(sh.outputPath as string)))
    } catch {
      // not written yet, or gone: the next tick tries again while it runs
    }
  }
  // Ended shells are never read again.
  for (const id of tailSizes.keys()) if (!t.shells.some(sh => sh.id === id && needsTail(sh, at))) tailSizes.delete(id)
  if (grew.size === 0 && found.size === 0) return
  await update($, team, cur => ({
    ...cur,
    shells: cur.shells.map(sh => {
      if ((!grew.has(sh.id) && !found.has(sh.id)) || sh.endedAt !== undefined) return sh
      const progress = found.get(sh.id)

      return { ...sh, ...(grew.has(sh.id) ? { lastNewsAt: at } : {}), ...(progress === undefined ? {} : { progress }) }
    }),
  }))
}

// One git read at a time: a request that lands meanwhile is folded into one
// more read after it. Module variables: a reload starts them over, harmlessly.
export let gitBusy = false
export let gitAgain: { remote: boolean } | undefined
export let gitTimer = false
export let gitTimerRemote = false

/** Reads the repository again; `remote` asks GitHub too. Never throws. */
export async function refreshGit($: EngineInterface, remote: boolean): Promise<void> {
  if (gitBusy) {
    gitAgain = { remote: remote || gitAgain?.remote === true }

    return
  }
  gitBusy = true
  try {
    await update($, git, g => ({ ...g, isLoading: true }))
    const before = await read($, git)
    const after = await readGit($, before, remote)
    // Ops recorded while git answered are newer than `before`: keep them.
    await update($, git, g => ({ ...after, ops: g.ops, isLoading: false }))
    const finished = ciFinished(before, after)
    if (finished !== undefined) {
      $.ui.toast(finished.text, { timeoutMs: 8000 })
      void chime($, finished.isOk ? LOOK.main.sound : FAIL_SOUND)
    }
  } catch {
    await quietly(update($, git, g => ({ ...g, isLoading: false })))
  } finally {
    gitBusy = false
    const again = gitAgain
    gitAgain = undefined
    if (again !== undefined) void refreshGit($, again.remote)
  }
}

/** Reads git a little later: commands that touch it come in bursts. */
export function scheduleGit($: EngineInterface, remote: boolean, delayMs = 2500): void {
  gitTimerRemote = gitTimerRemote || remote
  if (gitTimer) return
  gitTimer = true
  $.clock.after(delayMs, () => {
    const wantsRemote = gitTimerRemote
    gitTimer = false
    gitTimerRemote = false
    void refreshGit($, wantsRemote)
  })
}

// The drawing's edge timer and the edge it waits for: one pending at a time. Module variables: a reload starts
// them over, and the session's start (which a reload runs again) arms the timer at once, as the pane's opening does.
let edgeTimer: Timer | undefined
let edgeAt: number | undefined

// Each drawing leaf's frames, by its key, as last drawn: a module variable, since a render may not write state.
// A reload starts it over, and the reopened pane's frames are all new anyway.
const frames = new Map<string, Frames>()
// The keys the render in progress has asked frames for.
let drawnNow = new Set<string>()

/** The keys frames are kept for. */
export const frameKeys = (): string[] => [...frames.keys()]

/**
 * The frames to draw for the leaf `key` showing `picture` at `at`, remembered
 * for the next render. While one is held on top, the edge timer (armEdge, on
 * the ticker's next second at the latest) redraws the pane as the hold ends.
 */
export const framesOf = (key: string, picture: Picture, at: number, isMotionOn = true): Frames => {
  // A key asked for twice means a new render has begun: the leaves of the last one are the ones still drawn, so the
  // frames of any other (an "other" slot whose agent is gone) are dropped. Leaves of one render keep their hold and queue.
  if (drawnNow.has(key)) {
    for (const k of frames.keys()) if (!drawnNow.has(k)) frames.delete(k)
    drawnNow = new Set()
  }
  drawnNow.add(key)
  const next = nextFrames(frames.get(key), picture, at, isMotionOn)
  frames.set(key, next)

  return next
}

/** The edge the drawing's timer waits for, or undefined when none is armed. */
export const pendingEdge = (): number | undefined => (edgeTimer === undefined ? undefined : edgeAt)

/**
 * Arms the drawing's edge timer for the team's next window edge (a pulse, an
 * afterglow, a shell's window, a held frame's end or its settle), so the pane redraws at
 * that very moment and not at the ticker's next second: the drawing is timed
 * from its edges, and a late
 * redraw would put its loops out of phase. The previous timer is cancelled
 * first, so exactly one is pending, and none when no edge is ahead.
 */
export async function armEdge($: EngineInterface): Promise<void> {
  // the time first, then the team: the read is the last wait, so the team is as fresh as it can be
  const at = await $.clock.now()
  const t = await read($, team)
  // the figures' rest is an edge too, while the drawing moves
  const restMs = (await read($, motionOn)) ? restMsOf(await read($, restAfter)) : undefined
  const edges = [nextEdgeOf(t, at), restEdgeOf(t, at, restMs), holdEndOf(frames.values()), settleEdgeOf(frames.values(), at)].filter((edge): edge is number => edge !== undefined)
  const next = edgeToArm(pendingEdge(), edges.length === 0 ? undefined : Math.min(...edges), at)
  if (next === edgeAt && edgeTimer !== undefined) return
  edgeTimer?.cancel()
  edgeTimer = undefined
  edgeAt = next
  if (next === undefined) return
  edgeTimer = $.clock.after(Math.max(EDGE_MIN_MS, next - at), () => {
    edgeTimer = undefined
    edgeAt = undefined
    void quietly(redrawAtEdge($))
  })
}

/** At an edge: a redraw at this moment, and the timer armed for the next edge. Harmless after a /clear or the session's end: it reads the team as it is then. */
async function redrawAtEdge($: EngineInterface): Promise<void> {
  const at = await $.clock.now()
  // a hold that has ended is dropped here too, so a pane not drawn meanwhile does not keep asking for this redraw;
  // the latest picture is the queued one, which this promotes once the hold is over
  const isMotionOn = await read($, motionOn)
  for (const [key, held] of frames) frames.set(key, nextFrames(held, held.queued ?? held.shown, at, isMotionOn))
  await update($, now, () => at)
  await armEdge($)
}

// The model window the context limit was last read for: it is read again for another window and after a compaction.
// A module variable: a reload reads it once more, harmlessly.
let limitReadFor: number | undefined

/** The context limit is read again at the next measurement: the compaction window changed (here, or in /config). */
export function forgetLimit(): void {
  limitReadFor = undefined
}

/**
 * What the context is measured against now (contextLimitOf), read off the
 * engine's own summary breakdown (an estimate: no request is made), once per
 * model window; the last one known meanwhile, or when it cannot be read.
 */
async function contextLimitNow($: EngineInterface, window: number, known: ContextLimit | undefined): Promise<ContextLimit | undefined> {
  if (limitReadFor === window) return known
  const breakdown = await $.session.usage({ breakdown: 'summary' }).then(
    figures => figures.context.breakdown,
    () => undefined,
  )
  if (breakdown === undefined) return known
  limitReadFor = window

  return contextLimitOf(breakdown, window)
}

/**
 * The main session's context percent as of now, against the limit last read:
 * the engine is asked again, so a compaction since the last measurement is
 * seen (no figure until the next response). Falls back to the last measurement.
 */
export async function contextPercentNow($: EngineInterface): Promise<number | undefined> {
  const kept = (await read($, usage)).context
  const now = await $.session.usage().then(
    figures => figures.context,
    () => undefined,
  )

  return now === undefined ? kept?.percent : contextOfUsage(now, kept?.limit).percent
}

/** A compaction empties the context: its figures wait for the next measurement, as the engine's do, which reads the limit again. */
export async function forgetContext($: EngineInterface): Promise<void> {
  limitReadFor = undefined
  // stamped, as the header changes with no new reading: its loops are timed from it
  const at = await $.clock.now()
  await update($, usage, u =>
    u.context === undefined
      ? u
      : { ...u, context: { window: u.context.window, ...(u.context.limit === undefined ? {} : { limit: u.context.limit }) }, forgotAt: at },
  )
}

/** Takes the engine's figures: keeps them for the pane and warns once per threshold crossed. */
export async function takeUsage($: EngineInterface, figures: Pick<SessionMeasureInput, 'rateLimits' | 'context'>) {
  const at = await $.clock.now()
  // The trail outlives the session: a new one picks it up from the store.
  const kept = await read($, usage)
  const before = kept.trail ?? (await $.store.get(TRAIL_KEY).then(trailFrom, () => undefined))
  const limit = await contextLimitNow($, figures.context.window, kept.context?.limit)
  const reading = usageOf(figures, at, limit)
  const trail = extendTrail(before, reading.windows.find(w => w.kind === 'five_hour'), at)
  const taken = trail === undefined ? reading : { ...reading, trail }
  await update($, usage, () => taken)
  // Compared by the last reading, not the count: a full trail keeps its length.
  const lastAt = (one: Trail | undefined): number | undefined => one?.points[one.points.length - 1]?.[0]
  if (trail !== undefined && lastAt(trail) !== lastAt(before)) {
    await quietly($.store.set(TRAIL_KEY, trail))
  }
  const stored = await $.store.get(WARNED_KEY).then(
    v => (Array.isArray(v) ? v.filter((k): k is string => typeof k === 'string') : []),
    () => [] as string[],
  )
  const warned = pruneWarned(stored, at)
  const { keys, lines } = newWarnings(taken.windows, warned)
  if (keys.length === 0) {
    if (warned.length !== stored.length) await quietly($.store.set(WARNED_KEY, warned))

    return
  }
  await quietly($.store.set(WARNED_KEY, [...warned, ...keys]))
  for (const line of lines) {
    const w = taken.windows.find(one => line.startsWith(windowName(one.kind)))
    const reset = resetText(w?.resetsAt, at)
    $.ui.toast(`⚠ ${line}${reset === undefined ? '' : `: ${reset}`}`, { timeoutMs: 8000 })
  }
}

// ------------------------------------------------------- the compaction window ("Compact at")

/**
 * Puts the compaction window at `tokens` by running the engine's own
 * `/autocompact <tokens>`: it saves the window for the current model, in every
 * session, and applies it at once. It answers a text starting with `Couldn't`
 * when it refuses or cannot save, and a rejected call is a failure too.
 */
async function applyCompact($: EngineInterface, tokens: number): Promise<void> {
  const answer = await $.command.run({ command: 'autocompact', args: String(tokens) }).then(
    r => (r.text ?? '').trim(),
    (error: unknown) => `Couldn't ${error instanceof Error ? error.message : String(error)}`,
  )
  if (answer.startsWith("Couldn't")) {
    $.ui.toast(t('compact.failed', { reason: answer }), { timeoutMs: 8000 })

    return
  }
  $.ui.toast(t('compact.done', { value: compactLabel(tokens) }))
  forgetLimit()
  await quietly(refreshContext($))
}

/** The variable that decides the window leaves nothing to set here: said as a toast. Returns whether it is set. */
async function isCompactFixed($: EngineInterface): Promise<boolean> {
  if ((await read($, compact)).env === undefined) return false
  $.ui.toast(t('compact.env', { name: COMPACT_ENV }))

  return true
}

/** A press on one of the window buttons: refused with its reason when the model's window is smaller or a variable decides. */
export async function pickCompact($: EngineInterface, tokens: number): Promise<void> {
  if (await isCompactFixed($)) return
  const max = compactMax((await read($, compact)).modelWindow)
  if (tokens > max) {
    $.ui.toast(t('compact.tooBig', { window: compactLabel(max) }))

    return
  }
  await applyCompact($, tokens)
}

/** Opens the Custom field, or closes it. */
export async function toggleCompactInput($: EngineInterface): Promise<void> {
  await update($, compact, c => {
    const { draft, ...rest } = c

    return draft === undefined ? { ...rest, draft: '' } : rest
  })
}

/** What is typed in the Custom field, kept as typed. */
export async function typeCompact($: EngineInterface, typed: string): Promise<void> {
  await update($, compact, c => ({ ...c, draft: typed }))
}

/** The Custom field's text, as `300k`, `300000` or `0.3M`: refused under 100k, else rounded to 100k and kept within what the model allows. */
export async function submitCompact($: EngineInterface, typed: string): Promise<void> {
  await typeCompact($, typed)
  if (await isCompactFixed($)) return
  const tokens = parseCompactWindow(typed)
  if (tokens === undefined) {
    $.ui.toast(t('compact.badValue'))

    return
  }
  if (tokens < COMPACT_MIN) {
    $.ui.toast(t('compact.tooSmall', { min: compactLabel(COMPACT_MIN) }))

    return
  }
  await applyCompact($, clampCompactWindow(tokens, (await read($, compact)).modelWindow))
}

// ------------------------------------------------------- the team rules in CLAUDE.md

/**
 * The Claude config folder: CLAUDE_CONFIG_DIR, else the home folder with
 * `.claude`. On Windows the home is USERPROFILE when it is set (what Node's
 * os.homedir reads first there), else HOME; elsewhere HOME first, so WSL, which
 * may carry the Windows USERPROFILE, writes its own, and USERPROFILE only when
 * HOME is not set either. Undefined when none is set.
 */
export async function configDir($: EngineInterface): Promise<string | undefined> {
  const config = (await $.env.get('CLAUDE_CONFIG_DIR').catch(() => undefined))?.trim()
  if (config !== undefined && config !== '') return config.replace(/[\\/]+$/, '')
  const home = await homeDir($)

  return home === undefined ? undefined : `${home}/.claude`
}

/** The person's home folder, as configDir says; undefined when the environment names none. */
async function homeDir($: EngineInterface): Promise<string | undefined> {
  const isWindows = (await $.env.get('OS').catch(() => undefined)) === 'Windows_NT'
  const profile = (await $.env.get('USERPROFILE').catch(() => undefined))?.trim() ?? ''
  const home = (await $.env.get('HOME').catch(() => undefined))?.trim() ?? ''
  const base = (isWindows ? profile : '') || home || profile

  return base === '' ? undefined : base.replace(/[\\/]+$/, '')
}

/** Where the global CLAUDE.md is: in the config folder. */
export async function claudeMdPath($: EngineInterface): Promise<string | undefined> {
  const dir = await configDir($)

  return dir === undefined ? undefined : `${dir}/CLAUDE.md`
}

/** Where the session log is, under the config folder: one file per session. A runs.md from 0.8.6 or before, beside it, is left as it is. */
export const RUNS_DIR = 'agent-team/runs'

/** Session log files the usage tab's role table reads, the newest first: enough history, bounded reads. */
const ROLE_TABLE_FILES = 200
const roleRows = atom({ plugin: 'agent-team', key: 'roleRows' } as const, { rows: [] as RoleModelRow[], sessions: 0 })
let isReadingRoles = false

/**
 * Reads the session log into the usage tab's table by role and model: when
 * the tab opens, never on a timer. A folder that cannot be listed, or a file
 * that cannot be read, leaves the table as it was or without that file.
 */
export async function readRoleRows($: EngineInterface): Promise<void> {
  if (isReadingRoles) return
  isReadingRoles = true
  try {
    const dir = await configDir($)
    if (dir === undefined) return
    const folder = `${dir}/${RUNS_DIR}`
    if (!(await $.fs.exists(folder).catch(() => false))) return
    const names = (await $.fs.list(folder))
      .filter(entry => entry.kind === 'file' && entry.name.endsWith('.md'))
      .map(entry => entry.name)
      .sort()
      .reverse()
      .slice(0, ROLE_TABLE_FILES)
    const texts = (await Promise.all(names.map(name => $.fs.read(`${folder}/${name}`).catch(() => '')))).filter(text => text !== '')
    await update($, roleRows, () => ({ rows: roleModelRows(texts), sessions: texts.length }))
  } finally {
    isReadingRoles = false
  }
}

/** What the session end must have left to write the log: with less, nothing is written. */
export const RUNS_MIN_MS = 400

/** Whether the session end has too little of its budget left to write the log. */
export const isLateForRuns = (remainingMs: number): boolean => remainingMs < RUNS_MIN_MS

/** Names tried for one session's file: a taken one gets a suffix (`-2`, `-3`...), so the log never writes over a file. */
const RUNS_NAMES = 20

/**
 * Writes an entry to the session's file in the session log, under the config
 * folder (its folders are made when missing), and answers the file's path, or
 * nothing when it wrote none. The first entry of a session makes its file; a
 * later one (`known`, the file the log mark kept, which outlives a reload) is
 * appended to it, so a session keeps one file. A name taken by another session
 * gets a suffix; nothing is written over. With less than RUNS_MIN_MS of the
 * end's budget left (`remainingMs`, asked just before the write) nothing is
 * written and one line goes to the debug log: the entry is tried again at a
 * later end of this process (a /clear, a resume), and lost on a real exit.
 */
export async function writeRuns(
  $: EngineInterface,
  entry: string,
  at: number,
  sessionId: string,
  remainingMs: () => number = () => Number.POSITIVE_INFINITY,
  known?: { sessionId: string; path: string },
): Promise<string | undefined> {
  const dir = await configDir($)
  if (dir === undefined || entry === '') return undefined
  const base = `${dir}/${RUNS_DIR}/${runsFileName(at, sessionId)}`
  // The file this session wrote before: the entry goes at its end.
  const own = known !== undefined && known.sessionId === sessionId && (await $.fs.exists(known.path)) ? known.path : undefined
  let path: string | undefined = own
  for (let n = 1; n <= RUNS_NAMES && path === undefined; n += 1) {
    const name = n === 1 ? `${base}.md` : `${base}-${n}.md`
    if (!(await $.fs.exists(name))) path = name
  }
  if (path === undefined) {
    $.ui.log(`agent-team: ${RUNS_NAMES} session log files named ${base} already exist; this entry was not written`, { to: 'debug' })

    return undefined
  }
  if (isLateForRuns(remainingMs())) {
    $.ui.log(`agent-team: the session end had ${Math.round(remainingMs())} ms left; the session log entry was not written`, { to: 'debug' })

    return undefined
  }
  if (own === undefined) await $.fs.write(path, entry)
  else await $.fs.write(path, `${await $.fs.read(path)}${entry}`)

  return path
}

/** The trial ledger's text, or nothing when there is none or it cannot be read. */
export async function readLedger($: EngineInterface): Promise<string | undefined> {
  try {
    const dir = await configDir($)
    if (dir === undefined) return undefined
    const path = `${dir}/${RUNS_DIR}/${LEDGER_FILE}`

    return (await $.fs.exists(path)) ? await $.fs.read(path) : undefined
  } catch {
    return undefined
  }
}

/** The trial ledger, beside the session log: one JSON line per session end while measuring is on. */
export const LEDGER_FILE = 'ledger.jsonl'

/**
 * Adds a line to the trial ledger under the config folder (its folders are
 * made when missing). The files have no append, so the ledger is read and
 * written whole. Like the session log, with less than RUNS_MIN_MS of the end's
 * budget left nothing is written; that and any failure go to the debug log.
 * It never throws.
 */
export async function writeLedger($: EngineInterface, line: string, remainingMs: () => number = () => Number.POSITIVE_INFINITY): Promise<void> {
  try {
    const dir = await configDir($)
    if (dir === undefined || line === '') return
    const path = `${dir}/${RUNS_DIR}/${LEDGER_FILE}`
    const before = (await $.fs.exists(path)) ? await $.fs.read(path) : ''
    if (isLateForRuns(remainingMs())) {
      $.ui.log(`agent-team: the session end had ${Math.round(remainingMs())} ms left; the trial ledger line was not written`, { to: 'debug' })

      return
    }
    await $.fs.write(path, `${before}${before === '' || before.endsWith('\n') ? '' : '\n'}${line}`)
  } catch (error) {
    $.ui.log(`agent-team: the trial ledger line was not written: ${error instanceof Error ? error.message : String(error)}`, { to: 'debug' })
  }
}

/** The copies of CLAUDE.md the pane keeps beside it: how they are named and how many stay. */
const BACKUP_MARK = '.agent-team-'
const BACKUP_KEEP = 5

const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

/** The bytes of a padded base64 text. */
const bytesOfBase64 = (base64: string): number[] => {
  const bytes: number[] = []
  let bits = 0
  let held = 0
  for (const ch of base64) {
    const value = BASE64.indexOf(ch)
    if (value < 0) continue
    held = (held << 6) | value
    bits += 6
    if (bits >= 8) {
      bits -= 8
      bytes.push((held >> bits) & 0xff)
    }
  }

  return bytes
}

/**
 * The file as the person wrote it: its text, whether it began with a UTF-8 BOM
 * (set aside, put back on writing) and, as `isUtf8`, whether its bytes are
 * exactly the UTF-8 of that text. A file in another encoding reads as text
 * with replacement characters, and writing that back would damage it.
 */
async function readFile($: EngineInterface, path: string): Promise<{ text: string; bom: boolean; isUtf8: boolean }> {
  const bytes = bytesOfBase64((await $.fs.read(path, { as: 'bytes' })).base64)
  const bom = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf
  const body = bom ? bytes.slice(3) : bytes
  const text = (await $.fs.read(path)).replace(/^﻿/, '')
  const again = new TextEncoder().encode(text)

  return { text, bom, isUtf8: again.length === body.length && body.every((byte, i) => byte === again[i]) }
}

/** A backup name next to `path` that nothing holds: the time to the millisecond and a counter. */
async function freeBackup($: EngineInterface, path: string): Promise<string> {
  const stamp = new Date(await $.clock.now()).toISOString().replace(/[-:.]/g, '').slice(0, 18)
  for (let n = 0; ; n += 1) {
    const name = `${path}${BACKUP_MARK}${stamp}-${n}.bak`
    if (!(await $.fs.exists(name))) return name
  }
}

/** Removes a file: through PowerShell on Windows (the path in the environment, so no quoting can break it), else `rm`. */
async function removeFile($: EngineInterface, path: string): Promise<void> {
  if ((await $.env.get('OS').catch(() => undefined)) === 'Windows_NT') {
    await $.process.run(
      ['powershell.exe', '-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', 'Remove-Item -LiteralPath $env:AGENT_TEAM_DELETE -Force'],
      { env: { AGENT_TEAM_DELETE: path.replace(/\//g, '\\') }, timeoutMs: 10_000 },
    )
  } else {
    await $.process.run(['rm', '-f', '--', path], { timeoutMs: 10_000 })
  }
}

/** Keeps the last BACKUP_KEEP copies beside CLAUDE.md and removes the older ones; a failure here changes nothing the person asked for. */
async function pruneBackups($: EngineInterface, path: string): Promise<void> {
  try {
    const cut = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))
    const dir = path.slice(0, cut)
    const file = path.slice(cut + 1)
    const names = (await $.fs.list(dir))
      .filter(entry => entry.kind === 'file' && entry.name.startsWith(`${file}${BACKUP_MARK}`) && entry.name.endsWith('.bak'))
      .map(entry => entry.name)
      .sort()
    for (const name of names.slice(0, Math.max(0, names.length - BACKUP_KEEP))) await removeFile($, `${dir}/${name}`)
  } catch {
    // an old copy left over is harmless
  }
}

/**
 * Puts the team rules in the global CLAUDE.md, or takes them out, and says
 * what happened. Nothing is written when the file is not UTF-8, its markers
 * cannot be trusted or an older team section is there. A file that exists is
 * copied next to itself first, and a symbolic link is written through to what
 * it leads to.
 */
export async function changeRules($: EngineInterface, mode: 'install' | 'remove' | 'slim' | 'slimPreview'): Promise<string> {
  const path = await claudeMdPath($)
  if (path === undefined) return t('rules.noPlace')
  let backup: string | undefined
  try {
    const exists = await $.fs.exists(path)
    const stat = exists ? await $.fs.stat(path, { resolve: true }).catch(() => undefined) : undefined
    const real = stat?.isLink === true && stat.realPath !== undefined ? stat.realPath : path
    const file = exists ? await readFile($, real) : undefined
    if (file !== undefined && !file.isUtf8) return t('rules.notUtf8', { path })
    const isSlim = mode === 'slim' || mode === 'slimPreview'
    const plan = mode === 'install' ? planInstall(file?.text) : isSlim ? planSlim(file?.text) : planRemove(file?.text)
    if (plan.kind === 'malformed') return t('rules.malformed', { path, why: t(`rules.why.${plan.why}`) })
    if (plan.kind === 'current') return t(isSlim ? 'rules.slimCurrent' : 'rules.current', { path })
    if (plan.kind === 'none') return t(isSlim ? 'rules.slimNone' : 'rules.none', { path })
    if (plan.kind === 'marker') return t('rules.marker', { path })
    if (plan.kind === 'legacy') return t('rules.legacy', { path, line: plan.line, heading: plan.heading })
    // The person sees what goes in before anything is written: a second command writes it.
    const edited = isSlim && plan.kind === 'replace' && plan.isEdited ? ` ${t('rules.slimEdited')}` : ''
    if (mode === 'slimPreview') return `${t('rules.slimPreview', { path, text: SLIM_TEXT })}${edited}`
    const lead = file?.bom === true ? '﻿' : ''
    if (file !== undefined) {
      const name = await freeBackup($, path)
      await $.fs.write(name, `${lead}${file.text}`)
      backup = name
    }
    await $.fs.write(real, `${lead}${plan.text}`)
    await pruneBackups($, path)
    const done = { create: 'rules.created', append: 'rules.appended', replace: 'rules.replaced', remove: 'rules.removed' } as const
    const key = isSlim ? 'rules.slimmed' : plan.kind === 'replace' && plan.isEdited ? 'rules.replacedEdited' : done[plan.kind]

    return `${t(key, { path, backup: backup ?? '' })}${isSlim ? edited : ''}`
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)

    return backup === undefined ? t('rules.failed', { path, reason }) : t('rules.failedAfterBackup', { path, reason, backup })
  }
}

/** The text of the rules block in the global CLAUDE.md now; undefined without one, or when the file cannot be read. */
async function rulesNow($: EngineInterface): Promise<string | undefined> {
  const path = await claudeMdPath($)

  return path === undefined ? undefined : rulesInside(await $.fs.read(path).catch(() => undefined))
}

/** Keeps this version's rules as seen, so their card does not come back. */
async function markRulesSeen($: EngineInterface): Promise<void> {
  const mark = textHash(RULES_TEXT)
  await casStore($, RULES_SEEN_KEY, value => {
    const seen = rulesSeenFrom(value)

    return seen.includes(mark) ? { result: undefined, isKept: true } : { value: withRulesSeen(seen, mark), result: undefined }
  })
}

/**
 * Looks at the global CLAUDE.md and offers this version's team rules when its
 * block holds older ones, or the person's own edits: once per text of the
 * rules, kept in the store. Rules seen up to date count as answered, so edits
 * made on them later raise nothing. A file that cannot be read offers nothing,
 * and a store that cannot be read raises no card it had not raised before.
 */
export async function checkRules($: EngineInterface): Promise<void> {
  const inside = await rulesNow($)
  if (rulesStanding(inside) === 'current') await markRulesSeen($)
  const seen = await rulesSeen($)
  const offer = rulesOfferOf(inside, seen ?? [])
  if (offer !== null && seen === undefined) return
  await update($, rulesOffer, () => (seen?.includes(textHash(RULES_TEXT)) === true ? null : offer))
}

/** The rules the store keeps as seen; undefined when it cannot be read. */
function rulesSeen($: EngineInterface): Promise<string[] | undefined> {
  return $.store.get(RULES_SEEN_KEY).then(rulesSeenFrom, () => undefined)
}

/**
 * The card's press: puts the new rules in, as `/agent-team rules` does, and
 * says what happened in a toast. The file and the store are read again first:
 * a block that no longer earns the card shown only changes the card, so a
 * press never replaces edits it did not name, nor the rules a later version
 * put in meanwhile. Not now pressed in another window does not stop it.
 */
export async function pressUpdateRules($: EngineInterface): Promise<void> {
  const shown = await read($, rulesOffer)
  if (shown === null) return
  const inside = await rulesNow($)
  const seen = await rulesSeen($)
  const offer = rulesOfferOf(inside, seen ?? [])
  // Unread, the store may know that text as a later version's: edits are not replaced on a guess, and the card stays.
  const isUnsure = offer === 'edited' && seen === undefined
  if (offer !== shown || isUnsure) {
    $.ui.toast(t('rulesCard.changed'), { timeoutMs: 10_000 })
    if (!isUnsure) await update($, rulesOffer, () => offer)

    return
  }
  $.ui.toast(await changeRules($, 'install'), { timeoutMs: 10_000 })
  await checkRules($)
}

/** The card's Not now: nothing is written in CLAUDE.md, and the card waits for the next change of the rules. */
export async function dismissRules($: EngineInterface): Promise<void> {
  await update($, rulesOffer, () => null)
  await quietly(markRulesSeen($))
}

// ------------------------------------------------------------- the update notice

/** The version running here, from the plugin's own manifest; undefined when it cannot be read. */
function ownVersion($: EngineInterface): Promise<string | undefined> {
  return $.fs.read(`${$.plugin.root}/.claude-plugin/plugin.json`).then(manifestVersion, () => undefined)
}

// The version this code is and when it was loaded. A module variable: a /clear starts a session in the same process and
// keeps it, a reload, which loads the new code, starts it over. Read once: an update may remove or change the folder since.
let loaded: { version: string; at: number } | undefined

/** At a session's start: keeps its version in the store when none newer is there, for the windows open on an older one. */
export async function noteVersion($: EngineInterface): Promise<void> {
  const at = await $.clock.now()
  const own = loaded?.version ?? (await ownVersion($))
  if (own === undefined) return
  loaded ??= { version: own, at }
  await casStore($, RUNNING_KEY, value => {
    const held = runningFrom(value)

    return held !== undefined && isNewer(held.version, own) ? { result: undefined, isKept: true } : { value: { version: own, at }, result: undefined }
  })
  await checkVersion($)
}

/**
 * Whether another window started on a newer version since this one's code was
 * loaded: then what it saves may not reach this one, and the strip says so,
 * with one toast. A newer one that ran before (the person went back to this
 * version) says nothing.
 */
export async function checkVersion($: EngineInterface): Promise<void> {
  const stored = await $.store.get(RUNNING_KEY).then(
    value => ({ value }),
    () => undefined,
  )
  // Unread, nothing is known: the notice stays as it was.
  if (stored === undefined) return
  const held = runningFrom(stored.value)
  const found =
    held !== undefined && loaded !== undefined && held.at > loaded.at && isNewer(held.version, loaded.version) ? { version: held.version, own: loaded.version } : null
  const was = await read($, newerWindow)
  if (found?.version === was?.version) return
  await update($, newerWindow, () => found)
  if (found !== null) $.ui.toast(t('window.newer', found), { timeoutMs: 10_000 })
}

/** Asks GitHub for the kit's latest release; undefined when it cannot be had. */
async function latestRelease($: EngineInterface): Promise<{ version: string; url: string } | undefined> {
  try {
    const answer = await $.http.fetch(RELEASE_URL, {
      headers: { 'User-Agent': 'agent-team-kit', Accept: 'application/vnd.github+json' },
    })

    return answer.ok ? releaseFrom(answer.text) : undefined
  } catch {
    return undefined
  }
}

/**
 * Tells when a newer release of the kit exists: GitHub is asked at most once a
 * day (the time and the answer kept in the store), the version running is read
 * from the plugin's own manifest, a newer one is kept for the strip and
 * announced in one toast per version. A failed ask stays silent.
 */
export async function checkForUpdate($: EngineInterface, isEnabled: boolean): Promise<void> {
  if (!isEnabled) {
    await update($, updateNotice, () => null)

    return
  }
  // The person asked for no non-essential traffic: this is one, so GitHub is not asked, whatever the variable holds.
  const noTraffic = await $.env.get('CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC').catch(() => undefined)
  const isQuiet = noTraffic !== undefined && noTraffic !== ''
  const own = await ownVersion($)
  if (own === undefined) return
  const at = await $.clock.now()
  let record = await $.store.get(UPDATE_KEY).then(recordFrom, () => ({ at: 0 }) as UpdateRecord)
  if (!isQuiet && (record.at === 0 || record.at > at || at - record.at >= UPDATE_MS)) {
    const latest = await latestRelease($)
    record = { ...record, at, ...(latest === undefined ? {} : latest) }
    await quietly($.store.set(UPDATE_KEY, record))
  }
  const { version, url } = record
  if (version === undefined || url === undefined || !isNewer(version, own)) {
    await update($, updateNotice, () => null)

    return
  }
  await update($, updateNotice, () => ({ version, url }))
  if (record.toasted !== version) {
    $.ui.toast(t('update.toast', { version }), { timeoutMs: 10_000 })
    await quietly($.store.set(UPDATE_KEY, { ...record, toasted: version }))
  }
}

/** How long each `claude plugin` step of an update may take. */
const UPDATE_STEP_MS = 2 * 60 * 1000

type ClaudeRun = { exitCode: number; stdout: string; stderr: string }

/**
 * Runs `claude` with its arguments, no shell. On Windows `claude` may be a
 * `.cmd` shim that cannot be started by name: a start that fails before the
 * timeout is tried once more through `cmd.exe`. A timeout is not retried.
 */
async function runClaude($: EngineInterface, args: readonly string[], cwd?: string): Promise<ClaudeRun> {
  const startedAt = await $.clock.now()
  const init = { timeoutMs: UPDATE_STEP_MS, ...(cwd === undefined ? {} : { cwd }) }
  try {
    return await $.process.run(['claude', ...args], init)
  } catch (error) {
    const isWindows = (await $.env.get('OS').catch(() => undefined)) === 'Windows_NT'
    const isTimeout = (await $.clock.now()) - startedAt >= UPDATE_STEP_MS
    if (!isWindows || isTimeout) throw error

    return $.process.run(['cmd.exe', '/d', '/s', '/c', 'claude', ...args], init)
  }
}

/** The first line a failed step wrote: its error output's, else its output's, else its exit code. */
const firstLineOf = (ran: ClaudeRun, fallback = t('update.now.exit', { code: ran.exitCode })): string =>
  [ran.stderr, ran.stdout]
    .flatMap(text => text.split(/\r?\n/))
    .map(line => line.trim())
    .find(line => line !== '') ?? fallback

// One update at a time: a second press, or the command while the button's runs, does nothing.
// A module variable for the guard (two presses can land before the atom is read), the atom for the chip.
let isUpdatingNow = false

/** Whether an update runs now: what a session start (a reload, a /clear) puts back in the busy mark. */
export const isUpdateRunning = (): boolean => isUpdatingNow
// Set once an update was installed and the plugins were not reloaded: the strip asks for /reload-plugins
// instead of offering the update again. A module variable: the reload that loads the new code starts it over.
let isAwaitingReload = false

/** Whether an update was installed and waits for /reload-plugins to load it. */
export const isWaitingForReload = (): boolean => isAwaitingReload

/** What an update did, in words, and whether the plugins are to be reloaded now that it is over. */
export type UpdateOutcome = { text: string; shouldReload: boolean }

/**
 * Updates the kit at once: asks GitHub for its latest release, skipping the
 * day's cache (the answer kept for the daily check); with a newer one, updates
 * the marketplace and the plugin through `claude plugin`. Answers what
 * happened and whether to reload: the caller reloads, once this has reset its
 * guard, since a reload may swap this module out before it could.
 */
export async function updateNow($: EngineInterface): Promise<UpdateOutcome> {
  const said = (text: string): UpdateOutcome => ({ text, shouldReload: false })
  if (isUpdatingNow) return said(t('update.now.running'))
  // Installed already and waiting for the reload that loads it: running the steps again would change nothing.
  if (isAwaitingReload) return said(t('update.now.reload'))
  isUpdatingNow = true
  await quietly(update($, updating, () => true))
  try {
    const own = await ownVersion($)
    const latest = await latestRelease($)
    if (latest === undefined) return said(t('update.now.noAnswer'))
    const at = await $.clock.now()
    const record = await $.store.get(UPDATE_KEY).then(recordFrom, () => ({ at: 0 }) as UpdateRecord)
    await quietly($.store.set(UPDATE_KEY, { ...record, at, ...latest }))
    if (own !== undefined && !isNewer(latest.version, own)) {
      await quietly(update($, updateNotice, () => null))

      return said(t('update.now.current', { version: own }))
    }
    const steps: readonly (readonly string[])[] = [
      ['plugin', 'marketplace', 'update', 'agent-team-kit'],
      ['plugin', 'update', 'agent-team@agent-team-kit'],
    ]
    for (const step of steps) {
      const name = `claude ${step.join(' ')}`
      try {
        const ran = await runClaude($, step)
        if (ran.exitCode !== 0) return said(t('update.now.failed', { step: name, reason: firstLineOf(ran) }))
      } catch (error) {
        return said(t('update.now.failed', { step: name, reason: error instanceof Error ? error.message : String(error) }))
      }
    }
    await quietly(update($, updateNotice, () => null))
    const listed = await $.command.list().catch(() => [])
    if (listed.some(c => c.name === 'reload-plugins')) return { text: t('update.now.reloading'), shouldReload: true }
    isAwaitingReload = true

    return said(t('update.now.reload'))
  } finally {
    isUpdatingNow = false
    await quietly(update($, updating, () => false))
  }
}

/**
 * Reloads the plugins after an update, in a dispatch of its own: run from
 * inside a command's hook the engine may refuse it, or the hook wait on it.
 * Refused, the person is told to run /reload-plugins, and the update chip
 * keeps saying so (with no button) until a reload loads the new code.
 */
export function reloadPlugins($: EngineInterface): void {
  $.clock.after(0, () => {
    void $.command.run({ command: 'reload-plugins' }).catch(() => {
      isAwaitingReload = true
      // The flag is no atom: the strip is redrawn so it shows the /reload-plugins hint in place of the button now.
      $.ui.invalidate('ui.render')
      $.ui.toast(t('update.now.reload'), { timeoutMs: 10_000 })
    })
  })
}

/** The pane's "Update now": the outcome in a toast, then the reload; a press while one runs does nothing. */
export async function pressUpdateNow($: EngineInterface): Promise<void> {
  if (isUpdatingNow) return
  const done = await updateNow($)
  $.ui.toast(done.text, { timeoutMs: 10_000 })
  if (done.shouldReload) reloadPlugins($)
}

// ------------------------------------------------------------ a brief's paths

/** The names at the project folder's root, for briefPaths; undefined when the folder cannot be listed. */
export async function rootNamesOf($: EngineInterface, folder: string): Promise<string[] | undefined> {
  if (folder === '') return undefined

  return $.fs.list(folder).then(
    entries => entries.map(entry => entry.name),
    () => undefined,
  )
}

// ------------------------------------------------------------ plugins turned off here

/** A folder's entries, none when it cannot be listed. */
function entriesOf($: EngineInterface, path: string) {
  return $.fs.list(path).catch(() => [])
}

/** The skills a plugin's files hold: each `skills/<folder>/SKILL.md`, by its frontmatter name, else the folder's, with its description. */
async function skillsOnDisk($: EngineInterface, path: string): Promise<{ skills: string[]; about: Record<string, string> }> {
  const folders = (await entriesOf($, `${path}/skills`)).filter(entry => entry.kind === 'dir')
  const skills: string[] = []
  const about: Record<string, string> = {}
  for (const folder of folders) {
    const text = await $.fs.read(`${path}/skills/${folder.name}/SKILL.md`).catch(() => undefined)
    if (text === undefined) continue
    const name = skillNameOf(text) ?? folder.name
    skills.push(name)
    const said = skillDescriptionOf(text)
    if (said !== '') about[name] = said
  }

  return { skills, about }
}

/** The plugins synced from the person's account: one folder per plugin in each bucket, named in its manifest, `name@synced`. */
async function syncedPlugins($: EngineInterface, config: string): Promise<InstalledPlugin[]> {
  const found: InstalledPlugin[] = []
  for (const bucket of await entriesOf($, `${config}/plugins/synced`)) {
    if (bucket.kind !== 'dir' || bucket.name.startsWith('.')) continue
    for (const one of await entriesOf($, `${config}/plugins/synced/${bucket.name}`)) {
      if (one.kind !== 'dir' || one.name.startsWith('.')) continue
      const path = `${config}/plugins/synced/${bucket.name}/${one.name}`
      const name = await $.fs.read(`${path}/.claude-plugin/plugin.json`).then(pluginNameOf, () => undefined)
      // A name that is not a plugin id never reaches `claude plugin enable`, which may run through cmd.exe.
      if (name !== undefined && PLUGIN_ID.test(`${name}@synced`)) found.push({ id: `${name}@synced`, name, path })
    }
  }

  return found
}

/**
 * Reads which installed skill plugins are on and off for this session: the
 * installs listed in `installed_plugins.json` and the synced ones, the skills
 * their files hold, and `enabledPlugins` merged from the user's, the
 * project's and the local settings, with the skills `skillOverrides` (as the
 * engine merges it) hides from the model. Nothing is written.
 */
export async function readPlugins($: EngineInterface): Promise<void> {
  const config = await configDir($)
  if (config === undefined) return
  const root = (await read($, cwd)) || ((await $.session.root().catch(() => '')) ?? '')
  const listed = await $.fs.read(`${config}/plugins/installed_plugins.json`).then(
    text => installedFrom(JSON.parse(text), root),
    () => [],
  )
  const all = [...listed, ...(await syncedPlugins($, config)).filter(p => !listed.some(l => l.id === p.id))]
  const withSkills: (InstalledPlugin & { skills: string[]; about: Record<string, string> })[] = []
  for (const plugin of all) withSkills.push({ ...plugin, ...(await skillsOnDisk($, plugin.path)) })
  const layers: unknown[] = []
  for (const source of ['user', 'project', 'local'] as const) layers.push(await $.settings.read({ source }).catch(() => ({})))
  // skillOverrides as the engine merged it over every source (flag and policy included).
  const merged = (await $.settings.read().catch(() => ({}))) as { skillOverrides?: unknown }
  const session = (await read($, choices)).map(c => c.name)
  await update($, plugins, () => pluginsSeen(withSkills, enabledFrom(layers), session, hiddenSkillsFrom(merged.skillOverrides)))
}

/**
 * The pack tool's `enable`: never enables anything itself. It checks the
 * plugin is installed and raises the pane's card, where the person's press is
 * the OK; the answer tells the model to wait.
 */
export async function requestEnable($: EngineInterface, input: Record<string, unknown>): Promise<{ text: string; isError?: true }> {
  if (!(await read($, plugins)).isRead) await quietly(readPlugins($))
  const seen = await read($, plugins)
  const target = enableTargetOf(input, [...seen.on, ...seen.off.map(p => p.id)])
  if ('error' in target) return { text: target.error, isError: true }
  if (seen.on.includes(target.plugin)) return { text: `${target.plugin} is already on here.` }
  await update($, enableAsks, asks => [
    ...asks.filter(a => a.plugin !== target.plugin),
    { plugin: target.plugin, scope: target.scope, state: 'asked' as const },
  ])

  return { text: enableAskedText(target.plugin, target.scope) }
}

// One enable at a time: `claude plugin` writes the same settings files.
let isEnabling = false

/** The change that kept the rows busy ended: their "another change is running" messages go. */
async function clearBusy($: EngineInterface): Promise<void> {
  const busy = t('project.local.busy')
  await update($, localPluginErrors, errors => (Object.values(errors).includes(busy) ? Object.fromEntries(Object.entries(errors).filter(([, reason]) => reason !== busy)) : errors))
}

/**
 * Enables a plugin, the person having pressed Enable (on the card, the
 * Inactive pack or a pack): `claude plugin enable` in the project's folder,
 * then a reload of the plugins. A failure stays on the card; success leaves
 * the model a note for the next prompt.
 */
export async function enablePlugin($: EngineInterface, plugin: string, scope: EnableScope): Promise<void> {
  if (isEnabling || !PLUGIN_ID.test(plugin) || (scope !== 'local' && scope !== 'user')) return
  isEnabling = true
  const mark = (state: EnableAsk['state'], error?: string) =>
    update($, enableAsks, asks => [
      ...asks.filter(a => a.plugin !== plugin),
      { plugin, scope, state, ...(error === undefined ? {} : { error }) },
    ])
  try {
    await mark('running')
    const root = (await read($, cwd)) || undefined
    let ran: ClaudeRun
    try {
      ran = await runClaude($, ['plugin', 'enable', plugin, '--scope', scope], root)
    } catch (error) {
      await mark('failed', error instanceof Error ? error.message : String(error))

      return
    }
    if (ran.exitCode !== 0) {
      await mark('failed', firstLineOf(ran, t('enable.exit', { code: ran.exitCode })))

      return
    }
    await update($, enableAsks, asks => asks.filter(a => a.plugin !== plugin))
    await update($, enableNotes, notes => [...notes, enabledNote(plugin, scope, true)])
    $.ui.toast(t('enable.done', { plugin, scope }), { timeoutMs: 8000 })
    await quietly(readPlugins($))
    // In a dispatch of its own: the reload may swap this code out. Refused, the person is asked to type it.
    $.clock.after(0, () => {
      void $.command.run({ command: 'reload-plugins' }).catch(async () => {
        const before = enabledNote(plugin, scope, true)
        await quietly(update($, enableNotes, notes => notes.map(n => (n === before ? enabledNote(plugin, scope, false) : n))))
        $.ui.toast(t('enable.reload', { plugin }), { timeoutMs: 10_000 })
      })
    })
  } finally {
    isEnabling = false
    await quietly(clearBusy($))
  }
}

/** The person's No on the card: the request goes, and the model hears so on the next prompt. */
export async function declineEnable($: EngineInterface, plugin: string): Promise<void> {
  await update($, enableAsks, asks => asks.filter(a => a.plugin !== plugin))
  await update($, enableNotes, notes => [...notes, `The person declined enabling ${plugin}.`])
}

// ------------------------------------------------------------ the Project tab and the project's setup

/** The Project tab's files and folders, each with whether it is there. */
export async function readConfigPaths($: EngineInterface): Promise<void> {
  const config = await configDir($)
  const root = (await read($, cwd)) || ((await $.session.root().catch(() => '')) ?? '')
  const paths: ConfigPath[] = []
  for (const one of configPathsOf(config, root)) paths.push({ ...one, exists: await $.fs.exists(one.path).catch(() => false) })
  if (config !== undefined) {
    // The store's own file is named by the plugin and its marketplace; backups beside it are left out.
    const dir = `${config}/plugins/store`
    for (const entry of await entriesOf($, dir)) {
      if (/^agent-team_.*\.json$/.test(entry.name)) paths.push({ group: 'store', path: `${dir}/${entry.name}`, exists: true })
    }
  }
  await update($, configPaths, () => paths)
  await readProjectLocal($, root)
}

/**
 * The Summary's own-setup block: the plugins this project's settings set, the
 * skills the session has loaded (the engine's summary breakdown, an estimate:
 * no request is made), and whether `CLAUDE.local.md` has a skills table.
 */
async function readProjectLocal($: EngineInterface, root: string): Promise<void> {
  const base = root.replace(/[\\/]+$/, '')
  const projectLayer = await $.settings.read({ source: 'project' }).catch(() => ({}))
  const localLayer = await $.settings.read({ source: 'local' }).catch(() => ({}))
  const raw = await $.session.usage({ breakdown: 'summary' }).then(
    figures => figures.context.breakdown,
    () => undefined,
  )
  // The engine leaves `skills` out when the session lists none.
  const skills = raw === undefined ? undefined : loadedSkillsOf(raw.skills ?? { totalSkills: 0, includedSkills: 0, tokens: 0, skillFrontmatter: [] })
  const isTabled = await $.fs.read(`${base}/CLAUDE.local.md`).then(hasSkillsTable, () => false)
  // Where each origin keeps its skills on disk, for the buttons of a skill loaded more than once; the account's have no folder.
  const config = await configDir($)
  const installed = config === undefined ? [] : await $.fs.read(`${config}/plugins/installed_plugins.json`).then(text => installedFrom(JSON.parse(text), root), () => [])
  const folders: Record<string, string> = {
    project: `${base}/.claude/skills`,
    ...(config === undefined ? {} : { user: `${config}/skills` }),
    ...Object.fromEntries(installed.map(p => [`plugin:${p.name}`, p.path])),
  }
  await update($, projectLocal, () => ({ isRead: true, plugins: scopedPluginsOf(projectLayer, localLayer), skills, hasSkillsTable: isTabled, folders }))
}

/**
 * The Summary's On or Off for a plugin this project's settings set:
 * `claude plugin enable|disable <id> --scope local` in the project's folder,
 * one at a time with the pane's Enable, then a reload of the plugins. A
 * failure stays on the plugin's row, and so does a press that cannot run: an
 * id that is no plugin id, or another change still running. This plugin's own
 * id is never changed: turning it off would unload the pane.
 */
export async function setLocalPlugin($: EngineInterface, id: string, isOn: boolean): Promise<void> {
  if (isOwnPlugin(id)) return
  const refusal = !PLUGIN_ID.test(id) ? t('project.local.invalid') : isEnabling ? t('project.local.busy') : undefined
  if (refusal !== undefined) {
    await update($, localPluginErrors, errors => ({ ...errors, [id]: refusal }))

    return
  }
  isEnabling = true
  try {
    const root = (await read($, cwd)) || undefined
    const ran = await runClaude($, ['plugin', isOn ? 'enable' : 'disable', id, '--scope', 'local'], root).catch(error => ({
      exitCode: -1,
      stdout: '',
      stderr: error instanceof Error ? error.message : String(error),
    }))
    if (ran.exitCode !== 0) {
      const reason = firstLineOf(ran, t('enable.exit', { code: ran.exitCode }))
      await update($, localPluginErrors, errors => ({ ...errors, [id]: reason }))

      return
    }
    await update($, localPluginErrors, errors => {
      const { [id]: _gone, ...rest } = errors

      return rest
    })
    await quietly(readConfigPaths($))
    await quietly(readPlugins($))
    // In a dispatch of its own: the reload may swap this code out. Refused, the person is asked to type it.
    $.clock.after(0, () => {
      void $.command.run({ command: 'reload-plugins' }).catch(() => $.ui.toast(t('enable.reload', { plugin: id }), { timeoutMs: 10_000 }))
    })
  } finally {
    isEnabling = false
    await quietly(clearBusy($))
  }
}

/** "Propose a table": a short prompt asking Claude to propose a skills table for CLAUDE.local.md goes in the box, with the setup's fill rules; it is no setup. */
export async function proposeSkillsTable($: EngineInterface, press?: UiPressArgument): Promise<void> {
  void press
  const outcome = await fillPromptBox($, t('table.prompt'))
  const said =
    outcome.kind === 'filled'
      ? t('table.filled')
      : outcome.kind === 'sent'
        ? t('table.sent')
        : outcome.kind === 'draft'
          ? t('table.draft')
          : outcome.kind === 'unanswered'
            ? t('table.unanswered')
            : t('table.failed', { reason: outcome.reason })
  $.ui.toast(said, { timeoutMs: 6000 })
}

/**
 * "Organize packs" (and `/agent-team packs`): the organizer prompt goes in the
 * box, in the pane's language, to read and send with Enter; a draft is never
 * written over. What happened is said in a toast, and returned for the command.
 */
export async function organizePacks($: EngineInterface, press?: UiPressArgument): Promise<string> {
  void press
  const outcome = await fillPromptBox($, organizePrompt(lang))
  const said =
    outcome.kind === 'filled'
      ? t('organize.filled')
      : outcome.kind === 'sent'
        ? t('organize.sent')
        : outcome.kind === 'draft'
          ? t('organize.draft')
          : outcome.kind === 'unanswered'
            ? t('organize.unanswered')
            : t('organize.failed', { reason: outcome.reason })
  $.ui.toast(said, { timeoutMs: 6000 })

  return said
}

/** SHA-256 of a text, in hex. */
async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))

  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('')
}

/** The project's root manifests that exist, name and content, and the names of its `.sln` files. */
async function projectFiles($: EngineInterface, root: string): Promise<{ name: string; text: string }[]> {
  const base = root.replace(/[\\/]+$/, '')
  const files: { name: string; text: string }[] = []
  for (const name of MANIFESTS) {
    const text = await $.fs.read(`${base}/${name}`).catch(() => undefined)
    // Setup itself may write these: that they exist counts, not what they say.
    if (text !== undefined) files.push({ name, text: (PRESENCE_ONLY as readonly string[]).includes(name) ? '' : text })
  }
  for (const entry of await entriesOf($, base === '' ? '/' : base)) if (entry.kind === 'file' && entry.name.endsWith('.sln')) files.push({ name: entry.name, text: '' })

  return files
}

/** The project's fingerprint: its root manifests that exist, name and content, and the names of its `.sln` files. */
export async function projectFingerprint($: EngineInterface, root: string): Promise<string> {
  return sha256(fingerprintText(await projectFiles($, root)))
}

/** The folder a folder's setup is kept under: its main checkout when the folder is a linked git worktree, unless `worktreeSetup` is `separate`. */
async function setupFolderOf($: EngineInterface, root: string): Promise<string> {
  if ((await read($, worktreeSetup)) === 'separate') return root
  const base = root.replace(/[\\/]+$/, '')
  // A `.git` folder cannot be read as a file: only a worktree's (or a submodule's) pointer file is.
  const gitFile = await $.fs.read(`${base}/.git`).catch(() => undefined)

  return setupRootOf(root, typeof gitFile === 'string' ? gitFile : undefined)
}

/**
 * Reads where this folder's setup stands; the card is raised in a project
 * that is new or changed. Only the pane shows it, and a pane renders only
 * where a surface draws (a -p run draws nothing). A folder that is not a
 * project offers nothing; a linked worktree is asked only while its main
 * checkout was never set up.
 */
export async function checkSetup($: EngineInterface, root: string): Promise<void> {
  // A refusal said for another folder does not show on this one's card.
  await update($, setupError, () => '')
  const base = root.replace(/[\\/]+$/, '')
  const files = await projectFiles($, root)
  const rootNames = (await entriesOf($, base === '' ? '/' : base)).map(entry => entry.name)
  const key = projectKeyOf(await setupFolderOf($, root))
  const record = await $.store.get(SETUP_KEY).then(book => setupBookFrom(book)[key], () => undefined)
  await update($, setupSteps, () => stepsOf(record))
  const isCaseless = (await $.session.info().then(info => info.platform, () => undefined)) === 'windows'
  if (!isProjectRoot(files, rootNames, await read($, projectMarkers), isCaseless)) {
    await update($, setup, () => ({ kind: 'outside' as const }))
    await update($, setupCard, () => false)

    return
  }
  const fingerprint = await sha256(fingerprintText(files))
  const state = await offered($, setupStateIn(fingerprint, record, key !== projectKeyOf(root)), record)
  await update($, setup, () => state)
  await update($, setupCard, () => isOffered(state))
}

/** A state with whether the card is offered: "Never here" in this project's record, or the `setupOffer` option off. */
async function offered($: EngineInterface, state: SetupState, record: SetupRecord | undefined): Promise<SetupState> {
  if (!('fingerprint' in state)) return state
  const isOff = record?.never === true ? 'here' : (await read($, setupOffer)) ? undefined : 'everywhere'
  const { isOff: _was, ...plain } = state

  return isOff === undefined ? plain : { ...plain, isOff }
}

/** Whether a state raises the card and the tab's mark: new or changed, and offered. */
const isOffered = (state: SetupState): boolean => (state.kind === 'new' || state.kind === 'changed') && state.isOff === undefined

/** The `setupOffer` option, as the start reads it: off, no project is offered the card. */
export async function setSetupOffer($: EngineInterface, isOn: boolean): Promise<void> {
  await update($, setupOffer, () => isOn)
}

/** The `worktreeSetup` and `projectMarkers` options, as the start reads them, before it checks the setup. */
export async function setSetupFolders($: EngineInterface, worktreeOption: unknown, markersOption: unknown): Promise<void> {
  await update($, worktreeSetup, () => worktreeSetupOf(worktreeOption))
  await update($, projectMarkers, () => projectMarkersFrom(markersOption))
}

/** The folder that holds a path, in its own slash style; a root stays itself. */
const parentOf = (path: string): string => {
  const cut = path.replace(/[\\/]+$/, '').replace(/[\\/][^\\/]*$/, '')

  return cut === '' ? '/' : /^[a-z]:$/i.test(cut) ? `${cut}/` : cut
}

/**
 * Opens a file or folder with the system's own opener (no engine call opens a
 * path), at the path a symbolic link leads to, never through a shell. A folder
 * opens as a folder. A file opens only when both its name and the file a link
 * leads to are text types (opensAsText); anything else is revealed, so nothing
 * is launched. Opening: `explorer.exe` on Windows, whose exit code says
 * nothing; on WSL the path `wslpath -w` gives, in `explorer.exe`, else
 * `wslview`, then `xdg-open`; on macOS a file as text (`open -t`) and a folder
 * or an app revealed in Finder (`open -R`); `xdg-open` on Linux; `xdg-open`,
 * then `open`, where the platform is unknown. Revealing: `explorer.exe
 * /select,` on Windows and WSL, `open -R` on macOS, and elsewhere the opener
 * on the folder that holds it. A failure is a toast with the path opened and
 * its reason.
 */
export async function openPath($: EngineInterface, path: string, options: { isReveal?: boolean } = {}): Promise<void> {
  const platform = await $.session.info().then(info => info.platform, () => undefined)
  const found = await $.fs.stat(path, { resolve: true }).catch(() => undefined)
  const resolved = found?.realPath ?? path
  // A look the rules refuse answers with no `realPath` (and a plain file, so asked, always has one): unknown is revealed.
  const isRevealing = options.isReveal === true || (found?.kind !== 'dir' && (found?.realPath === undefined || !opensAsText(path, found.realPath)))
  const isKnown = platform !== undefined && platform !== 'unknown'
  const isWindows = platform === 'windows' || (!isKnown && /^[a-z]:[\\/]/i.test(resolved))
  // Explorer selects the item in its folder, and so does Finder; elsewhere the folder that holds it is opened.
  const isSelecting = isRevealing && (isWindows || platform === 'wsl' || platform === 'macos')
  const isParent = isRevealing && !isSelecting
  const real = isParent ? parentOf(resolved) : resolved
  const stat = isParent ? { kind: 'dir' as const } : found
  const run = (argv: string[]) => $.process.run(argv, { timeoutMs: 10_000 }).catch(error => ({ exitCode: -1, stdout: '', stderr: String(error) }))
  /** Tries each opener in turn; the last one's failure is the reason. */
  const firstOf = async (argvs: string[][]): Promise<void> => {
    let failure = ''
    for (const argv of argvs) {
      const ran = await run(argv)
      if (ran.exitCode === 0) return
      failure = ran.stderr.trim() || `${argv[0]}: exit ${ran.exitCode}`
    }
    throw new Error(failure)
  }
  try {
    // `/select,` and the path as two arguments: Explorer misreads `/select,` and a quoted path in one.
    const explorer = (windowsPath: string): string[] => (isSelecting ? ['explorer.exe', '/select,', windowsPath] : ['explorer.exe', windowsPath])
    if (isWindows) {
      // explorer exits 1 even when it opened the path: the exit code is ignored.
      await $.process.run(explorer(real.replace(/\//g, '\\')), { timeoutMs: 10_000 })

      return
    }
    if (platform === 'wsl') {
      const converted = await run(['wslpath', '-w', real])
      const windowsPath = converted.exitCode === 0 ? converted.stdout.trim() : ''
      if (windowsPath !== '') {
        await $.process.run(explorer(windowsPath), { timeoutMs: 10_000 })

        return
      }
      // without wslpath, what is not opened is revealed by its folder
      const target = isSelecting ? parentOf(real) : real
      await firstOf([['wslview', target], ['xdg-open', target]])

      return
    }
    if (platform === 'macos') {
      // `open` on an app (or anything inside a folder named one) would launch it: a folder or an app is only revealed.
      const isRevealed = isRevealing || stat?.kind === 'dir' || /\.app\/?$/i.test(real)
      await firstOf([['open', isRevealed ? '-R' : '-t', real]])

      return
    }
    // `open` on an app launches it: where the platform is unknown, an app is left to `xdg-open`.
    await firstOf(platform === 'linux' || /\.app\/?$/i.test(real) ? [['xdg-open', real]] : [['xdg-open', real], ['open', real]])
  } catch (error) {
    $.ui.toast(t('open.failed', { path: real, reason: error instanceof Error ? error.message : String(error) }))
  }
}

/**
 * Opens the pane, unless the person hid it with /agent-team or closed it with
 * its close mark in this session. The desktop app may start a session before
 * any surface is attached, where an unasked open waits undrawn, so the attach
 * asks again with this same call.
 */
export async function openPane($: EngineInterface): Promise<void> {
  const isHidden = await $.store.get(OPEN_KEY).then(
    v => v === false,
    () => false,
  )
  if (isHidden || (await read($, paneClosed))) return
  await $.ui.open({ id: PANE, title: branding.title })
}

/** Whether the person closed the pane themselves this session (its close mark or key). */
export async function isPaneClosed($: EngineInterface): Promise<boolean> {
  return read($, paneClosed)
}

/** Keeps whether the person closed the pane themselves (its close mark or key), for this session only; /agent-team opening it clears it. */
export async function notePaneClosed($: EngineInterface, isClosed: boolean): Promise<void> {
  await update($, paneClosed, () => isClosed)
}

/**
 * Writes this project's setup record, over what the store holds now. A linked
 * worktree writes its main checkout's record with main's own fingerprint, and
 * keeps the one of a main already set up: its branch's manifests would make
 * main read changed.
 */
async function recordSetup($: EngineInterface, change: (record: SetupRecord | undefined, fingerprint: string, at: number) => SetupRecord): Promise<SetupState> {
  const root = (await read($, cwd)) || ((await $.session.root().catch(() => '')) ?? '')
  const own = await projectFingerprint($, root)
  const at = await $.clock.now()
  const main = await setupFolderOf($, root)
  const key = projectKeyOf(main)
  const isWorktree = key !== projectKeyOf(root)
  const mains = isWorktree ? await projectFingerprint($, main) : own
  const changed = (book: Record<string, SetupRecord>): { record: SetupRecord; fingerprint: string } => {
    const kept = book[key]?.fingerprint ?? ''
    const fingerprint = isWorktree && kept !== '' ? kept : mains

    return { record: change(book[key], fingerprint, at), fingerprint }
  }
  // By compare-and-set: a read that fails writes nothing over the other projects' setups, and this session keeps its own.
  const written = await casStore($, SETUP_KEY, value => {
    const book = setupBookFrom(value)
    const result = changed(book)

    return { value: { ...book, [key]: result.record }, result }
  })
  const { record, fingerprint } = written?.result ?? changed({})
  await update($, setupSteps, () => stepsOf(record))
  // A folder that is not a project stays outside, whatever its record says.
  if ((await read($, setup)).kind === 'outside') return { kind: 'outside' }

  return offered($, setupStateIn(own, record, isWorktree), record)
}

/** A record kept as set up at `fingerprint`: the person's choices stay, a "Not now" goes. */
const doneRecord = (record: SetupRecord | undefined, fingerprint: string, at: number): SetupRecord => {
  const { dismissedFingerprint: _gone, ...kept } = record ?? { fingerprint, at }

  return { ...kept, fingerprint, at }
}

/**
 * The closing /goal: the evaluator reads only the conversation and cannot run anything, so the condition
 * asks for the checks' own output (with its counts) to be shown in it, or for a stated blocker.
 */
export const GOAL_TEXT =
  "/goal The project's checks (the commands in the Checks section of CLAUDE.local.md, or its test and build commands) ran after the last edit of this task, and their own output, with the pass and fail counts, is shown in this conversation; or a blocker is stated."

/** Puts the closing /goal in the prompt box, to edit or send with Enter. A draft in the box is never written over. */
export async function fillGoal($: EngineInterface): Promise<void> {
  const outcome = await fillPromptBox($, GOAL_TEXT)
  if (outcome.kind === 'filled' || outcome.kind === 'sent') $.ui.toast(t('goal.filled'), { timeoutMs: 6000 })
  else if (outcome.kind === 'draft') $.ui.toast(t('goal.draft'), { timeoutMs: 6000 })
  else if (outcome.kind === 'failed') $.ui.toast(t('goal.failed', { reason: outcome.reason }), { timeoutMs: 6000 })
}

/** What a fill of the prompt box came to: filled (or already there), a draft in the way, no answer, sent as the person's where no box exists, or failed. */
type FillOutcome = { kind: 'filled' } | { kind: 'draft' } | { kind: 'unanswered' } | { kind: 'sent' } | { kind: 'failed'; reason: string }

/**
 * Puts a text in the person's prompt box, to send with Enter; only where no
 * box exists (`no_composer`) is it sent as theirs. A draft the person typed is
 * never written over; the same text already there counts as filled.
 */
async function fillPromptBox($: EngineInterface, text: string): Promise<FillOutcome> {
  try {
    const draft = await $.prompt.read().catch(() => ({ text: '' }))
    const collapsed = (one: string): string => one.replace(/\s+/g, ' ').trim()
    if (collapsed(draft.text) === collapsed(text)) return { kind: 'filled' }
    if (draft.text.trim() !== '') return { kind: 'draft' }
    // Added after what the box holds, never over it: under an SDK host (the desktop app) the draft always reads empty,
    // so a draft may be there unseen and the text goes past a blank line. Only the terminal's REPL box reads true.
    const isDraftSeen = await $.session.surfaces().then(
      surfaces => surfaces.includes('terminal'),
      () => false,
    )
    const filled = await $.prompt.fill({ text: isDraftSeen ? text : `\n\n${text}`, mode: 'append' })
    if (filled.isFilled) return { kind: 'filled' }
    // Nothing answered: the text may have landed.
    if (filled.refusal === 'unanswered') return { kind: 'unanswered' }
    if (filled.refusal !== 'no_composer') return { kind: 'failed', reason: t('setup.noBox') }
    await $.prompt.submit({ text, asUser: true })

    return { kind: 'sent' }
  } catch (error) {
    return { kind: 'failed', reason: error instanceof Error ? error.message : String(error) }
  }
}

/** The setup prompt of this project's chosen steps, in the pane's language. */
async function chosenSetupPrompt($: EngineInterface): Promise<string> {
  return setupPrompt(lang, await read($, setupSteps))
}

/** "Set up" (on the card, or "Set up again" in the Summary): opens the step list there; nothing is filled yet. */
export async function openSetupSteps($: EngineInterface, where: 'card' | 'summary'): Promise<void> {
  await update($, setupError, () => '')
  await update($, setupStepsAt, () => where)
}

/** "Back": closes the step list. */
export async function closeSetupSteps($: EngineInterface): Promise<void> {
  await update($, setupStepsAt, () => '')
}

/** Turns one step of the setup prompt on or off; the choice is kept in this project's setup record. */
export async function toggleSetupStep($: EngineInterface, step: SetupStep): Promise<void> {
  const now = await read($, setupSteps)
  const steps = now.includes(step) ? now.filter(one => one !== step) : SETUP_STEPS.filter(one => one === step || now.includes(one))
  await update($, setupSteps, () => steps)
  const state = await recordSetup($, (record, _, at) => ({ ...(record ?? { fingerprint: '', at }), steps }))
  await update($, setup, () => state)
}

/** "Copy prompt": the setup prompt of the chosen steps goes to the clipboard; nothing is kept until it reaches the conversation. */
export async function copySetupPrompt($: EngineInterface, press: UiPressArgument): Promise<void> {
  await copyText($, await chosenSetupPrompt($), press)
}

/**
 * "Fill": the setup prompt of the chosen steps goes into the person's prompt
 * box, to send with Enter; only where no box exists (`no_composer`) is it sent
 * as theirs. The fingerprint is kept when the prompt reaches the conversation
 * (`noteSetupPrompt`), not here. A box that cannot take it now (a dialog, no
 * answer) keeps the card and says why; so does a box that holds a draft.
 * While a fill waits unsent the step list offers "Fill again" instead
 * (`isAgain`): where the draft reads empty (the desktop app), a plain second
 * Fill would add a copy unasked.
 */
export async function runSetup($: EngineInterface, isAgain = false): Promise<void> {
  if (!isAgain && (await read($, setupFilled))) return
  await update($, setupCard, () => false)
  await update($, setupError, () => '')
  const outcome = await fillPromptBox($, await chosenSetupPrompt($))
  // The person may edit it before sending: what they send then still counts, by its first line.
  if (outcome.kind === 'filled' || outcome.kind === 'unanswered') await update($, setupFilled, () => true)
  if (outcome.kind === 'filled' || outcome.kind === 'sent') {
    await update($, setupStepsAt, () => '')
    $.ui.toast(t(outcome.kind === 'filled' ? 'setup.filled' : 'setup.sent'), { timeoutMs: 6000 })

    return
  }
  if (outcome.kind === 'draft') $.ui.toast(t('setup.draft'), { timeoutMs: 6000 })
  const error = outcome.kind === 'draft' ? t('setup.draft') : outcome.kind === 'unanswered' ? t('setup.unanswered') : t('setup.failed', { reason: outcome.reason })
  await update($, setupError, () => error)
  const now = await read($, setup)
  await update($, setupCard, () => isOffered(now))
}

/** "Never here": this project is not offered the card again, in any session, until the Summary turns the offer back on. */
export async function neverSetup($: EngineInterface): Promise<void> {
  await update($, setupCard, () => false)
  await update($, setupStepsAt, () => '')
  const state = await recordSetup($, (record, _, at) => ({ ...(record ?? { fingerprint: '', at }), never: true }))
  await update($, setup, () => state)
}

/** The Summary's "Turn on": the card is offered here again. */
export async function offerSetupAgain($: EngineInterface): Promise<void> {
  const state = await recordSetup($, (record, _, at) => {
    const { never: _gone, ...kept } = record ?? { fingerprint: '', at }

    return kept
  })
  await update($, setup, () => state)
  await update($, setupCard, () => isOffered(state))
}

/** "Mark as set up": the project's current fingerprint is kept as done, with no prompt. */
export async function markSetUp($: EngineInterface): Promise<void> {
  await update($, setupCard, () => false)
  await update($, setupStepsAt, () => '')
  const state = await recordSetup($, doneRecord)
  await update($, setup, () => state)
}

/**
 * The setup prompt reached the conversation (the person pressed Enter, or it
 * was sent): this project's setup is kept as done. While "Set up" has a fill
 * waiting, a prompt with the setup prompt's first line on any of its lines
 * counts too: the person may have edited the rest, and the fill may follow a
 * draft the box held.
 */
export async function noteSetupPrompt($: EngineInterface, text: string): Promise<void> {
  const same = (a: string, b: string): boolean => a.replace(/\s+/g, ' ').trim() === b.replace(/\s+/g, ' ').trim()
  const firstLine = (one: string): string => one.trim().split(/\r?\n/)[0] ?? ''
  const steps = await read($, setupSteps)
  const isExact = same(text, setupPrompt('en', steps)) || same(text, setupPrompt('es', steps))
  // After a fill, the prompt may follow a draft the box held: any line of it may be the setup prompt's first.
  const heads = [firstLine(setupPrompt('en', steps)), firstLine(setupPrompt('es', steps))]
  const isEdited = (await read($, setupFilled)) && text.split(/\r?\n/).some(line => heads.some(head => same(line, head)))
  if (!isExact && !isEdited) return
  await update($, setupFilled, () => false)
  await update($, setupCard, () => false)
  await update($, setupStepsAt, () => '')
  const state = await recordSetup($, doneRecord)
  await update($, setup, () => state)
}

/** Remembers, per skill, whether its file runs it in a fork (it acts each time) or only adds instructions. */
export async function noteSkillKind($: EngineInterface, skill: string, frontmatter: Record<string, unknown>, hasProblem: boolean): Promise<void> {
  // A frontmatter that could not be read says nothing: the skill stays unknown, and unknown is never blocked.
  if (hasProblem) return
  const kind: 'fork' | 'inline' = frontmatter.context === 'fork' ? 'fork' : 'inline'
  await update($, skillKinds, kinds => (kinds[skill] === kind ? kinds : { ...kinds, [skill]: kind }))
}

/** "Not now": this fingerprint is not offered again; a later change is. */
export async function dismissSetup($: EngineInterface): Promise<void> {
  await update($, setupCard, () => false)
  const state = await recordSetup($, (record, fingerprint, at) => ({ ...(record ?? { fingerprint: '', at }), dismissedFingerprint: fingerprint }))
  await update($, setup, () => state)
}

// ------------------------------------------------------------ the lead's own context

/**
 * What a new conversation (a start, a /clear, a compaction) tells the main
 * session: the team rules in full when the person's CLAUDE.md lacks them, the
 * choice for each role the person moved, and the rule on rerunning tests.
 */
export async function leadContext($: EngineInterface): Promise<string> {
  const path = await claudeMdPath($)
  const text = path === undefined ? undefined : await $.fs.read(path).catch(() => undefined)
  // Only a block the person slimmed asks the plugin for the rules: no block, `rules off` or an older or edited one get none.
  const lines = [...(hasSlimRules(text) ? [RULES_TEXT, ''] : []), ...choiceLines(await read($, models)), TESTS_RULE]

  return lines.join('\n')
}

/**
 * The folder an agent works in when it is not the session's: the one its call
 * named (`asked`), or the one the engine gave it (a worktree of its own).
 * Undefined for an agent that shares the session's, or one not listed.
 * `isNested`: another agent started it, not Claude.
 */
export async function ownFolderOf($: EngineInterface, id: string, asked: string | undefined, isNested: boolean): Promise<string | undefined> {
  if (asked !== undefined) return asked
  // In a hook an agent caused, `cwd` may answer that agent's own folder: the session's root stands for it.
  const [list, here] = await Promise.all([$.agent.list(), isNested ? $.session.root() : $.session.cwd()])
  const own = list.find(a => a.id === id)?.cwd

  return own === undefined || projectKeyOf(own) === projectKeyOf(here) ? undefined : own
}

/**
 * After a subagent's tool call: the file it edited joins its row, and the lines
 * its result should carry come back (a clash with another running agent's
 * edit). `edit` is the call's path as editPathOf reads it.
 */
export async function agentCallNotes($: EngineInterface, id: string, edit: string | undefined): Promise<string[]> {
  const path = edit === undefined ? undefined : rootPath(edit, await read($, cwd))
  // Set inside the write, which runs over the team as it stands then.
  const made: { lines: string[] } = { lines: [] }
  await update($, team, t => {
    const outcome = afterAgentCall(t, id, path)
    made.lines = outcome.lines

    return outcome.team
  })

  return made.lines
}
