import { expect, test } from 'vitest'
import { hexCorners, hitTest, tileCenter } from './geometry'

const back = { id: 'back', center: { x: 0, y: 0 }, height: 6 }
const front = { id: 'front', center: { x: 0, y: 24.94 }, height: 40 } // r = 20

test('odd columns sit half a row lower', () => {
  expect(tileCenter({ col: 1, row: 0 }, 20).y).toBeCloseTo(tileCenter({ col: 0, row: 0 }, 20).y + 12.47, 1)
})
test('columns are 1.5r apart and rows one squashed hex apart', () => {
  const p = tileCenter({ col: 2, row: 1 }, 20)
  expect(p.x).toBe(60)
  expect(p.y).toBeCloseTo(24.94, 1)
})
test('corners start at the right and go clockwise, y squashed', () => {
  const c = hexCorners({ x: 10, y: 5 }, 20)
  expect(c).toHaveLength(6)
  expect(c[0]).toEqual({ x: 30, y: 5 })
  expect(c[1].x).toBeCloseTo(20)
  expect(c[1].y).toBeCloseTo(17.47, 1) // below the centre: clockwise on screen
  expect(c[3].x).toBeCloseTo(-10)
})
test('tap on a top face returns that tile', () => expect(hitTest({ x: 0, y: -6 }, [back], 20)).toBe('back'))
test('a tall front tile wins where it covers the one behind', () =>
  expect(hitTest({ x: 0, y: -6 }, [back, front], 20)).toBe('front'))
test('tap on a side face counts', () => expect(hitTest({ x: 0, y: 20 }, [front], 20)).toBe('front'))
test('the gap beside a slanted edge is not the tile', () =>
  expect(hitTest({ x: 19, y: 9 }, [back], 20)).toBeNull())
test('sea returns null', () => expect(hitTest({ x: 300, y: 300 }, [back, front], 20)).toBeNull())
