import { TILES } from '../data/provinces.ts'
import { GHOSTS, TOY, type ToyId, type Toys } from './render.ts'

const SHARP_R = 90 // tile radius in CSS px up to which toys are sharp: zoom 4 on a phone

async function rasterise(id: ToyId, scale: number): Promise<ImageBitmap> {
  const svg = new Image()
  await new Promise((resolve, reject) => {
    svg.onload = resolve
    svg.onerror = reject
    svg.src = `${import.meta.env.BASE_URL}landmarks/${id}.svg`
  })
  // Through a canvas: how createImageBitmap treats SVG differs between browsers and versions (webkit.org/b/260000).
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(TOY.width * scale)
  canvas.height = Math.round(TOY.height * scale)
  canvas.getContext('2d')!.drawImage(svg, 0, 0, canvas.width, canvas.height)
  return createImageBitmap(canvas)
}

/** Every toy the map can show. One that fails to load is missing from the result. */
export async function loadSprites(dpr: number): Promise<Toys> {
  const toys: Toys = new Map()
  const ids = new Set<ToyId>([...TILES.map(t => t.landmark), ...GHOSTS])
  await Promise.all([...ids].map(async id => {
    try {
      toys.set(id, await rasterise(id, TOY.scale * SHARP_R * dpr))
    } catch {
      // the tile stays without its toy
    }
  }))
  return toys
}
