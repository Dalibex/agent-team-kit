import { mock, test as engineTest } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { AgentInfo, AgentSpawnInput, CommandInfo, EngineInterface, FsEntry, HttpInit, HttpResponse, On, ProcessRunInit, ToolCallResult, ToolSpec } from 'claude-code'

import { COVER_CLASS, packGroupsFrom, packsFrom } from '../hooks/state'

/**
 * How long one test may run: the engine's 5 s default was tight on GitHub's
 * runners, where a test that takes 3 s here sometimes passed 5 s and failed CI
 * with nothing wrong. A hang still fails, a little later.
 */
export const TEST_MS = 20_000

/** The engine's `test`, with TEST_MS as its time unless the test names its own. */
export const test = (name: string, ...rest: Parameters<typeof engineTest> extends [string, ...infer R] ? R : never): void => {
  const [first, second] = rest as unknown[]
  if (second === undefined) {
    engineTest(name, { timeoutMs: TEST_MS }, first as never)

    return
  }
  engineTest(name, { timeoutMs: TEST_MS, ...(first as object) }, second as never)
}

export const PANE = {
  plugin: 'agent-team',
  component: 'Pane',
  requestId: 'agent-team',
  props: {
    title: 'Agent team',
    isFocused: false,
    bodyColumns: 48,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 30 },
    view: {},
  },
} as const

/** The environment of a Spanish system: the suite's texts are asserted in Spanish unless a test says otherwise. */
export const SPANISH = { LANG: 'es_ES.UTF-8' } as const

/** The version the mocked manifest (`.claude-plugin/plugin.json`) states: the one "running". */
export const MANIFEST_VERSION = '0.9.3'

/**
 * A path as the tests name it: forward slashes and no drive. The engine hands a
 * path back resolved on its own system (`/home/ana` reads as `C:\home\ana` on Windows).
 */
export const plainPath = (path: string): string => {
  const slashed = path.replace(/\\/g, '/')
  // On Linux the engine reads a Windows path as relative and prefixes the plugin folder: what follows the drive is the path.
  const drive = slashed.match(/(?:^|\/)[A-Za-z]:(\/.*)$/)

  return drive?.[1] ?? slashed
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

/** Standard padded base64 of some bytes. */
export const base64Of = (bytes: readonly number[]): string => {
  let out = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const [a = 0, b = 0, c = 0] = bytes.slice(i, i + 3)
    const n = (a << 16) | (b << 8) | c
    out += B64[(n >> 18) & 63] ?? ''
    out += B64[(n >> 12) & 63] ?? ''
    out += i + 1 < bytes.length ? (B64[(n >> 6) & 63] ?? '') : '='
    out += i + 2 < bytes.length ? (B64[n & 63] ?? '') : '='
  }

  return out
}

export const SURFACES = ['terminal', 'desktop'] as const

