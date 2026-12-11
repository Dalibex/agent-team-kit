import { atom, update } from 'claude-code'
import type { EngineInterface, SessionContextBreakdown, SessionContextUsage, SessionRateLimit } from 'claude-code'

import type { AgentRow, ContextLimit, LimitWindow, TeamRun, Tokens, Trail, Usage } from '../types'
import { t } from './i18n'
import { contextOf, NO_COMPACT, NO_STATS, promptWords, resultTokens, STATS_SHAPE, textsTokens, withTeamRun, withToolResult, withTurnEnd } from './stats'

// The state this module writes: what the usage tab counts (see stats.ts for the pure part).
const stats = atom({ plugin: 'agent-team', key: 'stats' } as const, NO_STATS, { shape: STATS_SHAPE })
const compact = atom({ plugin: 'agent-team', key: 'compact' } as const, NO_COMPACT)

export const NO_USAGE: Usage = { at: 0, windows: [] }

/** The two windows a subscription has, in the order the pane shows them. */
const ORDER = ['five_hour', 'seven_day']

/** Where a reading turns amber, then red, and where a toast warns of it. */
export const WARN_AT = [80, 95] as const

const MINUTE = 60_000
/** Points a trail keeps: about one per turn, the oldest leave first. */
const TRAIL_POINTS = 60
/** Two reset times this close apart name the same window (the API may round). */
const SAME_WINDOW_MS = 10 * MINUTE
/** An unchanged reading is still recorded this often, so a flat stretch shows as flat. */
const FLAT_POINT_MS = 10 * MINUTE
/** The projection reads the rate over this last stretch of the window. */
const RATE_SPAN_MS = 90 * MINUTE
/** And only once the readings span this long and rose at least a point. */
const RATE_MIN_MS = 10 * MINUTE

/**
 * What the context is measured against, when it is less than the model's
 * window: the point where auto-compaction runs, while it is on, else a
 * compaction window the person set (`autoCompactWindow`). Past that point the
 * conversation is compacted, so warning only against the model's window
 * would come too late.
 */
export const contextLimitOf = (
  b: Pick<SessionContextBreakdown, 'rawMaxTokens' | 'autoCompactThreshold' | 'isAutoCompactEnabled'>,
  window: number,
): ContextLimit | undefined => {
  const threshold = b.autoCompactThreshold
  if (b.isAutoCompactEnabled && threshold !== undefined && threshold > 0 && threshold < window) return { tokens: threshold, kind: 'compact' }
  if (b.rawMaxTokens > 0 && b.rawMaxTokens < window) return { tokens: b.rawMaxTokens, kind: 'window' }

  return undefined
}

/** The engine's context figures as the pane keeps them: the percent against `limit` when one applies. */
export const contextOfUsage = (c: SessionContextUsage, limit: ContextLimit | undefined): NonNullable<Usage['context']> => {
  const { tokens, percent, window } = c
  if (limit === undefined) {
    return { window, ...(tokens === undefined ? {} : { tokens }), ...(percent === undefined ? {} : { percent }) }
  }

  return {
    window,
    limit,
    ...(tokens === undefined ? {} : { tokens, percent: Math.round((tokens / limit.tokens) * 100) }),
  }
}

/** The engine's figures as the pane keeps them: reset times as clock milliseconds, the context against its limit. */
export const usageOf = (
  figures: { rateLimits: readonly SessionRateLimit[]; context: SessionContextUsage },
  at: number,
  limit?: ContextLimit,
): Usage => {
  const windows: LimitWindow[] = figures.rateLimits
    .map(w => {
      const resetsAt = w.resetsAt === undefined ? Number.NaN : Date.parse(w.resetsAt)

      return Number.isNaN(resetsAt)
        ? { kind: w.kind, percent: w.percentUsed }
        : { kind: w.kind, percent: w.percentUsed, resetsAt }
    })
    .sort((a, b) => rank(a.kind) - rank(b.kind))

  return { at, windows, context: contextOfUsage(figures.context, limit) }
}

/**
 * Adds a reading of the five-hour window to its trail. A new reset starts a
 * new trail; a reading equal to the last is kept only every ten minutes.
 */
export const extendTrail = (trail: Trail | undefined, w: LimitWindow | undefined, at: number): Trail | undefined => {
  if (w === undefined) return trail
  const isSame =
    trail !== undefined &&
    (trail.resetsAt === undefined || w.resetsAt === undefined
      ? trail.resetsAt === w.resetsAt
      : Math.abs(trail.resetsAt - w.resetsAt) < SAME_WINDOW_MS)
  const points = isSame ? trail.points : []
  const last = points[points.length - 1]
  const isNews = last === undefined || last[1] !== w.percent || at - last[0] >= FLAT_POINT_MS

  return {
    ...(w.resetsAt === undefined ? {} : { resetsAt: w.resetsAt }),
    points: isNews ? [...points, [at, w.percent] as [number, number]].slice(-TRAIL_POINTS) : points,
  }
}

