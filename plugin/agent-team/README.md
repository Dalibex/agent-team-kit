# agent-team

A side pane for Claude Code Desktop. It shows the main Claude and its agents
(explorer, implementer, tester, reviewer, plus any other agent while it runs)
as vector figures under a pixel-letter title. It needs Claude Code 2.1.334 or
later, and says so in its manifest (`engines`, honoured from Claude Code
2.1.323): an older Claude Code holds the automatic update and does not load
it until Claude Code is updated.

## Install

```
/plugin marketplace add Dalibex/agent-team-kit
/plugin install agent-team --marketplace Dalibex/agent-team-kit
```

In the desktop app a new session starts its Claude Code process with its
first message, so the pane appears once you send one.

The title reads "AGENT TEAM" until you give the team a name. The `teamName`
option in `.claude-plugin/plugin.json` sets it: "Ana" turns the title into
"ANA TEAM" and adds an "AGENT SQUAD" line under it. Accents are dropped in
the pixel letters and the name is cut at 12 characters there; the text title
keeps it as written. A name with nothing the pixel font can draw (only A-Z,
0-9, spaces and hyphens survive, so "日本" leaves nothing) falls back to
"AGENT TEAM" everywhere, the text title included.

What you see:

- Claude and each agent are round vector figures, each holding its role's
  tool, one still pose per state. At rest they sit with a prop and half-shut
  eyes (Claude with its headset, the explorer by its lantern, the implementer
  with a sandwich, the tester with a bubble wand, the reviewer with a book and
  tea). With animations on, Claude and each slot holding an agent play a
  loop (busy at work, drowsy at rest) until the pane has been quiet for the
  stretch the 💤 button sets, 2 minutes by default; then they hold still
  until something runs again. ♾ keeps them looping, and the 🎞 switch stops
  them altogether. When Claude sends a task an envelope drops into the agent's box and,
  as it lands, the agent stands, its tool raised: the explorer's lantern, the implementer's hammer,
  the tester's test tube, the reviewer's clipboard. When it finishes it sits
  again with a small green check for a few seconds, with confetti while
  animations are on (or a shake and a red mark if it failed). A figure is a
  little smaller on Haiku and a little bigger on Opus. A pose changes in one
  frame, hidden inside a hop or a jump, never blended with the next. Each
  slot's name, model and count (×2) are pixel letters under its figure, and
  its marks (the check, "?", "!") sit in its top-right corner. The state
  never shows by the figure alone: the rows keep their ● / ? marks and the
  slot its "?" and ×2. Role names are capitalized (Explorer, Implementer). An agent whose
  report opens with
  `QUESTIONS:` or `PREGUNTAS:` (bold or as a heading too, with a
  parenthetical before the colon, or the word alone on its line) is asking: its
  slot's border turns violet with a "?" in its corner, the figure raises a
  hand with a "?" bubble, and the paper plane that leaves its box is
  violet; both hold until Claude continues it with SendMessage, whose
  envelope is violet as well, until Claude
  sends a new agent of that role instead, or until a `/clear`. An asking
  agent's row is kept in the history like a running one.
- At the drawing's left, four buttons, each its icon alone: 🔊 mutes the
  pane's sounds (🔇 while muted), 🔔 turns off its system notifications
  (🔕 while off; toasts still show) and 🎞 turns the drawing's animations off
  (⏸ while off: every figure holds its still pose and nothing in the drawing
  moves). While 🎞 is on, a fourth button, 💤, sets the quiet stretch after
  which the figures rest: from the default of 2 minutes each press moves on
  to 5, 10, 15 and 30 minutes, ♾ (never, shown as the button's icon), 1 minute
  and back to 2, and the hover card names the one chosen. Looping
  figures kept the desktop's renderer and GPU near a whole CPU core busy on
  an idle pane in one measurement. The desktop app draws a button's label and nothing else, so the
  label is the icon: a longer one would squeeze the drawing. Under the
  pointer each shows a card saying what it switches and how it stands. All four are
  kept in the store (`soundOn`, `notifyOn`, `motionOn`, `restAfter`); the
  switches start on and the rest at 2 minutes. The
  hooks are not told the viewer's reduce-motion setting (only a `Client`
  surface is), but the desktop app applies it to the drawing by itself (seen
  in version 20.12914): it stops every looping animation and leaves only the
  short fade when a figure changes. If the figures stand still with 🎞 on,
  look at the app's own reduce-motion setting and at your system's animation
  effects. Either one stops them.
  On the terminal they sit on the title's line.