/** What the test hooks beneath the plugin saw, and what they answer from. */
export type World = {
  clock: ReturnType<typeof mock.clock>
  /** What `$.agent.list()` answers: the test edits it. */
  listed: AgentInfo[]
  /** The panes `$.ui.panes()` answers. */
  panes: string[]
  /** The title of each `$.ui.open`. */
  opened: string[]
  closed: string[]
  /** Each `$.ui.status` line, in order. */
  statuses: (string | undefined)[]
  /** The argv and init of each `$.process.run`, git and gh left out. */
  runs: { argv: readonly string[]; init: ProcessRunInit | undefined }[]
  /** What a run answers instead of the plain success, when the test says: it may throw (a command that cannot start) or take its time. */
  onRun: ((argv: readonly string[], init: ProcessRunInit | undefined) => ProcessAnswer | undefined | Promise<ProcessAnswer | undefined>) | undefined
  /** The argv of each git or gh run, joined by spaces. */
  gitRuns: string[]
  /** The init (env, timeout) each git or gh run carried, in step with `gitRuns`. */
  gitInits: (ProcessRunInit | undefined)[]
  /**
   * What git and gh answer, by their first two words ("git status", "gh pr");
   * one not listed answers as outside a repository.
   */
  gitAnswers: Record<string, ProcessAnswer>
  /** Runs inside each `$.agent.list()`, before it answers: a call that lands while the list is taken. */
  onList: (() => Promise<void>) | undefined
  /** Runs inside each spawn, before the engine answers it: an agent's own event that lands before the spawn resolves. */
  onSpawn: (() => Promise<void>) | undefined
  /** Runs inside each `$.ui.open`, before it answers: what the pane draws as it opens. */
  onOpen: (($: EngineInterface) => Promise<void>) | undefined
  /** Runs inside each `$.store.get`, the value already read: a store that answers late, with what it held when asked. */
  onStoreGet: ((key: string) => Promise<void> | undefined) | undefined
  /** Each `$.ui.log` text, in order, whatever its sink. */
  logs: string[]
  /** The asset of each `$.audio.play`. */
  clips: (string | undefined)[]
  /** Each `$.ui.toast` text, in order. */
  toasts: string[]
  /** Each text `$.ui.copy` put on the clipboard, in order. */
  copied: string[]
  /**
   * What `$.fs.read`, `$.fs.stat` and `$.fs.exists` answer, by path; `$.fs.write` writes here
   * too. It starts with the plugin's own manifest, at the version `MANIFEST_VERSION`.
   */
  files: Record<string, string>
  /** The path of each `$.fs.write`, in order. */
  written: string[]
  /** Files whose bytes are not the UTF-8 of their text: `$.fs.read` as bytes answers these, as text it answers them decoded with replacement characters. */
  rawBytes: Record<string, number[]>
  /** Symbolic links: the path of a link, and the file it leads to. */
  links: Record<string, string>
  /** Paths whose resolved look the rules refuse: `$.fs.stat` with `resolve` answers them unknown, with no `realPath`. */
  refusedLooks: string[]
  /** What `$.session.info()` names as the platform; left out, the call rejects, as no engine answer gives one. */
  platform?: 'macos' | 'windows' | 'wsl' | 'linux' | 'unknown'
  /** Makes a `$.fs.write` to this path fail, once the test says. */
  failWrite: ((path: string) => boolean) | undefined
  /** Makes a `$.store.set` of this key fail, once the test says. */
  failStoreSet: ((key: string) => boolean) | undefined
  /** Makes a `$.store.get` of this key fail, once the test says. */
  failStoreGet: ((key: string) => boolean) | undefined
  /** Each store key's version, as a versioned read answers it; a write bumps it. A test that writes `stored` itself, as another window would, bumps it too. */
  versions: Record<string, number>
  /** Makes a `$.fs.read` of this path fail, once the test says. */
  failRead: ((path: string) => boolean) | undefined
  /** Makes a `$.fs.list` of this folder fail, once the test says. */
  failList: ((path: string) => boolean) | undefined
  /** What each `$.command.register` declared. */
  registered: { name: string; description?: string; argumentHint?: string }[]
  /** What each `$.tool.register` declared. */
  tools: ToolSpec[]
  /** The permission verdict a check of the pack tool gets: allow unless the test says. */
  packCheck: { decision: 'allow' | 'ask' | 'deny'; reason?: string }
  /** The files the plugin removed (through `rm` or PowerShell's Remove-Item), by path. */
  removed: string[]
  /** What `$.http.fetch` answers; left out, the network is down and the call fails. */
  http: ((url: string, init: HttpInit | undefined) => HttpResponse | Promise<HttpResponse>) | undefined
  /** The url and init of each `$.http.fetch`. */
  fetched: { url: string; init: HttpInit | undefined }[]
  /** What a tool call answers, when the test says; else an empty Bash result. It may take its time. */
  toolResult: ((e: { tool: string } & Record<string, unknown>) => ToolCallResult | Promise<ToolCallResult>) | undefined
  /** Each `$.ui.notify` text, in order. */
  notified: string[]
  /** How many times `$.session.compact` was asked. */
  compactions: number
  /** Whether a compaction runs (its summary is the one message); by default the test engine skips it. */
  isCompacting: boolean
  /** The instructions each compaction reached the engine with, in order. */
  compactedWith: (string | undefined)[]
  /** Makes `$.session.compact` reject, as it does while a turn runs. */
  failCompact: boolean
  /** What `$.command.list` answers. */
  commands: CommandInfo[]
  /** Each prompt that reached the bottom of `prompt.submit`: its text and the context hooks added. */
  submitted: { text: string; context: readonly string[]; asUser?: boolean }[]
  /** What `$.session.root()` and `$.session.cwd()` answer: the folder the session started in until the test moves it, as `/cd` does. */
  root: string
  /** The input of each spawn that reached the engine, as the plugin's hooks left it. */
  spawned: AgentSpawnInput[]
  /** What `$.store` holds: the test's seed, then every write the plugin makes. */
  stored: Record<string, unknown>
  /** Makes `$.prompt.submit` reject, as a refused prompt does. */
  failSubmit: boolean
  /** When set, the bottom of `prompt.submit` drops each prompt with this reason, as a settings hook's block or a Stop does. */
  dropSubmit?: string
  /** What `$.session.surfaces()` answers: a person at a desktop, unless the test empties it (a -p run). */
  surfaces: string[]
  /** What `$.settings.read({ source })` answers, by source; a source left out holds nothing. */
  settings: Partial<Record<'user' | 'project' | 'local' | 'flag' | 'policy', Record<string, unknown>>>
}