/** A trail read back from the store, or undefined when it is not one. */
export const trailFrom = (value: unknown): Trail | undefined => {
  if (typeof value !== 'object' || value === null) return undefined
  const { resetsAt, points } = value as { resetsAt?: unknown; points?: unknown }
  if (!Array.isArray(points)) return undefined
  const valid = points.filter(
    (p): p is [number, number] => Array.isArray(p) && p.length === 2 && p.every(n => typeof n === 'number'),
  )

  return { ...(typeof resetsAt === 'number' ? { resetsAt } : {}), points: valid.slice(-TRAIL_POINTS) }
}

/**
 * When the window reaches 100 % at the rate of its last ninety minutes, or
 * undefined: too few readings, no rise, or it resets before then.
 */
export const projectionOf = (trail: Trail | undefined): number | undefined => {
  const points = trail?.points ?? []
  const last = points[points.length - 1]
  if (last === undefined || last[1] >= 100) return undefined
  const first = points.find(p => last[0] - p[0] <= RATE_SPAN_MS) ?? last
  const span = last[0] - first[0]
  const rise = last[1] - first[1]
  if (span < RATE_MIN_MS || rise < 1) return undefined
  const eta = last[0] + ((100 - last[1]) * span) / rise

  return trail?.resetsAt !== undefined && eta >= trail.resetsAt ? undefined : eta
}

const rank = (kind: string): number => {
  const i = ORDER.indexOf(kind)

  return i === -1 ? ORDER.length : i
}

/** A window's name in full, for the Usage card. */
export const windowName = (kind: string): string =>
  kind === 'five_hour' ? t('window.fiveHour') : kind === 'seven_day' ? t('window.sevenDay') : kind === 'spend_limit' ? t('window.spend') : kind

/** A window's name in two or three characters, for the summary strip. */
export const windowShort = (kind: string): string =>
  kind === 'five_hour' ? '5h' : kind === 'seven_day' ? '7d' : kind === 'spend_limit' ? '$' : kind.slice(0, 3)

export type Level = 'calm' | 'warm' | 'hot'

export const levelOf = (percent: number): Level =>
  percent >= WARN_AT[1] ? 'hot' : percent >= WARN_AT[0] ? 'warm' : 'calm'

/** Where the context bar turns amber, then red; the person's prompt carries a line about it from the first. */
export const CONTEXT_WARN_AT = [85, 95] as const

export const contextLevelOf = (percent: number): Level =>
  percent >= CONTEXT_WARN_AT[1] ? 'hot' : percent >= CONTEXT_WARN_AT[0] ? 'warm' : 'calm'

/** The weekday's short name, 0 for Sunday. */
const dayName = (day: number): string => t(`day.${day as 0 | 1 | 2 | 3 | 4 | 5 | 6}`)

const twoDigits = (n: number): string => String(n).padStart(2, '0')

/**
 * When a window resets, in words: "resets in 2 h 13 min" within a day,
 * else the weekday and the local time ("resets on Thu at 14:00").
 */
export const resetText = (resetsAt: number | undefined, at: number): string | undefined => {
  if (resetsAt === undefined) return undefined
  const left = resetsAt - at
  if (left <= 0) return t('reset.now')
  const minutes = Math.ceil(left / 60_000)
  if (minutes < 60) return t('reset.inMin', { n: minutes })
  if (minutes < 24 * 60) {
    const rest = minutes % 60
    const h = Math.floor(minutes / 60)

    return rest === 0 ? t('reset.inHours', { h }) : t('reset.inHoursMin', { h, m: rest })
  }
  const when = new Date(resetsAt)

  return t('reset.on', { day: dayName(when.getDay()), time: `${twoDigits(when.getHours())}:${twoDigits(when.getMinutes())}` })
}

/**
 * When a window resets, as a wall clock: "18:40" the same day, "jue 14:00"
 * another. It changes only when the day does, so a drawing that shows it
 * does not redraw every minute.
 */
export const resetClock = (resetsAt: number | undefined, at: number): string | undefined => {
  if (resetsAt === undefined) return undefined
  const when = new Date(resetsAt)
  const hhmm = `${twoDigits(when.getHours())}:${twoDigits(when.getMinutes())}`

  return when.toDateString() === new Date(at).toDateString() ? hhmm : `${dayName(when.getDay())} ${hhmm}`
}

