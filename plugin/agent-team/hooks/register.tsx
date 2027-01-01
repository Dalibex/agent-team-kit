import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'
import type { AgentRow, MainLoop } from '../types'
import { ciPollMs } from './github'
import { isMeasuring, noteCheck, noteUse, readLedger, readMeasuring, readReviewDiff, readRoleRows, reviewBriefLines, usesOf, writeLedger } from './actions'
import type { ReviewDiff } from './actions'
import { ledgerLine, ledgerSummary, MEASURE_KEY } from './state'
import { agentCallNotes, checkRules, checkVersion, noteVersion, ownFolderOf, zonesFor, checkSetup, noteSkillKind, leadContext, readConfigPaths, readPlugins, requestEnable, adopt, afterShell, announce, announceShell, changeRules, checkForUpdate, checkReviewSize, chime, closeShell, contextPercentNow, ensureChoices, forgetContext, loadPacks, casStore, followProject, projectAt, loadChoices, loadProject, onNotice, onTaskStop, quietly, isUpdateRunning, readTails, reconcile, refreshGit, reloadPlugins, refreshStatus, runPackTool, runTracked, scheduleGit, takeUsage, updateNow, writeRuns } from './actions'
import { beginLanguage, settleLanguage, t } from './i18n'
import { branding, brandingOf, nameOf, seconds, setBranding } from './look'
import { UPDATE_MS } from './update'
import { renderPane } from './pane'
import { AGENT_PATHS_MAX, briefPaths, fullPathsIn, pathsFrom, handoffLines, NO_KINDS, isAnswering, isOverCost, NO_PLUGINS, hiddenSkillsNote, offPluginsNote, offSkillsNote, skillLoadedText, costNote, addRun, apiErrorText, bareReportNote, chosenFor, COMMAND, compactNotes, contextNote, packContext, editSkillsNote, skillContext, textHash, toolKindOf, isShellWrite, withLoaded, LOADED_KEY, loadedBookFrom, withLoadedBook, USAGE_SHAPE, isBareReport, PACK_TOOL_SPEC, roundNote, teamRowAddressed, DEFAULT_MODELS, DELEGATION_KEY, MODELS_KEY, modelsFrom, detailOf, editPathOf, isMissedRound, isTeamBrief, TEAM_TYPES, withRead, spawnWarning, teamContext, whereOf, withTeamDelegation, EMPTY, endRow, FIRST_TAB, GIT_LOCAL_MS, GIT_SHAPE, IDLE_MAIN, isAlive, LOG_LINES, LONG_MS, needsTail, NO_CHOICES, NO_IDS, NO_PACKS, NO_SLOTS, OPEN_KEY, PANE, PERSON_ORIGINS, namesPicked, pickedSkills, readPathOf, RECONCILE_MS, roleOf, runsEntry, teamRows, markOf, NO_LOGGED, MOTION_KEY, DEFAULT_REST_MIN, REST_KEY, restFrom, NOTIFY_KEY, plusTokens, questionsOf, SOUND_KEY, workedOf, shellOf, shellSound, SLOTS_KEY, withSkill, slotsFrom, soundFor, statusOfTurn, stopLeftovers, TAB_KEY, tabFrom, TAIL_MS, TEAM_SHAPE, tokensOf, withoutOldQuestions, withoutQuestions, withRows, withShell } from './state'
import { NO_GIT } from './github'
import { COMPACT_KEY, NO_COMPACT, NO_STATS, STATS_SHAPE } from './stats'
import { forgetLimit } from './actions'
import { organizePacks, refreshPicks } from './actions'
import { noteCompaction, noteCoordination, noteTeamRun, noteTool, noteTurnEnd, noteTurnStart, NO_USAGE, refreshContext, USAGE_TOOL_SPEC, usageToolText } from './usage'
import { noteHandoverSaved } from './actions'
import { rootNamesOf } from './actions'
import { armEdge } from './actions'
import { noteSetupPrompt } from './actions'
import { isPaneClosed, notePaneClosed, openPane, requestPackDelete, setSetupFolders, setSetupOffer } from './actions'
import { stampTool } from './state'
import { NO_PENDING } from './state'
import { autoCompact, dropRedProposal, noteMeasured, noteTypedPrompt, propose, takeHandover, writeHandover } from './actions'
import { compactInstructions, HANDOVER_SAVED, HANDOVER_TOOL_SPEC, handoverInputOf, NO_PROPOSAL } from './state'
import { FIRST_SUB_TABS, isFixRound, isNewStep, SUB_TABS_KEY, subTabsFrom } from './state'
import { GIT_WRITE_DENY, isGitWrite, isProtectedPath, isTestPath, PROTECTED_DENY, shellOutputOf } from './state'

// The state this module reads or writes; refs written here, starts and shapes from state.ts.
const team = atom({ plugin: 'agent-team', key: 'team' } as const, EMPTY, { shape: TEAM_SHAPE })
const now = atom({ plugin: 'agent-team', key: 'now' } as const, 0)
const git = atom({ plugin: 'agent-team', key: 'git' } as const, NO_GIT, { shape: GIT_SHAPE })
const tab = atom({ plugin: 'agent-team', key: 'tab' } as const, FIRST_TAB)
const subTabs = atom({ plugin: 'agent-team', key: 'subTabs' } as const, FIRST_SUB_TABS)
const slots = atom({ plugin: 'agent-team', key: 'slots' } as const, NO_SLOTS)
const armed = atom({ plugin: 'agent-team', key: 'armed' } as const, NO_IDS)
const packs = atom({ plugin: 'agent-team', key: 'packs' } as const, NO_PACKS)
const armedPacks = atom({ plugin: 'agent-team', key: 'armedPacks' } as const, NO_IDS)
const project = atom({ plugin: 'agent-team', key: 'project' } as const, '')
const cwd = atom({ plugin: 'agent-team', key: 'cwd' } as const, '')
const choices = atom({ plugin: 'agent-team', key: 'choices' } as const, NO_CHOICES)
const delegation = atom({ plugin: 'agent-team', key: 'delegation' } as const, true)
const logged = atom({ plugin: 'agent-team', key: 'logged' } as const, NO_LOGGED)
const models = atom({ plugin: 'agent-team', key: 'models' } as const, DEFAULT_MODELS)
const soundOn = atom({ plugin: 'agent-team', key: 'soundOn' } as const, true)
const notifyOn = atom({ plugin: 'agent-team', key: 'notifyOn' } as const, true)
const motionOn = atom({ plugin: 'agent-team', key: 'motionOn' } as const, true)
const restAfter = atom({ plugin: 'agent-team', key: 'restAfter' } as const, DEFAULT_REST_MIN)
const measureOn = atom({ plugin: 'agent-team', key: 'measureOn' } as const, false)
const updating = atom({ plugin: 'agent-team', key: 'updating' } as const, false)
const usage = atom({ plugin: 'agent-team', key: 'usage' } as const, NO_USAGE, { shape: USAGE_SHAPE })
const packsSent = atom({ plugin: 'agent-team', key: 'packsSent' } as const, '')
const plugins = atom({ plugin: 'agent-team', key: 'plugins' } as const, NO_PLUGINS)
const enableNotes = atom({ plugin: 'agent-team', key: 'enableNotes' } as const, NO_IDS)
const offSent = atom({ plugin: 'agent-team', key: 'offSent' } as const, '')
const loadSent = atom({ plugin: 'agent-team', key: 'loadSent' } as const, '')
const skillKinds = atom({ plugin: 'agent-team', key: 'skillKinds' } as const, NO_KINDS)
const stats = atom({ plugin: 'agent-team', key: 'stats' } as const, NO_STATS, { shape: STATS_SHAPE })
const compact = atom({ plugin: 'agent-team', key: 'compact' } as const, NO_COMPACT)
const proposal = atom({ plugin: 'agent-team', key: 'proposal' } as const, NO_PROPOSAL)
const handoverPending = atom({ plugin: 'agent-team', key: 'handoverPending' } as const, NO_PENDING)

/** A tool's result with the kit's notes added: the one place those notes are counted as coordination. */
async function withNotes<R extends { context?: readonly string[] }>($: EngineInterface, ran: R, lines: readonly string[]): Promise<R> {
  if (lines.length === 0) return ran
  await quietly(noteCoordination($, lines))

  return { ...ran, context: [...(ran.context ?? []), ...lines] }
}

/** Reads the context breakdown again when the usage tab is the one shown: a hidden tab reads it when it opens. */
const refreshIfShown = ($: EngineInterface): Promise<void> =>
  quietly(
    (async () => {
      if ((await read($, tab)) === 'usage') await refreshContext($)
    })(),
  )

