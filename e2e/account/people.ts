import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { type Browser, expect, type Page } from '@playwright/test'
import { map } from '../helpers.ts'

// Of the local stack only, see playwright.account.config.ts.
const { API_URL, PUBLISHABLE_KEY, SECRET_KEY } = JSON.parse(process.env.LOCAL_SUPABASE!) as Record<string, string>
export const API = API_URL
const admin = { apikey: SECRET_KEY, Authorization: `Bearer ${SECRET_KEY}` }

export type Person = { id: string; name: string; home: string; session: { access_token: string; refresh_token: string; expires_at: number } } // home: the private group
export async function call(who: Person | null, method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<any> {
  const res = await fetch(API_URL + path, {
    method, body: body === undefined ? undefined : JSON.stringify(body),
    headers: { apikey: PUBLISHABLE_KEY, 'Content-Type': 'application/json', Prefer: 'return=representation', ...(who && { Authorization: `Bearer ${who.session.access_token}` }), ...headers },
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${text}`)
  return text ? JSON.parse(text) : null
}
export async function signUp(name: string): Promise<Person> {
  const email = `${randomUUID()}@example.test`
  await call(null, 'POST', '/auth/v1/admin/users', { email, email_confirm: true, user_metadata: { full_name: name } }, admin)
  const link = await call(null, 'POST', '/auth/v1/admin/generate_link', { type: 'magiclink', email }, admin)
  const session = await call(null, 'POST', '/auth/v1/verify', { type: 'magiclink', token_hash: link.hashed_token })
  const person = { id: session.user.id, name, home: '', session }
  return { ...person, home: (await call(person, 'GET', '/rest/v1/groups?select=id&private=eq.true'))[0].id }
}
/** As the administrator; one statement. */
const sql = (text: string) => execFileSync('pnpm', ['exec', 'supabase', 'db', 'query', text], { stdio: 'ignore', env: { ...process.env, SUPABASE_TELEMETRY_DISABLED: '1' } })
/** Somebody whom Google has brought and who has no account, see new_account in supabase/migrations. */
export async function stranger(name: string): Promise<Person> {
  const who = await signUp(name)
  sql(`do $$ begin
    delete from public.groups where owner = '${who.id}';
    delete from public.profiles where id = '${who.id}';
    update auth.users set raw_app_meta_data = '{"provider": "google"}' where id = '${who.id}';
  end $$`)
  return who
}
/** Makes who an owner of the app, whose links let people sign up. Gives what ends it. */
export function ownApp(who: Person) {
  sql(`insert into private.allowed_emails (email, may_invite) select email, true from auth.users where id = '${who.id}'`)
  return () => sql(`delete from private.allowed_emails where email = (select email from auth.users where id = '${who.id}')`)
}
/** A group of the owner that the others have joined. */
export async function share(owner: Person, name: string, color: string, ...others: Person[]): Promise<string> {
  const { id } = await call(owner, 'POST', '/rest/v1/rpc/create_group', { name, color })
  const token = await call(owner, 'POST', '/rest/v1/rpc/create_invite', { group_id: id })
  for (const other of others) await call(other, 'POST', '/rest/v1/rpc/join_group', { token })
  return id
}
export const rpc = (who: Person | null, name: string, args: object) => call(who, 'POST', `/rest/v1/rpc/${name}`, args)
export const row = (who: Person, title: string, over: object = {}) => ({
  source_id: randomUUID(), group_id: who.home, created_by: who.id, title, tile_id: 'TH-55', start_on: '2025-01-01', end_on: '2025-01-02', people: [], stops: [], note: '', ...over,
})
export const put = async (who: Person, title: string, over: object = {}): Promise<{ id: string; updated_at: string }> => (await call(who, 'POST', '/rest/v1/trips', row(who, title, over)))[0]
export const titles = async (who: Person): Promise<string[]> => (await call(who, 'GET', '/rest/v1/trips?select=title&order=title')).map((t: { title: string }) => t.title)

/** What the sign-in server does once Google has said who it is: a code that only the browser that asked can use. */
export function codeFor(who: Person, challenge: string): string {
  const code = randomUUID()
  if (!/^[\w-]{43}$/.test(challenge)) throw new Error('no challenge')
  sql(`insert into auth.flow_state
    (id, user_id, auth_code, code_challenge_method, code_challenge, provider_type, authentication_method, created_at, updated_at, auth_code_issued_at, provider_access_token, provider_refresh_token, invite_token, referrer, email_optional)
    values (gen_random_uuid(), '${who.id}', '${code}', 's256', '${challenge}', 'google', 'oauth', now(), now(), now(), '', '', '', '', false)`)
  return code
}
/** Google, where who is the person that signs in. Gives the codes sent back. meanwhile: what happens before the browser is sent back. */
export async function google(page: Page, who: Person, meanwhile = async () => {}) {
  const codes: string[] = []
  await page.route(`${API}/auth/v1/authorize?**`, async route => {
    await meanwhile()
    const q = new URL(route.request().url()).searchParams, code = codeFor(who, q.get('code_challenge')!)
    codes.push(code)
    return route.fulfill({ status: 302, headers: { location: `${q.get('redirect_to')}?code=${code}` } })
  })
  return codes
}

/** A browser of its own in which who is signed in. */
export async function device(browser: Browser, who: Person, stored: Record<string, string> = {}) {
  const items = { 'account.session': JSON.stringify(who.session), 'account.user': who.id, ...stored }
  const context = await browser.newContext({ storageState: { cookies: [], origins: [{ origin: 'http://localhost:4175', localStorage: Object.entries(items).map(([name, value]) => ({ name, value })) }] } })
  return context.newPage()
}
export async function open(page: Page, path = '/') {
  await page.goto(path)
  await expect(map(page)).toHaveAttribute('data-camera', /zoom/)
}
/** Another screen, as if by a link of the app: whatever dialog is open. */
export const to = (page: Page, path: string) => page.evaluate(`history.pushState({ depth: 1, from: '/' }, '', '${path}'); dispatchEvent(new PopStateEvent('popstate'))`)
/** Keeps the requests to url until release is called. */
export async function hold(page: Page, url: string) {
  let release!: () => void, ask!: () => void
  const free = new Promise<void>(done => { release = done }), asked = new Promise<void>(done => { ask = done })
  await page.route(url, async route => {
    ask()
    await free
    await route.fallback()
  })
  return { asked, release }
}
/** The page comes back to the front. */
export const front = (page: Page) => page.evaluate(`document.dispatchEvent(new Event('visibilitychange'))`)
export const keys = (page: Page) => page.evaluate<string[]>('Object.keys(localStorage).sort()')
/** Everything the page keeps, to look for what must not be there. */
export const kept = (page: Page) => page.evaluate<string>('JSON.stringify([{ ...localStorage }, { ...sessionStorage }])')
export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
export const heading = (page: Page) => page.getByRole('heading', { level: 1 })
export const pause = (page: Page) => page.waitForTimeout(550) // sooner it would be the second tap of a double one
