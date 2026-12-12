// The drawing: the team as vector figures, Claude over its agents, under a header with the title, the usage gauges and the clock's tile.

import type { AgentRow, AgentStatus, Role, Team, Usage } from '../types'
import { clockParts } from './clock'
import { t } from './i18n'
import { contextLevelOf, levelOf, percentText, projectionOf, resetClock, roundTokens, windowName } from './usage'
import { ASK, BRAND, branding, CARD, CONTEXT_COLOR, EASE, EASE_OUT, esc, INK, LEVEL_COLOR, LOOK, neonTint, neonWord, pixelWord, roleName, SOFT, spline, starfield, statusText, WARN, wordWidth } from './look'
import { AFTERGLOW_MS, apiErrorAtOf, attrOf, familyOf, FRAME_HOLD_MS, isAlive, isAsking, isLoop, isRestingAt, isShellRunning, MAIN_END_MS, PULSE_MS, SHELL_DONE_MS, SETTLE_MS, SHELL_MS, SMIL_TAG, liveStretchOf, toolKindOf } from './state'
import type { ToolKind } from './state'

// ---------------------------------------------------------------- figures

/** What an agent's figure shows: one pose per state. */
export type Pose = 'working' | 'idle' | 'asking' | 'done'

/** The figures' fixed colours: ink, the eyes' white, the yellow light, wood, steel, paper, the tester's liquid, the dark gear. */
const K = INK
const W = '#f4f1ff'
const Y = '#ffd166'
const O = '#f4b740'
const G = '#d6dde8'
const N = '#b07a45'
const P = '#e9e6f5'
const M = '#9a96b5'
const T = '#7cf29a'
const V = '#2b2440'

/** A role's shade and light, beside its body colour (LOOK). */
const TONES: Record<Role, { D: string; L: string }> = {
  main: { D: '#c4552b', L: '#ffd2bd' },
  explorer: { D: '#178f7b', L: '#b4fff2' },
  implementer: { D: '#34589e', L: '#b3cbff' },
  tester: { D: '#a9437a', L: '#ffc2e1' },
  reviewer: { D: '#7546ad', L: '#ead6ff' },
  other: { D: '#5e8a3f', L: '#d4f0bf' },
}

// The shapes, in a figure's own 64-unit box: x to the right, y down, the feet near 57.
const op = (a: number): string => (a < 1 ? ` opacity="${a}"` : '')
const rr = (x: number, y: number, w: number, h: number, r: number, fill: string, a = 1): string =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"${op(a)}/>`
const dot = (cx: number, cy: number, r: number, fill: string, a = 1): string => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"${op(a)}/>`
const ring = (cx: number, cy: number, r: number, w: number, stroke: string): string =>
  `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${stroke}" stroke-width="${w}"/>`
const poly = (pts: readonly (readonly [number, number])[], fill: string): string => `<polygon points="${pts.map(([x, y]) => `${x},${y}`).join(' ')}" fill="${fill}"/>`
const stroke = (d: string, color: string, w: number, a = 1): string =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round"${op(a)}/>`
const seg = (x1: number, y1: number, x2: number, y2: number, w: number, color: string): string =>
  `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="${w}" stroke-linecap="round"/>`
/** A coat or a vest: the body's lower part from `from` down, clipped to the body's outline. */
const band = (id: string, x: number, y: number, w: number, h: number, r: number, from: number, fill: string): string =>
  `<clipPath id="${id}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/></clipPath>` +
  `<rect x="${x}" y="${from}" width="${w}" height="${y + h - from}" fill="${fill}" clip-path="url(#${id})"/>`
/** Two short legs with their feet. */
const legs = (B: string, D: string, xs: readonly number[], y = 49, h = 7, w = 4): string =>
  xs.map(x => rr(x, y, w, h, 1.5, B)).join('') + xs.map(x => rr(x - 2.5, y + h - 2, w + 5, 4, 2, D)).join('')
/** An arm held out to the right, its hand round. */
const arm = (B: string, x: number, y: number, hx: number, hy: number): string => rr(x, y, hx - x + 1, 5, 2.5, B) + dot(hx, hy, 3.2, B)
/** Eyelids half down over two eyes: drowsy, at rest. */
const halfLids = (B: string, eyes: readonly Eye[]): string => eyes.map(([x, y, w, h, r]) => rr(x, y, w, Number((h * 0.55).toFixed(2)), r, B)).join('')

/** An eye's white: x, y, width, height and corner radius. */
type Eye = readonly [number, number, number, number, number]

// ---------------------------------------------------------------- motion

/**
 * How a figure is drawn: still, its pose alone, or moving, busy at work or
 * calm. Moving adds SMIL to the still markup and a few pieces only motion has
 * (sparks, bubbles, notes, a firefly): strip both and the still pose is left.
 * Only transform and opacity move, so nothing is laid out or filtered again.
 */
type Mo = { on: boolean; busy: boolean }
const STILL: Mo = { on: false, busy: false }

const num = (n: number): number => Number(n.toFixed(3))
type Moved = 'opacity' | 'translate' | 'rotate' | 'scale'
const opening = (what: Moved): string =>
  what === 'opacity' ? '<animate attributeName="opacity"' : `<animateTransform attributeName="transform" type="${what}"`

/** A loop: an opacity or a transform eased between its keyframes, repeating while the figure is in its state. */
const loop = (what: Moved, values: readonly (string | number)[], dur: number, times?: readonly number[], curve = EASE): string =>
  `${opening(what)} values="${values.join(';')}" ${spline(values.length, curve, times)} dur="${num(dur)}s" repeatCount="indefinite"/>`

/**
 * A one-shot's begin, `begin` (0 or less) being how far into it its leaf was
 * drawn: a finished one is held a millisecond before its end, so it shows its
 * frozen end instead of ending before the image's timeline starts.
 */
const held = (begin: number, total: number): number => num(Math.max(begin, 0.001 - total))

/**
 * The seconds every one-shot that starts with a change waits on its first
 * value before it plays: the frame hold, while the last frame still covers the
 * new one (whose timeline starts as it loads), so it plays in sight.
 */
const HOLD_S = FRAME_HOLD_MS / 1000

/** A one-shot's keyframes with `delay` seconds held on its first value before them: its values, key times and whole length. */
const delayed = (
  values: readonly (string | number)[],
  dur: number,
  delay: number,
  times?: readonly number[],
): { values: (string | number)[]; times: number[]; total: number } => {
  const at = times ?? values.map((_, i) => i / (values.length - 1))
  const total = delay + dur

  return delay > 0
    ? { values: [...values.slice(0, 1), ...values], times: [0, ...at.map(x => (delay + x * dur) / total)], total }
    : { values: [...values], times: [...at], total }
}

/**
 * A one-shot: played once from the leaf's start, `delay` seconds held on its
 * first value, then frozen on its last. `begin` (0 or less) is how far into it
 * the leaf was drawn, so a redraw resumes it instead of playing it again.
 */
const shot = (what: Moved, values: readonly (string | number)[], dur: number, delay: number, begin: number, times?: readonly number[], curve = EASE): string => {
  const d = delayed(values, dur, delay, times)

  return `${opening(what)} values="${d.values.join(';')}" ${spline(d.values.length, curve, d.times)} dur="${num(d.total)}s" begin="${held(begin, d.total)}s" fill="freeze"/>`
}

/**
 * Loops phase-locked to the moment their state began, `elapsed` seconds before
 * the image is drawn: each begins that far into its lap, so a redraw at any
 * moment carries every loop on from where it was instead of restarting it.
 */
export const phased = (markup: string, elapsed: number): string =>
  elapsed <= 0
    ? markup
    : markup.replace(SMIL_TAG, (tag, name: string, attrs: string) => {
        if (!isLoop(attrs)) return tag
        const dur = Number.parseFloat(attrOf(attrs, 'dur') ?? '')
        if (!(dur > 0)) return tag
        const from = Number.parseFloat(attrOf(attrs, 'begin') ?? '0')
        const into = (((elapsed - from) % dur) + dur) % dur

        return `<${name}${attrs.replace(/\sbegin="[^"]*"/, '')} begin="${-num(into)}s"/>`
      })

/** SMIL, only while the figure moves. */
const sm = (m: Mo, smil: string): string => (m.on ? smil : '')
/** A piece only motion has: no still pose draws it. */
const fx = (m: Mo, piece: string): string => (m.on ? `<g class="fx">${piece}</g>` : '')
/** Shapes that move together; still, a plain group. */
const part = (m: Mo, inner: string, ...smil: string[]): string => `<g>${inner}${m.on ? smil.join('') : ''}</g>`
/** Shapes that scale about (x, y). */
const around = (m: Mo, x: number, y: number, inner: string, smil: string): string =>
  `<g transform="translate(${x} ${y})"><g>${sm(m, smil)}<g transform="translate(${-x} ${-y})">${inner}</g></g></g>`
/** Lids that blink shut now and then over open eyes: motion only, a still figure's eyes stay open. */
const blink = (m: Mo, B: string, eyes: readonly Eye[], dur: number): string =>
  fx(m, around(m, 0, eyes[0]?.[1] ?? 0, eyes.map(([x, y, w, h, r]) => rr(x, y, w, h, r, B)).join(''), loop('scale', ['1 0', '1 0', '1 1', '1 0'], dur, [0, 0.9, 0.95, 1])))
/** Half-shut lids that drop all the way now and then: drowsy. */
const drowse = (m: Mo, B: string, eyes: readonly Eye[], dur = 5): string =>
  around(m, 0, eyes[0]?.[1] ?? 0, halfLids(B, eyes), loop('scale', ['1 1', '1 1', '1 1.82', '1 1'], dur, [0, 0.86, 0.92, 1]))
/** A glance left and right: the pupils' loop. */
const glance = (dx: number, dur: number): string => loop('translate', ['0 0', `${dx} 0`, '0 0', `${-dx} 0`, '0 0'], dur)

/**
 * Claude's hard hat, worn in place of its antenna while it edits files itself:
 * a ribbed dome pulled down over the headset, a brim all round with its shadow
 * underneath, tipped a little to one side.
 */
const hardHat =
  '<g transform="rotate(-5 30 16)">' +
  `<path d="M 11 16 C 11 4 18 0.5 30 0.5 C 42 0.5 49 4 49 16 Z" fill="${Y}"/>` +
  stroke('M 20 15.5 C 20 8 23 3.5 27 2', O, 1.4) +
  stroke('M 40 15.5 C 40 8 37 3.5 33 2', O, 1.4) +
  rr(27, 0.6, 6, 15.4, 3, O) +
  stroke('M 15.5 11 C 16.5 6.5 19.5 4 23.5 3.2', '#ffffff', 1.6, 0.5) +
  seg(8.5, 19.2, 51.5, 19.2, 1.2, '#000000') +
  rr(6, 14.5, 48, 4.6, 2.3, O) +
  '</g>'
/** The tongue poking out of the corner of its smile, the smile's line drawn over its root: concentration. */
const tongue = `<path d="M 29.8 34.6 Q 29.4 39.8 31.7 39.8 Q 34 39.8 33.5 34.2 Z" fill="#ff6b9a"/>` + seg(31.7, 35.6, 31.7, 38.2, 0.8, '#d94f7d')
/** The tongue's little wag while it builds, about its root. */
const tongueWag = (busy: boolean): string => loop('rotate', ['0 31.7 34.5', '-8 31.7 34.5', '0 31.7 34.5', '6 31.7 34.5', '0 31.7 34.5'], busy ? 1.1 : 2.4)

/**
 * Standing, eyes open, its tool raised: a role at work. Moving, its working
 * loop: a blink, and the tool at work (Claude's waves, light and waving arm,
 * the lantern's sway, the hammer and its sparks, the tube's bubbles, the
 * reviewer's reading eyes, scan line and glint); calmer while it only waits
 * (`busy` false, when it asks).
 */
