// Draws the README's pictures with the plugin's own drawing code: each scene is
// a made-up moment of the team, its images (header, Claude and the clock, wires,
// slots) laid out as the pane lays them and saved as one animated SVG.
// Run from the repository's root (Node 22.18 or later):
//   node --import ./scripts/readme-images/register.mjs scripts/readme-images/draw.mjs
// Then `scripts/readme-images/png.ps1` turns the cover into the social preview PNG.

import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const hooks = join(root, 'plugin', 'agent-team', 'hooks')
const load = path => import(new URL(`file:///${join(hooks, path).replace(/\\/g, '/')}`).href)
const { beginLanguage } = await load('i18n.ts')
const { teamDrawing } = await load('drawing.ts')
const { clockLeaf } = await load('clock.ts')

beginLanguage('en')

// A fixed moment, so the pictures do not change from one run to the next. Built
// from local parts, so the clock reads 15:00 in any time zone.
const AT = new Date(2026, 10, 23, 15, 0).getTime()
const MIN = 60 * 1000
const HOUR = 60 * MIN

const idleMain = { status: 'idle', since: 0, calls: 0, log: [], reads: [], hasAskedExplorer: true, openedAt: AT - HOUR }
const workingMain = { ...idleMain, status: 'working', since: AT - 40_000, calls: 7, lastTool: 'Read', lastDetail: 'src/app.ts' }

/** An agent row; `ago` is how long it has run, `endedAgo` how long ago it ended. */
const agent = (id, type, role, description, fields = {}) => ({
  id,
  type,
  role,
  description,
  prompt: '',
  startedAt: AT - (fields.ago ?? 30_000),
  lastActiveAt: AT - 1000,
  calls: 4,
  status: 'running',
  model: role === 'explorer' ? 'claude-haiku-5-5' : role === 'reviewer' ? 'claude-opus-5-5' : 'claude-sonnet-5-5',
  ...(fields.endedAgo === undefined ? {} : { endedAt: AT - fields.endedAgo }),
  ...fields,
})

const team = (main, agents) => ({ agents, shells: [], jobs: [], main, notices: [], seen: [], totals: {} })

const usage = (fiveHour, sevenDay, contextTokens, trail) => ({
  at: AT,
  windows: [
    { kind: 'five_hour', percent: fiveHour, resetsAt: AT + 2 * HOUR + 20 * MIN },
    { kind: 'seven_day', percent: sevenDay, resetsAt: AT + 3 * 24 * HOUR },
  ],
  context: { percent: Math.round((contextTokens / 1_000_000) * 100), tokens: contextTokens, window: 1_000_000 },
  ...(trail === undefined ? {} : { trail }),
})

const questions = ['Keep the old endpoint for one release, or remove it now?', 'Should the migration run inside the deploy?']

