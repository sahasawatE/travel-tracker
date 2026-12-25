import type { CSSProperties } from 'react'
import { type ColorId, COLORS, mix } from '../map/render.ts'

/** The colours of a group for app.css. */
export function chipColors(color: ColorId): CSSProperties & Record<`--${string}`, string> {
  const { top, sides } = COLORS[color]
  return { '--top': top, '--side': sides[2], '--pale': mix(top, '#ffffff', 0.8), '--switch': sides[0] }
}
