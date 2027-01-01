// The team rules the pane can put in the person's CLAUDE.md, and the pure logic that places them there.
// The text is for the model: it stays English in both languages.

import { textHash } from './state'

/** The markers existing users already have in their files: the block between them is the pane's to replace or remove. */
export const RULES_START = '<!-- agent-team:reglas:inicio -->'
export const RULES_END = '<!-- agent-team:reglas:fin -->'

/** The rules as 0.8.4 shipped them: a block holding them is upgraded in place. */
const RULES_0_8_4 = `## Agent team

I have a team of agents from the agent-team plugin: \`agent-team:explorer\`
(Haiku, read-only search), \`agent-team:implementer\` (Sonnet, makes agreed
changes and verifies them), \`agent-team:tester\` (Sonnet, writes and runs
tests, touches only test files) and \`agent-team:reviewer\` (Opus, reviews
without editing). You lead them: you plan, brief them, check their work and
decide with me. Delegate as these rules say without asking me first; the
decisions stay mine.

### When to delegate

- **explorer**: when an answer needs reading more than five files, or a
  search in code you have not read this session. Work from its report: do not
  reread the files it cited unless you are about to edit them.
- **implementer**: once a change is agreed (a plan step, a fix I approved)
  and it takes more than a couple of edits. Small edits you make yourself.
- **tester**: after a non-trivial change, to cover it and run the suite. A bug
  it finds in production code is reported to me, and the fix is decided with
  me.
- **reviewer**: before proposing a commit of a non-trivial change. Skip it for
  trivial or mechanical diffs (renames, formatting, typos in docs): it is the
  costliest member.
- Run independent agents in parallel, for example the tester and the reviewer
  on the same finished change. Never two agents editing the same files.
- Don't delegate when it costs more than doing it yourself, and never delegate
  a decision that is mine.

### Briefs

An agent does not see our conversation, so every brief carries what it needs,
under these headings:

- **Goal**: what to achieve, in one or two sentences.
- **Why**: what it is for, and the decision behind it (what we chose and what
  we ruled out).
- **Files**: paths with line ranges to start from, taken from what you or the
  explorer already read, so the agent does not explore again.
- **Done when**: the observable result and the check to run.
- **Limits**: what not to touch; never commit or push.

The plugin adds a \`<team-context>\` block with the project, its branch and the
skills I have picked in the pane. Name in the brief the ones that matter for
the task.

### Questions and follow-ups

- An agent that lacks something stops and answers with \`QUESTIONS:\`. Answer
  what you can by continuing that same agent with SendMessage: it keeps its
  context, which costs far less than a new spawn. What is mine to decide, ask
  me, then continue the agent with my answer.
- To fix or extend an agent's own work, continue it with SendMessage instead
  of spawning a new one.

### Checking their work

- Check what each agent returns (its diff, its test output) before accepting
  it. A report without the command's output is not verified.
- Tell me in one line what each agent did.`

/** The Briefs rule 0.10.2 added: the text shipped from 0.8.5 to 0.10.1 is the 0.10.2 text without it. */
const TESTS_FIRST_RULE = `Before briefing a change to existing behaviour or a design-heavy step, have
the explorer list the tests that pin the current behaviour, and put them in
the brief.

`

/** The tester's line as 0.10.2 shipped it, and the line that replaced it. */
const TESTER_0_10_2 = '- **tester**: after a non-trivial change, to cover it and run the suite.'
const TESTER_RULE = `- **tester**: once a non-trivial change is finished, to cover it and run the
  whole suite once.`

/** The fix loop's rerun line as 0.10.2 shipped it, and the line that replaced it. */
const FIX_RERUN_0_10_2 = `- After each fix the tester reruns the suite and the reviewer reviews only the
  fix's diff.`
const FIX_RERUN_RULE = `- After each fix only the tests of the area it touched run again, and the
  reviewer reviews only the fix's diff.`

/** The follow-up line as 0.10.2 shipped it, and the line that replaced it: a new step goes to a fresh agent. */
const FOLLOW_UP_0_10_2 = `- To fix or extend an agent's own work, continue it with SendMessage instead
  of spawning a new one.`
