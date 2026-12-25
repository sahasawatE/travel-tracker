# ช่วง B: บัญชี กลุ่ม และรูป — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

สถานะ: **อนุมัติแล้ว** 25 ธ.ค. 2569

**Goal:** เพื่อนและครอบครัวล็อกอินด้วย Google เห็นทริปของกลุ่มเดียวกัน แก้และลบทริปได้ และแนบรูปได้

**Architecture:** เว็บยังเป็นไฟล์นิ่งบน Vercel และคุยกับ Supabase ตรงจากเบราว์เซอร์ สิทธิ์ทั้งหมดบังคับในฐานข้อมูล (RLS) ไม่ใช่ในหน้าเว็บ คนที่ไม่ล็อกอินใช้แอปได้เหมือนเดิมโดยทริปอยู่ในเครื่อง

**Tech Stack:** ของเดิม + `@supabase/supabase-js` (โหลดเมื่อต้องใช้) + Supabase CLI สำหรับพัฒนาและทดสอบในเครื่อง (ต้องเปิด Docker)

**Spec:** [เอกสารออกแบบ](../../2026-12-24-trip-tracker-design.md) และ [แผนโฮสต์และฐานข้อมูล](../../2026-12-24-hosting-and-database-plan.md) ภาพจออยู่ใน `design/b-mobile.png`

---

## ส่วนที่ 1: สรุปสำหรับอนุมัติ

### ลำดับงาน
| งาน | ได้อะไร | ขึ้นเว็บ |
|---|---|---|
| 1. แก้และลบทริป | แก้ทริปที่พิมพ์ผิดได้ ใช้ได้เลยโดยไม่ต้องล็อกอิน | **รอบ 1** |
| 2. กลุ่มไม่ตายตัว | แอปรองรับหลายกลุ่ม หลายสี | |
| 3. ฐานข้อมูลและสิทธิ์ | ตารางและกฎ พร้อมเทสต์ว่าคนนอกกลุ่มอ่านไม่ได้ | |
| 4. ล็อกอิน Google และทริปในบัญชี | เปิดเครื่องไหนก็เห็นทริปเดิม | |
| 5. ย้ายทริปจากเครื่องขึ้นบัญชี | ทริปที่จดไว้แล้วไม่ต้องพิมพ์ใหม่ | |
| 6. สำรองรายวันและลองกู้จริง | ข้อมูลไม่หายแม้ฐานข้อมูลพัง | **รอบ 2** |
| 7. สร้างกลุ่มและลิงก์ชวน | เพื่อนและครอบครัวเข้ามาใช้ | **รอบ 3** |
| 8. รูป | แนบรูป เห็นเฉพาะคนในกลุ่ม | **รอบ 4** |

ต่างจากลำดับเดิม 2 จุด: ย้ายการแก้และลบทริปมาก่อน เพราะไม่ต้องรอฐานข้อมูล และทำระบบสำรองก่อนชวนคนอื่นเข้ามา
ทุกรอบถามคุณก่อน merge เข้า `main` เพราะ push เข้า `main` คือขึ้นเว็บจริง

### สิ่งที่ผมตัดสินใจแทน (แก้ได้)
1. **สีของกลุ่ม:** เลือกได้ 5 สี (ชมพู เหลือง ส้ม ม่วง ฟ้า) สองกลุ่มใช้สีซ้ำกันได้ สีเขียวเป็นของกลุ่มส่วนตัวเท่านั้น
2. **หน้าคำชวน:** ก่อนเข้าร่วมเห็นแค่ชื่อกลุ่ม ชื่อคนชวน และจำนวนสมาชิก **ไม่เห็นแผนที่ ทริป หรือชื่อสมาชิก** ต่างจากภาพออกแบบ เพราะลิงก์อาจถูกส่งต่อ
3. **เอาสมาชิกออก:** ลิงก์ชวนเดิมของกลุ่มถูกยกเลิกทันที ไม่อย่างนั้นคนนั้นกลับเข้ามาได้เอง
4. **เจ้าของออกจากกลุ่มไม่ได้** ต้องลบกลุ่ม ซึ่งลบทริปในกลุ่มทั้งหมด และต้องพิมพ์ชื่อกลุ่มยืนยัน
5. **ไม่มีเน็ต:** คนที่ล็อกอินดูทริปล่าสุดที่เคยโหลดได้ แต่เพิ่มหรือแก้ไม่ได้ ข้อความในฟอร์มไม่หาย กดลองใหม่ได้
6. **ใครสมัครได้:** ใครที่มี Google ก็ล็อกอินได้ แต่เห็นเฉพาะกลุ่มของตัวเอง มีเพดานกันคนแปลกหน้าใช้พื้นที่ฟรีจนเต็ม: 10 กลุ่มต่อคน 1,000 ทริปต่อกลุ่ม 10 รูปต่อทริป 300 รูปต่อคน