// Every effect below starts at AT (an agent starting or ending now), so a scene opens on its first frame and plays through.
const SCENES = {
  // The cover: Claude reading, the explorer just sent off, the implementer at work, the tester just done.
  cover: [
    team(workingMain, [
      agent('a1', 'agent-team:implementer', 'implementer', 'Add the export endpoint', { ago: 95_000 }),
      agent('a2', 'agent-team:tester', 'tester', 'Cover the export endpoint', { ago: 60_000, status: 'done', endedAgo: 0 }),
      agent('a3', 'agent-team:explorer', 'explorer', 'Find every caller of exportCsv', { ago: 0 }),
    ]),
    usage(46, 31, 182_000),
  ],
  // The whole team at work, past every one-shot effect: what the social preview shows.
  working: [
    team(workingMain, [
      agent('w1', 'agent-team:explorer', 'explorer', 'Find every caller of exportCsv', { ago: 20_000 }),
      agent('w2', 'agent-team:implementer', 'implementer', 'Add the export endpoint', { ago: 95_000 }),
      agent('w3', 'agent-team:tester', 'tester', 'Cover the export endpoint', { ago: 45_000 }),
      agent('w4', 'agent-team:reviewer', 'reviewer', 'Review the importer change', { ago: 30_000 }),
    ]),
    usage(46, 31, 182_000),
  ],
  // An agent that stopped to ask: its hand goes up, its slot turns violet with a "?", its pulse runs back to Claude.
  asking: [
    team(idleMain, [
      agent('b1', 'agent-team:explorer', 'explorer', 'Map the billing module', { ago: 50_000, status: 'done', endedAgo: 4 * MIN }),
      agent('b2', 'agent-team:reviewer', 'reviewer', 'Review the export change', { ago: 70_000, status: 'done', endedAgo: 0, questions }),
    ]),
    usage(52, 33, 240_000),
  ],
  // Waiting for the answer a while later: the hand stays up, calm, and the "?" stays.
  hand: [
    team(idleMain, [agent('h1', 'agent-team:reviewer', 'reviewer', 'Review the export change', { ago: 90_000, status: 'done', endedAgo: 9000, questions })]),
    usage(52, 33, 240_000),
  ],
  // Work handed back: confetti and a check over the agents that just finished, Claude sitting down.
  done: [
    team({ ...idleMain, endedAt: AT, endedOk: true }, [
      agent('c1', 'agent-team:implementer', 'implementer', 'Add the export endpoint', { ago: 120_000, status: 'done', endedAgo: 0 }),
      agent('c2', 'agent-team:tester', 'tester', 'Cover the export endpoint', { ago: 80_000, status: 'done', endedAgo: 0 }),
    ]),
    usage(58, 35, 260_000),
  ],
  // Tasks land: Claude and the agents stand up to work, an envelope runs down each wire.
  stand: [
    team({ ...workingMain, since: AT, calls: 0, lastTool: undefined, lastDetail: undefined }, [
      agent('s1', 'agent-team:explorer', 'explorer', 'Find every caller of exportCsv', { ago: 0 }),
      agent('s2', 'agent-team:implementer', 'implementer', 'Add the export endpoint', { ago: 0 }),
    ]),
    usage(40, 29, 150_000),
  ],
  // Messages both ways: an envelope goes down to a new agent, a paper plane comes back up with a report.
  message: [
    team(workingMain, [
      agent('m1', 'agent-team:implementer', 'implementer', 'Add the export endpoint', { ago: 0 }),
      agent('m2', 'agent-team:explorer', 'explorer', 'Find every caller of exportCsv', { ago: 40_000, status: 'done', endedAgo: 0 }),
    ]),
    usage(44, 30, 170_000),
  ],
  // The team at rest: a quiet minute and more, every figure in its still pose, nothing moving.
  rest: [
    team({ ...idleMain, endedAt: AT - 10 * MIN, endedOk: true }, [
      agent('r1', 'agent-team:explorer', 'explorer', 'Map the billing module', { ago: 50_000, status: 'done', endedAgo: 12 * MIN }),
      agent('r2', 'agent-team:implementer', 'implementer', 'Add the export endpoint', { ago: 120_000, status: 'done', endedAgo: 10 * MIN }),
      agent('r3', 'agent-team:tester', 'tester', 'Cover the export endpoint', { ago: 80_000, status: 'done', endedAgo: 10 * MIN }),
      agent('r4', 'agent-team:reviewer', 'reviewer', 'Review the export change', { ago: 70_000, status: 'done', endedAgo: 9 * MIN }),
    ]),
    usage(58, 35, 260_000),
  ],
  // Near the 5-hour limit: the bar turns red and blinks, and the projection says when it fills.
  limits: [
    team(workingMain, [agent('d1', 'agent-team:implementer', 'implementer', 'Refactor the importer', { ago: 200_000 })]),
    usage(96, 71, 610_000, {
      resetsAt: AT + 2 * HOUR + 20 * MIN,
      points: [
        [AT - 90 * MIN, 70],
        [AT - 60 * MIN, 79],
        [AT - 30 * MIN, 88],
        [AT, 96],
      ],
    }),
  ],
}

const PAD = 16
const GAP = 6
const BACKGROUND = '#120f18'

/** A leaf's document placed at (x, y) inside the scene: its own svg element, nested. */
const placed = (leaf, x, y) => leaf.source.replace('<svg ', `<svg x="${x}" y="${y}" `)

/** One scene as one SVG, its images where the pane puts them: header; a spacer, Claude and the clock; the wires; the slots. */
const compose = (squad, usageNow) => {
  const d = teamDrawing(squad, AT, usageNow, true)
  const clock = clockLeaf(AT)
  const width = Math.max(d.header.width, d.wires.width) + 2 * PAD
  const centred = w => (width - w) / 2
  const leadRowW = 3 * d.lead.width
  const parts = []
  let y = PAD
  parts.push(placed(d.header, centred(d.header.width), y))
  y += d.header.height + GAP
  // the spacer is as wide as the clock, so Claude stays centred over the wires
  const leadX = centred(leadRowW) + d.lead.width
  parts.push(placed(d.lead, leadX, y), placed(clock, leadX + d.lead.width, y))
  y += d.lead.height
  parts.push(placed(d.wires, centred(d.wires.width), y))
  y += d.wires.height
  const slotsX = centred(d.slots.length * d.slots[0].width)
  d.slots.forEach((slot, i) => parts.push(placed(slot, slotsX + i * slot.width, y)))
  y += d.slots[0].height + PAD
  const alt = [d.header, d.lead, clock, ...d.slots].map(leaf => leaf.alt).join('. ')

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${y}" width="${width}" height="${y}" role="img" aria-label="${alt.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')}">` +
    `<rect width="${width}" height="${y}" rx="14" fill="${BACKGROUND}"/>${parts.join('')}</svg>\n`
  )
}

const out = join(root, 'docs', 'images')
mkdirSync(out, { recursive: true })
for (const [name, [squad, figures]] of Object.entries(SCENES)) {
  const file = join(out, `${name}.svg`)
  writeFileSync(file, compose(squad, figures))
  console.log(`wrote ${file}`)
}