const standing = (role: Role, m: Mo = STILL, isBuilding = false): string => {
  const B = LOOK[role].color
  const { D, L } = TONES[role]
  // the calm loops run about twice as slow
  const f = m.busy ? 1 : 2.2
  switch (role) {
    case 'main':
      // antenna signal waves, four legs, an arm up and one at the side, a headset with its mic, a smile
      return (
        (isBuilding
          ? ''
          : part(
          m,
          stroke('M 23 6.5 Q 20 3 23 -0.5', Y, 1.4, 0.8) +
            stroke('M 37 6.5 Q 40 3 37 -0.5', Y, 1.4, 0.8) +
            stroke('M 19 2 Q 14 3.5 19 9', Y, 1.2, 0.45) +
            stroke('M 41 2 Q 46 3.5 41 9', Y, 1.2, 0.45),
          loop('opacity', [1, 0.15, 1], m.busy ? 0.9 : 2.4, undefined, SOFT),
        )) +
        [13, 21, 35, 43].map(x => rr(x, 42, 4.5, 10, 2, B)).join('') +
        rr(47, 29, 10, 7, 3.5, B) +
        part(m, seg(12, 29, 4, 17, 6.5, B) + dot(4, 15.5, 3.8, B), loop('rotate', ['0 12 29', '-20 12 29', '6 12 29', '-20 12 29', '0 12 29'], 1.4 * f)) +
        rr(9, 12, 42, 33, 11, B) +
        rr(13, 15, 34, 4, 2, L, 0.35) +
        stroke('M 10 19 Q 30 1 50 19', V, 2.4) +
        (isBuilding
          ? hardHat
          : seg(30, 13, 30, 5, 2.6, '#f3a56b') + part(m, dot(30, 3.5, 3.2, Y), loop('opacity', [1, 0.3, 1], m.busy ? 0.5 : 1.6, undefined, SOFT))) +
        rr(46.5, 17, 6, 10, 3, V) +
        stroke('M 49 26 Q 48 35 37 36.5', V, 1.6) +
        dot(36, 36.6, 2, V) +
        rr(17, 19, 10, 11, 5, W) +
        rr(31, 19, 10, 11, 5, W) +
        part(m, dot(22.5, 25, 2.7, K) + dot(36.5, 25, 2.7, K) + dot(23.4, 24, 0.9, W) + dot(37.4, 24, 0.9, W), glance(1.2, m.busy ? 2 : 5)) +
        blink(m, B, [[17, 19, 10, 11, 5], [31, 19, 10, 11, 5]], 4.2) +
        seg(18, 16.5, 25, 15.5, 1.6, D) +
        seg(33, 15.5, 40, 16.5, 1.6, D) +
        (isBuilding ? part(m, tongue, tongueWag(m.busy)) : '') +
        stroke('M 24.5 33 Q 29 37 33.5 33', K, 1.7) +
        dot(16, 32, 2.8, '#ff4fa3', 0.3) +
        dot(42, 32, 2.8, '#ff4fa3', 0.3)
      )
    case 'explorer': {
      // antennae, a satchel on its belt, and a lantern held out with its beam, swaying from the hand
      const sway = loop('rotate', ['0 55 36', '8 55 36', '0 55 36', '-8 55 36', '0 55 36'], 1.8 * f)

      return (
        seg(21, 12, 16, 3, 2.8, B) +
        seg(39, 12, 44, 3, 2.8, B) +
        dot(16, 3, 2.6, L) +
        dot(44, 3, 2.6, L) +
        legs(B, D, [20, 36]) +
        rr(12, 10, 36, 40, 15, B) +
        rr(19, 20, 10, 11, 5, W) +
        rr(32, 20, 10, 11, 5, W) +
        part(m, dot(25.5, 26.5, 2.6, K) + dot(38.5, 26.5, 2.6, K), glance(1.4, m.busy ? 2.24 : 3.2)) +
        blink(m, B, [[19, 20, 10, 11, 5], [32, 20, 10, 11, 5]], 4.2) +
        rr(11, 37, 38, 6, 3, D) +
        rr(13, 40, 6, 11, 2.5, D) +
        part(m, poly([[57.5, 44.5], [78, 36], [78, 53]], 'url(#dx-beam)'), sway) +
        arm(B, 44, 31, 55, 33.5) +
        part(m, seg(55, 36, 55, 39, 1.4, G) + rr(51, 39, 9, 11, 2, G) + rr(53, 41, 5, 7, 1.5, Y), sway)
      )
    }
    case 'implementer': {
      // a hard hat, a tool belt, and a hammer raised back that strikes, sparks flying where it lands
      const strike = 0.6 * (m.busy ? 1 : 2.3)

      return (
        legs(B, D, [18, 36], 49, 7, 6) +
        rr(12, 13, 36, 37, 10, B) +
        rr(14, 4, 32, 12, 6, Y) +
        rr(9, 13, 42, 4, 2, O) +
        rr(20, 24, 8, 7, 2.5, W) +
        rr(32, 24, 8, 7, 2.5, W) +
        dot(25, 28, 2.4, K) +
        dot(37, 28, 2.4, K) +
        blink(m, B, [[20, 24, 8, 7, 2.5], [32, 24, 8, 7, 2.5]], 4.2) +
        seg(20, 22, 27, 23, 1.6, D) +
        seg(33, 23, 40, 22, 1.6, D) +
        rr(12, 40, 36, 5, 1, N) +
        rr(28, 40, 4, 5, 1, Y) +
        rr(16, 41, 6, 3, 1, G) +
        `<g transform="rotate(-25 54.5 33)">${rr(53, 15, 3, 20, 1, N)}${rr(47.5, 10, 14, 7, 1.5, G)}` +
        sm(m, loop('rotate', ['-25 54.5 33', '60 54.5 33', '-25 54.5 33'], strike, [0, 0.3, 1])) +
        '</g>' +
        fx(
          m,
          `<g opacity="0">${[[71, 23], [73, 27], [69, 28]].map(([x, y]) => rr(x ?? 0, y ?? 0, 1.6, 1.6, 0, Y)).join('')}` +
            `${loop('opacity', [0, 0, 1, 0, 0], strike, [0, 0.27, 0.32, 0.55, 1], SOFT)}</g>`,
        ) +
        arm(B, 44, 31, 54.5, 33)
      )
    }
    case 'tester':
      // a lab coat, goggles up on its head, and a test tube held up, its liquid sloshing and bubbling
      return (
        legs(B, D, [21, 35]) +
        rr(12, 9, 36, 41, 16, B) +
        band('dx-coat', 12, 9, 36, 41, 16, 37, W) +
        poly([[25, 37], [35, 37], [30, 42.5]], B) +
        seg(30, 43, 30, 49.5, 1.1, M) +
        rr(16, 42, 6, 4, 1, M) +
        dot(30, 45.5, 0.9, M) +
        rr(12, 14, 36, 3, 1.5, V) +
        dot(24, 15.5, 5, '#7ad7f0') +
        dot(36, 15.5, 5, '#7ad7f0') +
        ring(24, 15.5, 5, 1.6, G) +
        ring(36, 15.5, 5, 1.6, G) +
        rr(19, 23, 10, 10, 5, W) +
        rr(31, 23, 10, 10, 5, W) +
        part(m, dot(25, 28.5, 2.5, K) + dot(37, 28.5, 2.5, K), loop('translate', ['0 0', '1.2 -0.6', '0 0'], 2.6 * f)) +
        blink(m, B, [[19, 23, 10, 10, 5], [31, 23, 10, 10, 5]], 4.2) +
        rr(55, 17, 7, 19, 3.5, V) +
        part(m, rr(56, 26, 5, 9, 2.5, T), loop('translate', ['0 0', '0 0.8', '0 0'], 0.8 * f)) +
        part(
          m,
          dot(58.5, 13, 1.6, T) + dot(57, 9, 1.1, T),
          loop('translate', ['0 0', '0 -5', '0 -5', '0 0'], 1.1 * f, [0, 0.8, 0.85, 1]),
          loop('opacity', [1, 0, 0, 1], 1.1 * f, [0, 0.8, 0.9, 1], SOFT),
        ) +
        arm(B, 44, 31, 55, 33)
      )
    case 'reviewer':
      // a vest and a bow tie, round glasses, and a clipboard: its eyes read down the page as a line scans it, a glint on the glasses
      return (
        legs(B, D, [21, 35], 50, 6) +
        rr(12, 7, 36, 44, 15, B) +
        band('dx-vest', 12, 7, 36, 44, 15, 36, D) +
        poly([[25, 36], [35, 36], [30, 42]], B) +
        dot(30, 45, 1.1, L) +
        dot(30, 48.5, 1.1, L) +
        poly([[25, 35], [30, 38], [25, 41]], Y) +
        poly([[35, 35], [30, 38], [35, 41]], Y) +
        dot(30, 38, 1.4, O) +
        dot(24, 24, 5.6, W, 0.18) +
        dot(37, 24, 5.6, W, 0.18) +
        // the pupils under the lids, both inside the rings
        part(m, dot(24, 25, 2.2, K) + dot(37, 25, 2.2, K), loop('translate', ['0 0', '1.6 0.6', '1.6 1.6', '0 0'], 2.2 * f)) +
        blink(m, B, [[18.4, 18.4, 11.2, 11.2, 5.6], [31.4, 18.4, 11.2, 11.2, 5.6]], 3.4) +
        ring(24, 24, 5.6, 1.8, W) +
        ring(37, 24, 5.6, 1.8, W) +
        seg(29.6, 24, 31.4, 24, 1.5, W) +
        fx(m, `<rect x="20.5" y="20" width="1.6" height="1.6" fill="#ffffff" opacity="0">${loop('opacity', [0, 0, 1, 0], 2.6, [0, 0.8, 0.86, 1], SOFT)}</rect>`) +
        seg(19, 16, 27, 15, 1.6, D) +
        seg(34, 15, 42, 16, 1.6, D) +
        rr(51, 24, 13, 18, 1.5, N) +
        rr(53, 27, 9, 13, 0.5, P) +
        [30, 33, 36].map(y => rr(54.5, y, 6, 0.9, 0.4, M)).join('') +
        // the scan line fades in at the top of the sheet and out at its foot, so it is gone when the lap starts again
        fx(
          m,
          `<g opacity="0">${rr(53, 27.5, 9, 1.6, 0, B, 0.6)}${loop('translate', ['0 0', '0 10.5'], 1.2 * f)}` +
            `${loop('opacity', [0, 1, 1, 0], 1.2 * f, [0, 0.15, 0.85, 1], SOFT)}</g>`,
        ) +
        rr(55, 22.5, 5, 3, 1, G) +
        arm(B, 44, 31, 52, 33)
      )
    case 'other':
      return (
        legs(B, D, [20, 36]) +
        rr(12, 10, 36, 40, 15, B) +
        rr(19, 20, 10, 11, 5, W) +
        rr(32, 20, 10, 11, 5, W) +
        dot(24.5, 26.5, 2.6, K) +
        dot(37.5, 26.5, 2.6, K) +
        blink(m, B, [[19, 20, 10, 11, 5], [32, 20, 10, 11, 5]], 4.2) +
        arm(B, 44, 31, 54, 33)
      )
  }
}

/**
 * Seated with its prop, eyes half shut: a role at rest. Moving, its idle
 * scene, unlike its work: Claude sways to its music, notes rising; the
 * explorer's eyes follow a firefly round its lantern; the implementer eats
 * its sandwich, crumbs falling; the tester blows soap bubbles; the reviewer
 * reads, a page turning now and then, its tea steaming.
 */