/** A percentage as the pane writes it: whole above 10, one decimal below. */
export const percentText = (percent: number): string =>
  `${percent >= 10 || Number.isInteger(percent) ? Math.round(percent) : percent.toFixed(1)}%`

/** A key per window, threshold and reset: one warning each, and a new window warns afresh. */
const warnKey = (w: LimitWindow, threshold: number): string => `${w.kind}@${threshold}@${w.resetsAt ?? 'sin-reinicio'}`

/**
 * The thresholds the windows crossed that were not warned of yet: one per
 * window, the highest it crossed, so a jump from 70 to 97 warns once.
 */
export const newWarnings = (
  windows: readonly LimitWindow[],
  warned: readonly string[],
): { keys: string[]; lines: string[] } => {
  const keys: string[] = []
  const lines: string[] = []
  for (const w of windows) {
    if (w.kind !== 'five_hour' && w.kind !== 'seven_day') continue
    const crossed = WARN_AT.filter(t => w.percent >= t)
    if (crossed.length === 0) continue
    const fresh = crossed.filter(t => !warned.includes(warnKey(w, t)))
    if (fresh.length === 0) continue
    keys.push(...crossed.map(t => warnKey(w, t)))
    lines.push(t('window.warning', { window: windowName(w.kind), percent: percentText(w.percent) }))
  }

  return { keys, lines }
}

/** Drops the warnings of windows that have reset: they can never match again. */
export const pruneWarned = (warned: readonly string[], at: number): string[] =>
  warned.filter(key => {
    const reset = Number(key.split('@')[2])

    return Number.isNaN(reset) || reset > at
  })

/** A thousand-separated count, short above ten thousand: 8.4k, 120k, 1.2M. */
export const kilo = (n: number): string =>
  n >= 1_000_000
    ? `${(n / 1_000_000).toFixed(1)}M`
    : n >= 1000
      ? `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}k`
      : String(n)

/** A token count rounded for a tight spot, as a window size is spoken of: 62k, 400k, 1M, 1.5M. */
export const roundTokens = (n: number): string =>
  n >= 1_000_000 ? `${Number((n / 1_000_000).toFixed(1))}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : String(n)

// ------------------------------------------------------------ the usage tab's figures

/** A breakdown being read, and whether another was asked meanwhile: it runs once more when this one settles. */
let isReading = false
let isAgain = false

/**
 * Reads the context breakdown again, the engine's own estimate (`summary`: no
 * request is made). Asked at the end of a turn and when the tab is opened,
 * never on the ticker.
 */
export async function refreshContext($: EngineInterface): Promise<void> {
  if (isReading) {
    isAgain = true

    return
  }
  isReading = true
  try {
    const figures = await $.session.usage({ breakdown: 'summary' })
    const raw = figures.context.breakdown
    if (raw !== undefined) {
      await update($, stats, s => ({ ...s, context: contextOf(raw) }))
      await readCompact($, figures.context.window, raw)
    }
  } finally {
    isReading = false
  }
  if (isAgain) {
    isAgain = false
    await refreshContext($)
  }
}

/**
 * What the "Compact at" row works from, read with each breakdown: the window
 * measured against and how it was settled, the variable that may decide it, and
 * whether the engine's `/autocompact` command is there (it is gated, so it is
 * looked for, not assumed).
 */
async function readCompact($: EngineInterface, modelWindow: number, raw: SessionContextBreakdown): Promise<void> {
  const env = (await $.env.get('CLAUDE_CODE_AUTO_COMPACT_WINDOW').catch(() => undefined))?.trim()
  const hasCommand = await $.command.list().then(
    list => list.some(c => c.name === 'autocompact'),
    () => false,
  )
  await update($, compact, c => {
    const { env: _env, ...rest } = c

    return {
      ...rest,
      modelWindow,
      window: raw.rawMaxTokens > 0 ? raw.rawMaxTokens : raw.maxTokens,
      source: raw.autocompactSource,
      model: raw.model,
      ...(env === undefined || env === '' ? {} : { env }),
      hasCommand,
    }
  })
}

/** A turn began: its prompt's first words go with it when it ends. */
export async function noteTurnStart($: EngineInterface, text: string, agentId: string | undefined): Promise<void> {
  if (agentId !== undefined) return
  const prompt = promptWords(text)
  await update($, stats, s => {
    const { prompt: _before, ...rest } = s

    return prompt === undefined ? rest : { ...rest, prompt }
  })
}

/** A turn ended: its tokens join the session's, and Claude's own may join the most expensive. */
export async function noteTurnEnd(
  $: EngineInterface,
  turn: { isMain: boolean; durationMs: number; tokens: Tokens | undefined; model?: string },
): Promise<void> {
  await update($, stats, s => withTurnEnd(s, turn))
}

/** Texts the kit injected (a brief's team context, notes, a board post): their estimated tokens join the coordination count. */
export async function noteCoordination($: EngineInterface, texts: readonly string[]): Promise<void> {
  const tokens = textsTokens(texts)
  if (tokens === 0) return
  await update($, stats, s => ({ ...s, coordination: (s.coordination ?? 0) + tokens }))
}

/** A team agent ended a round: its figures so far replace the ones the savings estimate had. */
export async function noteTeamRun($: EngineInterface, row: AgentRow, tokens: Tokens): Promise<void> {
  const run: TeamRun = {
    ...(row.model === undefined ? {} : { model: row.model }),
    tokens,
    calls: row.calls,
    ...(row.mainContext === undefined ? {} : { mainContext: row.mainContext }),
  }
  await update($, stats, s => ({ ...s, team: withTeamRun(s.team, row.id, run) }))
}

/** A tool's result came back: what it added to the context, estimated, goes to the tool's tally. */
export async function noteTool($: EngineInterface, tool: string, ran: { text?: string; result?: unknown }): Promise<void> {
  const tokens = resultTokens(ran)
  await update($, stats, s => ({ ...s, tools: withToolResult(s.tools, tool, tokens) }))
}

/** The conversation was compacted. */
export async function noteCompaction($: EngineInterface): Promise<void> {
  await update($, stats, s => ({ ...s, compactions: s.compactions + 1 }))
}

// ------------------------------------------------------------ the usage tool

/** The tool the model reads the plan's usage with, as it calls it: `mcp__agent-team__usage`. */
export const USAGE_TOOL = 'usage'

/** The usage tool's description and schema: short, and behind ToolSearch, so it costs no prompt until the model looks for it. */
export const USAGE_TOOL_SPEC = {
  name: USAGE_TOOL,
  description:
    "The plan's usage as the pane shows it: the 5-hour window (with when it resets and, when known, when it would fill), " +
    'the week, the context, the time of day and the team agents running. Read-only; call it when pacing work matters, such as before launching several agents.',
  inputSchema: { type: 'object', properties: {} },
}

/** A wait in words, English, for the model: `2 h 13 min`, `45 min`, `3 d 4 h`. */
const waitText = (ms: number): string => {
  const minutes = Math.max(1, Math.ceil(ms / 60_000))
  if (minutes < 60) return `${minutes} min`
  if (minutes < 24 * 60) return minutes % 60 === 0 ? `${minutes / 60} h` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`
  const hours = Math.round(minutes / 60)

  return hours % 24 === 0 ? `${hours / 24} d` : `${Math.floor(hours / 24)} d ${hours % 24} h`
}

