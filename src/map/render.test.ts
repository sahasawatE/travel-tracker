import { expect, test } from 'vitest'
import { TILES } from '../data/provinces.ts'
import { hitTest } from './geometry.ts'
import { labelBoxes, placeTiles, type Scene, tileHeight } from './render.ts'

test('height grows by one layer per trip and stops at five', () => {
  expect(tileHeight(0, 20)).toBeCloseTo(6)
  expect(tileHeight(1, 20)).toBeCloseTo(12.8)
  expect(tileHeight(3, 20)).toBeCloseTo(26.4)
})

test('taps use the drawn heights: the raised top of a stack is the stack, not the tile behind', () => {
  const view = { width: 390, height: 844, r: 20 }
  const cam = { x: 200, y: 200, zoom: 1 }
  const tiles: Scene['tiles'] = { 'TH-50': { layers: Array(5).fill('friends'), count: 5, landmark: null } }
  const cm = TILES.find(t => t.id === 'TH-50')!
  const top = {
    x: view.width / 2 + cm.pos.x * 20 - 200,
    y: view.height / 2 + cm.pos.y * 20 - 200 - tileHeight(5, 20) - 5,
  }
  expect(hitTest(top, placeTiles({ tiles, selected: null }, cam, view), 20)).toBe('TH-50')
  expect(hitTest(top, placeTiles({ tiles: {}, selected: null }, cam, view), 20)).not.toBe('TH-50')
})

const overlaps = (a: number[], b: number[]) =>
  a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3]

test('labels never overlap; when crowded the tile nearest the viewer keeps its label', () => {
  const spots = Array.from({ length: 12 }, (_, i) => ({ text: `t${i}`, x: 100 + (i % 3) * 20, y: 100 + i * 6, foot: 20, width: 60 }))
  const boxes = labelBoxes(spots, 15, [])
  expect(boxes.length).toBeGreaterThan(1)
  expect(boxes.length).toBeLessThan(12)
  expect(boxes[0].text).toBe('t11')
  const rects = boxes.map(b => [b.x, b.y, b.width, b.height])
  rects.forEach((a, i) => rects.slice(i + 1).forEach(b => expect(overlaps(a, b)).toBe(false)))
})

test('a label takes the side that hides no visited tile', () => {
  const spot = { text: 'a', x: 100, y: 100, foot: 20, width: 50 }
  expect(labelBoxes([spot], 20, [])[0].x).toBeGreaterThan(100)
  expect(labelBoxes([spot], 20, [{ x: 140, y: 95, foot: 20, weight: 10 }])[0].x + 50).toBeLessThan(100)
})

test('a label that would be cut off at the screen edge moves to another side', () => {
  const spot = { text: 'a', x: 30, y: 100, foot: 20, width: 50 }
  const [box] = labelBoxes([spot], 20, [], [], 0, 60)
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(60)
  expect(labelBoxes([spot], 20, [], [], 0, 40)).toEqual([])
})