const seated = (role: Role, m: Mo = STILL): string => {
  const B = LOOK[role].color
  const { D, L } = TONES[role]
  switch (role) {
    case 'main': {
      // the headset on both ears, eyes closed and smiling, a note in the air
      const note = (glyph: string, opacity: number): string =>
        `<text x="56" y="10" font-size="9" fill="${Y}" opacity="${opacity}" font-family="Segoe UI Symbol, sans-serif">${glyph}</text>`
      // a note drifts up and away, fades, and comes back faded in where it was; a second one, unseen as the lap
      // starts (so the still pose has none), fades in and rises half a lap later
      const drift =
        loop('translate', ['0 0', '5 -9', '5 -9', '0 0', '0 0'], 2.8, [0, 0.6, 0.65, 0.7, 1]) +
        loop('opacity', [1, 0, 0, 1, 1], 2.8, [0, 0.6, 0.72, 0.85, 1], SOFT)
      const later =
        loop('translate', ['0 0', '0 0', '5 -9', '5 -9'], 2.8, [0, 0.45, 0.95, 1]) + loop('opacity', [0, 0, 1, 0, 0], 2.8, [0, 0.3, 0.45, 0.95, 1], SOFT)

      return (
        part(
          m,
          [13, 21, 35, 43].map(x => rr(x, 42, 4.5, 10, 2, B)).join('') +
            rr(3, 29, 10, 7, 3.5, B) +
            rr(47, 29, 10, 7, 3.5, B) +
            rr(9, 12, 42, 33, 11, B) +
            rr(13, 15, 34, 4, 2, L, 0.35) +
            stroke('M 10 19 Q 30 1 50 19', V, 2.4) +
            seg(30, 13, 30, 5, 2.6, '#f3a56b') +
            dot(30, 3.5, 3.2, '#e0b85a') +
            rr(46.5, 17, 6, 10, 3, V) +
            rr(7.5, 17, 6, 10, 3, V) +
            stroke('M 18 26 Q 22.5 21 27 26', K, 1.9) +
            stroke('M 32 26 Q 36.5 21 41 26', K, 1.9) +
            stroke('M 24 32 Q 29.5 38 35 32', K, 1.8) +
            dot(16, 31, 3, '#ff4fa3', 0.4) +
            dot(43, 31, 3, '#ff4fa3', 0.4),
          loop('rotate', ['0 30 52', '-4 30 52', '0 30 52', '4 30 52', '0 30 52'], 3.2),
        ) +
        part(m, note('♪', 0.8), drift) +
        fx(m, `<g opacity="0">${note('♫', 0.8)}${later}</g>`)
      )
    }
    case 'explorer':
      // sitting by its lantern, its eyes following a firefly that circles it
      return (
        part(m, dot(55, 51, 12, 'url(#dx-lamp)'), loop('opacity', [1, 0.7, 1, 0.85, 1], 1.4, undefined, SOFT)) +
        part(
          m,
          seg(21, 18, 16, 9, 2.8, B) + seg(39, 18, 44, 9, 2.8, B) + dot(16, 9, 2.6, L) + dot(44, 9, 2.6, L),
          loop('rotate', ['0 30 18', '-4 30 18', '0 30 18', '4 30 18', '0 30 18'], 5),
        ) +
        seg(55, 46, 55, 43, 1.4, G) +
        rr(50.5, 46, 9, 11, 2, G) +
        rr(52.5, 48, 5, 7, 1.5, Y) +
        rr(14, 52, 11, 5, 2.5, D) +
        rr(35, 52, 11, 5, 2.5, D) +
        rr(12, 16, 36, 38, 15, B) +
        rr(19, 26, 10, 11, 5, W) +
        rr(32, 26, 10, 11, 5, W) +
        rr(11, 43, 38, 6, 3, D) +
        rr(13, 46, 6, 8, 2.5, D) +
        rr(43, 39, 8, 5, 2.5, B) +
        rr(9, 39, 8, 5, 2.5, B) +
        part(m, dot(24.5, 30.5, 2.6, K) + dot(37.5, 30.5, 2.6, K), loop('translate', ['0 0', '2 0.5', '0 1', '-2 0.5', '0 0'], 5)) +
        drowse(m, B, [[19, 26, 10, 11, 5], [32, 26, 10, 11, 5]]) +
        part(
          m,
          dot(30, 4, 3.5, Y, 0.25) + dot(30, 4, 1.3, '#fff6c8'),
          // a lap round the lantern and back over the head, through eased waypoints
          loop('translate', ['0 0', '20 -4', '24 10', '8 18', '-14 16', '-20 6', '0 0'], 5, undefined, SOFT),
          loop('opacity', [1, 0.5, 1], 0.7, undefined, SOFT),
        )
      )
    case 'implementer':
      // on its toolbox, a sandwich in hand: it takes a bite, chews, and crumbs fall
      return (
        rr(13, 45, 34, 12, 1.5, '#d9534f') +
        rr(13, 45, 34, 3, 1, '#b8403c') +
        rr(25, 42, 10, 3, 1, '#8a2a27') +
        rr(28, 49, 4, 3, 0.8, G) +
        rr(12, 10, 36, 36, 10, B) +
        rr(14, 1, 32, 12, 6, Y) +
        rr(9, 10, 42, 4, 2, O) +
        rr(20, 20, 8, 7, 2.5, W) +
        rr(32, 20, 8, 7, 2.5, W) +
        dot(25.5, 23.5, 2.4, K) +
        dot(37.5, 23.5, 2.4, K) +
        seg(20, 17.5, 27, 17, 1.5, D) +
        seg(33, 17, 40, 17.5, 1.5, D) +
        rr(12, 36, 36, 5, 1, N) +
        rr(28, 36, 4, 5, 1, Y) +
        rr(18, 46, 6, 8, 2, B) +
        rr(36, 46, 6, 8, 2, B) +
        rr(16.5, 52, 9, 4, 2, D) +
        rr(34.5, 52, 9, 4, 2, D) +
        rr(9, 30, 7, 5, 2.5, B) +
        around(m, 30, 31.3, rr(26, 30, 8, 2.6, 1.3, K), loop('scale', ['1 1', '1 0.4', '1 1', '1 0.4', '1 1'], 1.2)) +
        part(
          m,
          rr(43, 29, 8, 5, 2.5, B) +
            rr(48, 26, 12, 3, 1.5, '#e8b96a') +
            rr(48, 29, 12, 1.6, 0.6, '#7cc35a') +
            rr(48, 30.6, 12, 1.5, 0.6, '#e05a4f') +
            rr(48, 32, 12, 3, 1.5, '#e8b96a') +
            dot(51, 32, 3.2, B),
          loop('translate', ['0 0', '0 0', '-13 0', '-13 0', '0 0'], 3.2, [0, 0.55, 0.68, 0.8, 1]),
        ) +
        fx(
          m,
          `<g opacity="0">${[[28, 34], [31, 35], [33, 33.5]].map(([x, y]) => rr(x ?? 0, y ?? 0, 1.3, 1.3, 0, '#e8b96a')).join('')}` +
            loop('opacity', [0, 0, 1, 0], 3.2, [0, 0.74, 0.78, 1], SOFT) +
            loop('translate', ['0 0', '0 0', '0 12'], 3.2, [0, 0.76, 1]) +
            '</g>',
        ) +
        drowse(m, B, [[20, 20, 8, 7, 2.5], [32, 20, 8, 7, 2.5]])
      )
    case 'tester':
      // blowing soap bubbles with a wand: one forms at the wand and drifts up to where the last one floats away
      return (
        rr(15, 51, 10, 5, 2.5, D) +
        rr(35, 51, 10, 5, 2.5, D) +
        rr(12, 15, 36, 38, 16, B) +
        band('dx-coat', 12, 15, 36, 38, 16, 42, W) +
        poly([[25, 42], [35, 42], [30, 47]], B) +
        seg(30, 47.5, 30, 52.5, 1.1, M) +
        rr(12, 20, 36, 3, 1.5, V) +
        dot(24, 21.5, 5, '#7ad7f0') +
        dot(36, 21.5, 5, '#7ad7f0') +
        ring(24, 21.5, 5, 1.6, G) +
        ring(36, 21.5, 5, 1.6, G) +
        rr(19, 28, 10, 9, 4.5, W) +
        rr(31, 28, 10, 9, 4.5, W) +
        dot(26, 31, 2.3, K) +
        dot(38, 31, 2.3, K) +
        dot(31, 39, 1.7, K) +
        rr(9, 38, 7, 5, 2.5, B) +
        rr(43, 36, 9, 5, 2.5, B) +
        seg(52, 38, 56, 30, 1.2, G) +
        ring(57.5, 27, 3, 1.2, G) +
        dot(52, 38, 3.2, B) +
        drowse(m, B, [[19, 28, 10, 9, 4.5], [31, 28, 10, 9, 4.5]], 4) +
        fx(
          m,
          `<g opacity="0"><circle cx="57.5" cy="27" r="3" fill="#c8f7ff" fill-opacity="0.15" stroke="#c8f7ff" stroke-width="0.8"/>` +
            loop('translate', ['0 0', '0 0', '6.5 -11', '6.5 -11'], 3, [0, 0.3, 0.9, 1]) +
            loop('opacity', [0, 1, 1, 0], 3, [0, 0.15, 0.85, 1], SOFT) +
            '</g>',
        ) +
        part(
          m,
          `<circle cx="64" cy="16" r="3.4" fill="#c8f7ff" fill-opacity="0.15" stroke="#c8f7ff" stroke-width="0.8"/>`,
          loop('translate', ['0 0', '5 -16', '5 -16', '0 0'], 3, [0, 0.85, 0.9, 1]),
          loop('opacity', [1, 0, 0, 1], 3, [0, 0.85, 0.92, 1], SOFT),
        )
      )
    case 'reviewer':
      // reading a book, a cup of tea beside it: its eyes run along the lines, a page turns now and then, the tea steams
      return (
        rr(15, 52, 10, 5, 2.5, D) +
        rr(35, 52, 10, 5, 2.5, D) +
        rr(12, 10, 36, 44, 15, B) +
        band('dx-vest', 12, 10, 36, 44, 15, 39, D) +
        poly([[25, 39], [35, 39], [30, 44]], B) +
        poly([[25, 37], [30, 40], [25, 43]], Y) +
        poly([[35, 37], [30, 40], [35, 43]], Y) +
        dot(30, 40, 1.4, O) +
        dot(24, 27, 5.6, W, 0.18) +
        dot(37, 27, 5.6, W, 0.18) +
        part(m, dot(24, 29.5, 2.1, K) + dot(37, 29.5, 2.1, K), loop('translate', ['0 0', '1.5 0.4', '-1.5 0', '0 0'], 2.4)) +
        drowse(m, B, [[18.4, 21.4, 11.2, 11.2, 5.6], [31.4, 21.4, 11.2, 11.2, 5.6]]) +
        ring(24, 27, 5.6, 1.8, W) +
        ring(37, 27, 5.6, 1.8, W) +
        seg(29.6, 27, 31.4, 27, 1.5, W) +
        seg(19, 19, 27, 18.5, 1.6, D) +
        seg(34, 18.5, 42, 19, 1.6, D) +
        rr(15, 46, 30, 2.5, 1, '#5a3e8a') +
        rr(16, 37, 14, 10, 1, P) +
        rr(30, 37, 14, 10, 1, P) +
        seg(30, 37, 30, 47, 0.8, M) +
        [39.5, 41.5, 43.5].map(y => rr(18, y, 10, 0.8, 0.4, M) + rr(32, y, 10, 0.8, 0.4, M)).join('') +
        // the right page turns over onto the left one, then the next page lies on the right again
        fx(
          m,
          around(
            m,
            30,
            0,
            rr(30, 37, 14, 10, 1, P) + [39.5, 41.5, 43.5].map(y => rr(32, y, 10, 0.8, 0.4, M)).join(''),
            loop('scale', ['1 1', '1 1', '-1 1', '-1 1'], 6, [0, 0.8, 0.9, 1]),
          ),
        ) +
        dot(15.5, 43, 3.2, B) +
        dot(44.5, 43, 3.2, B) +
        rr(51, 47, 8, 7, 2, '#ffffff') +
        ring(59.5, 50, 2, 1.2, '#ffffff') +
        rr(49, 53.5, 12, 1.8, 0.9, G) +
        rr(52, 48, 6, 2, 1, '#c98a4b') +
        part(
          m,
          stroke('M 54 46 q -2 -3 0 -6 q 2 -3 0 -6', '#ffffff', 0.9, 0.5),
          loop('translate', ['0 0', '0 -4', '0 -4', '0 0'], 2.6, [0, 0.7, 0.75, 1]),
          loop('opacity', [1, 0, 0, 1], 2.6, [0, 0.7, 0.8, 1], SOFT),
        )
      )
    case 'other':
      return (
        rr(14, 52, 11, 5, 2.5, D) +
        rr(35, 52, 11, 5, 2.5, D) +
        rr(12, 16, 36, 38, 15, B) +
        rr(19, 26, 10, 11, 5, W) +
        rr(32, 26, 10, 11, 5, W) +
        dot(24.5, 30.5, 2.6, K) +
        dot(37.5, 30.5, 2.6, K) +
        drowse(m, B, [[19, 26, 10, 11, 5], [32, 26, 10, 11, 5]]) +
        rr(43, 39, 8, 5, 2.5, B) +
        rr(9, 39, 8, 5, 2.5, B)
      )
  }
}

