import { useState } from 'react'
import { SAMPLE } from './data/sample.ts'
import { buildScene } from './data/trips.ts'
import { MapView } from './map/MapView.tsx'
import type { GroupId } from './map/render.ts'

const SCENE = buildScene(SAMPLE, new Set<GroupId>(['friends', 'family', 'solo']))
const INSETS = { top: 16, right: 16, bottom: 16, left: 16 }

export default function App() {
  const [tapped, setTapped] = useState<string>()
  return (
    <main>
      <MapView scene={{ tiles: SCENE, selected: tapped ?? 'TH-50' }} onTapTile={setTapped} insets={INSETS} focus={tapped} />
    </main>
  )
}
