import { expect } from 'claude-code/testing'
import { test } from './support'

import type { AgentRow, Pack } from '../types'
import {
  bareReportNote,
  costNote,
  compactNotes,
  contextNote,
  EMPTY,
  hasCommandOutput,
  isBareReport,
  packsFrom,
  PACK_TOOL_SPEC,
  packToolOn,
  roundNote,
  shortAbout,
  skillSearchText,
  teamRowAddressed,
} from '../hooks/state'

const pack = (id: string, name: string, skills: string[] = []): Pack => ({ id, name, skills })
const slots = (...held: Pack[]): (Pack | null)[] => Array.from({ length: 48 }, (_, i) => held[i] ?? null)
/** Every skill the input names counts as installed unless the test gives the session's list. */
const everyNamed = (input: Record<string, unknown>) => [
  { name: 'known', description: '' },
  ...(Array.isArray(input.skills) ? input.skills.filter((n): n is string => typeof n === 'string').map(n => ({ name: n.trim(), description: '' })) : []),
]
const run = (list: (Pack | null)[], input: Record<string, unknown>, installed?: { name: string; description: string }[], id = 'new') =>
  packToolOn(list, input, (installed ?? everyNamed(input)) as never, id)
const row = (over: Partial<AgentRow>): AgentRow =>
  ({ id: 'implementer-1', type: 'agent-team:implementer', role: 'implementer', description: '', prompt: '', startedAt: 0, calls: 0, lastActiveAt: 0, status: 'done', ...over }) as AgentRow

// ------------------------------------------------------------ packsFrom

test('packsFrom turns a non-array, an array of non-objects and an empty id into empty slots', () => {
  for (const junk of [{}, 42, true, null, [1, 'a', null, [], undefined], [{ id: '' }, { id: 7 }, { name: 'x' }]]) {
    const out = packsFrom(junk)
    expect(out).toHaveLength(48)
    expect(out.every(p => p === null)).toBe(true)
  }
})

test('packsFrom reads at most 48 slots and ignores the rest', () => {
  const many = Array.from({ length: 60 }, (_, i) => ({ id: `p${i}`, name: `P${i}`, skills: [] }))
  const out = packsFrom(many)
  expect(out).toHaveLength(48)
  expect(out.at(-1)?.id).toBe('p47')
})

test('packsFrom drops whitespace-only skill names, trims the rest and keeps the slot position', () => {
  const out = packsFrom([null, { id: 'x', name: '   ', skills: ['  ', '\n', ' a\t', 'b'] }])
  expect(out[0]).toBeNull()
  expect(out[1]).toEqual({ id: 'x', name: '', skills: ['a', 'b'] })
})

test('packsFrom keeps the pack when its skills are not a list, as an empty one', () => {
  expect(packsFrom([{ id: 'x', name: 'n', skills: 'a' }])[0]).toEqual({ id: 'x', name: 'n', skills: [] })
  expect(packsFrom([{ id: 'x', skills: ['a'] }])[0]?.name).toBe('')
})

test('packsFrom cuts a long name to 24 characters', () => {
  expect(packsFrom([{ id: 'x', name: 'n'.repeat(40), skills: [] }])[0]?.name).toBe('n'.repeat(24))
})

test('packsFrom does not repeat a skill held twice in one pack', () => {
  expect(packsFrom([{ id: 'x', name: 'n', skills: ['a', 'b', 'a'] }])[0]?.skills).toEqual(['a', 'b'])
})

// ------------------------------------------------------------ packToolOn

test('every action but list and create answers an unknown pack with an error and leaves the list alone', () => {
  const list = slots(pack('a', 'A', ['x']))
  for (const action of ['rename', 'add', 'remove', 'set', 'delete']) {
    const out = run(list, { action, pack: 'ghost', name: 'N', skills: ['x'] })
    expect(out.isError).toBe(true)
    expect(out.text).toBe('No pack "ghost".')
    expect(out.list).toEqual(list)
  }
})

test('a missing or blank pack reference asks for the id or name', () => {
  for (const input of [{ action: 'delete' }, { action: 'delete', pack: '   ' }, { action: 'add', pack: 3, skills: [] }]) {
    expect(run(slots(pack('a', 'A')), input).text).toBe('Name the pack by its id or exact name.')
  }
})

test('an unknown action is refused and names the valid ones', () => {
  const out = run(slots(), { action: 'explode' })
  expect(out.isError).toBe(true)
  expect(out.text).toContain('list, create, rename, add, remove, set, delete')
  expect(run(slots(), {}).isError).toBe(true)
})