### เรื่องที่พบตอนค้นคว้า และทางแก้
| ปัญหา | ทางแก้ |
|---|---|
| Google ไม่ให้ล็อกอินในเบราว์เซอร์ของแอปแชต ซึ่งน่าจะรวม LINE | ลิงก์ชวนใส่ `openExternalBrowser=1` ให้ LINE เปิดใน Safari/Chrome และหน้าล็อกอินมีคำแนะนำถ้ายังอยู่ในแอปแชต |
| repo นี้สาธารณะ ไฟล์สำรองในนี้เท่ากับเปิดอีเมลทุกคน | สำรองจาก repo **ส่วนตัว** แยกต่างหาก และไม่คัดลอกข้อมูลล็อกอิน |
| Supabase ฟรีหยุดเมื่อแทบไม่มีคนใช้ 7 วัน | งานสำรองอ่านฐานข้อมูลทุกวัน เอกสารไม่ยืนยันว่าพอ จึงต้องเฝ้าดูจริง Supabase ส่งอีเมลเตือนล่วงหน้า |
| หน้าล็อกอิน Google แสดงที่อยู่ `….supabase.co` ไม่ใช่ชื่อแอป | รับไว้ แก้ได้ต้องจ่ายเงินหรือยืนยันแบรนด์กับ Google บอกเพื่อนล่วงหน้า |
| งานสำรองไม่รวมไฟล์รูป | มีคำสั่งคัดลอกรูปลงเครื่องคุณ สั่งเองเป็นครั้งคราว |

### สิ่งที่คุณต้องทำ (ผมเขียนขั้นตอนให้ตอนถึงงานนั้น)
1. งาน 3: เปิดโปรแกรม Docker ค้างไว้ระหว่างพัฒนา
2. งาน 4: สร้างโปรเจกต์ Supabase ใน**บัญชีส่วนตัว** ภูมิภาคสิงคโปร์ และตั้งค่าล็อกอินใน Google Cloud ราว 20 นาที
3. งาน 6: สร้าง repo GitHub แบบส่วนตัวสำหรับไฟล์สำรอง และวางรหัสฐานข้อมูลใน Secrets เอง
4. ทุกรอบ: ลองบนมือถือจริง 5 นาที

### ไม่ทำในช่วงนี้
ล็อกอินด้วยอีเมล, อัปเดตสดโดยไม่ต้องเปิดหน้าใหม่, เพิ่มทริปตอนไม่มีเน็ต, โอนกลุ่มให้คนอื่น, รูปโปรไฟล์, ปุ่มลบบัญชีในแอป (ผู้ดูแลลบให้ มีขั้นตอนใน README)

### ยังไม่ได้ยืนยัน
- งานสำรองรายวันพอกันไม่ให้ Supabase หยุดหรือไม่
- ล็อกอิน Google จากแอปที่เพิ่มไว้บนหน้าจอโฮมของ iPhone ต้องลองเครื่องจริงในงาน 4
- LINE รุ่นปัจจุบันเปิดลิงก์ชวนออกไป Safari/Chrome จริงหรือไม่ ต้องลองเครื่องจริงในงาน 7

---

## Part 2: for the implementers

