# Trip Tracker เฟส 1: แผนที่ตัวต่อ Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** เว็บที่เปิดบนมือถือแล้วเล่นแผนที่ตัวต่อ 77 จังหวัดได้จริง: เลื่อน ซูม กรองกลุ่ม ดูทริป และเพิ่มทริปพร้อมแอนิเมชัน (ข้อมูลเก็บในเครื่องก่อน)

**Architecture:** แผนที่วาดด้วย Canvas 2D ชั้นเดียว วาดใหม่เฉพาะตอนมีการขยับ ส่วน UI รอบๆ เป็น React ปกติ ตรรกะ (พิกัด กล้อง แอนิเมชัน ข้อมูลทริป) เป็นฟังก์ชันล้วนที่ทดสอบได้โดยไม่ต้องมีจอ

**Tech Stack:** Vite, React, TypeScript (strict), Vitest, Playwright, pnpm ไม่ใช้ไลบรารีแผนที่ แอนิเมชัน หรือ state

**Spec:** `docs/2026-12-24-trip-tracker-design.md` ภาพ: `design/trip-tracker-b-screens.figcraft` ค่าการวาด: `design/source/c_b.py`

## ภาพรวม 3 เฟส
| เฟส | ได้อะไร |
|---|---|
| **1 (แผนนี้)** | แผนที่และทริปเล่นได้จริงในเครื่องเดียว ผ่านเกณฑ์ความลื่นบนมือถือ |
| 2 | Supabase: เข้าสู่ระบบ กลุ่ม ลิงก์ชวน สิทธิ์ รูปภาพ (จอ 7-10) เขียนแผนหลังเฟส 1 ผ่าน |
| 3 | แลนด์มาร์กเฉพาะจังหวัดเพิ่ม เก็บรายละเอียด และนำขึ้นใช้งาน |

## Global Constraints
- 1 ตัวต่อ = 1 จังหวัด ครบ 77 บวกเกาะช้าง (นับเป็นตราด) และเกาะสมุย (นับเป็นสุราษฎร์ธานี) รวม 79 ตัวต่อ ตัวเลข "จาก 77 จังหวัด" ไม่นับเกาะซ้ำ
- 1 ชั้น = 1 ทริป สีของชั้น = กลุ่ม เรียงเก่าอยู่ล่าง สูงสุด 5 ชั้น เกินนั้นแสดงตัวเลข แลนด์มาร์กเป็นของทริปล่าสุด
- สี: friends `#ff5c9a`, family `#ffc52e`, solo `#22cf9d`, ยังไม่ไป `#f3f5ff`, ทะเล `#2444c4`, ตัวอักษร `#101a4d` สีด้านข้างใช้ตาม `COL` ใน `c_b.py`
- ฟอนต์ IBM Plex Sans Thai (400/600/700) เสิร์ฟจากเว็บเราเอง
- ปุ่มแตะได้อย่างน้อย 44px, ตัวอักษรอย่างน้อย 13px, คอนทราสต์อย่างน้อย 4.5:1
- แอนิเมชันห้ามบังคับให้รอ: แตะต่อได้ทันที และเมื่อเครื่องตั้ง `prefers-reduced-motion: reduce` ให้ข้ามไปสถานะจบ
- เกณฑ์ความลื่น: เลื่อนแผนที่ 60 เฟรมต่อวินาทีบน Android ระดับกลาง (95% ของเฟรมใช้เวลาไม่เกิน 17 ms)
- ปุ่มกรองกลุ่มใช้แบบมีช่องติ๊ก (จอ 2)

## Review Focus
1. แตะตัวต่อด้านหลังที่ถูกตัวต่อสูงบังบางส่วน: ต้องได้ช่องที่ตาเห็นอยู่บนสุดตรงจุดนั้น (Task 1)
2. จังหวัดมีเกิน 5 ทริป: ความสูงหยุดและมีตัวเลข ทุกทริปยังเปิดได้ (Task 4, 6)
3. ทริปข้ามเดือน ข้ามปี หรือวันเดียว: วันที่ต้องอ่านถูก (Task 4)
4. ข้อมูลใน localStorage เสียหรือพื้นที่เต็ม: แอปเปิดได้ ไม่เขียนทับข้อมูลเดิม และบอกผู้ใช้เมื่อบันทึกไม่สำเร็จ (Task 4)
5. หมุนจอหรือเปลี่ยนขนาดระหว่างแอนิเมชัน: แผนที่ไม่เบี้ยวและไม่ค้าง (Task 3)