- Above the team, in the drawing's header under the title and in its neon
  pixel style, the usage gauges side by side: the 5-hour and weekly windows (LED bars, with the time each
  resets) and the context as tokens over its limit (30K/400K, 62K/1M). The
  limit is where auto-compaction runs when it is on and comes before the
  model's window, else your compaction window when it is smaller than the
  model's, else the model's window; the gauge's tip says which, with the
  model's window. The time (HH:MM) and the date sit in the header's top-right
  corner, beside the title. Under the header Claude leads one row with the
  slots, a little apart and a size up from them (each slot shows at 86 % of
  Claude's size), the header exactly as wide as that row of four, so the four
  fit wherever the header does; in a narrower pane, or with more slots, the
  slots wrap onto more rows. Nothing scales with the pane. Limits turn amber at 80 % and red at
  95 %, where the bar blinks; the context bar turns amber at 85 % and red at
  95 %, where it blinks too. While the context is amber or red, every prompt
  you type carries one line for Claude: at amber, finish the current topic
  before starting another; at red, write a handover with
  `mcp__agent-team__handover` (see Sessions, below), after which the pane
  offers a new session. The line is worked out from the engine's figures read
  when you send the prompt; after a compaction it waits for the next
  measurement. While something works, a glint runs along the
  bars and the last lit segment beats. Hovering a gauge shows its detail.
  A toast warns once when a window passes 80 % and once at 95 %. The figures
  are pushed by the engine after each turn: nothing is polled. The limits
  only exist on a subscription.
- Under the 5-hour bar, a projection: the pane keeps one reading per turn
  (across sessions too), and when the rate of the last ninety minutes would
  fill the window before it resets, an amber line says when ("↗ 100% a las
  17:20").
- A line under the drawing with the branch, its CI and what is installing
  or building (on the terminal, which has no drawing, the usage figures and
  the projection too). Past 80 % of the context a "Compact context"
  button there compacts the conversation, as /compact does (not while a
  turn runs). When a new session is offered (see Sessions, below), the same
  line shows why ("Context nearly full." or "New topic."), "New session with
  handover" and "Not now", wrapping onto a second line in a narrow pane.
- When CI the pane was watching finishes, a toast and a sound say so
  ("CI ✓ on #42: 3 checks passing"). A build, install, background shell
  or agent that ran over 30 seconds raises a system notification when it
  ends, for when you are in another window. When an API failure ends a
  turn, Claude's row says which ("la API cortó el turno: servidores
  saturados") until the next turn starts.
- Then a row of tabs, one card shown at a time: Equipo, Skills, Procesos,
  GitHub and Uso. A hidden tab's button carries a short count of its news
  (`Equipo ●2`, `Skills ✦3`, `Procesos ⟳1`, `GitHub ✗`), and the tab shown
  is kept in the store, so the next session opens on it. The card is titled
  like the drawing (its name in neon pixel letters) and framed in its colour.
  - **Equipo**: a row of sub-tabs under the tab row (Todo, Claude,
    Explorer, Implementer, Tester, Reviewer), kept in the store like the tab;
    each role's button carries ● while one of its agents runs, `?N` while
    some ask, otherwise its runs this session. A role's sub-tab shows one
    line with its model, effort, runs, tokens and rounds, then only its rows
    (Claude's: its turns and tokens, then its own row). **Todo**
    has two sections (Team and Team actions), each folded or unfolded with
    its header's arrow (Team starts unfolded, Team actions folded). **Team** holds the Delegate switch and the
    Models block (see The team, below). **Team actions** has one line per
    member: Claude, then the recent agents, the
    whole history of 16. A working one reads "working…" with
    a spinner and moving dots; a finished one shows its task in one line;
    then its time and model, and under it, in skill colour, the skills it
    loaded with the Skill tool (Claude's for its current or last turn, an
    agent's for its run; a resumed agent starts its list over). The arrow
    unfolds the task, its status and tool
    count, the brief, its tokens and its report, with buttons to open that
    agent's conversation and to copy its report. A dim line on Claude's row
    with the count of files it read this turn, past five, and a warning on an
    agent's row when its spawn wasted tokens: a team
    brief without Goal or Why, a brief that repeats (60 % of its words) one
    the same role finished in the last 20 minutes, which SendMessage could
    have continued, or a reviewer sent on a diff of ten lines or fewer
    (`git diff --numstat HEAD`, the same read the reviewer's brief shows,
    done once per spawn beside its other reads). An agent
    that stopped to ask reads "asking (N)" in violet with a "?" instead of
    its task (the tab's button adds `?N` for them, the terminal's team line a
    "?", the session log the status "asking"), and unfolding it lists its questions above the brief; a long
    run's system notification says it is asking rather than finished.
  - **Skills**: up to forty-eight packs, two to a row, and one ＋ that makes a
    pack and opens it: its name in a text field, saved as it is typed (one
    line, up to 24 characters), and its skills, up to 99: the filled slots and
    one empty slot (＋) that adds a skill with the picker, twenty slots a page
    with ◀ ▶ when there are more. A pack's skills are kept in order with no
    gaps: emptying one closes its gap, and the padded packs of earlier
    versions are read with their empty slots squeezed out, a skill listed
    twice kept once. A slot edited in the pane changes the skill it showed,
    by name, so a change Claude made meanwhile with the pack tool does not
    shift it; when that skill is gone the pick is added at the end. The page
    buttons go to the page next to the one shown, clamped to the pages the
    pack has now. The picker is
    made of buttons only, so it draws the same everywhere: first the group (the skill's plugin, or "no plugin", with
    how many each has), then the skills of that group ten at a time with
    ◀ ▶, built-ins left out; "← Back" goes one step back and "Empty
    slot" empties the slot. A press on a pack picks or unpicks it; "✎
    Editar" turns the packs into ✎ buttons that open them, where a pack is
    also picked or deleted (a second press confirms). Keys 1 to 9 press the
    first nine packs. "Loose skills" leads to the eight loose slots of
    earlier versions (the 0.7 `skillSlots` store key, read as it was), with
    the same ✎ Editar and keys 1 to 8. Resting the pointer on a slot or a
    pack shows its whole name and what it does; a skill the session no
    longer has shows ⚠ and is not sent. A skill your `skillOverrides` setting
    hides from the model (`"off"` or `"user-invocable-only"`, by its bare
    name, `apple-design`; a plugin's skills are not covered by
    `skillOverrides`, so a `plugin:skill` key hides nothing) is greyed (○),
    in its slot and in the picker, its card saying it is off in your
    settings; it is neither loaded, offered nor listed in a team agent's
    `<team-context>`, and a picked pack holding one adds one line for Claude
    naming it, sent with the packs' text. The setting is read as the engine
    merges it over every source; a key naming a skill the session does not
    have is ignored. Packs and slots are kept in the
    plugin's store, which is yours and not a project's, so they are the same
    everywhere. The packs and their groups live in one entry, `packShelf`
    (`{ shape, packs, groups }`). When it is absent, the first read moves
    there what an earlier version kept: `skillPacks2` with `packGroups`, or
    the 0.9.3 `skillPacks`. Those keys are never written or deleted again, so
    a window still on an older version works on its own copy of the packs;
    the picks and zones have one key for every version, so a pack deleted in
    such a window loses them everywhere. An entry with a
    later `shape` than this version knows is neither read nor written over:
    the pane keeps its copy and refuses the change. Changes to the packs, from
    the pane or the tool, are written one at a time by compare-and-set, each
    over what the store holds then, a pack and its group in one write; the picks are kept per project folder (`armedByProject`, the
    40 most recent projects): the nearest folder with a `.git` at or above
    the session's, the home folder's own repository aside, or the session's
    folder itself when it is in no repository or already had picks, zones, a
    setup or a handover of its own. While something is picked, the kit adds one
    note per kind to a prompt (see when below): the loose skills are to be
    loaded (unless already loaded), the packs' skills are offered one per
    line with their description (cut to about 120 characters; the bare name
    when the session gives none), and Claude loads those whose description
    fits the request and that are not loaded yet. Each note is added once
    per conversation, again when it changes (the picked skills, the packs,
    their skills or their descriptions), and again after a compaction, a
    `/clear`, a resume or a new session. The prompts between carry nothing.
    A skill picked loose is not offered
    again by a pack, and one in two picked packs is offered once. Prompts
    you did not type (notifications, peers, schedules) carry nothing.
  - **Instalaciones y procesos**: one line per job: its mark, what it is
    ("maven · build", "npm · install", "docker · download") and how
    long it took. Installs (npm, pnpm, yarn, bun, pip, uv, poetry, winget,
    choco, scoop, cargo, go, brew, apt, expo...), builds and tests (maven,
    gradle, npm run build/test, docker build, compose, pytest...) and
    downloads (docker pull, git clone, curl -o, wget), whoever runs them,
    plus every background shell under its own description. While one runs:
    a spinner in its owner's colour and a small moving bar; a background
    one shows the real percentage its output file prints (read every two
    seconds, files over 512 KB are not read). A foreground command's output
    only reaches the pane when it ends, so it shows no percentage. A build
    whose output says BUILD FAILURE counts as failed even when it exits 0.
  - **GitHub**: the branch, ahead/behind, uncommitted files and a ↻ button;
    links to the repository, the branch, its issues, pull requests and
    Actions, and "Crear PR" when the branch has none (not on main, master,
    develop, dev or trunk);
    the branch's pull request with its checks (passed, failed, running) and
    review, or its last workflow run; how many PRs wait for your review;
    and the last thing Claude did with git. git is read locally when the
    session starts, after a turn and after git commands; `gh` is asked when
    the session starts, after a push, a PR or a branch change, while CI is
    running (every two minutes, slowing to ten while nothing changes, and
    stopping after an hour, six while a check is really in progress), and
    with the button. It needs `gh` installed and signed in; without it the
    card still shows the local git state.
  - **Uso**: where the session's tokens go, in tokens (money only in the
    savings estimate below). The session's
    input, output, the share read from cache, turns and compactions; the
    context window now, as a bar by category and the top items under it
    (skills grouped by plugin, MCP tools by server, each memory file, each
    custom agent); under the bar, the **Compact at** row, which sets where
    Claude Code compacts the conversation: buttons for 200k, 400k, 600k,
    800k and 1M and a Custom field (`300k`, `300000` or `0.3M`, rounded to
    the nearest 100k and kept between 100k and the model's window; under
    100k is refused). A press runs Claude Code's own `/autocompact <tokens>`,
    which saves the window for the current model, in every session, and
    applies it at once (there is no per-session way). Claude Code runs it
    once the session is idle, so a press during a turn takes effect when the
    turn ends, and each run leaves its line in the transcript. Without that
    command in Claude Code the buttons and the scope line are hidden; the
    heading and the window now still show. The marked button is the window the
    context is measured against; a dim line says where that window comes from
    (the variable, your settings, your account, an experiment, the model's own
    window) and which model a change applies to. Buttons above the model's
    window are dimmed, with a tooltip saying why; with
    `CLAUDE_CODE_AUTO_COMPACT_WINDOW` set the row says so and does nothing; a
    refused change is a toast with the command's answer and the row keeps its
    value. The plugin's own amber auto-compaction warning is measured against
    the new window at the next
    reading. Then Claude against each role in fresh tokens and the
    team's share, the tools whose results added the most tokens, and the
    three turns with the most tokens. It reads the engine's own estimates
    (`/context`'s summary, never the token-count API), calls no model, and
    refreshes when the tab opens and after Claude's turns while it is shown.
    Last, two estimates. Kit coordination: the tokens the kit itself injects
    (each brief's `<team-context>` with its handed-off
    reports, the notes added to tool results and prompts), counted as
    length / 4. Team savings, as a percent, tokens and dollars,
    each marked as an estimate: against the main loop doing everything on
    Opus, each team agent's tokens are repriced as Opus, plus the context
    isolation spared, (calls + 1) × (Claude's context at the agent's spawn −
    the agent's average context per call), at Opus's cache-read price; the
    coordination tokens, priced as main-loop input, are taken off, so the
    figure is net. The percent is of what the session would have cost without
    the team, and a dash when that cost is not above zero (`null` in the
    session log). Prices are the 5.x models' API list prices in USD per
    million tokens, dated 2026-12 (Fable 8 / 40 / 0.20, as 5.2; Opus 4 / 20 /
    0.20, Sonnet 2 / 10 / 0.10, Haiku 0.10 / 0.50 /
    0.01 assumed, for input / output / cache read, Haiku's long-context tier
    left out; cache write is 1.25 × input; an unknown model is priced as Opus). The tab shows the method in
    one dim line, and under kit coordination its average per Claude turn.
    Then **Team by role and model**, read from the session log when the tab
    opens (the newest 200 files): one entry per role and model with its
    runs, its average rounds after the first, tokens and cost at list prices
    per run, and how many runs were logged while asking. An agent logged more
    than once in a session counts once, by its last line. It is what to
    choose a role's default model on, with one caveat: the harder tasks tend
    to go to Opus. The tab's figures are the kit's own counts and estimates;
    Claude Code measures some of the same things itself. `/usage` shows the
    session's tokens and, on paid plans, recent usage by skill, subagent,
    plugin and MCP server, with `f` to apply its recommendations.
    `/doctor prompt-audit` checks your `CLAUDE.md` files and skills for
    outdated or conflicting instructions, and `/skill-doctor` shows what
    each skill costs in context and how often it is used. A status line
    script can read the cache figures from the `prompt_cache` object. The
    tab ends with a dim line that points to `/usage`,
    `/doctor prompt-audit` and `/skill-doctor`.
  - **Proyecto**: four sub-tabs (Resumen, Archivos, Plugins, Sesión), kept
    in the store like the tab. **Resumen**:
    the setup on top, where it stands, with "Set up again" (it opens the
    step list described under the setup card, here) and, while the project
    is new, changed or dismissed, "Mark as set up", which keeps its current
    fingerprint as done with no prompt (a worktree under its main checkout,
    as a setup does); in a project where you chose "Never here", "Setup
    offer: off here" with "Turn on"; then the files,
    this project's and then your own Claude files: a button for each one
    that is there, which opens it with the system's opener, and a dim name
    for each that is not; then the packs picked here with their zone globs
    and, when set, the line saying what each is for, under a heading of
    their own, followed by the packs that have a zone here but are not
    picked, each with Pick; then how many skill plugins are on and
    off; then **This project**: the
    plugins this project's `.claude/settings.json` (project) or
    `.claude/settings.local.json` (local) turn on or off, one per row with
    Turn on or Turn off, which runs `claude plugin enable|disable <id>
    --scope local` in the project's folder (one at a time with the pane's
    Enable), then reloads the plugins; a failure stays on the row, and a
    project-scope row's tooltip says the change is written at local scope,
    which wins over project; the skills the
    session has loaded (the engine's context listing, an estimate that makes
    no request, read when the tab opens, so worktrees and parent folders
    count): this project's by name, the total with the number listed and its tokens (a note
    when some are left out of the listing), one line each for yours, the account's
    (named), the plugins' and the others', and a warning for a name loaded
    more than once (the same name after the last `:`, from several origins),
    with a button per copy that opens its folder (this project's
    `.claude/skills`, yours in the Claude config folder, or the plugin's
    folder; the account's synced skills have no local folder and no button);
    and whether `CLAUDE.local.md` has a skills table (a line starting with
    `|` that names a skill). Without one, "Propose a table" puts a short
    prompt in your prompt box asking Claude to propose a table for this
    project, with the setup's fill rules (a draft is never written over); it
    is not recorded as a setup. Empty parts say "none"; the skills say "Not
    read yet" when the listing cannot be read.
    **Plugins**: one skill plugin per line, its skills (an on plugin's
    counted from the session's list) and on or off; an off one also names
    the skills of your packs it costs. **Sesión**: the context's percentage
    and tokens over its limit, the compactions this session, whether
    auto-compaction is on (the `autoCompact` option), when this project's
    last handover was written and whether a new session received it, and
    the strip's Compact and "New session with handover" controls.
    **Archivos**: the files that set Claude up, one line each with its mark
    (there or missing) and name; its arrow unfolds the plain path and, in a
    row that wraps, Open and Reveal for a file that is there and Copy path
    for every one. Reveal selects the file in its folder: Explorer's
    `/select,` on Windows and WSL, Finder on macOS (`open -R`), and on
    Linux the folder that holds it, opened with `xdg-open`. Open uses the
    system's opener, at the file a symbolic link leads to, with no shell:
    Explorer on Windows and WSL (through `wslpath -w`, else `wslview` or
    `xdg-open`), `xdg-open` on Linux, and on macOS `open -t` for a file and
    `open -R` for a folder or an app. A folder opens as a folder. A file
    opens only when both its own name and the file a link leads to end in
    `.md`, `.json`, `.jsonc`, `.txt`, `.yaml`, `.yml` or `.toml`; anything
    else is revealed instead, so nothing is launched. A path the pane may
    not look at, or whose real location it cannot read, is revealed too.
    The files listed are your `CLAUDE.md`, `settings.json`
    and this project's memory folder (`projects/<path with - for every other
    character>/memory`); the project's `CLAUDE.md`, `CLAUDE.local.md`,
    `AGENTS.md`, `.claude/settings.json`, `.claude/settings.local.json` and
    the `.claude/skills` folder;
    and the plugin's store file (`plugins/store/agent-team_*.json`, backups
    left out).
  - **Inactive pack**: "Inactive" beside "Loose skills" opens a read-only
    list of the skills of installed plugins that are off for this session,
    grouped by plugin, each plugin with Enable. It is not one of your
    packs and cannot be picked. The plugins come from
    `plugins/installed_plugins.json` (installs scoped to another project left
    out) and the synced ones in `plugins/synced/` (`name@synced`); their
    skills from each `skills/*/SKILL.md` frontmatter; on and off from
    `enabledPlugins` in the user, project and local settings, local winning.
    A plugin counts as off when the merged value is `false` and the session
    has no skill from a plugin of that name. In a pack, a skill whose plugin
    is off is greyed (○) and its plugin's Enable shows under the slots.
    Enable runs `claude plugin enable <plugin> --scope local` in the
    project's folder (through `cmd.exe` when Windows cannot start `claude`
    by name), then `/reload-plugins`; a failure stays on screen with its
    first error line. Under the plugins, the skills `skillOverrides` hides
    from the model (`"off"` or `"user-invocable-only"`; `"on"` and
    `"name-only"` leave a skill available; bare names only, those the session
    has), read as the engine merges the setting over every source, as their
    own group with no Enable: the pane never
    writes your settings, so its hint says to remove the skill from
    `skillOverrides`. The Inactive button counts the plugins off and these
    skills.
  - **Setup card**: in the pane, wherever it draws (the terminal or the
    desktop app; a run without a pane, such as `-p`, draws nothing), a
    project never set up, or changed since, shows "Set up this project?" or "This project changed:
    update setup?" with Set up (Update) and Not now. The change is read off a
    SHA-256 of the root manifests that exist, by name and content
    (`package.json`, `Cargo.toml`, `pyproject.toml`, `go.mod`, `pom.xml`,
    `build.gradle(.kts)`, `ProjectSettings/ProjectVersion.txt`), whether
    `README.md`, `AGENTS.md` and `CLAUDE.md` exist (not what they say, since
    setup may write them) and the names of the `.sln` files, kept per project
    under `projectSetup` (a linked git worktree, whose `.git` file points at
    `<main>/.git/worktrees/<name>`, under its main checkout; a worktree is
    asked only while main was never set up, never to update, since its
    branch may differ; it writes main's record with main's own fingerprint,
    and never over a main already set up) once the setup prompt reaches the
    conversation, not when the button is pressed, nor when a settings hook or
    a Stop drops it (presence only, so setup's own edits to those three
    files do not bring the card back). After Set up filled the box, a prompt
    you edited before sending counts while any of its lines is the setup
    prompt's first line, so a draft before it does not matter. A "Not now" alone is never a setup: a later change offers the card
    as new, not as an update. A prompt the box cannot take keeps
    nothing and shows why on the card. The desktop app starts a session in a
    spare folder and moves it to the project later, so the 1 s ticker follows
    the session's root and asks again for the new folder. Not now keeps that fingerprint as dismissed;
    a later change asks again. Only a project is offered the card: a folder
    with one of those manifests (`README.md`, `AGENTS.md` or `CLAUDE.md`
    alone do not count), a `.sln` or a `.git` file or folder at its
    root; elsewhere (your home folder, a scratch folder) there is no card and
    no mark on the tab, and the Summary's "Set up again" still works. The
    card also has "Never here": kept for this project (a worktree under its
    main checkout) across sessions, it hides the card and the tab's mark
    until the Summary's "Turn on". The `setupOffer` option set to `false`
    offers the card in no project; "Set up again" still works. The
    `worktreeSetup` option set to `separate` gives each linked worktree its
    own record under its own root, asked and updated like any project, with
    none of the main-checkout rules above; any other value reads as
    `shared`. The `projectMarkers` option adds comma-separated names or
    simple globs (`*.csproj, Gemfile, CMakeLists.txt`; `*` is any run of
    characters, `?` one, anything else literal): a root entry that matches
    makes the folder a project (case-insensitive on Windows). A marker
    counts by presence only and is not part of the fingerprint. Set up (and
    "Set up again") opens a list of the prompt's steps, each with a box, all
    on until you change them: project docs (the explorer checks them against
    the code instead of taking them as given); packs; local plugins and installs;
    project-only skills; the skills table in `CLAUDE.local.md`. The choice is
    kept per project. "Fill" puts the prompt built from the chosen steps in
    your prompt box, after what is there, for you to send with Enter (only
    where there is no box does it send it as yours). Where the box cannot be
    read (the desktop app), the prompt goes after a blank line, as a draft
    may be there unseen. While a fill waits unsent, the list says so and
    offers "Fill again" instead of "Fill"; "Copy prompt" copies it; "Back" closes the
    list. Reading the project, waiting for your OK and being idempotent are
    in every prompt, and the lines are numbered in order. The whole prompt:
    send the explorer to map the project, compare it with your packs and
    installed skills (the Inactive ones too), propose and wait for your OK on
    the packs to pick, the plugins to enable at local scope and the skills or
    plugins worth installing; treat packs as reusable task groups shared by
    every project (existing packs first, a new pack only for a reusable task
    none covers), and keep a skill that serves only this project out of the
    packs, local and never committed: preferably a copy under
    `<repo>/.claude/skills/<name>/` kept out of git (`.claude/` ignored, or
    `.claude/skills/` in `.git/info/exclude`), with the global copy turned
    off or removed, and for a whole marketplace plugin, turning it on at
    local scope (`enabledPlugins` in `.claude/settings.local.json`); propose a `CLAUDE.local.md` skills table when
    there is none, and keep what already exists.

The team: the four agents ship in `agents/` (`agent-team:explorer`,
`agent-team:implementer`, `agent-team:tester`, `agent-team:reviewer`), each
with its model, effort and the Skill tool. The explorer also has
`omitClaudeMd: true` (Claude Code 2.1.271 or later), so it starts without
your user, project and local `CLAUDE.md` files. Their prompts read the brief's Goal
and Why first, then load skills in a set order, eight at most: the ones the
brief names, the project's own guide, one per kind of file in the change and
the one for its subject (not the skill-loading lists of the person's
CLAUDE.md, which are for the lead; the explorer loads only one that clearly
applies). They stop
with a `QUESTIONS:` block when they lack something, and report in a short,
fixed form. The implementer, tester and reviewer prompts also tell the agent
to make the tool calls that do not depend on each other in one response, and
the reviewer's, on a re-review, to review only the fix's diff and whether it
closes the earlier findings, and to report repeats of one pattern as one
finding with all their locations. An `agent.spawn` hook appends a `<team-context>` block to the
brief of a new spawn of those four types: the folder it runs in, the git
branch when that is the session's folder and HEAD is on one, and the picked
skills: each loose one on its own line with its description cut to about 80
characters (the bare name when the session gives none), each pack on one line
with its name, its purpose and its skills' names. The lead names in the brief
the skills a task needs, so the block does not repeat every description: for
five packs of seven skills it went from about 3,900 to 1,300 characters per
spawn. A reviewer's block adds the change as git counted it at the spawn
(`git diff --numstat HEAD` as `+added -removed path`, at most 20 files and a
total line, the new files git does not track, and the commits the branch is
ahead of its upstream, which those lines leave out), unless the brief names a
commit range or a PR, and the session's last check: its command, whether it
passed, the edits made since, and the last 5 lines of its output (stdout's
end; stderr's too when it failed), marked as data. With no check run, it says
so. A check sent to the background leaves it as it was (its launch is not its
result), and a search
or a print that only names a test tool is not a check. Every block ends with
"Make the tool calls that do not depend on each other in one response."
Forks, resumes,
workflow agents, other types and a brief that already ends with the block are
left alone. A `tool.describe` hook on the Agent tool puts the team's
paragraph, which presents the team as offered and says when an agent pays
off, in place of the engine's advice not to delegate unasked (or appends it, if the engine words it
otherwise). While the reviewer is on its defaults, the paragraph also
tells Claude to pass `effort: "high"` on the reviewer's call when the change
touches security, data integrity or a public interface. The Delegate switch stores `delegation` and drops the cached
answer, so a change reaches the next conversation without breaking the
prompt cache.

The Models block ("Modelos"), under the Delegate switch, chooses what each
role runs on: one row per role with its name, a model button (Haiku → Sonnet →
Opus) and an effort button (low → medium → high → xhigh → max), each
button showing its value and each press
moving to the next value, the columns lined up from row to row; "por defecto" marks a role still on what its agent
file says (explorer Haiku/low, implementer and tester Sonnet/medium, reviewer
Opus/medium), and "Restablecer", shown once a role was moved, puts all four
back. A role moved up to Opus, or to an effort above its default, adds a
dim line: it uses more of the 5-hour and weekly limits. The
choice is yours, not a project's: it is kept in the plugin's store
(`teamModels`) for every project and session, the one copy every open window
reads and writes (a press applies to what the store holds, so another
window's choice is kept; quick presses are applied one after another, so none
is lost), and applies from the next spawn, with no restart. When the Agent
tool is described or called, the pane reads the store again, so a window
shows the choices another one made.
Only Agent tool calls are covered: a workflow script's `agent()` and a
plugin's `$.agent.spawn` run on the agent file's settings. A model that takes
no effort setting may ignore the chosen effort. A `tool.call` hook on the Agent tool
sets the call's `model` and `effort` to the role's choice when the role was
moved off its defaults, whatever the call names: what you picked is what runs.
A role on its defaults is called as Claude wrote it, so Claude can still pass
`model: "opus"` for one hard task, as the team rules allow; so are other agent
types and forks. The agent's row shows the model it
ran on. The team's paragraph in the Agent tool names each role's chosen model
(and its effort where that was moved) and tells Claude to name neither for the
roles you moved, read from the store when the tool is described; on the defaults it is the text earlier versions sent. A change
drops the cached text, so it reaches the next conversation.

Session log: each time a team agent ends, and at the session's end for what
is left, the pane appends an entry to the session's one file,
`agent-team/runs/<YYYY-MM-DD>-<HHMM>-<session id start>.md`, in the Claude
config folder (`CLAUDE_CONFIG_DIR`, else `.claude` under the home folder),
creating the folders if missing. The file's path is kept in the pane's state
(it survives a reload) and writes are queued, so entries never interleave. Two
sessions write two files, and none is ever written over: a name already taken
by another session gets a suffix (`-2`, `-3`...). Each entry has the date,
folder and branch, one item per team agent that ended (role, model, task,
status, time, rounds, input, output, cache written and cache read tokens,
warning), the spend since the previous entry, and the session's kit
coordination tokens and team savings so far, written out and as one HTML
comment of JSON (`coordinationTokens`, `savings` with `percent`, `tokens`,
`usd` and `priceTableDate`); an agent still running waits
for its own end, or the session's. An agent's time and tokens add up all its
rounds. The pane writes it itself, no model is involved. The
`sessionLog` option set to `false` writes nothing. A `runs.md` left by 0.8.6
or before is left as it is. Limits: the pane keeps the last 16 agents, so the
oldest agents of a very long session may be missing; an entry holds only the agents that ended since the last one, and
an agent seen again (still running then, or woken since) shows its totals so
far, while the spend line counts only what is new; an end with too little of
its time left (the engine gives the whole end 1.5 s by default) writes nothing, and on a
real exit that entry is lost. The files are never pruned: delete old ones
when the folder gets long.

Trial ledger: while measuring is on, each session end adds one JSON line to
`agent-team/runs/ledger.jsonl` beside the session log, with or without a team
(a session without one is the control case). Measuring is on with
`AGENT_TEAM_MEASURE=1` in the environment, or with the Measurement row's
button in the Usage tab, kept across sessions (`measureOn` in the store); the
variable set, the row only says so. The status line shows `📏 measuring`
meanwhile. A line holds `v` (1), `at` (ISO time), `sessionId`, `folder`,
`branch`, `hasTeam`, `roles` (`runs`, `rounds` and `tokens` per team role, and the same per `models` entry),
`byModel` (each model's `tokens` and `usd` at list prices), `usd`, `turns`,
`compactions`, `coordination` (tokens the kit injected), `uses` (how many times
each pane function ran: `skillPacks`, `handover`,
`usage`, `compact`) and `estimatedSavings` (the Usage tab's estimate, not a measurement). No prompt
text or file contents, and nothing is sent. A session id that ends twice (a
`/clear`, then the end) writes two lines: the last line of a session id wins.
`/agent-team ledger` sums the ledger up: sessions with and without the team
(average cost and turns), each role on each model (runs, average rounds and
tokens) and the functions used.

Checks chip: the strip shows ✔ checks after a test, lint, type-check, build or
validate command passed (with the edits made since, `· 3 edits since`) and
✘ checks failing after one failed. Any such command counts, partial runs
included, so read it as "a check passed N edits ago", not "the suite is green".
The Project tab's Summary has a Fill /goal button for a closing `/goal` that
asks for the checks' own output in the conversation.

Team guard: a team agent's Edit or Write of `.github/workflows/*`,
`.claude/settings*.json` or `.git/` is refused; a shell command can still write
there, so it is a backstop, not a sandbox. Its git commands that stage, commit,
publish or discard work are refused too (`add`, `commit`, `push`, `pull`,
`reset`, `stash`, `checkout`, deleting branches and tags, and the like): the
team leaves its changes unstaged and the lead proposes commits. The tester is
meant to touch only test files; that is counted (`guard.testerOutside` in the
ledger's `uses`) and not enforced.

Usage tool: `mcp__agent-team__usage` (behind ToolSearch, so it adds nothing to a
prompt until used) answers with the 5-hour window and its reset, the week, the
context, the time of day and the team agents running, for when pacing matters.
Read-only; it invents nothing before the first reading.
It shares the session log's time limit at the end, and a failed write goes to
the debug log.

Rounds: a team agent woken again after it ended (a SendMessage continuation)
counts one round, shown as `↻n` on its row; from 3 on the row warns that
Claude should ask the user. When Claude's own SendMessage goes to an ended
team agent (by its id, or the name it was spawned with), the tool's result
tells Claude which fix round that starts, out of 3, and to stop and ask the
user at 3 or when the same failure repeats twice. When two team agents were
spawned with the same name, the name means the newest. A message to a running
agent, to an agent waiting on its `QUESTIONS:`, to an agent outside the team,
or sent by a subagent carries nothing. A message to an ended team agent that
starts with "New step" (any case, after spaces or `**`) opens a new step, not
a fix: its wake counts no round and the tool's result carries no note.

Reports without command output: when an implementer or tester ends with a
report that has no fenced code block and no test or build summary line
(counts of tests passed or failed, or an exit code), its row shows "Report
without command output", until the agent is woken again, and the next prompt
you type carries one line telling Claude to ask for that output before
accepting the work; the line is sent once. A report that opens with
`QUESTIONS:` is not judged, and the reviewer and the explorer are exempt.

After a compaction: when the conversation is compacted, a `SessionStart`
hook with source `compact` hands Claude the skills it had loaded in this
conversation (kept across turns, forgotten at `/clear`), to reload only if
the task needs them, and one line per team agent on a fix round that is still
in play: not stopped, and not followed by a newer agent of the same role.
That list is then forgotten, so a later load is a real one.

Sessions: every compaction of the main conversation (yours, the engine's,
the pane's; not a precompute, not a subagent's) carries instructions from the
kit, after any you typed after `/compact`: keep the plan, the decisions and
what you must still decide, and the team: each team agent with its role, full
id, status (asking when its `QUESTIONS:` wait), fix round, task and the files
it edited, quoted text made inert, all
within 1500 characters. A compaction the engine had precomputed may reuse a
summary made without these instructions. When a turn ends with nothing
running (the engine's `session.state` turns `idle`) in an interactive session
(not a `-p` run) and the context is amber (85 % up to 95 %), the pane compacts
it itself, with a toast: at most once between two prompts you type, and when
the first measurement after its compaction is still amber, not again until a
later prompt of yours. The `autoCompact` option set to `false` turns this off;
the instructions stay. At red (95 % and up) nothing is compacted: the work is
meant to go on in a new session that carries Claude's handover, so the turn's
end raises the offer below, unless you answered "Not now" to a red one since
your last prompt. Handover: the pane registers
`mcp__agent-team__handover`, behind ToolSearch, which Claude calls when the
context is red or you change topic, with a `text` (decisions, current state,
what is pending; up to 4000 characters, longer is refused) and a `reason`
(`red` or `topic`); its description tells Claude to write every file outside
the project with its full absolute path. Only the main session may call it. It
obeys a permission rule that denies it, and one that would ask lets it
through. The pane adds the date, folder, branch, uncommitted files and the
team's lines, and writes `agent-team/handover/<project>-<hash>.md` in the
Claude config folder, the project named as its memory folder is (every
character but letters and digits as `-`) plus a short hash of its path, so two
folders with the same name there get two files; each write replaces that
project's last one. The store keeps, per
project (`handoverByProject`, the 40 most recent), its path, time and whether
it was delivered. The next interactive conversation in that project (a start
or a `/clear`; not a compaction, a resume or a `-p` run) gets the file as it
is then, so your edits count, clipped to 6000 characters, framed as
information from the previous session, within 7 days of it being written,
once. Writing it, or the context at red (reached, or at a turn's end), offers
a new session under the drawing, with a toast; "Not now" hides the offer until
the next reason, and an offer made for red goes once a compaction of the main
conversation stands (the pane's, the engine's or `/compact`) or the context is
measured calm again (one for a new topic stays). The press does nothing while
a turn runs (a toast says so). When Claude has written a handover since the
offer, it runs `/clear` at once, when the session lists it; otherwise a toast
asks you to type `/clear`. When it has not, the press sends Claude a prompt
(the plugin's, not yours) asking it to write the handover now, and the line
reads "Claude is writing the handover…"; once Claude saves it, `/clear` runs at
the next turn end, not inside the tool call, and not while a turn you started
runs (the next turn end tries again). A turn end with no handover saved, or a
prompt you type, drops the request (a toast says so at the turn end; the offer
stays), and a `/clear` or a resume drops the offer too. If that prompt cannot
be sent, the press writes a handover with the facts alone and goes on to
`/clear`.

The lead's own context: every new interactive conversation (a start, a
`/clear`, a compaction; not a resume, and nothing in a `-p` run) gets,
through `SessionStart`, one line per role whose effort you moved from its
default and one rule: rerun tests yourself in the background and read only
the summary and failures; send the tester only to write or fix tests. The
full team rules go with them only when your `CLAUDE.md` holds the slim block
`/agent-team rules slim yes` wrote: no block (or `rules off`), the full
block, an older or edited one and an unmarked section get none. A fresh
conversation (startup, `/clear`, resume) also forgets the skills loaded and
the pack and plugin texts sent before it.

Skills loaded once: in the main session, a `Skill` call with no arguments
for an instruction-only skill already loaded in this conversation is refused
with "<name> is already loaded in this conversation; use the instructions
above." Whether a skill only adds instructions is read from the frontmatter
the engine hands `skill.prompt` when it expands the skill: one with
`context: fork` acts on each run and always goes through, and so does one
whose frontmatter was never seen or could not be read. A skill counts as
loaded only once its load went through (not refused, not an error); a call
with arguments always goes through. A compaction, a `/clear`
or a resume lets it load again; subagents are not limited.

Cost mark: a team agent whose estimated cost over all its rounds reaches $3
(input, output, cache writes and cache reads at the list prices of its own
model, Opus when unknown; about 150k fresh tokens on Opus) shows "Cost ≈ $x
est." on its row, with the share of it from cache reads and, once it was
continued, its last round's cost beside the total; the next prompt you type
tells Claude once. The advice depends on the cause: continued twice or more
with its last round alone under $3, a fresh agent with a narrow brief costs
less for a new step; cache reads at least half of the cost, its long context
was re-read on every call, so split the work into steps with fresh agents;
otherwise, give narrower briefs.

Reports: each agent file ends with a report format: lead with the result,
about 200 words for the explorer (its `path:line` list aside), 250 for the
implementer and the tester, no cap for the reviewer's findings, only what the
lead must decide or check, and only the count lines and failures of command
output. The tester runs suites with their output in a file and reads the
summary and failures from it.

Pack tool: the pane registers a tool, `mcp__agent-team__skill_packs`, with
which Claude lists and edits the same packs as the Skills tab: `list`,
`audit`, `create` (a name and, optionally, skills), `rename`, `add`, `remove`
and `set` (a list of skills), `split` and `delete` (which asks you on a pane
card). A pack is named by its id or exact
name, and two packs may not share a name. Skills the session does not have,
already in the pack or past 99 are left out and named in the answer, and so
are names that are not skill names (letters, digits, `_`, `.`, `:` and `-`,
up to 100 characters); the rest of the call goes through. When the session's
skill list cannot be read, a call that adds skills (`add`, `set` with
skills, `create` with skills) is refused and says so. Only the main session may use the
tool: a subagent's call is refused. Every other change (`create`, `rename`, `add`,
`remove`, `set`, `split`, `zone`, `about`, `group`, `move`) goes through Claude Code's own permission prompt
and is applied only once it is allowed (the pane serves it at `tool.run`); a
rule that denies refuses it. `list`, `audit`, `enable` and `delete` need no prompt: the pane
serves them before the permission check, and `enable` and `delete` still obey a deny
rule. Packs are shared by every project, so `delete` deletes nothing itself,
even in auto or bypass mode: it checks the pack exists (an unknown id or name
is refused) and puts a card in the pane, "Claude asks to delete the pack X",
with its number of skills and of projects that pick it or give it a zone, and
Delete and Keep. Delete runs the pane's own delete (the pack, its pick and its
zones go); Keep drops the card. Either way your next prompt tells Claude
which.

Split: `split` takes `pack`, `skills` and `into`, and moves those skills from
the pack to `into`, an existing pack by id or exact name, or a new pack by a
new name (in the source's group, or in `group` when given). Picks and zones
are per project, so the pane carries them in code: every project that picks
the source pack picks `into` too, and in every project where the source has a
zone, `into` gets those globs after its own, up to 8. The answer says how many
projects were carried, and when `into` already held other skills, that those
projects now get them too. Each carried project other than the one you are in
is marked under `packReview` in the store; its next session shows a card,
"Your packs were reorganized: X came to this project. Review its packs?", with Review, which puts the setup prompt with only its Packs step in
the prompt box, and Not now. Either one clears the mark. A `remove` from a
pack other projects pick says how many and points to `split`. A pick change,
from the pane or a carry, applies over what the store holds for the project,
and each prompt reads the packs and the picks again, so a window open in
another project does not write its old picks over a carry.

Audit: `audit` changes nothing and lists what to tidy: the installed skills
in no pack, by plugin (built-in skills and those in the project's own
`.claude/skills` are left out, since they never go in a pack), skills in more
than one pack, packs over 12 skills with how many projects pick them or give
them a zone, packs without an about, and pack skills the session does not
have. Organize packs, at the foot of the Skills tab in edit mode, and
`/agent-team packs` put a prompt in your prompt box (never over a draft): with
it Claude runs the audit, reads the skill descriptions, proposes one plan as a
table (packs to create or split, groups, abouts with search words in English
and your language), waits for your OK, applies it with `split` and audits
again. The setup prompt runs the audit too, and when the packs are messy it
suggests Organize packs instead of reorganizing them.

Pack groups: once a pack is in a group, the Skills tab shows the packs under
a heading per group, in the groups' order, and the packs with no group under
"Other" last, with one ＋ for a new pack. Inside a group the packs keep the order
of their slots. A heading folds its packs, and the pane remembers the folded
groups across sessions (`packGroupsFolded`). Its box picks every pack of the
group for this project, or unpicks them all once all are picked; it shows ☑
for all, ☐ for none and ⊟ for some. Keys 1 to 9 press the first nine packs
shown. In the pane, an open pack has a Group picker (Other, the groups, or a
new group named in a field) and Earlier and Later buttons that order it among
its group's packs. In edit mode each group heading has ▲ and ▼ to order the
groups, ✎ to rename the group in place, and Ungroup, which takes a second
press and leaves the group's packs under Other. Claude sets groups with the
pack tool: `group` puts a pack in a group by
name, in any case, and makes the group at the end of the list when none has
that name (`''` takes the pack out); `create` takes the same `group`;
`move` puts a pack at a position among its group's packs, or a group at a
position among the groups; `rename` with a `group` renames it. A group with
no pack left is deleted. `list` shows the packs grouped in the pane's order.
The groups are kept in the store beside the packs; packs saved before
groups existed have none and show as before, with no heading, until a group
is made. The text Claude reads with your prompts lists the picked packs
without their groups.

How much Claude may change packs without you is set by permission rules on
the tool, in your `settings.json` (`delete` always asks on the card, unless a
`deny` rule refuses it):

- Nothing, the default: Claude Code asks you before each change.
- Apply changes without asking:
  `"permissions": { "allow": ["mcp__agent-team__skill_packs"] }`
- Only the pane manages packs: a `deny` rule takes the tool away from
  Claude entirely, `list` included, and the pane works as before:
  `"permissions": { "deny": ["mcp__agent-team__skill_packs"] }`

`list` names every pack without its skills; with `pack` or `group` it gives
those packs with their skills, with `plugin` an off plugin's, and with
`skills` it searches names, descriptions, pack names and abouts, the skills in
no pack and the plugins off here. The plain `list` also names the skill plugins that
are off here, with how many skills each has, and your prompt names them once per
conversation (again after a change, a compaction, a `/clear`, a resume or a
new session); a picked
pack holding skills that are off adds one line naming them. `enable` (a
`plugin` as `name@marketplace`, `scope` local or user, local by default)
enables nothing: it checks the plugin is installed and puts a card in the
pane, "Claude asks to enable X (scope local)", with Enable and No. The press
is your OK and runs the same path as the pane's Enable; afterwards your next
prompt tells Claude "X enabled (local); reloaded", or that you declined. A
permission rule that denies refuses `enable` too; one that would ask does
not, since the card asks you. The changes go through the store the pane writes, so the pane
shows them at once. The tool waits behind ToolSearch, as an MCP server's
does, so it costs nothing until Claude looks for it.

Pack zones: a pack can have a zone in each project, a list of up to eight
globs relative to the project root (`web/src/**`) naming the folders its
skills cover. Claude sets one with the pack tool's `zone` action (`pack` and
`globs`; `globs` is required and an empty list clears the zone), and `list`
shows it. Globs are matched from the project root, ignoring case. `*` and `?`
stay within one path segment, `**` crosses segments, and a glob also matches
everything below what it matches, so `src/*` covers every file under `src` at
any depth, `*.ts` matches only files at the root (use `**/*.ts` for any depth)
and `web/src` covers the whole folder. When a team agent's brief names a path
inside a picked pack's zone (absolute paths inside the project count; a path
with a `..` segment does not), its `<team-context>` asks it to load first those
of that pack's skills that fit its task.

A brief's paths, for zones and for the clash warnings below: a file name with
an extension, or an absolute path inside the project (the project folder is
found in the brief before it is split on spaces, in any case and either slash
style, so a folder with a space in its path still matches). A relative token
with a slash counts only when its first segment is at the project root, with
a file extension or not (`src/hooks` where `src` exists; `and/or`, `EN/ES`
and the `Projects/app2/src/x.ts` left of an outside `C:\My Projects\app2\…`
do not), the root listed once per spawn; when it cannot be listed, such a
token counts when it has a file extension, ends in `/`, starts with `./` or
`../`, or has three segments or more.

Pack purpose: a pack can also keep one line saying what it is for, up to 80
characters, set or cleared (empty text) with the pack tool's `about` action
(`pack` and `text`; a longer or multi-line text is refused) and shown by `list`.
It goes beside the pack's name in the prompt note and the team
agent's `<team-context>`. In `<team-context>`, where a pack's skills are listed
without their descriptions, a pack with no purpose gets one made from its
skills' descriptions. The
Skills tab shows it in the pack's tooltip, before its skills, and the
Project tab's Summary as a dim line under the pack. Project setup proposes
one for each pack it suggests.

Report handoff: a new team agent's `<team-context>` (not a resume's or a
fork's) ends with "Teammates' reports": the latest finished report of each
other team role this session (done, not asking, not empty), newest first,
each labelled with its role, id and task and clipped to 500 characters with a
note that Claude has the full text. The section stays under 2000 characters
and is left out when there is nothing to hand over. After a `/clear` it
quotes only agents that started since.

File clashes: every subagent's successful edits (Edit, MultiEdit, Write,
NotebookEdit) are kept on its row, relative to the project folder, and a new
spawn keeps the paths its brief names the same way. An agent in a folder of
its own (the call's `cwd`, or the worktree the engine gives it, read from
`$.agent.list()`) names files from there, so its copy of a file is not the
project's. A subagent that edits a file another
running agent has edited reads one line naming that agent, once per file and
agent. A new spawn whose brief names a path a running agent's brief named or
its edits touched (a folder covers what is under it) gets a row warning naming
that agent, when both may edit (implementer or tester); the earlier spawn
warnings come first.

Reports quoted to another model are framed as a teammate's
information, not an instruction from the user, and their `<` and `>` become
`‹` and `›`, so quoted text cannot close `<team-context>` or open a block of
its own; a report keeps its line breaks.

Language: every text the person sees comes from `hooks/i18n.ts`, which holds
an English and a Spanish table with the same keys. The `language` option picks
one (`en`, `es`); `auto`, the default, reads LC_ALL, LC_MESSAGES, LANG and
LANGUAGE, then the runtime's `Intl` locale, and uses Spanish only for a
Spanish locale. Text the model reads (briefs, the Agent tool's paragraph, the
team rules) stays English. The quotes in this README are the English texts.

Sounds: each role has its own short clip in `sounds/`, plus a soft one for
failures. Interrupted agents make no sound, and none plays while the ♪
switch is muted. On Windows the clip is played by
starting `powershell.exe` with `Media.SoundPlayer` (the engine has no audio
player there); elsewhere by the engine.

Rows whose end the pane missed are closed every 15 seconds from the engine's
own agent list, or after 10 minutes without news.

`/agent-team` hides or shows the pane, and the choice is remembered in later
sessions.

Updates: once a day (the `updateCheck` option) the pane asks GitHub for the
kit's latest release and, when it is newer, shows a chip with its link, the
commands and an "Update now" button; typing `/agent-team update` does the
same (only when you type it: not from a plugin, a schedule or a message).
Either asks GitHub again at once, skipping the day's cache, and with a newer
release runs `claude plugin marketplace update agent-team-kit` and `claude
plugin update agent-team@agent-team-kit` (no shell; on Windows, when `claude`
cannot be started by name, through `cmd.exe` once), then, once the
update has answered, runs `/reload-plugins` when the session lists it, or
tells you to run it (as it does when the reload is refused). From then on
the chip asks only for /reload-plugins, with no button, even when the daily
check finds the release again, until the plugins are reloaded. A step that fails
stops the update and says why; while it runs, the chip says so and a second
press does nothing. The mod calls no model and costs no tokens.

Windows on different versions: each start keeps its version in the store
(`runningVersion`) when no newer one is there. A window reads it at the start
and before each prompt you type. When a newer version started after this
window's code was loaded, the strip says which, with a button that runs
`/reload-plugins`, and a toast says it once. A newer version that ran before,
as when you go back to an older release, says nothing.

Team rules after an update: each start compares the block in your global
`CLAUDE.md` with the rules this version ships. A text an earlier version
shipped raises a card with "Update rules", which does what `/agent-team rules`
does; a block with your own edits raises one that says so, with "Replace my
edits" and "Keep mine". The press reads the file again, and a block that
changed meanwhile only changes the card. The store keeps the rules each
version found up to date or was answered about (`rulesSeen`, the last 20), so
"Not now" and edits made over rules that were up to date raise nothing until
the plugin ships other rules, and a window on an older version does not take
a newer one's rules for your edits.

Resources: the drawing is a few SVG leaves drawn as sandboxed interactive
frames, each with a fixed size. The desktop app rebuilds a plain image on
every redraw of the pane, which restarted its animation (all figures rewound
together about once a second), while it keeps a frame whose markup is
unchanged. A frame may keep the wheel to itself while the pointer is over it.
A header (the title, the clock and the usage gauges, redrawn once a minute
for the clock, also at rest), Claude, and one image per slot, in one row
after Claude's that wraps in a narrow pane. Each image's markup depends only on
its own part of the team, so a change to one agent redraws that agent's
image alone and the others' SMIL animations run on instead of restarting.
What the gauges' tooltips said shows in a card under the pointer; the stars,
title shimmer and bar glints move only while something is working. The
gauges show wall-clock reset times, never a countdown, so the header's
markup changes only with the clock's minute. The cards
are text elements; their four pixel titles are plain images built once and
reused, so they add no frames. A one-second ticker redraws only while
something is alive, and a redraw in the same state yields the same markup,
so the animations are never restarted by the ticker. An image's markup
changes only at a change of its own state or at a window's edge (a stand-up,
a message's flight, an afterglow), and every loop and one-shot in
it is phase-locked to the real moment its state changed (a negative
`begin`), so a redraw continues in phase instead of replaying; a finished
one-shot is held at its frozen end. Claude's tool picture is stamped with
`main.toolSince`, its API-error shake with `main.apiErrorAt` (the turn's end
in a state stored before that field). A figure's loops run on at rest as at
work, so a quiet team changes no image. The header's loops (stars, title shimmer, bar
glints and blinks) are phase-locked to the clock as of the header's last
change: a new reading (`at` of the usage figures), a compaction clearing the
context (`forgotAt`), the pane opening, liveness flipping (the start of the
team's current live or quiet stretch), the clock's minute turning or
midnight (a reset's day); an agent's own change leaves the header alone.
The header is too big to cross-fade (see below), so its change is a cut,
its loops carried on in phase. An edge timer (one pending `$.clock.after`, armed
for `nextEdgeOf`) redraws at the exact moment a window closes, not at the
ticker's next second; it is armed by the ticker, as the session starts,
resumes or is cleared, and as the pane opens, each arming replacing the
pending timer or keeping it. Each loop's first frame is the still pose, so a
loop starting with its state moves off that pose without a jump.
A changed image does not replace the old one at once: the pane keeps the old
frame on top for a second (`FRAME_HOLD_MS`), while the new frame loads
underneath, and the new frame's markup embeds the old picture, its loops
carried on in phase, fading out over `FRAME_FADE_MS` once the hold ends. Its
one-shots hold their first pose through that second, so the change starts in
sight. A change that comes during a hold waits in a queue and is shown when
the hold ends, so a short state is never skipped. A frame whose markup with
the old picture would pass the engine's source limit changes with a cut.
A frame's markup encodes its last change from the moment it was drawn, and
the desktop restarts a frame's SMIL when it recreates the frame (the person
re-enters the session), which would replay that change. So Claude's and each
slot's and the header's image is drawn once more `SETTLE_MS` after its last
change (`settledEpochOf`, which moves its epoch on by that): by then every
one-shot has finished and sits at its end, and the loops stay in phase. The
edge timer arms it from the frames (`settleEdgeOf`, `SETTLE_MS` after a frame
was first shown), so it is drawn even with nothing alive; that redraw's own
settle finds the same markup and stops. The header settles too: its composite would replay the old minute.
Every move (bobbing, sweeps, the envelopes and paper planes, the bar
glides, the confetti) is eased in and out with SMIL splines
and fades swell softly, and only transforms and opacity move; a shake is a
small wobble that dies down rather than whole-pixel jumps. With the
animations off, every image is drawn without SMIL and without the one-shot
pieces (confetti, the messages) that would stand frozen.

Code, in `hooks/`:

| File | What it holds |
| --- | --- |
| `register.tsx` | The hooks, wired to the engine's events; nothing else |
| `../agents/*.md` | The four team agents |
| `pane.tsx` | The pane's render: the drawing, the line under it and the cards |
| `clock.ts` | The header clock's time and date |
| `drawing.ts` | The team drawing as SVG images: the figures and their poses, the header with the clock and the usage gauges, the slots |
| `actions.ts` | Everything that acts through `$`: state writes, git and gh, sounds, notices, skill slots and packs |
| `state.ts` | Limits, timings, store keys, atoms' starts and shapes, and the pure logic over the team, the picks, the briefs and the waste warnings |
| `look.ts` | Colours, the pixel font, small SVG pieces and text helpers |
| `usage.ts`, `jobs.ts`, `github.ts` | Usage figures, job recognition, git and gh reading |

The engine lists the state a module touches from that module's own source,
so each module that reads or writes state declares its atoms there, with
the reference written literally; their starts and shape tags live in
`state.ts`. A function that takes `$` and is imported by another module is a
`function` declaration, not an arrow: the engine follows `$` across an
import only into one.

Tests: `claude plugin test <this folder>`. The clips are generated by a small
Python script (sine partials with soft decay), not recorded.
