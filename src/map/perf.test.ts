import { expect, test } from 'vitest'
import { verdict } from './perf.ts'

const steady = (ms: number, count = 150): number[] => Array(count).fill(ms)
const idle = steady(16.7, 30)
const judge = (frames: number[], more = {}) => verdict({ idle, runs: [{ frames: steady(16.7) }, { frames }], hidden: false, ...more })

test('pass: 95% of the frames of every run fit in 17 ms', () => {
  expect(judge([...steady(16.7, 95), ...steady(33.3, 5)])).toEqual({ kind: 'pass', limit: 17 })
  expect(judge(steady(8.3)).kind).toBe('pass')
})

test('fail: one run with more slow frames is enough', () => {
  expect(judge([...steady(16.7, 94), ...steady(33.3, 6)])).toEqual({ kind: 'fail', limit: 17 })
  expect(judge(steady(17.4)).kind).toBe('fail')
})

test('interrupted: the page was hidden or a frame took over a second, however good the rest is', () => {
  expect(judge(steady(16.7), { hidden: true }).kind).toBe('interrupted')
  expect(judge([...steady(16.7, 20), 20_000]).kind).toBe('interrupted')
  expect(judge([...steady(16.7, 20), 1000]).kind).not.toBe('interrupted')
  expect(verdict({ idle: [...idle, 1500], runs: [], hidden: false }).kind).toBe('interrupted')
})

test('limited: frames are slow even with nothing to draw', () => {
  expect(judge(steady(33.3), { idle: steady(33.3, 15) }).kind).toBe('limited')
  expect(judge(steady(33.3), { idle: [...steady(16.7, 20), ...steady(33.3, 5)] }).kind).toBe('fail') // a hiccup is no limit
})

test('a clock that counts whole ms gets 1 ms more, and no more than that', () => {
  const whole = (last: number) => verdict({ idle: steady(17, 30), runs: [{ frames: [...steady(16, 50), ...steady(17, 80), ...steady(last, 20)] }], hidden: false })
  expect(whole(18)).toEqual({ kind: 'pass', limit: 18 })
  expect(whole(19).kind).toBe('fail')
  expect(judge([...steady(16.7, 100), ...steady(18, 50)]).kind).toBe('fail') // one fraction proves a fine clock
})