/** The raised arm alone. */
const handUp = (role: Role): string => stroke('M 13 34 L 5 15', LOOK[role].color, 5) + dot(4.5, 12, 3.8, LOOK[role].color)

/**
 * A hand raised and a "?" bubble over the figure; the explorer's bubble moves
 * clear of its antenna. Given a `begin`, as it starts asking: the arm swings
 * up and the bubble pops.
 */
const raisedHand = (role: Role, begin?: number): string => {
  const [dx, dy] = role === 'explorer' ? [7, -6] : [0, 0]
  const hand = handUp(role)
  const bubble =
    `<g transform="translate(${dx} ${dy})">${rr(44, -15, 17, 14, 5, '#ffffff')}<path d="M 47 -1.5 L 51 -1.5 L 45.5 3.5 Z" fill="#ffffff"/>` +
    `<text x="52.5" y="-4.2" font-size="11" font-weight="700" fill="${V}" text-anchor="middle">?</text></g>`
  if (begin === undefined) return hand + bubble
  const moving: Mo = { on: true, busy: false }

  return (
    `<g>${hand}${shot('rotate', ['-150 13 34', '12 13 34', '0 13 34'], 0.4, HOLD_S, begin, [0, 0.7, 1])}</g>` +
    around(moving, 52 + dx, -1 + dy, bubble, shot('scale', [0, 1.25, 1], 0.35, HOLD_S + 0.25, begin, [0, 0.6, 1], EASE_OUT))
  )
}

/** A small green check: its work is done. Drawn around (55, 6); the slot places it in its box's corner. */
const DONE_MARK =
  dot(55, 6, 6.5, '#3fbf7f') +
  '<path d="M 51.8 6.2 L 54.1 8.6 L 58.4 3.8" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"/>'

/** The gradients the figures paint with (the explorer's beam and lamp), for each image that holds one. */
export const FIGURE_DEFS =
  '<linearGradient id="dx-beam" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#ffd166" stop-opacity="0.6"/><stop offset="1" stop-color="#ffd166" stop-opacity="0"/></linearGradient>' +
  '<radialGradient id="dx-lamp"><stop offset="0" stop-color="#ffd166" stop-opacity="0.45"/><stop offset="1" stop-color="#ffd166" stop-opacity="0"/></radialGradient>'

/** How much bigger or smaller a figure stands by the model it runs on: Haiku smaller, Opus bigger. */
export const scaleOfModel = (model: string | undefined): number => {
  const family = familyOf(model)

  return family === 'haiku' ? 0.88 : family === 'opus' ? 1.08 : 1
}

/**
 * A one-shot a figure plays as its state changes, once, from its leaf's
 * start, after the frame hold (HOLD_S): `stand` up from its seat to work,
 * `answer` from its raised hand back to work, `finish` with a jump and down to
 * its seat, `ask` with the hand going up, `sit` back down, `react` with a
 * small jump as a message comes in.
 */
export type Transition = {
  kind: 'stand' | 'answer' | 'finish' | 'ask' | 'sit' | 'react'
  /** Seconds held after the frame hold before it starts: the time a message takes into its box. */
  delay: number
  /** Its SMIL begin, 0 or less: how far into it the leaf was drawn. */
  begin: number
}

/** How long a one-shot of each kind lasts, the hold and its delay aside, in seconds. */
const TRANSITION_S: Record<Transition['kind'], number> = { stand: 0.6, answer: 0.6, finish: 1, ask: 0.6, sit: 0.5, react: 0.35 }

/** How long a one-shot lasts from its leaf's start, the frame hold and its delay included, in seconds. */
export const transitionSeconds = (kind: Transition['kind'], delay = 0): number => HOLD_S + delay + TRANSITION_S[kind]

/** How long a message takes from its leaf's top edge into the box, or back out, in seconds; the receiver reacts as it lands. */
export const FLIGHT_S = 1.2
/** When the receiver starts its reaction, after the frame hold as the message: a little before the message's very end, as it arrives. */
export const LANDING_S = 1.1
/** How long a slot's look (border, name, box, bar) takes to switch to running as its task lands, in seconds. */
const SWITCH_S = 0.2

/**
 * A role's figure in a pose, its feet's centre at (`cx`, `base`), `k` times
 * its 64-unit size. The one place a figure is drawn. Without `motion` it is
 * the pose's still frame; with it, the state's loop (working, idle, or a calm
 * one while it asks), phase-locked to when its state began, and, given one,
 * the transition into that state. Stripped of its SMIL and of its
 * motion-only pieces (`class="fx"`), a moving figure outside a transition is
 * its still frame, which is also the first frame of every loop: a loop
 * starting from its state's start moves off the still pose without a jump.
 */
export const figure = (role: Role, pose: Pose, cx: number, base: number, k = 1, motion?: FigureMotion, isBuilding = false): string => {
  const ox = Number((cx - 32 * k).toFixed(2))
  const oy = Number((base - 58 * k).toFixed(2))
  const t = motion?.transition
  const posed = (p: Pose, m: Mo): string => {
    const isUp = p === 'working' || p === 'asking'
    const bob = isUp ? loop('translate', ['0 0', '0 -1.5', '0 0'], p === 'working' ? 0.6 : 2.4) : ''
    const body = part(m, isUp ? standing(role, m, isBuilding) : seated(role, m), bob)
    return body + (p === 'asking' ? raisedHand(role, m.on && t?.kind === 'ask' ? t.begin : undefined) : '')
  }
  const m: Mo = motion === undefined ? STILL : { on: true, busy: pose === 'working' }
  let drawn = posed(pose, m)
  if (motion !== undefined) drawn = phased(drawn, motion.elapsed)
  // the pose it leaves, still; leaving its questions, the hand alone: their "?" goes as they are answered
  const was = (p: Pose): string => (p === 'asking' ? posed('working', STILL) + handUp(role) : posed(p, STILL)).replace(/dx-(coat|vest)/g, 'dx-$1-was')
  if (m.on && t !== undefined) drawn = transitioned(drawn, t, was)

  return `<g transform="translate(${ox} ${oy}) scale(${k})">${drawn}</g>`
}

/** How long a mark takes to fade as its window ends, in seconds. */
const MARK_FADE_S = 0.4

/**
 * How a figure moves, each figure timed from its leaf's epoch (the last
 * moment the image changed): `elapsed`, the seconds its loops have run then;
 * `transition`, the one-shot under way; `ended`, the seconds since a done
 * agent ended, for its mark's fade.
 */
export type FigureMotion = { elapsed: number; transition?: Transition; ended?: number }

/**
 * A figure's state change around its new pose, `now`: the pose it leaves, a
 * still copy (`was`, its clip ids renamed so they do not clash), fades out as
 * the new one fades in, with a hop or a settle; `ask` is drawn by the raised hand itself.
 */
const transitioned = (now: string, t: Transition, was: (p: Pose) => string): string => {
  // every piece waits out the frame hold first, so the change plays in sight
  const h = HOLD_S
  const d = h + t.delay
  const b = t.begin
  const moving: Mo = { on: true, busy: false }
  // Poses swap in one frame, never blend: two poses at half opacity read as a flicker. The swap hides in motion.
  const SWAP = 0.01
  switch (t.kind) {
    case 'stand':
    case 'answer': {
      // up from its seat, or from its raised hand: a hop as the message lands, on its feet at the top, a squash as it lands
      const hop = shot('translate', ['0 0', '0 -9', '0 0'], 0.55, d, b, [0, 0.45, 1])
      const top = d + 0.55 * 0.45

      return (
        fx(moving, `<g>${was(t.kind === 'stand' ? 'idle' : 'asking')}${shot('opacity', [1, 0], SWAP, top, b)}${hop}</g>`) +
        `<g>${now}${shot('opacity', [0, 1], SWAP, top, b)}${hop}${shot('translate', ['0 0', '0 1.5', '0 0'], 0.18, d + 0.55, b)}</g>`
      )
    }
    case 'finish':
      // a jump on its feet, then down to its seat as it lands, with a little settle
      return (
        fx(moving, `<g>${was('working')}${shot('opacity', [1, 0], SWAP, h + 0.5, b)}${shot('translate', ['0 0', '0 -12', '0 0'], 0.5, h, b, [0, 0.45, 1])}</g>`) +
        `<g>${now}${shot('opacity', [0, 1], SWAP, h + 0.5, b)}${shot('translate', ['0 0', '0 1.5', '0 -1', '0 0'], 0.35, h + 0.5, b, [0, 0.35, 0.7, 1])}</g>`
      )
    case 'sit':
      // down to its seat at once, with a little settle
      return (
        fx(moving, `<g>${was('working')}${shot('opacity', [1, 0], SWAP, h, b)}</g>`) +
        `<g>${now}${shot('opacity', [0, 1], SWAP, h, b)}${shot('translate', ['0 -3', '0 1', '0 0'], 0.3, h, b, [0, 0.6, 1])}</g>`
      )
    case 'react':
      return `<g>${now}${shot('translate', ['0 0', '0 -5', '0 0'], 0.35, d, b, [0, 0.45, 1])}</g>`
    case 'ask':
      return now
  }
}

/** A piece of drawing without its SMIL: what is left is its still pose. */
export const frozen = (markup: string): string => markup.replace(/<animate(?:Transform|Motion)?[^>]*\/>/g, '')

// Which little picture a tool gets: in state.ts, where Claude's tool-call stamp reads it too.
export { toolKindOf }
export type { ToolKind }

/** Seven by seven pixels each; 1 is a lit pixel. */
const ICONS: Record<ToolKind, string[]> = {
  read: ['0111110', '0100010', '0101110', '0100010', '0101110', '0100010', '0111110'],
  edit: ['0000011', '0000111', '0001110', '0011100', '0111000', '1110000', '1100000'],
  shell: ['1000000', '0100000', '0010000', '0100000', '1000000', '0000000', '0011110'],
  search: ['0111000', '1000100', '1000100', '1000100', '0111010', '0000101', '0000011'],
  web: ['0111110', '1010101', '1010101', '1111111', '1010101', '1010101', '0111110'],
  other: ['0010100', '0111110', '1101011', '1110111', '1101011', '0111110', '0010100'],
}

/** The badge's size, and where it sits relative to the lead's centre: at the box's top left, clear of the raised hand. */
const BADGE = { w: 32, h: 26, dx: -62, dy: 4 }

/**
 * The tool Claude runs now, as a small pixel icon in a badge above its head.
 * Drawn still: it stays as it is until the kind of tool changes.
 */
export const toolIcon = (leadX: number, leadTop: number, kind: ToolKind): string => {
  const bx = leadX + BADGE.dx
  const by = leadTop + BADGE.dy
  const p = 2.4
  const ix = bx + (BADGE.w - 7 * p) / 2
  const iy = by + (BADGE.h - 7 * p) / 2
  const px = ICONS[kind].flatMap((row, r) =>
    [...row].flatMap((bit, col) => (bit === '1' ? [`<rect x="${(ix + col * p).toFixed(1)}" y="${(iy + r * p).toFixed(1)}" width="${p}" height="${p}"/>`] : [])),
  )

  return (
    `<g id="dx-tool-${kind}">` +
    `<rect x="${bx}" y="${by}" width="${BADGE.w}" height="${BADGE.h}" rx="7" fill="#2b2440" stroke="${LOOK.main.color}" stroke-width="1.5"/>` +
    `<g fill="#ffd166">${px.join('')}</g></g>`
  )
}

