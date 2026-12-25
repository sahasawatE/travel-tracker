import { INVITE } from '../useTrips.ts'

/** The token of the invitation this tab was opened with, put away by useTrips.ts. Where storage is blocked it is still in the address. */
export function invitation(): string | null {
  try {
    return sessionStorage.getItem(INVITE) ?? (location.hash.slice(1) || null)
  } catch {
    return location.hash.slice(1) || null
  }
}
export function dropInvitation() {
  try {
    sessionStorage.removeItem(INVITE)
  } catch {
    // it holds none
  }
}

let arrived: string | undefined
export const setArrived = (group: string | undefined) => { arrived = group }
/** Whether this person has just come into the group by an invitation. */
export const hasArrived = (group: string) => arrived === group
