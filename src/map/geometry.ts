export const TILT = 0.72
export type Point = { x: number; y: number }
export type Cell = { col: number; row: number } // row grows southwards

export function tileCenter(c: Cell, r: number): Point {
  return { x: 1.5 * r * c.col, y: (c.row + (c.col & 1) / 2) * Math.sqrt(3) * r * TILT }
}

export function hexCorners(center: Point, r: number): Point[] {
  return Array.from({ length: 6 }, (_, i) => {
    const a = (i * Math.PI) / 3
    return { x: center.x + r * Math.cos(a), y: center.y + r * Math.sin(a) * TILT }
  })
}

export type Placed = { id: string; center: Point; height: number } // height: on-screen px, raised

export function hitTest(p: Point, tiles: Placed[], r: number): string | null {
  const half = (Math.sqrt(3) / 2) * r * TILT
  const frontFirst = [...tiles].sort((a, b) => b.center.y - a.center.y)
  const hit = frontFirst.find(({ center, height }) => {
    const dx = Math.abs(p.x - center.x)
    if (dx > r) return false
    // vertical half-extent of the hexagon at dx; top face and sides are that slice swept up by height
    const e = half * Math.min(1, (2 * (r - dx)) / r)
    return p.y >= center.y - height - e && p.y <= center.y + e
  })
  return hit?.id ?? null
}
