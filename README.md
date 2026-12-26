# Trip Tracker

แผนที่ไทยสำหรับบันทึกทริป หนึ่งตัวต่อคือหนึ่งจังหวัด หนึ่งชั้นคือหนึ่งทริป สีของชั้นคือกลุ่มที่ไปด้วย

ทำด้วย React, TypeScript และ canvas ทริปเก็บในเบราว์เซอร์ของเครื่องที่ใช้ ถ้าล็อกอินด้วย Google ทริปจะเก็บในบัญชีบน Supabase แทน และใส่รูปได้ ปุ่มล็อกอินมีเฉพาะ build ที่ตั้งค่า Supabase ไว้

## เริ่มใช้

ต้องมี Node 26 และ pnpm 11 (รุ่นที่ใช้อยู่ใน `package.json`)

```sh
pnpm install
pnpm dev          # เปิด http://localhost:5173
pnpm dev --host   # ให้มือถือใน Wi-Fi เดียวกันเปิดได้
```

- `/?demo` ดูด้วยทริปตัวอย่าง ไม่แตะข้อมูลจริง
- `/?perf` วัดความลื่นของแผนที่บนเครื่องนั้น

## ทดสอบ

```sh
pnpm test         # ตรรกะ
pnpm lint
pnpm exec playwright install chromium   # ครั้งแรกครั้งเดียว
pnpm e2e          # build แล้วเปิดเว็บจริงหลัง header และ rewrite ของ vercel.json ไม่ต้องมี Docker
```

### Supabase ในเครื่อง

ต้องเปิด Docker ก่อน เทสต์สองชุดนี้ใช้ฐานข้อมูลในเครื่องเท่านั้น ไม่แตะของจริง

```sh
pnpm db:start     # ครั้งแรกโหลดนานหลายนาที
pnpm db:test      # ตาราง สิทธิ์ และการลบบัญชี
pnpm e2e:account  # ล็อกอินและทริปในบัญชี
pnpm exec supabase stop
```

ลองหน้าล็อกอินตอนพัฒนา: ใส่ `VITE_SUPABASE_URL` และ `VITE_SUPABASE_PUBLISHABLE_KEY` จาก `pnpm exec supabase status` ใน `.env.local` แล้วรัน `pnpm dev` ปุ่ม Google ใช้ไม่ได้ในเครื่อง เพราะไม่ได้ตั้งค่า Google ไว้

ห้ามใส่ secret key หรือรหัสผ่านฐานข้อมูลในไฟล์ของ repo นี้ ตัวแปรที่ขึ้นต้นด้วย `VITE_` ติดไปกับเว็บและทุกคนอ่านได้

## ขึ้นเว็บบน Vercel

1. repo นี้ผูกกับโปรเจกต์ `trip-tracker` ใน Vercel แล้ว push เข้า `main` คือขึ้นเว็บจริง ส่วน branch อื่นได้ลิงก์สำหรับลอง รันเทสต์ให้ผ่านก่อน push เพราะ Vercel ไม่ได้รันให้
2. ถ้า build ไม่ผ่าน ดูรุ่นใน log ต้องเป็น Node 26 และ pnpm 11
   - Node ไม่ตรง: เลือก 26.x ที่ Settings > Build and Deployment > Node.js Version แล้ว deploy ใหม่
   - pnpm ไม่ตรง: เพิ่ม Environment Variable ชื่อ `ENABLE_EXPERIMENTAL_COREPACK` ค่า `1` แล้ว deploy ใหม่
3. ก่อนส่งลิงก์ให้ใคร ตรวจด้วย `curl -I` ที่ลิงก์จริง
   - `/p/TH-50` ต้องได้ 200 และมี `content-security-policy`
   - `/assets/missing.js` ต้องได้ 404
   - ทั้งสองต้องไม่มี `immutable` หรือ `max-age` ที่มากกว่า 0 ใน `cache-control`

ถ้าข้อ 3 ไม่ผ่าน อย่าเพิ่งส่งลิงก์

- `/p/TH-50` ได้ 404 หรือไม่มี `content-security-policy`: Vercel ไม่ได้อ่าน `vercel.json` ดูว่าไฟล์อยู่ใน commit ที่ขึ้น และ Root Directory ของโปรเจกต์คือโฟลเดอร์นี้
- `/assets/missing.js` ได้ 200: กฎ `rewrites` ใน `vercel.json` ต้องเว้น `/assets/` และ `/landmarks/`
- `cache-control` ไม่ตรง: หากฎที่ตั้งค่านี้ใน `vercel.json` หรือในหน้าโปรเจกต์ แล้วเอาออก
- แก้แล้ว deploy ใหม่และตรวจซ้ำ

ถ้าเพิ่มบริการภายนอก เช่น ฐานข้อมูลหรือรูปจากที่อื่น ต้องเพิ่มที่อยู่นั้นใน `Content-Security-Policy` ของ `vercel.json` ด้วย