const clockText = (at: number): string => {
  const d = new Date(at)

  return `${twoDigits(d.getHours())}:${twoDigits(d.getMinutes())}`
}

/**
 * What the usage tool answers: plain English lines for the model. Nothing is
 * invented: with no reading yet it says so. The projection is the pane's own
 * (a straight line through the five-hour window's recent readings).
 */
export const usageToolText = (usage: Usage, running: readonly Pick<AgentRow, 'role'>[], at: number): string => {
  const lines: string[] = []
  if (usage.windows.length === 0 && usage.context === undefined) {
    lines.push('No usage figures yet: the first reading arrives after the first turn.')
  }
  for (const w of usage.windows) {
    const name = w.kind === 'five_hour' ? '5-hour window' : w.kind === 'seven_day' ? 'Week' : w.kind === 'spend_limit' ? 'Spend limit' : w.kind
    const resets = w.resetsAt === undefined ? '' : w.resetsAt <= at ? ', resetting now' : `, resets in ${waitText(w.resetsAt - at)}`
    const eta = w.kind === 'five_hour' ? projectionOf(usage.trail) : undefined
    const fills = eta === undefined ? '' : `; at this pace it fills at ${clockText(eta)}`
    lines.push(`${name}: ${percentText(w.percent)} used${resets}${fills}`)
  }
  const c = usage.context
  if (c !== undefined && c.tokens !== undefined) {
    const against = c.limit === undefined ? c.window : c.limit.tokens
    const kind = c.limit?.kind === 'compact' ? ', where auto-compaction runs' : ''
    lines.push(`Context: ${kilo(c.tokens)} of ${kilo(against)} tokens (${percentText(c.percent ?? Math.round((c.tokens / against) * 100))})${kind}`)
  }
  lines.push(`Time now: ${clockText(at)}`)
  if (running.length > 0) {
    const roles = [...new Set(running.map(a => a.role))].sort()
    lines.push(`Team agents running: ${running.length} (${roles.join(', ')})`)
  }

  return lines.join('\n')
}
