import type { GroupId } from '../map/render.ts'

export const GROUPS: GroupId[] = ['friends', 'family', 'solo']
export const NAMES: Record<GroupId, string> = { friends: 'แก๊งเพื่อน', family: 'ครอบครัว', solo: 'ส่วนตัว' }