## Global Constraints
- Every rule of phase 1 stays: Thai UI text, targets of 44 px or more, reduced motion, keyboard and accessibility tree, draw p95 <= 10 ms at 4x throttle, no trip ever lost, no request to other hosts except the Supabase project.
- Signed out, the app behaves and stores exactly as before: key `trips`, groups `friends | family | solo`, backup file version 1. supabase-js is not downloaded until the user signs in, opens an invite, or a stored session exists.
- Only new dependencies: `@supabase/supabase-js`; dev: `supabase`.
- Permissions are enforced in the database. Every table has RLS on, explicit `grant`s, policies `to authenticated`, `(select auth.uid())`, indexes on policy columns. Helper functions live in schema `private`, `security definer`, `set search_path = ''`, execute revoked from `public`.
- Only the publishable key reaches the client. No secret key, database password or token in code, git, logs or reports. `.env.production` holds the project URL and publishable key, which are public by design; it needs an exception in `.gitignore`.
- Automated tests run against the local stack only, never the hosted project.
- Work on branch `phase-2`; no push, merge, deploy, or change to a hosted project without the user's yes.

## Review Focus
1. A member is removed or leaves while their app is open: the next read or write shows no group data, says why, and their cached copy is dropped.
2. The answer to a save is lost on a bad connection and the user presses save again: one trip, not two.
3. Two people edit the same trip: the second is told, nothing is silently overwritten.
4. Someone signs out, or another person signs in on the same phone: nothing of the first account remains visible or stored.
5. The project is paused or unreachable: the last copy still shows with a notice, and local trips are untouched.

## File structure
- `src/data/groups.ts` new: `Group`, `LOCAL_GROUPS`, `COLOR_IDS`
- `src/data/account.ts` new: everything that talks to Supabase; the only file importing supabase-js, itself loaded with `import()`
- `src/data/photos.ts` new: shrink, upload, load, remove
- `src/screens/{SignIn,MoveTrips,GroupPage,Invite,Photos}.tsx` new
- `supabase/migrations/*.sql`, `supabase/tests/*.sql`, `supabase/config.toml` new
- `src/App.tsx` is 248 lines and gains a second source of trips: move storage and account state into `src/useTrips.ts`, leave layout and navigation in App
- `src/data/trips.ts`, `src/map/render.ts`, `src/screens/*`: groups become data

---

### Task 1: Edit and delete trips on this device

**Files:** Modify `src/data/trips.ts`, `src/data/draft.ts`, `src/data/backup.ts`, `src/nav.ts`, `src/App.tsx`, `src/screens/{TripView,AddTrip}.tsx`; tests beside them, `e2e/edit.spec.ts`

**Interfaces — Produces:**
- `updateTrip(s: Storage, trip: Trip, seen: Trip): Stored | 'unreadable' | 'full' | 'changed' | 'gone'`
- `removeTrip(s: Storage, seen: Trip): Stored | 'unreadable' | 'full' | 'changed'` (`Stored` = `ReturnType<typeof loadTrips>`)
- `fromTrip(trip: Trip): Draft`; `editPath(id: string): string` = `/t/:id/edit`

- [ ] **Step 1: failing unit tests**
  - update replaces by id, keeps position and unknown fields; storage re-read first, so a trip added in another tab stays
  - stored trip differs from `seen` → `'changed'`, storage byte-identical; missing → `'gone'`; remove of a missing trip succeeds
  - full or blocked storage changes nothing; a damaged original is backed up before either writes
  - `toTrip(fromTrip(t), t.tileId, t.group)` equals `t` without its id
  - "backed up" turns false after an edit or a delete, not only after an add: the marker becomes a digest of the stored list, and an old id marker still counts when it names the last trip
- [ ] **Step 2:** `pnpm test` → new tests FAIL; implement; → PASS
- [ ] **Step 3: failing e2e** (mobile and desktop): the `…` button of screen 3 opens a menu with แก้ไข and ลบทริป; editing title, dates, province and group shows on map, list and trip; the draft of a new trip survives an edit in between; ลบทริป asks `ลบทริป "…" ใช่ไหม ลบแล้วเรียกคืนไม่ได้` with ลบ and ยกเลิก, focus starts on ยกเลิก; after deleting, back does not lead to a missing trip; a double tap deletes nothing more; the menu works by keyboard and Escape; no edit or delete persists in `?demo`
- [ ] **Step 4:** implement by reusing `TripForm`; run units, full e2e, lint, build
- [ ] **Step 5:** commit `feat: edit and delete trips`