/** Claude thinking: a small cloud of three dots that light in turn, with its two trailing bubbles. */
export const thoughtBubble = (leadX: number, leadTop: number): string => {
  const bx = leadX + BADGE.dx
  const by = leadTop + BADGE.dy
  const dots = [0, 1, 2]
    .map(
      i =>
        `<circle cx="${bx + 9 + i * 8}" cy="${by + BADGE.h / 2}" r="2.6" fill="#ffd166" opacity="0.25">` +
        `<animate attributeName="opacity" values="0.25;1;0.25;0.25" ${spline(4, SOFT, [0, 0.33, 0.66, 1])} dur="1.5s" begin="${i * 0.5}s" repeatCount="indefinite"/></circle>`,
    )
    .join('')

  return (
    `<g id="dx-thinking"><rect x="${bx}" y="${by}" width="${BADGE.w}" height="${BADGE.h}" rx="13" fill="#2b2440" stroke="#8f8bb0" stroke-width="1.5"/>` +
    `<circle cx="${bx + BADGE.w - 4}" cy="${by + BADGE.h + 4}" r="3" fill="#2b2440" stroke="#8f8bb0" stroke-width="1.2"/>` +
    `<circle cx="${bx + BADGE.w + 1}" cy="${by + BADGE.h + 10}" r="1.8" fill="#2b2440" stroke="#8f8bb0" stroke-width="1"/>${dots}</g>`
  )
}

/** A green check; drawn on with a stroke when `isFresh`, else just there. */
export const check = (x: number, y: number, isFresh: boolean): string => {
  const stroke = delayed([30, 0], 0.45, HOLD_S)

  return (
    `<path d="M${x - 8},${y} l5,5 l11,-12" fill="none" stroke="#4caf50" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"` +
    (isFresh
      ? ` stroke-dasharray="30" stroke-dashoffset="30"><animate attributeName="stroke-dashoffset" values="${stroke.values.join(';')}" ` +
        `${spline(stroke.values.length, EASE_OUT, stroke.times)} dur="${num(stroke.total)}s" fill="freeze"/></path>`
      : '/>')
  )
}

/** How long the confetti and the shake last, in seconds. */
export const BURST_S = 0.9

/** A one-shot's begin attribute when it does not start with its leaf, a finished one held on its end. */
const beginAttr = (begin: number, total: number): string => (begin === 0 ? '' : ` begin="${held(begin, total)}s"`)

/** Confetti in the brand colours: a job well done. A one-shot, so drawn only while fresh; `begin` resumes it on a redraw. */
export const confetti = (cx: number, cy: number, begin = 0): string =>
  Array.from({ length: 10 }, (_, i) => {
    const angle = (i / 10) * Math.PI * 2
    const dx = Math.round(Math.cos(angle) * 48)
    const dy = Math.round(Math.sin(angle) * 34)
    // both wait out the frame hold on their first values, in a heap at the centre
    const fly = delayed(['0 0', `${dx} ${dy}`], BURST_S, HOLD_S)
    const fade = delayed([1, 1, 0], BURST_S, HOLD_S, [0, 0.6, 1])

    return (
      `<rect x="${cx - 2}" y="${cy - 2}" width="4" height="4" fill="${BRAND[i % BRAND.length]}">` +
      `<animateTransform attributeName="transform" type="translate" values="${fly.values.join(';')}" ${spline(fly.values.length, EASE_OUT, fly.times)} ` +
      `dur="${num(fly.total)}s"${beginAttr(begin, fly.total)} fill="freeze"/>` +
      `<animate attributeName="opacity" values="${fade.values.join(';')}" ${spline(fade.values.length, SOFT, fade.times)} ` +
      `dur="${num(fade.total)}s"${beginAttr(begin, fade.total)} fill="freeze"/></rect>`
    )
  }).join('')

/**
 * A shake for something that went wrong: a sideways wobble that dies down,
 * under a few units each way and eased between its keyframes, so it glides
 * instead of jumping a whole pixel at a time. A one-shot, as before.
 */
/** The shake's keyframes: the frame hold on its rest, then the wobble. */
const WOBBLE = delayed(['0 0', '-2.4 0', '2.4 0', '-1.8 0', '1.8 0', '-1 0', '1 0', '0 0'], BURST_S, HOLD_S)
export const SHAKE =
  `<animateTransform attributeName="transform" type="translate" values="${WOBBLE.values.join(';')}" ` +
  `${spline(WOBBLE.values.length, EASE, WOBBLE.times)} dur="${num(WOBBLE.total)}s" repeatCount="1"/>`

/** The shake, `begin` seconds (0 or less) into it. */
const shakeFrom = (begin: number): string =>
  begin === 0 ? SHAKE : SHAKE.replace('repeatCount="1"', `begin="${held(begin, WOBBLE.total)}s" repeatCount="1"`)

/**
 * A leaf's epoch: the last moment its image changed, so the moment it was
 * last drawn. `events` are the stamps of what happened (a start, an end, a
 * tool, a wake), past facts even when newer than a stale `at`; `windows` are
 * the moments a window opens or closes, counted once `at` reaches them. The
 * pane redraws at both (an event writes the state, the edge timer fires on a
 * window's edge), so everything timed from the epoch is in phase on screen.
 */
export const epochOf = (events: readonly (number | undefined)[], windows: readonly (number | undefined)[], at: number): number =>
  Math.max(
    -Infinity,
    ...events.filter((e): e is number => e !== undefined),
    ...windows.filter((e): e is number => e !== undefined && e <= at),
  )

/**
 * A leaf's epoch: epochOf, moved on SETTLE_MS from its last change once `at`
 * reaches that. A leaf drawn then holds no one-shot still running, so a frame
 * the desktop recreates later shows its state at once, not its last change
 * again. It settles once, SETTLE_MS after its last change (what settleEdgeOf
 * arms), not after each moment before it.
 */
const settledEpochOf = (events: readonly (number | undefined)[], windows: readonly (number | undefined)[], at: number): number => {
  const base = epochOf(events, windows, at)

  return base + SETTLE_MS <= at ? base + SETTLE_MS : base
}

/** How far, in seconds, a leaf drawn at `epoch` is into something that began at `from`; as a SMIL begin, its negative. */
export const secondsSince = (from: number, epoch: number): number => num(Math.max(0, epoch - from) / 1000)

/**
 * A message flown once along `d`, a path down from above a slot's top edge
 * into its box: an envelope in to the agent (its task, or the answers to its
 * questions), a paper plane back out of the box and up (its report, or its
 * questions), in `color`. It fades in, flies and fades out, then stays hidden;
 * `begin` (0 or less) resumes it on a redraw.
 */
const message = (d: string, way: 'out' | 'back', color: string, begin: number): string => {
  const shape =
    way === 'out'
      ? '<rect x="-7" y="-5" width="14" height="10" rx="1.5"/><path d="M -7 -5 L 0 0.8 L 7 -5" fill="none" stroke="#ffffff" stroke-width="1.3" stroke-linejoin="round"/>'
      : '<path d="M -7 -5.5 L 8 0 L -7 5.5 L -3.5 0 Z"/><path d="M -3.5 0 L 8 0" stroke="#ffffff" stroke-width="1" stroke-linecap="round"/>'

  // it waits out the frame hold unseen at its start, so it flies in sight, in step with the receiver's reaction
  const fade = delayed([0, 1, 1, 0], FLIGHT_S, HOLD_S, [0, 0.12, 0.85, 1])
  const flight = delayed(way === 'out' ? [0, 1] : [1, 0], FLIGHT_S, HOLD_S)

  return (
    `<g class="dx-mail" fill="${color}" opacity="0">${shape}` +
    `<animate attributeName="opacity" values="${fade.values.join(';')}" ${spline(fade.values.length, SOFT, fade.times)} ` +
    `dur="${num(fade.total)}s" begin="${held(begin, fade.total)}s" fill="freeze"/>` +
    `<animateMotion path="${d}" keyPoints="${flight.values.join(';')}" ${spline(flight.values.length, SOFT, flight.times)} ` +
    `dur="${num(flight.total)}s" begin="${held(begin, flight.total)}s" fill="freeze"` +
    `${way === 'out' ? '' : ' rotate="auto-reverse"'}/></g>`
  )
}

/**
 * An attribute held on `from` through the frame hold and the message's flight,
 * then switched to `to` over SWITCH_S as the message lands, and frozen there;
 * nothing when the two are the same. `begin` (0 or less) resumes it on a redraw.
 */
const switched = (attr: 'fill' | 'stroke', from: string, to: string, begin: number): string => {
  if (from === to) return ''
  const d = delayed([from, to], SWITCH_S, HOLD_S + LANDING_S)

  return `<animate attributeName="${attr}" values="${d.values.join(';')}" ${spline(d.values.length, SOFT, d.times)} dur="${num(d.total)}s" begin="${held(begin, d.total)}s" fill="freeze"/>`
}

export type Slot = { role: Role; agent?: AgentRow; running: number }

/** The slots under the lead: the known roles in the order work flows, then any other agent. */
export const slotsOf = (t: Team): Slot[] => {
  const pick = (role: Role): AgentRow | undefined => {
    const ofRole = t.agents.filter(a => a.role === role)

    return ofRole.find(a => a.status === 'running') ?? ofRole[ofRole.length - 1]
  }
  const runningOf = (role: Role): number => t.agents.filter(a => a.role === role && a.status === 'running').length
  const fixed: Slot[] = (['explorer', 'implementer', 'tester', 'reviewer'] as const).map(role => ({
    role,
    agent: pick(role),
    running: runningOf(role),
  }))
  const others = t.agents
    .filter(a => a.role === 'other' && a.status === 'running')
    .slice(-2)
    .map((agent): Slot => ({ role: 'other', agent, running: 1 }))

  return [...fixed, ...others]
}

export const pulseOf = (a: AgentRow | undefined, at: number): 'out' | 'back' | undefined => {
  if (a === undefined) return undefined
  if (a.status === 'running' && at - a.startedAt < PULSE_MS) return 'out'
  if (a.endedAt !== undefined && at - a.endedAt < PULSE_MS) return 'back'

  return undefined
}

/**
 * The colour of a slot's message: purple when it carries questions, back from an
 * agent that ended asking or out to one woken to have them answered.
 */
export const pulseColorOf = (a: AgentRow | undefined, pulse: 'out' | 'back' | undefined, color: string): string =>
  a !== undefined && ((pulse === 'back' && isAsking(a)) || (pulse === 'out' && a.answering === true)) ? ASK : color

// ------------------------------------------------------------ the usage gauges

export const HUD_MUTED = '#8f8bb0'
export const HUD_TRACK = '#26222f'
/** The gap between two gauges of the row. */
export const BAND_GAP = 18
/** The pixel size of a gauge's label, and the largest of its figure. */
export const LABEL_P = 2.2
export const VALUE_P = 3.4
/** The height of a gauge's LED bar. */
export const BAR_H = 10

/** One gauge of the header: a pixel label, a neon figure, a bar, a note and a tooltip. */
export type Gauge = {
  label: string
  value: string
  percent: number
  color: string
  note: string
  tip: string
  isHot?: boolean
  /** When the window fills at the current rate, as a warning under the note. */
  projection?: string
}

