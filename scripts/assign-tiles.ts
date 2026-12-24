// Writes src/data/provinces.ts: one hex tile per province. Run with `pnpm tiles`; same input, same output.
// Method ported from design/source/assign_check.py, grid from design/source/c_b.py.
// Names, ISO 3166-2:TH codes and capital coordinates (2 decimals): Wikidata properties P300, P36 and P625,
// via https://query.wikidata.org/sparql, checked 2026-12-24. Bangkok has no capital there, so its own point is used.
// Koh Samui is Wikidata Q270375, Koh Chang (Trat) is Q941265.
import { writeFileSync } from 'node:fs'
import { TILT, tileCenter, type Cell, type Point } from '../src/map/geometry.ts'

// code name lon lat landmark
const PROVINCES = `
10 กรุงเทพมหานคร 100.52 13.75 bangkok
11 สมุทรปราการ 100.60 13.60 city
12 นนทบุรี 100.52 13.87 city
13 ปทุมธานี 100.48 14.05 city
14 พระนครศรีอยุธยา 100.58 14.36 ayutthaya
15 อ่างทอง 100.46 14.59 field
16 ลพบุรี 100.63 14.80 temple
17 สิงห์บุรี 100.40 14.89 field
18 ชัยนาท 100.13 15.19 field
19 สระบุรี 100.91 14.53 temple
20 ชลบุรี 100.98 13.36 beach
21 ระยอง 101.28 12.67 beach
22 จันทบุรี 102.10 12.61 forest
23 ตราด 102.51 12.24 beach
24 ฉะเชิงเทรา 101.07 13.69 temple
25 ปราจีนบุรี 101.37 14.06 forest
26 นครนายก 101.22 14.20 forest
27 สระแก้ว 102.06 13.82 field
30 นครราชสีมา 102.08 14.97 khaoyai
31 บุรีรัมย์ 103.10 14.99 temple
32 สุรินทร์ 103.49 14.89 field
33 ศรีสะเกษ 104.33 15.11 temple
34 อุบลราชธานี 104.86 15.23 temple
35 ยโสธร 104.14 15.80 field
36 ชัยภูมิ 102.03 15.81 mountain
37 อำนาจเจริญ 104.62 15.88 field
38 บึงกาฬ 103.66 18.37 forest
39 หนองบัวลำภู 102.44 17.20 mountain
40 ขอนแก่น 102.83 16.43 khonkaen
41 อุดรธานี 102.79 17.43 city
42 เลย 101.73 17.49 loei
43 หนองคาย 102.75 17.88 temple
44 มหาสารคาม 103.30 16.18 field
45 ร้อยเอ็ด 103.65 16.05 field
46 กาฬสินธุ์ 103.50 16.43 field
47 สกลนคร 104.15 17.16 temple
48 นครพนม 104.78 17.41 temple
49 มุกดาหาร 104.72 16.54 mountain
50 เชียงใหม่ 98.98 18.79 chiangmai
51 ลำพูน 99.01 18.58 temple
52 ลำปาง 99.50 18.30 temple
53 อุตรดิตถ์ 100.09 17.63 forest
54 แพร่ 100.14 18.15 forest
55 น่าน 100.78 18.79 nan
56 พะเยา 99.90 19.17 mountain
57 เชียงราย 99.83 19.91 temple
58 แม่ฮ่องสอน 97.97 19.30 mountain
60 นครสวรรค์ 100.14 15.71 city
61 อุทัยธานี 100.03 15.38 forest
62 กำแพงเพชร 99.52 16.48 temple
63 ตาก 99.12 16.87 mountain
64 สุโขทัย 99.82 17.01 temple
65 พิษณุโลก 100.26 16.82 temple
66 พิจิตร 100.35 16.44 field
67 เพชรบูรณ์ 101.15 16.42 mountain
70 ราชบุรี 99.82 13.54 mountain
71 กาญจนบุรี 99.53 14.02 kanchanaburi
72 สุพรรณบุรี 100.12 14.47 field
73 นครปฐม 100.06 13.82 temple
74 สมุทรสาคร 100.28 13.55 city
75 สมุทรสงคราม 100.00 13.41 field
76 เพชรบุรี 99.95 13.11 temple
77 ประจวบคีรีขันธ์ 99.80 11.81 beach
80 นครศรีธรรมราช 99.96 8.44 temple
81 กระบี่ 98.92 8.06 krabi
82 พังงา 98.53 8.46 beach
83 ภูเก็ต 98.40 7.89 phuket
84 สุราษฎร์ธานี 99.33 9.14 forest
85 ระนอง 98.64 9.96 forest
86 ชุมพร 99.18 10.49 beach
90 สงขลา 100.60 7.21 beach
91 สตูล 100.07 6.61 beach
92 ตรัง 99.61 7.56 beach
93 พัทลุง 100.08 7.62 field
94 ปัตตานี 101.25 6.87 temple
95 ยะลา 101.28 6.54 mountain
96 นราธิวาส 101.82 6.43 beach
`

// The 76 land cells of layout() in c_b.py as col:row, rows flipped to grow southwards.
const LAND = `4:12 4:13 4:14 3:14 3:15 7:9 10:9 4:9 5:9 6:9 8:9 12:9 3:16 4:6 6:7 8:10 9:8 10:7 11:8
3:6 3:5 3:4 3:3 4:8 4:4 5:18 5:7 5:6 5:5 5:4 7:7 7:6 8:8 8:6 9:7 9:6 11:7 2:5
3:8 4:17 4:10 4:7 4:5 5:8 5:3 6:19 6:10 6:8 7:10 7:8 8:7 10:8 10:6 11:6 6:6 7:19 9:9
2:4 4:11 6:4 9:5 12:8 3:9 4:3 5:10 6:5 8:11 5:17 7:11 8:12 3:17 3:7 4:18 10:5 11:9 4:16`

