export type Role = 'main' | 'explorer' | 'implementer' | 'tester' | 'reviewer' | 'other'

/** One run's token counts, split the way they are billed. */
export type Tokens = {
  input: number
  output: number
  /** Cache reads: billed at a fraction of fresh input. */
  cacheRead: number
  /** Cache writes: billed a little above fresh input (1.25 ×), or 2 × for the part written for an hour. */
  cacheWrite: number
  /** The part of `cacheWrite` written for an hour; absent where none was or where the count predates the split. */
  cacheWrite1h?: number
}

/** `stopped`: interrupted, killed, or given up on after going quiet. */
export type AgentStatus = 'running' | 'done' | 'failed' | 'stopped'

export type AgentRow = {
  id: string
  type: string
  role: Role
  description: string
  /** The brief it was given, clipped; shown when the row is expanded. */
  prompt: string
  startedAt: number
  endedAt?: number
  calls: number
  lastTool?: string
  /** When it last used a tool: what tells a quiet agent from a lost one. */
  lastActiveAt: number
  status: AgentStatus
  /** Why it ended without answering, when the pane knows. */
  endNote?: string
  /** Closed from the engine's agent list before its own turn.complete arrived. */
  closedByList?: boolean
  /** The model it runs on, as the engine resolved it at spawn. */
  model?: string
  /** What its run used, once it ended. */
  tokens?: Tokens
  /** The agent's final report, clipped: what it handed back when it ended. */
  answer?: string
  /** A way the pane saw this spawn waste tokens, in words, shown on its row. */
  warn?: string
  /** The skills it loaded with the Skill tool in this run, in the order it loaded them. */
  skills?: string[]
  /** Times it was woken again after it had ended (a SendMessage continuation). */
  rounds?: number
  /** Time worked in the rounds before the current one, in ms: a wake-up resets `startedAt`, this keeps the earlier work. */
  workedMs?: number
  /** Tokens used in the rounds before the current one: a wake-up clears `tokens`, this keeps the earlier work. */
  spent?: Tokens
  /** The engine's id of its current or last turn: an end under another id is a round whose start was missed. */
  turnId?: string
  /** The questions of its last report, when that report opened with `QUESTIONS:`: it waits for answers until woken again. */
  questions?: string[]
  /** Set while the current round was woken to answer its questions; cleared when it ends. */
  answering?: boolean
  /** The name it was spawned with (`Agent({ name })`), which SendMessage may address it by. */
  name?: string
  /**
   * Its last report, an implementer's or tester's, quoted no command output:
   * `pending` until the main session's next prompt carries the note, then
   * `told`; cleared when it is woken again.
   */
  bareReport?: 'pending' | 'told'
  /** Set by a SendMessage that opens a new step ("New step…"): its next wake is not a fix round; cleared by that wake. */
  newStep?: true
  /** How many times it was woken again, whatever the reason: fix rounds, new steps and answers to its questions. */
  continued?: number
  /** Set once the main session's prompt said this agent passed the token mark. */
  tokensTold?: true
  /** The paths its brief named, relative to the project root and in lower case, as its edits are: a worktree's copy is a file of its own. Set at a new spawn. */
  paths?: string[]
  /** The files it edited or wrote, relative to the project root and in lower case, the newest last; bounded. */
  edited?: string[]
  /** The clashes it was already told of, as `<other agent id>|<path>`: each pair is said once. */
  clashTold?: string[]
  /** The main session's context, in tokens, as last measured when it was spawned: what the savings estimate's isolation term reads. */
  mainContext?: number
}

/** What the session log already holds, so a later entry (after /clear or a resume, the process living on) repeats nothing. */
export type LoggedMark = {
  /** The role totals when it was last written. */
  totals: Partial<Record<Role, RoleTotal>>
  /** A key of each agent row as it was written: its rounds, status and end. */
  rows: Record<string, string>
  /** The session's log file, once written: later entries are appended to it, also after a reload. */
  file?: { sessionId: string; path: string }
}

/** What a long command is: a package install, a build or test run, or a download. */
export type JobKind = 'install' | 'build' | 'download'

/** A command recognised as a long job: its kind, its tool and what it works on. */
export type JobMatch = {
  kind: JobKind
  /** The tool that runs it: npm, pip, mvn, docker... */
  manager: string
  /** What it installs, builds or fetches, in a few words. */
  target: string
}

