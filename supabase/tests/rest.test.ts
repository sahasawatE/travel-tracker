// The rules once more, from where an attacker stands: over HTTP, with people made by the sign-in server. Run by `pnpm db:test`.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { before, test } from 'node:test'
import { promisify } from 'node:util'
import { cleanName } from '../../src/data/clean.ts'

// Of the local stack only: the keys are never written down here.
const supabase = async (...args: string[]) => (await promisify(execFile)('pnpm', ['exec', 'supabase', ...args])).stdout
const { API_URL, PUBLISHABLE_KEY, SECRET_KEY } = JSON.parse(await supabase('status', '-o', 'json'))
assert.equal(new URL(API_URL).hostname, '127.0.0.1')
const sql = (text: string) => supabase('db', 'query', text) // as the administrator; one statement, on the local database only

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
  // e-mail sign-in is off, so the administrator makes the account and the link that signs it in
  const email = `${name}-${crypto.randomUUID()}@example.test`, admin = { apikey: SECRET_KEY, Authorization: `Bearer ${SECRET_KEY}` }
  await call(null, 'POST', '/auth/v1/admin/users', { email, email_confirm: true, user_metadata: { full_name: name } }, admin)
  const link = await call(null, 'POST', '/auth/v1/admin/generate_link', { type: 'magiclink', email }, admin)
  const { status, body } = await call(null, 'POST', '/auth/v1/verify', { type: 'magiclink', token_hash: link.body.hashed_token })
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
    rpc(outsider, 'count_invites', { group_id: g }), rpc(outsider, 'delete_group', { group_id: g, trips: [], people: [outsider.id] }),
    call(outsider, 'DELETE', `/rest/v1/groups?id=eq.${g}`),
  ])))
  assert.deepEqual(answers[0], answers[1])
  assert.deepEqual(answers[0].map(a => a.status), [403, 403, 403, 403, 403, 403, 200])
})

test('an invite can be read signed out, and only with the right token', async () => {
  assert.deepEqual((await rpc(null, 'invite_info', { token })).body, [{ group_name: 'แก๊ง', inviter: 'owner', member_count: 2 }])
  assert.deepEqual((await rpc(null, 'invite_info', { token: `${token}x` })).body, [])
  assert.deepEqual(outcome(await rpc(null, 'join_group', { token })), { status: 401, code: '42501' })
})

test('a link tells its members and nobody else where it leads, and joins nobody', async () => {
  assert.equal((await rpc(member, 'invited_to', { token })).body, group)
  assert.equal((await rpc(outsider, 'invited_to', { token })).body, null)
  assert.deepEqual(outcome(await rpc(null, 'invited_to', { token })), { status: 401, code: '42501' })
  assert.deepEqual((await rpc(null, 'invite_info', { token })).body[0].member_count, 2)
})

test('a group that somebody joins or adds a trip to at the same moment is not deleted with more than its owner has seen', async () => {
  for (let round = 0; round < 12; round++) {
    const id = (await rpc(owner, 'create_group', { name: 'x', color: 'sky' })).body.id, link = (await rpc(owner, 'create_invite', { group_id: id })).body
    const late = () => new Promise(resolve => setTimeout(resolve, round % 4))
    const [deleted, added, joined] = await Promise.all([
      late().then(() => rpc(owner, 'delete_group', { group_id: id, trips: [], people: [owner.id] })),
      round % 2 ? call(owner, 'POST', '/rest/v1/trips', trip(owner, id, `last${round}`)) : null,
      round % 2 ? null : rpc(member, 'join_group', { token: link }),
    ])
    assert.equal(deleted.status, 200)
    const change = (added ?? joined)!, there = (await call(owner, 'GET', `/rest/v1/groups?id=eq.${id}&select=id`)).body.length
    assert.equal(there, deleted.body ? 0 : 1)
    assert.equal(change.status < 300, !deleted.body, JSON.stringify({ deleted, change }))
    await call(owner, 'DELETE', `/rest/v1/groups?id=eq.${id}`)
  }
})