// Same grid as c_b.py: origin and tile radius in degrees.
const RR = 0.47, LO0 = 96.6, LA0 = 5.1357
// Islands drawn off the grid, placed beside their real neighbours on the board (not at their true lon/lat),
// at least 1.9 tile radii from any other tile.
const ISLANDS: Record<string, [lon: number, lat: number]> = {
  'TH-83': [97.91, 9.2],
  'TH-84-samui': [100.23, 10.41],
  'TH-23-chang': [101.75, 11.45],
}
// Pairs of province ids whose cells are swapped after matching, where the result reads wrong.
const OVERRIDES: [string, string][] = [
  ['TH-10', 'TH-11'], // Bangkok must touch Nonthaburi, Pathum Thani and Samut Prakan
]

const provinces = PROVINCES.trim().split('\n').map(line => {
  const [code, name, lon, lat, landmark] = line.split(' ')
  const id = `TH-${code}`
  return { id, name, provinceId: id, lon: Number(lon), lat: Number(lat), landmark }
})
const cells: Cell[] = LAND.split(/\s+/).map(s => {
  const [col, row] = s.split(':').map(Number)
  return { col, row }
})
const centre = ({ col, row }: Cell) => [LO0 + col * 1.5 * RR, LA0 + (21 - row - (col & 1) / 2) * Math.sqrt(3) * RR]

/** Hungarian algorithm: for a square cost matrix, the column of each row with the least total cost. */
function assign(a: number[][]): number[] {
  const n = a.length
  const u = Array(n + 1).fill(0), v = Array(n + 1).fill(0), p = Array(n + 1).fill(0), way = Array(n + 1).fill(0)
  for (let i = 1; i <= n; i++) {
    p[0] = i
    let j0 = 0
    const min = Array(n + 1).fill(Infinity), used = Array(n + 1).fill(false)
    do {
      used[j0] = true
      const i0 = p[j0]
      let d = Infinity, j1 = 0
      for (let j = 1; j <= n; j++) {
        if (used[j]) continue
        const c = a[i0 - 1][j - 1] - u[i0] - v[j]
        if (c < min[j]) { min[j] = c; way[j] = j0 }
        if (min[j] < d) { d = min[j]; j1 = j }
      }
      for (let j = 0; j <= n; j++) {
        if (used[j]) { u[p[j]] += d; v[j] -= d } else min[j] -= d
      }
      j0 = j1
    } while (p[j0] !== 0)
    while (j0) { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1 }
  }
  const col = Array<number>(n)
  for (let j = 1; j <= n; j++) col[p[j] - 1] = j - 1
  return col
}

const mainland = provinces.filter(p => !(p.id in ISLANDS))
if (mainland.length !== cells.length) throw new Error(`${mainland.length} provinces for ${cells.length} cells`)
const match = assign(mainland.map(p => cells.map(c => {
  const [lon, lat] = centre(c)
  return (p.lon - lon) ** 2 + (p.lat - lat) ** 2
})))
const cellOf = new Map(mainland.map((p, i) => [p.id, cells[match[i]]]))
for (const [a, b] of OVERRIDES) {
  const ca = cellOf.get(a), cb = cellOf.get(b)
  if (!ca || !cb) throw new Error(`override ${a}/${b}: not on the grid`)
  cellOf.set(a, cb).set(b, ca)
}

const islandPos = ([lon, lat]: [number, number]): Point =>
  ({ x: (lon - LO0) / RR, y: TILT * (21 * Math.sqrt(3) - (lat - LA0) / RR) })

const tiles = [
  ...provinces,
  { id: 'TH-84-samui', name: 'เกาะสมุย', provinceId: 'TH-84', lon: 100, lat: 9.5, landmark: 'beach' },
  { id: 'TH-23-chang', name: 'เกาะช้าง', provinceId: 'TH-23', lon: 102.35, lat: 12.1, landmark: 'kohchang' },
].map(t => {
  const cell = cellOf.get(t.id) ?? null
  return { ...t, cell, pos: cell ? tileCenter(cell, 1) : islandPos(ISLANDS[t.id]) }
})

const LANDMARKS = ['mountain', 'temple', 'beach', 'city', 'forest', 'field', 'chiangmai', 'nan', 'loei', 'khonkaen',
  'khaoyai', 'bangkok', 'ayutthaya', 'kanchanaburi', 'krabi', 'phuket', 'kohchang']

writeFileSync(new URL('../src/data/provinces.ts', import.meta.url), `// generated by scripts/assign-tiles.ts (pnpm tiles). Do not edit by hand.
import type { Cell, Point } from '../map/geometry.ts'

export type LandmarkId = ${LANDMARKS.map(l => `'${l}'`).join('|')}
export type Tile = { id: string; name: string; provinceId: string; lon: number; lat: number; landmark: LandmarkId
  cell: Cell | null // null: island placed off the grid
  pos: Point } // centre at r = 1; multiply by r before use, never derive it from cell
export const TILES: Tile[] = [
${tiles.map(t => `  ${JSON.stringify(t)},`).join('\n')}
]
export const PROVINCE_COUNT = ${new Set(tiles.map(t => t.provinceId)).size}
`)