## โครงไฟล์
```
src/map/geometry.ts    พิกัดหกเหลี่ยม + หาช่องที่แตะ
src/map/camera.ts      เลื่อน ซูม จัดพอดีจอ
src/map/motion.ts      ค่าความสูง/การยุบตามเวลา
src/map/render.ts      วาดฉากลง canvas
src/map/MapView.tsx    canvas + นิ้ว/เมาส์ + ลูปวาด
src/data/provinces.ts  79 ตัวต่อ (สร้างจากสคริปต์)
src/data/trips.ts      ชนิดข้อมูล วันที่ จัดชั้น เก็บลงเครื่อง
src/screens/*.tsx      Home, ProvinceSheet, TripView, AddTrip, TripList
scripts/assign-tiles.ts, scripts/export_landmarks.py
public/landmarks/*.svg
```

---

### Task 1: โครงโปรเจกต์และพิกัดหกเหลี่ยม

**Files:** Create: โครง Vite (`react-ts`) ที่รากโปรเจกต์, `src/map/geometry.ts` Test: `src/map/geometry.test.ts`

**Interfaces (Produces):**
```ts
export const TILT = 0.6
export type Point = { x: number; y: number }
export type Cell = { col: number; row: number }            // row เพิ่มลงใต้
export function tileCenter(c: Cell, r: number): Point      // x=1.5*r*col, y=(row+(col&1)/2)*√3*r*TILT
export function hexCorners(center: Point, r: number): Point[]  // 6 มุม เริ่มขวา ตามเข็ม
export type Placed = { id: string; center: Point; height: number }  // height เป็น px บนจอ ยกขึ้น
export function hitTest(p: Point, tiles: Placed[], r: number): string | null
```

- [ ] **Step 1:** `git init`, สร้างโครงด้วย `pnpm create vite`, ติดตั้ง `vitest`, เปิด `strict`, ใส่ `node_modules dist` ใน `.gitignore` เก็บ `design/` และ `docs/` เดิมไว้ครบ
- [ ] **Step 2: เขียนเทสต์ที่ยังไม่ผ่าน**
```ts
const back  = { id: 'back',  center: { x: 0, y: 0 },  height: 6 }
const front = { id: 'front', center: { x: 0, y: 21 }, height: 40 }   // r = 20
test('odd columns sit half a row lower', () => {
  expect(tileCenter({ col: 1, row: 0 }, 20).y).toBeCloseTo(tileCenter({ col: 0, row: 0 }, 20).y + 10.39, 1)
})
test('tap on a top face returns that tile', () => expect(hitTest({ x: 0, y: -6 }, [back], 20)).toBe('back'))
test('a tall front tile wins where it covers the one behind', () =>
  expect(hitTest({ x: 0, y: -6 }, [back, front], 20)).toBe('front'))
test('tap on a side face counts', () => expect(hitTest({ x: 0, y: 20 }, [front], 20)).toBe('front'))
test('sea returns null', () => expect(hitTest({ x: 300, y: 300 }, [back, front], 20)).toBeNull())
```
- [ ] **Step 3:** `pnpm vitest run src/map/geometry.test.ts` ต้อง FAIL เพราะยังไม่มีโมดูล
- [ ] **Step 4:** เขียน `geometry.ts` โดย `hitTest` ไล่จากหน้าสุด (`center.y` มาก) ไปหลัง และตรวจทั้งหน้าบนกับด้านข้าง
- [ ] **Step 5:** รันเทสต์ซ้ำต้อง PASS และ `pnpm build` ผ่าน
- [ ] **Step 6:** commit `feat: scaffold app and hex geometry`

### Task 2: จัด 77 จังหวัดลงตัวต่อ

**Files:** Create: `scripts/assign-tiles.ts`, `src/data/provinces.ts` Test: `src/data/provinces.test.ts`

