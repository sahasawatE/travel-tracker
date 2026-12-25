import { expect, test } from 'vitest'
import { type ColorId, COLORS } from '../map/render.ts'
import { chipColors } from './colors.ts'

const NEW: ColorId[] = ['orange', 'purple', 'sky'], ALL: ColorId[] = ['friends', 'family', 'solo', ...NEW]
const INK = '#101a4d', SEA = '#2444c4'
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
