import { useState } from 'react'
import { MapView } from './map/MapView.tsx'
import type { GroupId, TileState } from './map/render.ts'

const trip = (group: GroupId, count: number, label?: string): TileState =>
  ({ layers: Array<GroupId>(count).fill(group), count, landmark: null, label })

// The 18 trips over 14 provinces of the design, until real trip data replaces them.
const DEMO: Record<string, TileState> = {
  'TH-50': trip('friends', 3, 'เชียงใหม่'),
  'TH-83': trip('friends', 2, 'ภูเก็ต'),
  'TH-23-chang': trip('friends', 1, 'เกาะช้าง'),
  'TH-77': trip('friends', 1),
  'TH-71': trip('friends', 1),
  'TH-10': trip('family', 2, 'กรุงเทพ'),
  'TH-81': trip('family', 1, 'กระบี่'),
  'TH-30': trip('family', 1, 'เขาใหญ่'),
  'TH-14': trip('family', 1, 'อยุธยา'),
  'TH-40': trip('family', 1, 'ขอนแก่น'),
  'TH-55': trip('solo', 1, 'น่าน'),
  'TH-42': trip('solo', 1, 'เลย'),
  'TH-57': trip('solo', 1),
  'TH-34': trip('solo', 1),
}
const INSETS = { top: 16, right: 16, bottom: 16, left: 16 }

export default function App() {
  const [tapped, setTapped] = useState<string>()
  return (
    <main>
      <MapView scene={{ tiles: DEMO, selected: tapped ?? 'TH-50' }} onTapTile={setTapped} insets={INSETS} focus={tapped} />
    </main>
  )
}
