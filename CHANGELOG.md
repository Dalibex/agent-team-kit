# Changelog

All notable changes to agent-team-kit. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- Pack groups. The Skills tab shows the packs under foldable group headings,
  "Other" last, and each heading's box picks or unpicks all of its packs for
  the project. Claude sets them with the pack tool's new `group` and `move`
  actions, `rename` with a group, and `create` with a group. Packs saved
  before have no group and show as before.
- Claude wears the hard hat while a Bash or PowerShell command of its own
  writes files too (a redirection into a file, `tee`, `sed -i`, `cp`, `mv`,
  `rm`, `mkdir`, `Set-Content`, `Out-File` and the like), not only with Edit
  and Write. It is told by the command's text, so quoted text, heredoc bodies
  (a commit message, a script) and output sent to `/dev/null` or `$null` do
  not count.
- The Team actions header counts the agents working and the agents in all
  ("· 2 working · 9"), so the count shows with the section folded.
- The reviewer agent reads a `REVIEW.md` at the project root when there is
  one and reviews against its severities, checks and skips. Style and naming
  findings are capped at 5 nits. This repository has its own `REVIEW.md`.
- Pack reorganizing that keeps every project's skills. The pack tool's new
  `split` action moves skills to another pack, new or existing, and every
  project that picks the source pack then picks the target too, with the
  source's zone. A project carried this way shows "Your packs were
  reorganized" in its next session, with Review, which fills the setup
  prompt with its Packs step only. `remove` on a pack other projects pick
  says they lose those skills and points to `split`.
- A read-only `audit` action in the pack tool: installed skills in no pack,
  skills in more than one pack, packs over 12 skills, packs without an
  about, and pack skills not installed, apart from those whose plugin is only
  off in this project. The setup prompt runs it too.
- Organize packs, in the Skills tab's edit mode, and `/agent-team packs`
  put a prompt in the prompt box. With it Claude runs the audit, proposes
  one plan with packs to create or split and abouts in English and your
  language, and waits for your OK before applying it with `split`.
- Pack groups are edited in the pane. An open pack picks its group, or a
  new one, and moves earlier or later in it; in edit mode a group heading
  moves up or down, renames in place and ungroups with a second press.
- After an update, the pane offers the new team rules. When the block in
  your `CLAUDE.md` holds the rules of an earlier version, a card shows
  **Update rules**: one press replaces that block and leaves a copy of the
  file beside it. When the block has your own edits, the card says so and
  offers to keep them. Nothing is written without a press, and your answer
  holds until the rules change again.
- A window still on an older version says so once another window runs a newer
  one, at its next prompt, with a **Reload plugins** button. It works from
  this version on: a window on 0.10.5 cannot show it.
- While measuring, the trial ledger counts `packs.offered` (the picked
  packs' text sent to Claude) and `packs.editNote` (an edit made before any
  picked skill was loaded), to judge whether the edit note is still needed.

### Changed

- The model and effort picked for a role in the Team tab are the ones its
  agent runs on, whatever model Claude names in the call. Before, a model
  Claude named won, so a role set to Opus could run on Sonnet. A role left on
  its defaults can still be raised to Opus for one hard task. The team rules,
  the Agent tool's text and the agents' descriptions say so and no longer name
  a fixed model; `/agent-team rules` updates the block in your CLAUDE.md.
- The reviewer, the implementer and the tester load their skills before
  anything else and in a set order: the ones the brief names, the project's
  own guide, one per kind of file in the change, and the one for its subject,
  eight at most. Skills that run a whole job of their own, such as
  `security-review`, stay with Claude.
- The pack tool's search shows the skills of a pack found by its name or
  about, when they match a word themselves, instead of the pack alone. With
  abouts full of search words, a pack outranked its own skills and hid them.
  Once one skill of such a pack is shown, its best matching skills are too,
  five in all. A pack whose name holds a word asked for always shows its
  three best matches, so "unity" is not buried under packs that share
  "animation".
- The team rules close two gaps that led Claude to hand a single change to
  an implementer: a piece counts as parallel only while another part of the
  change is built at the same time, and a short context calls for a handover,
  not a delegated edit. The Models paragraph says an Opus implementer costs
  what Claude does. The 0.10.5 text is still recognised, so its blocks update
  without a warning.
- Up to 48 skill packs, up from 24, in up to 24 groups; the pack tool
  refuses a 25th group. The Skills tab shows one ＋ for a new pack instead of
  one per free slot.
- Packs and their groups live in one store entry, `packShelf`. The first
  session on this version moves yours there from 0.9.3 or later, with nothing
  for you to do. A window still on an older version goes on with its own copy
  and cannot cut or rename the packs of the new ones. What you change in that
  window after the move stays in its copy. Picks and zones are still shared:
  deleting a pack there also takes its zones, and its pick in that project,
  from the new windows. Reload an old window before you edit packs in it.
- The pack tool's `list` names every pack without its skills, and the
  plugins that are off here with how many skills each has, about a quarter
  of the text it was. `list` with `pack` or `group` gives those packs with
  their skills, and `list` with `plugin` gives an off plugin's skills.
  `list` with `skills` searches: each word in the skills' names and
  descriptions, the packs' names and abouts, the installed skills in no pack
  and the skills of the plugins off here (their description read from each
  `SKILL.md`). Hits come best first across packs, skills in no pack and off
  plugins, a skill found by its description with a piece of it. The skills
  matching the most words come alone when there are five or more of them,
  else topped up to five with hits missing one word at most; at most 15 are
  named by their rank, beside the best ones of each pack found by its name,
  and the last line says where the rest are (a
  pack by name, no pack, an off plugin, four places at most), so the model
  can list that pack or plugin. Words under three letters are left out unless
  every word is that short (`pr` alone still searches). A word in a
  description counts only where a word starts (`test` finds "testing", not
  "latest"). The tool asks for each word in English and in the user's
  language, since pack names and abouts are in the user's.

### Fixed