## ข้อมูลทริป

- เบราว์เซอร์เก็บทริปแยกตามที่อยู่เว็บ ทริปที่เพิ่มตอนลองผ่าน Wi-Fi จะไม่ตามไปที่ลิงก์จริง
- ย้ายหรือสำรองได้ที่ ดูเป็นรายการ > สำรองข้อมูล การนำเข้ามีแต่เพิ่ม ไม่ลบหรือทับของเดิม และนำเข้าไฟล์เดิมซ้ำได้
- ทริปในเครื่องย้ายขึ้นบัญชีได้หลังเข้าสู่ระบบ กดซ้ำได้โดยทริปไม่ซ้ำ เมื่ออ่านกลับจากบัญชีแล้วว่าตรงกัน ฉบับเดิมจะไปอยู่ใน localStorage ช่อง `trips.moved` ของเครื่องนั้น ไม่ถูกลบ และไม่อยู่ในไฟล์สำรอง
- รูปมีเฉพาะทริปในบัญชี ไม่เกินทริปละ 10 รูปและคนละ 300 รูป (นับรูปที่ใส่ไว้ในกลุ่มที่ออกไปแล้วด้วย) ไฟล์สำรองไม่มีรูป รูปถูกย่อก่อนอัปโหลดและไม่มีข้อมูลตำแหน่งที่ถ่าย คนที่เห็นทริปเห็นรูปทั้งหมด
- ถ้าเพิ่มเว็บไปที่หน้าจอโฮมของ iPhone แล้วไม่เห็นทริปเดิม ให้ดาวน์โหลดทริปจาก Safari แล้วนำเข้าในแอปบนหน้าจอโฮม

## ใครสมัครได้

เฉพาะอีเมลในตาราง `private.allowed_emails` เท่านั้นที่สร้างบัญชีได้ คนอื่นล็อกอินด้วย Google แล้วจะเห็นว่าอีเมลนี้ยังไม่ได้รับอนุญาต

**ถ้ายังไม่ได้เปิด hook ในข้อ 4 ใครมีบัญชี Google ก็สมัครได้** จึงต้องปิดรับสมัครก่อนและเปิดเป็นข้อสุดท้าย ทำครั้งเดียวต่อโปรเจกต์ใน dashboard ของ Supabase

1. Authentication > Sign In / Providers ปิด Allow new users to sign up
2. ให้ migration ขึ้นครบ รันทีละบรรทัดในโฟลเดอร์โปรเจกต์ ถ้าถามรหัสผ่าน ให้พิมพ์ตอนที่ถาม ห้ามใส่ในคำสั่ง ถ้าลืม `--remote` คำสั่งจะไปที่ฐานข้อมูลในเครื่องแทน

   ```sh
   pnpm exec supabase login
   pnpm exec supabase link --project-ref <ref>
   pnpm exec supabase db push --dry-run --remote
   pnpm exec supabase db push --remote
   ```

3. ใส่อีเมลของตัวเองตามหัวข้อ "เพิ่มอีเมล"
4. Authentication > Hooks กด Add hook เลือก Before User Created แบบ Postgres ช่อง schema เลือก `private` ช่อง function เลือก `allow_listed` แล้วกด Create hook
5. Authentication > Users ถ้ามีคนที่ไม่รู้จัก ให้ลบตามหัวข้อ "ลบบัญชี"
6. ตรวจว่า Confirm email ยังเปิดอยู่ รันคำสั่งนี้ในเครื่อง ต้องเห็น `"mailer_autoconfirm":false`

   ```sh
   curl -H "apikey: <publishable key>" https://<ref>.supabase.co/auth/v1/settings
   ```

   ถ้าเห็น `true` ห้ามทำข้อ 7 ให้เปิด Confirm email ในหน้า Sign In / Providers > Email ก่อน (เปิด Email ชั่วคราวถ้าช่องนี้ไม่แสดง แล้วปิดกลับ) แล้วรันซ้ำ

7. เปิด Allow new users to sign up แล้วลองทันทีด้วยอีเมลที่ไม่อยู่ในตาราง ต้องเข้าไม่ได้ และต้องไม่มีชื่อใหม่ใน Users จากนั้นลองด้วยอีเมลที่อยู่ในตาราง ต้องเข้าได้

**ถ้าคนที่ไม่อยู่ในตารางเข้าได้ ให้ปิด Allow new users to sign up ทันที** แล้วตรวจข้อ 4 ใหม่และลบบัญชีนั้น

**ห้ามปิด Confirm email** แม้จะปิดการล็อกอินด้วยอีเมลไว้แล้ว ถ้าปิด คนที่ใส่อีเมลของคนอื่นในบัญชี Google โดยไม่ได้ยืนยัน จะเข้าบัญชีของเจ้าของอีเมลนั้นได้ รายชื่อในตารางกันกรณีนี้ไม่ได้

