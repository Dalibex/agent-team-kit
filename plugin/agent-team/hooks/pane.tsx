import { atom, read, update } from 'claude-code'
import type { Elements, EngineInterface, RenderChildren, RenderInput } from 'claude-code'
import type { Pack, SlotPicker, StatItem, TeamModel } from '../types'
import { reviewText } from './github'
import { jobTitle } from './jobs'
import { t, tn } from './i18n'
import type { Key } from './i18n'
import { kilo, levelOf, percentText, projectionOf, refreshContext, resetClock, roundTokens, windowShort } from './usage'
import { barCells, cacheShare, COMPACT_ENV, contextPercent, inTokens, NO_COMPACT, NO_STATS, STATS_SHAPE, toolItems, topRest } from './stats'
import { COMPACT_PRESETS, COMPACT_SOURCE_KEYS, compactLabel, compactMax } from './state'
import { pickCompact, submitCompact, toggleCompactInput, typeCompact } from './actions'
import { proposeSkillsTable, setLocalPlugin } from './actions'
import { closeSetupSteps, copySetupPrompt, markSetUp, neverSetup, offerSetupAgain, openSetupSteps, toggleSetupStep } from './actions'
import { answerPackDelete, declineEnable, fillGoal, dismissSetup, openPath, enablePlugin, readConfigPaths, runSetup, choose, compactNow, copyText, createPack, cycleEffort, cycleModel, deletePack, isWaitingForReload, openPicker, pickerBack, pickGroup, pressUpdateNow, quietly, refreshGit, resetModels, setPackName, showSkills, showTab, toggleArmed, toggleDelegation, toggleNotify, togglePack, toggleMotion, cycleRest, toggleSkillEdit, toggleSound, turnPackPage, turnPage, viewAgent } from './actions'
import { isMeasuringForced, LEDGER_FILE, readRoleRows, toggleMeasure } from './actions'
import { gaugesOf, overReadTitle, slotsOf, teamDrawing } from './drawing'
import type { Leaf } from './drawing'
import { ASK, BRAND, branding, clockText, titlePlate, COMPACT_AT, CONTEXT_COLOR, DEFAULT_BRANCHES, GIT_COLOR, JOB_MARK, JOB_METER, LEVEL_COLOR, LOOK, meterCols, MOTION_OFF, MOTION_ON, REST_NEVER, REST_ON, roleName, NOTIFY_OFF, NOTIFY_ON, seconds, SOUND_OFF, SOUND_ON, SKILL_COLOR, SPINNER, STATUS_MARK, statusText, tokenLine, TRACK, USAGE_COLOR, WARN } from './look'
import { NO_CHECKS, SETUP_STEPS } from './state'
import { NO_PACK_DELETES, NO_ZONES, savingsOf, savingsTexts, agentCost, isOverCost, NO_ASKS, NO_PATHS, NO_PLUGINS, NO_SETUP, isHiddenSkill, offPluginOf, ciMark, DEFAULT_MODELS, EMPTY, familyOf, isCostlier, isDefaultChoice, TEAM_EFFORTS, TEAM_MODELS, TEAM_ROLES, FIRST_TAB, spendParts, NO_PACKS, PACK_NAME_MAX, packDeleteAsk, PACKS_VIEW, freshOf, GIT_SHAPE, groupLabel, groupOf, isAsking, isOverReading, jobRowsOf, NO_CHOICES, NO_GROUP, NO_IDS, NO_PICKER, NO_SLOTS, NO_UPDATE, PACK_PAGE, PACK_SIZE, PICK_PAGE, ROUNDS_LIMIT, runMark, sessionTokensOf, SHOWN_ROWS, SKILLS_EDIT, slotLabel, TABS, TEAM_SHAPE, USAGE_SHAPE } from './state'
import type { CardId, Picture } from './state'
import { NO_USAGE } from './usage'
import { NO_GIT } from './github'
import { dismissProposal, pressNewSession } from './actions'
import { NO_PENDING, NO_PROPOSAL } from './state'
import { framesOf, lastHandover, showSubTab } from './actions'
import { FIRST_SUB_TABS, agentCacheShare, costCauseOf, lastRoundCost, usdText, PROJECT_SUBS, TEAM_SUBS } from './state'
import { NO_LOCAL } from './state'
import { isOwnPlugin } from './state'
import { DEFAULT_REST_MIN, restMsOf } from './state'
import { NO_PACK_GROUPS, packGroupFold, packShelves } from './state'
import type { PackShelf } from './state'
import { NO_RULES_OFFER } from './rules'
import { NO_NEWER_WINDOW } from './state'
import { isNewer } from './update'
import { toggleGroupFold, toggleGroupPicks } from './actions'
import { dismissReview, organizePacks, reviewPacks } from './actions'
import { dismissRules, groupNewField, groupRenameField, groupUngroupAsk, moveGroupBy, movePackBy, pressUpdateRules, reloadPlugins, renameGroup, setPackGroup, toggleGroupNew, toggleGroupRename, ungroup } from './actions'
import type { AgentRow, ProjectLocal, Role, RoleModelRow, TeamSub } from '../types'

// The state this module reads or writes; refs written here, starts and shapes from state.ts.
const team = atom({ plugin: 'agent-team', key: 'team' } as const, EMPTY, { shape: TEAM_SHAPE })
const now = atom({ plugin: 'agent-team', key: 'now' } as const, 0)
const expanded = atom({ plugin: 'agent-team', key: 'expanded' } as const, NO_IDS)
const usage = atom({ plugin: 'agent-team', key: 'usage' } as const, NO_USAGE, { shape: USAGE_SHAPE })
const git = atom({ plugin: 'agent-team', key: 'git' } as const, NO_GIT, { shape: GIT_SHAPE })
const tab = atom({ plugin: 'agent-team', key: 'tab' } as const, FIRST_TAB)
const slots = atom({ plugin: 'agent-team', key: 'slots' } as const, NO_SLOTS)
const NO_ROLE_ROWS = { rows: [] as RoleModelRow[], sessions: 0 }
const roleRows = atom({ plugin: 'agent-team', key: 'roleRows' } as const, NO_ROLE_ROWS)
const armed = atom({ plugin: 'agent-team', key: 'armed' } as const, NO_IDS)
const armedPacks = atom({ plugin: 'agent-team', key: 'armedPacks' } as const, NO_IDS)
const packs = atom({ plugin: 'agent-team', key: 'packs' } as const, NO_PACKS)
const packGroups = atom({ plugin: 'agent-team', key: 'packGroups' } as const, NO_PACK_GROUPS)
const zones = atom({ plugin: 'agent-team', key: 'zones' } as const, NO_ZONES)
const skillView = atom({ plugin: 'agent-team', key: 'skillView' } as const, PACKS_VIEW)
const delegation = atom({ plugin: 'agent-team', key: 'delegation' } as const, true)
const choices = atom({ plugin: 'agent-team', key: 'choices' } as const, NO_CHOICES)
const picker = atom({ plugin: 'agent-team', key: 'picker' } as const, NO_PICKER)
const updateNotice = atom({ plugin: 'agent-team', key: 'update' } as const, NO_UPDATE)
const newerWindow = atom({ plugin: 'agent-team', key: 'newerWindow' } as const, NO_NEWER_WINDOW)
const stats = atom({ plugin: 'agent-team', key: 'stats' } as const, NO_STATS, { shape: STATS_SHAPE })
const compact = atom({ plugin: 'agent-team', key: 'compact' } as const, NO_COMPACT)
const models = atom({ plugin: 'agent-team', key: 'models' } as const, DEFAULT_MODELS)
const soundOn = atom({ plugin: 'agent-team', key: 'soundOn' } as const, true)
const notifyOn = atom({ plugin: 'agent-team', key: 'notifyOn' } as const, true)
const motionOn = atom({ plugin: 'agent-team', key: 'motionOn' } as const, true)
const restAfter = atom({ plugin: 'agent-team', key: 'restAfter' } as const, DEFAULT_REST_MIN)
const measureOn = atom({ plugin: 'agent-team', key: 'measureOn' } as const, false)
const checkLight = atom({ plugin: 'agent-team', key: 'checkLight' } as const, NO_CHECKS)
const updating = atom({ plugin: 'agent-team', key: 'updating' } as const, false)
const plugins = atom({ plugin: 'agent-team', key: 'plugins' } as const, NO_PLUGINS)
const enableAsks = atom({ plugin: 'agent-team', key: 'enableAsks' } as const, NO_ASKS)
const setupStepsAt = atom({ plugin: 'agent-team', key: 'setupStepsAt' } as const, '' as '' | 'card' | 'summary')
const setupSteps = atom({ plugin: 'agent-team', key: 'setupSteps' } as const, [...SETUP_STEPS])
const localPluginErrors = atom({ plugin: 'agent-team', key: 'localPluginErrors' } as const, {} as Record<string, string>)
const packDeleteAsks = atom({ plugin: 'agent-team', key: 'packDeleteAsks' } as const, NO_PACK_DELETES)
const setup = atom({ plugin: 'agent-team', key: 'setup' } as const, NO_SETUP)
const setupCard = atom({ plugin: 'agent-team', key: 'setupCard' } as const, false)
const packReview = atom({ plugin: 'agent-team', key: 'packReview' } as const, NO_IDS)
const rulesOffer = atom({ plugin: 'agent-team', key: 'rulesOffer' } as const, NO_RULES_OFFER)
const setupFilled = atom({ plugin: 'agent-team', key: 'setupFilled' } as const, false)
const configPaths = atom({ plugin: 'agent-team', key: 'configPaths' } as const, NO_PATHS)
const projectLocal = atom({ plugin: 'agent-team', key: 'projectLocal' } as const, NO_LOCAL)
const setupError = atom({ plugin: 'agent-team', key: 'setupError' } as const, '')
const proposal = atom({ plugin: 'agent-team', key: 'proposal' } as const, NO_PROPOSAL)
const handoverPending = atom({ plugin: 'agent-team', key: 'handoverPending' } as const, NO_PENDING)
const subTabs = atom({ plugin: 'agent-team', key: 'subTabs' } as const, FIRST_SUB_TABS)

/** A model as its button names it. */
const MODEL_LABEL: Record<TeamModel, string> = { haiku: 'Haiku', sonnet: 'Sonnet', opus: 'Opus' }
/** The width of a role's name in the models block, so its buttons line up: the longest name and a space. */
const ROLE_COLS = 12
/** The widths of the model and effort buttons, so the columns line up: the longest value ("Sonnet", "medium") and the button's chrome. */
const MODEL_COLS = 10
const EFFORT_COLS = 10
/** The `expanded` ids of the folding sections: an id means unfolded, but for the one open by default (the team's settings) it means folded. */
const FOLD_CONFIG = 'fold-config'
const FOLD_ACTIONS = 'fold-actions'
/** The `expanded` id of the Project Summary's packs: an id means unfolded. */
const FOLD_PROJECT_PACKS = 'fold-project-packs'
/** The `expanded` id of the Project Summary's "This project": an id means unfolded. */
const FOLD_PROJECT_LOCAL = 'fold-project-local'
/** The `expanded` ids of the Usage tab's sections: an id means unfolded, but for Tokens, open by default, it means folded. */
const FOLD_USAGE = {
  tokens: 'fold-usage-tokens',
  context: 'fold-usage-context',
  compact: 'fold-usage-compact',
  spend: 'fold-usage-spend',
  savings: 'fold-usage-savings',
  roles: 'fold-usage-roles',
  measure: 'fold-usage-measure',
} as const
/** The `expanded` id of a Project file's line: unfolded, it shows the file's link and plain path. */
const fileFold = (path: string): string => `file-${path}`

/**
 * The pane: the drawing (the team and its usage column), the line under it
 * and the cards. Redrawn when any value it reads changes, and once a second
 * while something works.
 */