export type ProcessAnswer = { exitCode: number; stdout: string; stderr: string }

const OUTSIDE_REPO: ProcessAnswer = { exitCode: 128, stdout: '', stderr: 'fatal: not a git repository' }

// The mod keeps the time of its last chime, so a test that starts its clock
// before an earlier test's chime would find itself inside the gap. Each test
// starts later than the last.
let epoch = 0
export const nextNow = (): number => {
  epoch += 1

  return epoch * 1_000_000
}

/** The engine beneath the plugin, as every test here needs it. */
export const boot = (
  on: On,
  options: { store?: Record<string, unknown>; env?: Record<string, string> } = {},
): World => {
  const world: World = {
    clock: mock.clock(on, { now: nextNow() }),
    listed: [],
    panes: [],
    opened: [],
    closed: [],
    statuses: [],
    runs: [],
    onRun: undefined,
    gitRuns: [],
    gitInits: [],
    gitAnswers: {},
    onList: undefined,
    onSpawn: undefined,
    onOpen: undefined,
    onStoreGet: undefined,
    logs: [],
    clips: [],
    toasts: [],
    copied: [],
    files: { '.claude-plugin/plugin.json': JSON.stringify({ name: 'agent-team', version: MANIFEST_VERSION }) },
    written: [],
    rawBytes: {},
    links: {},
    refusedLooks: [],
    failWrite: undefined,
    failStoreSet: undefined,
    failStoreGet: undefined,
    versions: {},
    failRead: undefined,
    failList: undefined,
    removed: [],
    registered: [],
    tools: [],
    packCheck: { decision: 'allow' },
    http: undefined,
    fetched: [],
    toolResult: undefined,
    notified: [],
    compactions: 0,
    isCompacting: false,
    compactedWith: [],
    failCompact: false,
    commands: [],
    submitted: [],
    stored: { ...options.store },
    spawned: [],
    root: '/',
    settings: {},
    surfaces: ['desktop'],
    failSubmit: false,
  }
  // The store as a plain record the test can read back after the plugin writes.
  on('store.get', async (_, e) => {
    if (world.failStoreGet?.(e.key) === true) throw new Error('store is busy')
    const value = world.stored[e.key]
    const version = world.versions[e.key] ?? 0
    await world.onStoreGet?.(e.key)

    // A versioned read answers its version beside the value, what stood when it was read: a write after it moves the version on.
    return (e.isVersioned === true ? { value, version } : { value }) as never
  })
  on('store.set', (_, e) => {
    if (world.failStoreSet?.(e.key) === true) throw new Error('store is full')
    const version = world.versions[e.key] ?? 0
    if (e.ifVersion !== undefined && e.ifVersion !== version) return { value: { isSet: false, version } } as never
    world.stored[e.key] = e.value
    world.versions[e.key] = version + 1

    return { value: e.ifVersion === undefined ? undefined : { isSet: true, version: version + 1 } } as never
  })
  on('store.delete', (_, e) => {
    delete world.stored[e.key]
    world.versions[e.key] = (world.versions[e.key] ?? 0) + 1

    return { value: undefined }
  })
  on('store.keys', () => ({ value: Object.keys(world.stored) }))
  mock.env(on, { ...SPANISH, ...options.env })
  on('command.register', (_, e) => {
    world.registered.push(e)

    return { value: { command: 'agent-team' } }
  })
  on('tool.register', (_, e) => {
    world.tools.push(e)

    return { value: { tool: `mcp__agent-team__${e.name}` } }
  })
  on('classic.SessionStart', () => ({}))
  on('tool.check', { tool: 'mcp__agent-team__skill_packs' }, () => world.packCheck)
  on('ui.open', async ($, e) => {
    world.opened.push(e.title ?? e.id)
    await world.onOpen?.($)

    return { value: { isPlaced: true } }
  })
  on('ui.close', (_, e) => {
    world.closed.push(e.id)

    return { value: undefined }
  })
  on('ui.panes', () => ({
    value: world.panes.map(id => ({ id, title: id, isShown: true, isFocused: false, isPlaced: true })),
  }))
  on('ui.status', (_, e) => {
    world.statuses.push(e.text)

    return { value: undefined }
  })
  on('session.start', (_, e) => {
    world.root = e.cwd

    return { cwd: e.cwd }
  })
  on('session.root', () => ({ value: world.root }))
  on('session.cwd', () => ({ value: world.root }))
  on('agent.list', async () => {
    await world.onList?.()

    return { value: world.listed }
  })
  // The tool_use_id of a spawn is the id of the agent it starts; with no model
  // asked for, the parent's is what the engine resolves.
  on('agent.spawn', async (_, e) => {
    world.spawned.push(e)
    await world.onSpawn?.()

    return { agentId: e.tool_use_id, model: e.model ?? e.parentModel }
  })
  on('ui.log', (_, e) => {
    world.logs.push(e.text)

    return { value: undefined }
  })
  on('tool.call', async (_, e) => (await world.toolResult?.(e)) ?? { result: { stdout: '', stderr: '', interrupted: false } })
  on('skill.prompt', (_, e) => ({ text: e.text }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  on('session.receive', (_, e) => ({ text: e.text }))
  on('session.measure', (_, e) => ({ changed: e.changed }))
  on('process.run', async (_, e) => {
    const done = { isStdoutTruncated: false, isStderrTruncated: false }
    if (e.argv[0] === 'git' || e.argv[0] === 'gh') {
      world.gitRuns.push(e.argv.join(' '))
      world.gitInits.push(e.init)
      const answer = world.gitAnswers[e.argv.slice(0, 2).join(' ')] ?? OUTSIDE_REPO

      return { value: { ...answer, ...done } }
    }
    world.runs.push({ argv: e.argv, init: e.init })
    const custom = await world.onRun?.(e.argv, e.init)
    if (custom !== undefined) return { value: { ...custom, ...done } }
    // A removal, as the plugin asks for one: `rm -f -- <path>`, or PowerShell with the path in AGENT_TEAM_DELETE.
    const doomed = e.argv[0] === 'rm' ? e.argv[e.argv.length - 1] : e.init?.env?.AGENT_TEAM_DELETE
    if (doomed !== undefined) {
      world.removed.push(plainPath(doomed))
      delete world.files[plainPath(doomed)]
    }

    return { value: { exitCode: 0, stdout: '', stderr: '', ...done } }
  })
  on('command.list', () => ({ value: world.commands }))
  on('classic.StopFailure', () => ({}))
  on('prompt.submit', (_, e) => {
    // A failing hook leaves the event unanswered, so the engine rejects the caller: a prompt that could not be sent.
    if (world.failSubmit) throw new Error('the prompt is busy')
    if (world.dropSubmit !== undefined) return { drop: world.dropSubmit }
    world.submitted.push({ text: e.text, context: e.context ?? [], ...((e as { asUser?: boolean }).asUser === true || (e.origin as { asUser?: boolean } | undefined)?.asUser === true ? { asUser: true } : {}) })

    return { text: e.text, ...(e.context === undefined ? {} : { context: e.context }) }
  })
  on('ui.notify', (_, e) => {
    world.notified.push(e.text)

    return { value: { isSent: true, channel: 'client' } }
  })
  on('session.compact', (_, e) => {
    world.compactions += 1
    world.compactedWith.push(e.instructions)
    if (world.failCompact) throw new Error('a turn is running')

    return world.isCompacting ? { messages: [{ role: 'user', text: 'summary', toolUses: [] }] } : { skip: 'probado desde el test' }
  })
  on('ui.copy', (_, e) => {
    world.copied.push(e.text)

    return { value: { isCopied: true } as never }
  })
  on('ui.toast', (_, e) => {
    world.toasts.push(e.text)

    return { value: undefined }
  })
  // A test names files as the tool output would on its own system; the engine
  // may hand the path back resolved against the plugin folder (a Windows path
  // on Linux reads as relative), so a file matches by the path it ends with.
  /** Where a path leads: a link is followed to its file. */
  const target = (path: string): string => world.links[plainPath(path)] ?? plainPath(path)
  const fileAt = (path: string): string | undefined => {
    const plain = plainPath
    const asked = target(path)
    const keys = Object.keys(world.files)
    const key = keys.find(k => asked === plain(k)) ?? keys.find(k => asked.endsWith(`/${plain(k)}`))

    return key === undefined ? undefined : world.files[key]
  }
  on('session.info', () => {
    if (world.platform === undefined) throw new Error('no platform in this test')

    return { value: { platform: world.platform } as never }
  })
  on('fs.stat', (_, e) => {
    if (e.resolve === true && world.refusedLooks.includes(plainPath(e.path))) return { value: { kind: 'other', size: 0, mtimeMs: 0, isLink: true } }
    const text = fileAt(e.path)
    // A folder is any path some file lies under.
    const folder = target(e.path).replace(/\/+$/, '')
    if (text === undefined && Object.keys(world.files).some(k => k.startsWith(`${folder}/`))) {
      return { value: { kind: 'dir', size: 0, mtimeMs: 0, isLink: false, ...(e.resolve ? { realPath: folder } : {}) } }
    }
    if (text === undefined) throw new Error(`ENOENT: ${e.path}`)
    const isLink = world.links[plainPath(e.path)] !== undefined

    return { value: { kind: 'file', size: text.length, mtimeMs: 0, isLink, ...(e.resolve ? { realPath: target(e.path) } : {}) } }
  })
  on('fs.read', (_, e) => {
    if (world.failRead?.(plainPath(e.path)) === true) throw new Error('EBUSY: resource busy')
    const text = fileAt(e.path)
    if (text === undefined) throw new Error(`ENOENT: ${e.path}`)
    const raw = world.rawBytes[target(e.path)]
    if (e.as === 'bytes') return { value: { base64: base64Of(raw ?? [...new TextEncoder().encode(text)]) } }

    return { value: raw === undefined ? text : new TextDecoder('utf-8').decode(new Uint8Array(raw)) }
  })
  on('fs.list', (_, e) => {
    if (world.failList?.(plainPath(e.path)) === true) throw new Error('EACCES: permission denied')
    const dir = plainPath(e.path).replace(/\/+$/, '')
    const inside = Object.keys(world.files)
      .filter(k => k.startsWith(`${dir}/`))
      .map(k => k.slice(dir.length + 1))
    const names = inside.filter(rest => !rest.includes('/'))
    // A file further down makes a folder here.
    const folders = [...new Set(inside.filter(rest => rest.includes('/')).map(rest => rest.slice(0, rest.indexOf('/'))))]

    return {
      value: [
        ...names.map(name => ({ name, kind: 'file' as const, size: 0, mtimeMs: 0, isLink: false })),
        ...folders.map(name => ({ name, kind: 'dir' as const, size: 0, mtimeMs: 0, isLink: false })),
      ],
    }
  })
  on('fs.exists', (_, e) => {
    const asked = plainPath(e.path).replace(/\/+$/, '')

    return { value: fileAt(e.path) !== undefined || Object.keys(world.files).some(k => k.startsWith(`${asked}/`)) }
  })
  on('session.surfaces', () => ({ value: world.surfaces as never }))
  // With no source, the layers merged as the engine merges them: later sources win, an object value merged per key.
  on('settings.read', (_, e) => {
    if (e.source !== undefined) return { value: world.settings[e.source] ?? {} }
    const merged: Record<string, unknown> = {}
    for (const source of ['user', 'project', 'local', 'flag', 'policy'] as const) {
      for (const [key, value] of Object.entries(world.settings[source] ?? {})) {
        const was = merged[key]
        const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v)
        merged[key] = isObject(was) && isObject(value) ? { ...was, ...value } : value
      }
    }

    return { value: merged }
  })
  on('fs.write', (_, e) => {
    if (world.failWrite?.(plainPath(e.path)) === true) throw new Error('EACCES: permission denied')
    // a write over a link's own path replaces the link with a file: only a write to what it leads to keeps it
    const at = plainPath(e.path)
    world.written.push(at)
    delete world.links[at]
    world.files[at] = e.text

    return { value: undefined }
  })
  on('http.fetch', async (_, e) => {
    world.fetched.push({ url: e.url, init: e.init })
    if (world.http === undefined) throw new Error('network is down')

    return { value: await world.http(e.url, e.init) }
  })
  on('audio.play', (_, e) => {
    world.clips.push(e.clip.asset)

    return { value: undefined }
  })
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)

    return <Text>engine</Text>
  })

  return world
}