test('the app cleans the name of a group as the database does, so that it finds it again', async () => {
  const names = [' \u200eแก๊ง\u200b  เรา', 'a\u00a0\u3000b\tc\u0085d', '\u2800', '\u200d \ufe0f', '\u{e0041}', 'x\u{e0041}', '👨\u200d👩', '\u202eevil\u2066', '\u180e\u115f', '\ufeffก', '', 'น้ำ', 'e\u0301\u034f', '\u{1d173}y\ufffb']
  for (const name of names) {
    const made = await rpc(outsider, 'create_group', { name, color: 'sky' }), clean = cleanName(name)
    if (clean) {
      assert.equal(made.body.name, clean, JSON.stringify(name))
      await call(outsider, 'DELETE', `/rest/v1/groups?id=eq.${made.body.id}`)
    } else assert.equal(made.body.code, '23514', JSON.stringify(name))
  }
})

test('a wrong link and a full house are errors of the client, each with its code', async () => {
  const wrong = await rpc(member, 'join_group', { token: 'wrong' })
  assert.deepEqual([wrong.status, wrong.body.code, wrong.body.message], [404, 'invite_not_found', 'invite not found'])
  const links = await Promise.all(Array.from({ length: 30 }, () => rpc(owner, 'create_invite', { group_id: group })))
  assert.equal(links.filter(a => a.status === 200).length, 19) // and the first one
  assert.ok(links.every(a => a.status === 200 || (a.status === 409 && a.body.code === 'too_many_links')), JSON.stringify(links))
})

test('an address counts only once it is confirmed', async () => {
  // Off, the server takes every address for confirmed: whoever brings that of somebody else is signed in as them, and the list is not asked. Holds with e-mail sign-in off, too.
  assert.equal((await call(null, 'GET', '/auth/v1/settings')).body.mailer_autoconfirm, false)
})

test('nobody signs up by e-mail', async () => {
  assert.equal((await call(null, 'POST', '/auth/v1/signup', { email: `${crypto.randomUUID()}@example.test`, password: crypto.randomUUID() })).status, 400)
})

test('the sign-in server asks the list before it makes an account, but not for one the administrator makes', async () => {
  // Google is not reachable from here, and only it can confirm an address. The administrator's link for a new address is the one way left on which the server asks.
  const admin = { apikey: SECRET_KEY, Authorization: `Bearer ${SECRET_KEY}` }, [listed, unlisted] = [1, 2].map(() => `${crypto.randomUUID()}@example.test`)
  await sql(`insert into private.allowed_emails values ('${listed}')`)
  for (const email of [listed, unlisted]) for (const type of ['magiclink', 'signup', 'invite']) { // listed, but only typed: refused as well
    const { status, body } = await call(null, 'POST', '/auth/v1/admin/generate_link', { type, email, password: crypto.randomUUID(), data: { email_verified: true } }, admin)
    assert.deepEqual([status, body.msg], [422, 'email_not_allowed'], type)
  }
  const { users } = (await call(null, 'GET', '/auth/v1/admin/users?per_page=1000', undefined, admin)).body
  assert.ok(users.length > 0 && !users.some((u: any) => [listed, unlisted].includes(u.email)))
  await sql(`delete from private.allowed_emails where email = '${listed}'`)
  assert.equal((await call(null, 'POST', '/auth/v1/admin/users', { email: unlisted, email_confirm: true }, admin)).status, 200)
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
  assert.ok(groups.every(a => a.status === 200 || (a.status === 409 && a.body.code === 'too_many_groups')), JSON.stringify(groups))

  const full = await call(outsider, 'POST', '/rest/v1/trips', Array.from({ length: 995 }, (_, n) => trip(outsider, outsider.home, `n${n}`)), { Prefer: 'return=minimal' })
  assert.equal(full.status, 201, JSON.stringify(full.body))
  const trips = await Promise.all(Array.from({ length: 20 }, (_, n) => call(outsider, 'POST', '/rest/v1/trips', trip(outsider, outsider.home, `more${n}`))))
  assert.equal(trips.filter(a => a.status === 201).length, 5)
  assert.ok(trips.every(a => a.status === 201 || (a.status === 409 && a.body.code === 'group_full')), JSON.stringify(trips))
})