- A window open in a project no longer writes its own copy of the
  project's picks over a change another window made: a pick change applies
  over what the store holds, and each prompt reads the picks again.
- Two windows that save packs or groups at the same moment both keep their
  change, and a change to a pack and its group is saved whole or not at all.
- Two agents that work on the same file in folders of their own, such as a
  worktree each, no longer get the warning that their edits may clash. Two
  agents sent at once on the same file, or that reach it from different
  folders of the project, now do.
- A `cd` into a subfolder of the project no longer makes the pane treat it
  as another project with no picks: the project is the nearest folder with
  a `.git` at or above the session's folder. A subfolder that already has
  picks, zones, a setup or a handover of its own keeps them when a session
  starts in it, and a repository in the home folder does not take in the
  folders below it.
- Packs or groups that cannot be read or written at that moment are left as
  they are, and the pane says so, instead of showing a change that was not
  saved. A project's setup and the loaded skills are no longer written over
  the other projects' and conversations' when the store cannot be read.
- A conversation resumed after the app restarts no longer gets the "none of
  the picked packs' skills loaded" note on its first edit: the skills each
  conversation loaded are kept by its session id (the last 20) and read back
  when it is resumed.
- With measuring on, a session that ends without a turn or any tokens, such
  as an old session reopened and closed again, no longer writes an empty line
  to `ledger.jsonl` that skews `/agent-team ledger`.

### Removed

- The Team tab's Timeline section is gone.

## [0.10.5] - 2026-12-15

### Changed

- The marketplace installs the plugin from a `dist` branch that each
  release publishes: the plugin folder without its tests (about 1 MB less),
  and only released versions, not whatever is on `main`. Nothing changes
  for you: `/plugin` and `claude plugin update` work as before.
- The team is offered, not required. The rules and the Agent tool's team
  paragraph say when an agent pays off (a wide search, independent pieces in
  parallel, a long test run, an independent review of a finished change) and
  tell Claude to work directly for the rest, in place of fixed thresholds
  such as "the explorer past five files". This follows Anthropic's guidance
  in [Unhobbling agent harnesses](https://claude.dev/blog/unhobbling-agent-harnesses/),
  which measured mandatory delegation and fixed roles as extra cost with no
  gain in accuracy. `/agent-team rules` upgrades a 0.10.4 block in place.
- A fix loop stops and asks the user after 3 rounds instead of 5.
- The reviewer reports every finding it can show, each with its severity,
  and the lead decides what to act on.
- The agents' descriptions say when each one pays off.
- The kit injects less text. The skill-pack note no longer tells Claude to
  load a skill "when in doubt". A team agent's `<team-context>` lists each
  pack on one line with its skills' names instead of one line per skill with
  its description; the loose picks keep theirs. For five packs of seven
  skills, a brief's block went from about 3,900 to 1,300 characters.
- The skill notes are sent once. The picked loose skills' note, the packs'
  text and the note about plugins that are off are each added to your prompt
  once per conversation, again when they change, and again after a
  compaction, a `/clear`, a resume or a new session. The per-prompt reminder
  is gone.
- The reviewer's default effort is `medium`, not `high`. Choices saved in the
  Models block are kept, except a reviewer still on the old default (Opus at
  high), which moves to the new one. The Agent tool's team paragraph says
  the user asks for `effort: "high"` on the reviewer's call when
  the change touches security, data integrity or a public interface, and
  leaves the sentence out when the reviewer is already at high or above. On a
  re-review the reviewer reviews only the fix's diff and whether it closes the
  earlier findings, and reports repeats of one pattern as one finding with
  all their locations.
- Every team brief's `<team-context>` ends with "Make the tool calls that do
  not depend on each other in one response.", and the implementer, tester and
  reviewer prompts carry the same advice.
- The explorer starts without your `CLAUDE.md` files (`omitClaudeMd: true`,
  Claude Code 2.1.271 or later), and its prompt no longer mentions the
  skill-loading lists in them.
- The drawing rests: after 2 minutes with nothing running, Claude and the
  agents hold their still poses until something runs again. The new 💤
  button beside 🎞 sets the wait to 1, 2, 5, 10, 15 or 30 minutes, or ♾ to
  keep them moving as before. On one machine, the looping figures kept the
  desktop app's renderer and GPU near a whole CPU core busy on an idle pane
  (about 111 % of one core, against 16 % with the animations off; one
  90-second sample each).
- Reading more than five files in a turn is no longer flagged as waste:
  Claude is no longer told to send the explorer, the drawing drops its
  pulsing "!", and Claude's row shows the count as a dim line.

### Added

- The Usage tab ends with a dim line that points to Claude Code's own
  measures: `/usage`, `/doctor prompt-audit` and `/skill-doctor`.
- A checks chip in the strip: after a test, lint, type-check, build or
  validate command, ✔ (it passed, with how many edits were made since) or ✘
  (it failed). It counts any such command, so a partial run turns it green too.
- A button in the Project tab's Summary that fills a closing `/goal` in your
  prompt box: the checks ran after the last edit and their own output, with
  counts, is in the conversation. Claude's `/goal` judge reads only the
  conversation, so the condition asks for the output, not for "it works".
- A team agent can no longer edit CI workflows (`.github/workflows`), Claude's
  settings files or `.git` with the Edit and Write tools. It is a backstop,
  not a sandbox: a shell command can still write there. The tester's edits
  outside test files are not blocked, only counted in the trial ledger
  (`guard.testerOutside`).
- `maxTurns` on the explorer (60) and the tester (80), far above normal use,
  as a safety net against a loop, not a budget.
- A reviewer's `<team-context>` carries the change as git counted it at the
  spawn (`git diff --numstat HEAD`, the untracked files and the commits the
  branch is ahead) and the session's last check, with its command, its
  result, the edits since and the last 5 lines of its output, marked as
  data, so the reviewer starts from them instead of reading to orient itself
  or running the suite again. A check sent to the background no longer counts
  as passed, and a search or a print that only names a test tool (`rg
  vitest`, `git commit -m "fix tsc"`) is no longer taken for a check.
- The Usage tab shows the kit's average per Claude turn under kit
  coordination, and a **Team by role and model** table read from the
  session log: runs, rounds, tokens and list-price cost per run for each
  role on each model. The log's agent headings now carry the agent's id in
  an HTML comment, so two agents sent on the same task count as two runs.
- A **Timeline** in the Team tab: Claude's turns and each team agent's
  rounds as text lanes on one time axis, from the first team agent to now,
  to see whether agents ran one after another or side by side. A line over
  the lanes gives the start time, the span and how many runs overlapped
  another; each lane ends with its working time.
- The pane opens with less on screen: in the Team tab only the team's
  settings are unfolded (Team actions and the Timeline fold); every Usage
  section folds under its header except Tokens, and the context keeps its
  bar and colours in sight with the item lists folded; the Project
  Summary folds its packs and "This project", and names the files that
  are not there on one line under the buttons of those that are.
- Skills loaded more than once share one warning line per set of places
  they come from, with one button per place, instead of a line and a row
  of buttons for each name.

- `/agent-team ledger` sums up the trial ledger: sessions with and without
  the team, each role on each model with its average rounds and tokens, and
  the pane functions used. The ledger line now carries `uses` and a `models`
  entry per role.
- A `usage` tool the model can call, behind ToolSearch (no prompt cost until
  used): the 5-hour window and the week with their resets, the context, the
  time of day and the team agents running.
- A team agent's `git commit`, `push`, `pull`, `add`, `rm`, `reset`,
  `stash`, `checkout`, `restore`, `clean`, `switch`, `merge`, `rebase`,
  `cherry-pick`, `revert`, `am` or `update-ref` is denied by a hook, and so
  are `branch` and `tag` with a delete, force or move flag, `worktree
  remove`/`prune` and `reflog expire`/`delete` (`git stash list`, `git stash
  show`, listing branches and tags, and `--help` pass): the team leaves
  changes unstaged in the working tree and Claude proposes commits to you.
  The rule left the brief template. A heredoc's body is text, not commands,
  for this guard and for the checks chip.
- Lane and run times past an hour read in hours and minutes.
- The explorer is now the one for reading: Claude sends it to read, search
  or summarise more than three files, or a long one, it will not edit, not
  only for a wide search.
- The tester runs each test command to its end in one foreground call, in
  its one-shot mode and with its output in a file, instead of checking on a
  run in progress, which rereads its whole context each time.
- Claude wears a hard hat and sticks its tongue out in the pane while it
  edits files itself.
- A trial ledger for comparing sessions with and without the team: while
  measuring is on (`AGENT_TEAM_MEASURE=1`, or the new Measurement switch in
  the Usage tab), each session end adds one JSON line of figures to
  `agent-team/runs/ledger.jsonl` in the config folder. It stays local.

### Removed

- The team board (the `mcp__agent-team__team_board` tool, its notes, the
  board line in a brief's `<team-context>`, the "recent board notes" section
  in the Team tab and the notes in the compaction instructions), because it
  went unused. A team agent whose edit touches a file another running agent
  edited still gets the clash note in its tool result.

### Fixed

- Costs came out about 30 % low: every cache write was priced at 1.25 ×
  input, the price of a five-minute write, while Claude Code mostly writes
  one-hour caches, billed at 2 ×. The kit now keeps the one-hour part of each
  turn's cache writes (`cacheWrite1h` in the ledger's tokens) and prices it
  at 2 ×; counts saved before keep the old price.
