// The rules once more, from where an attacker stands: over HTTP, with people made by the sign-in server. Run by `pnpm db:test`.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { before, test } from 'node:test'

// Of the local stack only: the keys are never written down here.
const { API_URL, PUBLISHABLE_KEY } = JSON.parse(execFileSync('pnpm', ['exec', 'supabase', 'status', '-o', 'json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))
assert.equal(new URL(API_URL).hostname, '127.0.0.1')

type Person = { id: string; token: string; home: string }
type Answer = { status: number; body: any }

async function call(who: Person | null, method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Answer> {
  const res = await fetch(`${API_URL}${path}`, {
    method, body: body === undefined ? undefined : JSON.stringify(body),
    headers: { apikey: PUBLISHABLE_KEY, 'Content-Type': 'application/json', Prefer: 'return=representation', ...(who && { Authorization: `Bearer ${who.token}` }), ...headers },
  })
  const text = await res.text()
  return { status: res.status, body: text ? JSON.parse(text) : null }
}
const rpc = (who: Person | null, name: string, args: object = {}) => call(who, 'POST', `/rest/v1/rpc/${name}`, args)

async function signUp(name: string): Promise<Person> {
  const { status, body } = await call(null, 'POST', '/auth/v1/signup', { email: `${name}-${crypto.randomUUID()}@example.test`, password: crypto.randomUUID(), data: { full_name: name } })
  assert.equal(status, 200, JSON.stringify(body))
  const person = { id: body.user.id, token: body.access_token, home: '' }
  const groups = await call(person, 'GET', '/rest/v1/groups?select=id,name,private')
  assert.deepEqual(groups.body.map((g: any) => [g.name, g.private]), [['ส่วนตัว', true]])
  return { ...person, home: groups.body[0].id }
}
const trip = (who: Person, group: string, source: string) =>
  ({ source_id: source, group_id: group, created_by: who.id, title: 'ทริป', tile_id: 'TH-10', start_on: '2026-01-01', end_on: '2026-01-02', people: [], stops: [], note: '' })
const refused = { status: 403, code: '42501' }
const outcome = ({ status, body }: Answer) => ({ status, code: body?.code })

let owner: Person, member: Person, outsider: Person, group: string, token: string
before(async () => {
  [owner, member, outsider] = await Promise.all(['owner', 'member', 'outsider'].map(signUp))
  group = (await rpc(owner, 'create_group', { name: 'แก๊ง', color: 'friends' })).body.id
  token = (await rpc(owner, 'create_invite', { group_id: group })).body
  assert.equal((await rpc(member, 'join_group', { token })).body, group)
  assert.equal((await call(owner, 'POST', '/rest/v1/trips', trip(owner, group, 'first'))).status, 201)
})

test('a member reads the group with its people and trips, an outsider nothing', async () => {
  const path = `/rest/v1/groups?id=eq.${group}&select=name,members(profiles(name)),trips(title)&members.order=joined_at`
  assert.deepEqual((await call(member, 'GET', path)).body, [{ name: 'แก๊ง', members: [{ profiles: { name: 'owner' } }, { profiles: { name: 'member' } }], trips: [{ title: 'ทริป' }] }])
  assert.deepEqual((await call(outsider, 'GET', path)).body, [])
  for (const table of ['groups', 'members', 'trips', 'profiles']) {
    const seen = (await call(outsider, 'GET', `/rest/v1/${table}?select=*`)).body
    assert.ok(!JSON.stringify(seen).includes(group) && !JSON.stringify(seen).includes(owner.id), table)
    assert.deepEqual(outcome(await call(null, 'GET', `/rest/v1/${table}?select=*`)), { status: 401, code: '42501' })
  }
})

test('nested selects do not lead around the rules', async () => {
  assert.deepEqual(outcome(await call(owner, 'GET', '/rest/v1/groups?select=invites(*)')), refused)
  const { body } = await call(outsider, 'GET', '/rest/v1/profiles?select=name,members(groups(name,trips(title),members(profiles(name))))')
  assert.deepEqual(body, [{ name: 'outsider', members: [{ groups: { name: 'ส่วนตัว', trips: [], members: [{ profiles: { name: 'outsider' } }] } }] }])
})

test('created_by cannot be forged, by insert, upsert or update', async () => {
  const forged = { ...trip(member, group, 'forged'), created_by: owner.id }
  assert.deepEqual(outcome(await call(member, 'POST', '/rest/v1/trips', forged)), refused)
  assert.deepEqual(outcome(await call(member, 'POST', '/rest/v1/trips?on_conflict=created_by,source_id', { ...forged, source_id: 'first' }, { Prefer: 'resolution=merge-duplicates' })), refused)
  assert.deepEqual(outcome(await call(member, 'PATCH', `/rest/v1/trips?group_id=eq.${group}`, { created_by: member.id })), refused)
  assert.deepEqual((await call(member, 'PATCH', `/rest/v1/trips?group_id=eq.${group}`, { title: 'x' })).body, [])
})

test('an outsider gets the same answer for a group that exists and one that does not', async () => {
  const answers = await Promise.all([group, crypto.randomUUID()].map(g => Promise.all([
    call(outsider, 'POST', '/rest/v1/trips', trip(outsider, g, 'probe')),
    rpc(outsider, 'create_invite', { group_id: g }), rpc(outsider, 'revoke_invites', { group_id: g }), rpc(outsider, 'remove_member', { group_id: g, user_id: outsider.id }),
    call(outsider, 'DELETE', `/rest/v1/groups?id=eq.${g}`),
  ])))
  assert.deepEqual(answers[0], answers[1])
  assert.deepEqual(answers[0].map(a => a.status), [403, 403, 403, 403, 200])
})

test('an invite can be read signed out, and only with the right token', async () => {
  assert.deepEqual((await rpc(null, 'invite_info', { token })).body, [{ group_name: 'แก๊ง', inviter: 'owner', member_count: 2 }])
  assert.deepEqual((await rpc(null, 'invite_info', { token: `${token}x` })).body, [])
  assert.deepEqual(outcome(await rpc(null, 'join_group', { token })), { status: 401, code: '42501' })
})

test('what is not for clients cannot be called', async () => {
  for (const name of ['new_account', 'trip_changed', 'check_trip_limit', 'clean_name', 'is_member', 'delete_account'])
    assert.equal((await rpc(member, name, name === 'delete_account' ? { uid: owner.id } : {})).status, 404, name)
  assert.equal((await call(member, 'POST', '/rest/v1/rpc/delete_account', { uid: owner.id }, { 'Content-Profile': 'private' })).status, 406)
})

test('a repeated save adds nothing', async () => {
  const save = () => call(member, 'POST', '/rest/v1/trips?on_conflict=created_by,source_id', trip(member, member.home, 'again'), { Prefer: 'resolution=ignore-duplicates,return=representation' })
  const added = await Promise.all(Array.from({ length: 5 }, save))
  assert.equal(added.flatMap(a => a.body).length, 1)
})

test('the limits hold when requests arrive at once', async () => {
  const groups = await Promise.all(Array.from({ length: 20 }, () => rpc(outsider, 'create_group', { name: 'x', color: 'sky' })))
  assert.equal(groups.filter(a => a.status === 200).length, 9) // and the private one
  assert.ok(groups.every(a => a.status === 200 || a.body.code === '54000'), JSON.stringify(groups))

  const full = await call(outsider, 'POST', '/rest/v1/trips', Array.from({ length: 995 }, (_, n) => trip(outsider, outsider.home, `n${n}`)), { Prefer: 'return=minimal' })
  assert.equal(full.status, 201, JSON.stringify(full.body))
  const trips = await Promise.all(Array.from({ length: 20 }, (_, n) => call(outsider, 'POST', '/rest/v1/trips', trip(outsider, outsider.home, `more${n}`))))
  assert.equal(trips.filter(a => a.status === 201).length, 5)
  assert.ok(trips.every(a => a.status === 201 || a.body.code === '54000'), JSON.stringify(trips))
})