/** What the gauges show: the limit windows and the context; dim dashes before any figure. */
export const gaugesOf = (u: Usage, at: number): Gauge[] => {
  if (u.at === 0) {
    return ['5H', '7D', 'CTX'].map(label => ({
      label,
      value: '--',
      percent: 0,
      color: '#5a5670',
      note: t('gauge.waiting'),
      tip: t('gauge.waitingTip'),
    }))
  }
  const gauges: Gauge[] = u.windows.map(w => {
    const level = levelOf(w.percent)
    const when = resetClock(w.resetsAt, at)
    const label =
      w.kind === 'five_hour' ? '5H' : w.kind === 'seven_day' ? '7D' : w.kind === 'spend_limit' ? t('gauge.spend') : w.kind.slice(0, 5).toUpperCase()
    const eta = w.kind === 'five_hour' ? projectionOf(u.trail) : undefined
    const full = eta === undefined ? undefined : resetClock(eta, at)

    // Wall-clock times only: a countdown would change the markup every minute
    // and restart the drawing's animations with it.
    return {
      label,
      value: percentText(w.percent),
      percent: w.percent,
      color: LEVEL_COLOR[level],
      note: when === undefined ? t('gauge.noReset') : t('gauge.resets', { when }),
      tip: [
        t('gauge.used', { window: windowName(w.kind), percent: percentText(w.percent) }),
        ...(when === undefined ? [] : [t('gauge.resetsTip', { when })]),
        ...(full === undefined ? [] : [t('gauge.reaches', { time: full })]),
      ].join(' '),
      isHot: level === 'hot',
      ...(full === undefined ? {} : { projection: t('gauge.projection', { time: full }) }),
    }
  })
  // The context reads as tokens over what it is measured against (62K/400K): auto-compaction's point
  // or a compaction window when one is less than the model's window; the bar keeps the share.
  const ctx = u.context
  if (ctx !== undefined) {
    const percent = ctx.percent ?? 0
    const level = contextLevelOf(percent)
    gauges.push({
      label: 'CTX',
      value: `${ctx.tokens === undefined ? '--' : roundTokens(ctx.tokens)}/${roundTokens(ctx.limit?.tokens ?? ctx.window)}`.toUpperCase(),
      percent,
      color: level === 'calm' ? CONTEXT_COLOR : LEVEL_COLOR[level],
      isHot: level === 'hot',
      note: t('ctx.note'),
      tip: [
        t('ctx.tip', {
          used: ctx.tokens === undefined ? t('ctx.unmeasured') : t('tokens.count', { n: roundTokens(ctx.tokens) }),
          window: roundTokens(ctx.limit?.tokens ?? ctx.window),
          percent: percentText(percent),
        }),
        ...(ctx.limit === undefined
          ? []
          : [t(ctx.limit.kind === 'compact' ? 'ctx.limit.compact' : 'ctx.limit.window', { window: roundTokens(ctx.window) })]),
      ].join(' '),
    })
  }

  return gauges
}

/**
 * A bar of LED segments, lit up to `percent`, brighter towards the head.
 * While live the head beats and a glint runs along the lit part; a hot bar
 * blinks even when idle, since it is a warning.
 */
export const ledBar = (x: number, y: number, w: number, percent: number, color: string, isLive: boolean, isHot: boolean): string => {
  const gap = 2
  const h = BAR_H
  const n = Math.max(8, Math.min(20, Math.floor((w + gap) / 8)))
  const segW = (w - gap * (n - 1)) / n
  const lit = percent <= 0 ? 0 : Math.max(1, Math.min(n, Math.round((percent / 100) * n)))
  const out: string[] = []
  for (let k = 0; k < n; k += 1) {
    const sx = (x + k * (segW + gap)).toFixed(1)
    if (k >= lit) {
      out.push(`<rect x="${sx}" y="${y}" width="${segW.toFixed(1)}" height="${h}" rx="1.5" fill="${HUD_TRACK}"/>`)
      continue
    }
    const glow = (0.55 + 0.45 * ((k + 1) / lit)).toFixed(2)
    const beat =
      isLive && k === lit - 1
        ? `<animate attributeName="opacity" values="1;0.35;1" ${spline(3, SOFT)} dur="1.2s" repeatCount="indefinite"/>`
        : ''
    out.push(
      `<rect x="${sx}" y="${y}" width="${segW.toFixed(1)}" height="${h}" rx="1.5" fill="${color}" opacity="${glow}">${beat}</rect>`,
    )
  }
  let bar = out.join('')
  if (isHot) bar = `<g>${bar}<animate attributeName="opacity" values="1;0.45;1" ${spline(3, SOFT)} dur="0.9s" repeatCount="indefinite"/></g>`
  const litW = lit * (segW + gap) - gap
  const glint =
    isLive && lit > 0
      ? `<rect x="${x}" y="${y}" width="6" height="${h}" fill="#ffffff" opacity="0.35">` +
        `<animate attributeName="x" values="${x};${(x + litW - 6).toFixed(1)}" ${spline(2)} dur="1.8s" repeatCount="indefinite"/></rect>`
      : ''

  return bar + glint
}

/** The height of a gauge's top row: its figure at full size. */
export const ROW_H = 7 * VALUE_P

/** How tall a gauge stands: its label row, its bar, its note and its warning. */
export const gaugeHeight = (g: Gauge): number => ROW_H + 8 + BAR_H + 17 + (g.projection === undefined ? 0 : 16)

/** The width of each of `cells` equal tiles side by side across `w`, BAND_GAP apart. */
export const cellWidth = (w: number, cells: number): number => (w - BAND_GAP * Math.max(0, cells - 1)) / Math.max(1, cells)

/**
 * The gauges side by side from `x`, each in its tile of an equal share of `w`
 * among `cells` tiles (more than the gauges leaves the last tiles empty), with its tooltip.
 */
export const usageRow = (gauges: Gauge[], x: number, y: number, w: number, isLive: boolean, cells = gauges.length): string => {
  const out: string[] = []
  const cell = cellWidth(w, Math.max(cells, gauges.length))
  gauges.forEach((g, i) => {
    const x0 = x + i * (cell + BAND_GAP) + 8
    const inner = cell - 16
    const x1 = x0 + inner
    // Label and figure share a row, bottoms aligned; the figure shrinks before it would touch the label.
    const room = inner - wordWidth(g.label, LABEL_P) - 12
    const vp = Math.max(1.2, Math.min(VALUE_P, room / Math.max(1, g.value.length * 6 - 1)))
    // the note shrinks to its tile rather than run past it (a monospace glyph is about 0.62em wide)
    const noteFs = num(Math.min(12, inner / Math.max(1, g.note.length * 0.62)))
    const barY = y + ROW_H + 8
    const noteY = barY + BAR_H + 15
    out.push(
      `<g><title>${esc(g.tip)}</title>`,
      `<rect x="${(x0 - 8).toFixed(1)}" y="${y - 8}" width="${cell.toFixed(1)}" height="${gaugeHeight(g) + 8}" rx="9" fill="#ffffff" fill-opacity="0.025"/>`,
      `<g fill="${HUD_MUTED}">${pixelWord(g.label, x0, y + ROW_H - 7 * LABEL_P, LABEL_P)}</g>`,
      neonTint(g.value, x1 - wordWidth(g.value, vp), y + ROW_H - 7 * vp, vp, g.color),
      ledBar(x0, barY, inner, g.percent, g.color, isLive, g.isHot === true),
      `<text x="${x0}" y="${noteY}" font-size="${noteFs}" fill="${HUD_MUTED}">${esc(g.note)}</text>`,
    )
    if (g.projection !== undefined) {
      out.push(`<text x="${x0}" y="${noteY + 16}" font-size="12" fill="${WARN}">${esc(g.projection)}</text>`)
    }
    out.push('</g>')
  })

  return out.join('')
}

// ------------------------------------------------------------ the layout

/**
 * One image of the drawing: its markup, what it says in words, and its size
 * in CSS pixels. The pane draws each as its own Svg, so a change redraws (and
 * restarts the animations of) that image alone.
 */
export type Leaf = { key: string; source: string; alt: string; width: number; height: number }

/**
 * The drawing's images: the header (title, clock and usage), Claude and a slot each.
 */
export type TeamDrawing = { header: Leaf; lead: Leaf; slots: Leaf[] }

/** An agent's image, Claude's and each slot's: its box with one figure about 60 units tall. */
export const LEAF_W = 140
export const LEAF_H = 130
/**
 * A slot is drawn as Claude's leaf is, then shown smaller: Claude leads the row it shares with the slots.
 * The slot's size on screen, in CSS pixels; its markup keeps LEAF_W × LEAF_H as its viewBox.
 */
export const SLOT_SCALE = 0.86
export const SLOT_W = Math.round(LEAF_W * SLOT_SCALE)
export const SLOT_H = Math.round(LEAF_H * SLOT_SCALE)
/** The clear space at the right of Claude's image, before the slots: part of its image, so its width is exact. */
export const LEAD_GAP = 12
/** Claude's image on screen: its box and the gap after it. */
export const LEAD_W = LEAF_W + LEAD_GAP
/** The header's width: exactly the row under it, Claude and four slots, so the four fit wherever the header does. */
export const NATURAL_W = LEAD_W + 4 * SLOT_W

/** The header's gauge row: its left edge and its width. */
const ROW_X = 16
const ROW_W = NATURAL_W - 2 * ROW_X
/** Inside an agent's image: its box, the feet of its figure, its name and its bar. */
const BOX = { x: 4, y: 2, w: LEAF_W - 8, h: LEAF_H - 4 }
const BASE = 86
const BAR_Y = BOX.y + BOX.h - 11
/** The pixel size of the figures' labels: the name's at most, and the model tag's and the count's. */
const NAME_P = 1.5
const TAG_P = 1.25
/** The tops of the name and of the count under it: the bar sits below both. */
const NAME_TOP = 91
const COUNT_Y = 104.5
const COUNT_P = 1.6
/** Clear space between a mark and the box's top-right corner, and the marks' pixel size. */
const MARK_PAD = 7
const MARK_P = 2

/** A label in the pixel font, without accents and in capitals; its `anchor` edge at `x`, its top at `y`. */
const pixelLabel = (text: string, x: number, y: number, p: number, fill: string, anchor: 'start' | 'middle' | 'end' = 'start', inside = ''): string => {
  const word = text.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()
  const w = wordWidth(word, p)
  const left = anchor === 'start' ? x : anchor === 'middle' ? x - w / 2 : x - w

  return `<g fill="${fill}">${inside}${pixelWord(word, left, y, p)}</g>`
}

/** A figure's name, centred under it and shrunk to fit the box; `inside` is SMIL for its fill. */
const nameLabel = (name: string, fill: string, inside = ''): string =>
  pixelLabel(name, LEAF_W / 2, NAME_TOP, Math.min(NAME_P, (BOX.w - 16) / (name.length * 6 - 1)), fill, 'middle', inside)

/** The done check in the box's top-right corner; with `ended` (seconds since the end) it fades as the afterglow ends. */
const doneCorner = (ended?: number): string => {
  const mark = `<g transform="translate(${BOX.x + BOX.w - MARK_PAD - 6.5 - 55} ${BOX.y + MARK_PAD + 6.5 - 6})">${DONE_MARK}</g>`

  return ended === undefined ? mark : `<g>${mark}${shot('opacity', [1, 0], MARK_FADE_S, AFTERGLOW_MS / 1000 - MARK_FADE_S, -ended)}</g>`
}

/** A mark ("?" or "!") in the box's top-right corner. */
const cornerMark = (mark: string, fill: string): string => pixelLabel(mark, BOX.x + BOX.w - MARK_PAD, BOX.y + MARK_PAD, MARK_P, fill, 'end')

/** An image's document, its `id` the leaf's key; drawn `w` × `h`, shown `sw` × `sh` (the same by default). */
const svgDoc = (id: string, w: number, h: number, defs: string, body: string, sw = w, sh = h): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" id="${id}" viewBox="0 0 ${w} ${h}" width="${sw}" height="${sh}" font-family="ui-monospace, Menlo, Consolas, monospace">` +
  `${defs === '' ? '' : `<defs>${defs}</defs>`}${body}</svg>`

/**
 * The header: the title (the team's name and TEAM) with the clock in its top
 * right corner, over the usage gauges side by side. Its stars, shimmer and glints move only while something is
 * live: the blur over hundreds of pixels is the costly part of an idle pane.
 * Its loops are phase-locked to the clock itself, as of `epoch`, the moment
 * the header last changed: a redraw carries them on instead of restarting them.
 * Always NATURAL_W wide, whatever the slots. The clock is part of its markup,
 * so it is drawn again as the minute turns (the epoch moves to the minute, the
 * loops' phase being the wall clock's: they carry on across the redraw).
 */
