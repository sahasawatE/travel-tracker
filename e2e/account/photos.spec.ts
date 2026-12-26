import { expect, type Page, type Route, test } from '@playwright/test'
import { API, button, call, device, front, heading, hold, kept, open, pause, type Person, put, rpc, share, signUp, titles, to } from './people.ts'

// Photos of trips. All of them are drawn here.
const FILES = `${API}/storage/v1/object/**`, ROWS = `${API}/rest/v1/photos?**`
const screen = (page: Page) => page.locator('.screen:not([inert])')
const alert = (page: Page) => screen(page).getByRole('alert')
const tiles = (page: Page) => page.locator('.photos li')
const tile = (page: Page, n: number) => page.locator('.photos').getByRole('button', { name: `รูปที่ ${n} ของทริป` })
const viewer = (page: Page) => page.locator('dialog.viewer[open]')
const question = (page: Page) => page.locator('dialog.question[open]')
const progress = (page: Page) => page.locator('.photos [role=status]')
const seen = (page: Page) => page.locator('.photos li img')

type Picture = { name: string; mimeType: string; buffer: Buffer }
/** A JPEG: red above, blue below, a green corner at the top left. */
async function draw(page: Page, width: number, height: number, name = 'a.jpg', type = 'image/jpeg'): Promise<Picture> {
  const base64 = await page.evaluate<string>(`(async () => {
    const c = document.createElement('canvas'), g = c.getContext('2d')
    c.width = ${width}; c.height = ${height}
    g.fillStyle = '#f00'; g.fillRect(0, 0, ${width}, ${height / 2})
    g.fillStyle = '#00f'; g.fillRect(0, ${height / 2}, ${width}, ${height / 2})
    g.fillStyle = '#0f0'; g.fillRect(0, 0, ${width / 4}, ${height / 4})
    const blob = await new Promise(done => c.toBlob(done, '${type}')), reader = new FileReader()
    return new Promise(done => { reader.onload = () => done(reader.result.split(',')[1]); reader.readAsDataURL(blob) })
  })()`)
  return { name, mimeType: type, buffer: Buffer.from(base64, 'base64') }
}
/** As a phone writes it: which side is up, and where it was. */
function withExif(photo: Picture, orientation: number): Picture {
  const u16 = (n: number) => [n >> 8, n & 255], u32 = (n: number) => [0, 0, ...u16(n)], one = (n: number) => [...u32(n), ...u32(1)]
  const ifd0 = [...u16(2), ...u16(0x112), ...u16(3), ...u32(1), ...u16(orientation), 0, 0, ...u16(0x8825), ...u16(4), ...u32(1), ...u32(38), ...u32(0)]
  const gps = [...u16(2), ...u16(1), ...u16(2), ...u32(2), 78, 0, 0, 0, ...u16(2), ...u16(5), ...u32(3), ...u32(68), ...u32(0), ...one(13), ...one(45), ...one(30)]
  const body = [...Buffer.from('Exif\0\0MM\0*'), ...u32(8), ...ifd0, ...gps]
  return { ...photo, buffer: Buffer.concat([photo.buffer.subarray(0, 2), Buffer.from([0xff, 0xe1, ...u16(body.length + 2), ...body]), photo.buffer.subarray(2)]) }
}
/** The kinds of segments before the picture itself, without the colour profile that Chrome writes, and its size. */
function segments(jpeg: Buffer) {
  const kinds: number[] = []
  let size: number[] = []
  for (let at = 2; jpeg[at] === 0xff && jpeg[at + 1] !== 0xda; at += 2 + jpeg.readUInt16BE(at + 2)) {
    if (jpeg.toString('latin1', at + 4, at + 15) !== 'ICC_PROFILE') kinds.push(jpeg[at + 1])
    if ([0xc0, 0xc2].includes(jpeg[at + 1])) size = [jpeg.readUInt16BE(at + 7), jpeg.readUInt16BE(at + 5)]
  }
  return { kinds, size }
}
type Row = { id: string; trip_id: string; width: number; height: number; uploaded: boolean; uploaded_by: string | null }
const rows = (who: Person, trip?: string): Promise<Row[]> => call(who, 'GET', `/rest/v1/photos?select=*,uploaded&order=created_at,id${trip ? `&trip_id=eq.${trip}` : ''}`)
const get = (who: Person, name: string) => fetch(`${API}/storage/v1/object/authenticated/photos/${name}`, { headers: { apikey: 'x', Authorization: `Bearer ${who.session.access_token}` } })
const load = async (who: Person, name: string) => Buffer.from(await (await get(who, name)).arrayBuffer())
const names = ({ id, trip_id }: Pick<Row, 'id' | 'trip_id'>) => [`${trip_id}/${id}.jpg`, `${trip_id}/${id}-s.jpg`]
const JPEG = new Blob([Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/yQALCAABAAEBAREA/8wABgAQEAX/2gAIAQEAAD8A0s8g/9k=', 'base64')], { type: 'image/jpeg' })
/** A photo that is there already. half: only its small file has come. */
async function give(who: Person, trip: string, half = false): Promise<Row> {
  const [row] = await call(who, 'POST', '/rest/v1/photos', { id: crypto.randomUUID(), trip_id: trip, uploaded_by: who.id, width: 4, height: 3 })
  for (const name of names(row).slice(half ? 1 : 0)) {
    const res = await fetch(`${API}/storage/v1/object/photos/${name}`, { method: 'POST', body: JPEG, headers: { Authorization: `Bearer ${who.session.access_token}` } })
    if (!res.ok) throw new Error(await res.text())
  }
  return row
}
const choose = async (page: Page, ...files: Picture[]) => page.locator('.photos input[type=file]').setInputFiles(files)
/** The form of a new trip, filled in. */
async function form(page: Page, title: string) {
  await to(page, '/add/TH-50')
  await page.getByLabel('ชื่อทริป').fill(title)
  await page.getByLabel('วันไป').fill('2025-01-23')
}
const save = (page: Page) => button(page, 'วางหมุด').click()
async function askToDelete(page: Page) {
  await button(page, 'ตัวเลือกของทริป').click()
  await pause(page)
  await button(page, 'ลบทริป').click()
  await pause(page)
}
const yes = (page: Page, name = 'ลบ') => question(page).getByRole('button', { name, exact: true }).click()
/** Everything the browser complains about, a broken security policy above all. */
function complaints(page: Page) {
  const found: string[] = []
  page.on('console', m => ['error', 'warning'].includes(m.type()) && found.push(m.text()))
  page.on('pageerror', e => found.push(e.message))
  return found
}
const only = (method: string, job: (route: Route) => unknown) => (route: Route) => (route.request().method() === method ? job(route) : route.fallback())

let min: Person, ton: Person
test.beforeEach(async () => {
  [min, ton] = await Promise.all([signUp('มิน'), signUp('ต้น')])
})

// ---------- adding
test('the trip is saved first, then its photos go up one after the other and show, small ones only until one is opened', async ({ browser }) => {
  const page = await device(browser, min), found = complaints(page), loaded: string[] = []
  page.on('request', r => r.method() === 'GET' && r.url().includes('/storage/') && loaded.push(r.url()))
  await open(page)
  await form(page, 'ดอย')
  await expect(page.locator('.photos input[type=file]')).toBeHidden() // the button opens it
  const chooser = page.waitForEvent('filechooser')
  await button(page, 'เลือกรูป').click()
  await (await chooser).setFiles([await draw(page, 2000, 1000), await draw(page, 300, 600, 'b.png', 'image/png')])
  await expect(seen(page)).toHaveCount(2)
  const files = await hold(page, FILES)
  await save(page)
  await files.asked
  expect(await titles(min)).toEqual(['ดอย'])
  await expect(page).toHaveURL(/\/t\//)
  await expect(heading(page)).toHaveText('ดอย')
  await expect(progress(page)).toContainText('อัปโหลดแล้ว 0 จาก 2 รูป')
  expect(await rows(min)).toHaveLength(1)
  files.release()
  await expect(progress(page)).not.toContainText('อัปโหลดแล้ว')
  await expect(seen(page)).toHaveCount(2)
  await expect(page.locator('img[alt="รูปที่ 2 ของทริป ดอย"]')).toBeVisible()
  const there = await rows(min)
  expect(there.map(r => [r.width, r.height, r.uploaded, r.uploaded_by])).toEqual([[1600, 800, true, min.id], [300, 600, true, min.id]])
  expect(loaded.length).toBeGreaterThan(0)
  expect(loaded.filter(url => !url.includes('-s.jpg'))).toEqual([])
  await pause(page)
  await tile(page, 1).click()
  await expect(viewer(page).getByRole('img', { name: 'รูปที่ 1 ของทริป ดอย' })).toBeVisible()
  expect(loaded.filter(url => !url.includes('-s.jpg')).map(url => url.split('/photos/')[1])).toEqual([names(there[0])[0]])
  expect(found).toEqual([])
  await page.context().close()
})

test('a photo leaves the device upright, small and without the place it was taken at', async ({ browser }) => {
  const page = await device(browser, min)
  await page.addInitScript(`window.most = 0; let now = 0; const decode = HTMLImageElement.prototype.decode
    HTMLImageElement.prototype.decode = async function () { window.most = Math.max(window.most, ++now); await decode.call(this); await new Promise(d => setTimeout(d, 50)); now-- }`)
  await open(page)
  await form(page, 'กล้อง')
  const lying = withExif(await draw(page, 4000, 3000), 6) // held upright: to be turned to the right
  expect(segments(lying.buffer).kinds).toContain(0xe1)
  await choose(page, lying, await draw(page, 8064, 6048), await draw(page, 5000, 2), await draw(page, 200, 100))
  await expect(seen(page)).toHaveCount(4, { timeout: 30_000 })
  expect(await page.evaluate('window.most')).toBe(1) // one at a time in memory
  await save(page)
  await expect.poll(async () => (await rows(min)).filter(r => r.uploaded).length, { timeout: 15_000 }).toBe(4)
  const there = await rows(min)
  expect(there.map(r => [r.width, r.height])).toEqual([[1200, 1600], [1600, 1200], [1600, 1], [200, 100]])
  for (const row of there) for (const [n, name] of names(row).entries()) {
    const file = await load(min, name), { kinds, size } = segments(file)
    expect(kinds.filter(k => k > 0xe0 && k <= 0xef || k === 0xfe), name).toEqual([])
    expect(file.includes('Exif')).toBe(false)
    expect(file.length).toBeLessThanOrEqual(1048576)
    if (n === 0) expect(size).toEqual([row.width, row.height])
    else expect(Math.max(...size)).toBe(Math.min(400, Math.max(row.width, row.height)))
  }
  // the green corner was at the top left as the sensor lay: turned to the right it is at the top right
  const at = await page.evaluate(`(async () => {
    const image = new Image(); image.src = 'data:image/jpeg;base64,${(await load(min, names(there[0])[1])).toString('base64')}'; await image.decode()
    const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 300; c.height = 400; g.drawImage(image, 0, 0)
    return [[280, 20], [20, 20], [280, 380]].map(([x, y]) => [...g.getImageData(x, y, 1, 1).data].slice(0, 3).map(v => (v > 128 ? 1 : 0)).join(''))
  })()`)
  expect(at).toEqual(['010', '001', '100'])
  await page.context().close()
})

test('a picture without order, too large for 1 MB at first, is made to fit', async ({ browser }) => {
  const page = await device(browser, min)
  await open(page)
  await form(page, 'ทราย')
  const noise = await page.evaluate<string>(`(async () => {
    const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = 1600
    const d = g.createImageData(1600, 1600); for (let i = 0; i < d.data.length; i += 65536) crypto.getRandomValues(new Uint8Array(d.data.buffer, i, Math.min(65536, d.data.length - i)))
    for (let i = 3; i < d.data.length; i += 4) d.data[i] = 255
    g.putImageData(d, 0, 0); return c.toDataURL('image/jpeg', 0.95).split(',')[1] })()`)
  await choose(page, { name: 'n.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(noise, 'base64') })
  await expect(seen(page)).toHaveCount(1)
  await save(page)
  await expect.poll(async () => (await rows(min)).map(r => r.uploaded)).toEqual([true])
  expect((await load(min, names((await rows(min))[0])[0])).length).toBeLessThanOrEqual(1048576)
  await page.context().close()
})

test('a file that is no picture and more than ten are said and left out, and one can be taken back before saving', async ({ browser }) => {
  const page = await device(browser, min)
  await open(page)
  await form(page, 'สิบ')
  const good = await draw(page, 40, 30)
  await choose(page, { name: 'IMG_1.HEIC', mimeType: 'image/heic', buffer: Buffer.from('ftypheic') }, good)
  await expect(alert(page)).toContainText('เปิด IMG_1.HEIC ไม่ได้')
  await expect(seen(page)).toHaveCount(1)
  await choose(page, ...Array<Picture>(11).fill(good))
  await expect(seen(page)).toHaveCount(10)
  await expect(alert(page)).toContainText('ใส่ได้ทริปละ 10 รูป ไม่ได้ใส่ 2 รูป')
  await expect(button(page, 'เลือกรูป')).toHaveCount(0)
  await button(page, 'เอารูปที่ 10 ออก').click()
  await expect(seen(page)).toHaveCount(9)
  await expect(button(page, 'เลือกรูป')).toBeFocused()
  await save(page)
  await expect.poll(async () => (await rows(min)).filter(r => r.uploaded).length, { timeout: 15_000 }).toBe(9)
  await page.context().close()
})

for (const answered of [false, true]) {
  test(`the connection is lost while a photo goes up, ${answered ? 'after' : 'before'} it arrived: the trip is safe, and again adds each photo once`, async ({ browser }) => {
    const page = await device(browser, min)
    await open(page)
    await form(page, 'ฝน')
    await choose(page, await draw(page, 40, 30), await draw(page, 30, 40))
    await page.route(FILES, only('POST', async route => {
      if (answered) await route.fetch()
      await route.abort('connectionreset')
    }))
    await save(page)
    await expect(alert(page)).toContainText('อัปโหลดไม่สำเร็จ 2 รูป')
    await expect(heading(page)).toHaveText('ฝน')
    expect(await titles(min)).toEqual(['ฝน'])
    await page.unroute(FILES)
    await button(page, 'ลองอีกครั้ง').click()
    await expect(alert(page)).toHaveCount(0)
    await expect.poll(async () => (await rows(min)).map(r => r.uploaded)).toEqual([true, true])
    await expect(seen(page)).toHaveCount(2)
    await page.context().close()
  })
}

test('the clock of the device is wrong: the session is renewed and the photo still goes up', async ({ browser }) => {
  const page = await device(browser, min)
  let refused = 0
  await open(page)
  await form(page, 'เวลา')
  await choose(page, await draw(page, 40, 30))
  await page.route(FILES, only('POST', route => (refused++ ? route.fallback() : route.fulfill({ status: 400, json: { statusCode: '403', error: 'Unauthorized', message: '"exp" claim timestamp check failed', code: 'AccessDenied' } }))))
  await save(page)
  await expect.poll(async () => (await rows(min)).map(r => r.uploaded)).toEqual([true])
  await expect(alert(page)).toHaveCount(0)
  await page.context().close()
})

for (const [status, json, text] of [
  [402, { message: 'exceed_storage_size_quota' }, 'พื้นที่ของแอปอาจเต็ม'], // https://supabase.com/docs/guides/platform/billing-faq
  [400, { statusCode: '413', error: 'Payload too large', message: 'x', code: 'EntityTooLarge' }, 'พื้นที่ของแอปอาจเต็ม'],
  [400, { statusCode: '423', error: 'Resource Locked', message: 'x', code: 'ResourceLocked' }, 'พื้นที่ของแอปอาจเต็ม'],
  [400, { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy', code: 'AccessDenied' }, 'ไม่มีสิทธิ์'],
] as const) {
  test(`an upload that the server refuses says why, and only a missing right says so: ${status} ${'code' in json ? json.code : ''}`, async ({ browser }) => {
    const page = await device(browser, min), { id } = await put(min, 'เต็ม')
    await open(page, `/t/${id}`)
    await page.route(FILES, only('POST', route => route.fulfill({ status, json, headers: { 'access-control-allow-origin': '*' } })))
    await choose(page, await draw(page, 40, 30))
    await expect(alert(page)).toContainText(text)
    if (text !== 'ไม่มีสิทธิ์') await expect(alert(page)).not.toContainText('ไม่มีสิทธิ์')
    await page.context().close()
  })
}

test('300 photos: it is said that those in groups the person has left count too', async ({ browser }) => {
  const page = await device(browser, min), { id } = await put(min, 'ครบ')
  await open(page, `/t/${id}`)
  await page.route(ROWS, only('POST', route => route.fulfill({ status: 409, json: { code: 'too_many_photos', message: 'x' }, headers: { 'access-control-allow-origin': '*' } })))
  await choose(page, await draw(page, 40, 30))
  await expect(alert(page)).toContainText('นับรูปในกลุ่มที่ออกไปแล้วด้วย')
  await page.context().close()
})

test('signed out, the form offers no photos and says why', async ({ page }) => {
  await open(page, '/add/TH-50')
  await expect(page.getByText('เพิ่มรูปได้เมื่อเข้าสู่ระบบ')).toBeVisible()
  await expect(page.locator('input[type=file]')).toHaveCount(0)
})

test('an upload that failed is told on the map too, and can be given up', async ({ browser }) => {
  const page = await device(browser, min)
  await open(page)
  await form(page, 'ลม')
  await choose(page, await draw(page, 40, 30))
  await page.route(FILES, only('POST', route => route.abort()))
  await save(page)
  await expect(alert(page)).toContainText('อัปโหลดไม่สำเร็จ')
  await page.goBack()
  const notice = page.locator('.notice', { hasText: 'รูป' })
  await expect(notice).toContainText('รูปของทริป ลม อัปโหลดไม่สำเร็จ 1 รูป')
  await notice.getByRole('button', { name: 'เปิดดู' }).click()
  await expect(heading(page)).toHaveText('ลม')
  await page.unroute(FILES)
  await pause(page)
  await button(page, 'ไม่ใส่รูปที่เหลือ').click()
  await expect(alert(page)).toHaveCount(0)
  await expect.poll(() => rows(min)).toEqual([]) // its row did not stay behind
  await page.context().close()
})

test('the page is closed while a photo goes up: the trip is there, what did not come is said, and whoever may change the trip removes it', async ({ browser }) => {
  const gang = await share(min, 'แก๊ง', 'friends', ton), page = await device(browser, ton)
  const { id } = await put(ton, 'แดด', { group_id: gang })
  await open(page, `/t/${id}`)
  const files = await hold(page, FILES)
  await choose(page, await draw(page, 40, 30))
  await files.asked
  await page.context().close()
  await rpc(ton, 'remove_member', { group_id: gang, user_id: ton.id }) // and the one who added it is gone
  await give(min, id, true)
  const next = await device(browser, min)
  await open(next, `/t/${id}`)
  await expect(tiles(next)).toHaveCount(2)
  await expect(tiles(next).getByText('ไฟล์ไม่ครบ')).toHaveCount(2)
  for (const left of [1, 0]) {
    await button(next, 'เอารูปที่ 1 ออก').click()
    await pause(next)
    await yes(next)
    await expect(tiles(next)).toHaveCount(left)
    await pause(next)
  }
  expect(await rows(min, id)).toEqual([])
  await next.context().close()
})

test('signing out while photos wait says that they will not be sent, until they are up', async ({ browser }) => {
  const page = await device(browser, min), found = complaints(page)
  await open(page)
  await to(page, '/account')
  const out = button(page, 'ออกจากระบบ'), line = page.locator('#unsent')
  await expect(out).toBeVisible()
  await expect(line).toHaveCount(0)
  await form(page, 'รอส่ง')
  await choose(page, await draw(page, 40, 30), await draw(page, 30, 40))
  await expect(seen(page)).toHaveCount(2)
  const files = await hold(page, FILES)
  await save(page)
  await files.asked
  await to(page, '/account')
  const words = 'ยังมีรูปที่ยังไม่ได้อัปโหลด 2 รูป ถ้าออกจากระบบตอนนี้ รูปเหล่านี้จะไม่ถูกส่ง'
  await expect(line).toHaveText(words)
  await expect(out).toHaveAccessibleDescription(words)
  files.release()
  await expect(line).toHaveCount(0, { timeout: 15_000 })
  await expect(out).not.toHaveAttribute('aria-describedby')
  expect(found).toEqual([])
  await page.context().close()
})

test('photos of a trip that the person can no longer see are not counted at sign-out', async ({ browser }) => {
  const gang = await share(min, 'แก๊ง', 'friends', ton), { id } = await put(ton, 'ของกลุ่ม', { group_id: gang })
  const page = await device(browser, ton)
  await open(page, `/t/${id}`)
  const files = await hold(page, FILES)
  await choose(page, await draw(page, 40, 30))
  await files.asked
  await to(page, '/account')
  await expect(page.locator('#unsent')).toBeVisible()
  await rpc(min, 'remove_member', { group_id: gang, user_id: ton.id })
  await front(page)
  await expect(page.locator('.shut')).toBeVisible()
  await expect(page.locator('#unsent')).toHaveCount(0)
  files.release()
  await page.context().close()
})

test('the session has ended when a photo is deleted: nothing is said about choosing photos', async ({ browser }) => {
  const page = await device(browser, min), { id } = await put(min, 'ลบไม่ได้')
  await give(min, id)
  await open(page, `/t/${id}`)
  await tile(page, 1).click()
  await pause(page)
  await button(page, 'ลบรูปนี้').click()
  await page.evaluate(`{ const s = JSON.parse(localStorage['account.session']); localStorage['account.session'] = JSON.stringify({ ...s, expires_at: 1, refresh_token: 'gone' }) }`)
  await pause(page)
  await yes(page)
  await expect(question(page).getByRole('alert')).toHaveText('ต้องเข้าสู่ระบบอีกครั้งก่อน')
  await page.context().close()
})

const AGAIN = 'รูปที่ยังไม่ได้อัปโหลดต้องเลือกใหม่หลังเข้าสู่ระบบ'
for (const chosen of [1, 0]) {
  test(`the session has ended when a trip with ${chosen} chosen photos is saved: beside the failure it says what becomes of them`, async ({ browser }) => {
    const page = await device(browser, min)
    await open(page)
    await form(page, 'หมดเวลา')
    await expect(page.getByRole('radio', { name: 'ส่วนตัว' })).toBeChecked() // the account is read: a press before that saves nothing
    if (chosen) {
      await choose(page, await draw(page, 40, 30))
      await expect(seen(page)).toHaveCount(1)
    }
    await page.evaluate(`{ const s = JSON.parse(localStorage['account.session']); localStorage['account.session'] = JSON.stringify({ ...s, expires_at: 1, refresh_token: 'gone' }) }`)
    await save(page)
    const beside = page.locator('.save')
    await expect(beside).toContainText('สิ่งที่พิมพ์ไว้จะยังอยู่')
    if (chosen) await expect(beside.getByText(AGAIN)).toBeInViewport({ ratio: 1 })
    else await expect(beside).not.toContainText(AGAIN)
    await expect(page.getByText('ต้องเลือก')).toHaveCount(chosen) // said once
    await page.context().close()
  })
}

test('the session ends while photos go up: they are to be chosen again, and the way to sign in is there', async ({ browser }) => {
  const page = await device(browser, min), { id } = await put(min, 'หมดเวลา')
  await open(page, `/t/${id}`)
  await expect(button(page, 'เพิ่มรูป')).toBeVisible()
  await page.evaluate(`{ const s = JSON.parse(localStorage['account.session']); localStorage['account.session'] = JSON.stringify({ ...s, expires_at: 1, refresh_token: 'gone' }) }`)
  await choose(page, await draw(page, 40, 30))
  await expect(alert(page)).toContainText('ต้องเข้าสู่ระบบอีกครั้งก่อน รูปที่ยังไม่ได้อัปโหลดต้องเลือกใหม่หลังเข้าสู่ระบบ')
  await expect(button(page, 'ลองอีกครั้ง')).toHaveCount(0)
  const again = button(page, 'เข้าสู่ระบบอีกครั้ง')
  expect((await again.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  await pause(page)
  await again.click()
  await expect(page.locator('.sign-in')).toContainText('หมดเวลาเข้าสู่ระบบแล้ว')
  await page.context().close()
})

test('the answer to the save is lost: once the trip is known to be there, its photos follow', async ({ browser }) => {
  const page = await device(browser, min), trips = `${API}/rest/v1/trips?**`
  await open(page)
  await form(page, 'หมอก')
  await choose(page, await draw(page, 40, 30))
  await page.route(trips, only('POST', async route => {
    await route.fetch()
    await route.abort()
  }))
  await save(page)
  await expect(alert(page).first()).toContainText('ยังไม่รู้ว่าบันทึกแล้วหรือไม่')
  expect(await rows(min)).toEqual([])
  await page.unroute(trips)
  await to(page, '/')
  await front(page)
  await expect(page.locator('.notice', { hasText: 'หมอก' }).first()).toContainText('บันทึกแล้ว')
  await expect.poll(async () => (await rows(min)).map(r => r.uploaded)).toEqual([true])
  await page.context().close()
})

test('photos are added on a trip that is there, by its creator or the owner of the group; others only see them', async ({ browser }) => {
  const gang = await share(min, 'แก๊ง', 'friends', ton), { id } = await put(min, 'ถ้ำ', { group_id: gang })
  const [page, other] = await Promise.all([device(browser, min), device(browser, ton)])
  await open(page, `/t/${id}`)
  await choose(page, await draw(page, 40, 30))
  await expect.poll(async () => (await rows(min, id)).map(r => r.uploaded)).toEqual([true]) // what shows here before may be the one still on its way
  await open(other, `/t/${id}`)
  await expect(seen(other)).toHaveCount(1)
  await expect(other.locator('.photos').getByRole('button')).toHaveText([''])
  await tile(other, 1).click()
  await expect(viewer(other).getByRole('img')).toBeVisible()
  await expect(button(other, 'ลบรูปนี้')).toHaveCount(0)
  await Promise.all([page.context().close(), other.context().close()])
})

// ---------- the viewer
test('the viewer is used by keyboard, by swiping and by the back button', async ({ browser }) => {
  const page = await device(browser, min), { id } = await put(min, 'เกาะ')
  for (let n = 0; n < 3; n++) await give(min, id)
  await open(page, '/')
  await to(page, `/t/${id}`)
  await expect(seen(page)).toHaveCount(3)
  await tile(page, 2).press('Enter')
  const shows = (n: number) => expect(viewer(page).getByRole('img', { name: `รูปที่ ${n} ของทริป เกาะ` })).toBeVisible()
  await shows(2)
  await page.keyboard.press('ArrowRight')
  await shows(3)
  await page.keyboard.press('ArrowRight') // the last one
  await shows(3)
  await page.keyboard.press('ArrowLeft')
  await shows(2)
  const swipe = (dx: number, dy = 0) => viewer(page).evaluate((e, [dx, dy]) => {
    const { Touch: T, TouchEvent: E } = globalThis as unknown as Record<string, new (...a: unknown[]) => { }>
    const touch = (x: number, y: number) => new T({ identifier: 1, target: e, clientX: x, clientY: y })
    const el = e as unknown as { dispatchEvent: (e: unknown) => void }
    el.dispatchEvent(new E('touchstart', { bubbles: true, touches: [touch(200, 300)], changedTouches: [touch(200, 300)] }))
    el.dispatchEvent(new E('touchend', { bubbles: true, touches: [], changedTouches: [touch(200 + dx, 300 + dy)] }))
  }, [dx, dy])
  await swipe(-120)
  await shows(3)
  await swipe(120)
  await shows(2)
  await swipe(60, 200) // that was no swipe to the side
  await shows(2)
  await page.goBack()
  await expect(viewer(page)).toHaveCount(0)
  await expect(page).toHaveURL(`/t/${id}`)
  await expect(tile(page, 2)).toBeFocused()
  await page.keyboard.press('Enter')
  await shows(2)
  await page.keyboard.press('Escape')
  await expect(viewer(page)).toHaveCount(0)
  await page.goBack() // the way back is not longer than before
  await expect(page).toHaveURL('/')
  await page.context().close()
})

test('the focus is never lost when the viewer closes: with its question open, and after a reload', async ({ browser }) => {
  const page = await device(browser, min), { id } = await put(min, 'แหลม')
  await give(min, id)
  await open(page, `/t/${id}`)
  await tile(page, 1).click()
  await pause(page)
  await button(page, 'ลบรูปนี้').click()
  await expect(question(page)).toBeVisible()
  await page.goBack()
  await expect(viewer(page)).toHaveCount(0)
  await expect(page.locator('.trip :focus')).toHaveCount(1)
  await pause(page)
  await tile(page, 1).click()
  await expect(viewer(page)).toBeVisible()
  await page.reload()
  await expect(viewer(page).getByRole('img')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(viewer(page)).toHaveCount(0)
  await expect(page.locator('.trip :focus')).toHaveCount(1)
  await page.context().close()
})

// ---------- deleting
test('a photo is deleted from the viewer, files and row', async ({ browser }) => {
  const page = await device(browser, min), { id } = await put(min, 'ป่า')
  const [first, second] = [await give(min, id), await give(min, id)]
  await open(page, `/t/${id}`)
  await tile(page, 1).click()
  await pause(page)
  await button(page, 'ลบรูปนี้').click()
  await pause(page)
  await page.route(FILES, only('DELETE', route => route.abort()))
  await yes(page)
  await expect(question(page).getByRole('alert')).toContainText('ตรวจอินเทอร์เน็ต')
  expect(await rows(min)).toHaveLength(2)
  await page.unroute(FILES)
  await yes(page)
  await expect(viewer(page)).toHaveCount(0)
  await expect(seen(page)).toHaveCount(1)
  expect((await rows(min)).map(r => r.id)).toEqual([second.id])
  expect((await get(min, names(first)[0])).ok).toBe(false)
  await page.context().close()
})

test('a trip is deleted with its photos, files first; when those cannot be removed nothing is, and when it stops half way it goes on', async ({ browser }) => {
  const page = await device(browser, min), { id } = await put(min, 'น้ำตก'), photos = [await give(min, id), await give(min, id), await give(min, id, true)]
  await open(page, `/t/${id}`)
  await expect(tiles(page)).toHaveCount(3)
  await askToDelete(page)
  await expect(question(page)).toContainText('รวมรูป 3 รูป')
  await page.route(FILES, only('DELETE', route => route.fulfill({ status: 500, json: { statusCode: '500', message: 'x' } })))
  await yes(page)
  await expect(question(page).getByRole('alert')).toContainText('ตรวจอินเทอร์เน็ต')
  expect(await titles(min)).toEqual(['น้ำตก'])
  for (const name of photos.slice(0, 2).flatMap(names)) expect((await get(min, name)).ok).toBe(true)
  await page.unroute(FILES)
  await question(page).getByRole('button', { name: 'ยกเลิก' }).click()
  const trips = `${API}/rest/v1/trips?**`
  await page.route(trips, only('DELETE', route => route.abort())) // the files go, then the connection
  await pause(page)
  await askToDelete(page)
  await yes(page)
  await expect(question(page).getByRole('alert')).toContainText('ตรวจอินเทอร์เน็ต')
  expect(await titles(min)).toEqual(['น้ำตก'])
  await page.unroute(trips)
  await question(page).getByRole('button', { name: 'ยกเลิก' }).click()
  await pause(page)
  await askToDelete(page)
  await yes(page)
  await expect(page).toHaveURL('/')
  expect(await titles(min)).toEqual([])
  expect(await rows(min)).toEqual([])
  await page.context().close()
})

for (const what of ['is edited', 'gets another photo'] as const) {
  test(`a trip that ${what} after it was shown is not deleted, and no file is lost`, async ({ browser }) => {
    const gang = await share(min, 'แก๊ง', 'friends', ton), page = await device(browser, min), { id } = await put(ton, 'สวน', { group_id: gang }), photo = await give(ton, id)
    await open(page, `/t/${id}`)
    await expect(seen(page)).toHaveCount(1)
    if (what === 'is edited') await call(ton, 'PATCH', `/rest/v1/trips?id=eq.${id}`, { note: 'ใหม่' })
    else await give(ton, id)
    await askToDelete(page)
    await yes(page)
    await expect(question(page).getByRole('alert')).toContainText('ดูฉบับล่าสุดก่อน')
    expect(await titles(min)).toEqual(['สวน'])
    for (const name of names(photo)) expect((await get(ton, name)).ok).toBe(true)
    if (what === 'gets another photo') await expect(seen(page)).toHaveCount(2)
    await page.context().close()
  })
}

test('a trip that changes in the very moment its files go: it stays, and it is said that the photos are gone', async ({ browser }) => {
  const page = await device(browser, min), { id } = await put(min, 'ทุ่ง')
  await give(min, id)
  await open(page, `/t/${id}`)
  await expect(seen(page)).toHaveCount(1)
  await page.route(FILES, only('DELETE', async route => {
    await call(min, 'PATCH', `/rest/v1/trips?id=eq.${id}`, { note: 'ใหม่' })
    await route.fallback()
  }))
  await askToDelete(page)
  await yes(page)
  await expect(question(page).getByRole('alert')).toContainText('ลบรูปแล้ว แต่ยังไม่ได้ลบทริป เพราะทริปหรือรูปเพิ่งเปลี่ยนไป')
  expect(await titles(min)).toEqual(['ทุ่ง'])
  await page.context().close()
})

test('a group is deleted with the photos of all its trips; not when it has changed, and then no file is lost', async ({ browser }) => {
  const gang = await share(min, 'แก๊ง', 'friends', ton), page = await device(browser, min)
  const trips = [await put(min, 'หนึ่ง', { group_id: gang }), await put(ton, 'สอง', { group_id: gang })], photos = [await give(min, trips[0].id), await give(ton, trips[1].id), await give(ton, trips[1].id, true)]
  await open(page, `/g/${gang}`)
  await page.locator('.danger-zone summary').click()
  await expect(page.locator('.danger-zone')).toContainText('2 ทริปในกลุ่มและรูปทั้งหมด')
  const remove = async () => {
    await page.locator('.danger-zone input').fill('แก๊ง')
    await button(page, 'ลบกลุ่ม').click()
  }
  await put(ton, 'สาม', { group_id: gang })
  await remove()
  await expect(page.locator('.danger-zone').getByRole('alert')).toContainText('เพิ่งเปลี่ยนไป')
  for (const name of photos.slice(0, 2).flatMap(names)) expect((await get(ton, name)).ok).toBe(true)
  await expect(page.locator('.danger-zone')).toContainText('3 ทริป')
  await pause(page)
  await remove()
  await expect(page).toHaveURL('/')
  expect(await rows(min)).toEqual([])
  expect((await call(min, 'GET', `/rest/v1/groups?id=eq.${gang}`))).toEqual([])
  await page.context().close()
})

test('a group that changes in the very moment its files go: it stays, and it is said that the photos are gone', async ({ browser }) => {
  const gang = await share(min, 'แก๊ง', 'friends', ton), page = await device(browser, min), { id } = await put(min, 'หนึ่ง', { group_id: gang })
  await give(min, id)
  await open(page, `/g/${gang}`)
  await page.route(FILES, only('DELETE', async route => {
    await put(ton, 'สอง', { group_id: gang })
    await route.fallback()
  }))
  await page.locator('.danger-zone summary').click()
  await page.locator('.danger-zone input').fill('แก๊ง')
  await button(page, 'ลบกลุ่ม').click()
  await expect(page.locator('.danger-zone').getByRole('alert')).toContainText('ลบรูปแล้ว แต่ยังไม่ได้ลบกลุ่ม')
  expect(await titles(min)).toEqual(['สอง', 'หนึ่ง'])
  await page.context().close()
})

for (const count of [1, 2]) {
  test(`a trip is to be deleted while ${count} of its photos go up: when it stays, no photo is lost, and then it goes at once`, async ({ browser }) => {
    const page = await device(browser, min), { id } = await put(min, 'ลาน'), looks = `${API}/rest/v1/trips?select=updated_at**`
    await open(page, `/t/${id}`)
    await expect(button(page, 'เพิ่มรูป')).toBeVisible()
    const files = await hold(page, FILES)
    await choose(page, ...Array<Picture>(count).fill(await draw(page, 40, 30)))
    await expect(page.locator('.photos .waiting')).toHaveCount(count)
    await files.asked
    await page.route(looks, route => route.abort())
    await askToDelete(page)
    await yes(page)
    await expect(question(page).getByRole('alert')).toContainText('ตรวจอินเทอร์เน็ต')
    await question(page).getByRole('button', { name: 'ยกเลิก' }).click()
    files.release()
    await expect(page.locator('.photos .picture img')).toHaveCount(1)
    if (count > 1) {
      await expect(alert(page)).toContainText('อัปโหลดไม่สำเร็จ 1 รูป')
      await pause(page)
      await button(page, 'ลองอีกครั้ง').click()
    }
    await expect.poll(async () => (await rows(min)).map(r => r.uploaded)).toEqual(Array(count).fill(true))
    await expect(alert(page)).toHaveCount(0)
    await page.unroute(looks)
    let release!: () => void
    const free = new Promise<void>(done => { release = done }), asked = page.waitForRequest(r => r.method() === 'POST' && r.url().includes('/storage/'))
    await page.route(FILES, only('POST', route => free.then(() => route.fallback())))
    await choose(page, await draw(page, 40, 30))
    await asked
    await askToDelete(page)
    await yes(page)
    await expect(page).toHaveURL('/')
    release()
    expect(await titles(min)).toEqual([])
    await page.context().close()
  })
}

for (const offline of [false, true]) {
  test(`a trip whose photo has failed to go up is deleted at the first try${offline ? ', also when the list could not be read again' : ', and the question counts that photo'}`, async ({ browser }) => {
    const page = await device(browser, min), { id } = await put(min, 'บึง')
    await open(page, `/t/${id}`)
    await expect(button(page, 'เพิ่มรูป')).toBeVisible()
    await page.route(FILES, only('POST', route => route.abort()))
    if (offline) await page.route(ROWS, only('GET', route => route.abort()))
    await choose(page, await draw(page, 40, 30))
    await expect(alert(page)).toContainText('อัปโหลดไม่สำเร็จ 1 รูป')
    await expect.poll(async () => (await rows(min)).length).toBe(1)
    await expect(screen(page).locator('.photos')).not.toContainText('โหลดรูปไม่ได้') // one message is enough
    await askToDelete(page)
    if (!offline) await expect(question(page)).toContainText('รวมรูป 1 รูป')
    await yes(page)
    await expect(page).toHaveURL('/')
    expect(await titles(min)).toEqual([])
    await page.context().close()
  })
}

const PARTLY = 'รูปอาจถูกลบไปแล้ว'
for (const what of ['photo', 'trip', 'group'] as const) {
  test(`the files are gone and then the connection: that is told, and a ${what} is deleted by the next try`, async ({ browser }) => {
    const gang = await share(min, 'แก๊ง', 'friends', ton), page = await device(browser, min), { id } = await put(min, 'ถ้ำ', { group_id: gang })
    await give(min, id)
    const table = what === 'photo' ? ROWS : what === 'trip' ? `${API}/rest/v1/trips?**` : `${API}/rest/v1/rpc/delete_group`
    await page.route(table, only(what === 'group' ? 'POST' : 'DELETE', route => route.abort()))
    if (what === 'group') {
      await open(page, `/g/${gang}`)
      await page.locator('.danger-zone summary').click()
      const remove = async () => {
        await page.locator('.danger-zone input').fill('แก๊ง')
        await button(page, 'ลบกลุ่ม').click()
      }
      await remove()
      await expect(page.locator('.danger-zone').getByRole('alert')).toContainText(PARTLY)
      await page.unroute(table)
      await pause(page)
      await remove()
    } else {
      await open(page, `/t/${id}`)
      await expect(seen(page)).toHaveCount(1)
      const ask = async () => {
        if (what === 'trip') return askToDelete(page)
        await tile(page, 1).click()
        await pause(page)
        await button(page, 'ลบรูปนี้').click()
        await pause(page)
      }
      await ask()
      await yes(page)
      if (what === 'trip') {
        await expect(question(page).getByRole('alert')).toContainText(PARTLY)
        await question(page).getByRole('button', { name: 'ยกเลิก' }).click()
      } else await expect(alert(page)).toContainText(PARTLY) // the viewer has closed: there is nothing to show
      await expect(tiles(page)).toContainText('ไฟล์ไม่ครบ')
      await pause(page)
      await button(page, 'เอารูปที่ 1 ออก').click()
      await expect(question(page)).toContainText('หรือลบค้างไว้')
      await page.unroute(table)
      await pause(page)
      if (what === 'photo') await yes(page)
      else {
        await question(page).getByRole('button', { name: 'ยกเลิก' }).click()
        await pause(page)
        await askToDelete(page)
        await yes(page)
        await expect(page).toHaveURL('/')
      }
    }
    await expect.poll(() => rows(min)).toEqual([])
    await page.context().close()
  })
}

// ---------- nothing stays
test('after signing out nothing of the photos is left on the device, and nothing was kept for later', async ({ browser }) => {
  const page = await device(browser, min), { id } = await put(min, 'ลับ'), caching: (string | undefined)[] = []
  page.on('response', r => r.url().includes('/storage/') && r.request().method() === 'GET' && caching.push(r.headers()['cache-control']))
  await page.addInitScript(`window.urls = []; const make = URL.createObjectURL; URL.createObjectURL = b => { const u = make.call(URL, b); if (b.type.startsWith('image/')) window.urls.push(u); return u }`)
  await open(page, `/t/${id}`)
  await choose(page, await draw(page, 40, 30))
  await expect(tile(page, 1).locator('img')).toBeVisible()
  await tile(page, 1).click()
  await expect(viewer(page).getByRole('img')).toBeVisible()
  const [photo] = await rows(min)
  await page.keyboard.press('Escape')
  await form(page, 'ร่าง')
  await choose(page, await draw(page, 40, 30))
  await expect(seen(page)).toHaveCount(1)
  await to(page, '/account')
  await button(page, 'ออกจากระบบ').click()
  await expect(page).toHaveURL('/')
  expect(await kept(page)).not.toContain(photo.id)
  const alive = () => page.evaluate<number>(`Promise.all(window.urls.map(async u => { const i = new Image(); i.src = u; return i.decode().then(() => 1, () => 0) })).then(all => all.reduce((a, b) => a + b, 0))`)
  expect(await page.evaluate('window.urls.length')).toBeGreaterThan(2)
  await expect.poll(alive).toBe(0)
  expect(caching.length).toBeGreaterThan(1)
  for (const said of caching) expect(said).toContain('no-store')
  expect(await page.evaluate('caches.keys()')).toEqual([])
  await page.context().close()
})

test('put out of the group: its photos go from the screen, and no more can be loaded', async ({ browser }) => {
  const gang = await share(min, 'แก๊ง', 'friends', ton), page = await device(browser, ton), { id } = await put(min, 'ถ้ำ', { group_id: gang })
  const photo = await give(min, id)
  await open(page, `/t/${id}`)
  await tile(page, 1).click()
  await expect(viewer(page).getByRole('img')).toBeVisible()
  await rpc(min, 'remove_member', { group_id: gang, user_id: ton.id })
  for (const name of names(photo)) expect((await get(ton, name)).ok).toBe(false)
  await front(page)
  await expect(page.locator('.photos, dialog.viewer')).toHaveCount(0)
  await expect(page.locator('img')).toHaveCount(0)
  await page.context().close()
})

test('put out of the group and nothing has told the page: a tap on a photo does', async ({ browser }) => {
  const gang = await share(min, 'แก๊ง', 'friends', ton), page = await device(browser, ton), { id } = await put(min, 'ถ้ำ', { group_id: gang })
  await give(min, id)
  await open(page, `/t/${id}`)
  await expect(seen(page)).toHaveCount(1)
  await rpc(min, 'remove_member', { group_id: gang, user_id: ton.id })
  await tile(page, 1).click()
  await expect(page.locator('.photos, dialog.viewer')).toHaveCount(0)
  await expect(page.locator('.shut')).toContainText('แก๊ง')
  expect(await kept(page)).not.toContain('ถ้ำ')
  await page.context().close()
})

for (const what of ['photo', 'trip'] as const) {
  test(`put out of the group: deleting a ${what} there is not said to be done`, async ({ browser }) => {
    const gang = await share(min, 'แก๊ง', 'friends', ton), page = await device(browser, ton), { id } = await put(ton, 'ถ้ำ', { group_id: gang })
    if (what === 'photo') await give(ton, id)
    await open(page, `/t/${id}`)
    if (what === 'photo') {
      await tile(page, 1).click()
      await expect(viewer(page).getByRole('img')).toBeVisible()
      await pause(page)
      await button(page, 'ลบรูปนี้').click()
      await pause(page)
    } else await askToDelete(page)
    await rpc(min, 'remove_member', { group_id: gang, user_id: ton.id })
    await yes(page)
    await expect(page.locator('.photos, dialog.viewer')).toHaveCount(0)
    await expect(page.locator('.shut')).toContainText('แก๊ง')
    await expect(page.getByText('ลบทริป ถ้ำ แล้ว')).toHaveCount(0)
    expect(await kept(page)).not.toContain('ถ้ำ')
    expect(await titles(min)).toEqual(['ถ้ำ'])
    if (what === 'photo') expect(await rows(min, id)).toHaveLength(1)
    await page.context().close()
  })
}

for (const what of ['photo', 'trip'] as const) {
  test(`a ${what} that somebody else has deleted already counts as deleted`, async ({ browser }) => {
    const gang = await share(min, 'แก๊ง', 'friends', ton), page = await device(browser, ton), { id } = await put(ton, 'ถ้ำ', { group_id: gang })
    if (what === 'photo') {
      const photo = await give(ton, id)
      await open(page, `/t/${id}`)
      await tile(page, 1).click()
      await expect(viewer(page).getByRole('img')).toBeVisible()
      await pause(page)
      await button(page, 'ลบรูปนี้').click()
      await pause(page)
      await call(min, 'DELETE', '/storage/v1/object/photos', { prefixes: names(photo) })
      await call(min, 'DELETE', `/rest/v1/photos?id=eq.${photo.id}`)
      await yes(page)
      await expect(viewer(page)).toHaveCount(0)
      await expect(tiles(page)).toHaveCount(0)
      await expect(alert(page)).toHaveCount(0)
    } else {
      await open(page, `/t/${id}`)
      await askToDelete(page)
      await call(min, 'DELETE', `/rest/v1/trips?id=eq.${id}`)
      await yes(page)
      await expect(page).toHaveURL('/')
      await expect(page.getByText('ลบทริป ถ้ำ แล้ว')).toHaveCount(1)
    }
    await page.context().close()
  })
}

test('an answer from before a deletion does not bring the photo back', async ({ browser }) => {
  const page = await device(browser, min), { id } = await put(min, 'หาด')
  await give(min, id)
  const second = await give(min, id)
  await open(page, `/t/${id}`)
  await expect(seen(page)).toHaveCount(2)
  await to(page, '/')
  let release!: () => void, read!: () => void
  const free = new Promise<void>(done => { release = done }), asked = new Promise<void>(done => { read = done })
  await page.route(ROWS, only('GET', async route => {
    const response = await route.fetch()
    read()
    await free
    await route.fulfill({ response })
  }), { times: 1 })
  await to(page, `/t/${id}`)
  await asked
  await tile(page, 1).click()
  await pause(page)
  await button(page, 'ลบรูปนี้').click()
  await pause(page)
  await yes(page)
  await expect(tiles(page)).toHaveCount(1)
  release()
  await page.waitForTimeout(500)
  await expect(tiles(page)).toHaveCount(1)
  expect((await rows(min)).map(r => r.id)).toEqual([second.id])
  await page.context().close()
})

for (const when of ['before', 'after'] as const) {
  test(`a trip is deleted during its upload, and ${when} that is known the upload is refused and the connection goes: the copy of the others stays`, async ({ browser }) => {
    const page = await device(browser, min), { id } = await put(min, 'ลาน'), trips = `${API}/rest/v1/trips?**`
    await put(min, 'อีกทริป')
    await open(page, `/t/${id}`)
    await expect(button(page, 'เพิ่มรูป')).toBeVisible()
    let release!: () => void, tell!: () => void, gone!: () => void
    const free = new Promise<void>(done => { release = done }), told = new Promise<void>(done => { tell = done }), deleted = new Promise<void>(done => { gone = done })
    const asked = page.waitForRequest(r => r.method() === 'POST' && r.url().includes('/storage/')), refused = page.waitForResponse(r => r.request().method() === 'POST' && r.url().includes('/storage/'))
    await page.route(FILES, only('POST', route => free.then(() => route.fallback())))
    await page.route(trips, only('DELETE', async route => {
      const response = await route.fetch()
      gone()
      await told
      await route.fulfill({ response })
    }))
    await choose(page, await draw(page, 40, 30))
    await asked
    await askToDelete(page)
    await yes(page)
    await deleted
    if (when === 'after') {
      tell()
      await expect(page).toHaveURL(/\/p\//)
      await page.waitForTimeout(500) // for the reading that follows
    }
    await page.route(`${API}/rest/**`, only('GET', route => route.abort()))
    release()
    expect((await refused).ok()).toBe(false)
    await page.waitForTimeout(500)
    tell()
    await expect(page).toHaveURL(/\/p\//)
    await expect(page.getByText('อีกทริป').first()).toBeVisible()
    expect(await kept(page)).toContain('อีกทริป')
    await page.context().close()
  })
}

test('a group is deleted during an upload to it, which is refused then, and the connection goes: the copy of the others stays', async ({ browser }) => {
  const gang = await share(min, 'แก๊ง', 'friends', ton), page = await device(browser, min), { id } = await put(min, 'ลาน', { group_id: gang })
  await put(min, 'อีกทริป')
  await open(page, `/t/${id}`)
  await expect(button(page, 'เพิ่มรูป')).toBeVisible()
  let release!: () => void
  const free = new Promise<void>(done => { release = done })
  const asked = page.waitForRequest(r => r.method() === 'POST' && r.url().includes('/storage/')), refused = page.waitForResponse(r => r.request().method() === 'POST' && r.url().includes('/storage/'))
  await page.route(FILES, only('POST', route => free.then(() => route.fallback())))
  await choose(page, await draw(page, 40, 30))
  await asked
  await to(page, `/g/${gang}`)
  await page.locator('.danger-zone summary').click()
  await page.locator('.danger-zone input').fill('แก๊ง')
  await button(page, 'ลบกลุ่ม').click()
  await expect(page).toHaveURL('/')
  await page.waitForTimeout(500) // for the reading that follows
  await page.route(`${API}/rest/**`, only('GET', route => route.abort()))
  release()
  expect((await refused).ok()).toBe(false)
  await page.waitForTimeout(500)
  expect(await kept(page)).toContain('อีกทริป')
  await page.context().close()
})

test('somebody who opens a trip during an upload sees the photo once the page comes back to the front', async ({ browser }) => {
  const gang = await share(min, 'แก๊ง', 'friends', ton), page = await device(browser, ton), { id } = await put(min, 'ถ้ำ', { group_id: gang })
  const photo = await give(min, id, true)
  await open(page, `/t/${id}`)
  await expect(tiles(page)).toContainText('ไฟล์ไม่ครบ')
  const res = await fetch(`${API}/storage/v1/object/photos/${names(photo)[0]}`, { method: 'POST', body: JPEG, headers: { Authorization: `Bearer ${min.session.access_token}` } })
  expect(res.ok).toBe(true)
  await front(page)
  await expect(tile(page, 1).locator('img')).toBeVisible()
  await expect(tiles(page).getByText('ไฟล์ไม่ครบ')).toHaveCount(0)
  await page.context().close()
})

test('the photos cannot be loaded: it is said, and trying again helps', async ({ browser }) => {
  const page = await device(browser, min), { id } = await put(min, 'เขา')
  await give(min, id)
  await page.route(ROWS, route => route.abort())
  await open(page, `/t/${id}`)
  await expect(screen(page).locator('.photos')).toContainText('โหลดรูปไม่ได้')
  await page.unroute(ROWS)
  await page.route(FILES, route => route.abort())
  await button(page, 'ลองใหม่').click()
  await expect(tiles(page)).toContainText('โหลดรูปไม่ได้')
  await page.context().close()
})