const FOLLOW_UP_RULE = `- To fix an agent's own work, continue it with SendMessage instead of
  spawning a new one. A new step goes to a fresh agent with a narrow brief: a
  continuation carries the agent's whole context, so it costs more.`

/** When tests run, added after 0.10.3: the whole suite once per finished change, targeted runs otherwise. */
const TEST_RUNS_RULE = `### Test runs

The whole suite is the costly run: it runs once per finished change, unless I
ask for more.

- While a change is built, whoever builds it runs only the test files of the
  area it touches: red, then green.
- When the implementation is finished, the tester runs the whole suite once.
- The reviewer works from the diff and that run's output; it runs a single
  test only to prove a finding.
- Before proposing commits or a release, the whole suite and the project's
  checks run again only if the code changed since their last green run.

`

/** The rules as 0.10.4 shipped them, with delegation on fixed thresholds: a block holding them is upgraded in place. */
const RULES_0_10_4 = `## Agent team

I have a team of agents from the agent-team plugin: \`agent-team:explorer\`
(Haiku, read-only search), \`agent-team:implementer\` (Sonnet, makes agreed
changes and verifies them), \`agent-team:tester\` (Sonnet, writes and runs
tests, touches only test files) and \`agent-team:reviewer\` (Opus, reviews
without editing). You lead them: you plan, brief them, check their work and
decide with me. Delegate as these rules say without asking me first; the
decisions stay mine.

### When to delegate

- **explorer**: when an answer needs reading more than five files, or a
  search in code you have not read this session. Work from its report: do not
  reread the files it cited unless you are about to edit them.
- **implementer**: once a change is agreed (a plan step, a fix I approved)
  and it takes more than a couple of edits. Small edits you make yourself.
${TESTER_RULE}
- **reviewer**: before proposing a commit of a non-trivial change. Skip it for
  trivial or mechanical diffs (renames, formatting, typos in docs): it is the
  costliest member.
- Run independent agents in parallel, for example the tester and the reviewer
  on the same finished change. Never two agents editing the same files.
- Don't delegate when it costs more than doing it yourself, and never delegate
  a decision that is mine.

### Models

The implementer and the tester run on Sonnet. When one task touches security
or authorization, data integrity (transactions, migrations, concurrency), a
public interface, a change across modules or delicate domain logic, launch
that agent with \`model: "opus"\` for that task only, and tell me in one line
what you escalated and why.

### Briefs

An agent does not see our conversation, so every brief carries what it needs,
under these headings:

- **Goal**: what to achieve, in one or two sentences.
- **Why**: what it is for, and the decision behind it (what we chose and what
  we ruled out).
- **Files**: paths with line ranges to start from, taken from what you or the
  explorer already read, so the agent does not explore again.
- **Done when**: the observable result and the check to run.
- **Limits**: what not to touch; never commit or push.

${TESTS_FIRST_RULE}The plugin adds a \`<team-context>\` block with the project, its branch and the
skills I have picked in the pane. Name in the brief the ones that matter for
the task.

### Questions and follow-ups

- An agent that lacks something stops and answers with \`QUESTIONS:\`. Answer
  what you can by continuing that same agent with SendMessage: it keeps its
  context, which costs far less than a new spawn. What is mine to decide, ask
  me, then continue the agent with my answer.
${FOLLOW_UP_RULE}

${TEST_RUNS_RULE}### Fix loop

- A tester failure on agreed behaviour with a clear cause, or a reviewer
  correctness finding with a concrete failure scenario and a fix inside the
  agreed design, goes back to the implementer without asking me. An ambiguity
  in the requirement or the design, and design or style findings, come to me.
${FIX_RERUN_RULE}
- Stop and ask me when the same failure comes back two rounds in a row
  without progress, and in any case after five rounds. Count the rounds per
  agent; the pane shows them to me as ↻.

### Checking their work

- Check what each agent returns (its diff, its test output) before accepting
  it. A report without the command's output is not verified.
- Tell me in one line what each agent did.`

