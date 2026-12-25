import { expect, test } from 'vitest'
import { type ColorId, COLORS } from '../map/render.ts'
import { chipColors } from './colors.ts'

const NEW: ColorId[] = ['orange', 'purple', 'sky'], ALL: ColorId[] = ['friends', 'family', 'solo', ...NEW]
const INK = '#101a4d', SEA = '#2444c4', WATER = { SEA, DEEP: '#2a4bcd', SHALLOW: '#3a60e2' } // as in render.ts
const linear = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
const times = (m: number[][], v: number[]) => m.map(row => row.reduce((sum, k, i) => sum + k * v[i], 0))

function contrast(a: string, b: string) {
  const [low, high] = [a, b].map(c => times([[0.2126, 0.7152, 0.0722]], linear(c))[0]).sort((x, y) => x - y)
  return (high + 0.05) / (low + 0.05)
}

test('the words on a chip, switched on or as a badge, have a contrast of 4.5:1 in every colour', () => {
  for (const id of ALL) {
    const { '--top': top, '--pale': pale } = chipColors(id)
    expect(contrast(top, INK), id).toBeGreaterThanOrEqual(4.5)
    expect(contrast(pale, INK), id).toBeGreaterThanOrEqual(4.5)
  }
})

test('the first three colours look on the screens as they always did', () => {
  expect(chipColors('friends')).toEqual({ '--top': '#ff5c9a', '--side': '#ab1c62', '--pale': '#ffdeeb', '--switch': '#ee3f84' })
  expect(chipColors('family')).toEqual({ '--top': '#ffc52e', '--side': '#b96f06', '--pale': '#fff3d5', '--switch': '#f2a91a' })
  expect(chipColors('solo')).toEqual({ '--top': '#22cf9d', '--side': '#087a6b', '--pale': '#d3f5eb', '--switch': '#12b48c' })
})

// Machado, Oliveira and Fernandes 2009, at full severity, for linear RGB
const EYES = {
  normal: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritanopia: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
}
/** OKLab, where equal distances look about equally different: bottosson.github.io/posts/oklab */
function oklab(rgb: number[]) {
  const lms = times([[0.4122214708, 0.5363325363, 0.0514459929], [0.2119034982, 0.6806995451, 0.1073969566], [0.0883024619, 0.2817188376, 0.6299787005]], rgb.map(v => Math.max(0, Math.min(1, v))))
  return times([[0.2104542553, 0.793617785, -0.0040720468], [1.9779984951, -2.428592205, 0.4505937099], [0.0259040371, 0.7827717662, -0.808675766]], lms.map(Math.cbrt))
}

test.each(Object.entries(EYES))('the new colours differ from the sea, white tiles and all others: %s', (_, eye) => {
  const look = (c: string) => oklab(times(eye, linear(c)))
  const others = { sea: SEA, white: COLORS.none.top, ...Object.fromEntries(ALL.map(id => [id, COLORS[id].top])) } as Record<string, string>
  for (const id of NEW) for (const [other, color] of Object.entries(others)) {
    if (other === id) continue
    const a = look(COLORS[id].top), b = look(color)
    expect(Math.hypot(...a.map((v, i) => v - b[i])), `${id} and ${other}`).toBeGreaterThan(0.09) // the two blues of the water are 0.08 apart
  }
})