/** The input of a spawn: what the caller says, the engine's own fields filled in. */
export const spawnInput = (
  input: Pick<AgentSpawnInput, 'subagentType'> & Partial<AgentSpawnInput>,
): AgentSpawnInput => ({
  tool_use_id: 'agent-1',
  prompt: 'Do the job',
  description: 'The job',
  provider: { plugin: 'engine', tier: 'core' },
  parentModel: 'claude-opus-5-5',
  background: false,
  fork: false,
  ...input,
})

/** What the person types to run `/agent-team`. */
export const AGENT_TEAM_COMMAND = {
  command: 'agent-team',
  args: '',
  origin: { kind: 'composer' },
  presentation: { isFullscreen: false, columns: 80 },
} as const

/**
 * Expands skills as the engine does when it loads one (`skill.prompt`), each with its frontmatter: what tells
 * the plugin whether a skill runs in a fork or only adds instructions. A skill never expanded stays unknown.
 */
export const expandSkills = async ($: Engine, skills: Record<string, Record<string, unknown>>): Promise<void> => {
  for (const [skill, frontmatter] of Object.entries(skills)) {
    await $.skill.prompt({ skill, text: 'the skill', frontmatter, source: 'plugin' } as never)
  }
}

/** Spawns an agent whose id is `id`. */
export const spawn = (
  $: Engine,
  id: string,
  subagentType: string,
  more: Partial<AgentSpawnInput> = {},
) => $.agent.spawn(spawnInput({ tool_use_id: id, subagentType, description: `Job ${id}`, ...more }))