test('list says there are no packs, or lists each with its count', () => {
  expect(run(slots(), { action: 'list' })).toMatchObject({ text: 'No skill packs yet.' })
  expect(run(slots(pack('a', 'A'), pack('b', '')), { action: 'list' }).text).toBe(
    'Skill packs (2 of 48); list with pack or group gives their skills, with skills searches skill names:\n- id a, "A" (0)\n- id b, unnamed (0)',
  )
})

test('list with skills names the packs holding any of them, by bare name or a part of the name, any case', () => {
  const list = slots(pack('a', 'A', ['tdd', 'x:y']), pack('b', 'B', ['x:tdd']), pack('c', 'C', ['other']))
  expect(run(list, { action: 'list', skills: [' TDD '] }, []).text).toBe('- pack id a, "A": "tdd"\n- pack id b, "B": "x:tdd"')
  expect(run(list, { action: 'list', skills: ['z:y', 'other'] }, []).text).toBe('- pack id a, "A": "x:y"\n- pack id c, "C": "other"')
  const parts = slots(pack('a', 'A', ['java-unit-testing', 'tdd']), pack('b', 'B', ['vercel:env-vars', 'webapp-testing']))
  expect(run(parts, { action: 'list', skills: ['Test'] }, []).text).toBe('- pack id a, "A": "java-unit-testing"\n- pack id b, "B": "webapp-testing"')
  expect(run(parts, { action: 'list', skills: ['vercel'] }, []).text).toBe('- pack id b, "B": "vercel:env-vars"')
  const none = run(list, { action: 'list', skills: ['nada'] }, [])
  expect(none.text).toBe('Nothing matches nada.')
  expect(none.isError).toBeUndefined()
})

// ------------------------------------------------------------ skillSearchText: any setup, not one person's packs

const choice = (name: string, description: string) => ({ name, description })
const search = (over: Partial<Parameters<typeof skillSearchText>[0]>) =>
  skillSearchText({ asked: [], list: slots(), groups: [], installed: [], off: [], ...over })

test('a skill whose name says nothing is found by its description, with a snippet', () => {
  const text = search({ asked: ['cron'], list: slots(pack('o', 'Ops', ['acme:timers'])), installed: [choice('acme:timers', 'Runs cron jobs and schedules on Acme.')] })
  expect(text).toBe('- pack id o, "Ops": "acme:timers" (Runs cron jobs and schedules on Acme.)')
})

test('a match by name ranks before a match by description only, whatever the slot order', () => {
  const list = slots(pack('b', 'B', ['y:shipper']), pack('a', 'A', ['x:deploy-tool']))
  const text = search({ asked: ['deploy'], list, installed: [choice('y:shipper', 'Deploy apps to servers'), choice('x:deploy-tool', '')] })
  expect(text).toBe('- pack id a, "A": "x:deploy-tool"\n- pack id b, "B": "y:shipper" (Deploy apps to servers)')
})

test('a pack found by its name or about, without accents or case, is named even when no skill matches', () => {
  const list = slots({ ...pack('p', 'Python', ['modern-python']), about: 'Python moderno, tests y depuración' })
  expect(search({ asked: ['DEPURACION'], list })).toBe('Packs whose name or about matches: id p, "Python"')
})

test('a pack matched by its name or about is always named first, even when its skills fall out of the cap', () => {
  const groups = [{ id: 'g', name: 'Craft' }]
  const fired = Array.from({ length: 20 }, (_, i) => `acme:oven-${i}`)
  const list = slots({ ...pack('s', 'Studio', []), about: 'Glaze and kiln notes', groupId: 'g' }, pack('k', 'Kilns', fired))
  const byName = search({ asked: ['kiln'], list, groups, installed: fired.map(n => choice(n, 'Fires the kiln')) })
  expect(byName).toBe('Packs whose name or about matches: id k, "Kilns"; id s, "Studio", group "Craft"\n(20 more in pack "Kilns".)')
  const byAbout = search({ asked: ['glaze'], list, groups, installed: fired.map(n => choice(n, 'Glaze pots')) })
  expect(byAbout.split('\n')[0]).toBe('Packs whose name or about matches: id s, "Studio", group "Craft"')
  expect(byAbout.split('"acme:oven-').length - 1).toBe(15)
  expect(byAbout.endsWith('(5 more in pack "Kilns".)')).toBe(true)
})

test('the words of a sentence are searched one by one, short ones left out, and the best match comes first', () => {
  const list = slots(pack('g', 'Games', ['acme:unity-anim', 'acme:audio']), pack('m', 'Models', ['acme:rig']))
  const installed = [choice('acme:unity-anim', 'Animate characters in Unity'), choice('acme:audio', 'Sound for a game'), choice('acme:rig', 'Rig characters for Unity')]
  const text = search({ asked: ['animate characters in unity'], list, installed })
  expect(text).toBe('- pack id g, "Games": "acme:unity-anim" (Animate characters in Unity)\n- pack id m, "Models": "acme:rig" (Rig characters for Unity)')
})