const headerLeaf = (u: Usage, at: number, isLive: boolean, isMotionOn: boolean, epoch: number): Leaf => {
  const gauges = gaugesOf(u, at)
  const pad = 14
  const gy = pad + 44 + 18
  const tileH = Math.max(...gauges.map(gaugeHeight))
  const H = Math.ceil(gy + tileH + pad)
  const W = NATURAL_W
  const left = branding.word
  const right = 'TEAM'
  const pr = 3.5
  const gap = 22
  const p = Math.min(3.5, (W - 40 - gap - wordWidth(right, pr)) / (left.length * 6 - 1))
  const lx = (W - (wordWidth(left, p) + gap + wordWidth(right, pr))) / 2
  const mid = pad + 3.5 * pr
  const body: string[] = [
    `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="14" fill="${CARD}" stroke="url(#dx-ink)" stroke-opacity="0.45" stroke-width="2"/>`,
    starfield(W, H, isLive),
    neonWord(left, lx, mid - 3.5 * p, p),
    neonWord(right, lx + wordWidth(left, p) + gap, mid - 3.5 * pr, pr),
  ]
  if (branding.isCustom) {
    body.push(
      `<text x="${lx + wordWidth(left, p)}" y="${mid + 3.5 * p + 16}" text-anchor="end" font-size="10" letter-spacing="2" fill="#8f8bb0">AGENT SQUAD</text>`,
    )
  }
  // the clock in the title row's top right corner: the time a size up, the date under it
  // (two short lines fit beside the title where one long line did not)
  const clock = clockParts(at)
  const clockX = W - 22
  body.push(
    `<text x="${clockX}" y="${pad + 16}" text-anchor="end" font-size="18" font-weight="bold" fill="#c9c5e6">${esc(clock.time)}</text>`,
    `<text x="${clockX}" y="${pad + 30}" text-anchor="end" font-size="11" fill="#8f8bb0">${esc(clock.date)}</text>`,
  )
  body.push(usageRow(gauges, ROW_X, gy, ROW_W, isLive))
  const defs =
    `<linearGradient id="dx-ink" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${W}" y2="0" spreadMethod="reflect">` +
    BRAND.map((c, i) => `<stop offset="${(i / (BRAND.length - 1)).toFixed(2)}" stop-color="${c}"/>`).join('') +
    (isLive ? `<animateTransform attributeName="gradientTransform" type="translate" values="0 0;${W / 2} 0;0 0" ${spline(3)} dur="7s" repeatCount="indefinite"/>` : '') +
    '</linearGradient>' +
    '<filter id="dx-glow" x="-20%" y="-60%" width="140%" height="220%"><feGaussianBlur stdDeviation="2.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>'

  return {
    key: 'drawing-header',
    source: phased(svgDoc('drawing-header', W, H, defs, body.join('')), secondsSince(0, epoch)),
    alt: `${t('alt.drawing', { title: branding.title, usage: usageAlt(u), motion: t(isMotionOn ? 'alt.motion.on' : 'alt.motion.off') })} ${clock.alt}`,
    width: W,
    height: H,
  }
}

/**
 * How a figure whose state began at `start` moves in a leaf drawn at `epoch`:
 * its loops phase-locked to that start, working or idle alike, so its image
 * changes only when its own state does.
 */
const motionOf = (start: number, epoch: number, transition?: Transition, ended?: number): FigureMotion => ({
  elapsed: secondsSince(start, epoch),
  ...(transition === undefined ? {} : { transition }),
  ...(ended === undefined ? {} : { ended }),
})

/**
 * Claude's one-shot, if one is under way: sitting down as its turn ends (not
 * after an API error, which shakes), standing up as a turn starts, or a small
 * jump as an agent's report or questions land.
 */
const leadTransition = (squad: Team, at: number, epoch: number, isWorking: boolean): Transition | undefined => {
  const main = squad.main
  const landed = squad.agents.reduce<number | undefined>(
    (latest, a) => (a.endedAt !== undefined && at - a.endedAt < PULSE_MS && (latest === undefined || a.endedAt > latest) ? a.endedAt : latest),
    undefined,
  )
  const candidates: [Transition['kind'], number | undefined, number, boolean][] = [
    ['sit', main.endedAt, 0, !isWorking && main.apiError === undefined && main.endedAt !== undefined && at - main.endedAt < MAIN_END_MS],
    ['stand', main.since, 0, main.status === 'working' && at - main.since < PULSE_MS],
    ['react', landed, LANDING_S, landed !== undefined],
  ]
  const [kind, from, delay] = candidates.find(([, at0, , applies]) => applies && at0 !== undefined) ?? []

  return kind === undefined || from === undefined || delay === undefined ? undefined : { kind, delay, begin: -secondsSince(from, epoch) }
}

/** Claude's image: its box, its figure standing while it works and seated while it waits, and its own marks. */
const leadLeaf = (squad: Team, at: number, isMotionOn: boolean): Leaf => {
  // lit while its own turn runs or a background shell of its is alive
  const own = squad.shells.filter(sh => sh.owner === undefined)
  const shellsAlive = own.some(sh => isShellRunning(sh, at))
  const isWorking = squad.main.status === 'working' || shellsAlive
  const anyRunning = squad.agents.some(a => a.status === 'running')
  // Claude's own moments. Each depends on `at` only through a window, never on a count or a clock.
  const main = squad.main
  const sinceEnd = main.endedAt === undefined ? Infinity : at - main.endedAt
  // The bubble shows before Claude's first tool of the turn, then the last tool's icon stays until the next one or the end:
  // the picture changes only with the kind of tool, never between two tools.
  const isInTool = main.status === 'working' && main.lastTool !== undefined
  const isThinking = main.status === 'working' && main.lastTool === undefined && !anyRunning
  const hasFailed = main.apiError !== undefined
  // the error's own moment; an older state without it times the shake from the turn's end
  const errorAt = apiErrorAtOf(main)
  const cx = LEAF_W / 2
  // Everything moving here is timed from the last change it can see (its epoch): its own turn's start, end and
  // tools, its agents' starts and ends, its shells, and the windows they open.
  const epoch = settledEpochOf(
    [
      main.since,
      main.endedAt,
      main.toolSince,
      main.apiErrorAt,
      ...squad.agents.flatMap(a => [a.startedAt, a.endedAt]),
      ...own.flatMap(sh => [sh.startedAt, sh.endedAt]),
    ],
    [
      main.status === 'working' ? main.since + PULSE_MS : undefined,
      main.endedAt === undefined ? undefined : main.endedAt + MAIN_END_MS,
      errorAt === undefined ? undefined : errorAt + MAIN_END_MS,
      ...squad.agents.map(a => (a.endedAt === undefined ? undefined : a.endedAt + PULSE_MS)),
      ...own.map(sh => (sh.endedAt === undefined ? Math.max(sh.startedAt, sh.lastNewsAt ?? sh.startedAt) + SHELL_MS : sh.endedAt + SHELL_DONE_MS)),
    ],
    at,
  )
  // Its state began with its turn, or its own shell, while it works; with the turn's end while it waits.
  const runningShell = own.filter(sh => isShellRunning(sh, at)).reduce((latest, sh) => Math.max(latest, sh.startedAt), -Infinity)
  const start = isWorking ? (main.status === 'working' ? main.since : runningShell) : (main.endedAt ?? main.openedAt ?? main.since)
  // The figure stands a little right of the centre, clear of the tool badge at the box's top left.
  let claude = figure(
    'main',
    isWorking ? 'working' : 'idle',
    cx + 6,
    BASE,
    1,
    isMotionOn ? motionOf(start, epoch, leadTransition(squad, at, epoch, isWorking)) : undefined,
    // the hard hat and tongue: Claude is building the change itself, not a subagent
    isInTool && toolKindOf(main.lastTool) === 'edit',
  )
  if (isMotionOn && errorAt !== undefined && at - errorAt < MAIN_END_MS) {
    // a shake: the API cut the turn short
    claude = `<g>${claude}${shakeFrom(-secondsSince(errorAt, epoch))}</g>`
  }
  // the loops beside the figure, locked to their own starts as the figure's are
  const since = (from: number | undefined, markup: string): string => (isMotionOn && from !== undefined ? phased(markup, secondsSince(from, epoch)) : markup)
  const out: string[] = [
    `<rect x="${BOX.x}" y="${BOX.y}" width="${BOX.w}" height="${BOX.h}" rx="12" fill="${isWorking ? '#241a22' : '#1a1622'}" stroke="${isWorking || anyRunning ? LOOK.main.color : '#5a3a2a'}" stroke-width="2"/>`,
    claude,
    nameLabel('Claude', LOOK.main.color),
  ]
  if (isInTool) out.push(toolIcon(cx, BOX.y, toolKindOf(main.lastTool)))
  else if (isThinking) out.push(since(main.since, thoughtBubble(cx, BOX.y)))
  if (hasFailed) {
    out.push(cornerMark('!', '#ff5c5c'))
  } else if (main.endedOk === true && main.endedAt !== undefined && sinceEnd < MAIN_END_MS) {
    // the check fades as its window ends, so its going is no jump
    const mark = check(BOX.x + BOX.w - MARK_PAD - 8, BOX.y + MARK_PAD + 14, false)
    out.push(
      isMotionOn
        ? `<g>${mark}${shot('opacity', [1, 0], MARK_FADE_S, MAIN_END_MS / 1000 - MARK_FADE_S, -secondsSince(main.endedAt, epoch))}</g>`
        : mark,
    )
  }
  // the bar carries no call count: that would change the markup every few tool calls
  out.push(since(start, heartbeat(BOX.x + 14, BAR_Y, BOX.w - 28, LOOK.main.color, isWorking ? 'running' : undefined, 0)))

  return {
    key: 'drawing-claude',
    source: svgDoc('drawing-claude', LEAD_W, LEAF_H, FIGURE_DEFS, out.join('')),
    alt: t(isWorking ? 'alt.lead.working' : 'alt.lead.idle'),
    width: LEAD_W,
    height: LEAF_H,
  }
}

/**
 * A slot's one-shot, if one is under way: standing up to work as its task
 * lands (from its raised hand when woken to have its questions answered),
 * raising its hand as it ends asking, a jump and down to its seat as it ends
 * done, sitting down as it is stopped. A failure shakes instead.
 */
const slotTransition = (a: AgentRow | undefined, asks: boolean, at: number, epoch: number): Transition | undefined => {
  if (a === undefined) return undefined
  const pick = (): [Transition['kind'], number, number] | undefined => {
    if (a.status === 'running') return at - a.startedAt < PULSE_MS ? [a.answering === true ? 'answer' : 'stand', a.startedAt, LANDING_S] : undefined
    if (a.endedAt === undefined || at - a.endedAt >= PULSE_MS) return undefined
    if (asks) return ['ask', a.endedAt, 0]
    if (a.status === 'done') return ['finish', a.endedAt, 0]

    return a.status === 'stopped' ? ['sit', a.endedAt, 0] : undefined
  }
  const picked = pick()
  if (picked === undefined) return undefined
  const [kind, from, delay] = picked

  return { kind, delay, begin: -secondsSince(from, epoch) }
}

/** The stamps of what happened to some agents: their starts and ends. */
const agentEvents = (agents: readonly AgentRow[]): (number | undefined)[] => agents.flatMap(a => [a.startedAt, a.endedAt])

/** The windows some agents open: the pulse while one runs, the pulse and (for a slot) the afterglow after one ended. */
const agentWindows = (agents: readonly AgentRow[], withAfterglow: boolean): (number | undefined)[] =>
  agents.flatMap(a =>
    a.status === 'running'
      ? [a.startedAt + PULSE_MS]
      : a.endedAt === undefined
        ? []
        : [a.endedAt + PULSE_MS, withAfterglow ? a.endedAt + AFTERGLOW_MS : undefined],
  )

/** How a slot looks with `a` in it at `at`: its border, its box's fill, its name's colour and its bar's state. */
type SlotLook = { border: string; fill: string; name: string; bar: AgentStatus | undefined }

/**
 * A slot's look. Past its afterglow an ended agent rests: a done or stopped
 * slot like an empty one, a failed one keeps a dimmed red until the role runs
 * again. One that stopped to ask stays purple until it is woken.
 */
