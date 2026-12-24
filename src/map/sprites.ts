import { TILES } from '../data/provinces.ts'
import { MAX_ZOOM } from './camera.ts'
import { GHOSTS, TOY, type ToyId } from './render.ts'

const IDS = [...new Set<ToyId>([...TILES.map(t => t.landmark), ...GHOSTS])]
const MIN_R = 90 // tile radius in CSS px up to which toys are sharp on any screen
// shortcut: an open tile gets a radius of 120 to 130 px on a phone and shows its toy enlarged, raise MIN_R there if that looks soft and memory allows
const PHONE_R = 25 // r at zoom 1 up to which a screen counts as a phone
const MAX_BYTES = 32e6 // of all toys together

/** Device px per toy unit: on larger screens sharp as large as an open tile may get, within the memory cap. r: tile radius at zoom 1. */
export const toyScale = (r: number, dpr: number) => Math.min(
  TOY.scale * (r > PHONE_R ? r * MAX_ZOOM : MIN_R) * dpr,
  Math.sqrt(MAX_BYTES / (4 * IDS.length * TOY.width * TOY.height)),
)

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

/** Hands over each toy the map can show as soon as it is ready. One that fails to load never comes. */
export async function loadSprites(r: number, dpr: number, onToy: (id: ToyId, toy: ImageBitmap) => void): Promise<void> {
  const scale = toyScale(r, dpr)
  await Promise.all(IDS.map(async id => {
    try {
      onToy(id, await rasterise(id, scale))
    } catch {
      // the tile stays without its toy
    }
  }))
}