/**
 * The log writes, one after the other: the file has no append, so two writes must not read it at once.
 * A reload in the middle of a write can run an old and a new link at once, and one entry may repeat: rare, and accepted.
 */
let logChain: Promise<void> = Promise.resolve()

/**
 * What the team did since the last write goes to the session's log file: written from the pane's own state,
 * no model involved. It never fails or holds anything back; calls queue, each reading the mark the one before left.
 * `sessionId` absent is asked of the engine.
 */
function logRuns($: EngineInterface, language: Parameters<typeof settleLanguage>[1], sessionId: string | undefined, isEnd: boolean, remainingMs?: () => number): Promise<void> {
  const run = logChain.then(() =>
    quietly(
      (async () => {
        await settleLanguage($, language)
        const squad = await read($, team)
        if (teamRows(squad.agents).length === 0) return
        const where = whereOf(undefined, await read($, cwd), await read($, git))
        const at = await $.clock.now()
        const since = await read($, logged)
        const entry = runsEntry(squad, where, at, since, isEnd, await read($, stats))
        if (entry === '') return
        const id = sessionId ?? (await $.session.id().catch(() => ''))
        // Only what reached the log counts as logged: a skipped entry is tried again at a later end of
        // this process (a /clear, a resume); on a real exit it is lost. The budget is read just before the write.
        const path = await writeRuns($, entry, at, id, remainingMs, since.file)
        if (path === undefined) return
        // A row left out for still running is not logged: its own end, or the session's, writes it.
        const mark = markOf(squad)
        const waiting = new Set(isEnd ? [] : squad.agents.filter(a => a.status === 'running').map(a => a.id))
        await update($, logged, () => ({
          ...mark,
          rows: Object.fromEntries(Object.entries(mark.rows).filter(([key]) => !waiting.has(key))),
          file: { sessionId: id, path },
        }))
      })(),
    ),
  )
  logChain = run

  return run
}

/**
 * The trial ledger's line for the session ending, while measuring is on: queued behind the log writes, as both
 * share the end's budget. Written with or without the team, so a session without it is the control case.
 */
function logLedger($: EngineInterface, sessionId: string | undefined, remainingMs: () => number): Promise<void> {
  const run = logChain.then(() =>
    quietly(
      (async () => {
        if (!(await isMeasuring($))) return
        const counted = await read($, stats)
        const squad = await read($, team)
        const uses = await usesOf($)
        // A session with no turn, no tokens, no agent and nothing used (an old one reopened and closed) has nothing to measure.
        const isEmpty = counted.turns === 0 && Object.keys(counted.byModel ?? {}).length === 0 && squad.agents.length === 0 && Object.keys(uses).length === 0
        if (isEmpty) return
        const where = whereOf(undefined, await read($, cwd), await read($, git))
        const at = await $.clock.now()
        const id = sessionId ?? (await $.session.id().catch(() => ''))
        await writeLedger($, ledgerLine(squad, where, at, id, counted, uses), remainingMs)
      })(),
    ),
  )
  logChain = run

  return run
}

// What the prompts carried once per conversation (the picked skills, the packs, the plugins that are off), forgotten
// when the conversation no longer holds it: the next prompt carries it again.
const forgetSent = async ($: EngineInterface): Promise<void> => {
  await quietly(update($, packsSent, () => ''))
  await quietly(update($, offSent, () => ''))
  await quietly(update($, loadSent, () => ''))
}

// The kit's tools, each behind ToolSearch, so none costs a prompt until used: the packs the model can list and edit,
// the handover for the next conversation, the plan's usage.
const declareTools = async ($: EngineInterface): Promise<void> => {
  for (const spec of [PACK_TOOL_SPEC, HANDOVER_TOOL_SPEC, USAGE_TOOL_SPEC]) await quietly($.tool.register(spec))
}

/** The session id a classic hook event names, when it names one. */
const sessionIdOf = (e: unknown): string | undefined => {
  const id = (e as { session_id?: unknown }).session_id

  return typeof id === 'string' && id !== '' ? id : undefined
}

// The skills the main conversation loaded, written under its session id and read back when it is resumed. The book's
// writes go one after another: two loads in a row each read what the last one wrote.
let loadedChain: Promise<void> = Promise.resolve()
const keepLoaded = ($: EngineInterface, sessionId?: string): Promise<void> => {
  const run = loadedChain.then(() =>
    quietly(
      (async () => {
        const id = sessionId ?? (await $.session.id().catch(() => ''))
        if (id === '') return
        const skills = (await read($, team)).loaded ?? []
        const at = await $.clock.now()
        // By compare-and-set: another window's conversations are kept, and a read that fails writes nothing over them.
        await casStore($, LOADED_KEY, value => ({ value: withLoadedBook(loadedBookFrom(value), id, skills, at), result: undefined }))
      })(),
    ),
  )
  loadedChain = run

  return run
}

const keptLoaded = async ($: EngineInterface, sessionId?: string): Promise<string[] | undefined> => {
  const id = sessionId ?? (await $.session.id().catch(() => ''))
  if (id === '') return undefined
  const skills = loadedBookFrom(await $.store.get(LOADED_KEY).catch(() => undefined))[id]?.skills

  return skills === undefined || skills.length === 0 ? undefined : skills
}