/** The parallel-pieces line as 0.10.5 shipped it, before waiting or reading stopped counting as the other piece. */
const PARALLEL_0_10_5 = `- **Independent pieces in parallel**: parts of a change with clean
  boundaries, one implementer each. Never two agents editing the same files.`
const PARALLEL_RULE = `- **Independent pieces in parallel**: parts of a change with clean
  boundaries, one implementer each, while you or another implementer build
  another part at the same time. Never two agents editing the same files.`

/** The work-directly line as 0.10.5 shipped it, before a short context sent Claude to a handover. */
const DIRECT_0_10_5 = `Work directly for the rest: a handful of tool calls, a change inside context
you already hold, a design question, or checking your own work.`
const DIRECT_RULE = `Work directly for the rest: a handful of tool calls, a change inside context
you already hold, a design question, or checking your own work. When the
context runs short, the edits stay yours: write a handover for the next
conversation.`

/** The models paragraph as 0.10.5 shipped it, before it said that it applies once Claude delegates. */
const MODELS_0_10_5 = `The implementer and the tester run on Sonnet. When one task touches security
or authorization, data integrity (transactions, migrations, concurrency), a
public interface, a change across modules or delicate domain logic, launch
that agent with \`model: "opus"\` for that task only, and tell me in one line
what you escalated and why.`
/** The models paragraph as the 0.10.6 trial builds wrote it, before the choice in the pane came first. */
const MODELS_TRIAL = `Once you have decided to delegate, the implementer and the tester run on
Sonnet. When one task touches security or authorization, data integrity
(transactions, migrations, concurrency), a public interface, a change across
modules or delicate domain logic, launch that agent with \`model: "opus"\` for
that task only, and tell me in one line what you escalated and why. An Opus
implementer costs what you do: it pays off only for a piece in parallel.`
const MODELS_RULE = `Each agent runs on the model and effort I picked for it in the pane; the
Agent tool says which. Where I moved a role, my choice applies whatever the
task is: name neither in the call. Only for a role still on its
defaults (implementer and tester on Sonnet), when one task touches security
or authorization, data integrity (transactions, migrations, concurrency), a
public interface, a change across modules or delicate domain logic, launch
that agent with \`model: "opus"\` for that task only, and tell me in one line
what you escalated and why. An implementer on Opus costs what you do: it pays
off only for a piece in parallel.`

/** The team's introduction as 0.10.5 and the 0.10.6 trial builds wrote it, with each role's default model. */
const INTRO_0_10_5 = `The agent-team plugin offers a team: \`agent-team:explorer\` (Haiku, read-only
search), \`agent-team:implementer\` (Sonnet, makes an agreed change and
verifies it), \`agent-team:tester\` (Sonnet, writes and runs tests, touches
only test files) and \`agent-team:reviewer\` (Opus, reviews without editing).
You lead`
const INTRO = `The agent-team plugin offers a team: \`agent-team:explorer\` (read-only
search), \`agent-team:implementer\` (makes an agreed change and verifies it),
\`agent-team:tester\` (writes and runs tests, touches only test files) and
\`agent-team:reviewer\` (reviews without editing).
You lead`

/** When to skip the reviewer, as 0.10.5 and the 0.10.6 trial builds wrote it: its cost depends on the models picked. */
const SKIP_REVIEW_0_10_5 = `  trivial or mechanical diffs; it is the costliest member.`
const SKIP_REVIEW = `  trivial or mechanical diffs.`

/**
 * The rules, as the model reads them. The team is offered, not required: the
 * lead does most of the work and delegates where a subagent pays off, as
 * Anthropic's guidance on agent harnesses recommends.
 */