/** CIELAB for D65, from linear RGB. */
function lab(rgb: number[]) {
  const [x, y, z] = times([[0.4124564, 0.3575761, 0.1804375], [0.2126729, 0.7151522, 0.072175], [0.0193339, 0.119192, 0.9503041]], rgb.map(v => Math.max(0, Math.min(1, v))))
    .map((v, i) => v / [0.95047, 1, 1.08883][i]).map(v => (v > 216 / 24389 ? Math.cbrt(v) : (v * 24389 / 27 + 16) / 116))
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
}
/** CIEDE2000, checked below with pairs from Sharma, Wu and Dalal 2005. */
function difference([l1, a1, b1]: number[], [l2, a2, b2]: number[]) {
  const rad = Math.PI / 180, bent = (c: number) => Math.sqrt(c ** 7 / (c ** 7 + 25 ** 7))
  const g = 1 + 0.5 * (1 - bent((Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2))
  const c1 = Math.hypot(g * a1, b1), c2 = Math.hypot(g * a2, b2), c = (c1 + c2) / 2
  const hue = (a: number, b: number) => (Math.atan2(b, g * a) / rad + 360) % 360, h1 = hue(a1, b1), h2 = hue(a2, b2)
  const far = Math.abs(h2 - h1) > 180, turn = !c1 || !c2 ? 0 : far ? h2 - h1 - 360 * Math.sign(h2 - h1) : h2 - h1
  const h = !c1 || !c2 ? h1 + h2 : far ? (h1 + h2 + (h1 + h2 < 360 ? 360 : -360)) / 2 : (h1 + h2) / 2
  const t = 1 - 0.17 * Math.cos((h - 30) * rad) + 0.24 * Math.cos(2 * h * rad) + 0.32 * Math.cos((3 * h + 6) * rad) - 0.2 * Math.cos((4 * h - 63) * rad)
  const l = ((l1 + l2) / 2 - 50) ** 2, dl = (l2 - l1) / (1 + 0.015 * l / Math.sqrt(20 + l)), dc = (c2 - c1) / (1 + 0.045 * c)
  const dh = 2 * Math.sqrt(c1 * c2) * Math.sin(turn / 2 * rad) / (1 + 0.015 * c * t)
  return Math.sqrt(dl ** 2 + dc ** 2 + dh ** 2 - 2 * bent(c) * Math.sin(60 * Math.exp(-(((h - 275) / 25) ** 2)) * rad) * dc * dh)
}

test.each([
  [[50, 2.6772, -79.7751], [50, 0, -82.7485], 2.0425],
  [[50, 2.5, 0], [73, 25, -18], 27.1492],
  [[60.2574, -34.0099, 36.2677], [60.4626, -34.1751, 39.4387], 1.2644],
  [[22.7233, 20.0904, -46.694], [23.0331, 14.973, -42.5619], 2.0373],
])('the colour difference of %j and %j is %d', (a, b, is) => expect(difference(a, b)).toBeCloseTo(is, 4))

test.each(Object.entries(EYES))('every face of the new colours stands out from the water: %s', (_, eye) => {
  const look = (c: string) => lab(times(eye, linear(c)))
  for (const id of NEW) {
    const { top, rim, sides: [left, front, right] } = COLORS[id]
    for (const [face, color] of Object.entries({ top, rim, left, front, right })) for (const [water, blue] of Object.entries(WATER)) {
      expect(difference(look(color), look(blue)), `${id} ${face} and ${water}`).toBeGreaterThanOrEqual(10)
    }
  }
})

// Lower layers show only their sides. Not among the first three colours: friends and solo, fixed long before, are alike to deuteranopic eyes.
test.each(Object.entries(EYES))('each side of the new colours differs from that side of all others: %s', (_, eye) => {
  const look = (c: string) => lab(times(eye, linear(c)))
  for (const id of NEW) for (const other of ALL) for (const i of [0, 1, 2]) {
    if (other === id) continue
    expect.soft(difference(look(COLORS[id].sides[i]), look(COLORS[other].sides[i])), `${id} and ${other}, ${['left', 'front', 'right'][i]}`).toBeGreaterThanOrEqual(10)
  }
})

test('a stack of a new colour reads as one solid: its faces darken from the top to the right', () => {
  for (const id of NEW) {
    const { top, rim, sides, groove } = COLORS[id], light = [rim, top, ...sides, groove].map(c => lab(linear(c))[0])
    for (let i = 1; i < light.length; i++) expect(light[i - 1] - light[i], `${id} ${i}`).toBeGreaterThan(2)
  }
})