**Interfaces**
- Consumes: `Cell`
- Produces:
```ts
export type LandmarkId = 'mountain'|'temple'|'beach'|'city'|'forest'|'field'|'chiangmai'|'nan'|'loei'|'khonkaen'|'khaoyai'|'bangkok'|'ayutthaya'|'kanchanaburi'|'krabi'|'phuket'|'kohchang'
export type Tile = { id: string; name: string; provinceId: string; lon: number; lat: number; landmark: LandmarkId
  cell: Cell | null      // null = เกาะที่วางนอกตาราง (ภูเก็ต สมุย ช้าง)
  pos: Point }           // จุดกลางเมื่อ r = 1 คูณ r ก่อนใช้ ทุกที่ใช้ค่านี้ ไม่คำนวณจาก cell
export const TILES: Tile[]          // 79 รายการ id เป็นรหัส ISO เช่น 'TH-50' เกาะใช้ 'TH-23-chang','TH-84-samui'
export const PROVINCE_COUNT = 77
```

- [ ] **Step 1: เขียนเทสต์ที่ยังไม่ผ่าน**
```ts
test('77 provinces plus 2 islands, one per cell', () => {
  expect(TILES).toHaveLength(79)
  expect(new Set(TILES.map(t => t.provinceId)).size).toBe(77)
  expect(new Set(TILES.map(t => `${t.pos.x},${t.pos.y}`)).size).toBe(79)
  expect(TILES.filter(t => !t.cell).map(t => t.name).sort()).toEqual(['ภูเก็ต', 'เกาะช้าง', 'เกาะสมุย'].sort())
})
test('islands count as their province', () => {
  expect(TILES.find(t => t.id === 'TH-23-chang')!.provinceId).toBe('TH-23')
  expect(TILES.find(t => t.id === 'TH-84-samui')!.provinceId).toBe('TH-84')
})
test.each([['เชียงใหม่','น่าน','west'],['เชียงราย','เชียงใหม่','north'],['อุบลราชธานี','กรุงเทพมหานคร','east'],
  ['ภูเก็ต','กระบี่','west'],['ชุมพร','ประจวบคีรีขันธ์','south'],['นราธิวาส','สงขลา','south'],['กาญจนบุรี','พระนครศรีอยุธยา','west']])('%s vs %s: %s', (a, b, dir) => {
  const A = tile(a), B = tile(b)     // หาจาก name ตรงตัว
  if (dir === 'west') expect(A.pos.x).toBeLessThan(B.pos.x)
  if (dir === 'east') expect(A.pos.x).toBeGreaterThan(B.pos.x)
  if (dir === 'north') expect(A.pos.y).toBeLessThan(B.pos.y)
  if (dir === 'south') expect(A.pos.y).toBeGreaterThan(B.pos.y)
})
test('no province on the grid drifts more than 1.8 degrees', () =>
  TILES.filter(t => t.cell).forEach(t => expect(drift(t)).toBeLessThan(1.8)))
```
- [ ] **Step 2:** รันแล้วต้อง FAIL
- [ ] **Step 3:** ย้ายวิธีใน `design/source/assign_check.py` มาเป็นสคริปต์: แผ่นดินมี 76 ช่องจาก `layout()` ใน `c_b.py` จับคู่กับ 76 จังหวัด (ไม่รวมภูเก็ต) ด้วย Hungarian algorithm ส่วนภูเก็ต สมุย ช้างใช้ตำแหน่งจาก `ISL` แถวในแอปนับลงใต้ จึงกลับด้าน `j` ของ `c_b.py`: คอลัมน์คู่ `row = 21 - j`, คอลัมน์คี่ `row = 20 - j` ลองจัดแล้วคลาดมากสุด 1.74 องศา เฉลี่ย 0.83 พิกัดใน `assign_check.py` เป็นค่าประมาณ ต้องตรวจกับแหล่งข้อมูลจริงและระบุแหล่งที่มา ผลลัพธ์เขียนลง `provinces.ts`
- [ ] **Step 4:** รันเทสต์ต้อง PASS ถ้าทิศใดไม่ผ่าน ให้สลับช่องในรายการ `OVERRIDES` ของสคริปต์ ห้ามผ่อนเทสต์
- [ ] **Step 5:** commit `feat: place 77 provinces on the tile map`

