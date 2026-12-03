// The header's clock: the system's local time and date as one line of text.
// Pure: it reads what `at` says, so the header draws it again once a minute and never on the 1 s tick.

import { t } from './i18n'

const twoDigits = (n: number): string => String(n).padStart(2, '0')
const index = <T extends number>(n: number): T => n as T

/** The clock at `at` (epoch ms), in the local time zone: the time, the whole line (`21:55 · jue 3 dic`) and its words for the alt text. Two instants in the same minute give the same parts. */
export const clockParts = (at: number): { time: string; date: string; line: string; alt: string } => {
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

  return { time, date: shortDate, line: `${time} · ${shortDate}`, alt: t('clock.alt', { time, date }) }
}