### เพิ่มอีเมล

ใช้อีเมลตามที่ Google แสดงในบัญชีของคนนั้น จุดและเครื่องหมายต้องตรง ตัวพิมพ์เล็กใหญ่และช่องว่างหน้าหลังไม่สำคัญ

เปิด SQL Editor วางบรรทัดนี้ แก้อีเมลกับชื่อ แล้วกด Run

```sql
insert into private.allowed_emails (email, note) values ('name@gmail.com', 'ชื่อไว้กันลืม');
```

หรือที่ Table Editor เปลี่ยน schema จาก `public` เป็น `private` เปิดตาราง `allowed_emails` กด Insert row ใส่ช่อง `email` แล้วบันทึก หนึ่งแถวต่อหนึ่งอีเมล

- `duplicate key`: มีอีเมลนี้แล้ว
- `violates check constraint`: ไม่ใช่อีเมลเดียวล้วนๆ เช่น มีชื่อหรืออีเมลที่สองติดมา หรือมีตัวอักษรที่ไม่ใช่ภาษาอังกฤษ ลองพิมพ์เองแทนการวาง

### ดูและเอาออก

```sql
select * from private.allowed_emails order by email;
delete from private.allowed_emails where email = lower('name@gmail.com');
```

การเอาอีเมลออกแค่กันไม่ให้สมัครใหม่ **คนที่มีบัญชีแล้วยังล็อกอินได้เหมือนเดิม** ถ้าต้องการปิดบัญชี ให้ลบบัญชีตามหัวข้อถัดไป ซึ่งเอาอีเมลออกจากตารางให้ด้วย

ผู้ใช้ที่สร้างเองด้วยปุ่ม Add user ใน dashboard ไม่ผ่านการตรวจนี้

## ลบบัญชี

เมื่อเจ้าของบัญชีขอลบ อย่าลบผู้ใช้ใน dashboard ของ Supabase ให้ทำตามนี้

1. ต่อฐานข้อมูลตรงด้วย `psql` หรือโปรแกรมอื่น ดูที่อยู่ได้จากปุ่ม Connect ของโปรเจกต์ (SQL Editor ในเว็บหยุดคำสั่งที่นานเกิน 60 วินาที)
2. หา id ของคนนั้นที่ Authentication > Users ตรวจอีเมลให้ตรง เพราะลบแล้วเรียกคืนไม่ได้
3. ลบไฟล์รูปในกลุ่มที่ไม่มีคนอื่นอยู่ก่อน รันคำสั่งนี้เพื่อดูว่ามีโฟลเดอร์ไหนบ้าง

   ```sql
   select distinct split_part(o.name, '/', 1) as folder from storage.objects o
     join public.trips t on t.id::text = split_part(o.name, '/', 1) join public.groups g on g.id = t.group_id
     where o.bucket_id = 'photos' and g.owner = '<id>'
       and not exists (select 1 from public.members m where m.group_id = g.id and m.user_id <> g.owner);
   ```

   แล้วลบทุกโฟลเดอร์ในผลที่ Storage > photos ใน dashboard จนรันซ้ำแล้วไม่มีแถว ห้ามลบด้วย SQL เพราะไฟล์จะค้างอยู่โดยไม่มีใครเห็น รูปในกลุ่มที่ยังมีคนอื่นอยู่กับทริปต่อไปและไม่มีชื่อคนนี้ติดอยู่ ถ้าเจ้าของบัญชีไม่ต้องการให้เหลือ ให้เขาลบรูปเองในแอปก่อน

4. รัน

   ```sql
   set statement_timeout = 0;
   select * from private.delete_account('<id>');
   ```

5. อ่านผล
   - ไม่มีแถว: ลบครบแล้ว
   - มีแถว: บัญชีถูกลบแล้ว แต่ที่ในแถวเหล่านั้นยังมีข้อมูลที่พูดถึงคนนี้ คัดลอกเก็บไว้เพราะรันซ้ำไม่ได้ แล้วดูทีละแถว ถ้าเป็นข้อความที่คนอื่นเขียน ถามเขาก่อนแก้
   - แถวที่ขึ้นต้นด้วย `private.allowed_emails`: เปิดตารางนั้นดู ถ้ายังมีอีเมลของคนนี้ ให้เอาออกเอง ถ้าเขาถูกพูดถึงในช่อง `note` ของคนอื่น ให้แก้ช่องนั้น
   - `the files of this photo are still in the bucket photos`: ยังไม่ได้ลบอะไร ทำข้อ 3 อีกครั้ง คนนี้อาจเพิ่งเพิ่มรูป
   - error อื่น: ยังไม่ได้ลบอะไร ถ้าเป็น `42501` คือขาดสิทธิ์ จดชื่อตารางแล้วถาม Supabase