const slotLook = (role: Role, a: AgentRow | undefined, at: number): SlotLook => {
  const isRunning = a?.status === 'running'
  const isGlowing = a?.endedAt !== undefined && at - a.endedAt < AFTERGLOW_MS
  const isSettled = a !== undefined && !isRunning && !isGlowing
  const border =
    a === undefined
      ? '#2e2a3a'
      : isAsking(a)
        ? ASK
        : a.status === 'running'
          ? LOOK[role].color
          : a.status === 'failed'
            ? isSettled
              ? FAILED_RESTING
              : '#d9534f'
            : isSettled
              ? '#2e2a3a'
              : a.status === 'stopped'
                ? '#5d5a6b'
                : '#3d6b3d'

  return {
    border,
    fill: isRunning ? '#1a1d24' : '#16131e',
    name: isRunning ? LOOK[role].color : '#8a879c',
    bar: isSettled && a?.status !== 'failed' ? undefined : a?.status,
  }
}

/**
 * A slot's image: its look (slotLook), its figure, and while motion is on the
 * message of its pulse, dropping from above the top edge into the box as a
 * task lands and rising out of it as a report leaves. As a task lands the slot
 * keeps the look it had before (`prior`'s, the agent shown before this one
 * started; a woken agent's own asking look) until the envelope arrives. One
 * that stopped to ask has a "?" over it until it is woken.
 */
const slotLeaf = (slot: Slot, i: number, at: number, isMotionOn: boolean, epoch: number, prior?: AgentRow, roleModel?: string): Leaf => {
  const cx = LEAF_W / 2
  const a = slot.agent
  const isRunning = a?.status === 'running'
  const isGlowing = a?.endedAt !== undefined && at - a.endedAt < AFTERGLOW_MS
  const color = LOOK[slot.role].color
  const asks = a !== undefined && isAsking(a)
  const look = slotLook(slot.role, a, at)
  const pulse = isMotionOn ? pulseOf(a, at) : undefined
  const pulseFrom = pulse === 'out' ? a?.startedAt : a?.endedAt
  const pulseBegin = pulseFrom === undefined ? 0 : -secondsSince(pulseFrom, epoch)
  // the look before the task: a woken agent's own, asking; else the one shown before it, as of its start
  const before =
    pulse === 'out' && a !== undefined
      ? slotLook(slot.role, a.answering === true ? { ...a, status: 'done', endedAt: undefined, questions: a.questions ?? [] } : prior, a.startedAt)
      : undefined
  const recolor = (attr: 'fill' | 'stroke', to: string, from: string | undefined): string =>
    from === undefined ? '' : switched(attr, from, to, pulseBegin)
  const pose: Pose = isRunning ? 'working' : asks ? 'asking' : isGlowing && a?.status === 'done' ? 'done' : 'idle'
  const tip =
    a === undefined
      ? t('slot.idle', { name: roleName(slot.role) })
      : `${roleName(slot.role)}: ${a.description} (${asks ? t('ask.count', { n: a.questions?.length ?? 0 }) : statusText(a.status)})`
  // One-shot effects (the transitions, confetti, the shake) live only in the pulse window, timed from the slot's
  // last change (`epoch`): a redraw inside it resumes them where they are, and none outlives it.
  const ended = isMotionOn && a?.endedAt !== undefined && at - a.endedAt < PULSE_MS ? a.endedAt : undefined
  const burst = ended === undefined ? undefined : -secondsSince(ended, epoch)
  // Every slot moves: an empty one idles with its loops as drawn (its source never changes, so its frame runs on),
  // one with an agent has its loops timed from its run's start or its end.
  const start = a === undefined ? 0 : isRunning ? a.startedAt : (a.endedAt ?? a.startedAt)
  const motion = !isMotionOn
    ? undefined
    : a === undefined
      ? motionOf(start, epoch)
      : motionOf(start, epoch, slotTransition(a, asks, at, epoch), pose === 'done' && a.endedAt !== undefined ? secondsSince(a.endedAt, epoch) : undefined)
  let body = figure(slot.role, pose, cx, BASE, scaleOfModel(a?.model), motion)
  if (isGlowing && a?.status === 'failed') {
    // a shake and a red mark: something went wrong
    if (burst !== undefined) body = `<g>${body}${shakeFrom(burst)}</g>`
    body += cornerMark('!', '#ff5c5c')
  }
  if (asks) {
    body += cornerMark('?', ASK)
  } else if (burst !== undefined && a?.status === 'done') {
    body += confetti(cx, BOX.y + 50, burst)
  }
  if (pose === 'done') body += doneCorner(isMotionOn && a?.endedAt !== undefined ? secondsSince(a.endedAt, epoch) : undefined)
  // the box and the name hold the look they had until the task lands, then switch to running
  const boxSmil = recolor('fill', look.fill, before?.fill) + recolor('stroke', look.border, before?.border)
  const out: string[] = [
    `<g><title>${esc(tip)}</title>`,
    `<rect x="${BOX.x}" y="${BOX.y}" width="${BOX.w}" height="${BOX.h}" rx="12" fill="${look.fill}" stroke="${look.border}" stroke-width="2"${boxSmil === '' ? '/>' : `>${boxSmil}</rect>`}`,
    body,
    nameLabel(roleName(slot.role), look.name, recolor('fill', look.name, before?.name)),
  ]
  // the model an agent ran on, else the one its role is set to
  const model = familyOf(a?.model) ?? familyOf(roleModel)
  if (model !== undefined) out.push(pixelLabel(model.slice(0, 12), BOX.x + 9, BOX.y + 7, TAG_P, '#8a879c'))
  // under the name
  if (slot.running > 1) out.push(pixelLabel(`×${slot.running}`, cx, COUNT_Y, COUNT_P, color, 'middle'))
  const barAt = (status: AgentStatus | undefined): string => heartbeat(BOX.x + 14, BAR_Y, BOX.w - 28, color, status, a?.calls ?? 0)
  const bar = barAt(look.bar)
  out.push(isMotionOn && isRunning && a !== undefined ? phased(bar, secondsSince(a.startedAt, epoch)) : bar)
  if (before !== undefined && before.bar !== look.bar) {
    // the bar it had lies over the running one until the task lands, then fades off it
    out.push(`<g>${barAt(before.bar)}${shot('opacity', [1, 0], SWITCH_S, HOLD_S + LANDING_S, pulseBegin)}</g>`)
  }
  if (pulse !== undefined) {
    // the message, from above the top edge down into the box's top, or back up out of it
    out.push(message(`M${cx},-8 L${cx},${BOX.y + 18}`, pulse, pulseColorOf(a, pulse, color), pulseBegin))
  }
  out.push('</g>')

  const key = slot.role === 'other' ? `drawing-other-${a?.id ?? i}` : `drawing-${slot.role}`

  return {
    key,
    source: svgDoc(key, LEAF_W, LEAF_H, FIGURE_DEFS, out.join(''), SLOT_W, SLOT_H),
    alt: tip,
    width: SLOT_W,
    height: SLOT_H,
  }
}

/**
 * The drawing as its images. Each depends on `at` only through windows (a
 * pulse, an afterglow, the day a limit resets), and each only on its own part
 * of the team, so ticking seconds change no markup and a change to one agent
 * redraws that agent's image alone. With motion off every image is drawn
 * still: no SMIL at all, and no one-shot pieces that would stand frozen.
 */
export const teamDrawing = (
  squad: Team,
  at: number,
  u: Usage,
  isMotionOn = true,
  roleModels: Partial<Record<Role, string>> = {},
  restMs?: number,
): TeamDrawing => {
  const slots = slotsOf(squad)
  const isLive = isMotionOn && isAlive(squad, at)
  // Resting, the figures hold their still poses as with motion off: nothing is live, so no one-shot is under way.
  const isStill = !isMotionOn || isRestingAt(squad, at, restMs)
  const still = (leaf: Leaf): Leaf => (isStill ? { ...leaf, source: frozen(leaf.source) } : leaf)
  const ofSlot = (slot: Slot): AgentRow[] =>
    slot.role === 'other' ? (slot.agent === undefined ? [] : [slot.agent]) : squad.agents.filter(a => a.role === slot.role)
  // A slot changes as its own agents start and end and as their windows close.
  const slotEpoch = (slot: Slot): number => {
    const agents = ofSlot(slot)

    return settledEpochOf(agentEvents(agents), agentWindows(agents, true), at)
  }
  // The agent a slot showed before its own started, as slotsOf picks it: one of the role still running, else the last.
  const priorOf = (slot: Slot): AgentRow | undefined => {
    const a = slot.agent
    if (a === undefined || slot.role === 'other') return undefined
    const before = ofSlot(slot).filter(x => x.id !== a.id && x.startedAt <= a.startedAt)

    return before.find(x => x.status === 'running') ?? before[before.length - 1]
  }

  // The header changes with its figures (a reading, a compaction clearing them), as liveness flips, when the pane
  // opened, as the clock's minute turns and at midnight (a reset's day); not with any agent's change. Its width is fixed.
  const headerEpoch = settledEpochOf(
    [u.at, u.forgotAt, squad.main.openedAt, liveStretchOf(squad, at)],
    [Math.floor(at / 60_000) * 60_000, u.windows.some(w => w.resetsAt !== undefined) ? new Date(at).setHours(0, 0, 0, 0) : undefined],
    at,
  )
  const header = headerLeaf(u, at, isLive, isMotionOn, headerEpoch)

  return {
    header: still(header),
    lead: still(leadLeaf(squad, at, isMotionOn)),
    slots: slots.map((slot, i) => still(slotLeaf(slot, i, at, isMotionOn, slotEpoch(slot), priorOf(slot), roleModels[slot.role]))),
  }
}

/** The whole drawing's markup, its images one after another in the pane's order. */
export const drawTeam = (squad: Team, at: number, u: Usage, isMotionOn = true): string => {
  const d = teamDrawing(squad, at, u, isMotionOn)

  return [d.header, d.lead, ...d.slots].map(leaf => leaf.source).join('')
}

/** A failed slot's border once its afterglow is over: still red, dimmed, so the failure stays noticed. */
export const FAILED_RESTING = '#7a3434'

/** The bar under a figure: sweeping while it works, full and coloured once it ended. */
export const heartbeat = (x: number, y: number, w: number, color: string, status: AgentStatus | undefined, _calls = 0): string => {
  const h = 7
  const sweep = Math.min(30, w)
  const track = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="#26222f"/>`
  if (status === 'running') {
    // One block gliding to the end and back, the same on every redraw: no part of it grows with the work done,
    // so the markup stays put while the agent works and the motion never restarts or jumps back to the start.
    return (
      track +
      `<rect x="${x}" y="${y}" width="${sweep}" height="${h}" rx="${h / 2}" fill="${color}">` +
      `<animate attributeName="x" values="${x};${x + w - sweep};${x}" keyTimes="0;0.5;1" calcMode="spline" keySplines="0.45 0 0.55 1;0.45 0 0.55 1" dur="2.4s" repeatCount="indefinite"/></rect>`
    )
  }
  if (status === undefined) return track
  const fill = status === 'failed' ? '#d9534f' : status === 'stopped' ? '#5d5a6b' : '#4caf50'

  return track + `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="${fill}"/>`
}

/** The over-reading warning's text, for the drawing's badge and the pane's tooltip. */
export const overReadTitle = (reads: number): string => t('warn.overread.title', { n: reads })

/** The usage gauges in words, for a reader that cannot see the drawing. */
export const usageAlt = (u: Usage): string => {
  if (u.at === 0) return t('alt.usage.waiting')
  const eta = projectionOf(u.trail)
  const parts = [
    ...u.windows.map(w => `${windowName(w.kind)} ${percentText(w.percent)}`),
    ...(eta === undefined ? [] : [t('alt.usage.projection', { time: resetClock(eta, u.at) ?? '' })]),
    ...(u.context?.tokens === undefined
      ? []
      : [t('alt.usage.context', { used: roundTokens(u.context.tokens), window: roundTokens(u.context.window) })]),
  ]

  return `${parts.join(', ')}.`
}
