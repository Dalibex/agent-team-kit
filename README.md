<div align="center">

# 🤖 agent-team-kit

**A four-agent team and an animated side pane for [Claude Code](https://claude.com/claude-code).**<br>
Watch your agents work, tune each one's model and effort, and keep token use lean.

[![CI](https://github.com/Dalibex/agent-team-kit/actions/workflows/ci.yml/badge.svg)](https://github.com/Dalibex/agent-team-kit/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/Dalibex/agent-team-kit)](https://github.com/Dalibex/agent-team-kit/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)

<img src="docs/images/cover.svg" alt="The agent-team drawing: Claude at work, the explorer just sent off, the implementer hammering, the tester just done, the clock and the usage gauges in the header above" width="664">

[🚀 Install](#-install) · [👥 The team](#-the-team) · [💻 The pane](#-the-pane) · [🎒 Skill packs](#-skill-packs) · [📜 Team rules](#-team-rules) · [🔧 Settings](#-settings) · [🔄 Update](#-update-and-uninstall) · [🧰 Development](#-development)

</div>

## ✨ Highlights

| | |
| --- | --- |
| 👥 **A real team** | Explorer, implementer, tester and reviewer, each with its own model, job and limits. |
| 👀 **See them work** | Round little figures stand up, work, hand back a report and sit down, with the time and date in the header; a raised hand and a **?** when one stops to ask. |
| 🪙 **Lean on tokens** | The explorer reads on Haiku, briefs carry their context, and the pane flags spawns that waste tokens or cost too much. |
| 🤝 **A team that talks** | Reports passed on to new agents, warnings when two agents edit the same file, and an estimate of what the team saves. |
| 🎛️ **Yours to tune** | Pick each role's model (Haiku, Sonnet, Opus) and effort (low to max) from the pane. |
| 📊 **Usage at a glance** | 5-hour and weekly limits, when you will hit them at this pace, and the context window. |
| 🎒 **Skill packs** | Group skills into packs, with a zone and a line on what each is for, and pick them per project; Claude loads only what each request needs. |
| 🧹 **Context care** | Auto-compaction at amber, and at red a handover file and an offer of a new session that picks up where you left off. |
| 🐙 **GitHub and builds** | Branch, PR checks, reviews waiting, and every install, build and test with its progress. |
| 🌍 **English or Spanish** | The whole pane in both languages. The pane itself calls no model and costs no tokens. |

## 🚀 Install

It needs Claude Code 2.1.334 or later. From 0.10.4 the plugin declares it
(`engines` in its manifest), which Claude Code 2.1.323 and later honour: an
older Claude Code holds the automatic update and does not load a copy that
needs a newer one; update Claude Code and it loads again. Before 2.1.323 the
field is ignored and the update goes through. In Claude Code (the CLI, or the Code tab of the desktop
app):

```
/plugin marketplace add Dalibex/agent-team-kit
/plugin install agent-team@agent-team-kit
```

Open a new session, or run `/reload-plugins`: the pane appears beside the
conversation with the team asleep. Then add the team rules to your
`CLAUDE.md`, so Claude delegates to the team:

```
/agent-team rules
```

> [!TIP]
> Try it: ask Claude to *"use the explorer to list the files in this folder"*
> and watch it wake up.

**Requirements:** Claude Code with plugin support. Optional, for the GitHub
tab: [GitHub CLI](https://cli.github.com/) signed in (`gh auth login`);
without it the tab still shows the local git state.

## 👥 The team

Four agents ship inside the plugin; Claude sees them as `agent-team:<name>`.
The team is offered, not required. Claude does most of the work itself and
uses an agent where one pays off: reading or searching more than three files
it will not edit, independent pieces of a change in parallel, a long test run it needs
only as failures, or an independent review of a finished change. This follows
Anthropic's published guidance on agent harnesses, which measured fixed
roles and mandatory delegation as extra cost with no gain in accuracy:
[Unhobbling agent harnesses](https://claude.dev/blog/unhobbling-agent-harnesses/),
[Best practices for Claude Code](https://code.claude.com/docs/en/best-practices)
and [Create custom subagents](https://code.claude.com/docs/en/sub-agents).

| | Agent | Model | Does |
| --- | --- | --- | --- |
| 🔦 | `explorer` | Haiku | Searches and reads code, never edits. Sent to read, search or summarise more than three files, or a long one, that Claude will not edit. |
| 🔨 | `implementer` | Sonnet | Makes an agreed change and verifies it with tests or a build. Sent for independent pieces that run in parallel. |
| 🧪 | `tester` | Sonnet | Writes and runs tests; reports bugs in production code instead of fixing them. Sent when a suite run would flood Claude's context. |
| 🔍 | `reviewer` | Opus | Reviews a finished diff before a commit; the costliest by default, so only for non-trivial changes. |

- ✂️ **Short reports.** Each agent leads with its result, keeps to a word
  budget and quotes only the count lines and failures of command output.
- 📦 **Context in every brief.** The plugin appends the project folder, its
  branch and the skills you picked in the pane; each agent loads only the
  ones its task needs.
- ❓ **Questions go up, not sideways.** An agent that lacks something stops
  and answers `QUESTIONS:`. Claude continues that same agent with
  SendMessage, so it keeps what it already read, or asks you when the
  decision is yours. The pane shows it as asking, in violet, until it is
  continued.
- 🎛️ **Models and effort.** The Models block in the Team tab sets each
  role's model and effort, from the next agent on; "Reset" brings back the
  defaults. What you pick there wins over a model Claude names; only for a
  role on its defaults can Claude ask for Opus for one hard task.
- 🤝 **Delegation.** Out of the box, Claude Code's Agent tool tells Claude
  not to delegate unless asked. The plugin replaces that paragraph with one
  that presents the team as offered, says when an agent pays off and points
  to your rules. The Delegate button in
  the Team tab turns it off, from the next conversation on.

<p align="center">
  <img src="docs/images/asking.svg" alt="The reviewer stopped to ask: its slot is violet with a question mark and a violet paper plane leaves its box" width="664">
</p>

## 💻 The pane

The drawing shows Claude and its agents as round figures with big eyes, each
holding its role's tool: an agent sits at rest until it gets a task, works
while it runs, raises a hand with a "?" when it asks, and finishes with a
small check and a sound of its own. While Claude edits files itself, it
wears a hard hat and sticks its tongue out, so you can tell its own work from
an agent's. Each has its own loops and one-shot
moves: an envelope drops into an agent's box with its task, and a paper
plane leaves it with the report. The slots wrap onto more rows in a narrow
pane. In the header, the time and the date beside the title, and under it
your usage limits: the 5-hour window with the
time it fills at the current pace, the weekly window and the session's
context; the limits turn amber at 80 % and red at 95 %, the context at
85 % and 95 % of where auto-compaction runs (or of your compaction window),
with details on hover and a button to compact the context.
While the context is amber or red, each prompt you type tells Claude to
finish the topic or to write a handover. At its left, switches mute the
sounds (🔊/🔇), turn off system notifications (🔔/🔕) and stop the
animations (🎞/⏸), leaving every figure in a still pose. While the animations
are on, 💤 sets how long the pane waits with nothing running before the
figures hold still (1 to 30 minutes, 2 by default), or ♾ keeps them moving.
All are remembered.

<table align="center">
  <tr>
    <td align="center"><img src="docs/images/stand.svg" alt="A task lands: Claude and the agents stand up to work as an envelope drops into each box" width="400"><br><sub>A task lands: an envelope drops in and they stand up.</sub></td>
    <td align="center"><img src="docs/images/message.svg" alt="An envelope drops into a new agent's box while a paper plane leaves another with its report" width="400"><br><sub>An envelope goes out, a paper plane brings the report back.</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/images/hand.svg" alt="The reviewer waits with a raised hand and a question mark" width="400"><br><sub>An agent that asks keeps a raised hand and a <b>?</b>.</sub></td>
    <td align="center"><img src="docs/images/rest.svg" alt="The whole team at rest, each figure seated with its prop" width="400"><br><sub>At rest each figure sits with its prop.</sub></td>
  </tr>
</table>

The pane compacts the context by itself when it is amber and nothing is
running, at most once between two prompts (the `autoCompact` option turns it
off). At red it offers **New session with handover**: Claude saves a summary
with the project, branch, uncommitted files and the team, and the next
session in that project gets it once, within 7 days.

<table align="center">
  <tr>
    <td align="center"><img src="docs/images/done.svg" alt="Work handed back: confetti and a check over the implementer and the tester, Claude sitting down" width="400"><br><sub>Work handed back: a check and confetti.</sub></td>
    <td align="center"><img src="docs/images/limits.svg" alt="Near the limit: the 5-hour bar is red and blinks, and a line says when it fills at the current pace" width="400"><br><sub>Near the limit the bar turns red and blinks.</sub></td>
  </tr>
</table>

Under the drawing, one tab at a time; a hidden tab's button flags what is
happening in it, and the open tab is remembered.

| Tab | What it shows |
| --- | --- |
| 👥 **Team** | Two sections that fold. **Team**: the Delegate button and the Models block. **Team actions**: one row for Claude and one per agent with its task, time, model and the skills it loaded; unfolded, its brief, tokens and report. An agent that asked reads "asking (N)" and lists its questions. Sub-tabs filter it: All, Claude, or one role with its model, effort, runs, tokens and rounds. |
| 🎒 **Skills** | Your packs and loose skills ([below](#-skill-packs)). |
| ⚙️ **Jobs** | Installs, builds, tests and downloads with their time and, in the background, their real progress; a system notification when something long finishes. |
| 🐙 **GitHub** | The branch, uncommitted changes, the PR with its checks and a link to the failing one, PRs waiting for your review, links to the repository; a notice when the CI it was watching finishes. |
| 📊 **Usage** | Where the session's tokens go: input, output, cache, the context by category, each role's share, the heaviest tools and turns, and an estimate of the team's net savings against doing it all on Opus. |

> [!NOTE]
> **Rows flag waste:** a brief without Goal or Why, a repeated brief that
> could have continued an agent, an Opus review of a change of ten lines or
> fewer, an
> implementer or tester report with no command output (Claude is told to ask
> for it), and an agent whose estimated cost, cache reads included, reaches
> $3 (with advice to split the work into steps with fresh agents).

**Working together.** A new agent's context carries the latest reports of
the other roles. A subagent that edits a file another
running agent edited is told, and a new implementer or tester whose brief
names files a running one works on gets a warning row.

When Claude continues a team agent with SendMessage it is told which fix
round that starts, out of 3, and after a compaction it is told which skills
it had loaded and which agents are on a fix round.

`/agent-team` hides or shows the pane. In a terminal the pane is drawn as
text.

## 🎒 Skill packs

Instead of typing `/skill` before each request, pick skills in the Skills
tab:

- **Packs**: up to forty-eight packs, each with a name you type and up to 99
  skills, shown twenty a page. When a pack is picked, every request you send
  offers its skills to Claude with what each one does, and Claude loads
  those that fit the request. The full list goes once and again when it
  changes; the prompts between name the packs in one short line.
- **Loose skills**: eight slots behind the "Loose skills" button; a picked
  one is loaded whole with every request.

Claude can manage the packs too, through the pane's `skill_packs` tool: list,
create, rename, add, remove or set skills, and delete. Your permission rules
apply to it, and subagents cannot use it. Briefs to team agents
list the picked skills with a short description.

A pack can also have a **zone** for each project (globs such as
`web/src/**`) and a one-line **about** saying what it is for; both appear
under the pack. A team agent's context puts first the skills of the packs
whose zone holds a path its brief names.

Picks are remembered per project folder; packs and slots are the same
everywhere, and they stay on your machine. A skill that is no longer
installed is flagged and not sent. The Team tab shows which skills each
agent actually loaded, so you can tell whether a pack is too broad.

### Inactive skills and project setup

- 💤 **Inactive pack.** The Skills tab lists the skills of installed plugins
  that are off in this project, read-only, with Enable (local scope). Claude
  hears which plugins are off and can ask, through `skill_packs enable`, for
  one that fits: a card in the pane waits for your Enable or No.
- 🗂️ **Project tab.** Sub-tabs: Summary, Files (your and the project's
  Claude files, each marked there or missing), Plugins (skill plugins on and
  off here) and Session (context, compactions, auto-compaction, the last
  handover), plus "Set up again".
- 🧭 **Set up this project.** A new or changed project offers a one-button
  setup: Claude maps it with the explorer and proposes packs, plugins to
  enable and skills to install, and changes nothing until you say yes.

## 📜 Team rules

`/agent-team rules` adds the team rules to your global `CLAUDE.md`, and
`/agent-team rules off` removes them. When an update brings new rules, the
pane shows a card with an **Update rules** button that replaces the block and
leaves a copy of the file beside it. If you edited the block, the card says so
and lets you keep yours. To keep them out of your `CLAUDE.md`, `/agent-team rules
slim` shows, and `/agent-team rules slim yes` writes, a one-line pointer in
place of the block (with a backup, and a warning when it replaces your own
edits); the plugin then gives Claude the full rules at the start of each
interactive conversation. Without that pointer the plugin adds no rules of
its own. The rules tell Claude:

- 🧭 when an agent pays off, and to work directly for the rest: a wide
  search for the explorer, independent parallel pieces for implementers, a
  long test run for the tester, an independent review of a finished,
  non-trivial change for the reviewer;
- 📝 the brief template: Goal, Why, Files (with the tests that pin the
  behaviour a change touches), Done when, Limits;
- 🛑 to stop a fix loop and ask you after three rounds;
- 🔁 to answer `QUESTIONS:` by continuing the same agent, and to check what
  each agent returns before accepting it.

<details>
<summary>Where the rules go and how the file is kept safe</summary>

The rules go in `~/.claude/CLAUDE.md` (or the folder in `CLAUDE_CONFIG_DIR`),
between `<!-- agent-team:reglas:inicio -->` and
`<!-- agent-team:reglas:fin -->`, leaving the rest of the file as it was and
keeping a copy of it first (`CLAUDE.md.agent-team-<time>.bak`, the last
five). It changes nothing, and tells you why, when the file is not UTF-8,
when the markers are broken, or when it finds an older team section without
markers (remove that one first). Type it yourself: it does not run from
another plugin or a message.

</details>

## 🔧 Settings

`/plugin configure agent-team@agent-team-kit`, or the plugin's settings in
the desktop app:

| Option | Values | Default |
| --- | --- | --- |
| `teamName` | Any name: "Ana" titles the pane "ANA TEAM" | empty: "AGENT TEAM" |
| `language` | `auto`, `en`, `es` | `auto`: Spanish when your system is in Spanish, English otherwise |
| `updateCheck` | `true`, `false` | `true`: once a day, ask GitHub for the latest release |
| `autoCompact` | `true`, `false` | `true`: compact the context by itself at amber |
| `setupOffer` | `true`, `false` | `true`: offer the setup card in a project never set up, or changed since |
| `worktreeSetup` | `shared`, `separate` | `shared`: a linked git worktree uses its main checkout's setup; `separate` sets each worktree up on its own. Any other value reads as `shared` |
| `projectMarkers` | Comma-separated file names or simple globs: `*.csproj, Gemfile, CMakeLists.txt` | empty: only the built-in manifests and `.git` make a folder a project |
| `sessionLog` | `true`, `false` | `true`: each time a team agent ends, add a summary of it to the session's file in `agent-team/runs/` in the Claude config folder |

## 🔄 Update and uninstall

The pane tells you when a new version is out, with an **Update now**
button; typing `/agent-team update` does the same. Both ask GitHub for the
latest release and, only when it is newer than yours, run the two commands
below; then they run `/reload-plugins` when your session offers it, or tell
you to run it. To update by hand, in a terminal:

```bash
claude plugin marketplace update agent-team-kit
claude plugin update agent-team@agent-team-kit
```

then run `/reload-plugins` in Claude Code, or open a new session. Your packs,
picks and settings carry over. A window left open on the older version says so
at its next prompt, with a **Reload plugins** button. You can
also enable auto-update for the `agent-team-kit` marketplace in `/plugin` →
Marketplaces.

To uninstall, run `/agent-team rules off` first if you added the rules,
then:

```
/plugin uninstall agent-team@agent-team-kit
/plugin marketplace remove agent-team-kit
```

## 🩺 Troubleshooting

| Problem | Fix |
| --- | --- |
| No pane | Open a new session; `/agent-team` shows it if it was hidden. |
| Two panes | Another copy of agent-team is enabled; keep one in `/plugin`. |
| The GitHub tab says `gh` does not answer | Install GitHub CLI and run `gh auth login`. |
| Claude does not delegate | The team is offered, not required: Claude works directly unless an agent pays off. If it never delegates, check that the rules are in your `CLAUDE.md` (`/agent-team rules`) and that Delegate is on in the Team tab. |

## 🧰 Development

```text
.claude-plugin/marketplace.json   the marketplace /plugin reads: it installs from the dist branch
plugin/agent-team/                the plugin
  hooks/                          register.tsx (events), pane.tsx (UI), state.ts (pure logic),
                                  actions.ts (side effects), i18n.ts (English and Spanish),
                                  drawing.ts, clock.ts, look.ts, usage.ts, jobs.ts, github.ts
  agents/                         the four agents
  tests/                          the test suite
docs/images/                      the README's pictures, drawn by scripts/readme-images/
scripts/build-dist.sh             builds what people install: the committed plugin without tests/ (and evals/)
```

```bash
claude plugin test plugin/agent-team
claude plugin validate plugin/agent-team
claude plugin validate .
```

The pictures come from the plugin's own drawing code, so redraw them when
the drawing changes: `node --import ./scripts/readme-images/register.mjs
scripts/readme-images/draw.mjs` writes the SVG scenes, and
`scripts/readme-images/png.ps1` (Windows, Edge or Chrome) the 1280×640
social preview.

The plugin's own [README](plugin/agent-team/README.md) explains its design
and the engine rules every module must follow. See
[CONTRIBUTING.md](CONTRIBUTING.md) for branches, commits, pull requests and
releases, and [SECURITY.md](SECURITY.md) to report a vulnerability.

## 📄 License

[MIT](LICENSE).
