import type { ColorId } from '../map/render.ts'

export type Member = { id: string; name: string; joined: string }
export type Group = { id: string; name: string; color: ColorId; private: boolean; owner?: string; members?: Member[] } // owner, members: of an account only; the first to join first. No members: a copy that was kept before they were read

/** The groups of trips kept on this device. Their ids are stored with the trips and in backup files. */
export const LOCAL_GROUPS: Group[] = [
  { id: 'friends', name: 'แก๊งเพื่อน', color: 'friends', private: false },
  { id: 'family', name: 'ครอบครัว', color: 'family', private: false },
  { id: 'solo', name: 'ส่วนตัว', color: 'solo', private: true },
]

/** The group of a trip that is on the screen, so its group is known. */
export const groupOf = (trip: { group: string }, groups: Group[]): Group => groups.find(g => g.id === trip.group)!
