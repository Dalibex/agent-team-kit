// The clock's image: the system's local time as HH:MM in the pixel lettering, the date under it.
// Pure: it draws what `at` says, so the pane redraws it once a minute and never on the 1 s tick.

import type { Leaf } from './drawing'
import { t } from './i18n'
import { BRAND, neonWord, wordWidth } from './look'

/** Same size and box as an agent's image (Claude's), so the clock sits beside it. */
const W = 140
const H = 130
const BOX = { x: 4, y: 2, w: W - 8, h: H - 4 }
const P = 3.5
const DATE_MUTED = '#8f8bb0'

const twoDigits = (n: number): string => String(n).padStart(2, '0')
const index = <T extends number>(n: number): T => n as T

/**
 * The clock at `at` (epoch ms), in the local time zone. Two instants in the
 * same minute (and day) draw the same source; nothing in it moves.
 */
export const clockLeaf = (at: number): Leaf => {
  const when = new Date(at)
  const time = `${twoDigits(when.getHours())}:${twoDigits(when.getMinutes())}`
  const day = when.getDay()
  const month = when.getMonth()
  const date = t('clock.date', {
    day: t(`clock.dayFull.${index<0 | 1 | 2 | 3 | 4 | 5 | 6>(day)}`),
    d: when.getDate(),
    month: t(`clock.month.${index<0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11>(month)}`),
  })
  const shortDate = `${t(`day.${index<0 | 1 | 2 | 3 | 4 | 5 | 6>(day)}`)} ${when.getDate()} ${t(`clock.mon.${index<0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11>(month)}`)}`
  const w = wordWidth(time, P)
  const x = (W - w) / 2
  const y = 40
  const defs =
    `<linearGradient id="dx-ink" gradientUnits="userSpaceOnUse" x1="${x}" y1="0" x2="${x + w}" y2="0">` +
    BRAND.map((c, i) => `<stop offset="${(i / (BRAND.length - 1)).toFixed(2)}" stop-color="${c}"/>`).join('') +
    '</linearGradient>' +
    '<filter id="dx-glow" x="-20%" y="-60%" width="140%" height="220%"><feGaussianBlur stdDeviation="2.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>'
  const body =
    `<rect x="${BOX.x}" y="${BOX.y}" width="${BOX.w}" height="${BOX.h}" rx="12" fill="#1a1622" stroke="#5a3a2a" stroke-width="2"/>` +
    neonWord(time, x, y, P) +
    `<text x="${W / 2}" y="${y + 7 * P + 30}" text-anchor="middle" font-size="12" fill="${DATE_MUTED}">${shortDate}</text>`

  return {
    key: 'drawing-clock',
    source:
      `<svg xmlns="http://www.w3.org/2000/svg" id="drawing-clock" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="ui-monospace, Menlo, Consolas, monospace">` +
      `<defs>${defs}</defs>${body}</svg>`,
    alt: t('clock.alt', { time, date }),
    width: W,
    height: H,
  }
}