/** A background shell (Bash or PowerShell) started by Claude or one of its agents. */
export type ShellTask = {
  id: string
  /** The agent that started it; absent for the main Claude's own shells. */
  owner?: { id: string; role: Role }
  /** The background task id the tool answered with; what its notification names. */
  taskId?: string
  tool: string
  description: string
  command: string
  startedAt: number
  endedAt?: number
  /** The status its task notification reported (completed, failed, ...). */
  outcome?: string
  /** How the id was learnt and how the end was matched: for the unfolded row. */
  diag: string
  /** Set when the command is an install, build or download. */
  job?: JobMatch
  /** The file the engine writes its output to, when the tool said where. */
  outputPath?: string
  /** The last percentage its output printed, 0 to 100. */
  progress?: number
  /** When its output file was last seen to grow: a shell with news is still running, however long ago it started. */
  lastNewsAt?: number
}

/** An install, build or download run in the foreground: it ends with the tool call. */
export type ForegroundJob = JobMatch & {
  id: string
  owner?: { id: string; role: Role }
  tool: string
  command: string
  startedAt: number
  endedAt?: number
  status: 'running' | 'done' | 'failed' | 'stopped'
}

/** The main Claude's own loop: working while a turn of its runs. */
export type MainLoop = {
  status: 'idle' | 'working'
  since: number
  calls: number
  lastTool?: string
  lastDetail?: string
  /** Whether its last shell command writes files, told by the command's text: it wears the hard hat as for an edit. */
  isShellWriting?: boolean
  /** When the session opened: an idle Claude's loops and the header's epoch are timed from it. */
  openedAt?: number
  /** When the last turn ended, whatever the reason; cleared when the next turn starts. */
  endedAt?: number
  /** Whether that turn ended with an answer: only then the drawing checks Claude off. */
  endedOk?: boolean
  /** The last tool calls of the current turn, newest last. */
  log: string[]
  /** The distinct files Claude itself read this turn, the ones it also edited or wrote left out. */
  reads: string[]
  /** The files Claude edited or wrote this turn: reading one is part of the edit, not exploring. */
  edited?: string[]
  /** Whether Claude sent the explorer this turn. */
  hasAskedExplorer: boolean
  /** Whether the main session was told this turn that it edits with none of the picked packs' skills loaded. */
  skillsTold?: boolean
  /** Whether the main session was told this turn that it reads too much without the explorer. */
  readsTold?: boolean
  /** What the last finished turn used. */
  lastTokens?: Tokens
  /** Why the API cut the last turn short, in words; cleared when the next turn starts. */
  apiError?: string
  /** When that error came, set and cleared with it; the shake is timed from it. Absent in an older state: the turn's end stands in. */
  apiErrorAt?: number
  /** The skills Claude loaded with the Skill tool in this turn (the last one, while idle). */
  skills?: string[]
  /**
   * When a tool call last changed Claude's picture: the kind of its tool, or
   * its reading past the limit. The drawing times Claude's image from it.
   */
  toolSince?: number
}

/** One role's runs this session and the fresh tokens they used (cache reads left out). */
export type RoleTotal = { runs: number; tokens: number }

export type Team = {
  agents: AgentRow[]
  shells: ShellTask[]
  /** Installs, builds and downloads run in the foreground, newest last. */
  jobs: ForegroundJob[]
  main: MainLoop
  /** The last task notifications seen, clipped: a trace for the unfolded rows. */
  notices: string[]
  /** Keys of the notifications already handled: one notice may arrive by several paths. */
  seen: string[]
  /** Per role, this session: kept apart from the rows, which are trimmed. */
  totals: Partial<Record<Role, RoleTotal>>
  /** The skills the main session loaded in this conversation, each once, the newest last; kept across turns, cleared by /clear. */
  loaded?: string[]
  /** When the last /clear ran: the handoff only quotes agents that started after it. */
  handoffSince?: number
}

/** One rate-limit window: five_hour, seven_day or a gateway's spend_limit. */
export type LimitWindow = {
  kind: string
  /** 0 to 100, past 100 on an exceeded spend limit. */
  percent: number
  /** When it resets, in clock milliseconds. */
  resetsAt?: number
}

/**
 * The readings of the five-hour window since it opened, oldest first, as
 * `[clock ms, percent]`: what its trend line and its projection are drawn from.
 */
export type Trail = {
  /** The window the points belong to; a new reset starts a new trail. */
  resetsAt?: number
  points: [number, number][]
}