export const RULES_TEXT = `## Agent team

${INTRO}: you plan, do most of the work yourself and decide with me. Use a
member when it pays off, without asking me first; the decisions stay mine.

### When a subagent pays off

A subagent starts without our conversation and rebuilds its context, so it
costs tokens and time. It pays off for:

- **Reading to understand**: more than three files, or a long file you only
  need summarised, that you will not edit: the explorer. Work from its
  report, and reread only the files you are about to edit.
${PARALLEL_RULE}
- **A long, noisy test run** whose output you need only as failures: the
  tester.
- **An independent review** of a finished, non-trivial change before I commit
  it: the reviewer, which has not seen the code being written. Skip it for
${SKIP_REVIEW}

${DIRECT_RULE}

### Models

${MODELS_RULE}

### Briefs

An agent does not see our conversation, so every brief carries what it needs,
under these headings:

- **Goal**: what to achieve, in one or two sentences.
- **Why**: what it is for, and the decision behind it (what we chose and what
  we ruled out).
- **Files**: paths with line ranges to start from, including the tests that
  pin the behaviour it changes, so the agent does not explore again.
- **Done when**: the observable result and the check to run.
- **Limits**: what not to touch.

The plugin adds a \`<team-context>\` block with the project, its branch and the
skills I have picked in the pane. Name in the brief the ones that matter for
the task.

### Questions and follow-ups

- An agent that lacks something stops and answers with \`QUESTIONS:\`. Answer
  what you can by continuing that same agent with SendMessage: it keeps its
  context, which costs far less than a new spawn. What is mine to decide, ask
  me, then continue the agent with my answer.
${FOLLOW_UP_RULE}

### Test runs

The whole suite is the costly run: it runs once per finished change, unless I
ask for more.

- While a change is built, whoever builds it runs only the test files of the
  area it touches: red, then green.
- When the change is finished, the whole suite runs once: yours, or the
  tester's when its output would flood your context.
- Before proposing commits or a release, the whole suite and the project's
  checks run again only if the code changed since their last green run.

### Fix loop

- A test failure on agreed behaviour with a clear cause, or a review finding
  with a concrete failure scenario and a fix inside the agreed design, goes
  back to whoever built the change without asking me. An ambiguity in the
  requirement or the design, and design or style findings, come to me.
${FIX_RERUN_RULE}
- Stop and ask me when the same failure comes back twice without progress,
  and in any case after three rounds: by then my look beats another attempt.
  The pane counts an agent's rounds as ↻.

### Checking their work

- Check what each agent returns (its diff, its test output) before accepting
  it. A report without the command's output is not verified.
- Tell me in one line what each agent did.`

/** The rules as 0.10.2 and 0.10.3 shipped them: the 0.10.4 text without the test-run policy and the fresh-agent rule. */
const RULES_0_10_2 = RULES_0_10_4.replace(TESTER_RULE, TESTER_0_10_2)
  .replace(FOLLOW_UP_RULE, FOLLOW_UP_0_10_2)
  .replace(TEST_RUNS_RULE, '')
  .replace(FIX_RERUN_RULE, FIX_RERUN_0_10_2)

/** The rules with the team offered as the trial builds wrote them, before the explorer became the one for reading. */
const EXPLORER_READS = `- **Reading to understand**: more than three files, or a long file you only
  need summarised, that you will not edit: the explorer. Work from its
  report, and reread only the files you are about to edit.`
const EXPLORER_SEARCH_TRIAL = `- **A wide search** that would fill your context with files you will not
  edit: the explorer. Work from its report, and reread only the files you are
  about to edit.`
/** The rules as the 0.10.6 trial builds wrote them, before the choice in the pane came first. */
const RULES_0_10_6_TRIAL = RULES_TEXT.replace(INTRO, INTRO_0_10_5)
  .replace(SKIP_REVIEW, SKIP_REVIEW_0_10_5)
  .replace(MODELS_RULE, MODELS_TRIAL)
/** The rules as 0.10.5 shipped them. */
const RULES_0_10_5 = RULES_0_10_6_TRIAL.replace(PARALLEL_RULE, PARALLEL_0_10_5)
  .replace(DIRECT_RULE, DIRECT_0_10_5)
  .replace(MODELS_TRIAL, MODELS_0_10_5)
const RULES_OFFERED_TRIAL = RULES_0_10_5.replace(EXPLORER_READS, EXPLORER_SEARCH_TRIAL)