- The usage tool could be missing in the desktop app, which can drop the last
  of the kit's tools registered at session start. The first turn now
  declares them again.

## [0.10.4] - 2026-12-05

### Added

- A plugin icon (`.claude-plugin/icon.png`): Claude's figure at rest, drawn
  from the pane's own drawing.
- The manifest declares the Claude Code it needs, 2.1.334 or later
  (`engines`, honoured from Claude Code 2.1.323): an older Claude Code holds
  the automatic update instead of installing a version that would not run,
  and does not load a copy that needs a newer one. Copies of 0.10.3 or
  earlier do not carry it.
- A **Compact at** row in the Usage tab: buttons for 200k to 1M and a Custom
  field set where Claude Code compacts the conversation. A press runs Claude
  Code's own `/autocompact <tokens>`, which saves the window for the current
  model in every session and applies it at once; under 100k is refused, and
  `CLAUDE_CODE_AUTO_COMPACT_WINDOW` set leaves the row read-only. A
  `/autocompact` you type yourself is followed too.
- The setup card opens a list of the prompt's steps, each with a box, kept
  per project: project docs, packs, local plugins and installs,
  project-only skills, and the skills table in `CLAUDE.local.md`. Fill puts
  the prompt in your prompt box (Fill again while it waits unsent), Copy
  prompt copies it.
- A new setup step, **Use project docs**, on by default: the explorer reads
  `CLAUDE.md`, `CLAUDE.local.md`, `AGENTS.md`, README and CONTRIBUTING, and
  only the index and ADR titles of `docs/`, checks them against the code and
  says where they disagree, using only what holds to pick packs, zones and
  skills.
- "Never here" on the setup card hides it in that project until the
  Summary's "Turn on"; "Mark as set up" in the Summary keeps the project as
  set up with no prompt. The `setupOffer` option set to `false` offers the
  card in no project.
- Options `worktreeSetup` (`shared`, the default, or `separate` to give each
  linked worktree its own setup) and `projectMarkers` (extra file names or
  simple globs that make a folder a project, such as `*.csproj, Gemfile`).
- The Project tab's Summary shows the packs picked here with their zones and
  purpose, the packs zoned here but not picked (with Pick), the plugins this
  project turns on or off (Turn on / Turn off at local scope), the skills
  the session loaded, with a button per copy of a name loaded twice, and,
  without a skills table in `CLAUDE.local.md`, "Propose a table".