test('the tool description names the search, and the skills parameter asks for words in English and in the user\'s language', () => {
  expect(PACK_TOOL_SPEC.description).toMatch(/list \{[^}]*skills/)
  expect(PACK_TOOL_SPEC.description.length).toBeLessThan(450)
  const skills = PACK_TOOL_SPEC.inputSchema.properties.skills.description
  expect(skills).toMatch(/English/)
  expect(skills).toMatch(/user's language/)
  expect(skills).toMatch(/abouts[^.;]*user's language|user's language[^.;]*abouts/)
})

test('a word of one or two letters only finds a name it is a whole part of, unless every word is that short', () => {
  const installed = [choice('acme:prices', 'Price lists'), choice('acme:prompts', 'Prompt library'), choice('acme:critic', 'Review a change'), choice('acme:pr', ''), choice('acme:pr-tools', 'Pr helpers')]
  expect(search({ asked: ['pr', 'review'], installed })).toBe('- no pack: "acme:pr", "acme:pr-tools" (Pr helpers), "acme:critic" (Review a change)')
  expect(search({ asked: ['PR'], installed: [choice('acme:pr', ''), choice('acme:critic', 'Review a change')] })).toBe('- no pack: "acme:pr"')
})

test('installed skills in no pack and skills of plugins off here are found too, each line naming its place', () => {
  const text = search({
    asked: ['facial', 'schedules'],
    list: slots(pack('a', 'A', ['acme:body'])),
    installed: [choice('acme:body', 'Body rigs'), choice('acme:faces', 'Facial shape keys for characters'), { ...choice('builtin-x', 'facial'), isBuiltin: true as const }],
    off: [{ id: 'ops@m', name: 'ops', skills: ['ops:cron'], about: { 'ops:cron': 'Schedules jobs' } }],
  })
  expect(text).toBe(
    '- no pack: "acme:faces" (Facial shape keys for characters)\n- off ops@m: "ops:cron" (Schedules jobs)\nOff here: enable asks the person.',
  )
})

test('at most 15 skills found only by their description are named, the rest counted', () => {
  const many = Array.from({ length: 40 }, (_, i) => choice(`acme:part-${i}`, `Widget part ${i}`))
  const text = search({ asked: ['widget'], installed: many })
  expect(text.split('"acme:part-').length - 1).toBe(15)
  expect(text.endsWith('(25 more in no pack.)')).toBe(true)
})

test('at most 15 skills are named, whether found by name or description, the rest counted by place', () => {
  const many = Array.from({ length: 40 }, (_, i) => `acme:widget-${i}`)
  const text = search({ asked: ['widget'], list: slots(pack('w', 'W', many)) })
  expect(text.split('"acme:widget-').length - 1).toBe(15)
  expect(text.endsWith('(25 more in pack "W".)')).toBe(true)
})

test('once five hits have the most words, a hit on fewer is counted, not named, even by its name', () => {
  const weak = Array.from({ length: 40 }, (_, i) => choice(`acme:part-${i}`, `Glaze and kiln part ${i}`))
  const text = search({ asked: ['glaze', 'kiln', 'recipes'], installed: [...weak, choice('acme:recipes-box', '')] })
  expect(text).not.toContain('"acme:recipes-box"')
  expect(text.split('"acme:part-').length - 1).toBe(15)
  expect(text.endsWith('(26 more in no pack.)')).toBe(true)
})

test('the description matches on the most words come alone when there are five or more of them', () => {
  const both = Array.from({ length: 6 }, (_, i) => choice(`acme:job-${i}`, `Cron jobs on Vercel ${i}`))
  const one = [choice('acme:env', 'Vercel env vars'), choice('acme:domains', 'Vercel domains'), choice('acme:tab', 'Cron tab')]
  const text = search({ asked: ['cron', 'vercel'], installed: [...one, ...both] })
  expect(text).toBe(`- no pack: ${both.map(c => `"${c.name}" (${c.description})`).join(', ')}\n(3 more in no pack.)`)
})

test('fewer than five best description matches are topped up with the next best, up to five', () => {
  const skills = ['ops:a', 'ops:b', 'ops:c', 'ops:d', 'ops:e', 'ops:timer']
  const about = { ...Object.fromEntries(skills.map(n => [n, 'Deploys to Vercel'])), 'ops:timer': 'Cron jobs on Vercel' }
  const text = search({ asked: ['cron', 'vercel'], off: [{ id: 'ops@m', name: 'ops', skills, about }] })
  const deploys = ['a', 'b', 'c', 'd'].map(x => `"ops:${x}" (Deploys to Vercel)`).join(', ')
  expect(text).toBe(`- off ops@m: "ops:timer" (Cron jobs on Vercel), ${deploys}\n(1 more in ops@m (off).)\nOff here: enable asks the person.`)
})

test('hits come best first across sections: a skill in no pack matching more words comes before pack skills matching fewer', () => {
  const kilns = ['acme:kiln-a', 'acme:kiln-b', 'acme:kiln-c', 'acme:kiln-d']
  const installed = [choice('acme:kiln-glaze', ''), ...kilns.map(n => choice(n, 'Glaze'))]
  const text = search({ asked: ['kiln', 'glaze'], list: slots(pack('p', 'Pottery', kilns)), installed })
  expect(text).toBe('- no pack: "acme:kiln-glaze"\n- pack id p, "Pottery": "acme:kiln-a" (Glaze), "acme:kiln-b" (Glaze), "acme:kiln-c", "acme:kiln-d"')
})

test('a line takes the place of its best hit and names where it is, so places mix in quality order', () => {
  const off = [{ id: 'clay@m', name: 'clay', skills: ['clay:kiln-glaze-recipes'] }]
  const list = slots(pack('p', 'Pottery', ['acme:kiln-glaze']), pack('q', 'Studio', ['acme:kiln-y']))
  const installed = [choice('acme:kiln-glaze', ''), choice('acme:kiln-y', 'Glaze it'), choice('acme:glaze-kiln', '')]
  const text = search({ asked: ['kiln glaze recipes'], list, off, installed })
  expect(text).toBe(
    '- off clay@m: "clay:kiln-glaze-recipes"\n- pack id p, "Pottery": "acme:kiln-glaze"\n- no pack: "acme:glaze-kiln"\n- pack id q, "Studio": "acme:kiln-y"\n' +
      'Off here: enable asks the person.',
  )
})

test('when the best description matches have several words, the top-up takes only those missing one word at most', () => {
  const ones = Array.from({ length: 4 }, (_, i) => choice(`acme:one-${i}`, `Kiln only ${i}`))
  const text = search({ asked: ['kiln glaze recipes'], installed: [choice('acme:x', 'Kiln glaze recipes'), choice('acme:y', 'Kiln glaze'), ...ones] })
  expect(text).toBe('- no pack: "acme:x" (Kiln glaze recipes), "acme:y" (Kiln glaze)\n(4 more in no pack.)')
})

test('a word some skill name has counts in descriptions only when five or fewer have it; the others are counted', () => {
  const scripted = Array.from({ length: 6 }, (_, i) => choice(`acme:tool-${i}`, `Scripts in Python for tool ${i}`))
  expect(search({ asked: ['python'], installed: [choice('acme:modern-python', ''), ...scripted] })).toBe('- no pack: "acme:modern-python"\n(6 more in no pack.)')
  const few = scripted.slice(0, 2)
  expect(search({ asked: ['python'], installed: [choice('acme:modern-python', ''), ...few] })).toBe(
    '- no pack: "acme:modern-python", "acme:tool-0" (Scripts in Python for tool 0), "acme:tool-1" (Scripts in Python for tool 1)',
  )
  const list = slots({ ...pack('p', 'Python', []), about: 'Python tools' }, { ...pack('q', 'Code', []), about: 'Python and more' })
  expect(search({ asked: ['python'], list, installed: scripted }).split('\n')[0]).toBe('Packs whose name or about matches: id p, "Python"; id q, "Code"')
})

test('a word no name has counts in every description that has it', () => {
  const scripted = Array.from({ length: 6 }, (_, i) => choice(`acme:tool-${i}`, `Scripts in Python for tool ${i}`))
  expect(search({ asked: ['python'], installed: scripted }).split('"acme:tool-').length - 1).toBe(6)
})

test('the three best hits show a piece of their description even when their name matched', () => {
  const kilns = Array.from({ length: 5 }, (_, i) => choice(`acme:kiln-${i}`, `Fires pots, way ${i}`))
  expect(search({ asked: ['kiln'], installed: kilns })).toBe(
    '- no pack: "acme:kiln-0" (Fires pots, way 0), "acme:kiln-1" (Fires pots, way 1), "acme:kiln-2" (Fires pots, way 2), "acme:kiln-3", "acme:kiln-4"',
  )
})

test('fewer than five best hits are topped up to five with hits missing one word at most, by name or description', () => {
  const ones = Array.from({ length: 30 }, (_, i) => `acme:kiln-${i}`)
  const text = search({ asked: ['kiln', 'glaze'], list: slots(pack('s', 'Studio', ['acme:kiln-glaze', ...ones])) })
  expect(text).toBe('- pack id s, "Studio": "acme:kiln-glaze", "acme:kiln-0", "acme:kiln-1", "acme:kiln-2", "acme:kiln-3"\n(26 more in pack "Studio".)')
  const tiers = slots(pack('s', 'Studio', ['acme:kiln-glaze-recipes', 'acme:kiln-glaze', 'acme:kiln-x']))
  expect(search({ asked: ['kiln glaze recipes'], list: tiers })).toBe('- pack id s, "Studio": "acme:kiln-glaze-recipes", "acme:kiln-glaze"\n(1 more in pack "Studio".)')
})

test('the left-out note names each place, most first, four at most', () => {
  const off = [{ id: 'ops@m', name: 'ops', skills: ['ops:vercel-cron', ...Array.from({ length: 20 }, (_, i) => `ops:vercel-${i}`)] }]
  const list = slots(pack('p', 'P', Array.from({ length: 10 }, (_, i) => `acme:vercel-${i}`)))
  expect(search({ asked: ['vercel', 'cron'], list, off }).split('\n').at(-2)).toBe('(26 more: 20 in ops@m (off), 6 in pack "P".)')
  const nine = slots(...'ABCDEFGHI'.split('').map(n => pack(n.toLowerCase(), n, [`acme:${n.toLowerCase()}-kiln`])), pack('z', '', ['acme:kiln-glaze']))
  expect(search({ asked: ['kiln', 'glaze'], list: nine }).split('\n').at(-1)).toBe('(5 more: 1 in pack "E", 1 in pack "F", 1 in pack "G", 1 in pack "H", 1 elsewhere.)')
})

test('at most five packs are named for their name or about, best first, the rest counted', () => {
  const list = slots(pack('k', 'Kilns'), ...'ABCDEF'.split('').map(n => ({ ...pack(n.toLowerCase(), n), about: 'Kiln notes' })))
  expect(search({ asked: ['kiln'], list })).toBe('Packs whose name or about matches: id k, "Kilns"; id a, "A"; id b, "B"; id c, "C"; id d, "D"; 2 more packs')
})

test('a description matches a word only where a word starts: test finds testing and stress-test, not latest', () => {
  const installed = [choice('x:news', 'Shows the latest news'), choice('x:plan', 'Stress-test a plan'), choice('x:qa', 'Testing tools')]
  expect(search({ asked: ['test'], installed })).toBe('- no pack: "x:plan" (Stress-test a plan), "x:qa" (Testing tools)')
})

test('create takes the first free slot, even after a gap, and refuses when all 48 are taken', () => {
  const gap = slots(pack('a', 'A'))
  gap[3] = pack('d', 'D')
  const out = run(gap, { action: 'create', name: 'Fresh' }, [], 'n1')
  expect(out.list[1]).toEqual({ id: 'n1', name: 'Fresh', skills: [] })
  const full = Array.from({ length: 48 }, (_, i) => pack(`p${i}`, `P${i}`))
  const refused = run(full, { action: 'create', name: 'More' })
  expect(refused.isError).toBe(true)
  expect(refused.list).toEqual(full)
})

test('create and rename refuse a name another pack has, after tidying it; renaming to its own name is fine', () => {
  const list = slots(pack('a', 'Web work'), pack('b', 'Other'))
  expect(run(list, { action: 'create', name: '  Web \n work ' }).text).toBe('A pack is already named "Web work".')
  expect(run(list, { action: 'rename', pack: 'b', name: 'Web work' }).text).toBe('A pack is already named "Web work".')
  const same = run(list, { action: 'rename', pack: 'a', name: 'Web work' })
  expect(same.isError).toBeUndefined()
  expect(same.list[0]?.name).toBe('Web work')
})

test('a name is case sensitive: "web work" is not "Web work"', () => {
  expect(run(slots(pack('a', 'Web work')), { action: 'create', name: 'web work' }).isError).toBeUndefined()
})

test('rename with a blank or non-string name asks for a name', () => {
  for (const name of ['', '  ', 5, undefined]) {
    expect(run(slots(pack('a', 'A')), { action: 'rename', pack: 'a', name }).text).toBe('Give the pack a name.')
  }
})

test('rename cuts the name to 24 characters', () => {
  expect(run(slots(pack('a', 'A')), { action: 'rename', pack: 'a', name: 'z'.repeat(30) }).list[0]?.name).toBe('z'.repeat(24))
})

test('add stops at 99 skills and names the ones left out', () => {
  const have = Array.from({ length: 98 }, (_, i) => `s${i}`)
  const out = run(slots(pack('a', 'A', have)), { action: 'add', pack: 'a', skills: ['n1', 'n2', 'n3'] })
  expect(out.list[0]?.skills).toHaveLength(99)
  expect(out.list[0]?.skills.at(-1)).toBe('n1')
  expect(out.text).toContain('Over the 99-skill limit, left out: n2, n3.')
})

test('create and set with more than 99 skills keep the first 99', () => {
  const many = Array.from({ length: 120 }, (_, i) => `s${i}`)
  expect(run(slots(), { action: 'create', name: 'Big', skills: many }).list[0]?.skills).toHaveLength(99)
  const out = run(slots(pack('a', 'A', ['old'])), { action: 'set', pack: 'a', skills: many })
  expect(out.list[0]?.skills).toHaveLength(99)
  expect(out.list[0]?.skills).not.toContain('old')
})

test('add of a skill the pack holds says so and does not repeat it', () => {
  const out = run(slots(pack('a', 'A', ['x'])), { action: 'add', pack: 'a', skills: ['x', 'y'] })
  expect(out.list[0]?.skills).toEqual(['x', 'y'])
  expect(out.text).toContain('Already in the pack: x.')
})

test('set replaces the skills, drops duplicates in the input and trims names', () => {
  const out = run(slots(pack('a', 'A', ['old'])), { action: 'set', pack: 'a', skills: ['x', ' x ', 'y', 'x', '', 4] })
  expect(out.list[0]?.skills).toEqual(['x', 'y'])
  expect(out.isError).toBeUndefined()
})

test('set with an empty list empties the pack', () => {
  expect(run(slots(pack('a', 'A', ['old'])), { action: 'set', pack: 'a', skills: [] }).list[0]?.skills).toEqual([])
})

test('add, remove and set need a list of skills', () => {
  for (const action of ['add', 'remove', 'set']) {
    for (const skills of [undefined, 'x', { 0: 'x' }]) {
      const out = run(slots(pack('a', 'A')), { action, pack: 'a', skills })
      expect(out.isError).toBe(true)
      expect(out.text).toBe('Give the skills as a list of names.')
    }
  }
})

test('remove of skills the pack lacks names them and takes out the rest', () => {
  const out = run(slots(pack('a', 'A', ['x', 'y'])), { action: 'remove', pack: 'a', skills: ['y', 'ghost'] })
  expect(out.list[0]?.skills).toEqual(['x'])
  expect(out.text).toContain('Not in the pack: ghost.')
  const none = run(slots(pack('a', 'A', ['x'])), { action: 'remove', pack: 'a', skills: ['ghost'] })
  expect(none.list[0]?.skills).toEqual(['x'])
})

test('remove still removes a skill the session no longer has', () => {
  const out = run(slots(pack('a', 'A', ['gone'])), { action: 'remove', pack: 'a', skills: ['gone'] }, [{ name: 'other', description: '' }])
  expect(out.list[0]?.skills).toEqual([])
  expect(out.text).not.toContain('Not installed')
})

test('delete by id and by exact name both empty the slot and report the id; the other slots stay', () => {
  const list = slots(pack('a', 'Alpha'), pack('b', 'Beta'))
  const byId = run(list, { action: 'delete', pack: 'b' })
  expect(byId.deleted).toBe('b')
  expect(byId.list[1]).toBeNull()
  expect(byId.list[0]?.id).toBe('a')
  const byName = run(list, { action: 'delete', pack: 'Alpha' })
  expect(byName.deleted).toBe('a')
  expect(byName.list[0]).toBeNull()
  expect(run(list, { action: 'delete', pack: 'alpha' }).isError).toBe(true)
})

test('an id wins over a name that looks like it, and an id never needs a unique name', () => {
  const list = slots(pack('p1', 'Mine'), pack('b', 'p1'))
  expect(run(list, { action: 'delete', pack: 'p1' }).deleted).toBe('p1')
  const dup = slots(pack('a', 'Same'), pack('b', 'Same'))
  expect(run(dup, { action: 'delete', pack: 'Same' }).text).toBe('Several packs are named "Same": use its id.')
  expect(run(dup, { action: 'delete', pack: 'b' }).deleted).toBe('b')
})

test('a name that looks like an id of another pack is found by its name when no id matches', () => {
  expect(run(slots(pack('a', 'b')), { action: 'delete', pack: 'b' }).deleted).toBe('a')
})

test('with the session list unknown, adding skills is refused; with one, the others are left out', () => {
  const open = run(slots(), { action: 'create', name: 'N', skills: ['anything'] }, [])
  expect(open.isError).toBe(true)
  expect(open.text).toContain("The session's skill list could not be read")
  expect(run(slots(pack('a', 'A')), { action: 'add', pack: 'a', skills: ['x'] }, []).isError).toBe(true)
  expect(run(slots(pack('a', 'A')), { action: 'set', pack: 'a', skills: ['x'] }, []).isError).toBe(true)
  // naming no skill needs no list: an empty pack, or one emptied
  expect(run(slots(), { action: 'create', name: 'N' }, []).isError).toBeUndefined()
  expect(run(slots(pack('a', 'A', ['x'])), { action: 'set', pack: 'a', skills: [] }, []).list[0]?.skills).toEqual([])
  const known = run(slots(), { action: 'create', name: 'N', skills: ['anything', 'a'] }, [{ name: 'a', description: '' }])
  expect(known.list[0]?.skills).toEqual(['a'])
  expect(known.text).toContain('Not installed in this session, left out: anything.')
})

test('the pack tool does not change the list it was given', () => {
  const list = slots(pack('a', 'A', ['x']))
  const before = JSON.stringify(list)
  run(list, { action: 'add', pack: 'a', skills: ['y'] })
  run(list, { action: 'delete', pack: 'a' })
  expect(JSON.stringify(list)).toBe(before)
})

// ------------------------------------------------------------ shortAbout

test('shortAbout keeps a text of exactly 120 characters and cuts one of 121', () => {
  const exact = 'word '.repeat(23) + 'abcde'
  expect(exact).toHaveLength(120)
  expect(shortAbout(exact)).toBe(exact)
  const over = shortAbout(`${exact}x`)
  expect(over.endsWith('…')).toBe(true)
  expect(over.length).toBeLessThanOrEqual(120)
})

test('shortAbout cuts a text without spaces at the limit', () => {
  expect(shortAbout('x'.repeat(300))).toBe(`${'x'.repeat(119)}…`)
})

test('shortAbout joins lines, and drops punctuation that would sit before the ellipsis', () => {
  expect(shortAbout('a\n\nb\r\nc')).toBe('a b c')
  const out = shortAbout(`${'word '.repeat(22)}end, and more words follow here`, 30)
  expect(out).not.toMatch(/[\s.,;:]…$/)
  expect(out.endsWith('…')).toBe(true)
})

test('shortAbout of blank text is empty and respects another limit', () => {
  expect(shortAbout('  \n\t ')).toBe('')
  expect(shortAbout('one two three four', 10).length).toBeLessThanOrEqual(10)
})

// ------------------------------------------------------------ command output in reports

test('prose that only mentions tests is not command output', () => {
  for (const text of [
    'I wrote tests for the parser and they pass.',
    'All tests passed, I ran the suite.',
    'Added a test: it covers the edge.',
    'Done. See the failing tests section above.',
    'No errors.',
  ]) {
    expect(hasCommandOutput(text)).toBe(false)
  }
})

test('summary lines count without a fence', () => {
  for (const text of ['Result: 12 passed, 0 failed', 'tests: 5', 'pass=3', '3 errors found', 'process exited with status 1', 'exit code: 0']) {
    expect(hasCommandOutput(text)).toBe(true)
  }
})

test('a tilde fence counts, an empty fence too', () => {
  expect(hasCommandOutput('~~~\nok\n~~~')).toBe(true)
  expect(hasCommandOutput('``` ```')).toBe(true)
})

test('a number inside a word is not a summary count', () => {
  expect(hasCommandOutput('see v2tests and abc3 errors')).toBe(false)
})

test('only a finished implementer or tester report without output is bare', () => {
  const prose = 'All done, tests pass.'
  expect(isBareReport('implementer', 'done', prose)).toBe(true)
  expect(isBareReport('tester', 'done', prose)).toBe(true)
  expect(isBareReport('reviewer', 'done', prose)).toBe(false)
  expect(isBareReport('explorer', 'done', prose)).toBe(false)
  expect(isBareReport('implementer', 'running', prose)).toBe(false)
  expect(isBareReport('implementer', 'done', undefined)).toBe(false)
  expect(isBareReport('implementer', 'done', '  \n ')).toBe(false)
  expect(isBareReport('implementer', 'done', '```\n1 pass\n```')).toBe(false)
})

test('a pasted summary line without a fence is not bare', () => {
  expect(isBareReport('tester', 'done', 'Run: 571 pass, 0 fail')).toBe(false)
})

test('the bare report note names the role and the first eight characters of the id', () => {
  expect(bareReportNote(row({ id: 'implementer-1' }))).toBe('agent-team: implementer implementer-1 reported without command output; ask for it before accepting.')
})

// ------------------------------------------------------------ context, rounds, compaction

test('contextNote is silent below 85, amber from 85, red from 95, and silent when the percent is unknown', () => {
  expect(contextNote(undefined)).toBeUndefined()
  expect(contextNote(0)).toBeUndefined()
  expect(contextNote(84.4)).toBeUndefined()
  expect(contextNote(85)).toContain('(amber)')
  expect(contextNote(94.9)).toContain('(amber)')
  expect(contextNote(95)).toContain('(red)')
  expect(contextNote(100)).toContain('(red)')
  expect(contextNote(130)).toContain('(red)')
})

test('contextNote rounds the percent it shows', () => {
  expect(contextNote(85.4)).toContain('Context at 85%')
  expect(contextNote(94.6)).toContain('Context at 95%')
})

test('compactNotes gives nothing for no loaded skills and no rounds', () => {
  expect(compactNotes(EMPTY)).toEqual([])
  expect(compactNotes({ ...EMPTY, loaded: [] })).toEqual([])
  expect(compactNotes({ ...EMPTY, agents: [row({ rounds: 0 }), row({ id: 'x', rounds: undefined })] })).toEqual([])
})

test('compactNotes leaves out rounds of agents outside the team', () => {
  const other = row({ id: 'other-1', type: 'general-purpose', rounds: 3 })
  expect(compactNotes({ ...EMPTY, agents: [other] })).toEqual([])
})

test('compactNotes lists each team agent in a round, and the loaded skills first', () => {
  const notes = compactNotes({
    ...EMPTY,
    loaded: ['a', 'b'],
    agents: [row({ rounds: 2 }), row({ id: 'tester-1', type: 'agent-team:tester', role: 'tester', rounds: 3 })],
  })
  expect(notes).toHaveLength(3)
  expect(notes[0]).toContain('Skills loaded before compaction: a, b.')
  expect(notes[1]).toBe('agent-team: implementer implementer-1 is on fix round 2 of 3.')
  expect(notes[2]).toContain('tester tester-1 is on fix round 3 of 3.')
})

test('the notes name an agent by its full id, and by its name when it has one', () => {
  const id = 'a9e1df46c0ffee1234567890'
  expect(roundNote(row({ id }))).toContain(`implementer ${id} starts fix round 1`)
  expect(roundNote(row({ id, name: 'builder' }))).toContain(`implementer ${id} (name "builder") starts fix round 1`)
  expect(bareReportNote(row({ id, name: 'builder' }))).toContain(`implementer ${id} (name "builder") reported`)
})

test('the notes carry no name part for an agent with no name or an empty one', () => {
  expect(roundNote(row({ id: 'a1' }))).toContain('implementer a1 starts fix round 1')
  expect(roundNote(row({ id: 'a1', name: '' }))).toContain('implementer a1 starts fix round 1')
  expect(roundNote(row({ id: 'a1', name: '' }))).not.toContain('(name')
  expect(bareReportNote(row({ id: 'a1', name: '' }))).toBe('agent-team: implementer a1 reported without command output; ask for it before accepting.')
})

test('the cost note leaves no stray quotes for an empty description', () => {
  const note = costNote(row({ id: 'a1', role: 'explorer', description: '', tokens: { input: 100_000, output: 150_000, cacheRead: 0, cacheWrite: 0 } }))
  expect(note).toBe('explorer (a1) cost ≈ $3.40 est. at list prices, 0% of it cache reads: give narrower briefs or split the task.')
  expect(note).not.toContain('"')
})

test('the cost note names the task and counts cache reads in the cost', () => {
  const heavy = row({ id: 'a9e1df46c0ffee', role: 'explorer', description: 'Check Noticed lines', tokens: { input: 100_000, output: 150_000, cacheRead: 5_000_000, cacheWrite: 0 } })
  expect(costNote(heavy)).toBe('explorer "Check Noticed lines" (a9e1df46c0ffee) cost ≈ $4.40 est. at list prices, 23% of it cache reads: give narrower briefs or split the task.')
  expect(costNote({ ...heavy, description: '', name: 'scout' })).toContain('explorer (scout) cost ≈ $4.40')
})

test('roundNote counts the next round, from 1 for an agent never woken', () => {
  expect(roundNote(row({}))).toContain('starts fix round 1 of 3')
  expect(roundNote(row({ rounds: 2 }))).toContain('starts fix round 3 of 3')
})

test('teamRowAddressed finds a team agent by id or name and nobody else', () => {
  const agents = [row({ name: 'builder' }), row({ id: 'g-1', type: 'general-purpose', name: 'gp' })]
  expect(teamRowAddressed(agents, 'implementer-1')?.id).toBe('implementer-1')
  expect(teamRowAddressed(agents, 'builder')?.id).toBe('implementer-1')
  expect(teamRowAddressed(agents, 'gp')).toBeUndefined()
  expect(teamRowAddressed(agents, '')).toBeUndefined()
  expect(teamRowAddressed(agents, 7)).toBeUndefined()
})