/** The whole block as it sits in the file: the rules between their markers, lines joined by `eol`. */
export const rulesBlock = (eol = '\n'): string => [RULES_START, ...RULES_TEXT.split('\n'), RULES_END].join(eol)

/** Why a file's markers cannot be trusted. */
export type MarkersWhy = 'noEnd' | 'noStart' | 'duplicated' | 'reversed'

/** Where the markers stand in a file. */
export type RulesFound = { kind: 'none' } | { kind: 'block'; from: number; to: number } | { kind: 'malformed'; why: MarkersWhy }

/** The texts this plugin shipped before the current one: a block holding one of them is the plugin's own, not the person's. */
export const SHIPPED_BEFORE: readonly string[] = [
  RULES_0_8_4,
  RULES_0_8_4.replace('QUESTIONS:', 'PREGUNTAS:'),
  RULES_0_10_2.replace(TESTS_FIRST_RULE, ''),
  RULES_0_10_2,
  RULES_0_10_4,
  RULES_OFFERED_TRIAL,
  RULES_0_10_5,
  RULES_0_10_6_TRIAL,
]

/** One line of a text: where it starts, where its content ends (line break excluded) and the content. */
type Line = { from: number; to: number; body: string }

const linesOf = (text: string): Line[] => {
  const lines: Line[] = []
  let at = 0
  for (const line of text.split('\n')) {
    const body = line.endsWith('\r') ? line.slice(0, -1) : line
    lines.push({ from: at, to: at + body.length, body })
    at += line.length + 1
  }

  return lines
}

/**
 * The spans of the text inside fenced code blocks (``` or ~~~), fence lines
 * included. A fence that never closes is not a fence, or everything written
 * after it would count as inside it; a backtick fence whose info string holds
 * a backtick (a line like ```foo```) does not open one.
 */
const fencedSpans = (lines: readonly Line[]): { from: number; to: number }[] => {
  const spans: { from: number; to: number }[] = []
  let open: { char: string; size: number; from: number } | undefined
  for (const line of lines) {
    if (open === undefined) {
      const m = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line.body)
      const run = m?.[1]
      if (run !== undefined && !(run.startsWith('`') && (m?.[2] ?? '').includes('`'))) {
        open = { char: run.charAt(0), size: run.length, from: line.from }
      }
    } else {
      const run = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(line.body)?.[1]
      if (run !== undefined && run.charAt(0) === open.char && run.length >= open.size) {
        spans.push({ from: open.from, to: line.to })
        open = undefined
      }
    }
  }

  return spans
}

/** The lines of a text outside every fenced code block. */
const proseLines = (text: string): Line[] => {
  const lines = linesOf(text)
  const spans = fencedSpans(lines)

  return lines.filter(line => !spans.some(span => line.from >= span.from && line.from <= span.to))
}

/**
 * Finds the block in a file's text. A marker counts only on a line of its own
 * and outside a fenced code block, so rules quoted in a snippet are not the
 * block. `from` is where the start marker's line begins and `to` where the end
 * marker's line ends, its line break excluded.
 */
export const findRules = (text: string): RulesFound => {
  const starts = proseLines(text).filter(line => line.body.trim() === RULES_START)
  const ends = proseLines(text).filter(line => line.body.trim() === RULES_END)
  const start = starts[0]
  const end = ends[0]
  if (start === undefined && end === undefined) return { kind: 'none' }
  if (starts.length > 1 || ends.length > 1) return { kind: 'malformed', why: 'duplicated' }
  if (start === undefined) return { kind: 'malformed', why: 'noStart' }
  if (end === undefined) return { kind: 'malformed', why: 'noEnd' }
  if (end.from < start.from) return { kind: 'malformed', why: 'reversed' }

  return { kind: 'block', from: start.from, to: end.to }
}

/** Where an older team section without the markers starts: its line number and what marks it. */
export type LegacySection = { line: number; heading: string }

const LEGACY_HEADING = /^## (Delegation to agents|Agent team)[ \t]*$/
const LEGACY_PHRASE = 'I have a team of agents in `~/.claude/agents/`'

