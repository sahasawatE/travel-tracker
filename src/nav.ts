import { useSyncExternalStore } from 'react'

// Paths: / , /p/:tileId , /t/:tripId , /t/:tripId/edit (the form) , /t/:tripId/edit/place (choose another province) , /add (choose a province) , /add/:tileId (the form) , /account (sign in, or the account) , /account/move (from this device into it) , /g/new , /g/:groupId , /i (an invitation). The list has no path of its own: it is an entry of the browser history on /.
type Entry = { depth: number; from?: string; list?: boolean; opener?: string; focus?: string } // depth: entries of this app before it; from: the path of the one before; opener: selector of what was pressed to leave it; focus: selector of what to go to in it, else its title

const entry = (): Entry => history.state ?? { depth: 0 }
const changed = () => dispatchEvent(new PopStateEvent('popstate'))
const LIST = '/#list'
export const current = () => (entry().list ? LIST : location.pathname)
function subscribe(listener: () => void) {
  addEventListener('popstate', listener)
  return () => removeEventListener('popstate', listener)
}

export const tilePath = (id: string) => `/p/${encodeURIComponent(id)}`
export const tripPath = (id: string) => `/t/${encodeURIComponent(id)}`
export const editPath = (id: string) => `${tripPath(id)}/edit`
export const editPlacePath = (id: string) => `${editPath(id)}/place`
export const addPath = (tileId?: string) => (tileId ? `/add/${encodeURIComponent(tileId)}` : '/add')
export const accountPath = '/account', movePath = '/account/move', invitePath = '/i'
export const groupPath = (id: string) => `/g/${encodeURIComponent(id)}`
export const href = (path: string) => path + location.search // keeps ?demo

/** The page this one was opened from. */
export const cameFrom = () => entry().from ?? '/'

/** The path shown, LIST for the list. */
export const usePath = () => useSyncExternalStore(subscribe, current)
export const isList = (path: string) => path === LIST

export function go(path: string, opener?: string, list?: boolean, focus?: string) {
  if (current() === (list ? LIST : path)) return
  const { depth } = entry()
  history.replaceState({ ...entry(), opener }, '')
  history.pushState({ depth: depth + 1, from: current(), list, focus }, '', href(path))
  changed()
}

/** To where the user came from; to the map when the page was opened here. */
export function back() {
  if (entry().depth) return history.back()
  history.replaceState(null, '', href('/'))
  changed()
}

/** To the step before this one, also when this one was opened without it. */
export function backTo(path: string) {
  if (entry().from === path) return history.back()
  history.replaceState({ ...entry(), opener: undefined }, '', href(path))
  changed()
}

/** Where trips are saved to a file and read from one: at the end of the list. */
export const toBackup = () => go('/', '#open-backup', true, '#backup')

let landing: (() => void) | undefined // what to do on arrival at the first entry
// Added before the app adds its own: a window calls its listeners in that order, in Chromium also those for the capture phase.
addEventListener('popstate', () => {
  const land = landing
  landing = undefined
  land?.()
})

/** To the map as the first entry of the app, so that back never leads into what is finished; next: a screen to open on it. arrived runs before anything is shown. */
export function leaveForMap(arrived?: () => void, next?: string) {
  const land = () => {
    history.replaceState(null, '', href('/'))
    if (next) history.pushState({ depth: 1, from: '/' }, '', href(next))
    arrived?.()
  }
  const steps = Math.min(entry().depth, history.length - 1) // a browser keeps only so many entries
  if (!steps) {
    land()
    return changed()
  }
  const late = setTimeout(changed, 500) // a browser says nothing when it has fewer entries behind this one
  landing = () => {
    clearTimeout(late)
    land()
  }
  history.go(-steps)
}

// Not checkVisibility: Safari has it only from 17.4.
const shows = (e: Element) => e.getClientRects().length > 0 && getComputedStyle(e).visibility === 'visible'

/** Moves the focus into the screen now shown: to what opened the last one when coming back, else to its title. */
export function focusScreen(root: HTMLElement) {
  const { opener, focus = 'h1' } = entry()
  const found = opener ? [...root.querySelectorAll<HTMLElement>(opener)].find(shows) : null
  ;(found ?? root.querySelector<HTMLElement>(focus))?.focus()
}