type Usage = {
  input_tokens: number
  output_tokens: number
  cache_read_input_tokens: number
  cache_creation_input_tokens: number
  ephemeral_5m_input_tokens?: number
  ephemeral_1h_input_tokens?: number
  model: string
}

/** Ends the agent's turn the way `reason` says. */
export const finish = (
  $: Engine,
  agentId: string | undefined,
  reason: 'answer' | 'aborted' | 'refusal' | 'error' = 'answer',
  usage?: Usage,
) =>
  $.turn.complete({
    answer: 'ok',
    durationMs: 1000,
    isAborted: reason === 'aborted',
    turnId: `turn-${agentId ?? 'main'}`,
    agentId,
    usage,
    ...(reason === 'refusal'
      ? { reason, refusal: { category: null, explanation: null } }
      : { reason }),
  })

export const start = ($: Engine) => $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

/** Unfolds every Usage section that opens folded (all but Tokens), for tests that read what is inside them. */
export const openUsageFolds = async ($: Engine): Promise<void> => {
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  for (const key of ['fold-usage-context', 'fold-usage-compact', 'fold-usage-spend', 'fold-usage-savings', 'fold-usage-roles', 'fold-usage-measure']) {
    if ((await ui.find({ type: 'Button', key })) !== undefined) await ui.press({ key })
  }
  await ui.unmount()
}

