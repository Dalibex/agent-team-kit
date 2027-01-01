import { expect } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { packAuditText } from '../hooks/state'
import { boot as bootAt, storedPacks, test } from './support'

/** The engine beneath the plugin, the pane opening on the skills tab. */
const boot: typeof bootAt = (on, options = {}) => bootAt(on, { ...options, store: { tab: 'skills', ...options.store } })

/** Calls the model's pack tool as the main session does. */
const packTool = ($: Engine, input: Record<string, unknown>) => $.tool.call({ tool: 'mcp__agent-team__skill_packs', ...input } as never)

/** The text a tool call answered the model with, an error's too. */
const answered = (ran: unknown): string => {
  const r = ran as { text?: string; deny?: string; result?: unknown }

  return r.text ?? r.deny ?? (typeof r.result === 'string' ? r.result : '')
}

const many = Array.from({ length: 13 }, (_, i) => `big-${i}`)

const COMMANDS = [
  ...many.map(name => ({ name, description: 'One of many', source: 'user' })),
  { name: 'tdd', description: 'Test first', source: 'user' },
  { name: 'java-backend-skills:java-build', description: 'Builds Java', source: 'plugin' },
  { name: 'java-backend-skills:java-design', description: 'Designs Java', source: 'plugin' },
  { name: 'lonely', description: 'In no pack', source: 'user' },
  { name: 'urban-guide', description: 'This project only', source: 'project' },
  { name: 'plugin-authoring', description: 'Mods', source: 'builtin' },
  // an MCP server's prompt: listed beside the skills, but no pack can hold a name with spaces
  { name: 'claude.ai Expo:onboarding (MCP)', description: 'Onboarding', source: 'mcp' },
]

test('audit names what to tidy: skills in no pack by plugin, skills in two packs, big packs, packs without an about, skills not installed', async ($, on) => {
  const world = boot(on, {
    store: {
      skillPacks2: [
        { id: 'base', name: 'Base', skills: ['tdd'] },
        { id: 'big', name: 'Big', skills: [...many, 'ghost'], about: 'Everything' },
        { id: 'tests', name: 'Testing', skills: ['tdd', 'java-backend-skills:java-design'], about: 'Tests first' },
      ],
      armedByProject: { '/a': { skills: [], packs: ['big'], at: 2 }, '/b': { skills: [], packs: ['big', 'base'], at: 1 } },
      packZones: { '/a': { big: ['src/**'] } },
    },
  })
  world.commands = COMMANDS as never
  // a skill of this project's own .claude/skills never goes in a pack, so it is not counted as missing one
  world.files['/work/.claude/skills/urban-guide/SKILL.md'] = '---\nname: urban-guide\n---\n'
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  expect(answered(await packTool($, { action: 'audit' }))).toBe(
    [
      "Pack audit: 3 packs, 17 skills installed (built-in ones and this project's own left out).",
      'In no pack (2), by plugin as plugin:name: java-backend-skills: java-build; no plugin: lonely.',
      'In more than one pack (1): "tdd" in "Base", "Testing".',
      'Over 12 skills (1): "Big" (14; picked in 2 projects, zone in 1).',
      'Without an about (1): "Base".',
      'Not installed here (1): "Big": ghost.',
      'Projects that pick each pack / give it a zone: "Base" 1/0, "Big" 2/1, "Testing" 0/0.',
    ].join('\n'),
  )
})

test('audit tells a skill whose plugin is off here from one that is not installed', () => {
  const text = packAuditText({
    list: [{ id: 'art', name: 'Art', skills: ['tdd', 'blender-skills:blender-core', 'ghost'], about: 'Art' }],
    installed: [{ name: 'tdd', description: '' }],
    local: [],
    armed: {},
    zoneBook: {},
    off: [{ id: 'blender-skills@d', name: 'blender-skills', skills: ['blender-skills:blender-core'] }],
  })
  expect(text).toContain('Not installed here (1): "Art": ghost.')
  expect(text).toContain('Installed but off in this project, so keep them (1): "Art": blender-skills:blender-core.')
})

test('audit of tidy packs says there is nothing to tidy', async ($, on) => {
  const world = boot(on, { store: { skillPacks2: [{ id: 'base', name: 'Base', skills: ['tdd'], about: 'Basics' }] } })
  world.commands = [{ name: 'tdd', description: 'Test first', source: 'user' }] as never
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  expect(answered(await packTool($, { action: 'audit' }))).toBe(
    "Pack audit: 1 pack, 1 skill installed (built-in ones and this project's own left out).\nNothing to tidy: every skill is in one pack, no pack is over 12 skills and each has an about.\nProjects that pick each pack / give it a zone: \"Base\" 0/0.",
  )
})

test('audit changes nothing in the store', async ($, on) => {
  const store = { skillPacks2: [{ id: 'base', name: 'Base', skills: ['tdd'] }], armedByProject: { '/a': { skills: [], packs: ['base'], at: 1 } } }
  const world = boot(on, { store: structuredClone(store) })
  world.commands = [{ name: 'tdd', description: 'Test first', source: 'user' }] as never
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  const before = structuredClone(world.stored)
  await packTool($, { action: 'audit' })
  expect(world.stored).toEqual(before)
  expect(storedPacks(world)[0]).toEqual(store.skillPacks2[0])
})