### Task 2: Groups as data

**Files:** Create `src/data/groups.ts`; modify `src/data/trips.ts`, `src/map/{render,motion,perf}.ts`, `src/screens/*`, `src/App.tsx`, `src/app.css`; remove `src/screens/groups.ts`

**Interfaces — Produces:**
- `type ColorId = 'friends' | 'family' | 'solo' | 'orange' | 'purple' | 'sky'` (existing keys keep their colours; replaces `GroupId` in `src/map`)
- `type Group = { id: string; name: string; color: ColorId; private: boolean; owner?: string }`
- `LOCAL_GROUPS: Group[]` with ids `friends`, `family`, `solo` and the names shown today
- `Trip.group: string` is a group id; `isTrip` still accepts only local ids, since it guards local storage
- `buildScene(trips, visible: Set<string>, groups: Group[], named?)`

- [ ] **Step 1: failing tests:** two groups sharing a colour filter separately; a trip whose group is unknown is not drawn and does not throw; 1, 3 and 10 groups
- [ ] **Step 2:** implement; the map knows colours only, never group ids
- [ ] **Step 3: e2e:** with three local groups all existing screenshots and tests are unchanged; with 10 long Thai names the filter scrolls sideways on 360 px without widening the page, and the form's group choice wraps
- [ ] **Step 4:** each new colour has 4.5:1 text contrast on its chip, and is told apart from the others in the colour-blindness simulations; draw p95 holds
- [ ] **Step 5:** units, full e2e with perf, lint, build; commit `refactor: groups as data`

### Task 3: Database and permissions (local only)

**Files:** Create `supabase/config.toml`, `supabase/migrations/20261225000000_init.sql`, `supabase/tests/permissions.test.sql`, `src/data/database.types.ts` (generated); scripts `db:start`, `db:test`, `db:types`

**Interfaces — Produces (schema `public`):**

| Table | Columns |
|---|---|
| `profiles` | `id uuid pk → auth.users on delete cascade`, `name text 1..40` |
| `groups` | `id uuid pk`, `name text 1..40`, `color text` in the six ids, `private bool`, `owner uuid → profiles on delete restrict`, `created_at` |
| `members` | `group_id → groups cascade`, `user_id → profiles cascade`, `joined_at`; pk both |
| `invites` | `id uuid pk`, `group_id → groups cascade`, `token_hash bytea unique`, `expires_at default now() + 7 days` |
| `trips` | `id uuid pk`, `source_id text 1..100`, `group_id → groups cascade`, `created_by uuid null → profiles on delete set null`, `title 1..200`, `tile_id text`, `start_on date`, `end_on date`, `people text[]`, `stops text[]`, `note text`, `created_at`, `updated_at`; `unique (created_by, source_id)`; `end_on >= start_on`; bounded array and text sizes |

`source_id` is the id the device gave the trip: it makes a repeated save or move add nothing.

| Function | Rule |
|---|---|
| trigger on `auth.users` insert | makes the profile (Google name, cut to 40, else `ไม่มีชื่อ`) and the private group ส่วนตัว with colour `solo`; must never fail a sign-up |
| `create_group(name, color) → groups` | caller becomes owner and member; at most 10 owned; colour `solo` refused |
| `create_invite(group_id) → text` | owner only, never a private group; returns 32 random bytes as base64url once, stores the SHA-256 |
| `revoke_invites(group_id)` | owner only |
| `invite_info(token) → (group_name, inviter, member_count)` | callable signed out; no row for a wrong, expired or revoked token, without saying which |
| `join_group(token) → uuid` | signed in; joining twice is fine |
| `remove_member(group_id, user_id)` | the owner removes others, a member removes themself, the owner cannot leave; a removal by the owner also revokes the invites |
| `private.is_member(uuid)`, `private.is_owner(uuid)` | used by policies |
| `private.delete_account(uuid)` | for the administrator: shared groups pass to their oldest other member, the rest is deleted; not callable by clients |