- `skill_packs delete` asks you on a pane card (Delete / Keep) instead of
  deleting, even in auto or bypass mode.
- The README says the desktop pane appears with a new session's first
  message, when its Claude Code process starts.

### Changed

- The team rules gain a Test runs section: while a change is built only the
  test files of its area run; the tester runs the whole suite once when the
  change is finished; the reviewer works from that run and runs a single test
  only to prove a finding; before commits or a release the whole suite runs
  again only if the code changed since its last green run. After a fix only
  the tests of the area it touched run again. A rules block holding the 0.10.2
  text is updated without a warning.
- The tester, reviewer and implementer prompts follow the same test runs.
- The team rules send a new step to a fresh agent with a narrow brief, and
  keep continuing an agent for fixes to its own work: a continuation carries
  the agent's whole context, and the pane counts it as a fix round.
- The Usage tab comes before GitHub, so GitHub sits next to Project.
- The Project tab's files open with the system's opener only when they are
  text (`.md`, `.json`, `.jsonc`, `.txt`, `.yaml`, `.yml`, `.toml`); anything
  else is revealed in its folder, so nothing is launched.

### Fixed

- skill_packs changes now go through Claude Code's permission prompt instead
  of being refused when no rule allows them.
- Skills that ship with Claude Code (`simplify`, `plugin-authoring`,
  `security-review`…) count as installed: packs accept them, they are no
  longer marked missing, and briefs send them. The pickers still leave them
  out.
- An agent resumed after a plugin reload keeps its role and type instead of
  turning into an "other" agent.

## [0.10.3] - 2026-12-03

### Changed

- With animations on, Claude and every slot holding an agent keep playing
  their loops at rest too: the figures no longer ease into still poses after a
  quiet minute and wake all together, which froze and restarted every image at
  once. The 🎞 switch is how to stop them.
- A change in the drawing no longer cuts in: the old picture stays on top
  for a second while the new one loads, then fades out over it, and a change
  that comes meanwhile waits its turn instead of being skipped.
- No more wires: an envelope drops into the agent's box with its task and a
  paper plane leaves it with the report, more slowly, and the slot changes
  colour as the envelope lands. Claude now leads one row with the slots,
  which are a size smaller, and the slots wrap onto more rows in a narrow
  pane instead of breaking the layout; nothing is scaled.
- A figure's pose changes in one frame inside a hop or a jump, no longer
  blended with the next one, which showed two figures at once.
- Each slot shows its name, model and count (×2) in pixel letters under its
  figure, and its marks (the check, "?", "!") in its top-right corner.
- The clock moved into the header's top-right corner, the time larger and
  the date under it. Claude's over-reading warning moved to the left of its
  box, clear of the corner marks.
- Each of the three switches beside the drawing (sounds, notifications,
  animations) shows under the pointer what it switches and how it stands.

### Fixed

- In the desktop app the figures no longer freeze, rewind and jump all together
  about once a second while anything runs. The app rebuilt every drawing image
  on each redraw of the pane, which restarted its animation; the drawing's
  pieces are now sandboxed frames, which the app keeps while they stay the
  same.
- Re-entering an open session in the desktop app no longer replays the last
  change of every image (idle slots showing green with a status bar for a
  second before turning grey): Claude's and each slot's image is drawn once
  more a few seconds after it changed, with its transitions already over.

## [0.10.2] - 2026-12-03

### Added

- The note a prompt carries for picked skill packs now tells Claude to load
  the skills that fit before its first tool call.
- Claude's first edit of a turn is told when packs are picked and none of
  their skills is loaded in the conversation.
- Claude is told, once a turn, when it has read more than five files without
  sending the explorer (the pane already showed it).
- The explorer's description and rules say it has no shell, so it is not
  sent git, gh or command work.
- Skill packs can have a zone per project: globs relative to the project
  root (`web/src/**`) that the pack's skills cover. Claude sets or clears one
  with the `skill_packs` tool's new `zone` action, `list` shows them, and
  project setup now proposes a zone for each pack it suggests. The Skills tab
  shows a pack's zone for this project as a dim line under it.
- A team agent's `<team-context>` puts first, to load before anything else
  if they fit its task, the skills of the picked packs whose zone holds a path
  its brief names (absolute paths inside the project count too), each with its
  description; the other packs are listed by name with their skills, without
  descriptions. With no zones, or no match, the block is as before.
- A skill pack can say what it is for: one line of up to 80 characters that
  Claude sets or clears with the `skill_packs` tool's new `about` action (and
  project setup proposes), `list` shows, and the Skills tab shows as a dim line
  under the pack. Beside each pack's name in the prompt note, the reminder and a
  team agent's `<team-context>`, Claude reads that line; the reminder and the
  packs listed by name only get one made from their skills when none is set.
- Report handoff: a new team agent's `<team-context>` ends with the latest
  finished report of each other team role this session, each clipped to 500
  characters and the section to 2000, so Claude need not retell them. After
  a `/clear` only agents started since are quoted.
- File clashes: each subagent's edits are tracked. A subagent that edits a
  file another running agent edited is told once, and a new implementer or
  tester whose brief names files a running implementer or tester works on
  gets a row warning naming it.
- Team board: a new `mcp__agent-team__team_board` tool, for Claude and the
  four team agents, posts notes of up to 200 characters (`post`, with
  optional `paths`) and lists the latest ones (`read`). A note reaches each
  running team agent whose brief or edits touch its paths (every one when it
  names none) once, after one of its tool calls, and never goes back to its
  author. A new team agent's `<team-context>` carries up to the last 5 notes
  already posted that concern it, and the agents' notes reach Claude after
  its next successful tool call. The tool is listed in front of ToolSearch,
  so the agents can call it without loading it. Notes a `read` shows are not
  sent again, and a `/clear` empties the board. Quoted notes and reports are
  framed as a teammate's information, with `<` and `>` replaced, so they
  cannot close or forge a block.