### Task 3: วาดแผนที่ เลื่อน และซูม

**Files:** Create: `src/map/camera.ts`, `src/map/render.ts`, `src/map/MapView.tsx` Test: `src/map/camera.test.ts`, `e2e/map.spec.ts`

**Interfaces**
- Consumes: `TILES`, `tileCenter`, `hitTest`
- Produces:
```ts
export type Camera = { x: number; y: number; zoom: number }     // จุดกลางจอในพิกัดแผนที่
export const MIN_ZOOM = 0.8, MAX_ZOOM = 6                         // เทียบกับพอดีจอ
export function fit(view: Size, world: Rect, pad: Insets): Camera
export function panBy(c: Camera, dx: number, dy: number, world: Rect): Camera
export function zoomAt(c: Camera, factor: number, at: Point, view: Size): Camera
export type GroupId = 'friends'|'family'|'solo'
export type TileState = { layers: GroupId[]; count: number; landmark: LandmarkId | null; label?: string }
export type Scene = { tiles: Record<string, TileState>; selected: string | null }
export function drawMap(ctx: CanvasRenderingContext2D, scene: Scene, cam: Camera, view: Size, now: number): boolean // true = ต้องวาดเฟรมต่อไป
// <MapView scene onTapTile(id) insets focus?: string />
```

- [ ] **Step 1: เขียนเทสต์ที่ยังไม่ผ่าน:** `zoomAt` แล้วจุดใต้นิ้วไม่ขยับ (คลาดไม่เกิน 0.5px), ซูมไม่ออกนอก `MIN_ZOOM..MAX_ZOOM`, `panBy` 10,000px แล้วแผนที่ยังอยู่ในจออย่างน้อย 20%, `fit` ที่ 390x844 และ 1280x800 เห็นครบทุกตัวต่อ
- [ ] **Step 2:** รันแล้ว FAIL จากนั้นเขียน `camera.ts` ให้ PASS
- [ ] **Step 3:** เขียน `drawMap` วาดจากเหนือลงใต้: ทะเล เงา ด้านข้าง 3 หน้า ร่องระหว่างชั้น หน้าบน ป้ายชื่อ ความสูง `r*0.3` บวก `r*0.34` ต่อชั้น และข้ามตัวต่อนอกจอ
- [ ] **Step 4:** เขียน `MapView`: Pointer Events (ลาก 1 นิ้ว บีบ 2 นิ้ว ล้อเมาส์ แตะเมื่อขยับไม่เกิน 8px), `devicePixelRatio` สูงสุด 2, `ResizeObserver` คงจุดกลางเดิม, `requestAnimationFrame` เฉพาะเมื่อมีสิ่งเปลี่ยน
- [ ] **Step 5: e2e:** แตะเชียงใหม่ได้ `TH-50`; ปุ่ม + และ - ซูมได้; เปลี่ยน viewport 390x844 เป็น 844x390 ระหว่างซูมแล้วยังแตะเชียงใหม่ได้; เมื่อไม่แตะ 1 วินาที จำนวนเฟรมที่วาดไม่เพิ่ม
- [ ] **Step 6:** เทียบภาพกับจอ 1 และ 11 ใน FigCraft แล้ว commit `feat: interactive tile map`

### Task 4: ข้อมูลทริป

**Files:** Create: `src/data/trips.ts`, `src/data/sample.ts` (18 ทริปจากแบบ) Test: `src/data/trips.test.ts`

**Interfaces (Produces)**
```ts
export type Trip = { id: string; title: string; tileId: string; group: GroupId; start: string; end: string; people: string[]; stops: string[]; note: string } // วันที่ 'YYYY-MM-DD'
export function formatDates(start: string, end: string): string
export function buildScene(trips: Trip[], visible: Set<GroupId>): Record<string, TileState>
export function visitedCount(trips: Trip[], visible: Set<GroupId>): number
export function loadTrips(s: Storage): { trips: Trip[]; damaged: boolean }
export function saveTrips(s: Storage, trips: Trip[]): boolean     // false = บันทึกไม่สำเร็จ
```