Policies: members read their groups, members and trips, and the profiles of people they share a group with. Members insert trips with `created_by` = themself. Update and delete of a trip: its creator while still a member, or the group's owner. Only the creator may change `group_id`, and only to a group they are in. Column grants keep `id`, `created_by`, `source_id`, `created_at`, `private` and `owner` out of updates. The owner renames, recolours and deletes a group, never a private one. `invites` has no client grants at all: functions only. `updated_at` is set by trigger. A group holds at most 1,000 trips.

- [ ] **Step 1: failing pgTAP tests** as owner, member, outsider, removed member and signed out, for select, insert, update and delete on every table, both allowed and refused; plus: nobody adds themself to `members`; nobody inserts a trip in another's name; an outsider cannot learn that a group id exists; every function refuses each wrong caller; expired, revoked and wrong tokens look alike; a private group cannot be shared, renamed to another colour, or deleted; the same `source_id` twice gives one trip
- [ ] **Step 2: a guard test** that fails when any `public` table lacks RLS, or any `security definer` function lacks an empty `search_path` or is executable by `public`
- [ ] **Step 3:** write the migration; `pnpm db:test` → PASS; `supabase db reset` works from nothing; run the CLI's database linter
- [ ] **Step 4:** commit `feat: database schema and permissions`

If Docker is not running, stop and report NEEDS_CONTEXT; do not test against a hosted project.

### Task 4: Google sign-in and trips in the account

**Files:** Create `src/data/account.ts`, `src/useTrips.ts`, `src/screens/SignIn.tsx`, `.env.production`; modify `src/App.tsx`, `src/screens/{Home,TripList,TripView,AddTrip}.tsx`, `src/nav.ts`, `vercel.json`, `e2e/server.ts`, README

**Interfaces — Consumes:** Task 1 `Stored` results, Task 2 `Group`, Task 3 tables. **Produces:**
- `signIn(returnTo: string): Promise<void>` (PKCE, `flowType: 'pkce'`), `signOut(): Promise<void>`
- `type Me = { id: string; name: string }`
- `type Book = { me: Me; groups: Group[]; trips: AccountTrip[] }`; `type AccountTrip = Trip & { createdBy: string | null; updatedAt: string }`
- `loadBook(): Promise<Book>`, `saveNew(trip)`, `saveEdit(trip, seen)`, `remove(trip, seen)`, `rename(name)`; failures are the words `'offline' | 'changed' | 'gone' | 'denied' | 'signed-out' | 'full'`
- `useTrips(): { source: 'device' | 'account' | 'demo'; … }`, one shape for every screen

Behaviour
- Home gets an account button; signed out it opens screen 7 without the e-mail part, plus ใช้ต่อโดยไม่ล็อกอิน.
- In an in-app browser (`Line/`, `FBAN`, `FBAV`, `Instagram`) the sign-in screen explains and offers the page with `openExternalBrowser=1` (LINE) or a copy-link button (others).
- The account screen: name (editable), sign out, backup file of all account trips (same version 1 format, so it can be imported on any device: the private group becomes `solo`, colour `family` becomes `family`, every other group `friends`; the real name goes into an extra field `groupName`, which import keeps).
- Trips reload when the app opens, comes back to the front, and after each write. The last book is kept under `account.book` with the user id, shown first, and removed at sign-out, on `denied`, or when another user signs in.
- A save shows progress, times out after 15 s, keeps the form, and is safe to repeat. Success plays the usual drop.
- The CSP gains exactly `connect-src https://<ref>.supabase.co`. The e2e server swaps it for the local address.