/** Unfolds the Team tab's "Team actions", folded when the pane opens, for tests that read Claude's and the agents' rows. */
export const openActions = async ($: Engine): Promise<void> => {
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  if ((await ui.find({ type: 'Button', key: 'fold-actions' })) !== undefined) await ui.press({ key: 'fold-actions' })
  await ui.unmount()
}

export const TAB_IDS = ['team', 'skills', 'jobs', 'github', 'usage'] as const

/** Every tab that can be pressed: the ones TAB_IDS scans, and the project tab, which a test asks for by name. */
type TabId = (typeof TAB_IDS)[number] | 'project'

/** An agent as the engine lists it, with the fields a test does not care about filled in. */
export const agentInfo = (one: Pick<AgentInfo, 'id' | 'type' | 'description' | 'status'>): AgentInfo => ({
  kind: 'local_agent',
  taskStatus: 'running',
  label: one.description,
  startTime: 0,
  cwd: '/',
  tokenCount: 0,
  tokenSamples: [],
  hasRow: true,
  ...one,
})

/** Shows a tab, as a press on its button does. */
export const onTab = async ($: Engine, id: TabId): Promise<void> => {
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: `tab-${id}` })
  await ui.unmount()
}

/** The tab the pane shows now, read off the pressed-looking button. */
const shownTab = async ($: Engine): Promise<(typeof TAB_IDS)[number]> => {
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  let current: (typeof TAB_IDS)[number] = 'team'
  for (const id of TAB_IDS) {
    const button = await ui.find({ type: 'Button', key: `tab-${id}` })
    if (button?.props.variant === 'primary') current = id
  }
  await ui.unmount()

  return current
}