export const register: Register = (on, options) => {
  // Whether this session's first main turn declared the tools again: the desktop app can drop the last of several
  // registered in a row at session start (seen 2026-12-11, three of four kept), while the same calls later all land.
  let toolsRedeclared = false
  setBranding(brandingOf(options.teamName))
  // An explicit `language` is known now; `auto` waits for the first hook that has the engine to read the environment with.
  beginLanguage(options.language)
  // Notification rows already checked against the shells: the transcript
  // redraws them often, and each check would be a no-op state pass.
  const checkedRows = new Set<string>()

  on('session.start', async ($, e, next) => {
    await settleLanguage($, options.language, true)
    await readMeasuring($)
    // Measuring turned on in the Usage tab stays on across sessions, read before the status line says so.
    const storedMeasure = await $.store.get(MEASURE_KEY).then(v => v === true, () => false)
    await quietly(update($, measureOn, () => storedMeasure))
    await quietly(refreshStatus($))
    await $.command.register({
      name: COMMAND,
      description: t('command.description'),
      argumentHint: '[rules [off | slim [yes]] | update | ledger | packs]',
    })
    await declareTools($)
    toolsRedeclared = false
    // Open unless the person hid it with /agent-team, a choice kept across sessions.
    const wasHidden = await $.store.get(OPEN_KEY).then(
      v => v === false,
      () => false,
    )
    // When the session opened: an idle Claude's loops and the header's epoch are timed from it, before the pane's first frame.
    const openedAt = await $.clock.now()
    await quietly(update($, team, t => ({ ...t, main: { ...t.main, openedAt } })))
    // The figures' rest as the person left it, read before the first edge is timed: the rest is one of its edges.
    const storedRest = await $.store.get(REST_KEY).then(restFrom, () => DEFAULT_REST_MIN)
    await quietly(update($, restAfter, () => storedRest))
    // The drawing's next edge is timed now, not at the ticker's first second: a reload or a resume may be close to one.
    await quietly(armEdge($))
    // Opened straight away, before the agent list is read, so the first frame already holds the team; not when the
    // person closed it this session, as a reload of the plugins runs this start again. The open is asked before
    // `adopt` reads the list: through `openPane` it would wait on the store first and land after it.
    const isClosed = await isPaneClosed($).catch(() => false)
    if (!wasHidden && !isClosed) void quietly($.ui.open({ id: PANE, title: branding.title }))
    await quietly(adopt($))
    // The team's models are the person's, the same in every project; a missing or older value reads as the defaults.
    const storedModels = await $.store.get(MODELS_KEY).then(modelsFrom, () => DEFAULT_MODELS)
    await quietly(update($, models, () => storedModels))
    const storedDelegation = await $.store.get(DELEGATION_KEY).then(v => v !== false, () => true)
    await quietly(update($, delegation, () => storedDelegation))
    // Sounds and system notifications stay as the person last left them in the pane: on unless turned off.
    const storedSound = await $.store.get(SOUND_KEY).then(v => v !== false, () => true)
    await quietly(update($, soundOn, () => storedSound))
    const storedNotify = await $.store.get(NOTIFY_KEY).then(v => v !== false, () => true)
    await quietly(update($, notifyOn, () => storedNotify))
    // The animations too. The hooks are not told the viewer's reduce-motion setting (only a Client is), so they start on.
    const storedMotion = await $.store.get(MOTION_KEY).then(v => v !== false, () => true)
    await quietly(update($, motionOn, () => storedMotion))
    // State outlives a reload, and an update's reload may land before its run cleared the busy mark: the mark says
    // what this code runs now. A /clear starts a session in the same process, where an update may still be running.
    await quietly(update($, updating, () => isUpdateRunning()))
    const storedTab = await $.store.get(TAB_KEY).then(tabFrom, () => undefined)
    if (storedTab !== undefined) await quietly(update($, tab, () => storedTab))
    const storedSubTabs = await $.store.get(SUB_TABS_KEY).then(subTabsFrom, () => undefined)
    if (storedSubTabs !== undefined) await quietly(update($, subTabs, () => storedSubTabs))
    // The usage tab, when it is the one shown, has its figures from the start.
    if (storedTab === 'usage') void Promise.all([quietly(refreshContext($)), quietly(readRoleRows($))])
    // The 0.7 slots are kept as they were: they are the loose skills now.
    const storedSlots = await $.store.get(SLOTS_KEY).then(slotsFrom, () => undefined)
    if (storedSlots !== undefined) await quietly(update($, slots, () => storedSlots))
    // Which version runs here, for the windows still on an older one; and whether this is such a window.
    await quietly(noteVersion($))
    // The packs and their groups, and the groups the person folded in the pane.
    await quietly(loadPacks($))
    // The picks are this project's: what was picked here last time, still held by a slot or a pack.
    const folder = await projectAt($, e.cwd).catch(() => e.cwd)
    await quietly(loadProject($, folder))
    // The slots' tooltips describe their skills, and the Project tab's loaded skills: read once the session is up.
    $.clock.after(2000, () => void quietly(loadChoices($).then(() => readPlugins($)).then(() => (storedTab === 'project' ? readConfigPaths($) : undefined))))
    // Where this project's setup stands; the pane offers it when it is new or changed, wherever a pane draws
    // (under the SDK, as in the desktop app, nothing draws yet at the start; a -p run never draws).
    // The setupOffer option off: no project is offered the card; the Summary's "Set up again" still works.
    await quietly(setSetupOffer($, options.setupOffer !== false))
    // How a worktree keeps its setup, and the extra names that make a folder a project.
    await quietly(setSetupFolders($, options.worktreeSetup, options.projectMarkers))
    await quietly(checkSetup($, folder))
    // Team rules an earlier version wrote in CLAUDE.md: the pane offers this one's, a press away.
    await quietly(checkRules($))
    if (storedTab === 'project') void quietly(readConfigPaths($))
    // The figures the status line already has: the pane need not wait for the next turn.
    await quietly($.session.usage().then(figures => takeUsage($, figures)))
    // git and gh are asked off the start's path, once the session is up.
    scheduleGit($, true, 1500)
    // The kit's latest release, asked for off the start's path; the ticker asks again once a day if the session lasts.
    const isCheckingUpdates = options.updateCheck !== false
    $.clock.after(3000, () => void quietly(checkForUpdate($, isCheckingUpdates)))

    // One ticker for the whole session: it only writes while something moves,
    // now and then checks running rows against the engine's own list, reads
    // background jobs' output, and asks GitHub again while CI still runs.
    // It writes once more on the alive-to-idle edge, so the last afterglow is drawn away.
    let checkedAt = 0
    let tailedAt = 0
    let wasAlive = false
    let updatedAt = await $.clock.now()
    let wasMinute = Math.floor((await $.clock.now()) / 60_000)
    // From the start's folder, so a move made while the start was still awaiting is seen too.
    let rootSeen = e.cwd
    $.clock.every(1000, async () => {
      try {
        const t = await read($, team)
        const at = await $.clock.now()
        const alive = isAlive(t, at)
        // ...and as the minute turns, so the header's clock moves at rest too; no other image depends on it
        const minute = Math.floor(at / 60_000)
        if (alive || wasAlive || minute !== wasMinute) await update($, now, () => at)
        wasAlive = alive
        wasMinute = minute
        await quietly(armEdge($))
        // A session that started in a spare folder reaches its project later: follow it, which asks for its setup.
        const root = (await $.session.root().catch(() => '')) ?? ''
        if (root !== '' && root !== rootSeen) {
          rootSeen = root
          await quietly(followProject($))
        }
        if (at - checkedAt >= RECONCILE_MS && t.agents.some(a => a.status === 'running')) {
          checkedAt = at
          await quietly(reconcile($, at))
        }
        if (at - tailedAt >= TAIL_MS && t.shells.some(sh => needsTail(sh, at))) {
          tailedAt = at
          await quietly(readTails($))
        }
        if (isCheckingUpdates && at - updatedAt >= UPDATE_MS) {
          updatedAt = at
          void quietly(checkForUpdate($, true))
        }
        const g = await read($, git)
        // GitHub is asked less often the longer CI stays unchanged, and no more after an hour of it.
        const wait = ciPollMs(g)
        if (g.state === 'ok' && !g.isLoading && wait !== undefined && at - g.remoteAt >= wait) {
          void refreshGit($, true)
        }
      } catch {
        // a missed tick is redrawn by the next one; the interval must live on
      }
    })

    return next(e)
  })

  // The desktop app may start a session before any surface is attached, where the pane's open waits undrawn:
  // a surface joining the roster asks again, unless the person hid the pane.
  on('session.attach', async ($, e, next) => {
    await quietly(openPane($))

    return next(e)
  })

  // The person closing the pane with its close mark or key keeps it closed for the session: an attach does not reopen it.
  on('ui.close', { id: PANE }, async ($, e, next) => {
    if (e.origin.kind === 'person') await quietly(notePaneClosed($, true))

    return next(e)
 }).catch(($, e, next) => next(e))

  // A session that used the team leaves its entries in the session log; the end writes what is still missing.
  on('session.end', async ($, e, next) => {
    if (options.sessionLog !== false) await logRuns($, options.language, e.sessionId, true, () => next.budget.remainingMs)
    // While measuring, one line in the trial ledger, the session log option or not.
    await logLedger($, e.sessionId, () => next.budget.remainingMs)

    // After a /clear nobody waits for answers in the new conversation.
    // ...and the skills it had loaded are gone with the old one.
    if (e.reason === 'clear') await quietly(update($, team, t => ({ ...t, agents: withoutQuestions(t.agents) })))
    // ...and the old topic's reports stay with it: the handoff starts over.
    if (e.reason === 'clear') {
      const at = await $.clock.now()
      await quietly(update($, team, t => ({ ...t, handoffSince: at })))
    }
    // ...and the new session it offered has begun; a resume leaves for another conversation, the offer with it.
    if (e.reason === 'clear' || e.reason === 'resume') {
      await quietly(update($, proposal, () => null))
      await quietly(update($, handoverPending, () => 'none'))
    }
    if (e.reason === 'clear' || e.reason === 'resume') {
      await quietly(update($, team, t => ({ ...t, loaded: undefined })))
      await forgetSent($)
    }

    return next(e)
  }).catch(($, e, next) => next(e))

  // The skills picked in the slots ride along with the person's next prompt,
  // and again once they change or the context is compacted: the model reads
  // which to have loaded, the person's text stays as typed. The line under the drawing shows them.
  on('prompt.submit', async ($, e, next) => {
    await settleLanguage($, options.language)
    // This plugin's own send of the setup prompt (no prompt box) is recorded, though it is not the person's origin.
    const isOwnSend = e.origin.kind === 'plugin' && ((e.origin as { asUser?: boolean }).asUser === true || (e as { asUser?: boolean }).asUser === true)
    // The setup prompt reaching the conversation is what marks the project set up: a prompt dropped beneath
    // (a settings hook's block, a Stop, a host's limit) never reached it.
    const isPersonSend = e.command === undefined && e.isMeta !== true && PERSON_ORIGINS.has(e.origin.kind)
    const mayBeSetup = (isOwnSend && e.command === undefined) || isPersonSend
    const pass = async (forward: typeof e) => {
      const passed = await next(forward)
      if (mayBeSetup && passed.drop === undefined) await quietly(noteSetupPrompt($, e.text))

      return passed
    }
    if (isOwnSend && e.command === undefined) await quietly(followProject($))
    if (!isPersonSend) return pass(e)
    // A prompt the person typed lets the kit compact once more at a turn's end.
    await quietly(noteTypedPrompt($))
    // After `/cd` the picks are the new project's.
    await quietly(followProject($))
    // A team report without command output is said once, on the person's next prompt.
    const bare = (await read($, team)).agents.filter(a => a.bareReport === 'pending')
    if (bare.length > 0) {
      const told = new Set(bare.map(a => a.id))
      await quietly(update($, team, t => ({ ...t, agents: t.agents.map(a => (told.has(a.id) ? { ...a, bareReport: 'told' as const } : a)) })))
    }
    // An agent past the token mark is said once, too.
    // a running agent waits for its end: its rounds and cache share, so the note's cause, are not settled yet
    const heavy = (await read($, team)).agents.filter(a => a.status !== 'running' && isOverCost(a) && a.tokensTold !== true)
    if (heavy.length > 0) {
      const told = new Set(heavy.map(a => a.id))
      await quietly(update($, team, t => ({ ...t, agents: t.agents.map(a => (told.has(a.id) ? { ...a, tokensTold: true as const } : a)) })))
    }
    // Plugins enabled (or declined) since the last prompt.
    const enabled = await read($, enableNotes)
    if (enabled.length > 0) await quietly(update($, enableNotes, () => []))
    const full = contextNote(await contextPercentNow($).catch(() => undefined))
    const notes = [...(full === undefined ? [] : [full]), ...bare.map(bareReportNote), ...heavy.map(costNote), ...enabled]
    // Another window may have changed the packs or this project's picks: a split's carry, a pick made there.
    await quietly(refreshPicks($))
    await quietly(checkVersion($))
    const loose = await read($, armed)
    const packIds = await read($, armedPacks)
    if (loose.length > 0 || packIds.length > 0) {
      // A skill uninstalled since it was put in a slot is left out, the session's list read again when it lacks one.
      await quietly(ensureChoices($, namesPicked(loose, await read($, packs), packIds)))
    }
    const packList = await read($, packs)
    const seen = await read($, plugins)
    const hidden = seen.hidden ?? []
    const picked = pickedSkills(loose, packList, packIds, await read($, choices), hidden)
    // A picked pack's skills whose plugin is off here: named, so the model can offer to enable them;
    // those skillOverrides hides from the model: named, so it can tell the person.
    const packSkills = [...new Set(packList.flatMap(p => (p !== null && packIds.includes(p.id) ? p.skills : [])))]
    const offPicked = packSkills.filter(n => seen.off.some(o => o.skills.includes(n)))
    const hiddenPicked = packSkills.filter(n => hidden.includes(n))
    // The picked skills, the packs' whole text and the plugins that are off are each read once per conversation
    // and again when they change; the prompts between carry none of them: what was said stays in the history.
    const packText = [
      ...(picked.offer.length === 0 ? [] : [packContext(picked.offer)]),
      ...(offPicked.length === 0 ? [] : [offSkillsNote(offPicked)]),
      ...(hiddenPicked.length === 0 ? [] : [hiddenSkillsNote(hiddenPicked)]),
    ].join('\n')
    const hashOf = (text: string): string => (text === '' ? '' : textHash(text))
    const packHash = hashOf(packText)
    const packWas = await read($, packsSent)
    const packLine = packText === '' || packHash === packWas ? [] : [packText]
    const offText = offPluginsNote(seen) ?? ''
    const offHash = hashOf(offText)
    const offWas = await read($, offSent)
    const offLine = offText === '' || offHash === offWas ? [] : [offText]
    const loadText = picked.load.length > 0 ? skillContext(picked.load) : ''
    const loadHash = hashOf(loadText)
    const loadWas = await read($, loadSent)
    const loadLine = loadText === '' || loadHash === loadWas ? [] : [loadText]
    const lines = [...notes, ...loadLine, ...packLine, ...offLine]
    if (lines.length > 0) await quietly(noteCoordination($, lines))
    const passed = await pass(lines.length === 0 ? e : { ...e, context: [...(e.context ?? []), ...lines] })
    // Counted as sent only once the prompt went on: one dropped beneath (a settings hook's block) never reached the model.
    if (passed.drop === undefined) {
      if (packHash !== packWas) await quietly(update($, packsSent, () => packHash))
      // How often the packs' text goes out, for the trial ledger: the base the edit note is weighed against.
      if (packLine.length > 0) await noteUse($, 'packs.offered')
      if (offHash !== offWas) await quietly(update($, offSent, () => offHash))
      if (loadHash !== loadWas) await quietly(update($, loadSent, () => loadHash))
    }

    return passed
  }).catch(($, e, next) => next(e))

  // A rewind or a /branch swaps in a conversation that may end before the prompt that carried the notes: they go again.
  on('session.load', async ($, e, next) => {
    const done = await next(e)
    if (done.skip === undefined) await forgetSent($)

    return done
  }).catch(($, e, next) => next(e))

  // The engine's own measurements: after each main turn, and when a limit
  // window moves a whole point. Pushed, so the pane never polls for them.
  on('session.measure', async ($, e, next) => {
    await settleLanguage($, options.language)
    const before = (await read($, usage)).context?.percent
    await quietly(takeUsage($, e))
    // The first figure after a kit compaction, and red reached from below (a new session offered).
    await quietly(noteMeasured($, before))

    return next(e)
  }).catch(($, e, next) => next(e))

  // A change of the compaction window made through the config (the pane's own runs `/autocompact`, which forgets the
  // limit itself): the context limit is read again.
  on('config.set', { key: COMPACT_KEY }, async ($, e, next) => {
    const done = await next(e)
    if (done.deny === undefined) forgetLimit()

    return done
  }).catch(($, e, next) => next(e))

  // `/autocompact` typed by the person writes the setting without a config.set: the limit is read again unless it
  // answered that it could not save. The pane's own run skips this hook and forgets the limit itself.
  on('command.run', { command: 'autocompact' }, async ($, e, next) => {
    const done = await next(e)
    if (!done.text?.startsWith("Couldn't")) forgetLimit()

    return done
  }).catch(($, e, next) => next(e))

  // The engine's Agent tool advises against delegating unasked; the person
  // asked for a team, so the team's own paragraph takes that one's place,
  // unless they turned it off in the pane (read when a session draws the tool).
  on('tool.describe', { tool: 'Agent' }, async ($, e, next) => {
    await settleLanguage($, options.language)
    const described = await next(e)
    const isOn = await $.store.get(DELEGATION_KEY).then(v => v !== false, () => true)
    if (!isOn) return described
    // The roles' models, from the store: the tool may be described before session.start has read them.
    // What it holds is the pane's too: another window's change shows in this one's Models block.
    const stored = await $.store.get(MODELS_KEY).then(modelsFrom, () => undefined)
    if (stored !== undefined) await quietly(update($, models, () => stored))

    return { ...described, description: withTeamDelegation(described.description, stored ?? DEFAULT_MODELS) }
  }).catch(($, e, next) => next(e))

  on('command.run', { command: COMMAND }, async ($, e) => {
    await settleLanguage($, options.language)
    // `/agent-team rules` and `/agent-team rules off` handle the team rules in CLAUDE.md, `/agent-team update`
    // installs the latest release; bare, the command toggles the pane.
    const words = e.args.trim().toLowerCase().split(/\s+/).filter(word => word !== '')
    if (words.length === 1 && words[0] === 'update') {
      // The plugin is the person's: only a command they typed may update it, not a plugin, a schedule or a notification.
      if (!PERSON_ORIGINS.has(e.origin.kind)) return { text: t('update.now.typed') }

      // The reload runs after this answer, in a dispatch of its own: it may swap this code out.
      const done = await updateNow($)
      if (done.shouldReload) reloadPlugins($)

      return { text: done.text }
    }
    if (words.length === 1 && words[0] === 'ledger') return { text: ledgerSummary((await readLedger($)) ?? '') }
    // The organizer only fills the prompt box: the person reads it and sends it, or not.
    if (words.length === 1 && words[0] === 'packs') return { text: await organizePacks($) }
    if (words.length > 0) {
      const rest = words.slice(1).join(' ')
      const mode =
        words[0] !== 'rules' ? undefined : rest === '' ? 'install' : rest === 'off' ? 'remove' : rest === 'slim' ? 'slimPreview' : rest === 'slim yes' ? 'slim' : undefined
      // CLAUDE.md is the person's: only a command they typed may change it, not a plugin, a schedule or a notification.
      if (mode !== undefined && !PERSON_ORIGINS.has(e.origin.kind)) return { text: t('rules.typed') }
      if (mode !== undefined) {
        const said = await changeRules($, mode)
        await quietly(checkRules($))

        return { text: said }
      }

      return { text: t('command.usage') }
    }
    const mine = await $.ui.panes()
    const isOpen = mine.some(p => p.id === PANE)
    if (isOpen) {
      await $.ui.close({ id: PANE })
      await $.store.set(OPEN_KEY, false)

      return { text: t('command.hidden', { title: branding.title }) }
    }
    await $.ui.open({ id: PANE, title: branding.title })
    // the drawing it shows is redrawn at its next edge from the start (one timer: a pending one is kept or replaced)
    await quietly(armEdge($))
    await $.store.set(OPEN_KEY, true)
    await quietly(notePaneClosed($, false))

    return { text: t('command.shown', { title: branding.title }) }
  }).catch(() => ({ text: t('command.failed') }))

  // A team agent's brief gets the project, its branch and the picked skills:
  // what the agent cannot see from the conversation it was not part of.
  on('agent.spawn', async ($, e, next) => {
    await settleLanguage($, options.language)
    let brief = e
    const isTeam = isTeamBrief(e)
    const isNew = e.resume === undefined && !e.fork
    // A new spawn keeps the paths its brief names, for the overlap checks.
    const folder = whereOf(e.cwd, await read($, cwd), await read($, git)).folder
    // The project root, listed once per spawn, tells a folder in the brief from words like "and/or".
    const roots = isNew || isTeam ? await rootNamesOf($, folder) : undefined
    const paths = isNew ? briefPaths(e.prompt, folder, roots).map(path => path.toLowerCase()).slice(0, AGENT_PATHS_MAX) : []
    // The team context the brief gets: counted as coordination once the spawn went through.
    let added = ''
    // A reviewer's change is read once, beside the spawn's other reads: its brief shows it and its size is judged from it.
    const isReviewer = isNew && roleOf(e.subagentType) === 'reviewer'
    let reviewDiff: Promise<ReviewDiff | undefined> = Promise.resolve(undefined)
    if (isTeam) {
      await quietly(followProject($))
      if (isReviewer) reviewDiff = readReviewDiff($, e.cwd, e.prompt).catch(() => undefined)
      await quietly(ensureChoices($, namesPicked(await read($, armed), await read($, packs), await read($, armedPacks))))
      const picked = pickedSkills(await read($, armed), await read($, packs), await read($, armedPacks), await read($, choices), (await read($, plugins)).hidden)
      const where = whereOf(e.cwd, await read($, cwd), await read($, git))
      const zones = await zonesFor($, where.folder).catch(() => ({}))
      // the root of the project followed now: a /cd since the session started moves it
      const teamRoots = where.folder === folder ? roots : await rootNamesOf($, where.folder)
      // What the other roles reported this session goes with the brief, so Claude need not retell it.
      const squadNow = await read($, team)
      const reports = handoffLines(squadNow.agents, roleOf(e.subagentType), squadNow.handoffSince)
      // A reviewer starts from the change and the last check as the session left them, not from reads that only orient it.
      const review = isReviewer ? await reviewBriefLines($, await reviewDiff).catch(() => []) : []
      added = teamContext(where, picked, await read($, choices), zones, e.prompt, [...reports, ...review], teamRoots)
      brief = { ...e, prompt: `${e.prompt}${added}` }
    } else if (isReviewer) {
      // another plugin's reviewer gets no brief from the kit: its change is read off the spawn's path, for its size alone
      reviewDiff = readReviewDiff($, e.cwd, e.prompt).catch(() => undefined)
    }
    // The main session's context as last measured: what the agent's calls did not carry, for the savings estimate.
    const mainContext = isNew ? (await read($, usage)).context?.tokens : undefined
    const started = await next(brief)
    if (started.deny !== undefined || started.agentId === undefined) return started
    await quietly(noteCoordination($, [added]))

    const at = await $.clock.now()
    const before = e.resume !== undefined ? (await read($, team)).agents.find(a => a.id === started.agentId) : undefined
    // A resume after a plugin reload may resolve to another type (its definition gone): a known role is kept.
    const eventRole = roleOf(e.subagentType)
    const keepsType = before !== undefined && eventRole === 'other'
    const row: AgentRow = {
      id: started.agentId,
      type: keepsType ? before.type : e.subagentType,
      role: keepsType ? before.role : eventRole,
      // A resume names no task of its own: the row keeps the one it had.
      description: e.resume !== undefined ? (before?.description ?? e.description) : e.description,
      // A resume's prompt is the message that woke it, not its brief: keep the brief.
      prompt: e.resume !== undefined ? '' : e.prompt.slice(0, 1200),
      startedAt: at,
      lastActiveAt: at,
      calls: 0,
      status: 'running',
      model: started.model,
      ...(e.name === undefined ? {} : { name: e.name }),
    }
    const isFromClaude = e.parentAgentId === undefined
    // The brief names files from the agent's folder; its row keeps them as the project sees them, like its edits.
    const home = await read($, cwd)
    const own = !isNew || paths.length === 0 ? undefined : await ownFolderOf($, started.agentId, e.cwd, !isFromClaude).catch(() => undefined)
    // Files of the project named by their full path, which a call with a folder of its own left out.
    const full = !isNew || e.cwd === undefined ? [] : fullPathsIn(e.prompt, home)
    const named = [...new Set([...(own === undefined ? paths : pathsFrom(paths, own, home)), ...full.map(path => path.toLowerCase())])].slice(0, AGENT_PATHS_MAX)
    const placed: AgentRow = isNew ? { ...row, paths: named, ...(mainContext === undefined ? {} : { mainContext }) } : row
    // Waste the pane can see at the spawn: a brief sent again, one without its Goal and Why, or one on a running agent's files.
    // Judged inside the write, over the team as it stands then: of two agents sent at once, the second sees the first.
    const made: { warn?: string } = {}
    await quietly(
      update($, team, t => {
        made.warn = isNew ? spawnWarning(t.agents, placed, isTeam, e.prompt) : undefined
        const marked: AgentRow = made.warn === undefined ? placed : { ...placed, warn: made.warn }

        return {
          ...t,
          // A new agent of a role, sent instead of continuing one that asked: the older ones no longer wait.
          agents: withRows(isNew ? withoutOldQuestions(t.agents, marked) : t.agents, [marked]),
          main: isFromClaude && row.role === 'explorer' ? { ...t.main, hasAskedExplorer: true } : t.main,
        }
      }),
    )
    await quietly(update($, now, () => at))
    await quietly(refreshStatus($))
    // A reviewer on a small diff is said once git has counted it, off the spawn's path.
    if (isNew && row.role === 'reviewer' && made.warn === undefined) {
      const id = started.agentId
      void quietly(reviewDiff.then(diff => checkReviewSize($, id, diff)))
    }

    return started
  }).catch(($, e, next) => next(e))

  on('tool.call', async ($, e, run) => {
    const skill = e.tool === 'Skill' && typeof e.skill === 'string' && e.skill !== '' ? e.skill : undefined
    // Whatever way the call goes on, the size of its result is counted for the usage tab (an estimate off the text's length).
    const next = async (input: typeof e) => {
      const ran = await run(input)
      if (ran.deny === undefined) await quietly(noteTool($, e.tool, ran))
      if (ran.deny === undefined) {
        await noteCheck($, {
          tool: e.tool,
          command: (e as { command?: unknown }).command,
          isEdit: editPathOf(e) !== undefined,
          isError: ran.isError === true,
          output: shellOutputOf(ran),
          isBackground: (e as { run_in_background?: unknown }).run_in_background === true,
        })
      }
      // A skill counts as loaded only once its load went through: a refused or failed one left no text above.
      if (skill !== undefined && ran.deny === undefined && ran.isError !== true) {
        const loop = e.agentId
        await quietly(
          update($, team, t =>
            loop === undefined
              ? { ...t, main: { ...t.main, skills: withSkill(t.main.skills, skill) }, loaded: withLoaded(t.loaded, skill) }
              : { ...t, agents: t.agents.map(a => (a.id === loop ? { ...a, skills: withSkill(a.skills, skill) } : a)) },
          ),
        )
      }
      // The main conversation's loads are kept by its session id too: a resume in a new process (the app restarted)
      // reads them back, as the conversation still holds their text.
      if (skill !== undefined && e.agentId === undefined && ran.deny === undefined && ran.isError !== true) await keepLoaded($)
      // A subagent's edit is kept on its row; its result carries a clash with another running agent's edit.
      if (e.agentId !== undefined && ran.deny === undefined) {
        const lines = await agentCallNotes($, e.agentId, ran.isError === true ? undefined : editPathOf(e)).catch(() => [])
        if (lines.length > 0) return withNotes($, ran, lines)
      }

      return ran
    }
    await settleLanguage($, options.language)
    const at = await $.clock.now()
    // A skill loaded with the Skill tool shows on the row of whoever loaded it.
    // Loaded once in this conversation, its text is still above: a second bare load only spends tokens.
    // A load with arguments asks for something new, so it always goes through.
    const args = (e as { args?: unknown }).args
    const hasArgs = typeof args === 'string' ? args.trim() !== '' : args !== undefined && args !== null
    // Only a skill whose file is known to add instructions alone is refused: one that runs in a fork acts each time,
    // and one never seen expanded is let through.
    const isInline = skill !== undefined && (await read($, skillKinds))[skill] === 'inline'
    if (skill !== undefined && isInline && e.agentId === undefined && !hasArgs && ((await read($, team)).loaded ?? []).includes(skill)) {
      return { deny: skillLoadedText(skill) }
    }
    if (e.agentId !== undefined) {
      const id = e.agentId
      const known = (await read($, team)).agents.some(a => a.id === id)
      if (!known) await quietly(adopt($, [id]))
      await quietly(
        update($, team, t => ({
          ...t,
          agents: t.agents.map(a =>
            a.id === id ? { ...a, calls: a.calls + 1, lastTool: e.tool, lastActiveAt: at } : a,
          ),
        })),
      )
      // A team agent leaves its changes in the working tree: commits and anything that moves or drops work are the lead's to propose.
      const isShell = e.tool === 'Bash' || e.tool === 'PowerShell'
      if (isShell && typeof e.command === 'string' && isGitWrite(e.command)) {
        const row = (await read($, team)).agents.find(a => a.id === id)
        if (row !== undefined && TEAM_TYPES.has(row.type)) return { deny: GIT_WRITE_DENY }
      }
      // The checks and the rules of the work are not the team's to change: CI, Claude's settings, git's own folder.
      // The tester is meant to touch only tests: that is counted while measuring, not enforced, until the count says it is safe to.
      const edited = editPathOf(e as { tool: string } & Record<string, unknown>)
      if (edited !== undefined) {
        const row = (await read($, team)).agents.find(a => a.id === id)
        if (row !== undefined && TEAM_TYPES.has(row.type)) {
          if (isProtectedPath(edited)) return { deny: PROTECTED_DENY }
          if (row.role === 'tester' && !isTestPath(edited)) await noteUse($, 'guard.testerOutside')
        }
      }
      if ((e.tool === 'Bash' || e.tool === 'PowerShell') && e.run_in_background === true) {
        const ran = await next(e)
        // Refused or failed, nothing runs in the background: no row to wait an hour on.
        if (ran.deny !== undefined || ran.isError === true) return ran
        const owner = (await read($, team)).agents.find(a => a.id === id)
        const shell = shellOf(e, ran, at, { id, role: owner?.role ?? 'other' })
        await quietly(update($, team, t => ({ ...t, shells: withShell(t.shells, shell) })))
        await quietly(update($, now, () => at))
        await quietly(refreshStatus($))
        afterShell($, e.command, ran, at)

        return ran
      }
      if (e.tool === 'Bash' || e.tool === 'PowerShell') {
        const owner = (await read($, team)).agents.find(a => a.id === id)

        return runTracked($, e, () => next(e), at, { id, role: owner?.role ?? 'other' })
      }
    } else {
      const detail = detailOf(e)
      const line = detail === '' ? e.tool : `${e.tool} · ${detail}`
      const file = readPathOf(e)
      const edit = editPathOf(e)
      await quietly(
        update($, team, t => ({
          ...t,
          // stamped when the call changes Claude's picture: the drawing is timed from it
          main: stampTool(
            t.main,
            {
              ...t.main,
              calls: t.main.calls + 1,
              lastTool: e.tool,
              lastDetail: detail,
              isShellWriting: toolKindOf(e.tool) === 'shell' && isShellWrite(String((e as { command?: unknown }).command ?? '')),
              log: [...t.main.log, line].slice(-LOG_LINES),
              ...withRead(t.main, file, edit),
            },
            at,
          ),
        })),
      )
      await quietly(update($, now, () => at))
      if ((e.tool === 'Bash' || e.tool === 'PowerShell') && e.run_in_background === true) {
        const ran = await next(e)
        if (ran.deny !== undefined || ran.isError === true) return ran
        const shell = shellOf(e, ran, at)
        await quietly(update($, team, t => ({ ...t, shells: withShell(t.shells, shell) })))
        await quietly(refreshStatus($))
        afterShell($, e.command, ran, at)

        return ran
      }
      if (e.tool === 'Bash' || e.tool === 'PowerShell') return runTracked($, e, () => next(e), at)
      // Claude's own edits carry a line, once a turn, when it edits without the picked packs' skills. How many files
      // it reads is its own call: the team is offered, so nothing tells it to send the explorer.
      if (edit !== undefined && (await read($, team)).main.skillsTold !== true) {
        const offer = pickedSkills(await read($, armed), await read($, packs), await read($, armedPacks), await read($, choices), (await read($, plugins)).hidden).offer
        const loaded = (await read($, team)).loaded ?? []
        if (offer.length > 0 && !offer.some(p => p.skills.some(n => loaded.includes(n)))) {
          const ran = await next(e)
          if (ran.deny !== undefined || ran.isError === true) return ran
          await quietly(update($, team, t => ({ ...t, main: { ...t.main, skillsTold: true } })))
          // Counted for the trial ledger: how often Claude edits before loading any picked skill.
          await noteUse($, 'packs.editNote')

          return withNotes($, ran, [editSkillsNote(edit)])
        }
      }
    }
    // A team agent runs on the model and effort the person chose for its role, from the next spawn on, whatever the
    // call names; a role on its defaults is left alone, so Claude may raise it for one task.
    // The choices come from the store, as the team paragraph's do: another window's change counts here too.
    if (e.tool === 'Agent') {
      const stored = await $.store.get(MODELS_KEY).then(modelsFrom, () => undefined)
      // What the store holds is the pane's too: another window's change shows in this one's Models block.
      if (stored !== undefined) await quietly(update($, models, () => stored))
      const chosen = chosenFor(e, stored ?? (await read($, models)))

      return next(chosen === undefined ? e : { ...e, ...chosen })
    }
    // Claude continuing an ended team agent reads which fix round that starts, and when to stop.
    // A message that opens a new step is no fix: its wake counts no round and reads no note.
    if (e.tool === 'SendMessage' && e.agentId === undefined) {
      const row = teamRowAddressed((await read($, team)).agents, e.to)
      const isWaking = row !== undefined && row.status !== 'running'
      const isStep = isWaking && isNewStep((e as { message?: unknown }).message)
      // Marked before the call, as the wake may come before its answer; taken back when the call fails or throws.
      // Every message to an ended agent writes the mark, set or cleared, so one left by a send that never woke it
      // does not take the next real fix's round.
      const mark = (step: true | undefined) =>
        quietly(update($, team, t => ({ ...t, agents: t.agents.map(a => (a.id === row?.id && a.status !== 'running' ? { ...a, newStep: step } : a)) })))
      if (isWaking) await mark(isStep ? true : undefined)
      const ran = await next(e).catch(async (error: unknown) => {
        if (isStep) await mark(undefined)
        throw error
      })
      if (isStep && (ran.deny !== undefined || ran.isError === true)) await mark(undefined)
      if (row === undefined || row.status === 'running' || ran.deny !== undefined || ran.isError === true || isStep) return ran

      const note = roundNote(row)

      return note === undefined ? ran : withNotes($, ran, [note])
    }
    // A shell stopped with TaskStop gets no task notification: its answer closes the row.
    if (e.tool === 'TaskStop') {
      const ran = await next(e)
      await quietly(onTaskStop($, e, ran))

      return ran
    }

    return next(e)
  }).catch(($, e, next) => next(e))

  // The model's pack tool. Listing, auditing, enabling and deleting are served here, ahead of the permission check: the first two
  // change nothing, the other two only raise the pane's card, whose press is the person's OK (the person's deny rules are still obeyed).
  // Every other change passes on to be served at `tool.run`, once Claude Code's own permission check has allowed it.
  on('tool.call', { tool: 'mcp__agent-team__skill_packs' }, async ($, e, next) => {
    await settleLanguage($, options.language)
    const { tool, tool_use_id: _id, agentId, requestMeta: _meta, ...input } = e as Record<string, unknown>
    // The packs are the person's: a subagent works from the brief it was given, not on them.
    if (agentId !== undefined) return { deny: 'Only the main session can use skill_packs; a subagent works with the skills its brief names.' }
    if (input.action === 'list' || input.action === 'audit') {
      const done = await runPackTool($, input)

      return done.isError ? { deny: done.text } : { result: done.text }
    }
    if (input.action !== 'enable' && input.action !== 'delete') return next(e)
    const verdict = await $.tool.check({ tool: String(tool), input }).catch(() => ({ decision: 'ask' as const, reason: undefined }))
    if (verdict.decision === 'deny') return { deny: verdict.reason ?? 'A permission rule refuses this change to the skill packs.' }
    // Packs are shared by every project: deleting one is the person's, on the pane's card.
    if (input.action === 'delete') {
      const asked = await requestPackDelete($, input)

      return asked.isError === true ? { deny: asked.text } : { result: asked.text }
    }
    // Enabling a plugin is the person's: the tool only raises the pane's card, whose press is their OK.
    const asked = await requestEnable($, input)

    return asked.isError === true ? { deny: asked.text } : { result: asked.text }
  }).catch(($, e, next) => next(e))

  // A pack change, served once the permission check has allowed it (a rule that asks shows the person a dialog).
  on('tool.run', { tool: 'mcp__agent-team__skill_packs' }, async ($, e) => {
    await settleLanguage($, options.language)
    const { tool: _tool, tool_use_id: _id, agentId, requestMeta: _meta, ...input } = e as Record<string, unknown>
    if (agentId !== undefined) return { deny: 'Only the main session can use skill_packs; a subagent works with the skills its brief names.' }
    const done = await runPackTool($, input)

    return done.isError ? { deny: done.text } : { result: done.text }
  }).catch(() => ({ deny: 'The skill packs could not be changed.' }))

  // The usage tool: read-only figures the pane already holds, served here ahead of the permission check. It reads
  // nothing the session does not already show, so it skips $.tool.check on purpose: a deny rule for it has no effect.
  on('tool.call', { tool: 'mcp__agent-team__usage' }, async ($, e) => {
    const at = await $.clock.now()
    await noteUse($, 'usage')
    const running = (await read($, team)).agents.filter(a => a.status === 'running' && TEAM_TYPES.has(a.type))

    return { result: usageToolText(await read($, usage), running, at) }
  }).catch(() => ({ deny: 'The usage could not be read.' }))

  // The handover tool, served here like the packs: Claude's summary and the pane's facts, for the next conversation here.
  on('tool.call', { tool: 'mcp__agent-team__handover' }, async ($, e) => {
    await settleLanguage($, options.language)
    const { tool, tool_use_id: _id, agentId, requestMeta: _meta, ...input } = e as Record<string, unknown>
    // The session's handover is the lead's: a subagent reports to Claude instead.
    if (agentId !== undefined) return { deny: 'Only the main session can write the handover; a subagent reports to Claude instead.' }
    // Served ahead of the permission check: a rule that denies the tool is obeyed; one that would ask lets it through.
    const verdict = await $.tool.check({ tool: String(tool), input }).catch(() => ({ decision: 'ask' as const, reason: undefined }))
    if (verdict.decision === 'deny') return { deny: verdict.reason ?? 'A permission rule refuses writing the handover.' }
    const checked = handoverInputOf(input)
    if ('error' in checked) return { deny: checked.error }
    const saved = await writeHandover($, checked.text, checked.reason)
    await noteUse($, 'handover')
    // The offer dates from the write itself, so the press knows this summary is the one to keep.
    await quietly(propose($, checked.reason, saved.at))
    // Asked for by the press: the new session starts at the next idle, not inside this call.
    await quietly(noteHandoverSaved($))

    return { result: HANDOVER_SAVED }
  }).catch(() => ({ deny: 'The handover could not be saved.' }))

  // At a turn's end with nothing running: amber compacts (option autoCompact), red offers a new session.
  on('session.state', ($, e, next) => {
    // Started off the event's path: the guards stop a second run, and nothing waits on the compaction here.
    // At idle: a handover Claude saved for the press starts the new session; amber compacts (option autoCompact); red offers a new session.
    if (e.status === 'idle') {
      void quietly(settleLanguage($, options.language).then(() => autoCompact($, options.autoCompact !== false)))
    }

    return next(e)
  }).catch(($, e, next) => next(e))

  // After a compaction the model may have lost the skills it loaded and where the team's fix rounds stand.
  // What a skill's file declares, as the engine expands it: whether a bare rerun of it does anything new.
  on('skill.prompt', async ($, e, next) => {
    await quietly(noteSkillKind($, e.skill, e.frontmatter as Record<string, unknown>, e.frontmatterProblem !== undefined))

    return next(e)
  }).catch(($, e, next) => next(e))

  // Each new conversation (a start, a /clear, a compaction) carries the team's rules when CLAUDE.md lacks them.
  on('classic.SessionStart', async ($, e, next) => {
    const done = await next(e)
    // A resumed or cleared conversation may stand close to a drawing edge: the timer is armed now (still one pending).
    await quietly(armEdge($))
    // Any conversation but a compacted one starts without the skills, packs and plugins the last one read; a resumed
    // one holds the skills it loaded before, kept by its session id.
    if (e.source !== 'compact') {
      const kept = e.source === 'resume' ? await keptLoaded($, sessionIdOf(e)) : undefined
      await quietly(update($, team, t => ({ ...t, loaded: kept })))
      await forgetSent($)
    }
    if (e.source !== 'compact' && e.source !== 'startup' && e.source !== 'clear') return done
    await settleLanguage($, options.language)
    // A run with no one at the prompt (-p, the SDK) draws nowhere: the rules are for a person's own sessions.
    const isInteractive = (await $.session.surfaces().catch(() => [])).length > 0
    const lead = isInteractive ? await leadContext($).catch(() => '') : ''
    const notes = e.source === 'compact' ? compactNotes(await read($, team)) : []
    // The handover the last conversation here left, once, to a person's new conversation (not a compaction's).
    const handover = isInteractive && e.source !== 'compact' ? await takeHandover($).catch(() => undefined) : undefined
    // The skills loaded before the compaction are listed once here; a load after it is a real one.
    // ...and kept as none, so a resume after a restart does not count them loaded again.
    if (e.source === 'compact') {
      await quietly(update($, team, t => ({ ...t, loaded: undefined })))
      await keepLoaded($, sessionIdOf(e))
    }
    const added = [...(lead === '' ? [] : [lead]), ...(notes.length === 0 ? [] : [notes.join('\n')]), ...(handover === undefined ? [] : [handover])]
    if (added.length === 0) return done

    return { ...done, additionalContext: [...(done.additionalContext ?? []), ...added] }
  }).catch(($, e, next) => next(e))

  // What each tool's results added to the context, counted by the usage tab: an estimate off the text's length.
  // Conversations compacted, as the usage tab counts them: a real compaction of the main one, not a precompute or a skip.
  on('session.compact', async ($, e, next) => {
    // Every compaction of the main conversation keeps the plan and the team: after what the person typed, if anything.
    const isMain = e.agentId === undefined && e.trigger !== 'precompute'
    const ours = isMain ? compactInstructions(await read($, team)) : ''
    const typed = e.instructions?.trim() ?? ''
    const done = await next(ours === '' ? e : { ...e, instructions: typed === '' ? ours : `${typed}\n\n${ours}` })
    if (e.agentId === undefined && e.trigger !== 'precompute' && done.skip === undefined) {
      await quietly(noteCompaction($))
      // The context's figures wait for the next answer, and the packs' whole text goes with the next prompt.
      await quietly(forgetContext($))
      // A context compacted is no longer red: an offer made for that reason goes (a topic offer stays).
      await quietly(dropRedProposal($))
      await forgetSent($)
      // The figures of the usage tab, when it is shown, are those of the conversation now.
      void refreshIfShown($)
    }

    return done
  }).catch(($, e, next) => next(e))

  // A background task's end reaches the session as a notification: by the
  // delivery event, by the row the transcript keeps, or by the turn it wakes.
  on('session.receive', async ($, e, next) => {
    await settleLanguage($, options.language)
    if (e.origin.kind === 'task-notification' || e.text.includes('<task-notification>')) {
      await onNotice($, e.text, 'receive', e.agentId)
    }

    return next(e)
  }).catch(($, e, next) => next(e))

  on('session.append', async ($, e, next) => {
    await settleLanguage($, options.language)
    if (e.message.type === 'user') {
      const text = e.message.content
        .map(b => (b.type === 'text' && typeof b.text === 'string' ? b.text : ''))
        .join('\n')
      if (text.includes('<task-notification>')) await onNotice($, text, 'append', e.agentId)
    }

    return next(e)
  }).catch(($, e, next) => next(e))

  on('turn.start', async ($, e, next) => {
    await settleLanguage($, options.language)
    if (e.text.includes('<task-notification>')) await onNotice($, e.text, 'turn.start', e.agentId)
    await quietly(noteTurnStart($, e.text, e.agentId))
    const at = await $.clock.now()
    if (e.agentId === undefined && !toolsRedeclared) {
      toolsRedeclared = true
      await declareTools($)
    }
    if (e.agentId === undefined) {
      await quietly(
        update($, team, t => ({
          ...t,
          main: { ...IDLE_MAIN, status: 'working', since: at, openedAt: t.main.openedAt, lastTokens: t.main.lastTokens } satisfies MainLoop,
        })),
      )
    } else {
      // A message may resume an agent that had ended, under the same id.
      const id = e.agentId
      const row = (await read($, team)).agents.find(a => a.id === id)
      if (row === undefined) {
        await quietly(adopt($, [id]))
        await quietly(update($, team, t => ({ ...t, agents: t.agents.map(a => (a.id === id ? { ...a, turnId: e.turnId } : a)) })))
      } else if (row.status === 'running') {
        // The turn's id tells a later end of another turn, whose start was missed, from this one's.
        if (row.turnId !== e.turnId) {
          await quietly(update($, team, t => ({ ...t, agents: t.agents.map(a => (a.id === id ? { ...a, turnId: e.turnId } : a)) })))
        }
      } else {
        await quietly(
          update($, team, t => ({
            ...t,
            agents: t.agents.map(a =>
              a.id === id
                ? ({
                    ...a,
                    status: 'running',
                    startedAt: at,
                    lastActiveAt: at,
                    endedAt: undefined,
                    endNote: undefined,
                    closedByList: undefined,
                    tokens: undefined,
                    answer: undefined,
                    skills: undefined,
                    // Woken after it asked: this round answers its questions, and its wire's pulse says so.
                    questions: undefined,
                    answering: isAnswering(a) ? true : undefined,
                    bareReport: undefined,
                    turnId: e.turnId,
                    // Rounds are the team rules' count: an agent outside the team has none.
                    // Answering its questions is not a fix round.
                    // Opening a new step is not one either.
                    rounds: isFixRound(a) ? (a.rounds ?? 0) + 1 : a.rounds,
                    // Every wake, fix or not: the token warning tells a long-continued agent from a wide brief.
                    continued: (a.continued ?? 0) + 1,
                    newStep: undefined,
                    workedMs: workedOf(a, at),
                    spent: plusTokens(a.spent, a.tokens),
                  } satisfies AgentRow)
                : a,
            ),
          })),
        )
        await quietly(refreshStatus($))
      }
    }
    await quietly(update($, now, () => at))

    return next(e)
  }).catch(($, e, next) => next(e))

  // An API failure that ended a turn, by kind: turn.complete only says
  // "error", StopFailure says which. Claude's row keeps it until the next
  // turn starts; an agent's row takes it as its end note.
  on('classic.StopFailure', async ($, e, next) => {
    await settleLanguage($, options.language)
    const text = apiErrorText(e.error)
    const agentId = (e as { agent_id?: string }).agent_id
    const at = await $.clock.now()
    await quietly(
      update($, team, t =>
        agentId === undefined
          ? { ...t, main: { ...t.main, apiError: text, apiErrorAt: t.main.apiErrorAt ?? at } }
          : { ...t, agents: t.agents.map(a => (a.id === agentId ? { ...a, endNote: text } : a)) },
      ),
    )

    return next(e)
  }).catch(($, e, next) => next(e))

  on('turn.complete', async ($, e, next) => {
    await settleLanguage($, options.language)
    const tokens = tokensOf(e.usage)
    await quietly(
      noteTurnEnd($, { isMain: e.agentId === undefined, durationMs: e.durationMs, tokens, ...(e.usage?.model === undefined ? {} : { model: e.usage.model }) }),
    )
    if (e.agentId === undefined) {
      const at = await $.clock.now()
      const failure = t('end.error')
      await quietly(
        update($, team, t => ({
          ...t,
          main: {
            ...t.main,
            status: 'idle',
            // Any end is a moment of activity; the check over Claude marks only a turn that answered, and an API error draws the shake instead.
            endedAt: at,
            endedOk: e.reason === 'answer',
            ...(e.reason === 'error' && t.main.apiError === undefined ? { apiError: failure, apiErrorAt: at } : {}),
            lastTokens: tokens ?? t.main.lastTokens,
          } satisfies MainLoop,
          totals: addRun(t.totals, 'main', tokens),
          jobs: stopLeftovers(t.jobs, undefined, at),
        })),
      )
      // A turn may have edited files: the count of uncommitted ones moves. Local only.
      const g = await read($, git)
      if (g.state !== 'none' && at - g.at >= GIT_LOCAL_MS) scheduleGit($, false, 500)
    } else {
      const id = e.agentId
      const at = await $.clock.now()
      const status = statusOfTurn(e.reason)
      const row = (await read($, team)).agents.find(a => a.id === id)
      const ending = row !== undefined && (row.status === 'running' || row.closedByList === true) ? row : undefined
      // A round whose start was missed ends like any other: its sound, and its notice when it ran long.
      const missed = row !== undefined && isMissedRound(row, e.turnId) ? row : undefined
      const role = (ending ?? missed)?.role
      // StopFailure, when it came first, put the precise API error on the running row: it stays.
      const apiError = ending?.status === 'running' ? ending.endNote : undefined
      const endNote = e.reason === 'aborted' ? t('end.aborted') : e.reason === 'error' ? (apiError ?? t('end.error')) : undefined
      // A report that opens with QUESTIONS: is an agent waiting for answers, read from the whole report before it is clipped.
      const questions = e.reason === 'answer' ? questionsOf(e.answer) : undefined
      const endKey = questions !== undefined ? 'notify.asking' : status === 'done' ? 'notify.done' : 'notify.failed'
      // An implementer's or tester's report must quote what its commands printed; one that asks is not a report yet.
      const isBare = (ending ?? missed) !== undefined && TEAM_TYPES.has((ending ?? missed)?.type ?? '') && questions === undefined &&
        isBareReport((ending ?? missed)?.role ?? 'other', status, e.reason === 'answer' ? e.answer : undefined)
      await quietly(
        update($, team, t => ({
          ...endRow(
            t,
            id,
            {
              status,
              endedAt: at,
              tokens,
              endNote,
              answer: e.reason === 'refusal' ? undefined : e.answer.slice(0, 2000),
              questions,
              answering: undefined,
              bareReport: isBare ? 'pending' : undefined,
              turnId: e.turnId,
              ...(e.usage?.model !== undefined ? { model: e.usage.model } : {}),
            },
            e.durationMs,
          ),
          jobs: stopLeftovers(t.jobs, id, at),
        })),
      )
      // A team agent's figures so far, all its rounds, go to the savings estimate.
      const ended = (await read($, team)).agents.find(a => a.id === id)
      const worked = ended === undefined ? undefined : plusTokens(ended.spent, ended.tokens)
      if (ended !== undefined && worked !== undefined && TEAM_TYPES.has(ended.type)) await quietly(noteTeamRun($, ended, worked))
      await quietly(update($, now, () => at))
      await quietly(refreshStatus($))
      // A session still open, or one launched from another, has its entry as soon as an agent ends.
      if (options.sessionLog !== false && (ending ?? missed) !== undefined) void logRuns($, options.language, undefined, false)
      if (role !== undefined) void chime($, soundFor(role, status))
      if (ending !== undefined && ending.status === 'running' && status !== 'stopped' && at - ending.startedAt >= LONG_MS) {
        const what = nameOf(ending.role)
        const time = seconds(at - ending.startedAt)
        void announce($, `${t(endKey, { what, time })}: ${ending.description}`)
      }
      if (missed !== undefined && status !== 'stopped' && e.durationMs >= LONG_MS) {
        const what = nameOf(missed.role)
        void announce($, `${t(endKey, { what, time: seconds(e.durationMs) })}: ${missed.description}`)
      }
    }

    // Claude's own turn ended: the tab, if shown, reads its breakdown again (the engine's estimate, no request), off the turn's path.
    if (e.agentId === undefined) void refreshIfShown($)

    return next(e)
  }).catch(($, e, next) => next(e))

  // The row the transcript draws for a task notification carries the task's
  // ids and status: the one signal that needs no text format.
  on('ui.render', { component: 'UserMessage' }, async ($, e, next) => {
    await settleLanguage($, options.language)
    const task = e.props.task
    const rowKey = task === undefined ? '' : `${task.toolUseId ?? ''}|${task.id ?? ''}`
    if (task !== undefined && rowKey !== '|' && !checkedRows.has(rowKey)) {
      checkedRows.add(rowKey)
      // State is read-only while drawing, so the write runs a tick later, in a
      // dispatch of its own.
      const about = { id: task.id, toolUseId: task.toolUseId, status: task.status }
      $.clock.after(0, () => {
        void closeShell($, about, 'matched by the notification row')
          .then(async closed => {
            if (closed !== undefined) {
              await quietly(refreshStatus($))
              void chime($, shellSound(closed))
              announceShell($, closed)
            }
          })
          .catch(() => undefined)
      })
    }

    return next(e)
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    await settleLanguage($, options.language)

    return renderPane($, e, options.autoCompact !== false)
  })
}