- [ ] **Step 1: เขียนเทสต์ที่ยังไม่ผ่าน**
```ts
expect(formatDates('2025-12-12','2025-12-15')).toBe('12-15 ธ.ค. 2568')
expect(formatDates('2025-12-12','2025-12-12')).toBe('12 ธ.ค. 2568')
expect(formatDates('2025-04-29','2025-05-02')).toBe('29 เม.ย. - 2 พ.ค. 2568')
expect(formatDates('2025-12-30','2026-01-02')).toBe('30 ธ.ค. 2568 - 2 ม.ค. 2569')
// 7 ทริปที่จังหวัดเดียว: layers ยาว 5 (5 ทริปล่าสุด เก่าอยู่ล่าง), count = 7
// ปิดกลุ่ม friends: ชั้นสีชมพูหาย แลนด์มาร์กเป็นของทริปล่าสุดที่ยังเห็น
// เกาะช้าง + ตราด: visitedCount = 1
// ข้อมูลเสีย '{oops': { trips: [], damaged: true } และค่าเดิมถูกย้ายไป key 'trips.damaged'
// setItem โยน QuotaExceededError: saveTrips คืน false
```
- [ ] **Step 2:** รันแล้ว FAIL เขียน `trips.ts` ให้ PASS แล้ว commit `feat: trip data and layers`

### Task 5: แลนด์มาร์ก และด่านวัดความลื่น

**Files:** Create: `scripts/export_landmarks.py`, `public/landmarks/*.svg`, `src/map/sprites.ts`, `src/map/perf.ts` Test: `e2e/perf.spec.ts`

**Interfaces (Produces):** `loadSprites(dpr: number): Promise<Map<LandmarkId, ImageBitmap>>` แปลง SVG เป็นภาพครั้งเดียวตอนเปิด, หน้า `/?perf` เลื่อนแผนที่เอง 10 วินาทีแล้วแสดง p50/p95 ของเวลาต่อเฟรม

- [ ] **Step 1:** ส่งออก SVG 1 ไฟล์ต่อ `LandmarkId` จาก `landmark()` และของเล่นใน `design/source/c_b.py` ฉากหลังโปร่ง จุดยืนอยู่กลางล่าง
- [ ] **Step 2:** เทสต์: ทุก `LandmarkId` ที่ใช้ใน `TILES` มีไฟล์จริง และถ้าไฟล์โหลดไม่ได้ แผนที่ยังวาดตัวต่อครบ
- [ ] **Step 3:** วาด sprite และหมุดใน `drawMap`
- [ ] **Step 4:** `e2e/perf.spec.ts` รัน production build ใน Chromium ลด CPU 4 เท่า ต้องได้ p95 ไม่เกิน 17 ms (รันไม่เกิน 1 นาที)
- [ ] **Step 5: ด่านตัดสิน หยุดรอผู้ใช้:** เปิด `/?perf` บนมือถือจริงผ่าน Wi-Fi เดียวกัน (`pnpm preview --host`) ถ้าไม่ผ่าน ให้วาดตัวต่อที่นิ่งลงภาพพักก่อน แล้ววัดใหม่ ห้ามไป Task 6 จนกว่าจะผ่าน
- [ ] **Step 6:** commit `feat: landmarks and frame-time check`

### Task 6: หน้าหลัก กรองกลุ่ม และดูทริป

**Files:** Create: `src/screens/Home.tsx`, `ProvinceSheet.tsx`, `TripView.tsx`, `TripList.tsx`, `src/app.css` Modify: `src/App.tsx` Test: `e2e/browse.spec.ts`

**Interfaces (Consumes):** `MapView`, `buildScene`, `visitedCount`, `formatDates` เส้นทาง: `/`, `/p/:tileId`, `/t/:tripId` ด้วย History API ปุ่มย้อนกลับของมือถือต้องใช้ได้

