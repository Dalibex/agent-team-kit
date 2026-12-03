import { expect } from 'claude-code/testing'
import { test } from './support'

import { clockLeaf } from '../hooks/clock'
import { LEAF_H, LEAF_W } from '../hooks/drawing'
import { CATALOG, setLanguage } from '../hooks/i18n'

// 3 December 2026, local time: the zone is the machine's, so the tests build their dates the same way
const at = (h: number, m: number, s = 0, ms = 0): number => new Date(2026, 11, 3, h, m, s, ms).getTime()

test('the same minute draws the same image, the next minute a different one', () => {
  setLanguage('en')
  expect(clockLeaf(at(15, 42, 1)).source).toBe(clockLeaf(at(15, 42, 59, 999)).source)
  expect(clockLeaf(at(15, 42, 59, 999)).source).not.toBe(clockLeaf(at(15, 43)).source)
})

test('it draws the local hours and minutes, zero-padded, in the pixel lettering', () => {
  setLanguage('en')
  expect(clockLeaf(at(9, 5)).alt).toContain('09:05')
  expect(clockLeaf(at(0, 0)).alt).toContain('00:00')
  expect(clockLeaf(at(23, 59)).alt).toContain('23:59')
  // pixel rects, not text: 09:05 is five glyphs of rects and no <text> for the time
  const source = clockLeaf(at(9, 5)).source
  expect(source).toContain('<rect')
  expect(source).not.toContain('>09:05<')
  expect(source).toContain('>Thu 3 Dec<')
})

test('it is a leaf the size of Claude\'s, and nothing in it moves', () => {
  const leaf = clockLeaf(at(15, 42))
  expect(leaf.key).toBe('drawing-clock')
  expect(leaf.width).toBe(LEAF_W)
  expect(leaf.height).toBe(LEAF_H)
  expect(leaf.source).toContain('id="drawing-clock"')
  expect(leaf.source).not.toContain('<animate')
})

test('the alt text is in English and in Spanish', () => {
  setLanguage('en')
  expect(clockLeaf(at(15, 42)).alt).toBe('Clock: 15:42, Thursday 3 December')
  setLanguage('es')
  expect(clockLeaf(at(15, 42)).alt).toBe('Reloj: 15:42, jueves 3 de diciembre')
  expect(clockLeaf(at(15, 42)).source).toContain('>jue 3 dic<')
  setLanguage('en')
})

test('both tables carry every clock text', () => {
  for (const key of Object.keys(CATALOG.en).filter(k => k.startsWith('clock.'))) {
    expect(CATALOG.es[key as keyof typeof CATALOG.es]).toBeDefined()
  }
})