/** The account's limits and the context window, as the engine last measured them. */
export type Usage = {
  /** When the figures were taken; 0 before the first measurement. */
  at: number
  windows: LimitWindow[]
  /**
   * The main session's context: `window` is the model's; `percent` is against
   * `limit` when one applies (auto-compaction's point, or a smaller compaction
   * window), else against `window`.
   */
  context?: { percent?: number; tokens?: number; window: number; limit?: ContextLimit }
  /** The five-hour window's readings, kept across sessions. */
  trail?: Trail
  /** When a compaction last cleared the context figures with no new reading: the header changed then. */
  forgotAt?: number
}

/** What the context is measured against when it is less than the model's window: where auto-compaction runs, or a compaction window. */
export type ContextLimit = { tokens: number; kind: 'compact' | 'window' }

/** A CI summary: how many checks passed, failed and are still running. */
export type Checks = {
  ok: number
  failed: number
  pending: number
  /** Of the pending ones, those GitHub still waits to hear of (EXPECTED): nothing is running for them. */
  waiting?: number
  /** The first check that failed, with the page of its log, when GitHub gave one. */
  firstFailure?: { name: string; url: string }
}

/** What Claude did with git this session, as the Bash tool reported it. */
export type GitOp = { at: number; text: string; url?: string }

/** The repository the session works in, as git and gh describe it. */
export type GitInfo = {
  /**
   * `unknown` before the first look; `none` outside a git repository;
   * `ok` with the fields below; `error` when git itself failed.
   */
  state: 'unknown' | 'none' | 'ok' | 'error'
  /** When it was last read; 0 before the first look. */
  at: number
  /** When gh was last asked; GitHub figures are older than `at` between two asks. */
  remoteAt: number
  isLoading: boolean
  /** owner/name, when the origin remote is on GitHub. */
  repo?: string
  branch?: string
  /** HEAD is detached: there is no branch to name. */
  detached?: boolean
  ahead: number
  behind: number
  /** Changed or untracked files in the working tree. */
  dirty: number
  pr?: {
    number: number
    title: string
    url: string
    isDraft: boolean
    /** APPROVED, CHANGES_REQUESTED, REVIEW_REQUIRED or '' as gh spells it. */
    review: string
    checks: Checks
    /** Set when the PR is no longer open: its checks are history, not live. */
    ended?: 'merged' | 'closed'
    /** Each check's status and conclusion as one text: it differs when a check moves on, though the counts do not. */
    stamp?: string
  }
  /** When the CI figures (checks or run) last changed; the polling backs off from it. */
  ciChangedAt?: number
  /** The last workflow run on the branch, when it has no pull request. */
  run?: { name: string; status: string; conclusion: string; url: string }
  /** Pull requests that wait for the person's review. */
  reviewRequested: number
  /** The person's own open pull requests. */
  mine: number
  /** Why gh gave nothing (missing, signed out, offline). */
  remoteError?: string
  /** Why git gave nothing. */
  error?: string
  /** The last things Claude did with git, newest last. */
  ops: GitOp[]
}

