import { useSyncExternalStore } from 'react'

// Paths: / , /p/:tileId , /t/:tripId. The list has no path of its own: it is an entry of the browser history on /.
type Entry = { depth: number; list?: boolean; opener?: string } // depth: entries of this app before it; opener: selector of what was pressed to leave it

const entry = (): Entry => history.state ?? { depth: 0 }
const changed = () => dispatchEvent(new PopStateEvent('popstate'))
const LIST = '/#list'
const current = () => (entry().list ? LIST : location.pathname)
function subscribe(listener: () => void) {
  addEventListener('popstate', listener)
  return () => removeEventListener('popstate', listener)
}

export const tilePath = (id: string) => `/p/${encodeURIComponent(id)}`
export const tripPath = (id: string) => `/t/${encodeURIComponent(id)}`
export const href = (path: string) => path + location.search // keeps ?demo

/** The path shown, LIST for the list. */
export const usePath = () => useSyncExternalStore(subscribe, current)
export const isList = (path: string) => path === LIST

export function go(path: string, opener?: string, list?: boolean) {
  if (current() === (list ? LIST : path)) return
  const { depth } = entry()
  history.replaceState({ ...entry(), opener }, '')
  history.pushState({ depth: depth + 1, list }, '', href(path))
  changed()
}

/** To where the user came from; to the map when the page was opened here. */
export function back() {
  if (entry().depth) return history.back()
  history.replaceState(null, '', href('/'))
  changed()
}

/** Moves the focus into the screen now shown: to what opened the last one when coming back, else to its title. */
export function focusScreen(root: HTMLElement) {
  const { opener } = entry()
  const found = opener ? [...root.querySelectorAll<HTMLElement>(opener)].find(e => e.checkVisibility({ visibilityProperty: true })) : null
  ;(found ?? root.querySelector('h1'))?.focus()
}