- [ ] **Step 1: e2e ที่ยังไม่ผ่าน** (ข้อมูลตัวอย่าง): หน้าหลักแสดง "14 จาก 77 จังหวัด"; เหลือแค่ครอบครัวแล้วแสดง "ครอบครัว 6 ทริป" และ "ซ่อนอีก 2 กลุ่มไว้อยู่"; แตะเชียงใหม่เห็น 3 ทริป; จังหวัดที่มีทริปเดียวเปิดหน้าทริปเลย; จังหวัด 7 ทริปเห็นครบ 7 รายการและเลื่อนได้; ย้อนกลับแล้วกล้องกลับตำแหน่งเดิม; ชื่อทริปยาว 80 ตัวอักษรไม่ล้นจอ 360px
- [ ] **Step 2:** ทำจอ 1, 2, 3, 4 และ 11, 12 ตาม FigCraft จุดเปลี่ยนมือถือ/เดสก์ท็อปที่ 900px รูปในหน้าทริปเว้นไว้เฟส 2
- [ ] **Step 3:** `TripList` เป็นรายการข้อความครบทุกทริป เปิดได้จากปุ่ม "ดูเป็นรายการ" และเป็นทางหลักของโปรแกรมอ่านจอ (canvas ใส่ `aria-hidden`) เทสต์: ใช้คีย์บอร์ดอย่างเดียวเปิดทริปเชียงใหม่ได้
- [ ] **Step 4:** เทสต์ผ่าน เทียบภาพ แล้ว commit `feat: browse trips on the map`

### Task 7: เพิ่มทริปและแอนิเมชัน

**Files:** Create: `src/map/motion.ts`, `src/screens/AddTrip.tsx` Modify: `render.ts`, `MapView.tsx` Test: `src/map/motion.test.ts`, `e2e/add.spec.ts`

**Interfaces (Produces)**
```ts
export type Pose = { lift: number; squash: number; landmark: number; pin: number; meepleY: number | null } // สัดส่วนต่อ r, 1 = ขนาดเต็ม
export const DROP_MS = 800, FILTER_MS = 300, OPEN_MS = 400
export function dropPose(ms: number, ring: 0 | 1): Pose         // ring 0 = ช่องที่เพิ่ม, 1 = ช่องติดกัน
export function settle(reduced: boolean, ms: number, total: number): number  // reduced = จบทันที
```

- [ ] **Step 1: เทสต์ที่ยังไม่ผ่าน:** ที่ 200 ms ช่องหลักยุบ (`lift < 0`), ที่ 400 ms สูงเกินค่าจบ, ที่ 800 ms เท่าค่าจบพอดีและ `meepleY` เป็น null, `ring 1` ขยับไม่เกิน 0.15 และจบที่ 0, `settle(true, 0, 800) === 800`
- [ ] **Step 2:** เขียน `motion.ts` ให้ผ่าน แล้วต่อเข้า `drawMap` ทั้ง 3 แอนิเมชันในเอกสารออกแบบ
- [ ] **Step 3: e2e ที่ยังไม่ผ่าน:** เพิ่มทริปน่านจากมือถือครบ 2 ขั้นแล้วเห็น 2 ชั้น; ค้นหา "น่าน" แล้วเลือกได้; ไม่ใส่ชื่อหรือวันจบก่อนวันเริ่ม ขึ้นข้อความใต้ช่องและไม่บันทึก; แตะจังหวัดอื่นระหว่างแอนิเมชันได้ทันที; เปิดใหม่แล้วทริปยังอยู่; บันทึกไม่สำเร็จขึ้น "บันทึกไม่ได้ พื้นที่ในเครื่องเต็ม" และฟอร์มไม่หาย
- [ ] **Step 4:** ทำจอ 5, 6, 13, 14 (ช่องรูปเว้นไว้เฟส 2) "ไปกับใคร" พิมพ์ชื่อเองได้
- [ ] **Step 5:** รันทุกเทสต์และ `e2e/perf.spec.ts` ซ้ำ แล้ว commit `feat: add trips with tile drop animation`

## เสร็จเมื่อ
เปิดบนมือถือจริงแล้วเพิ่มทริปได้ภายใน 1 นาที เทสต์ผ่านทั้งหมด และด่านความลื่นใน Task 5 ผ่านบนเครื่องจริง