declare module 'claude-code' {
  interface PluginState {
    'agent-team': {
      team: Shaped<Team>
      now: number
      expanded: string[]
      usage: Shaped<Usage>
      git: Shaped<GitInfo>
      /** The tab shown under the drawing; kept in `$.store` across sessions. */
      tab: 'team' | 'skills' | 'jobs' | 'github' | 'usage' | 'project'
      /** The sub-tab each of the Project and Team cards shows; kept in `$.store` across sessions. */
      subTabs: SubTabs
      /** The eight skill slots, a slash command's name or null; mirrored in `$.store`, so global. */
      slots: (string | null)[]
      /** The slot skills picked: every prompt the person sends carries them until they are unpicked. */
      armed: string[]
      /** The pack slots, a pack or null; mirrored in `$.store` (`packShelf`), so global. */
      packs: (Pack | null)[]
      /** The pack groups, in the order the pane shows them; mirrored in `$.store` with the packs (`packShelf`), so global. */
      packGroups: PackGroup[]
      /** The ids of the packs picked: every prompt offers their skills until they are unpicked. */
      armedPacks: string[]
      /** This project's pack zones, by pack id: kept in `$.store` per project (`packZones`), set with the pack tool. */
      zones: PackZones
      /** The session's project, as the picks are kept by: its folder, normalised; '' before the start. */
      project: string
      /** The project's folder, for the team's briefs; '' before the start. */
      cwd: string
      /** The key of the repository the project was in when it was loaded (the folder's own key outside one): a move inside it changes no project; '' before the start. */
      projectRepo: string
      /** What a slot can hold: the session's own slash commands and skills, built-ins left out. */
      choices: SkillChoice[]
      /** The slot being filled, while its picker is open. */
      picker: SlotPicker | null
      /** Whether the Agent tool carries the team's paragraph; kept in `$.store`, read when a session draws the tool. */
      delegation: boolean
      /** A newer release than the one running, once the day's check found one; null otherwise. */
      update: UpdateNotice | null
      /** A newer version another window started on since this one's code was loaded, and the one running here (`own`); null for none. */
      newerWindow: { version: string; own: string } | null
      /** What the skills tab shows: the packs, the loose skills, or one pack open to be edited. */
      skillView: SkillView
      /** A hash of the last full pack text the model read in this conversation; '' before one, after a compaction or a /clear. */
      packsSent: string
      /** What the session log already holds; empty until the first entry is written. */
      logged: LoggedMark
      /** Where the session's tokens go: the context breakdown and what the hooks counted; no money, no model call. */
      stats: Shaped<Stats>
      /** The usage tab's table by role and model, read from the session log when the tab opens; `sessions` is the files read. */
      roleRows: { rows: RoleModelRow[]; sessions: number }
      /** The usage tab's "Compact at" row: the compaction window, how it was settled and where a change applies. */
      compact: CompactState
      /** The model and effort each team role runs on; mirrored in `$.store`, so global. */
      models: TeamModels
      /** Whether the pane plays its sounds; kept in `$.store` across sessions. */
      soundOn: boolean
      /** Whether the pane raises system notifications; kept in `$.store` across sessions. */
      notifyOn: boolean
      /** Whether the drawing moves; off, each agent holds a still pose. Kept in `$.store` across sessions. */
      motionOn: boolean
      /** After how many quiet minutes the figures hold still, 0 for never; kept in `$.store` across sessions. */
      restAfter: number
      /** Whether the Usage tab's toggle turned measuring on (a ledger line per session end); kept in `$.store` across sessions. */
      measureOn: boolean
      /** How many times each pane function was used this session, counted only while measuring: what the trial ledger writes. */
      uses: Record<string, number>
      /** The last check's result and the edits since a check last passed: the strip's checks chip. */
      checkLight: { state: 'none' | 'green' | 'red'; edits: number; command?: string; tail?: string }
      /** True while "Update now" runs: the chip shows it and a second press does nothing. */
      updating: boolean
      /** The installed skill plugins, on and off here; read after the start and after an enable. */
      plugins: PluginsSeen
      /** Plugins the model asked to enable, each waiting on the pane's card. */
      enableAsks: EnableAsk[]
      /** Notes for the model's next person prompt: plugins enabled since, and packs the person deleted or kept. */
      enableNotes: string[]
      /** Packs the model asked to delete, each waiting on the pane's card for the person's Delete or Keep. */
      packDeleteAsks: PackDeleteAsk[]
      /** A hash of the off-plugins line the model last read in this conversation; '' before one. */
      offSent: string
      /** A hash of the picked-skills reminder the model last read in this conversation; '' before one, after a compaction or a /clear. */
      loadSent: string
      /** This project's setup, read at the start; `unknown` until then. */
      setup: SetupState
      /** Whether the pane's setup card shows: the start found the project new or changed. */
      setupCard: boolean
      /** The packs a split carried to this project since its last review, by name; empty when there is nothing to review. */
      packReview: string[]
      /** The card that offers this version's team rules over the ones in CLAUDE.md: shipped before, or edited by the person; null for none. */
      rulesOffer: 'outdated' | 'edited' | null
      /** Why the last "Set up" prompt was refused, shown on the card; '' when it was not. */
      setupError: string
      /** Whether "Set up" put the setup prompt in the box and it has not reached the conversation yet: an edited send still counts then. */
      setupFilled: boolean
      /** Whether the person closed the pane with its close mark or key in this session: an attach then leaves it closed. */
      paneClosed: boolean
      /** Where the setup's step list is open: on the card, in the Summary, or nowhere (''). */
      setupStepsAt: '' | 'card' | 'summary'
      /** This project's chosen setup steps, read with its setup record; every step until the person changes it. */
      setupSteps: SetupStep[]
      /** The `setupOffer` option as the start read it: off, no project is offered the card. */
      setupOffer: boolean
      /** The `worktreeSetup` option as the start read it: `separate`, a linked worktree keeps its own setup record. */
      worktreeSetup: 'shared' | 'separate'
      /** The `projectMarkers` option as the start read it: root entry names or simple globs that make a folder a project. */
      projectMarkers: string[]
      /** Per plugin id, why the Summary's last On or Off for it failed; absent when it did not. */
      localPluginErrors: Record<string, string>
      /** Per skill, as its frontmatter said when it was expanded: `fork` (acts each run) or `inline` (instructions only). */
      skillKinds: Record<string, 'fork' | 'inline'>
      /** The Project tab's files, read when the tab opens. */
      configPaths: ConfigPath[]
      /** The Summary's own-setup block of this project, read with the files. */
      projectLocal: ProjectLocal
      /** The kit's auto-compaction guard: one per person's prompt, and none while the last one left the context amber. */
      autoCompact: AutoCompactGuard
      /** The new session with handover the pane offers; null when none is offered or the person said Not now. */
      proposal: Proposal | null
      /** The press asked Claude for its handover (`asked`), Claude saved it (`saved`: /clear at the next idle), or neither (`none`). */
      handoverPending: HandoverPending
    }
  }
}