/**
 * Whether the pane shows a Text matching `text`, on `surface`, in any tab
 * (or in `tab` alone): the tabs are tried in turn and the one shown before is
 * shown again.
 */
export const shows = async (
  $: Engine,
  surface: (typeof SURFACES)[number],
  text: RegExp,
  type = 'Text',
  tab?: TabId,
): Promise<boolean> => {
  const was = await shownTab($)
  let found = false
  // With `tab`, only that tab is looked at: where the text is drawn is part of the check.
  const order = tab === undefined ? [was, ...TAB_IDS.filter(one => one !== was)] : [tab]
  for (const id of order) {
    if (id !== was) await onTab($, id)
    const ui = await $.ui.mount({ ...PANE, surface })
    found = (await ui.find({ type, text })) !== undefined
    await ui.unmount()
    if (found) break
  }
  if ((await shownTab($)) !== was) await onTab($, was)

  return found
}

export const usage = (model: string, input = 0, output = 0, cacheWrite = 0, cacheRead = 0) => ({
  input_tokens: input,
  output_tokens: output,
  cache_creation_input_tokens: cacheWrite,
  cache_read_input_tokens: cacheRead,
  model,
})

/** Unfolds a team row: an agent's by its id, or Claude's with `main`. It stays unfolded on every surface. */
export const unfold = async ($: Engine, id: string): Promise<void> => {
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: id === 'main' ? 'main-row-x' : `agent-${id}-x` })
  await ui.unmount()
}

/** A frame's source without the cover a change draws inside it for a moment: the leaf's own picture. */
export const pictureOf = (source: string): string => {
  const cover = source.indexOf(`<g class="${COVER_CLASS}"`)

  return cover < 0 ? source : source.slice(0, cover) + source.slice(source.lastIndexOf('</svg>'))
}

/** The drawing's images as the desktop draws them, by key: the header, Claude, each slot and the wires; each its own picture, without a cover. */
export const drawingLeaves = async ($: Engine): Promise<Map<string, string>> => {
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const svgs = await ui.findAll({ type: 'Svg' })
  await ui.unmount()

  // each image's root carries its key as its id; a card's plate has none
  const keyed = svgs
    .map(svg => pictureOf(String(svg.props.source ?? '')))
    .map(source => [/^<svg [^>]*id="(drawing-[^"]+)"/.exec(source)?.[1], source] as const)
  // a leaf's first frame is the one it shows: the one after it is its last picture, held on top for a moment
  const shown = new Map<string, string>()
  for (const [key, source] of keyed) if (key !== undefined && !shown.has(key)) shown.set(key, source)

  return shown
}

/** The drawing's markup as the desktop draws it: its images, the header with the usage first, one after another. */
export const drawing = async ($: Engine): Promise<string> => [...(await drawingLeaves($)).values()].join('')

/** What the store's one entry for the packs and their groups holds, as the plugin wrote it. */
const shelfOf = (world: Pick<World, 'stored'>): { shape?: unknown; packs?: unknown; groups?: unknown } => (world.stored.packShelf ?? {}) as { shape?: unknown; packs?: unknown; groups?: unknown }

/** The packs the store holds now, one per slot, empty slots as null. */
export const storedPacks = (world: Pick<World, 'stored'>): ReturnType<typeof packsFrom> => packsFrom(shelfOf(world).packs)

/** The pack groups the store holds now, in order. */
export const storedGroups = (world: Pick<World, 'stored'>): ReturnType<typeof packGroupsFrom> => packGroupsFrom(shelfOf(world).groups)

/** Another window on this version writes the packs, the groups or both: the entry's version moves on, as the engine's store does. */
export const writeShelf = (world: World, change: { packs?: unknown; groups?: unknown }): void => {
  world.stored.packShelf = { shape: 1, packs: [], groups: [], ...shelfOf(world), ...change }
  world.versions.packShelf = (world.versions.packShelf ?? 0) + 1
}
