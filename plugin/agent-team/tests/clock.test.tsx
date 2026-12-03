import { expect } from 'claude-code/testing'
import { test } from './support'

import { clockParts } from '../hooks/clock'
import { CATALOG, setLanguage } from '../hooks/i18n'

// 3 December 2026, local time: the zone is the machine's, so the tests build their dates the same way
const at = (h: number, m: number, s = 0, ms = 0): number => new Date(2026, 11, 3, h, m, s, ms).getTime()

test('the same minute gives the same parts, the next minute different ones', () => {
  setLanguage('en')
  expect(clockParts(at(15, 42, 1))).toEqual(clockParts(at(15, 42, 59, 999)))
  expect(clockParts(at(15, 42, 59, 999)).line).not.toBe(clockParts(at(15, 43)).line)
})

test('it reads the local hours and minutes, zero-padded, then the short date, on one line', () => {
  setLanguage('en')
  expect(clockParts(at(9, 5)).time).toBe('09:05')
  expect(clockParts(at(0, 0)).time).toBe('00:00')
  expect(clockParts(at(23, 59)).time).toBe('23:59')
  expect(clockParts(at(21, 55)).line).toBe('21:55 · Thu 3 Dec')
  setLanguage('es')
  expect(clockParts(at(21, 55)).line).toBe('21:55 · jue 3 dic')
  setLanguage('en')
})

test('the alt text is in English and in Spanish', () => {
  setLanguage('en')
  expect(clockParts(at(15, 42)).alt).toBe('Clock: 15:42, Thursday 3 December')
  setLanguage('es')
  expect(clockParts(at(15, 42)).alt).toBe('Reloj: 15:42, jueves 3 de diciembre')
  setLanguage('en')
})

test('both tables carry every clock text', () => {
  for (const key of Object.keys(CATALOG.en).filter(k => k.startsWith('clock.'))) {
    expect(CATALOG.es[key as keyof typeof CATALOG.es]).toBeDefined()
  }
})