export async function renderPane($: EngineInterface, e: RenderInput<'Pane'>, isAutoCompact = true) {
  const { Box, Text, Button, Link, Input, Select } = $.ui.resolve(e)
  // The surfaces that draw images (all but the terminal) get the cards' pixel titles.
  const SvgImage = e.surface === 'terminal' ? undefined : ($.ui.resolve(e) as Elements['desktop']).Svg
  const squad = await read($, team)
  const tick = await read($, now)
  const seenPlugins = await read($, plugins)
  const hiddenSkills = seenPlugins.hidden ?? []
  // The Inactive button counts the plugins off here and the skills skillOverrides hides.
  const inactiveCount = seenPlugins.off.length + hiddenSkills.length
  const asks = await read($, enableAsks)
  const deleteAsks = await read($, packDeleteAsks)
  const pluginErrors = await read($, localPluginErrors)
  const setupState = await read($, setup)
  const isSetupOffered = await read($, setupCard)
  const reviewNames = await read($, packReview)
  const rulesCard = await read($, rulesOffer)
  const stepsAt = await read($, setupStepsAt)
  const stepsChosen = await read($, setupSteps)
  // A fill not sent yet: the step list offers Fill again rather than Fill.
  const isSetupWaiting = await read($, setupFilled)
  // The card and the tab's mark: a project new or changed whose offer is on.
  const isSetupDue = (setupState.kind === 'new' || setupState.kind === 'changed') && setupState.isOff === undefined
  const paths = await read($, configPaths)
  const local = await read($, projectLocal)
  const setupFailure = await read($, setupError)
  const at = tick === 0 ? await $.clock.now() : tick
  const u = await read($, usage)
  const g = await read($, git)
  const shown = await read($, tab)
  const subs = await read($, subTabs)
  const open = await read($, expanded)
  const slotNames = await read($, slots)
  const picked = await read($, armed)
  const packIds = await read($, armedPacks)
  const packsPicked = packIds.length
  const packList = await read($, packs)
  const groupList = await read($, packGroups)
  const packZones = await read($, zones)
  const view = await read($, skillView)
  const isDelegating = await read($, delegation)
  const chosenModels = await read($, models)
  const release = await read($, updateNotice)
  const elsewhere = await read($, newerWindow)
  // The release another window already runs is installed: this one only has to load it.
  const newer = release !== null && elsewhere !== null && !isNewer(release.version, elsewhere.version) ? null : release
  const isUpdating = await read($, updating)
  const isAwaitingReload = isWaitingForReload()
  const isSoundOn = await read($, soundOn)
  const lightOf = await read($, checkLight)
  const isNotifyOn = await read($, notifyOn)
  const isMotionOn = await read($, motionOn)
  const restMin = await read($, restAfter)
  const offer = await read($, proposal)
  const pending = await read($, handoverPending)
  // The usage tab's figures are read only while it or the Project card's Session sub-tab is shown: a hidden one is not redrawn by every tool call.
  const isSessionShown = shown === 'project' && subs.project === 'session'
  const counted = shown === 'usage' || isSessionShown ? await read($, stats) : NO_STATS
  const comp = shown === 'usage' ? await read($, compact) : NO_COMPACT
  const isMeasureOn = shown === 'usage' ? await read($, measureOn) : false
  const history = shown === 'usage' ? await read($, roleRows) : NO_ROLE_ROWS
  const handover = isSessionShown ? await lastHandover($).catch(() => undefined) : undefined
  const cols = meterCols(e.props.bodyColumns)

  // Ids of rows that still exist: unfolding one also drops the ids of rows
  // that left the history, so the list does not grow for the whole session.
  const live = new Set<string>([
    'main',
    SKILLS_EDIT,
    FOLD_CONFIG,
    FOLD_ACTIONS,
    ...Object.values(FOLD_USAGE),
    FOLD_PROJECT_PACKS,
    FOLD_PROJECT_LOCAL,
    ...packList.flatMap(p => (p === null ? [] : [packDeleteAsk(p.id)])),
    ...[...groupList.map(g => g.id), null].map(packGroupFold),
    ...squad.shells.map(sh => sh.id),
    ...squad.jobs.map(j => j.id),
    ...squad.agents.flatMap(a => [a.id, `report-${a.id}`]),
    ...paths.map(one => fileFold(one.path)),
  ])
  const toggle = (id: string) =>
    void update($, expanded, list =>
      list.includes(id) ? list.filter(one => one !== id) : [...list.filter(one => live.has(one)), id],
    )

  // ---------------------------------------------------------- pieces

  /**
   * A meter of `cols` cells. With a percentage, the lit part is that share;
   * without one, a short lit run moves along the track, a step per tick.
   */
  const meter = (key: string, percent: number | undefined, color: string, width = cols) => {
    let before: number
    let lit: number
    if (percent === undefined) {
      const run = Math.max(3, Math.round(width / 5))
      const head = (Math.floor(at / 1000) * 2) % (width + run)
      before = Math.max(0, head - run)
      lit = Math.min(width, head) - before
    } else {
      before = 0
      lit = Math.round((Math.min(100, Math.max(0, percent)) / 100) * width)
    }
    const after = width - before - lit

    return (
      <Box key={key} flexDirection="row" flexShrink={0}>
        {before > 0 && <Text dimColor>{TRACK.repeat(before)}</Text>}
        {lit > 0 && <Text color={color}>{TRACK.repeat(lit)}</Text>}
        {after > 0 && <Text dimColor>{TRACK.repeat(after)}</Text>}
      </Box>
    )
  }

  /** The shown tab's card: its title, in the drawing's neon pixel letters where images are drawn, over its body. */
  const card = (id: CardId, accent: string, title: string, plate: string, body: () => RenderChildren) => {
    const art = SvgImage === undefined ? undefined : titlePlate(plate, accent)

    return (
      <Box key={`card-${id}`} flexDirection="column" borderStyle="round" borderColor={accent} paddingX={1}>
        {art !== undefined && SvgImage !== undefined ? (
          <Box flexShrink={0}>
            <SvgImage source={art.source} alt={title} width={art.width} height={art.height} />
          </Box>
        ) : (
          <Text>
            <Text color={accent}>✦ </Text>
            <Text bold>{title}</Text>
          </Text>
        )}
        <Box flexDirection="column" rowGap="xs" marginTop="xs" paddingBottom="xs">
          {body()}
        </Box>
      </Box>
    )
  }

  // ------------------------------------------------------ the strip

  // Where the drawing is drawn, the usage lives in its band; the terminal
  // has no drawing, so its strip carries the figures too.
  const isTextOnly = e.surface === 'terminal'
  const eta = projectionOf(u.trail)
  const jobRows = jobRowsOf(squad, at)
  const runningJobs = jobRows.filter(r => r.state === 'running')
  // A PR that is no longer open has no live checks; a branch with no PR shows its last workflow run.
  const ci =
    g.pr === undefined
      ? g.run === undefined
        ? undefined
        : runMark(g.run)
      : g.pr.ended === undefined
        ? ciMark(g.pr.checks)
        : undefined
  /** The Compact button; `prefix` keeps its key apart where it is drawn twice (the strip and the Session sub-tab). */
  const compactButton = (prefix: string) => (
    <Button
      key={`${prefix}compact`}
      label={t('compact.button', { percent: percentText(u.context?.percent ?? 0) })}
      onPress={() => void compactNow($)}
    />
  )
  /** The new session with handover, while one is offered; none otherwise. */
  const handoverOffer = (prefix: string) =>
    offer === null ? null : (
      <Box key={`${prefix}chip-handover`} flexDirection="row" flexWrap="wrap" columnGap={1}>
        <Text color={WARN}>{t(offer.reason === 'red' ? 'handover.reason.red' : 'handover.reason.topic')}</Text>
        {/* Once the press asked Claude for its summary, the line says so until the new session starts. */}
        {pending === 'none' ? (
          <Button key={`${prefix}handover-new`} label={t('handover.button')} onPress={() => void pressNewSession($)} />
        ) : (
          <Text dimColor>{t('handover.writing')}</Text>
        )}
        <Button key={`${prefix}handover-later`} label={t('handover.later')} onPress={() => void dismissProposal($)} />
      </Box>
    )
  const chips = [
    // A newer release of the kit: where to read it and how to get it. Once one is installed and waits
    // for a reload, the chip says only that, whether or not a newer release is still known.
    newer === null && !isAwaitingReload ? null : (
      <Box key="chip-update" flexDirection="row" flexWrap="wrap" columnGap={1}>
        {newer !== null && !isAwaitingReload && <Link href={newer.url} label={t('update.available', { version: newer.version })} />}
        {/* While an update runs the button is not offered: one press, one update. */}
        {isAwaitingReload ? (
          <Text color={WARN}>{t('update.now.reload')}</Text>
        ) : isUpdating ? (
          <Text color={WARN}>{t('update.now.busy')}</Text>
        ) : (
          <Button key="update-now" label={t('update.now.button')} onPress={() => void pressUpdateNow($)} />
        )}
        {!isAwaitingReload && <Text dimColor>{t('update.hint')}</Text>}
      </Box>
    ),
    // Another window runs a newer version than this one's: what it saves may not reach here until this one loads it.
    elsewhere === null || newer !== null || isAwaitingReload || isUpdating ? null : (
      <Box key="chip-window" flexDirection="row" flexWrap="wrap" columnGap={1}>
        <Text color={WARN} wrap="wrap">{t('window.newer', elsewhere)}</Text>
        <Button key="window-reload" label={t('window.reload')} onPress={() => reloadPlugins($)} />
        <Text dimColor wrap="wrap">{t('window.hint')}</Text>
      </Box>
    ),
    ...(isTextOnly
      ? [
          ...u.windows.map(w => (
            <Text key={`chip-${w.kind}`} color={LEVEL_COLOR[levelOf(w.percent)]} bold={levelOf(w.percent) !== 'calm'}>
              {`${windowShort(w.kind)} ${percentText(w.percent)}`}
            </Text>
          )),
          u.context === undefined ? null : (
            <Text key="chip-ctx" color={CONTEXT_COLOR}>
              {`ctx ${u.context.tokens === undefined ? '--' : roundTokens(u.context.tokens)}/${roundTokens(u.context.limit?.tokens ?? u.context.window)}`}
            </Text>
          ),
          eta === undefined ? null : (
            <Text key="chip-eta" color={WARN}>{t('chip.eta', { time: resetClock(eta, at) ?? '' })}</Text>
          ),
        ]
      : []),
    // Near the end of the window, one press compacts the conversation.
    (u.context?.percent ?? 0) >= COMPACT_AT ? compactButton('') : null,
    // At red, or once Claude wrote a handover for a new topic: a new session that receives it.
    handoverOffer(''),
    g.state === 'ok' && (g.branch !== undefined || g.detached === true) ? (
      <Text key="chip-git" color={GIT_COLOR}>
        {`⎇ ${g.branch ?? t('git.detached')}${g.ahead > 0 ? ` ↑${g.ahead}` : ''}${g.behind > 0 ? ` ↓${g.behind}` : ''}`}
      </Text>
    ) : null,
    ci === undefined ? null : <Text key="chip-ci" color={ci.color}>{`CI ${ci.mark}`}</Text>,
    runningJobs.length === 0 ? null : (
      <Text key="chip-jobs" color={BRAND[1]}>
        {`⟳ ${runningJobs.length === 1 ? (runningJobs[0]?.title ?? '') : t('chip.jobs', { n: runningJobs.length })}`}
      </Text>
    ),
    // The last check's light, from every tab: green with the edits made since, or red.
    lightOf.state === 'none' ? null : (
      <Text key="chip-checks" color={lightOf.state === 'red' ? WARN : GIT_COLOR}>
        {lightOf.state === 'red' ? t('chip.checks.red') : lightOf.edits === 0 ? t('chip.checks.green') : tn(lightOf.edits, 'chip.checks.edits.one', 'chip.checks.edits.other')}
      </Text>
    ),
    // The picked skills stay in sight from every tab.
    picked.length + packsPicked === 0 ? null : (
      <Text key="chip-skills" color={SKILL_COLOR} bold>
        {`✦ ${[
          ...packList.flatMap(p => (p !== null && packIds.includes(p.id) ? [`▣ ${p.name === '' ? t('pack.short') : p.name}`] : [])),
          ...picked.map(slotLabel),
        ].join(' · ')}`}
      </Text>
    ),
  ].filter(chip => chip !== null)
  const strip =
    chips.length > 0 ? (
      <Box key="strip" flexDirection="row" flexWrap="wrap" columnGap={2}>
        {chips}
      </Box>
    ) : isTextOnly ? (
      <Text key="strip" dimColor>
        {t('chip.noFigures')}
      </Text>
    ) : null

  // ------------------------------------------------------- the team

  // One frame per tick: the ticker redraws once a second while anything works.
  const beat = Math.floor(at / 1000)
  const spin = SPINNER[beat % SPINNER.length] ?? '●'
  const workingText = `${spin} ${t('status.running')}${'.'.repeat(1 + (beat % 3))}`
  const busy = squad.agents.filter(a => a.status === 'running').length
  const asking = squad.agents.filter(isAsking).length
  const recent = [...squad.agents].reverse().slice(0, SHOWN_ROWS)
  /** What the "Team actions" header counts, folded or not: the agents working, then all of them; nothing before the first. */
  const actionsCount = (): string | undefined => {
    if (squad.agents.length === 0) return undefined

    return busy === 0 ? t('section.actions.all', { all: squad.agents.length }) : t('section.actions.count', { working: busy, all: squad.agents.length })
  }

  /** One line: who, a generic state or the task, then time; what unfolds sits under it. */
  const line = (
    key: string,
    who: RenderChildren,
    what: RenderChildren,
    meta: string,
    isOpen: boolean,
    onToggle: () => void,
  ) => (
    // Two lines, so a narrow pane cuts nothing off: who, its time and the
    // fold arrow on the first; what it is doing on the second, the whole
    // width for it.
    <Box key={key} flexDirection="column">
      <Box flexDirection="row" columnGap={1}>
        <Box flexGrow={1} flexShrink={1}>
          {who}
        </Box>
        {meta !== '' && (
          <Box flexShrink={0}>
            <Text dimColor>{meta}</Text>
          </Box>
        )}
        <Button key={`${key}-x`} plain dimColor label={isOpen ? '▾' : '▸'} onPress={onToggle} />
      </Box>
      <Box paddingLeft={2}>{what}</Box>
    </Box>
  )

  /**
   * The sound, notification and animation switches, and the rest's quiet stretch while the drawing moves. The desktop app draws a button's
   * label and nothing else, so the label is the icon alone, its struck-out
   * twin while off: a longer label widens the column and squeezes the drawing.
   */
  const toggles = (direction: 'row' | 'column') => (
    <Box key="toggles" flexDirection={direction} flexShrink={0} rowGap="xs" columnGap={1} {...(direction === 'column' ? { paddingTop: 'sm' as const } : {})}>
      {switchButton('toggle-sound', isSoundOn ? SOUND_ON : SOUND_OFF, t(isSoundOn ? 'toggles.sound.on' : 'toggles.sound.off'), () => void toggleSound($), direction)}
      {switchButton('toggle-notify', isNotifyOn ? NOTIFY_ON : NOTIFY_OFF, t(isNotifyOn ? 'toggles.notify.on' : 'toggles.notify.off'), () => void toggleNotify($), direction)}
      {switchButton('toggle-motion', isMotionOn ? MOTION_ON : MOTION_OFF, t(isMotionOn ? 'toggles.motion.on' : 'toggles.motion.off'), () => void toggleMotion($), direction)}
      {/* when the figures come to rest; with motion off they never move, so there is nothing to choose */}
      {isMotionOn &&
        switchButton(
          'cycle-rest',
          restMin === 0 ? REST_NEVER : REST_ON,
          restMin === 0 ? t('toggles.rest.never') : t('toggles.rest.after', { n: String(restMin) }),
          () => void cycleRest($),
          direction,
        )}
    </Box>
  )
  /**
   * A switch: its icon alone (the desktop draws a button's label and nothing else). Beside the drawing a card to its
   * right says, under the pointer, what it switches and how it stands; on the title's line it is the icon alone.
   */
  const switchButton = (key: string, icon: string, state: string, onPress: () => void, direction: 'row' | 'column') =>
    direction === 'row' ? (
      <Button key={key} label={icon} onPress={onPress} />
    ) : (
      <Box key={`${key}-wrap`} flexDirection="column">
        <Button key={key} label={icon} onPress={onPress} />
        {/* hidden until the pointer is over the switch: hover is scoped to the keyed Box around both */}
        <Box
          position="absolute"
          top={0}
          left={5}
          width={Math.min(tipWidth, 36)}
          display="none"
          hover={{ display: 'flex' }}
          flexDirection="column"
          borderStyle="round"
          borderColor={CONTEXT_COLOR}
          backgroundColor="#1b1726"
          paddingX={1}
        >
          <Text bold wrap="wrap">
            {state}
          </Text>
          <Text dimColor wrap="wrap">
            {t('toggles.hint')}
          </Text>
        </Box>
      </Box>
    )

  /** A folding section: a header that folds it, its arrow and bold title, over its rows; folded unless open by default. */
  const section = (id: string, title: string, rows: RenderChildren[], isOpenByDefault = false, note?: string) => {
    const isFolded = isOpenByDefault ? open.includes(id) : !open.includes(id)

    return (
      <Box key={`${id}-section`} flexDirection="column" rowGap="sm">
        <Box key={`${id}-head`} flexDirection="row" flexWrap="wrap" columnGap={1}>
          <Button key={id} plain label={title} onPress={() => toggle(id)}>
            {isFolded ? '▸ ' : '▾ '}
            <Text bold>{title}</Text>
          </Button>
          {note !== undefined && (
            <Text key={`${id}-count`} dimColor>
              {note}
            </Text>
          )}
        </Box>
        {!isFolded && (
          <Box flexDirection="column" rowGap="sm">
            {rows}
          </Box>
        )}
      </Box>
    )
  }

  /** Claude's own row: its state, and what it did this turn when unfolded. */
  const mainRow = () => {
    const m = squad.main
    const sessionTokens = sessionTokensOf(squad)
    const isMainOpen = open.includes('main')
    const isMainWorking = m.status === 'working'
    const doing =
      m.lastDetail !== undefined && m.lastDetail !== '' ? `${m.lastTool ?? ''} · ${m.lastDetail}` : (m.lastTool ?? t('main.thinking'))

    return (
      <Box key="main" flexDirection="column">
        {line(
          'main-row',
          <Text color={LOOK.main.color} bold={isMainWorking}>{`${isMainWorking ? '●' : '○'} Claude`}</Text>,
          <Text color={isMainWorking ? LOOK.main.color : undefined} dimColor={!isMainWorking} wrap="truncate-end">
            {isMainWorking ? workingText : t('main.idle')}
          </Text>,
          isMainWorking ? seconds(at - m.since) : '',
          isMainOpen,
          () => toggle('main'),
        )}
        {isOverReading(m) && (
          <Text dimColor wrap="truncate-end">{t('warn.overread.line', { n: m.reads.length })}</Text>
        )}
        {m.apiError !== undefined && (
          <Text color="#ff8a8a" wrap="truncate-end">{`⚠ ${m.apiError}`}</Text>
        )}
        {(m.skills?.length ?? 0) > 0 && (
          <Text color={SKILL_COLOR} dimColor wrap="truncate-end">{`✦ ${(m.skills ?? []).map(slotLabel).join(' · ')}`}</Text>
        )}
        {isMainOpen && (
          <Box flexDirection="column" paddingLeft={2}>
            <Text dimColor wrap="wrap">
              {isMainWorking ? tn(m.calls, 'main.working.one', 'main.working.other', { doing }) : t('main.waiting')}
            </Text>
            {m.log.map((entry, i) => (
              <Text key={`log-${i}`} dimColor wrap="truncate-end">
                {entry}
              </Text>
            ))}
            {m.lastTokens !== undefined && <Text dimColor wrap="wrap">{t('main.lastTurn', { tokens: tokenLine(m.lastTokens) })}</Text>}
            {sessionTokens !== '' && (
              <Text dimColor wrap="wrap">
                {t('main.sessionTokens', { tokens: sessionTokens })}
              </Text>
            )}
            {squad.notices.map((notice, i) => (
              <Text key={`notice-${i}`} dimColor wrap="truncate-end">
                {t('main.notice', { notice })}
              </Text>
            ))}
          </Box>
        )}
      </Box>
    )
  }

  /** One agent's row: who, its state or task, its time, model and rounds; its warnings; its brief, figures and report when unfolded. */
  const agentRow = (a: AgentRow) => {
    const isOpen = open.includes(a.id)
    const isRunning = a.status === 'running'
    const answer = a.answer ?? ''
    const rounds = a.rounds ?? 0
    // An agent that stopped to ask reads as asking, its questions first when unfolded, until it is woken again.
    const asks = isAsking(a)
    const questions = a.questions ?? []
    const meta = [seconds((a.endedAt ?? at) - a.startedAt), familyOf(a.model), rounds >= 1 ? `↻${rounds}` : undefined]
      .filter((part): part is string => part !== undefined && part !== '')
      .join(' · ')

    return (
      <Box key={`agent-row-${a.id}`} flexDirection="column">
        {line(
          `agent-${a.id}`,
          <Text
            color={a.status === 'stopped' ? undefined : LOOK[a.role].color}
            dimColor={a.status === 'stopped'}
            bold={isRunning}
          >
            {asks ? (
              <Text color={ASK} bold>
                ?
              </Text>
            ) : (
              STATUS_MARK[a.status]
            )}
            {` ${roleName(a.role)}`}
          </Text>,
          isRunning ? (
            <Text color={LOOK[a.role].color} wrap="truncate-end">
              {workingText}
            </Text>
          ) : asks ? (
            <Text color={ASK} wrap="truncate-end">
              {t('ask.count', { n: questions.length })}
            </Text>
          ) : (
            <Text dimColor wrap="truncate-end">
              {a.description}
            </Text>
          ),
          meta,
          isOpen,
          () => toggle(a.id),
        )}
        {a.warn !== undefined && (
          <Text color={WARN} wrap="truncate-end">{`⚠ ${a.warn}`}</Text>
        )}
        {a.bareReport !== undefined && (
          <Text color={WARN} wrap="truncate-end">{`⚠ ${t('warn.bareReport')}`}</Text>
        )}
        {isOverCost(a) && (
          // The last round's cost beside the total, once there was more than one round, and the advice by cause:
          // many continuations call for a fresh agent next time, cache reads for steps, otherwise a narrower brief.
          <Text color={WARN} wrap="wrap">
            {`⚠ ${t((a.continued ?? 0) === 0 || a.tokens === undefined ? 'warn.cost' : 'warn.cost.last', {
              usd: usdText(agentCost(a)),
              last: usdText(lastRoundCost(a)),
              cache: agentCacheShare(a),
              advice: t(`warn.cost.${costCauseOf(a)}`, { rounds: a.continued ?? 0 }),
            })}`}
          </Text>
        )}
        {rounds >= ROUNDS_LIMIT && (
          <Text color={WARN} wrap="truncate-end">{`⚠ ${t('warn.rounds', { n: rounds })}`}</Text>
        )}
        {(a.skills?.length ?? 0) > 0 && (
          <Text color={SKILL_COLOR} dimColor wrap="truncate-end">{`✦ ${(a.skills ?? []).map(slotLabel).join(' · ')}`}</Text>
        )}
        {isOpen && (
          <Box flexDirection="column" paddingLeft={2}>
            {questions.map((question, i) => (
              <Text key={`question-${a.id}-${i}`} color={ASK} wrap="wrap">
                {`${i + 1}. ${question}`}
              </Text>
            ))}
            <Text wrap="wrap">{a.description}</Text>
            <Text dimColor wrap="wrap">
              {[
                asks ? t('ask.count', { n: questions.length }) : statusText(a.status),
                isRunning ? a.lastTool : undefined,
                tn(a.calls, 'agent.tools.one', 'agent.tools.other'),
                a.tokens === undefined || freshOf(a.tokens) === 0 ? undefined : t('tokens.count', { n: kilo(freshOf(a.tokens)) }),
              ]
                .filter((part): part is string => part !== undefined && part !== '')
                .join(' · ')}
            </Text>
            <Text dimColor wrap="wrap">
              {a.prompt}
            </Text>
            {a.tokens !== undefined && <Text dimColor wrap="wrap">{t('agent.tokens', { line: tokenLine(a.tokens) })}</Text>}
            {a.endNote !== undefined && <Text dimColor wrap="wrap">{t('agent.end', { note: a.endNote })}</Text>}
            {answer !== '' && (
              <Box>
                <Button
                  key={`report-${a.id}`}
                  plain
                  dimColor
                  label={`${open.includes(`report-${a.id}`) ? '▾' : '▸'} ${t('agent.report')}`}
                  onPress={() => toggle(`report-${a.id}`)}
                />
              </Box>
            )}
            {answer !== '' && open.includes(`report-${a.id}`) && <Text wrap="wrap">{answer}</Text>}
            <Box flexDirection="row" flexWrap="wrap" columnGap={2}>
              {/* Only the terminal draws the main view `$.ui.view` moves; the apps draw their own transcript and deny it. */}
              {e.surface === 'terminal' && (
                <Button key={`view-${a.id}`} label={t('agent.view')} onPress={() => void viewAgent($, a.id)} />
              )}
              {answer !== '' && (
                <Button key={`copy-${a.id}`} label={t('agent.copy')} onPress={press => void copyText($, answer, press)} />
              )}
            </Box>
          </Box>
        )}
      </Box>
    )
  }

  /** The team's settings: delegation and each role's model and effort. */
  const configRows = (): RenderChildren[] => {
    // The Agent tool's team paragraph is read when a session first draws the tool: a change waits for the next one.
    const config: RenderChildren[] = []
    config.push(
      <Box key="team-foot" flexDirection="row" columnGap={1}>
        <Box flexShrink={0}>
          <Button key="delegation" label={isDelegating ? t('delegate.on') : t('delegate.off')} onPress={() => void toggleDelegation($)} />
        </Box>
        <Box flexGrow={1} flexShrink={1}>
          <Text dimColor wrap="wrap">
            {isDelegating ? t('delegate.hintOn') : t('delegate.hintOff')}
          </Text>
        </Box>
      </Box>,
    )
    // What each team role runs on: two buttons a role, read by the next spawn of its agent.
    const moved = TEAM_ROLES.filter(role => !isDefaultChoice(role, chosenModels[role]))
    config.push(
      <Box key="models" flexDirection="column" rowGap="sm">
        <Box flexDirection="column">
          <Text bold>{t('models.title')}</Text>
          <Text dimColor wrap="wrap">
            {t('models.hint')}
          </Text>
        </Box>
        {TEAM_ROLES.map(role => {
          const choice = chosenModels[role]

          // Each piece in a box of its own width, so the roles' columns line up; a narrow pane wraps them.
          return (
            <Box key={`models-${role}`} flexDirection="row" flexWrap="wrap" columnGap={1}>
              <Box width={ROLE_COLS} flexShrink={0}>
                <Text color={LOOK[role].color}>{roleName(role)}</Text>
              </Box>
              {/* The desktop app draws a button's label, so the label is the value itself: what the press changes. */}
              <Box width={MODEL_COLS} flexShrink={0}>
                <Button key={`model-${role}`} label={MODEL_LABEL[choice.model]} onPress={() => void cycleModel($, role)} />
              </Box>
              <Box width={EFFORT_COLS} flexShrink={0}>
                <Button key={`effort-${role}`} label={choice.effort} onPress={() => void cycleEffort($, role)} />
              </Box>
              {isDefaultChoice(role, choice) && (
                <Box flexShrink={0}>
                  <Text dimColor>{t('models.default')}</Text>
                </Box>
              )}
            </Box>
          )
        })}
        {moved.some(role => isCostlier(role, chosenModels[role])) && (
          <Text dimColor wrap="wrap">
            {t('models.costly')}
          </Text>
        )}
        {moved.length > 0 && (
          <Box>
            <Button key="models-reset" plain dimColor label={t('models.reset')} onPress={() => void resetModels($)} />
          </Box>
        )}
      </Box>,
    )

    return config
  }

  /** A row of small buttons choosing a card's sub-tab, the shown one pressed-looking; it wraps in a narrow pane. */
  const subRow = <K extends keyof typeof subs>(card: K, ids: readonly (typeof subs)[K][], labelOf: (id: (typeof subs)[K]) => string) => (
    <Box key={`subs-${card}`} flexDirection="row" flexWrap="wrap" columnGap={1} rowGap="xs">
      {ids.map(id => (
        <Button
          key={`sub-${card}-${id}`}
          {...(id === subs[card] ? { variant: 'primary' as const } : {})}
          label={labelOf(id)}
          onPress={() => void showSubTab($, card, id)}
        />
      ))}
    </Box>
  )

  /** A Team sub-tab's name: its role capitalized, with ● while one runs, ?N while some ask, else its runs. */
  const teamSubLabel = (id: TeamSub): string => {
    if (id === 'all') return t('sub.team.all')
    const name = roleName(id)
    const mine = id === 'main' ? [] : squad.agents.filter(a => a.role === id)
    const runs = squad.totals[id]?.runs ?? 0
    const askingHere = mine.filter(isAsking).length
    const badge =
      (id === 'main' ? squad.main.status === 'working' : mine.some(a => a.status === 'running'))
        ? '●'
        : askingHere > 0
          ? `?${askingHere}`
          : runs > 0
            ? String(runs)
            : ''

    return badge === '' ? name : `${name} ${badge}`
  }

  /** A Team sub-tab's one-line header: its model and effort, runs, tokens and rounds (Claude: its turns and tokens). */
  const roleHeader = (id: Exclude<TeamSub, 'all'>) => {
    const total = squad.totals[id] ?? { runs: 0, tokens: 0 }
    const parts =
      id === 'main'
        ? [tn(total.runs, 'tokens.turns.one', 'tokens.turns.other'), t('tokens.count', { n: kilo(total.tokens) })]
        : [
            MODEL_LABEL[chosenModels[id].model],
            chosenModels[id].effort,
            tn(total.runs, 'team.role.runs.one', 'team.role.runs.other'),
            t('tokens.count', { n: kilo(total.tokens) }),
            tn(
              squad.agents.filter(a => a.role === id).reduce((sum, a) => sum + (a.rounds ?? 0), 0),
              'team.role.rounds.one',
              'team.role.rounds.other',
            ),
          ]

    return (
      <Text key={`role-head-${id}`} wrap="wrap">
        <Text color={LOOK[id].color} bold>
          {roleName(id)}
        </Text>
        <Text dimColor>{` · ${parts.join(' · ')}`}</Text>
      </Text>
    )
  }

  /** The Team card: its sub-tabs, then everything (settings, actions) or one role's header and rows. */
  const teamBody = () => {
    const row = subRow('team', TEAM_SUBS, teamSubLabel)
    const sub = subs.team
    if (sub === 'all') {
      // The team's settings first, under the card's title; then what Claude and its agents do, and when.
      return [
        row,
        section(FOLD_CONFIG, t('section.config'), configRows(), true),
        section(FOLD_ACTIONS, t('section.actions'), [mainRow(), ...recent.map(agentRow)], false, actionsCount()),
      ]
    }
    if (sub === 'main') return [row, roleHeader(sub), mainRow()]
    const mine = [...squad.agents].reverse().filter(a => a.role === sub).slice(0, SHOWN_ROWS)

    return [
      row,
      roleHeader(sub),
      ...(mine.length === 0
        ? [
            <Text key="role-empty" dimColor wrap="wrap">
              {t('team.role.empty', { role: roleName(sub) })}
            </Text>,
          ]
        : mine.map(agentRow)),
    ]
  }

  // ----------------------------------------------------- the skills

  const isEditingSkills = open.includes(SKILLS_EDIT)
  const openPick = await read($, picker)
  // The pickers list them; the slots' tooltips take their descriptions.
  const allChoices = await read($, choices)
  // Built-ins count as installed (describe, isMissing) but are not offered.
  const choiceList = allChoices.filter(c => c.isBuiltin !== true)
  const describe = (name: string): string | undefined => {
    const said = allChoices.find(c => c.name === name)?.description

    return said === undefined || said === '' ? undefined : said
  }
  const filledSlots = slotNames.filter((one): one is string => one !== null).length
  const tipWidth = Math.min(e.props.bodyColumns - 2, Math.max(20, Math.min(52, e.props.bodyColumns - 6)))

  /** A cell of a button grid, with the full name (and what it does) shown while the pointer rests on it. */
  type Cell = { cell: RenderChildren; tip?: string; detail?: string }

  /**
   * Cells of `width` that wrap to the next row. Each cell is a keyed Box, so
   * the pointer over it reveals its tooltip: a card painted above the cell,
   * hidden otherwise, that moves nothing around it. A right-hand cell's card
   * opens leftwards so it stays inside the pane.
   */
  const grid = (key: string, cells: Cell[], width: string) => {
    const perRow = Math.max(1, Math.round(100 / Number.parseFloat(width)))

    return (
      <Box key={key} flexDirection="row" flexWrap="wrap" rowGap="xs">
        {cells.map(({ cell, tip, detail }, i) => (
          <Box key={`${key}-${i}`} width={width} paddingRight={1}>
            {cell}
            {tip !== undefined && (
              <Box
                position="absolute"
                top={detail === undefined ? -3 : -4}
                {...(i % perRow === perRow - 1 && perRow > 1 ? { right: 0 } : { left: 0 })}
                width={tipWidth}
                display="none"
                hover={{ display: 'flex' }}
                flexDirection="column"
                borderStyle="round"
                borderColor={SKILL_COLOR}
                backgroundColor="#1b1726"
                paddingX={1}
              >
                <Text bold wrap="truncate-end">
                  {tip}
                </Text>
                {detail !== undefined && (
                  <Text dimColor wrap="truncate-end">
                    {detail}
                  </Text>
                )}
              </Box>
            )}
          </Box>
        ))}
      </Box>
    )
  }

  /** The picker of one slot: its groups first, then a page of the chosen group's skills. Buttons only. */
  const pickerBody = (p: SlotPicker): RenderChildren[] => {
    // A pack's slot is named by the skill it held when the picker opened: its position may have moved since.
    const current = (p.pack === undefined ? slotNames[p.slot] : p.name) ?? null
    const groups = [...new Set(choiceList.map(c => groupOf(c.name)))].sort((a, b) =>
      a === NO_GROUP ? -1 : b === NO_GROUP ? 1 : a.localeCompare(b),
    )
    const head = (
      <Box key="pick-head" flexDirection="row" columnGap={2}>
        <Button key="skills-back" label={t('back')} onPress={() => void pickerBack($)} />
        <Box flexGrow={1} flexShrink={1}>
          <Text wrap="wrap">{`${pickTarget(p)}${p.group === undefined ? '' : ` · ${groupLabel(p.group)}`}`}</Text>
        </Box>
      </Box>
    )
    if (choiceList.length === 0) {
      return [
        head,
        <Text key="pick-none" dimColor wrap="wrap">
          {t('pick.none')}
        </Text>,
      ]
    }
    if (p.group === undefined) {
      return [
        head,
        <Text key="pick-hint" dimColor wrap="truncate-end">
          {current === null ? t('pick.plugin') : t('pick.pluginNow', { current })}
        </Text>,
        grid(
          'pick-groups',
          groups.map((group, i) => ({
            cell: (
              <Button
                key={`skills-group-${i}`}
                label={`${groupLabel(group)} (${choiceList.filter(c => groupOf(c.name) === group).length})`}
                onPress={() => void pickGroup($, group)}
              />
            ),
          })),
          '50%',
        ),
        ...(current === null
          ? []
          : [<Button key="skills-clear" plain dimColor label={t('pick.clear')} onPress={() => void choose($, null)} />]),
      ]
    }
    const inGroup = choiceList.filter(c => groupOf(c.name) === p.group)
    // A skill another slot of the same list holds (a pack's, or the loose ones) is marked and cannot go in twice.
    const heldElsewhere = new Set(
      p.pack === undefined
        ? slotNames.filter((n, i): n is string => n !== null && i !== p.slot)
        : (packList.find(one => one?.id === p.pack)?.skills ?? []).filter(n => n !== p.name),
    )
    const pages = Math.max(1, Math.ceil(inGroup.length / PICK_PAGE))
    const page = Math.min(p.page, pages - 1)
    const shown = inGroup.slice(page * PICK_PAGE, (page + 1) * PICK_PAGE)

    return [
      head,
      grid(
        'pick-skills',
        shown.map((c, i) => ({
          cell: (
            <Button
              key={`skills-choice-${i}`}
              {...(c.name === current ? { variant: 'primary' as const } : {})}
              {...(heldElsewhere.has(c.name) ? { dimColor: true } : isHiddenSkill(c.name, seenPlugins) ? { plain: true as const, dimColor: true } : {})}
              label={`${heldElsewhere.has(c.name) ? '✓ ' : isHiddenSkill(c.name, seenPlugins) ? '○ ' : ''}${slotLabel(c.name)}`}
              onPress={() => (heldElsewhere.has(c.name) ? undefined : void choose($, c.name))}
            />
          ),
          tip: c.name,
          ...(describe(c.name) === undefined ? {} : { detail: describe(c.name) }),
        })),
        '50%',
      ),
      ...(pages > 1
        ? [
            <Box key="pick-pages" flexDirection="row" columnGap={2} alignItems="center">
              {page > 0 && <Button key="skills-prev" label="◀" onPress={() => void turnPage($, -1)} />}
              <Text dimColor>{t('pick.page', { page: page + 1, pages })}</Text>
              {page < pages - 1 && <Button key="skills-next" label="▶" onPress={() => void turnPage($, 1)} />}
            </Box>,
          ]
        : []),
    ]
  }

  /** What a picker fills, in words: a loose slot, or a pack's. */
  const pickTarget = (p: SlotPicker): string => {
    if (p.pack === undefined) return t('pick.slot', { n: p.slot + 1 })
    const name = packList.find(one => one?.id === p.pack)?.name ?? ''

    return t('pick.packSlot', { name: name === '' ? t('pack.unnamed') : name, n: p.slot + 1 })
  }
  /** A slot's skill the session no longer has, once its list is known. */
  const isMissing = (name: string): boolean => allChoices.length > 0 && !allChoices.some(c => c.name === name)
  /** The pointer card of a skill slot: its whole name and what it does, or that it is gone. */
  const skillTip = (name: string | null): Omit<Cell, 'cell'> => {
    if (name === null) return {}
    const off = offPluginOf(name, seenPlugins)
    const detail = isHiddenSkill(name, seenPlugins)
      ? t('pack.hidden')
      : off !== undefined
        ? t('pack.off', { plugin: off.id })
        : isMissing(name)
          ? t('skill.missing')
          : describe(name)

    return detail === undefined ? { tip: name } : { tip: name, detail }
  }
  /** A skill off here: its plugin is off, or skillOverrides hides it from the model. */
  const isOff = (name: string): boolean => isHiddenSkill(name, seenPlugins) || offPluginOf(name, seenPlugins) !== undefined
  /** A slot's label: its short name, flagged when the skill is off or gone. */
  const skillLabel = (name: string): string => `${isOff(name) ? '○ ' : isMissing(name) ? '⚠ ' : ''}${slotLabel(name)}`

  /**
   * Eight loose slots in four rows of two, wide enough for a name. A press
   * picks or unpicks a slot's skill; an empty slot, or any slot in edit mode,
   * opens its picker instead. Resting the pointer on one shows its full name.
   */
  const looseBody = (): RenderChildren[] => {
    const cells = slotNames.map((name, i): Cell => {
      if (name === null || isEditingSkills) {
        return {
          cell: (
            <Button
              key={`slot-btn-${i}`}
              hotkey={String(i + 1)}
              {...(name === null ? { plain: true as const, dimColor: true } : {})}
              label={name === null ? '＋' : `✎ ${skillLabel(name)}`}
              onPress={() => void openPicker($, i)}
            />
          ),
          ...skillTip(name),
        }
      }
      const isPicked = picked.includes(name)

      // With the pane focused, keys 1 to 8 press the slots.
      return {
        cell: (
          <Button
            key={`slot-btn-${i}`}
            hotkey={String(i + 1)}
            {...(isPicked ? { variant: 'primary' as const } : {})}
            label={`${isPicked ? '● ' : ''}${skillLabel(name)}`}
            onPress={() => void toggleArmed($, name)}
          />
        ),
        ...skillTip(name),
      }
    })

    return [
      <Box key="loose-head" flexDirection="row" columnGap={2} alignItems="center">
        <Button key="skills-packs" label={t('packs.back')} onPress={() => void showSkills($, PACKS_VIEW)} />
        <Box flexGrow={1} flexShrink={1}>
          <Text dimColor wrap="wrap">
            {t('loose.head')}
          </Text>
        </Box>
      </Box>,
      grid('slots', cells, '50%'),
      <Box key="skills-foot" flexDirection="row" columnGap={2}>
        <Box flexShrink={0}>
          <Button
            key="skills-edit"
            label={isEditingSkills ? t('back') : t('edit')}
            onPress={() => void toggleSkillEdit($)}
          />
        </Box>
        <Box flexGrow={1} flexShrink={1}>
          <Text dimColor wrap="wrap">
            {isEditingSkills
              ? t('loose.hintEdit')
              : picked.length > 0
                ? t('loose.hintPicked')
                : filledSlots === 0
                  ? t('loose.hintEmpty')
                  : t('loose.hintPick')}
          </Text>
        </Box>
      </Box>,
    ]
  }

  /**
   * A group heading's tools in edit mode, at the row's right edge: up and down
   * among the groups shown (none at an end), rename, and ungroup, which asks
   * for a second press and leaves the group's packs under Other.
   */
  const groupTools = (id: string, named: readonly string[]): RenderChildren => {
    const at = named.indexOf(id)
    const isAsking = open.includes(groupUngroupAsk(id))

    return (
      <Box key={`group-tools-${id}`} flexDirection="row" flexWrap="wrap" columnGap={1} flexGrow={1} justifyContent="flex-end">
        {at > 0 && (
          <Button key={`group-up-${id}`} plain label={t('group.up')} onPress={() => void moveGroupBy($, id, -1)}>
            ▲
          </Button>
        )}
        {at >= 0 && at < named.length - 1 && (
          <Button key={`group-down-${id}`} plain label={t('group.down')} onPress={() => void moveGroupBy($, id, 1)}>
            ▼
          </Button>
        )}
        <Button key={`group-rename-${id}`} plain label={t('group.rename')} onPress={() => void toggleGroupRename($, id)}>
          ✎
        </Button>
        <Button
          key={`group-ungroup-${id}`}
          {...(isAsking ? {} : { plain: true as const, dimColor: true })}
          label={isAsking ? t('group.confirmUngroup') : t('group.ungroup')}
          onPress={() => void ungroup($, id)}
        />
      </Box>
    )
  }

  /**
   * The packs under their group headings, Other last with one ＋ for a new pack.
   * A heading folds its packs (kept across sessions) and, but in edit mode,
   * its box picks them all, or unpicks them all once all are picked; it shows
   * ☑ all, ☐ none, ⊟ some. Keys 1 to 9 press the first nine packs shown.
   */
  const groupedPacks = (
    shelves: PackShelf[],
    emptyCell: (i: number) => Cell,
    packCell: (pack: Pack, i: number, hotkey: { hotkey?: string }) => Cell,
  ): RenderChildren[] => {
    const empties = packList.flatMap((pack, i) => (pack === null ? [i] : []))
    const shown = shelves.some(shelf => shelf.group === null) || empties.length === 0 ? shelves : [...shelves, { group: null, packs: [] }]
    let keyed = 0
    // In edit mode a group's heading orders, renames and ungroups it; the order counts among the groups shown.
    const named = shown.flatMap(one => (one.group === null ? [] : [one.group.id]))

    return shown.map(({ group, packs: held }) => {
      const id = group?.id ?? 'other'
      const fold = packGroupFold(group?.id ?? null)
      const isFolded = open.includes(fold)
      const title = group?.name ?? t('packs.other')
      const ids = held.map(one => one.pack.id)
      const pickedHere = ids.filter(one => packIds.includes(one)).length
      const cells = isFolded
        ? []
        : [
            ...held.map(({ pack, slot }) => {
              keyed += 1

              return packCell(pack, slot, keyed <= 9 ? { hotkey: String(keyed) } : {})
            }),
            ...(group === null ? empties.slice(0, 1).map(emptyCell) : []),
          ]

      return (
        <Box key={`pack-shelf-${id}`} flexDirection="column" rowGap="xs">
          <Box flexDirection="row" flexWrap="wrap" columnGap={1} rowGap="xs">
            {!isEditingSkills && ids.length > 0 && (
              <Button
                key={`pack-group-pick-${id}`}
                plain
                label={pickedHere === 0 ? '☐' : pickedHere === ids.length ? '☑' : '⊟'}
                onPress={() => void toggleGroupPicks($, ids)}
              />
            )}
            <Button key={`pack-group-fold-${id}`} plain label={title} onPress={() => void toggleGroupFold($, fold)}>
              {isFolded ? '▸ ' : '▾ '}
              <Text bold>{title}</Text>
            </Button>
            {isEditingSkills && group !== null && groupTools(group.id, named)}
          </Box>
          {isEditingSkills && group !== null && open.includes(groupRenameField(group.id)) && (
            <Box>
              <Input
                key={`group-name-${group.id}`}
                label={t('group.nameLabel')}
                placeholder={t('pack.groupNamePlaceholder', { max: PACK_NAME_MAX })}
                value={group.name}
                submitLabel={t('group.save')}
                autoFocus
                onSubmit={typed => void renameGroup($, group.id, typed)}
              />
            </Box>
          )}
          {!isFolded && grid(`packs-${id}`, cells, '50%')}
        </Box>
      )
    })
  }

  /**
   * The pack slots, two to a row. A press picks or unpicks a pack; an empty
   * slot makes a new pack and opens it, and in edit mode a press opens the
   * pack to rename it or change its skills. Keys 1 to 9 press the first nine.
   */
  const packsBody = (): RenderChildren[] => {
    // An empty slot takes no key: a stray digit must not make a pack.
    const emptyCell = (i: number): Cell => ({
      cell: <Button key={`pack-btn-${i}`} plain dimColor label="＋" onPress={() => void createPack($, i)} />,
    })
    const packCell = (pack: Pack, i: number, hotkey: { hotkey?: string }): Cell => {
      const name = pack.name === '' ? t('pack.unnamed') : pack.name
      const held = pack.skills
      const missing = held.filter(isMissing).length
      const skillsTip =
        held.length === 0 ? t('pack.emptyTip') : `${held.map(slotLabel).join(', ')}${missing > 0 ? ` · ${tn(missing, 'pack.missing.one', 'pack.missing.other')}` : ''}`
      const tip = {
        tip: `${name} · ${tn(held.length, 'pack.skills.one', 'pack.skills.other')}`,
        // What the pack is for, when it says, before its skills.
        detail: pack.about === undefined ? skillsTip : `${pack.about} · ${skillsTip}`,
      }
      if (isEditingSkills) {
        return {
          cell: (
            <Button
              key={`pack-btn-${i}`}
              {...hotkey}
              label={`✎ ${name}`}
              onPress={() => void showSkills($, { kind: 'pack', id: pack.id })}
            />
          ),
          ...tip,
        }
      }
      const isPicked = packIds.includes(pack.id)
      const button = (
        <Button
          key={`pack-btn-${i}`}
          {...hotkey}
          {...(isPicked ? { variant: 'primary' as const } : {})}
          label={`${isPicked ? '● ' : ''}${missing > 0 ? '⚠ ' : ''}${name} (${held.length})`}
          onPress={() => void togglePack($, pack.id)}
        />
      )

      // Its zone in this project and its about are not drawn here: the Project tab's Summary lists the zones.
      return { cell: button, ...tip }
    }
    const filledPacks = packList.filter(one => one !== null).length
    const shelves = packShelves(packList, groupList)
    // With no group at all, the packs in their slots, keys by slot; one ＋, in the first free slot, makes the next.
    const firstFree = packList.indexOf(null)
    const body = !shelves.some(shelf => shelf.group !== null)
      ? [
          grid(
            'packs',
            packList.flatMap((pack, i) => (pack === null ? (i === firstFree ? [emptyCell(i)] : []) : [packCell(pack, i, i < 9 ? { hotkey: String(i + 1) } : {})])),
            '50%',
          ),
        ]
      : groupedPacks(shelves, emptyCell, packCell)

    return [
      ...body,
      <Box key="packs-foot" flexDirection="row" flexWrap="wrap" columnGap={2} rowGap="xs">
        <Box flexGrow={1} flexShrink={1}>
          <Text dimColor wrap="truncate-end">
            {isEditingSkills
              ? t('packs.hintEdit')
              : packsPicked > 0
                ? t('packs.hintPicked')
                : filledPacks === 0
                  ? t('packs.hintEmpty')
                  : t('packs.hintPick')}
          </Text>
        </Box>
        {isEditingSkills && filledPacks > 0 && <Button key="packs-organize" label={t('packs.organize')} onPress={press => void organizePacks($, press)} />}
        <Button
          key="skills-edit"
          label={isEditingSkills ? t('back') : t('edit')}
          onPress={() => void toggleSkillEdit($)}
        />
        <Button
          key="skills-loose"
          label={`${t('packs.loose')}${picked.length > 0 ? ` ●${picked.length}` : ''}`}
          onPress={() => void showSkills($, { kind: 'loose' })}
        />
        <Button
          key="skills-inactive"
          {...(inactiveCount === 0 ? { plain: true as const, dimColor: true } : {})}
          label={`${t('inactive.button')}${inactiveCount > 0 ? ` (${inactiveCount})` : ''}`}
          onPress={() => void showSkills($, { kind: 'inactive' })}
        />
      </Box>,
    ]
  }

  /**
   * One pack open: its name in a text field, saved as it is typed, and its
   * skills, each opening its picker, then one empty slot (＋) that adds a
   * skill while the pack has room; twenty slots a page. It can be picked from
   * here, and deleted with a second press.
   */
  const packBody = (id: string, asked: number): RenderChildren[] => {
    const pack = packList.find(one => one?.id === id) ?? null
    if (pack === null) return packsBody()
    const isPicked = packIds.includes(pack.id)
    const isAsking = open.includes(packDeleteAsk(pack.id))
    const slotList: (string | null)[] = pack.skills.length < PACK_SIZE ? [...pack.skills, null] : pack.skills
    const pages = Math.max(1, Math.ceil(slotList.length / PACK_PAGE))
    const page = Math.min(asked, pages - 1)
    const cells = slotList.slice(page * PACK_PAGE, (page + 1) * PACK_PAGE).map((name, j): Cell => {
      const i = page * PACK_PAGE + j

      return {
        cell: (
          <Button
            key={`pack-slot-${i}`}
            {...(name === null || isOff(name) ? { plain: true as const, dimColor: true } : {})}
            label={name === null ? '＋' : skillLabel(name)}
            onPress={() => void openPicker($, i, pack.id, name ?? undefined)}
          />
        ),
        ...skillTip(name),
      }
    })

    return [
      <Box key="pack-head" flexDirection="column" rowGap="xs">
        <Box>
          <Button key="pack-back" label={t('packs.back')} onPress={() => void showSkills($, PACKS_VIEW)} />
        </Box>
        <Box>
          <Input
            key="pack-name"
            label={t('pack.nameLabel')}
            placeholder={t('pack.namePlaceholder', { max: PACK_NAME_MAX })}
            value={pack.name}
            submitLabel={t('pack.save')}
            {...(pack.name === '' ? { autoFocus: true as const } : {})}
            onInput={typed => void setPackName($, pack.id, typed)}
            onSubmit={typed => void setPackName($, pack.id, typed, true)}
          />
        </Box>
      </Box>,
      packPlace(pack),
      grid('pack-slots', cells, '50%'),
      ...offRows(pack.skills, 'pack'),
      ...(pages > 1
        ? [
            <Box key="pack-pages" flexDirection="row" columnGap={2} alignItems="center">
              {page > 0 && <Button key="pack-prev" label="◀" onPress={() => void turnPackPage($, page - 1)} />}
              <Text dimColor>{t('pick.page', { page: page + 1, pages })}</Text>
              {page < pages - 1 && <Button key="pack-next" label="▶" onPress={() => void turnPackPage($, page + 1)} />}
            </Box>,
          ]
        : []),
      <Box key="pack-foot" flexDirection="row" flexWrap="wrap" columnGap={2} rowGap="xs">
        <Button
          key="pack-pick"
          {...(isPicked ? { variant: 'primary' as const } : {})}
          label={isPicked ? t('pack.picked') : t('pack.pick')}
          onPress={() => void togglePack($, pack.id)}
        />
        <Button
          key="pack-delete"
          {...(isAsking ? {} : { plain: true as const, dimColor: true })}
          label={isAsking ? t('pack.confirmDelete') : t('pack.delete')}
          onPress={() => void deletePack($, pack.id)}
        />
      </Box>,
    ]
  }

  /**
   * Where an open pack sits: its group, picked from Other, the groups and a
   * new one (named in a field that then makes it), and its place among its
   * group's packs, earlier or later, with no button at an end.
   */
  const packPlace = (pack: Pack): RenderChildren => {
    const NEW = '+new'
    const shelf = packShelves(packList, groupList).find(one => one.packs.some(held => held.pack.id === pack.id))
    const at = shelf?.packs.findIndex(held => held.pack.id === pack.id) ?? -1
    const count = shelf?.packs.length ?? 0
    const isNaming = open.includes(groupNewField(pack.id))
    const current = groupList.some(g => g.id === pack.groupId) ? (pack.groupId ?? '') : ''

    return (
      <Box key="pack-place" flexDirection="column" rowGap="xs">
        <Box flexDirection="row" flexWrap="wrap" columnGap={2} rowGap="xs" alignItems="center">
          <Select
            key="pack-group"
            label={t('pack.groupLabel')}
            value={isNaming ? NEW : current}
            options={[{ value: '', label: t('packs.other') }, ...groupList.map(g => ({ value: g.id, label: g.name })), { value: NEW, label: t('pack.groupNew') }]}
            onSelect={value => void (value === NEW ? toggleGroupNew($, pack.id, true) : setPackGroup($, pack.id, value))}
          />
          {at > 0 && <Button key="pack-earlier" plain label={t('pack.earlier')} onPress={() => void movePackBy($, pack.id, -1)} />}
          {at >= 0 && at < count - 1 && <Button key="pack-later" plain label={t('pack.later')} onPress={() => void movePackBy($, pack.id, 1)} />}
        </Box>
        {isNaming && (
          <Box>
            <Input
              key="pack-group-name"
              label={t('pack.groupNameLabel')}
              placeholder={t('pack.groupNamePlaceholder', { max: PACK_NAME_MAX })}
              value=""
              submitLabel={t('pack.groupCreate')}
              autoFocus
              onSubmit={typed => void (typed.trim() === '' ? toggleGroupNew($, pack.id, false) : setPackGroup($, pack.id, typed))}
            />
          </Box>
        )}
      </Box>
    )
  }

  /** One row per plugin off here that holds one of `skills`: its id and Enable, two lines so a narrow pane cuts nothing. */
  const offRows = (skills: readonly string[], key: string): RenderChildren[] =>
    seenPlugins.off
      .filter(p => p.skills.some(n => skills.includes(n)))
      .map(p => (
        <Box key={`${key}-off-${p.id}`} flexDirection="row" flexWrap="wrap" columnGap={2} alignItems="center">
          <Text dimColor wrap="wrap">{t('pack.off', { plugin: p.id })}</Text>
          <Button key={`${key}-enable-${p.id}`} label={t('enable.button')} onPress={() => void enablePlugin($, p.id, 'local')} />
        </Box>
      ))

  /** The skills skillOverrides hides from the model, as one read-only group with how to turn one back on. */
  const hiddenRows = (): RenderChildren[] =>
    hiddenSkills.length === 0
      ? []
      : [
          <Box key="inactive-hidden" flexDirection="column">
            <Text bold wrap="wrap">{t('inactive.hiddenTitle')}</Text>
            <Text dimColor wrap="wrap">{hiddenSkills.join(' · ')}</Text>
            <Text dimColor wrap="wrap">{t('inactive.hiddenHint')}</Text>
          </Box>,
        ]

  /**
   * The Inactive pack: read-only, the skills of each plugin off here, grouped
   * by plugin, each with Enable, then those skillOverrides hides, with no Enable.
   */
  const inactiveBody = (): RenderChildren[] => [
    <Box key="inactive-head" flexDirection="column" rowGap="xs">
      <Box>
        <Button key="pack-back" label={t('packs.back')} onPress={() => void showSkills($, PACKS_VIEW)} />
      </Box>
      <Text bold wrap="wrap">{t('inactive.title')}</Text>
      <Text dimColor wrap="wrap">{t('inactive.hint')}</Text>
    </Box>,
    ...(!seenPlugins.isRead
      ? [<Text key="inactive-wait" dimColor>{t('inactive.unread')}</Text>]
      : inactiveCount === 0
        ? [<Text key="inactive-none" dimColor>{t('inactive.none')}</Text>]
        : [
            ...seenPlugins.off.map(p => (
              <Box key={`inactive-${p.id}`} flexDirection="column">
                <Box flexDirection="row" flexWrap="wrap" columnGap={2} alignItems="center">
                  <Text bold wrap="wrap">{p.id}</Text>
                  <Button key={`inactive-enable-${p.id}`} label={t('enable.button')} onPress={() => void enablePlugin($, p.id, 'local')} />
                </Box>
                <Text dimColor wrap="wrap">{p.skills.map(slotLabel).join(' · ')}</Text>
              </Box>
            )),
            ...hiddenRows(),
          ]),
  ]

  /** The skills tab: a picker while one is open, else the view it is on. */
  const skillsBody = (): RenderChildren[] => {
    if (openPick !== null) return pickerBody(openPick)
    if (view.kind === 'loose') return looseBody()
    if (view.kind === 'inactive') return inactiveBody()
    if (view.kind === 'pack') return packBody(view.id, view.page ?? 0)

    return packsBody()
  }

  // ------------------------------------------------------- the jobs

  const rows = jobRows
  /** A row's title with what the job works on, when it is a recognised job ("maven · build · clean, install"). */
  const titleWithTarget = (r: (typeof rows)[number]): string => {
    const match = squad.jobs.find(j => j.id === r.id) ?? squad.shells.find(sh => sh.id === r.id)?.job

    return match === undefined ? r.title : jobTitle(match)
  }
  /** One line per job: its mark, what it is, a small bar while it runs, and how long. */
  const jobsBody = () =>
    rows.length === 0
      ? [
          <Text key="jobs-empty" dimColor>
            {t('jobs.empty')}
          </Text>,
        ]
      : rows.map(r => {
          const isRunning = r.state === 'running'
          const ownerColor = LOOK[r.owner?.role ?? 'main'].color
          const markColor = isRunning
            ? ownerColor
            : r.state === 'done'
              ? '#4caf50'
              : r.state === 'failed'
                ? '#ff5c5c'
                : undefined

          return (
            <Box key={`job-${r.id}`} flexDirection="column">
              <Box flexDirection="row" columnGap={1}>
                <Box flexShrink={0}>
                  <Text color={markColor} dimColor={r.state === 'stopped'} bold={isRunning}>
                    {isRunning ? spin : JOB_MARK[r.state]}
                  </Text>
                </Box>
                <Box flexGrow={1} flexShrink={1}>
                  <Text wrap="truncate-end" bold={isRunning} dimColor={r.state === 'stopped'}>
                    {titleWithTarget(r)}
                  </Text>
                </Box>
                <Box flexShrink={0}>
                  <Text dimColor>{seconds((r.endedAt ?? at) - r.startedAt)}</Text>
                </Box>
              </Box>
              {isRunning && (
                <Box flexDirection="row" columnGap={1} paddingLeft={2}>
                  {meter(`jobbar-${r.id}`, r.progress, ownerColor, JOB_METER)}
                  {r.progress !== undefined && <Text dimColor>{percentText(r.progress)}</Text>}
                </Box>
              )}
            </Box>
          )
        })

  // ------------------------------------------------------ the github

  /** A file or folder as a button that opens it; one that is not there is a dim `✗ name`. */
  const openButton = (one: { path: string; exists: boolean }, name: string): RenderChildren =>
    one.exists ? (
      <Button key={`open-${one.path}`} label={name} onPress={() => void openPath($, one.path)} />
    ) : (
      <Text key={`open-${one.path}`} dimColor>{`✗ ${name}`}</Text>
    )

  /**
   * The Summary's file buttons: this project's, then the person's own Claude files, each in a row that wraps;
   * the files that are not there are named together on one dim line under their row, not mixed in with the buttons.
   */
  const fileButtons = (): RenderChildren[] => {
    const here = paths.filter(one => one.group === 'project')
    const mine = paths.filter(one => one.group === 'global')
    const base = here[0]?.path.replace(/\/CLAUDE\.md$/, '')
    const nameOf = (path: string): string => (base !== undefined && path.startsWith(`${base}/`) ? path.slice(base.length + 1) : (path.split('/').pop() ?? path))
    const row = (id: string, title: string, list: typeof paths): RenderChildren[] => {
      if (list.length === 0) return []
      const present = list.filter(one => one.exists)
      const missing = list.filter(one => !one.exists)

      return [
        <Text key={`files-${id}-title`} bold>{title}</Text>,
        ...(present.length === 0
          ? []
          : [
              <Box key={`files-${id}`} flexDirection="row" flexWrap="wrap" columnGap={1}>
                {present.map(one => openButton(one, nameOf(one.path)))}
              </Box>,
            ]),
        ...(missing.length === 0
          ? []
          : [<Text key={`files-${id}-missing`} dimColor wrap="wrap">{t('project.files.missing', { names: missing.map(one => nameOf(one.path)).join(' · ') })}</Text>]),
      ]
    }

    return [...row('here', t('project.files.here'), here), ...row('global', t('project.files.global'), mine)]
  }

  /** The Summary's packs of this project: each picked pack, its zones on the line under it. */
  const packRows = (): RenderChildren[] => {
    const rows = packIds.flatMap(id => {
      const pack = packList.find(p => p !== null && p.id === id)
      if (pack === undefined || pack === null) return []
      const zone = packZones[id] ?? []

      return [
        <Box key={`packs-${id}`} flexDirection="column">
          <Text wrap="wrap">{pack.name === '' ? t('pack.unnamed') : pack.name}</Text>
          {pack.about !== undefined && <Text dimColor wrap="wrap">{pack.about}</Text>}
          <Text dimColor wrap="wrap">{zone.length === 0 ? t('project.local.noZone') : zone.join(', ')}</Text>
        </Box>,
      ]
    })
    // Packs given a zone here that are not picked: each can be picked from here.
    const zonedOnly = packList.filter((p): p is NonNullable<typeof p> => p !== null && !packIds.includes(p.id) && (packZones[p.id] ?? []).length > 0)
    const unpicked = zonedOnly.map(pack => (
      <Box key={`packs-zoned-${pack.id}`} flexDirection="row" flexWrap="wrap" columnGap={2} alignItems="center">
        <Text wrap="wrap">{pack.name === '' ? t('pack.unnamed') : pack.name}</Text>
        <Text dimColor wrap="wrap">{(packZones[pack.id] ?? []).join(', ')}</Text>
        <Button key={`pack-pick-${pack.id}`} label={t('project.packs.pick')} onPress={() => void togglePack($, pack.id)} />
      </Box>
    ))

    // Folded when the tab opens: the packs and their zones are long, and set once.
    return [
      section(FOLD_PROJECT_PACKS, t('project.packs.here'), [
        ...(rows.length === 0 ? [<Text key="packs-none" dimColor wrap="wrap">{t('project.local.none')}</Text>] : rows),
        ...(unpicked.length === 0 ? [] : [<Text key="packs-zoned-title" dimColor wrap="wrap">{t('project.packs.zonedOnly')}</Text>, ...unpicked]),
      ]),
    ]
  }

  /** The setup's step list: a box per step, all on until the person changes them, then Fill (Fill again while a fill waits unsent), Copy prompt and Back. */
  const stepList = (where: 'card' | 'summary'): RenderChildren => (
    <Box key={`setup-steps-${where}`} flexDirection="column">
      <Text dimColor wrap="wrap">{t('setup.stepsHint')}</Text>
      {SETUP_STEPS.map(step => (
        <Button key={`setup-step-${step}`} plain label={`${stepsChosen.includes(step) ? '☑' : '☐'} ${t(`setup.step.${step}`)}`} onPress={() => void toggleSetupStep($, step)} />
      ))}
      {isSetupWaiting && <Text wrap="wrap">{t('setup.inBox')}</Text>}
      <Box flexDirection="row" flexWrap="wrap" columnGap={2}>
        {isSetupWaiting ? (
          <Button key="setup-fill-again" variant="primary" label={t('setup.fillAgain')} onPress={() => void runSetup($, true)} />
        ) : (
          <Button key="setup-fill" variant="primary" label={t('setup.fill')} onPress={() => void runSetup($)} />
        )}
        <Button key="setup-copy" label={t('setup.copy')} onPress={press => void copySetupPrompt($, press)} />
        <Button key="setup-back" label={t('setup.back')} onPress={() => void closeSetupSteps($)} />
      </Box>
    </Box>
  )

  /** The Project card's Summary: the setup on top, then where the files and plugins stand. */
  const summaryRows = (): RenderChildren[] => [
    <Text key="setup-title" bold>{t('project.setupTitle')}</Text>,
    <Box key="setup-row" flexDirection="row" flexWrap="wrap" columnGap={2} alignItems="center">
      <Text dimColor wrap="wrap">{t(`project.setup.${setupState.kind}`)}</Text>
      <Button key="setup-again" label={t('project.setupAgain')} onPress={() => void openSetupSteps($, 'summary')} />
      {(setupState.kind === 'new' || setupState.kind === 'changed' || setupState.kind === 'dismissed') && (
        <Button key="setup-mark" label={t('project.setupMark')} onPress={() => void markSetUp($)} />
      )}
    </Box>,
    ...('isOff' in setupState && setupState.isOff === 'here'
      ? [
          <Box key="setup-off-row" flexDirection="row" flexWrap="wrap" columnGap={2} alignItems="center">
            <Text dimColor wrap="wrap">{t('project.setupOff')}</Text>
            <Button key="setup-offer-on" label={t('project.setupOn')} onPress={() => void offerSetupAgain($)} />
          </Box>,
        ]
      : []),
    <Box key="goal-row" flexDirection="row" flexWrap="wrap" columnGap={2} alignItems="center">
      <Text dimColor wrap="wrap">{t('project.goal')}</Text>
      <Button key="goal-fill" label={t('project.goalFill')} onPress={() => void fillGoal($)} />
    </Box>,
    ...(stepsAt === 'summary' ? [stepList('summary')] : []),
    ...(setupFailure === '' || isSetupDue ? [] : [<Text key="setup-failed" color={WARN} wrap="wrap">{setupFailure}</Text>]),
    ...fileButtons(),
    ...packRows(),
    <Text key="summary-plugins" dimColor wrap="wrap">
      {seenPlugins.isRead ? t('project.summary.plugins', { on: seenPlugins.on.length, off: seenPlugins.off.length }) : t('project.pluginsUnread')}
    </Text>,
    ...localRows(),
  ]

  /** The Summary's "This project": the plugins and skills set here, and the skills table (the packs have their own heading). */
  const localRows = (): RenderChildren[] => {
    const listed = (items: readonly string[]): string => (items.length === 0 ? t('project.local.none') : items.join(', '))
    // Folded when the tab opens: the plugins, the loaded skills and their warnings are long, and read now and then.
    const folded = (rows: RenderChildren[]): RenderChildren[] => [section(FOLD_PROJECT_LOCAL, t('project.local.title'), rows)]
    if (!local.isRead) return folded([<Text key="local-unread" dimColor wrap="wrap">{t('project.local.unread')}</Text>])
    // One row per plugin set here, with its On or Off; a project-scope row's tooltip says where the change is written.
    const pluginCells = local.plugins.map(p => ({
      cell: (
        <Box key={`local-plugin-row-${p.id}`} flexDirection="column">
          <Box flexDirection="row" flexWrap="wrap" columnGap={2} alignItems="center">
            <Text dimColor wrap="wrap">{t('project.local.plugin', { id: p.id, state: t(p.isOn ? 'project.plugin.on' : 'project.plugin.off'), scope: t(`project.local.scope.${p.scope}`) })}</Text>
            {/* this plugin's own row has no On/Off: turning it off would unload the pane */}
            {!isOwnPlugin(p.id) && <Button key={`local-plugin-${p.id}`} label={t(p.isOn ? 'project.local.turnOff' : 'project.local.turnOn')} onPress={() => void setLocalPlugin($, p.id, !p.isOn)} />}
          </Box>
          {pluginErrors[p.id] !== undefined && <Text color={WARN} wrap="wrap">{t('project.local.pluginFailed', { id: p.id, reason: pluginErrors[p.id] ?? '' })}</Text>}
        </Box>
      ),
      ...(p.scope === 'project' ? { tip: t('project.local.projectTip') } : {}),
    }))

    return folded([
      ...(local.plugins.length === 0
        ? [<Text key="local-plugins" dimColor wrap="wrap">{t('project.local.plugins', { plugins: listed([]) })}</Text>]
        : [<Text key="local-plugins" dimColor wrap="wrap">{t('project.local.pluginsTitle')}</Text>, grid('local-plugin-rows', pluginCells, '100%')]),
      ...loadedRows(local.skills, listed),
      local.hasSkillsTable ? (
        <Text key="local-table" dimColor wrap="wrap">{t('project.local.table.yes')}</Text>
      ) : (
        <Box key="local-table" flexDirection="row" flexWrap="wrap" columnGap={2} alignItems="center">
          <Text dimColor wrap="wrap">{t('project.local.table.no')}</Text>
          <Button key="local-table-propose" label={t('project.local.table.propose')} onPress={press => void proposeSkillsTable($, press)} />
        </Box>
      ),
    ])
  }

  /**
   * The names loaded more than once, grouped by the places they come from, in the order each set first appears. A
   * set's places are told once each, in a fixed order (project, yours, account, other, then plugins by name), so the
   * same places in another order make one line and one button each.
   */
  const twiceGroups = (twice: readonly { name: string; from: readonly string[] }[]): { key: string; from: readonly string[]; names: string[] }[] => {
    const order = ['project', 'user', 'account', 'other']
    const rank = (from: string): string => `${order.includes(from) ? order.indexOf(from) : 9}${from}`
    const groups = new Map<string, { key: string; from: readonly string[]; names: string[] }>()
    for (const one of twice) {
      const from = [...new Set(one.from)].sort((a, b) => rank(a).localeCompare(rank(b)))
      const key = from.join('+')
      const group = groups.get(key) ?? { key, from, names: [] }
      group.names.push(one.name)
      groups.set(key, group)
    }

    return [...groups.values()]
  }

  /** The skills the session has loaded: this project's by name, each origin's count and tokens, and the names loaded twice. */
  const loadedRows = (skills: ProjectLocal['skills'], listed: (items: readonly string[]) => string): RenderChildren[] => {
    if (skills === undefined) return [<Text key="local-skills-unread" dimColor wrap="wrap">{t('project.local.skills.unread')}</Text>]
    const count = (n: number): string => tn(n, 'project.local.skill.one', 'project.local.skill.other')
    const origin = (key: Key, id: string, part: { count: number; tokens: number }, more: Record<string, string> = {}): RenderChildren[] =>
      part.count === 0
        ? []
        : [<Text key={`local-${id}`} dimColor wrap="wrap">{t(key, { count: count(part.count), tokens: kilo(part.tokens), ...more })}</Text>]
    const source = (from: string): string => (from.startsWith('plugin:') ? t('project.local.from.plugin', { name: from.slice(7) }) : t(`project.local.from.${from}` as Key))
    const loaded = t('project.local.loaded', { count: count(skills.total), shown: skills.included, tokens: kilo(skills.tokens) })

    return [
      <Text key="local-skills" dimColor wrap="wrap">{t('project.local.skills', { skills: listed(skills.project) })}</Text>,
      <Text key="local-loaded" dimColor wrap="wrap">{loaded}</Text>,
      ...(skills.included < skills.total ? [<Text key="local-partial" dimColor wrap="wrap">{t('project.local.partial')}</Text>] : []),
      ...origin('project.local.user', 'user', skills.user),
      ...origin('project.local.account', 'account', skills.account, { names: skills.account.names.join(', ') }),
      ...origin('project.local.fromPlugins', 'plugins', skills.plugins, { plugins: tn(skills.plugins.plugins, 'project.local.plugin.one', 'project.local.plugin.other') }),
      ...origin('project.local.others', 'others', skills.others),
      ...twiceGroups(skills.twice).flatMap(group => {
        // One line per set of places the same skills come from, and a button per copy that has a folder on disk:
        // the folder is the place's, so one button opens it for every name on the line. The account's skills have none.
        const copies = group.from.flatMap(from => {
          const folder = local.folders?.[from]

          return folder === undefined ? [] : [<Button key={`twice-${group.key}-${from}`} label={source(from)} onPress={() => void openPath($, folder)} />]
        })

        return [
          <Text key={`local-twice-${group.key}`} color={WARN} wrap="wrap">
            {`⚠ ${t('project.local.twice', { names: group.names.join(', '), from: group.from.map(source).join(', ') })}`}
          </Text>,
          ...(copies.length === 0
            ? []
            : [
                <Box key={`local-twice-${group.key}-open`} flexDirection="row" flexWrap="wrap" columnGap={1}>
                  {copies}
                </Box>,
              ]),
        ]
      }),
    ]
  }

  /** The Project card's Files: one line each, its mark and name; unfolded, its plain path and, for a file that is there, its open button. */
  const filesRows = (): RenderChildren[] => {
    const group = (id: 'global' | 'project' | 'store', title: string): RenderChildren[] => {
      const rows = paths.filter(one => one.group === id)
      if (rows.length === 0) return []

      return [
        <Text key={`paths-${id}`} bold>{title}</Text>,
        ...rows.map(one => {
          const fold = fileFold(one.path)
          const isOpen = open.includes(fold)
          const name = one.path.split('/').pop() ?? one.path

          return (
            <Box key={`path-${one.path}`} flexDirection="column">
              <Box flexDirection="row" columnGap={1}>
                <Box flexGrow={1} flexShrink={1}>
                  <Text wrap="truncate-end">
                    <Text color={one.exists ? BRAND[3] : WARN}>{one.exists ? `✓ ${t('project.there')}` : `✗ ${t('project.missing')}`}</Text>
                    {` ${name}`}
                  </Text>
                </Box>
                <Button key={`${fold}-x`} plain dimColor label={isOpen ? '▾' : '▸'} onPress={() => toggle(fold)} />
              </Box>
              {isOpen && (
                <Box flexDirection="column" paddingLeft={2}>
                  <Box flexDirection="row" flexWrap="wrap" columnGap={1}>
                    {one.exists && openButton(one, t('project.file.open'))}
                    {one.exists && <Button key={`reveal-${one.path}`} label={t('project.file.reveal')} onPress={() => void openPath($, one.path, { isReveal: true })} />}
                    <Button key={`copy-path-${one.path}`} label={t('project.file.copy')} onPress={press => void copyText($, one.path, press)} />
                  </Box>
                  <Text dimColor wrap="wrap">{one.path}</Text>
                </Box>
              )}
            </Box>
          )
        }),
      ]
    }

    return [
      ...group('global', t('project.global')),
      ...group('project', t('project.here')),
      ...group('store', t('project.store')),
      <Text key="paths-hint" dimColor wrap="wrap">{t('project.copyHint')}</Text>,
    ]
  }

  /** The Project card's Plugins: one per line, its skills and on or off; an off one also names the packs' skills it costs. */
  const pluginRows = (): RenderChildren[] => {
    if (!seenPlugins.isRead) return [<Text key="plugins-unread" dimColor wrap="wrap">{t('project.pluginsUnread')}</Text>]
    if (seenPlugins.on.length + seenPlugins.off.length === 0) return [<Text key="plugins-none" dimColor wrap="wrap">{t('project.pluginsEmpty')}</Text>]
    const packSkills = new Set(packList.flatMap(p => (p === null ? [] : p.skills)))
    /** An on plugin's skills, counted from the session's list once it is known: theirs are named `<plugin>:<skill>`. */
    const countOf = (id: string): number | undefined => {
      if (choiceList.length === 0) return undefined
      const prefix = `${id.split('@')[0] ?? id}:`

      return choiceList.filter(c => c.name.startsWith(prefix)).length
    }
    const pluginLine = (id: string, count: number | undefined, isOn: boolean) => (
      <Text key={`plugin-${id}`} wrap="wrap">
        <Text color={isOn ? BRAND[3] : WARN}>{isOn ? '● ' : '○ '}</Text>
        {id}
        <Text dimColor>
          {` · ${[count === undefined ? undefined : tn(count, 'project.plugin.skills.one', 'project.plugin.skills.other'), t(isOn ? 'project.plugin.on' : 'project.plugin.off')]
            .filter((part): part is string => part !== undefined)
            .join(' · ')}`}
        </Text>
      </Text>
    )

    return [
      ...seenPlugins.on.map(id => pluginLine(id, countOf(id), true)),
      ...seenPlugins.off.map(p => {
        const lost = p.skills.filter(name => packSkills.has(name))

        return (
          <Box key={`plugin-off-${p.id}`} flexDirection="column">
            {pluginLine(p.id, p.skills.length, false)}
            {lost.length > 0 && (
              <Box paddingLeft={2}>
                <Text color={WARN} wrap="wrap">{t('project.plugin.packs', { skills: lost.map(slotLabel).join(', ') })}</Text>
              </Box>
            )}
          </Box>
        )
      }),
    ]
  }

  /** The Project card's Session: the context, compactions, auto-compaction, the last handover, and the strip's controls. */
  const sessionRows = (): RenderChildren[] => {
    const ctx = u.context
    const controls = [compactButton('session-'), handoverOffer('session-')].filter(one => one !== null)

    return [
      <Text key="session-context" wrap="wrap">
        {ctx === undefined
          ? t('session.context.unknown')
          : t('session.context', {
              percent: ctx.percent === undefined ? '--' : percentText(ctx.percent),
              used: ctx.tokens === undefined ? '--' : roundTokens(ctx.tokens),
              limit: roundTokens(ctx.limit?.tokens ?? ctx.window),
            })}
      </Text>,
      <Text key="session-compactions" dimColor wrap="wrap">{t('session.compactions', { n: counted.compactions })}</Text>,
      <Text key="session-auto" dimColor wrap="wrap">{t(isAutoCompact ? 'session.autoCompact.on' : 'session.autoCompact.off')}</Text>,
      <Text key="session-handover" dimColor wrap="wrap">
        {handover === undefined
          ? t('session.handover.none')
          : t(handover.delivered ? 'session.handover.delivered' : 'session.handover.waiting', { when: resetClock(handover.at, at) ?? '' })}
      </Text>,
      <Box key="session-controls" flexDirection="row" flexWrap="wrap" columnGap={2} rowGap="xs">
        {controls}
      </Box>,
    ]
  }

  /** The Project card: its sub-tabs, then the shown one. */
  const projectBody = (): RenderChildren[] => {
    const row = subRow('project', PROJECT_SUBS, id => t(`sub.project.${id}`))
    const sub = subs.project
    if (sub === 'files') return [row, ...filesRows()]
    if (sub === 'plugins') return [row, ...pluginRows()]
    if (sub === 'session') return [row, ...sessionRows()]

    return [row, ...summaryRows()]
  }

  const githubBody = () => {
    if (g.state === 'unknown') {
      return [
        <Text key="git-wait" dimColor>
          {t('git.looking')}
        </Text>,
      ]
    }
    if (g.state === 'none') {
      return [
        <Text key="git-none" dimColor wrap="wrap">
          {t('git.none')}
        </Text>,
      ]
    }
    const out: RenderChildren[] = []
    if (g.state === 'error') {
      out.push(
        <Box key="git-error-row" flexDirection="row" columnGap={1}>
          <Box flexShrink={0}>
            <Button key="git-refresh" plain dimColor label={g.isLoading ? '…' : '↻'} onPress={() => void refreshGit($, true)} />
          </Box>
          <Box flexGrow={1} flexShrink={1}>
            <Text key="git-error" color={WARN} wrap="truncate-end">
              {t('git.error', { error: g.error ?? t('git.noAnswer') })}
            </Text>
          </Box>
        </Box>,
      )
    } else {
      out.push(
        <Box key="git-where" flexDirection="column">
          <Box flexDirection="row" columnGap={1}>
            <Box flexShrink={0}>
              <Button
                key="git-refresh"
                plain
                dimColor
                label={g.isLoading ? '…' : '↻'}
                onPress={() => void refreshGit($, true)}
              />
            </Box>
            <Box flexGrow={1} flexShrink={1}>
              <Text color={GIT_COLOR} wrap="truncate-end">{`⎇ ${g.branch ?? (g.detached === true ? t('git.detached') : '?')}`}</Text>
            </Box>
          </Box>
          {(g.ahead > 0 || g.behind > 0 || g.dirty > 0) && (
            <Box flexDirection="row" flexWrap="wrap" columnGap={2} paddingLeft={2}>
              {(g.ahead > 0 || g.behind > 0) && <Text dimColor>{`↑${g.ahead} ↓${g.behind}`}</Text>}
              {g.dirty > 0 && <Text color={WARN}>{t('git.dirty', { n: g.dirty })}</Text>}
            </Box>
          )}
        </Box>,
      )
      if (g.repo !== undefined) {
        const base = `https://github.com/${g.repo}`
        const branch = g.branch
        // Each segment encoded on its own: a branch's slashes are part of the path.
        const branchPath = branch?.split('/').map(encodeURIComponent).join('/')
        const canOpenPr = g.pr === undefined && branch !== undefined && !DEFAULT_BRANCHES.has(branch)
        out.push(
          <Box key="git-links" flexDirection="row" flexWrap="wrap" columnGap={2}>
            <Link key="link-repo" href={base} label="Repo" />
            {branchPath !== undefined && <Link key="link-branch" href={`${base}/tree/${branchPath}`} label={t('link.branch')} />}
            <Link key="link-issues" href={`${base}/issues`} label="Issues" />
            <Link key="link-pulls" href={`${base}/pulls`} label="PRs" />
            <Link key="link-actions" href={`${base}/actions`} label="Actions" />
            {canOpenPr && branchPath !== undefined && (
              <Link key="link-new-pr" href={`${base}/compare/${branchPath}?expand=1`} label={t('link.newPr')} />
            )}
          </Box>,
        )
      }
      if (g.pr !== undefined) {
        const review = reviewText(g.pr.review)
        const c = g.pr.checks
        out.push(
          <Box key="git-pr" flexDirection="column">
            <Box flexDirection="row" flexWrap="wrap" columnGap={2}>
              <Link key="pr-link" href={g.pr.url} label={`#${g.pr.number}`} />
              {g.pr.ended !== undefined && (
                <Text dimColor>{g.pr.ended === 'merged' ? t('pr.merged') : t('pr.closed')}</Text>
              )}
              {g.pr.ended === undefined && c.ok > 0 && <Text color="#4caf50">{`✓ ${c.ok}`}</Text>}
              {g.pr.ended === undefined && c.failed > 0 && <Text color="#ff5c5c">{`✗ ${c.failed}`}</Text>}
              {g.pr.ended === undefined && c.pending > 0 && <Text color={WARN}>{`● ${c.pending}`}</Text>}
              {review !== undefined && <Text dimColor>{review}</Text>}
            </Box>
            <Box paddingLeft={2}>
              <Text wrap="truncate-end" dimColor={g.pr.isDraft}>
                {g.pr.title}
              </Text>
            </Box>
          </Box>,
        )
        // A red check links straight to its log: what broke, one click away.
        if (g.pr.ended === undefined && c.firstFailure !== undefined) {
          out.push(
            <Box key="git-failure" flexDirection="row" flexWrap="wrap" columnGap={2}>
              <Text color="#ff5c5c" wrap="wrap">{`✗ ${c.firstFailure.name}`}</Text>
              <Link key="failure-link" href={c.firstFailure.url} label={t('link.whatFailed')} />
            </Box>,
          )
        }
      } else if (g.run !== undefined) {
        const run = runMark(g.run)
        out.push(
          <Box key="git-run" flexDirection="row" flexWrap="wrap" columnGap={2}>
            <Text color={run.color} wrap="wrap">{`${run.mark} ${g.run.name} ${run.text}`}</Text>
            {g.run.url !== '' && (
              <Link key="run-link" href={g.run.url} label={run.mark === '✗' ? t('link.whatFailed') : t('link.view')} />
            )}
          </Box>,
        )
      }
      if (g.reviewRequested > 0 || g.mine > 0) {
        // Each count opens its own list on GitHub, across every repository.
        out.push(
          <Box key="git-counts" flexDirection="row" flexWrap="wrap" columnGap={2}>
            {g.reviewRequested > 0 && (
              <Link
                key="link-review"
                href="https://github.com/pulls/review-requested"
                label={tn(g.reviewRequested, 'git.reviewRequested.one', 'git.reviewRequested.other')}
              />
            )}
            {g.mine > 0 && (
              <Link
                key="link-mine"
                href="https://github.com/pulls"
                label={tn(g.mine, 'git.mine.one', 'git.mine.other')}
              />
            )}
          </Box>,
        )
      }
      if (g.remoteError !== undefined) {
        out.push(
          <Text key="git-remote-error" color={WARN} wrap="wrap">
            {g.remoteError}
          </Text>,
        )
      }
    }
    const last = g.ops[g.ops.length - 1]
    if (last !== undefined) {
      out.push(
        <Box key="git-op" flexDirection="row" flexWrap="wrap" columnGap={2}>
          <Text dimColor wrap="wrap">{`${clockText(last.at)} Claude: ${last.text}`}</Text>
          {last.url !== undefined && <Link key="op-link" href={last.url} label={t('link.open')} />}
        </Box>,
      )
    }

    return out
  }

  // ------------------------------------------------------- the usage

  const usageBody = () => {
    const rows: RenderChildren[] = []
    // A swatch is the legend's coloured square; one without a colour is drawn dim.
    const stat = (key: string, left: string, right: string, swatch?: { color?: string }) => (
      <Box key={key} flexDirection="row" columnGap={1}>
        <Box flexGrow={1} flexShrink={1}>
          <Text wrap="truncate-end">
            {swatch !== undefined && <Text {...(swatch.color === undefined ? { dimColor: true } : { color: swatch.color })}>■ </Text>}
            {left}
          </Text>
        </Box>
        {right !== '' && (
          <Box flexShrink={0}>
            <Text dimColor>{right}</Text>
          </Box>
        )}
      </Box>
    )
    /**
     * A section that folds: its header (arrow, title and the figure beside it) is the button, then the rows `always`
     * shows, then the rest while unfolded. Folded when the tab opens unless open by default.
     */
    const fold = (id: string, title: string, rows: RenderChildren[], opts: { figure?: string; isOpenByDefault?: boolean; always?: RenderChildren[] } = {}) => {
      const isOpen = opts.isOpenByDefault === true ? !open.includes(id) : open.includes(id)
      const figure = opts.figure ?? ''

      return (
        <Box key={`${id}-section`} flexDirection="column" rowGap="xs">
          <Box flexDirection="row">
            <Button key={id} plain label={title} onPress={() => toggle(id)}>
              {isOpen ? '▾ ' : '▸ '}
              <Text color={USAGE_COLOR} bold>{title}</Text>
              {figure !== '' && <Text dimColor>{`  ${figure}`}</Text>}
            </Button>
          </Box>
          {opts.always}
          {isOpen && rows}
        </Box>
      )
    }
    /** The biggest few of a list and the rest summed, each with its tokens (and how many it groups). */
    const list = (key: string, title: string, items: readonly StatItem[], extra?: string) => {
      if (items.length === 0) return null
      const { top, rest } = topRest(items)

      return (
        <Box key={key} flexDirection="column">
          <Text dimColor>{title}</Text>
          {top.map((one, i) => stat(`${key}-${i}`, one.count === undefined ? one.name : `${one.name} ×${one.count}`, kilo(one.tokens)))}
          {rest !== undefined && stat(`${key}-rest`, t('usage.more', { n: rest.count }), kilo(rest.tokens))}
          {extra !== undefined && <Text dimColor wrap="truncate-end">{extra}</Text>}
        </Box>
      )
    }

    /** "Compact at": the window buttons (they run `/autocompact`), then what the window is now and where it comes from. */
    const compactRow = () => {
      const max = compactMax(comp.modelWindow)
      const isFixed = comp.env !== undefined
      const isPreset = COMPACT_PRESETS.includes(comp.window)
      const sourceKey = comp.source === undefined ? undefined : COMPACT_SOURCE_KEYS[comp.source]

      return (
        fold(FOLD_USAGE.compact, t('compact.title'), [
          comp.hasCommand && (
          <Box key="compact-row" flexDirection="row" flexWrap="wrap" columnGap={1} rowGap="xs">
            {COMPACT_PRESETS.map(v => {
              const isOff = isFixed || v > max

              return (
                <Box key={`compact-cell-${v}`}>
                  <Button
                    key={`compact-${v}`}
                    label={compactLabel(v)}
                    {...(comp.window === v ? { variant: 'primary' as const } : {})}
                    {...(isOff ? { dimColor: true } : {})}
                    onPress={() => pickCompact($, v)}
                  />
                  {v > max && (
                    <Box
                      position="absolute"
                      top={-3}
                      left={0}
                      width={tipWidth}
                      display="none"
                      hover={{ display: 'flex' }}
                      flexDirection="column"
                      borderStyle="round"
                      borderColor={USAGE_COLOR}
                      backgroundColor="#1b1726"
                      paddingX={1}
                    >
                      <Text wrap="wrap">{t('compact.tooBig', { window: compactLabel(max) })}</Text>
                    </Box>
                  )}
                </Box>
              )
            })}
            <Button
              key="compact-custom"
              label={isPreset || comp.window <= 0 ? t('compact.custom') : t('compact.custom.value', { value: compactLabel(comp.window) })}
              {...(!isPreset && comp.window > 0 ? { variant: 'primary' as const } : {})}
              {...(isFixed ? { dimColor: true } : {})}
              onPress={() => toggleCompactInput($)}
            />
          </Box>
          ),
          comp.hasCommand && comp.draft !== undefined && (
            <Box key="compact-field">
              <Input
                key="compact-input"
                label={t('compact.input.label')}
                placeholder={t('compact.input.placeholder')}
                value={comp.draft}
                submitLabel={t('compact.input.save')}
                onInput={typed => void typeCompact($, typed)}
                onSubmit={typed => void submitCompact($, typed)}
              />
            </Box>
          ),
          isFixed && <Text key="compact-env" dimColor wrap="wrap">{t('compact.env', { name: COMPACT_ENV })}</Text>,
          comp.window > 0 && sourceKey !== undefined && (
            <Text key="compact-now" dimColor wrap="wrap">
              {t('compact.now', { value: compactLabel(comp.window), source: t(sourceKey, { name: COMPACT_ENV }) })}
            </Text>
          ),
          comp.hasCommand && comp.model !== undefined && <Text key="compact-scope" dimColor wrap="wrap">{t('compact.scope', { model: comp.model })}</Text>,
        ])
      )
    }

    /** "Measurement": what the trial ledger keeps, and its switch; the AGENT_TEAM_MEASURE variable set, only that it forces it on. */
    // The team's history by role and model, from the session log: what a default model is chosen on.
    const rolesRow = () => {
      if (history.rows.length === 0) return null
      const money = (usd: number): string => (usd >= 0.01 ? `$${usd.toFixed(2)}` : '<$0.01')

      return fold(FOLD_USAGE.roles, t('usage.roles'), [
          ...history.rows.map(r => {
            const model = MODEL_LABEL[r.model as TeamModel] ?? `${r.model.charAt(0).toUpperCase()}${r.model.slice(1)}`
            const figures = [
              `${r.runs}×`,
              `↻ ${(r.rounds / r.runs).toFixed(1)}`,
              kilo(Math.round(r.tokens / r.runs)),
              money(r.usd / r.runs),
              ...(r.asking > 0 ? [`? ${r.asking}`] : []),
            ].join(' · ')

            return (
              <Box key={`usage-role-${r.role}-${r.model}`} flexDirection="column">
                <Text wrap="truncate-end">{`${roleName(r.role as Role)} · ${model}`}</Text>
                <Text dimColor wrap="wrap">{figures}</Text>
              </Box>
            )
          }),
          <Text key="usage-roles-method" dimColor wrap="wrap">{t('usage.roles.method', { sessions: history.sessions })}</Text>,
        ])
    }

    // Where the tab's counts and estimates end, what Claude Code measures itself.
    const measuresRow = () => (
      <Text key="usage-measures" dimColor wrap="wrap">
        {t('usage.measures')}
      </Text>
    )
    const measureRow = () => {
      const isForced = isMeasuringForced()

      return fold(FOLD_USAGE.measure, t('measure.title'), [
          <Text key="measure-about" dimColor wrap="wrap">{t('measure.about', { file: LEDGER_FILE })}</Text>,
          isForced ? (
            <Text key="measure-forced" wrap="wrap">{t('measure.forced', { name: 'AGENT_TEAM_MEASURE' })}</Text>
          ) : (
            <Box key="measure-switch" flexDirection="row">
              <Button
                key="toggle-measure"
                label={t(isMeasureOn ? 'measure.on' : 'measure.off')}
                {...(isMeasureOn ? { variant: 'primary' as const } : {})}
                onPress={() => void toggleMeasure($)}
              />
            </Box>
          ),
        ])
    }

    const hasTokens = counted.turns > 0 || inTokens(counted) + counted.output > 0
    const spend = spendParts(squad)
    const tools = toolItems(counted.tools)
    const hasSpend = spend.parts.length > 0 || tools.length > 0 || counted.top.length > 0
    if (!hasTokens && !hasSpend && counted.context === undefined) {
      return [<Text key="usage-none" dimColor wrap="wrap">{t('usage.none')}</Text>, rolesRow(), measureRow(), measuresRow()]
    }

    // 1. What the session moved: tokens in and out, how much came from the cache.
    if (hasTokens) {
      const share = cacheShare(counted)
      rows.push(
        fold(FOLD_USAGE.tokens, t('usage.tokens'), [
          <Text key="usage-tokens-line" wrap="wrap">
            {t('usage.tokens.line', { input: kilo(inTokens(counted)), output: kilo(counted.output) })}
          </Text>,
          <Text key="usage-tokens-more" dimColor wrap="wrap">
            {[
              share === undefined ? '' : t('usage.cache', { percent: percentText(share) }),
              tn(counted.turns, 'tokens.turns.one', 'tokens.turns.other'),
              counted.compactions > 0 ? tn(counted.compactions, 'usage.compactions.one', 'usage.compactions.other') : '',
            ]
              .filter(part => part !== '')
              .join(' · ')}
          </Text>,
        ], { isOpenByDefault: true }),
      )
    }

    // 2. The context now: a stacked bar, its legend, and the biggest items under it.
    const ctx = counted.context
    if (ctx === undefined) {
      rows.push(
        <Box key="usage-context" flexDirection="column">
          <Text color={USAGE_COLOR} bold>{t('usage.context')}</Text>
          <Text dimColor wrap="wrap">{t('usage.context.waiting')}</Text>
        </Box>,
      )
    } else {
      const SHADES = [CONTEXT_COLOR, BRAND[0], BRAND[1], BRAND[3], SKILL_COLOR, USAGE_COLOR, '#8fbf6a', '#5b8def']
      let usedAt = 0
      const painted = ctx.rows.map(row => {
        const color = row.kind === 'used' ? (SHADES[usedAt++ % SHADES.length] ?? CONTEXT_COLOR) : row.kind === 'buffer' ? '#6b6578' : undefined
        const name = row.kind === 'free' ? t('usage.free') : row.kind === 'buffer' ? t('usage.buffer') : row.name

        return { ...row, color, name }
      })
      const barWidth = Math.min(40, Math.max(4, e.props.bodyColumns - 8))
      const groups = [
        list('usage-skills', t('usage.skills'), ctx.skills),
        list('usage-mcp', t('usage.mcp'), ctx.mcp, ctx.mcpDeferred > 0 ? t('usage.mcp.deferred', { n: ctx.mcpDeferred }) : undefined),
        list('usage-memory', t('usage.memory'), ctx.memory),
        list('usage-agents', t('usage.agents'), ctx.agents),
      ].filter(one => one !== null)
      // The bar and its colours stay in sight; what each item weighs unfolds under them.
      rows.push(
        fold(
          FOLD_USAGE.context,
          `${t('usage.context')} · ${percentText(u.context?.percent ?? contextPercent(ctx))}`,
          groups.length === 0 ? [] : [<Box key="usage-items" flexDirection="column" rowGap="xs">{groups}</Box>],
          {
            figure: t('usage.context.size', { used: roundTokens(ctx.used), window: roundTokens(ctx.window) }),
            always: [
              <Box key="usage-bar" flexDirection="row" flexShrink={0}>
                {barCells(painted, barWidth)
                  .filter(seg => seg.cells > 0)
                  .map(seg => (
                    <Text key={`seg-${seg.name}`} {...(seg.color === undefined ? { dimColor: true } : { color: seg.color })}>
                      {TRACK.repeat(seg.cells)}
                    </Text>
                  ))}
              </Box>,
              <Box key="usage-legend" flexDirection="column">
                {painted.map(row =>
                  stat(`legend-${row.name}`, row.name, kilo(row.tokens), row.color === undefined ? {} : { color: row.color }),
                )}
              </Box>,
            ],
          },
        ),
      )
    }

    // The compaction window: where the context is compacted, set from here.
    if (ctx !== undefined && comp.modelWindow > 0) rows.push(compactRow())

    // 3. Where it goes: each role (the line moved here from the team tab), the tools whose results weigh most, the costliest turns.
    if (hasSpend) {
      const spendRows: RenderChildren[] = []
      if (spend.parts.length > 0) {
        spendRows.push(
          <Box key="team-spend" flexDirection="row" flexWrap="wrap" columnGap={2}>
            <Text dimColor>{t('spend.label')}</Text>
            {spend.parts.map(p => (
              <Text key={`spend-${p.role}`} color={LOOK[p.role].color} dimColor>
                {p.text}
              </Text>
            ))}
            {spend.share !== '' && <Text dimColor>{spend.share}</Text>}
          </Box>,
        )
      }
      spendRows.push(list('usage-tools', t('usage.tools'), tools))
      if (counted.top.length > 0) {
        spendRows.push(
          <Box key="usage-turns" flexDirection="column">
            <Text dimColor>{t('usage.turns')}</Text>
            {counted.top.map(turn => (
              <Box key={`turn-${turn.n}`} flexDirection="column">
                {stat(`turn-${turn.n}-row`, t('usage.turn', { n: turn.n }), `${kilo(turn.tokens)} · ${seconds(turn.ms)}`)}
                {turn.prompt !== undefined && (
                  <Box paddingLeft={2}>
                    <Text dimColor wrap="truncate-end">{turn.prompt}</Text>
                  </Box>
                )}
              </Box>
            ))}
          </Box>,
        )
      }
      rows.push(fold(FOLD_USAGE.spend, t('usage.spend'), spendRows))
    }

    // 4. What the kit cost and what the team saved, both estimates, with the method said in one line.
    const coordination = counted.coordination ?? 0
    const hasTeam = Object.keys(counted.team ?? {}).length > 0
    if (coordination > 0 || hasTeam) {
      const savings = savingsOf(counted)
      rows.push(
        fold(FOLD_USAGE.savings, t('usage.savings'), [
          hasTeam && <Text key="usage-savings-line" wrap="wrap">{t('usage.savings.line', savingsTexts(savings))}</Text>,
          coordination > 0 && stat('usage-coordination', t('usage.coordination'), `≈ ${kilo(coordination)}`),
          coordination > 0 && counted.turns > 0 && stat('usage-coordination-turn', t('usage.coordination.turn'), `≈ ${kilo(Math.round(coordination / counted.turns))}`),
          hasTeam && <Text key="usage-savings-method" dimColor wrap="wrap">{t('usage.savings.method', { date: savings.priceTableDate })}</Text>,
        ]),
      )
    }

    // 5. The team by role and model, from the session log.
    rows.push(rolesRow())

    // 6. Measurement: the trial ledger's switch.
    rows.push(measureRow())

    // 7. What Claude Code measures itself, where the figures above are the kit's own counts and estimates.
    rows.push(measuresRow())

    return rows
  }

  // One tab at a time under the drawing: each button names its card and,
  // when there is news there, a short count, so a hidden tab still speaks.
  const ctxPercent = u.context?.percent ?? (counted.context === undefined ? 0 : contextPercent(counted.context))
  const TAB_LOOK: Record<CardId, { label: string; accent: string; badge: string }> = {
    // Agents waiting for answers speak from a hidden tab too.
    team: { label: t('tab.team'), accent: BRAND[0], badge: [busy > 0 ? `●${busy}` : '', asking > 0 ? `?${asking}` : ''].filter(b => b !== '').join(' ') },
    skills: { label: t('tab.skills'), accent: SKILL_COLOR, badge: picked.length + packsPicked > 0 ? `✦${picked.length + packsPicked}` : '' },
    jobs: { label: t('tab.jobs'), accent: BRAND[1], badge: runningJobs.length > 0 ? `⟳${runningJobs.length}` : '' },
    github: { label: t('tab.github'), accent: BRAND[2], badge: ci?.mark ?? '' },
    // Only a context nearly full speaks from a hidden tab.
    usage: { label: t('tab.usage'), accent: USAGE_COLOR, badge: ctxPercent >= COMPACT_AT ? percentText(ctxPercent) : '' },
    // A project not set up, or changed since, speaks from a hidden tab.
    project: { label: t('tab.project'), accent: BRAND[3], badge: isSetupDue ? '!' : '' },
  }
  const tabRow = (
    <Box key="tabs" flexDirection="row" flexWrap="wrap" columnGap={1} rowGap="xs">
      {TABS.map(id => {
        const look = TAB_LOOK[id]

        return (
          <Button
            key={`tab-${id}`}
            {...(id === shown ? { variant: 'primary' as const } : {})}
            label={look.badge === '' ? look.label : `${look.label} ${look.badge}`}
            onPress={() =>
              // The breakdown is read again when the usage tab opens, never on the ticker.
              void showTab($, id).then(() =>
                id === 'usage'
                  ? Promise.all([quietly(refreshContext($)), quietly(readRoleRows($))]).then(() => undefined)
                  : id === 'project'
                    ? quietly(readConfigPaths($))
                    : undefined,
              )
            }
          />
        )
      })}
    </Box>
  )
  const BODIES: Record<CardId, { title: string; plate: string; body: () => RenderChildren }> = {
    team: { title: t('card.team'), plate: t('plate.team'), body: teamBody },
    skills: { title: t('card.skills'), plate: t('plate.skills'), body: skillsBody },
    jobs: { title: t('card.jobs'), plate: t('plate.jobs'), body: jobsBody },
    github: { title: t('card.github'), plate: t('plate.github'), body: githubBody },
    usage: { title: t('card.usage'), plate: t('plate.usage'), body: usageBody },
    project: { title: t('card.project'), plate: t('plate.project'), body: projectBody },
  }
  const showing = BODIES[shown]
  // What waits for the person's press, above the tabs so it shows from every one.
  const offers = [
    ...(isSetupOffered && isSetupDue
      ? [
          <Box key="setup-offer" flexDirection="column" borderStyle="round" borderColor={BRAND[3]} paddingX={1}>
            <Text bold wrap="wrap">{setupState.kind === 'new' ? t('setup.cardNew') : t('setup.cardChanged')}</Text>
            <Text dimColor wrap="wrap">{t('setup.hint')}</Text>
            {setupFailure !== '' && <Text color={WARN} wrap="wrap">{setupFailure}</Text>}
            {stepsAt === 'card' ? (
              stepList('card')
            ) : (
              <Box flexDirection="row" flexWrap="wrap" columnGap={2}>
                <Button key="setup-run" variant="primary" label={setupState.kind === 'new' ? t('setup.button') : t('setup.update')} onPress={() => void openSetupSteps($, 'card')} />
                <Button key="setup-later" label={t('setup.notNow')} onPress={() => void dismissSetup($)} />
                <Button key="setup-never" label={t('setup.never')} onPress={() => void neverSetup($)} />
              </Box>
            )}
          </Box>,
        ]
      : []),
    // After a reorganization made elsewhere: this project's packs to review. The setup card, when it shows, covers it.
    ...(reviewNames.length > 0 && !(isSetupOffered && isSetupDue)
      ? [
          <Box key="review-offer" flexDirection="column" borderStyle="round" borderColor={BRAND[3]} paddingX={1}>
            <Text bold wrap="wrap">{t('review.card', { packs: reviewNames.join(', ') })}</Text>
            <Text dimColor wrap="wrap">{t('review.hint')}</Text>
            <Box flexDirection="row" flexWrap="wrap" columnGap={2}>
              <Button key="review-run" variant="primary" label={t('review.button')} onPress={() => void reviewPacks($)} />
              <Button key="review-later" label={t('setup.notNow')} onPress={() => void dismissReview($)} />
            </Box>
          </Box>,
        ]
      : []),
    // After an update: CLAUDE.md still holds the team rules of an earlier version, or ones the person edited.
    ...(rulesCard === null
      ? []
      : [
          <Box key="rules-offer" flexDirection="column" borderStyle="round" borderColor={rulesCard === 'edited' ? WARN : BRAND[3]} paddingX={1}>
            <Text bold wrap="wrap">{t(rulesCard === 'edited' ? 'rulesCard.edited' : 'rulesCard.outdated')}</Text>
            <Text dimColor wrap="wrap">{t(rulesCard === 'edited' ? 'rulesCard.editedHint' : 'rulesCard.hint')}</Text>
            <Box flexDirection="row" flexWrap="wrap" columnGap={2}>
              <Button
                key="rules-update"
                variant={rulesCard === 'edited' ? undefined : 'primary'}
                label={t(rulesCard === 'edited' ? 'rulesCard.replace' : 'rulesCard.button')}
                onPress={() => void pressUpdateRules($)}
              />
              <Button key="rules-later" label={t(rulesCard === 'edited' ? 'rulesCard.keep' : 'setup.notNow')} onPress={() => void dismissRules($)} />
            </Box>
          </Box>,
        ]),
    ...asks.map(ask => (
      <Box key={`enable-ask-${ask.plugin}`} flexDirection="column" borderStyle="round" borderColor={WARN} paddingX={1}>
        <Text bold wrap="wrap">{t('enable.ask', { plugin: ask.plugin, scope: ask.scope })}</Text>
        {ask.state === 'failed' && <Text color={WARN} wrap="wrap">{t('enable.failed', { plugin: ask.plugin, reason: ask.error ?? '' })}</Text>}
        {ask.state === 'running' ? (
          <Text dimColor>{t('enable.running', { plugin: ask.plugin })}</Text>
        ) : (
          <Box flexDirection="row" flexWrap="wrap" columnGap={2}>
            <Button key={`enable-yes-${ask.plugin}`} variant="primary" label={t('enable.button')} onPress={() => void enablePlugin($, ask.plugin, ask.scope)} />
            <Button key={`enable-no-${ask.plugin}`} label={t('enable.no')} onPress={() => void declineEnable($, ask.plugin)} />
          </Box>
        )}
      </Box>
    )),
    ...deleteAsks.map(ask => {
      // the pack's name as it is now: a rename since the card was raised shows
      const name = packList.find(p => p !== null && p.id === ask.id)?.name ?? ask.name

      return (
        <Box key={`pack-delete-ask-${ask.id}`} flexDirection="column" borderStyle="round" borderColor={WARN} paddingX={1}>
          <Text bold wrap="wrap">{t('packDelete.ask', { name: name === '' ? t('pack.unnamed') : name })}</Text>
          <Text dimColor wrap="wrap">{t('packDelete.detail', { skills: ask.skills, projects: ask.projects })}</Text>
          <Box flexDirection="row" flexWrap="wrap" columnGap={2}>
            <Button key={`pack-delete-yes-${ask.id}`} variant="primary" label={t('packDelete.yes')} onPress={() => void answerPackDelete($, ask.id, true)} />
            <Button key={`pack-delete-no-${ask.id}`} label={t('packDelete.no')} onPress={() => void answerPackDelete($, ask.id, false)} />
          </Box>
        </Box>
      )
    }),
  ]
  const cards = (
    <Box key="cards" flexDirection="column" rowGap="sm">
      {strip}
      {offers}
      {tabRow}
      {card(shown, TAB_LOOK[shown].accent, showing.title, showing.plate, showing.body)}
    </Box>
  )

  if (e.surface === 'terminal') {
    // No SVG in the terminal: a one-line team with awake or asleep faces.
    const slots = slotsOf(squad)

    return (
      <Box flexDirection="column" gap={1}>
        <Box flexDirection="row" flexWrap="wrap" columnGap={2}>
          <Text color={LOOK.main.color} bold>
            {`▄▀▄ ${branding.word} TEAM ▄▀▄`}
          </Text>
          {toggles('row')}
        </Box>
        <Text color={LOOK.main.color} bold>
          {'      [•_•] Claude'}
        </Text>
        <Text dimColor>{'        │'}</Text>
        <Box flexDirection="row" flexWrap="wrap" columnGap={2}>
          {slots.map((slot, i) => {
            // An agent that stopped to ask is awake, in purple, with a "?" until it is continued.
            const asks = slot.agent !== undefined && isAsking(slot.agent)

            return (
              <Text
                key={`slot-${slot.role}-${slot.agent?.id ?? i}`}
                color={asks ? ASK : slot.agent?.status === 'running' ? LOOK[slot.role].color : undefined}
                dimColor={!asks && slot.agent?.status !== 'running'}
              >
                {slot.agent?.status === 'running' ? '[•_•]' : asks ? '[•_•]?' : '[-_-]'} {roleName(slot.role)}
                {slot.running > 1 ? ` ×${slot.running}` : ''}
              </Text>
            )
          })}
        </Box>
        {cards}
      </Box>
    )
  }

  // Desktop, editor and mobile all carry Svg; only the terminal lacks it.
  const { Svg } = $.ui.resolve(e) as Elements['desktop']
  // The drawing is its images: the header (title, clock and usage), Claude and a slot each.
  // Each is its own Svg, so an agent's change redraws that agent's image alone and the others' animations run on.
  // an empty slot shows the model its role is set to
  const drawing = teamDrawing(
    squad,
    at,
    u,
    isMotionOn,
    {
    explorer: chosenModels.explorer.model,
    implementer: chosenModels.implementer.model,
    tester: chosenModels.tester.model,
    reviewer: chosenModels.reviewer.model,
    },
    restMsOf(restMin),
  )
  // The frames' hold runs on the real clock: `at` may be a tick a minute old at rest.
  const wall = await $.clock.now()
  // Each leaf is an interactive frame, not a plain image: the desktop rebuilds every image on every
  // render, which restarts its SMIL (all figures rewound together once a second), while it keeps a
  // frame whose source is unchanged. A frame needs its size, so every leaf gives one. What a frame's
  // tooltips would say, a card under the pointer says instead.
  // A changed frame paints white until its markup loads, so for a moment after a change the last one stays on top:
  // a stack holds the frame shown in the flow and, after it, the one shown before, placed over it. Both sit at the
  // same depth (stack, slot, frame), so the desktop keeps the old frame as the one on top, then as nothing.
  // The new frame draws the old picture over its own and fades it off after the hold, so the cover's going is no cut.
  const frame = (one: Leaf, picture: Picture) => (
    <Svg key={one.key} source={picture.source} alt={picture.alt} width={picture.width} height={picture.height} isInteractive />
  )
  const leaf = (one: Leaf) => {
    const { shown, drawn, previous, previousDrawn } = framesOf(one.key, one, wall, isMotionOn)

    return (
      <Box key={`${one.key}-stack`} flexDirection="column">
        <Box key={`${one.key}-shown`} flexDirection="column">
          {frame(one, { ...shown, source: drawn ?? shown.source })}
        </Box>
        {previous !== undefined && (
          <Box key={`${one.key}-previous`} position="absolute" top={0} left={0} flexDirection="column">
            {frame(one, { ...previous, source: previousDrawn ?? previous.source })}
          </Box>
        )}
      </Box>
    )
  }

  const tips = [
    ...gaugesOf(u, at).map(g => g.tip),
    ...(isOverReading(squad.main) ? [`${overReadTitle(squad.main.reads.length)}.`] : []),
  ]

  return (
    <Box flexDirection="column" rowGap="sm" paddingX={1} paddingY="xs">
      {/* row-reverse: the switches come after the drawing in the tree, so their hover cards paint over its frames,
          and still sit at its left */}
      <Box key="drawing" flexDirection="row-reverse" columnGap={1} alignItems="flex-start">
        <Box key="drawing-art" flexDirection="column" flexGrow={1} flexShrink={1} alignItems="center">
          <Box key="drawing-top" flexDirection="column">
            {leaf(drawing.header)}
            {/* The tip's own keyed layer over the header: the desktop never keeps a frame inside the Box a hover card hangs from. */}
            {tips.length > 0 && (
              <Box key="drawing-tip" position="absolute" top={0} bottom={0} left={0} right={0}>
                <Box
                  position="absolute"
                  bottom={0}
                  right={0}
                  width={tipWidth}
                  display="none"
                  hover={{ display: 'flex' }}
                  flexDirection="column"
                  borderStyle="round"
                  borderColor={CONTEXT_COLOR}
                  backgroundColor="#1b1726"
                  paddingX={1}
                >
                  {tips.map((tip, i) => (
                    <Text key={`drawing-tip-${i}`} dimColor={i > 0} wrap="wrap">
                      {tip}
                    </Text>
                  ))}
                </Box>
              </Box>
            )}
          </Box>
          {/* Claude leads one row with the slots (its image holds the gap after it), a size up, a touch below the header and
              exactly as wide as it; a narrower pane wraps the slots. */}
          <Box key="drawing-row" flexDirection="row" flexWrap="wrap" justifyContent="center" alignItems="flex-end" marginTop="xs">
            <Box key="drawing-lead-gap" flexDirection="column">
              {leaf(drawing.lead)}
            </Box>
            {drawing.slots.map(one => leaf(one))}
          </Box>
        </Box>
        {toggles('column')}
      </Box>
      {cards}
    </Box>
  )
}