/** The first old, unmarked team section outside code fences: a `## Delegation to agents` or `## Agent team` heading, or the old sentence. */
export const findLegacy = (text: string): LegacySection | undefined => {
  const all = linesOf(text)
  const prose = new Set(proseLines(text).map(line => line.from))
  for (const [index, line] of all.entries()) {
    if (!prose.has(line.from)) continue
    const heading = LEGACY_HEADING.exec(line.body)
    if (heading !== null) return { line: index + 1, heading: `## ${heading[1] ?? ''}` }
    if (line.body.includes(LEGACY_PHRASE)) return { line: index + 1, heading: LEGACY_PHRASE }
  }

  return undefined
}

/** What `/agent-team rules slim` leaves between the markers: one line pointing at the plugin, which gives the rules itself. */
export const SLIM_TEXT = `## Agent team

The agent-team plugin gives the team rules at the start of each session.`

/** The text between a block's markers, line breaks as `\n`. */
const innerOf = (region: string): string => region.replace(/\r\n/g, '\n').split('\n').slice(1, -1).join('\n')

/** Whether a block holds text the plugin never shipped: the person's own edits, which a write would replace. */
const isPersonEdited = (inner: string): boolean => inner !== RULES_TEXT && inner !== SLIM_TEXT && !SHIPPED_BEFORE.includes(inner)

/** The text between the markers of a file's block; undefined without one, or with markers that cannot be trusted. */
export const rulesInside = (text: string | undefined): string | undefined => {
  if (text === undefined) return undefined
  const found = findRules(text)

  return found.kind === 'block' ? innerOf(text.slice(found.from, found.to)) : undefined
}

/**
 * How a block's text stands against the rules this version ships: `current`
 * (the pointer of `rules slim` counts, the plugin gives the rules itself),
 * `outdated` for one shipped before, `edited` for one this version does not
 * know, which a later version may have shipped; `none` without a block.
 */
export type RulesStanding = 'none' | 'current' | 'outdated' | 'edited'
export const rulesStanding = (inside: string | undefined): RulesStanding => {
  if (inside === undefined) return 'none'
  if (isPersonEdited(inside)) return 'edited'

  return SHIPPED_BEFORE.includes(inside) ? 'outdated' : 'current'
}

// ------------------------------------------------------------- the card that offers them

/**
 * Kept in `$.store`, as CLAUDE.md is one for every project: the hashes of the
 * plugin's team rules that were found up to date in it, or that the person has
 * answered the card about, each version adding its own: windows on two
 * versions do not undo each other's answer, and the older one can tell the
 * newer one's rules from the person's edits.
 */
export const RULES_SEEN_KEY = 'rulesSeen'
const RULES_SEEN_MAX = 20

/** The hashes read back from the store, whatever it held. */
export const rulesSeenFrom = (value: unknown): string[] => (Array.isArray(value) ? value.filter((one): one is string => typeof one === 'string') : [])

/**
 * The card a block earns: older rules are offered this version's, and so are
 * the person's own edits, named as theirs. A text whose hash is in `seen` is
 * another version's, not the person's, so nothing is offered over it.
 */
export const rulesOfferOf = (inside: string | undefined, seen: readonly string[]): RulesOffer => {
  const standing = rulesStanding(inside)
  if (standing === 'outdated') return standing

  return standing === 'edited' && inside !== undefined && !seen.includes(textHash(inside)) ? standing : null
}

/** The hashes with one more, the newest last, bounded. */
export const withRulesSeen = (seen: readonly string[], mark: string): string[] => [...seen.filter(one => one !== mark), mark].slice(-RULES_SEEN_MAX)

/** The card that offers the plugin's new team rules: over a text it shipped before, or over the person's own edits; null for none. */
export type RulesOffer = 'outdated' | 'edited' | null
export const NO_RULES_OFFER: RulesOffer = null

// ------------------------------------------------------------- changing the file