- The Usage tab estimates the kit's own coordination tokens (team context,
  notes, delivered board notes; length / 4) and the team's conservative net
  savings against the main
  loop doing it all on Opus, as a percent, tokens and dollars at a dated
  list-price table, with the method in one line. The session log entry adds
  both, also as JSON (`coordinationTokens`, `savings`).
- Every compaction of the main conversation tells the summarizer to keep the
  plan, the decisions, what the user must still decide and the team's state
  (agents with role, full id, status, fix round, task and edited files; recent
  board notes), after any instructions typed after `/compact`.
- Auto-compaction: when a turn ends with nothing running and the context is
  amber (85 % up to 95 %), the pane compacts it, at most once between two
  typed prompts, and not again while its last compaction left the context
  amber. The new `autoCompact` option turns it off. At red nothing is
  compacted: the turn's end offers a new session instead.
- Handover: a new `mcp__agent-team__handover` tool (behind ToolSearch) saves
  Claude's summary, plus the date, folder, branch, uncommitted files and the
  team, to `agent-team/handover/<project>-<hash>.md` in the Claude config folder. The
  next interactive start or `/clear` in that project gets it once, within 7
  days, as information from the previous session.
- At red, or once a handover is written, the line under the drawing offers
  "New session with handover" and "Not now". Without a handover from Claude
  since the offer, the press asks Claude to write one with the tool and runs
  `/clear` at the turn end after it is saved (a facts-only handover when the
  prompt cannot be sent); with one, it runs `/clear` at once.
- The Team and Project cards have sub-tabs, a row of buttons under the tab
  row, remembered across sessions. Team: All (today's card plus the last 5
  board notes), Claude and one per role, each role with a header line (model,
  effort, runs, tokens, rounds) and only its rows; their buttons carry ●,
  `?N` or the run count. Project: Summary, Files (one line per file, the path
  and link unfolded), Plugins (skills and on or off per plugin, and the pack
  skills an off one costs) and Session (context, compactions, auto-compaction,
  the last handover, and the Compact and new-session controls).
- An animations switch under the notifications bell (🎞, ⏸ while off), kept
  in the store as `motionOn` and on by default (the hooks are not told the
  viewer's reduce-motion setting). Off, every figure holds a still pose and
  nothing in the drawing moves.
- A clock beside Claude in the drawing: the local time in pixel letters and
  the date, still (no SMIL), redrawn as the minute turns, also at rest; a
  blank as wide on Claude's other side keeps Claude centred over the wires.

### Changed

- The kit needs Claude Code 2.1.334 or later: auto-compaction listens to the
  engine's `session.state` event, which older releases do not have. CI tests
  with 2.1.334.
- The README's pictures are redrawn with the 0.10.2 figures, and new ones show
  a task landing, an envelope and a paper plane, an agent asking and the team
  at rest.
- The drawing's figures are new: round vector figures with big eyes, each
  holding its role's tool, one still pose per state (standing at work, seated
  with a prop at rest, a raised hand and a "?" bubble when asking, seated with
  a small check when done). A figure is 0.88 of its size on Haiku and 1.08 on
  Opus. The pixel sprites are gone.