/** A model the pane offers a team role, as the Agent tool's `model` names it. */
export type TeamModel = 'haiku' | 'sonnet' | 'opus'

/** An effort level the pane offers a team role, as the Agent tool's `effort` names it. */
export type TeamEffort = 'low' | 'medium' | 'high' | 'xhigh' | 'max'

/** What one team role runs on. */
export type ModelChoice = { model: TeamModel; effort: TeamEffort }

/** The four roles of the team's own agents. */
export type TeamRole = 'explorer' | 'implementer' | 'tester' | 'reviewer'

/** The Project card's sub-tabs. */
export type ProjectSub = 'summary' | 'files' | 'plugins' | 'session'

/** The Team card's sub-tabs: everything, Claude's own row, or one team role. */
export type TeamSub = 'all' | 'main' | TeamRole

/** The sub-tab each card with sub-tabs shows. */
export type SubTabs = { project: ProjectSub; team: TeamSub }

/** The team roles' choices, each one of the four. */
export type TeamModels = Record<TeamRole, ModelChoice>

/** The newest release of the kit, when it is newer than the plugin that is running. */
export type UpdateNotice = { version: string; url: string }

/** A named set of skills: picking it offers them all to the model, which loads the ones a request needs. */
export type Pack = {
  /** Stable across renames and moves, so a pick survives them. */
  id: string
  /** What the person called it; '' until named. */
  name: string
  /** Its skills, slash command names in the order they were put in; no empty slots, at most PACK_SIZE. */
  skills: string[]
  /** What the pack is for, one line of up to PACK_ABOUT_MAX characters; absent until set. */
  about?: string
  /** The id of the group the pane shows it under; absent, or naming a group that is gone, it shows under "Other". */
  groupId?: string
}

/** A heading the pane shows packs under. The groups' order is their list's; a pack's place in its group is its slot's. */
export type PackGroup = {
  /** Stable across renames, so a pack keeps its group. */
  id: string
  /** Cleaned like a pack name; matched without regard to case. */
  name: string
}

/** One project's pack zones: by pack id, the globs (relative to the project root) its skills cover. */
export type PackZones = Record<string, string[]>

/** Every project's pack zones, by project key (`projectKeyOf`): the `packZones` store key. */
export type ZoneBook = Record<string, PackZones>

/** The picks of one project, kept across sessions. */
export type ArmedEntry = {
  /** Loose skills picked. */
  skills: string[]
  /** Pack ids picked. */
  packs: string[]
  /** When they last changed: the oldest projects are dropped first. */
  at: number
}

/** A slash command or skill a slot can hold. */
export type SkillChoice = { name: string; description: string; isBuiltin?: true }

/**
 * The picker of one slot: first a group (a plugin, or none), then a page of
 * its skills. The slot is a loose one, or one of the pack `pack` names, holding
 * the skill `name` (absent on its empty slot): a pick replaces that skill by
 * name, since the pack's list may move while the picker is open.
 */
export type SlotPicker = { slot: number; pack?: string; name?: string; group?: string; page: number }