for (const missing of ['private group', 'profile and private group']) {
  test(`an account without its ${missing} is repaired once, however often it asks at once`, async () => {
    const unlucky = await signUp('unlucky')
    await sql(`delete from public.groups where owner = '${unlucky.id}'`)
    if (missing.startsWith('profile')) await sql(`delete from public.profiles where id = '${unlucky.id}'`)
    const repairs = await Promise.all(Array.from({ length: 20 }, () => rpc(unlucky, 'ensure_account')))
    assert.ok(repairs.every(a => a.status === 204), JSON.stringify(repairs))
    assert.deepEqual((await call(unlucky, 'GET', '/rest/v1/groups?select=name,private,members(profiles(name))')).body, [{ name: 'ส่วนตัว', private: true, members: [{ profiles: { name: 'unlucky' } }] }])
  })
}

test('an account is deleted while its person and the others keep saving', async () => {
  const [leaving, staying] = await Promise.all(['leaving', 'staying'].map(signUp))
  const [mine, theirs] = await Promise.all([leaving, staying].map(async who => (await rpc(who, 'create_group', { name: 'x', color: 'sky' })).body.id as string))
  await rpc(staying, 'join_group', { token: (await rpc(leaving, 'create_invite', { group_id: mine })).body })
  await rpc(leaving, 'join_group', { token: (await rpc(staying, 'create_invite', { group_id: theirs })).body })
  let done = false
  const answers: Answer[] = []
  const busy = [leaving, staying].flatMap(who => [mine, theirs, who.home].flatMap(g => [0, 1].map(async () => {
    for (let n = 0; !done || n === 0; n++) {
      const added = await call(who, 'POST', '/rest/v1/trips', trip(who, g, crypto.randomUUID())), one = `/rest/v1/trips?id=eq.${added.body?.[0]?.id}`
      answers.push(added)
      if (added.status !== 201) continue // the group or the account is gone
      answers.push(await call(who, 'PATCH', one, { note: `${n}` }))
      // a move locks the trip and then the group, the other way round than the deletion
      answers.push(await call(who, 'PATCH', one, { group_id: g === mine ? theirs : mine }))
    }
  })))
  await new Promise(resolve => setTimeout(resolve, 300))
  try {
    await sql(`select private.delete_account('${leaving.id}')`)
  } finally {
    done = true
    await Promise.all(busy)
  }
  const broken = answers.filter(a => a.status >= 500)
  assert.deepEqual(broken, [])
  assert.deepEqual((await call(staying, 'GET', `/rest/v1/groups?id=eq.${mine}&select=owner,members(user_id)`)).body, [{ owner: staying.id, members: [{ user_id: staying.id }] }])
  assert.deepEqual((await call(leaving, 'GET', '/rest/v1/trips')).body, [])
})

test('a group mate who writes the id and e-mail of a person into their own account does not keep that person from being deleted', async () => {
  const [leaving, mate] = await Promise.all(['leaving', 'mate'].map(signUp))
  const shared = (await rpc(leaving, 'create_group', { name: 'x', color: 'sky' })).body.id
  await rpc(mate, 'join_group', { token: (await rpc(leaving, 'create_invite', { group_id: shared })).body })
  const { email } = (await call(leaving, 'GET', '/auth/v1/user')).body
  assert.equal((await call(mate, 'PUT', '/auth/v1/user', { data: { full_name: leaving.id, note: `${leaving.id} ${email}` } })).status, 200)
  const report = await supabase('db', 'query', `select private.delete_account('${leaving.id}')`, '-o', 'json')
  assert.ok(report.includes(`auth.users: 1 row, id=${mate.id}`), report)
  assert.ok(!report.includes(email), report)
  assert.equal((await call(leaving, 'GET', '/auth/v1/user')).status, 403)
  assert.deepEqual((await call(mate, 'GET', `/rest/v1/groups?id=eq.${shared}&select=owner`)).body, [{ owner: mate.id }])
})