- [ ] **Step 1: failing tests** against the local stack: users are made with e-mail and password there, their session put into the page. Two devices see the same trips; every failure word reaches a Thai message; Review Focus 2, 3, 4 and 5; an expired session asks to sign in and keeps the form
- [ ] **Step 2: failing e2e:** signed out, no request leaves the site and the supabase chunk is not loaded; the in-app browser message for LINE and Facebook user agents
- [ ] **Step 3:** implement; measure the gzip size of both chunks and report it; the first load signed out grows by at most 5 KB gzip
- [ ] **Step 4:** units, full e2e, db tests, lint, build; commit `feat: sign in and keep trips in the account`
- [ ] **Step 5 (controller, with the user's yes):** hosted project, `supabase link` and `db push`, Google consent screen "In production" with only e-mail and profile, redirect addresses, then a real sign-in on Android, iPhone Safari, iPhone home screen app. Done on a Vercel preview of `phase-2`, before anything reaches `main`

### Task 5: Move trips from the device to the account

**Files:** Create `src/screens/MoveTrips.tsx`; modify `src/data/account.ts`, `src/useTrips.ts`

**Interfaces — Produces:** `moveTrips(trips: Trip[], to: Record<string, string>): Promise<{ moved: number; already: number; failed: Trip[] }>`; `to` maps a local group id to an account group id

- [ ] **Step 1: failing tests:** offered once after sign-in when the device has trips, and always from the account screen; never automatic. For each local group with trips the user picks a group: ส่วนตัว goes to ส่วนตัว, the others propose a new group of the same name and colour. The connection fails at every possible request in turn; repeating always ends with each trip exactly once
- [ ] **Step 2: failing tests for the originals:** `trips` is untouched until the server holds all of them, checked by reading back; then it is renamed to `trips.moved`, never deleted; a trip added on the device meanwhile stays; damaged copies stay where they are; a second person signing in later is not offered the first one's moved trips
- [ ] **Step 3:** implement; units, full e2e, lint, build; commit `feat: move device trips to the account`

### Task 6: Daily backup and a real restore

**Dropped by the owner on 2026-12-25.** Nothing of it was built.

**Files:** Create `backup/daily.yml`, `backup/dump.sh`, `backup/restore.sh`, `backup/README.md` (copied by the user into a private repository)

- [ ] **Step 1:** `dump.sh` writes data of the `public` schema and `id, email` of `auth.users`, nothing else of `auth`: no tokens, no sessions. It fails loudly on an empty or partial dump. It uses the session pooler (IPv4) and a read-only database role made by a migration
- [ ] **Step 2:** test on the local stack: seed three users, dump, reset, restore, compare every row; people who sign in again with the same e-mail get their own groups and trips back, although their user id is new: `restore.sh` maps by e-mail
- [ ] **Step 3:** `daily.yml`: once a day, artifact kept 30 days, mails the owner on failure (GitHub's default), refuses to run in a public repository
- [ ] **Step 4:** commit `feat: daily database backup`
- [ ] **Step 5 (controller, with the user's yes):** set up in the private repository, one run, one restore of that file into the local stack; note the date to check that the project was not paused after 14 quiet days

### Task 7: Group page and invites

**Files:** Create `src/screens/GroupPage.tsx`, `src/screens/Invite.tsx`; modify `src/data/account.ts`, `src/nav.ts`, `src/screens/{Home,pieces}.tsx`

**Interfaces — Produces:** routes `/g/:groupId` and `/i`; invite address `https://<site>/i?openExternalBrowser=1#<token>`. The token is after `#` so that it reaches no server log.

- [ ] **Step 1: failing tests, group page (screen 9):** create (name, one of five colours), rename, recolour, members with เจ้าของ mark, ชวนเพื่อน with คัดลอกลิงก์ and แชร์ลิงก์ (each press makes a new link valid 7 days; links made earlier keep working), ยกเลิกลิงก์ทั้งหมด with the number of live links, remove a member, leave, delete the group after typing its name; a member sees no owner controls and the database refuses them anyway
- [ ] **Step 2: failing tests, invite (screen 10):** signed out it shows group name, inviter and member count; เข้าร่วมกลุ่ม leads through sign-in and back to a finished join, with the token kept in `sessionStorage` and removed after use; wrong, expired and revoked links give one message; already a member goes straight to the group; ไว้ทีหลัง goes to the map; in LINE's browser it explains instead of failing at Google; a full first-time flow also offers to move device trips, after joining
- [ ] **Step 3:** Review Focus 1; members' names are offered first under ไปกับใคร
- [ ] **Step 4:** implement; units, full e2e, db tests, lint, build; commit `feat: groups and invite links`
- [ ] **Step 5 (controller and user):** real link sent through LINE to an Android phone and an iPhone

### Task 8: Photos

**Files:** Create `supabase/migrations/*_photos.sql`, `src/data/photos.ts`, `src/screens/Photos.tsx`, `backup/photos.sh`; modify `TripView`, `AddTrip`, `account.ts`, `vercel.json`

**Interfaces — Produces:**
- table `photos (id uuid pk, trip_id → trips cascade, uploaded_by uuid null → profiles on delete set null, width int, height int, created_at)`; private bucket `photos`, JPEG only, at most 1 MB a file; paths `<trip_id>/<photo_id>.jpg` and `<trip_id>/<photo_id>-s.jpg`, so moving a trip to another group moves no file
- `shrink(file: File): Promise<{ large: Blob; small: Blob; width: number; height: number }>`: longest side 1600 and 400 px, drawn on a canvas, which also drops location data
- `addPhotos`, `photoUrl(photo, size)`, `removePhoto`

- [ ] **Step 1: failing pgTAP tests** on `photos` and `storage.objects`: the same five roles as Task 3; no upload into a trip of another group, no overwriting, no listing; 10 photos a trip, 300 a person
- [ ] **Step 2: failing tests, `shrink`:** a JPEG with GPS data comes out with no EXIF at all; portrait orientation is right; a 48-megapixel photo and an undecodable file give a message, not a crash; one photo at a time in memory
- [ ] **Step 3: failing e2e:** the trip is saved first, then photos upload with progress; a failed one can be retried and the trip is safe; the trip screen loads small ones only, a large one when opened; the viewer works by keyboard, back button and swipe; alternative text says รูปที่ n ของทริป …; signed out, the form offers no photos and says why
- [ ] **Step 4:** deleting a trip, a photo or a group removes the files through the Storage API first, then the rows; if removing files fails nothing is deleted and the user is told
- [ ] **Step 5:** CSP gains `blob:` in `img-src` and nothing else; `backup/photos.sh` copies files not yet on the user's computer
- [ ] **Step 6:** units, full e2e with perf, db tests, lint, build; commit `feat: private trip photos`

---

## เสร็จเมื่อ
- สองบัญชีในกลุ่มเดียวกันเห็นทริปและรูปของกัน บัญชีที่สามไม่เห็นอะไรเลย ทั้งในแอปและเมื่อเรียกฐานข้อมูลตรง
- กู้ข้อมูลจากไฟล์สำรองจริงได้ครบทุกทริป
- คนที่ไม่ล็อกอินใช้แอปได้เหมือนเดิม และแผนที่ยังลื่นตามเกณฑ์เดิม
- ลิงก์ชวนที่ส่งทาง LINE ใช้ได้จริงบน Android และ iPhone

## แหล่งข้อมูล (อ่าน 25 ธ.ค. 2569)
- Supabase: [ราคา](https://supabase.com/pricing), [การหยุดโปรเจกต์](https://supabase.com/docs/guides/platform/free-project-pausing), [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [สิทธิ์ตารางใหม่](https://github.com/orgs/supabase/discussions/45329), [กุญแจ](https://supabase.com/docs/guides/getting-started/api-keys), [ล็อกอิน Google](https://supabase.com/docs/guides/auth/social-login/auth-google), [PKCE](https://supabase.com/docs/guides/auth/sessions/pkce-flow), [ลบไฟล์](https://supabase.com/docs/guides/storage/management/delete-objects), [การเชื่อมต่อ](https://supabase.com/docs/guides/database/connecting-to-postgres)
- Google: [ผู้ใช้และสถานะแอป](https://support.google.com/cloud/answer/15549945), [ห้ามล็อกอินในเบราว์เซอร์ฝังในแอป](https://developers.googleblog.com/upcoming-security-changes-to-googles-oauth-20-authorization-endpoint-in-embedded-webviews/)
- LINE: [openExternalBrowser](https://developers.line.biz/en/docs/line-login/using-line-url-scheme/)
- GitHub: [ดาวน์โหลด artifact](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/download-workflow-artifacts)