/** The skills tab's view; an open pack's `page` is the page of its slots shown, from 0. */
export type SkillView = { kind: 'packs' } | { kind: 'loose' } | { kind: 'inactive' } | { kind: 'pack'; id: string; page?: number }

/**
 * A plugin off for this session, with the skills its files hold, each as the
 * Skill tool would name it (`plugin:skill`), and the description each one's
 * SKILL.md gives, by that name, for the pack tool's search.
 */
export type OffPlugin = { id: string; name: string; skills: string[]; about?: Record<string, string> }

/**
 * What the pane knows of the installed plugins that carry skills, on and off
 * here, and the skills `skillOverrides` hides from the model (`hidden`, absent
 * in a store written before it); `isRead` false until it was read.
 */
export type PluginsSeen = { isRead: boolean; on: string[]; off: OffPlugin[]; hidden?: string[] }

/** Where `claude plugin enable` turns a plugin on. */
export type EnableScope = 'local' | 'user'

/** A pack the model's tool asked to delete: what the card shows, read when it was asked. */
export type PackDeleteAsk = { id: string; name: string; skills: number; projects: number }

/** A plugin the model asked the person to enable: waiting on the pane's card, being enabled, or failed. */
export type EnableAsk = { plugin: string; scope: EnableScope; state: 'asked' | 'running' | 'failed'; error?: string }

/** One file or folder of the Project tab, and whether it is there. */
export type ConfigPath = { group: 'global' | 'project' | 'store'; path: string; exists: boolean }

/**
 * The kit's auto-compaction guard: `isDone` once it compacted since the
 * person's last prompt; `isChecking` until the next measurement after a kit
 * compaction that stood; `isStuck` when that measurement was still amber or red,
 * until a later prompt of the person's; `isRedDeclined` once the person
 * answered Not now to a red offer, until their next prompt.
 */
export type AutoCompactGuard = { isDone: boolean; isChecking: boolean; isStuck: boolean; isRedDeclined?: boolean }

/** Where the press's request for Claude's handover stands. */
export type HandoverPending = 'none' | 'asked' | 'saved'

/** Why the pane offers a new session with a handover: the context reached red, or Claude saw a change of topic. */
export type HandoverReason = 'red' | 'topic'

/** The pane's offer of a new session with a handover, from `at`. */
export type Proposal = { reason: HandoverReason; at: number }

/** One project's last handover file: where it is, when it was written and whether a new conversation got it. */
export type HandoverRecord = { path: string; at: number; delivered: boolean }

/**
 * Where a project's setup stands: not read yet, not a project folder (nothing
 * is offered there), never set up, changed since, set up, or the change dismissed.
 */
/**
 * Where a project's setup stands. `isOff` when the card is not offered:
 * `here`, the person chose "Never here" in this project; `everywhere`, the
 * `setupOffer` option is off.
 */
export type SetupState =
  | { kind: 'unknown' | 'outside' }
  | { kind: 'new' | 'changed' | 'done' | 'dismissed'; fingerprint: string; at?: number; isOff?: 'here' | 'everywhere' }

/** A step of the setup prompt the person may leave out; reading the project and being idempotent are always in it. */
export type SetupStep = 'docs' | 'packs' | 'plugins' | 'localSkills' | 'table'

/** A plugin turned on or off in this project's own settings: `.claude/settings.json` (project) or `.claude/settings.local.json` (local). */
export type ScopedPlugin = { id: string; isOn: boolean; scope: 'project' | 'local' }

/** How many skills come from one origin, and what their listing costs in tokens (an estimate). */
export type SkillOrigin = { count: number; tokens: number }

/**
 * The skills the session has loaded, from the engine's context listing: this
 * project's by name, the count and tokens of each origin, and the names that
 * are loaded more than once. A `from` entry is `project`, `user`, `account`,
 * `other` or `plugin:<name>`.
 */
export type LoadedSkills = {
  total: number
  included: number
  tokens: number
  project: string[]
  user: SkillOrigin
  account: SkillOrigin & { names: string[] }
  plugins: SkillOrigin & { plugins: number }
  others: SkillOrigin
  twice: { name: string; from: string[] }[]
}

/**
 * What the Project tab's Summary shows of this project's own setup: the
 * plugins its settings turn on or off, the skills the session has loaded (the
 * engine's context listing; undefined when it could not be read), and whether
 * `CLAUDE.local.md` has a skills table; `isRead` false until it was read.
 */
