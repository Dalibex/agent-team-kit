# Review guide

What a review of this repository looks for, read by the `reviewer` agent and
by anyone reviewing a pull request.

## Severity

- **Blocker** (Important in Code Review): anything that damages what the user
  owns or blocks their work. Always a blocker, however small the diff:
  - writes to the user's `CLAUDE.md` or `settings.json` that lose or corrupt
    their own content;
  - loss or corruption of saved packs, picks or other stored plugin data;
  - a hook that throws, hangs or blocks a session;
  - a pane that freezes, stutters or stops updating.
- **Major / minor**: correctness bugs outside that list, by their impact.
- **Nit**: style and naming. Report at most 5, the ones that matter most.

## What to check

- Every claim carries `path:line`, and a bug shows the input or path that
  triggers it.
- Name the pattern when a problem repeats: one finding with all its
  locations.
- A change to `hooks/rules.ts` or the rules block: the previous shipped block
  must be in `SHIPPED_BEFORE`, and the pinned SHA in
  `tests/safety.test.tsx` must match the new one.
- A change to the shape of saved data (packs, picks, ledger, settings): data
  written by the previous release still loads, and nothing is dropped
  silently.

## What to skip

- CHANGELOG wording.
- Lockfiles and generated files.
- What CI already checks: `claude plugin test` and `claude plugin validate`
  results.