/** What to do to the file, and its new text when that is a write. */
export type RulesPlan =
  | { kind: 'create' | 'append' | 'remove'; text: string }
  /** `isEdited`: the block held neither this plugin's text nor one it shipped before. */
  | { kind: 'replace'; text: string; isEdited: boolean }
  | { kind: 'current' }
  | { kind: 'none' }
  | { kind: 'malformed'; why: MarkersWhy }
  /** Markers are in the text but no block can be told from them. */
  | { kind: 'marker' }
  | { kind: 'legacy'; line: number; heading: string }

/** The line break a file uses, so a block added to it reads like the rest. */
const eolOf = (text: string): string => (text.includes('\r\n') ? '\r\n' : '\n')

/**
 * What installing the rules does to a file's current text (undefined: no file;
 * a BOM is the caller's to set aside). No file: create it. A block: the same
 * one is current, any other is replaced. No block: if the start marker is in
 * the text anyway, or an old unmarked team section is, nothing is written;
 * else the block is added after a blank line. Malformed markers: nothing.
 */
export const planInstall = (current: string | undefined): RulesPlan => {
  if (current === undefined) return { kind: 'create', text: `${rulesBlock()}\n` }
  const found = findRules(current)
  if (found.kind === 'malformed') return found
  const eol = eolOf(current)
  const block = rulesBlock(eol)
  if (found.kind === 'none') {
    if (current.includes(RULES_START)) return { kind: 'marker' }
    const legacy = findLegacy(current)
    if (legacy !== undefined) return { kind: 'legacy', ...legacy }
    const lead = current === '' ? '' : current.endsWith('\n') ? eol : `${eol}${eol}`

    return { kind: 'append', text: `${current}${lead}${block}${eol}` }
  }
  const region = current.slice(found.from, found.to)
  if (region === block) return { kind: 'current' }
  const inner = region.replace(/\r\n/g, '\n').split('\n').slice(1, -1).join('\n')
  const isEdited = isPersonEdited(inner)

  return { kind: 'replace', text: `${current.slice(0, found.from)}${block}${current.slice(found.to)}`, isEdited }
}

/**
 * What removing the rules does: the block goes with the line break that ends
 * it and, when it closed the file, the blank line put before it; every other
 * byte stays.
 */
export const planRemove = (current: string | undefined): RulesPlan => {
  if (current === undefined) return { kind: 'none' }
  const found = findRules(current)
  if (found.kind === 'malformed') return found
  if (found.kind === 'none') return { kind: 'none' }
  const eol = eolOf(current)
  let before = current.slice(0, found.from)
  let after = current.slice(found.to)
  if (after.startsWith(eol)) after = after.slice(eol.length)
  else if (after.startsWith('\n')) after = after.slice(1)
  if (after === '' && /\r?\n\r?\n$/.test(before)) before = before.replace(/\r?\n$/, '')

  return { kind: 'remove', text: `${before}${after}` }
}

/** Whether a file's block holds the one-line pointer: then, and only then, the plugin gives the rules itself. */
export const hasSlimRules = (text: string | undefined): boolean => {
  if (text === undefined) return false
  const found = findRules(text)

  return found.kind === 'block' && innerOf(text.slice(found.from, found.to)) === SLIM_TEXT
}

/**
 * What slimming the rules does: only a block between the markers is
 * replaced, by the one-line pointer; no block, an old unmarked section or
 * malformed markers write nothing.
 */
export const planSlim = (current: string | undefined): RulesPlan => {
  if (current === undefined) return { kind: 'none' }
  const found = findRules(current)
  if (found.kind === 'malformed') return found
  if (found.kind === 'none') {
    if (current.includes(RULES_START)) return { kind: 'marker' }
    const legacy = findLegacy(current)

    return legacy === undefined ? { kind: 'none' } : { kind: 'legacy', ...legacy }
  }
  const eol = eolOf(current)
  const block = [RULES_START, ...SLIM_TEXT.split('\n'), RULES_END].join(eol)
  const region = current.slice(found.from, found.to)
  if (region === block) return { kind: 'current' }

  return { kind: 'replace', text: `${current.slice(0, found.from)}${block}${current.slice(found.to)}`, isEdited: isPersonEdited(innerOf(region)) }
}