export type ProjectLocal = {
  isRead: boolean
  plugins: ScopedPlugin[]
  skills: LoadedSkills | undefined
  hasSkillsTable: boolean
  /** Where each origin of a loaded skill keeps its skills on disk, by a `LoadedSkills.twice` `from` entry; the account's have none. */
  folders?: Record<string, string>
}


/**
 * What the usage tab's "Compact at" row works from: the window the context is
 * measured against and how it was settled, as the breakdown gave them; whether
 * the engine's `/autocompact` command is there.
 */
export type CompactState = {
  /** The model's own window; 0 until the breakdown was read. */
  modelWindow: number
  /** What the context is measured against now (the breakdown's `rawMaxTokens`); 0 until read. */
  window: number
  /** How the window was settled (the breakdown's `autocompactSource`). */
  source?: string
  /** The model the breakdown was computed for: the one `/autocompact` sets the window of. */
  model?: string
  /** The value of the `CLAUDE_CODE_AUTO_COMPACT_WINDOW` variable, when set: it decides, and the buttons wait. */
  env?: string
  /** Whether the engine's `/autocompact` command is available: the buttons run it. */
  hasCommand: boolean
  /** The Custom field: undefined while closed, else what was typed. */
  draft?: string
}

/** One line of the usage tab's lists: a plugin, a server, a file or an agent, its tokens and how many items it groups. */
export type StatItem = { name: string; tokens: number; count?: number }

/** One row of the context window's breakdown. */
export type ContextRow = { name: string; tokens: number; kind: 'used' | 'free' | 'buffer' }

/** The context window as the engine's summary breakdown counted it (estimates), trimmed to what the tab draws. */
export type ContextView = {
  /** Tokens in use and the window they are measured against. */
  used: number
  window: number
  rows: ContextRow[]
  /** Skills grouped by plugin (else by source), MCP tools by server (loaded ones), memory files, custom agents; biggest first. */
  skills: StatItem[]
  mcp: StatItem[]
  /** MCP tools not loaded yet (their schemas wait to be asked for). */
  mcpDeferred: number
  memory: StatItem[]
  agents: StatItem[]
}

/** One main turn, kept while it is among the three that used most. */
export type TurnStat = { n: number; tokens: number; ms: number; prompt?: string }

/** Where the session's tokens go, as the hooks counted them. */
export type Stats = {
  /** The last breakdown; undefined until the first one was read. */
  context?: ContextView
  /** Every turn of the session, agents' included: uncached input, cache writes and reads, output. */
  input: number
  cacheWrite: number
  cacheRead: number
  output: number
  /** Claude's own turns, and the compactions that ran. */
  turns: number
  compactions: number
  /** The first words of the prompt the running turn answers. */
  prompt?: string
  /** Per tool name, the estimated tokens its results added (length / 4) and its calls; bounded. */
  tools: Record<string, { tokens: number; calls: number }>
  /** The three most expensive main turns, biggest first. */
  top: TurnStat[]
  /** Every turn's tokens by the model that ran it, agents' included: what the session's cost is priced from. */
  byModel?: Record<string, Tokens>
  /** The model of Claude's own last turn. */
  mainModel?: string
  /** Tokens the kit itself injected (briefs' team context, notes on tool results and prompts), estimated: length / 4. */
  coordination?: number
  /** The team agents' work so far, by agent id; bounded. */
  team?: Record<string, TeamRun>
}

/** The team's history for one role on one model, from the session log: totals over its runs. */
export type RoleModelRow = {
  role: string
  /** The model's family (haiku, sonnet, opus, fable), or the name as logged. */
  model: string
  runs: number
  /** Rounds after the first, summed. */
  rounds: number
  tokens: number
  /** At list prices. */
  usd: number
  /** Runs logged while asking. */
  asking: number
}

/** One team agent's work across its rounds, as the savings estimate reads it. */
export type TeamRun = {
  model?: string
  tokens: Tokens
  /** Its tool calls, all rounds. */
  calls: number
  /** The main session's context, in tokens, when it was spawned. */
  mainContext?: number
}

/** What the team saved against the main loop doing it all on Opus, estimated; negative when the kit cost more. */
export type Savings = {
  /** Share of what the session would have cost without the team, as a whole or one-decimal percentage; null when that cost is not above zero, so no share can be said. */
  percent: number | null
  tokens: number
  usd: number
  /** When the price table was taken, `YYYY-MM`. */
  priceTableDate: string
}