- The figures move: a working loop and a calmer idle loop per role (Claude
  and slots holding an agent only), one-shots as an agent stands, finishes,
  asks, is answered or stopped and as Claude reacts to a report, and an
  envelope out or a paper plane back along the wire instead of the pulse dot
  (violet when it carries questions). Every loop and one-shot is timed from
  the real moment of its state change, so a redraw never replays or jumps; an
  edge timer redraws at the exact moment a window closes, armed as the session
  starts or resumes and as the pane opens, not only at the ticker's next
  second. The header's stars, title shimmer, bar glints and blinks keep their
  phase across its redraws (a new reading, a compaction clearing the context,
  liveness flipping), and Claude's API-error shake is timed from the error's
  own moment (`apiErrorAt`; a state stored without it uses the turn's end).
  As the team comes to rest each figure eases into its still pose and then
  holds it with no SMIL; it wakes from there. With animations off nothing
  moves, as before.
- The drawing is split into images: a header with the title and the usage
  gauges side by side, Claude, the wires, and one per slot (wrapping in a
  narrow pane). A change to one agent redraws that agent's image alone, so the
  others' animations no longer restart.
- Role names are capitalized in the drawing and the pane (Explorer,
  Implementer).
- The token warning shows the last round's tokens beside the total, and for
  an agent continued twice or more whose last round alone is under the mark
  it says (on the row and in Claude's note) that a fresh agent with a narrow
  brief is cheaper for a new step, instead of blaming the brief.
- The per-agent token warning is now a cost warning: it fires when an agent's
  estimated cost at list prices, priced by its own model and counting cache
  reads, reaches $3 (about the old 150k fresh tokens on Opus). The row and
  Claude's note show the cost with "≈" and "est.", the share from cache
  reads, and the last round's cost once the agent was continued. When cache
  reads are at least half of the cost, the advice is to split the work into
  steps with fresh agents, since a long context is re-read on every call.
- With the project root listed, a relative path with a slash in a brief
  counts only when its first segment is at the root, with a file extension
  or not; a bare file name counts as before.
- The Skills tab shows a pack's zone line in edit mode too.
- A SendMessage to an ended team agent that starts with "New step" counts no
  fix round and carries no fix-round note.
- At red the prompt's context line asks Claude to write the handover with
  `mcp__agent-team__handover` instead of proposing a summary in the chat.
- The fix-round note says the fifth round is the last, and from the sixth on
  tells Claude to stop and ask the user, saying what keeps failing.
- The team rules' Briefs section asks Claude, before briefing a change to
  existing behaviour or a design-heavy step, to have the explorer list the
  tests that pin the current behaviour and put them in the brief. A
  CLAUDE.md block with the previous rules text is updated without a warning.
- The handover tool's description tells Claude to write every file outside
  the project with its full absolute path.

### Fixed

- A `skill_packs` change that could not be saved is answered as an error
  instead of a success, and the pane keeps showing what is saved.
- A report headed `QUESTIONS (…):` with a parenthetical before the colon, or
  with `QUESTIONS` alone on its line, is read as asking, so answering it no
  longer counts as a fix round.
- Words joined by a slash in a brief (`and/or`, `EN/ES`) are no longer taken
  for paths, so they raise no false file-clash warnings or zone matches: a
  slash token without a file extension counts only when its first segment is
  at the project root, listed once per spawn (when it cannot be listed, only
  when it ends in `/`, starts with `./` or `../`, or has three segments).
- An absolute path in a brief is matched to a project folder whose path has a
  space.
- An absolute path outside the project whose folder has a space
  (`C:\My Projects\app2\src\x.ts`) no longer leaves a fragment
  (`Projects/app2/src/x.ts`) counted as a project path.
- Deleting a skill pack, from the pane or the `skill_packs` tool, removes its
  zones from every project in the stored zone book; a zone book that cannot
  be written does not stop the delete.
- Resting again after a wake, the figures ease into their still poses from
  where their loops stood, instead of snapping: the rest marker keeps the
  wake before it (`after`).
- Another file read past the limit no longer redraws Claude's image and jumps
  its loops: the badge's tooltip names no count (the tips card still does).
- The cost note waits for an agent's end: one still running is not named, so
  the note gives the settled cause and is not marked as sent too early.
- Two overlapping edge-timer arms no longer leave a stale, later edge: a
  pending edge sooner than the one asked for is kept, and the team is read
  after the time.
- After a `/cd`, a team agent's context lists the root of the project it
  follows, not the folder the session started in.

## [0.10.1] - 2026-12-03

### Fixed

- The fix-round note names the agent by its full id (and its name), the
  spelling SendMessage accepts, instead of a cut id it rejected.
- Answering an agent's questions no longer counts as a fix round.
- The session log shows input, output, cache written and cache read tokens,
  not only the uncached input.
- The token warning names the agent's task and says it does not count cache
  reads in the note Claude reads; the pane's one is shorter.
- Waking an agent to continue it keeps its task name instead of `Job <id>`.
- The session log is written as soon as a team agent ends, not only when the
  session ends, added to the session's one file, so sessions still open or
  launched from another have entries.

## [0.10.0] - 2026-12-02

### Added

- A context warning for Claude: while the context bar is amber (85 %) or
  red (95 %), each prompt you type carries one line telling Claude to finish
  the current topic, or to propose ending the session with a handover
  summary.
- A `skill_packs` tool Claude can use to list, create, rename, add to,
  remove from, set and delete skill packs, the same packs as the Skills tab.
  Skills the session does not have, and names that are not skill names, are
  left out and named; when the session's skill list cannot be read, adding
  skills is refused. Only the main session can use it, and your permission
  rules apply: a rule that denies or would ask refuses the change, which you
  can then make in the Skills tab.
- After a compaction Claude is told the skills it had loaded in the
  conversation and which team agents still in play are on a fix round.
- When Claude continues an ended team agent with SendMessage, the result
  tells it which fix round that starts, out of 5, and when to stop and ask;
  an agent answered after its questions gets no such note, and a name two
  agents share means the newest.
- An implementer's or tester's report with no command output (no fenced
  block, no test or build summary line) is flagged on its row, and the next
  prompt tells Claude, once, to ask for that output before accepting.

- An Inactive pack in the Skills tab: the skills of installed plugins that
  are off in this project, grouped by plugin, read-only, each plugin with
  Enable (`claude plugin enable --scope local`, then `/reload-plugins`). In a
  pack, a skill whose plugin is off is greyed with its plugin's Enable.
- `skill_packs enable {plugin, scope}`: Claude asks for a plugin that is off,
  and a card in the pane waits for your Enable or No; Claude is told the
  outcome on your next prompt. Claude also hears, once per conversation,
  which plugins are off, and which skills of a picked pack are.
- A Project tab: your and the project's Claude files, each marked there or
  missing, with a link and the plain path; the skill plugins on and off here;
  and the project's setup.
- "Set up this project?": at an interactive start, a project never set up or
  changed since (a fingerprint of its manifests, `README.md`, `AGENTS.md`
  and `CLAUDE.md` by presence only, kept once the setup prompt is sent; a
  prompt that cannot be sent keeps nothing and says why on the card) offers
  Set up and Not now.
  Set up sends Claude a fixed prompt to map the project and propose packs,
  plugins and skills, changing nothing until you agree.
- `/agent-team rules slim` shows, and `/agent-team rules slim yes` writes, a
  one-line pointer in place of the team rules block in your `CLAUDE.md`,
  warning when it replaces your own edits. Only with that pointer does each
  new interactive conversation get the full rules from the plugin; every one
  gets the efforts you moved and a rule on rerunning tests yourself.
- A team agent past 150k fresh tokens is flagged on its row, and Claude is
  told once to give narrower briefs or split the task.

### Changed

- The context bar turns amber at 85 % and red, blinking, at 95 %; before it
  had only the amber. It measures the context against where auto-compaction
  runs, or against your compaction window when that is smaller than the
  model's, and its tip names both. The prompt's context line uses figures
  read when you send it, and none is sent after a compaction until the next
  measurement.
- Each agent file ends with a report format: the result first, a word
  budget per role, and only the count lines and failures of command output;
  the tester reads suite output from a file.
- In the main session, an instruction-only skill already loaded in this
  conversation is not loaded again without arguments (until a compaction,
  `/clear` or resume). A skill whose frontmatter says `context: fork`, or
  whose frontmatter was never seen, always runs; a refused or failed load
  does not count as loaded.
- A team agent's brief lists the picked skills one per line, each with its
  description cut to about 80 characters.
- Skill packs: twenty-four packs, up to 99 skills each. An open pack shows
  its skills and one empty slot (＋) to add another, twenty slots a page with
  ◀ ▶. A pack's skills are kept in order with no gaps: emptying one closes
  its gap, and packs saved by earlier versions keep every skill, their empty
  slots squeezed out and repeated skills kept once. Packs are stored under a
  new key, `skillPacks2`, copied once from `skillPacks`; the old key is never
  written again, so a window still on 0.9.3 cannot cut a pack of more than
  24 skills. Pane edits and tool changes are written one at a time.
- A pane edit changes the skill its slot showed, by name, so a change Claude
  made meanwhile with the pack tool does not shift it, and the page buttons
  go to the page next to the one shown.
- A picked pack offers each skill with its description (cut to about 120
  characters), and Claude loads every one that fits the request, loading it
  when in doubt, instead of only the ones the request needs. The full list
  goes with the first prompt and again when the picked packs, their skills
  or the descriptions change, or after a compaction or `/clear`; other
  prompts carry one short line naming the packs.

## [0.9.3] - 2026-11-22

### Added

- An agent that stops with `QUESTIONS:` (or `PREGUNTAS:`) shows as asking
  instead of done: its slot turns violet with a "?" over the sprite, its
  pulse back to Claude is violet, and its row reads "asking (N)" and lists
  the questions when unfolded. It stays so until Claude continues it (the
  pulse that wakes it is violet too), Claude sends a new agent of that role
  instead, or a `/clear` starts a new conversation. The Team tab's button
  counts the agents asking (`?1`), the terminal's team line marks them, the
  session log calls them asking, and a long run's system notification says
  it is asking.
- Two switches at the left of the drawing (on the title's line in a
  terminal) mute the pane's sounds (🔊/🔇) and turn off its system
  notifications (🔔/🔕); both are remembered across sessions.
- An "Update now" button in the update chip, and `/agent-team update`, which
  ask GitHub for the latest release at once and, when it is newer, run the
  marketplace and plugin updates, then reload the plugins when the session
  offers `/reload-plugins` (or ask you to run it).

### Changed

- The drawing's motion is smoother: moves ease in and out instead of
  running at a constant speed, fades swell softly, and the error shake is a
  small wobble that dies down instead of jumping whole pixels.
- The Team tab has two sections that fold: "Team", with the Delegate switch
  and the Models block, first; then "Team actions", with Claude's and the
  agents' rows. Rows are spaced further apart.
- The Delegate switch looks like a button.
- The Models block's columns line up from row to row.

### Fixed

- Two quick presses in the Models block each apply, instead of the second
  overwriting the first.
- A window's Models block shows the choices another window made, once the
  Agent tool is described or called.
- The thought bubble's dots and the hammer's sparks had key times SMIL does
  not accept (they did not end at 1), so a surface could skip or freeze them.

## [0.9.2] - 2026-11-22

### Fixed

- The Models block's buttons show their value (Sonnet, medium) instead of a
  cut name, so a press no longer changes something you cannot see. Choices
  made with 0.9.1's unreadable buttons are dropped once, back to the
  defaults.
- Claude's tool icon and end-of-turn check stay still instead of popping in
  again on every redraw, and Claude no longer lunges toward the agent it
  delegates to.
- The bar under a working agent is one block gliding to the end and back,
  instead of a half-filled bar that grew with its tool calls and made the
  drawing restart its motion.

## [0.9.1] - 2026-11-22

### Added

- A **Models** block at the foot of the Team tab: pick each role's model
  (Haiku, Sonnet, Opus) and effort (low to max). The defaults are the ones the
  agents ship with, marked as such, and Reset brings them back. The choice
  applies to every project from the next agent sent, and the team paragraph
  Claude reads names the models picked. When Claude sets a model or effort for
  one task itself, its choice wins for that task. A dim line warns that Opus
  and the highest efforts spend more of the usage limits.

### Changed

- Once an agent's afterglow ends, its slot rests like an empty one instead of
  staying green; a failed one keeps a dim red border until the role runs
  again.
- The team name in the drawing no longer has twinkling stars beside it.
- The "View its conversation" button shows only on the terminal: the desktop
  app draws its own conversation, so the engine cannot switch it there.

### Fixed

- The drawing no longer starts on the still pose for a moment when the pane
  opens.
- Percentages read the same way across the pane.
- Two memory files with the same name in different folders are told apart in
  the Usage tab.

## [0.9.0] - 2026-11-22

### Added

- A **Usage** tab with where the session's tokens go, in tokens only: input,
  output, the share read from cache, turns and compactions; the context
  window by category with the skills grouped by plugin, the MCP tools by
  server, each memory file and each custom agent; Claude against each role
  of the team, the tools whose results added the most tokens and the turns
  with the most tokens. It reads the engine's own estimates, calls no model,
  and refreshes at the end of Claude's turns only while the tab is shown.
- Claude's sprite reacts to what it does: it breathes and blinks when idle,
  shows a thought bubble while it thinks, an icon of the tool it is using
  (reading, editing, a shell, a search, the web), leans toward the agent it
  delegates to, and shows a check when its turn ends or shakes on an API
  error.

### Changed

- The session's token line moved from the Team tab to the Usage tab.
- The drawing runs fewer animations at rest: one "z" per empty slot, and the
  sprites hold still after a minute with nothing happening.

## [0.8.7] - 2026-11-22

### Added

- A job's row in the Jobs tab names what it works on
  (`maven · build · clean, install`).
- The GitHub tab says when the pull request was merged or closed, and stops
  showing its checks as live. On a branch without a pull request, a failed
  workflow run shows on the tab button too.

### Changed

- The session log writes one file per session in `agent-team/runs/` instead
  of rewriting `agent-team/runs.md`, so an entry can no longer be lost when
  two windows end at once or the session is cut while writing. An existing
  `runs.md` is left as it is.
- CI polling backs off from every 2 minutes to every 5 and then 10 while
  nothing changes, and stops after an hour (six while a check is really in
  progress); the ↻ button still reads it. A
  required check that never reported counts as waiting, not running.
- The title of each tab no longer has a twinkling star.

### Fixed

- A pull request with a failed job no longer shows as passing when another
  workflow has a job of the same name, and a queued re-run is no longer hidden
  by the run it replaces.
- A background job that runs for more than an hour stays as running while its
  output grows, and its end is still heard.
- A background command refused at the permission prompt, or one that fails to
  start, no longer shows as running for an hour.
- A shell stopped with TaskStop closes even when its task id was never read.
- Dev servers and watchers (`spring-boot:run`, `bootRun`, `quarkus:dev`,
  `docker compose up` without `-d`, `--watch`) are no longer shown as builds,
  and health checks with `curl -o /dev/null` are no longer downloads.
- `npm.cmd`, `npx.cmd`, `yarn.cmd`, `bun` and `python -m pytest` are tracked,
  and the progress percentage is the latest one in the output.
- A folder outside a git repository reads as such when git speaks another
  language.
- The session log and the rounds count only the team's own agents (the
  built-in Explore and your own agents are no longer logged), and a round
  whose start the engine never reported is still counted.
- The session log is skipped when the session ends with too little time left:
  that session's entry is lost and a line in the debug log says why. Under WSL
  the log and the rules go to the Linux home.
- An agent stopped by an API error keeps the precise reason, a brief warning is
  no longer lost when the agent starts before its spawn is recorded, and an
  agent closed by the engine's list ends its foreground job.
- Two windows no longer overwrite each other's loose skill slots, and a skill
  can no longer sit in two loose slots.
- No more false waste warnings for the files Claude reads to edit them, or for
  a reviewer sent on committed work; Spanish briefs compare as English ones do.
- The GitHub tab keeps its refresh button when git fails, the drawing shows no
  empty hover box, and tooltips fit a narrow pane.

## [0.8.6] - 2026-11-21

### Fixed

- A background shell stopped with TaskStop leaves the running state in the
  Processes tab at once, shown as stopped, instead of staying as running for
  up to an hour.
- A brief whose heading qualifies Goal or Why (`## Why / decisions taken`,
  `**Why (context)**:`) no longer gets the "brief without Why" warning in the
  Team tab.

## [0.8.5] - 2026-11-20

### Added

- Rounds on each agent's row in the Team tab (`↻n`): how many times Claude
  woke the agent again with SendMessage, flagged from the fifth round on.
- Session log: when a session that used the team ends, the plugin appends a
  summary of its agents (role, model, task, status, time, rounds, tokens and
  waste warnings) to `agent-team/runs.md` in the Claude config folder. The
  plugin writes it, not the model, so it costs no tokens; the `sessionLog`
  option turns it off.
- Team rules: a **Models** section (the implementer and the tester run on
  Sonnet; a task that touches security, data integrity, a public interface,
  several modules or delicate domain logic goes to Opus, and Claude says why)
  and a **Fix loop** section (clear test failures and concrete correctness
  findings go back to the implementer without asking; the tester reruns the
  suite and the reviewer checks only the fix; Claude stops and asks after two
  rounds without progress or five in total).

### Changed

- Team rules: a bug the tester finds is no longer always handed to the user;
  the fix loop decides. Run `/agent-team rules` to update a block added by
  0.8.4.

## [0.8.4] - 2026-11-19

First public release.

### Added

- Agent team shipped inside the plugin: `agent-team:explorer` (Haiku, searches
  and reads without editing), `agent-team:implementer` (Sonnet, makes agreed
  changes and verifies them), `agent-team:tester` (Sonnet, writes and runs
  tests without touching production code) and `agent-team:reviewer` (Opus,
  reviews the diff before a commit).
- Context in every brief: the plugin appends the project folder, its branch
  and the skills picked in the pane, and each agent loads only the ones its
  task needs.
- Question protocol: an agent that lacks something stops and returns
  `QUESTIONS:`; Claude continues it with SendMessage without losing what it
  already read, or asks the user when the decision is theirs.
- Delegation: the Agent tool no longer tells Claude not to delegate unless
  asked and points to the team rules instead; the Delegate switch in the Team
  tab turns this off from the next conversation.
- `/agent-team rules` adds the team rules to the global `CLAUDE.md` and keeps
  them up to date; `/agent-team rules off` removes them. The rules cover when
  to use each agent, a brief template (Goal, Why, Files, Done when, Limits),
  how to answer agents' questions and how to check what they return.
- Side pane with Claude and its agents as pixel sprites that wake up when they
  get a task and finish with confetti and a sound of their own.
- Usage limits: the 5-hour window with the time it fills at the current pace,
  the weekly window and the session's context, with warnings at 80 % and
  95 %, details on hover and a button to compact the context.
- Tabs for Team, Skills, Jobs and GitHub: one shows at a time, the other
  buttons flag what is happening in them, and the open tab is remembered
  across sessions. Every tab fits a narrow pane and scrolls with the wheel.
- Team tab: tokens spent per role in the session and the team's share, one
  row per agent with its task, time, model and the skills it loaded, its
  brief and report when unfolded, and waste warnings for a brief without Goal
  or Why, a repeated brief that could have continued an agent, an Opus review
  of a change of ten lines or fewer, and more than five files read without
  the explorer.
- Skill packs: twelve packs with a name you type and up to 24 skills each;
  with a pack picked, Claude loads only the skills each request needs. Eight
  loose skills that go whole with every request. Picks are remembered per
  project, and skills that are no longer installed are flagged and not sent.
- Jobs tab: installs, builds, tests and downloads with their time and, in the
  background, their real progress, plus a system notification when something
  long finishes.
- GitHub tab: the branch, uncommitted changes, the pull request with its
  checks and a link to the failing one, pull requests waiting for review and
  links to the repository, and a notice when the running CI finishes.
- English and Spanish: the pane follows the system language, or the
  `language` option.
- A notice in the pane when a new version is published.
- Terminal version of the pane, drawn as text. The pane calls no model and
  spends no tokens.
- Install from Claude Code with `/plugin marketplace add
  Dalibex/agent-team-kit` and `/plugin install agent-team@agent-team-kit`.
