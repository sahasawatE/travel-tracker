# Trip Tracker

แผนที่ไทยสำหรับบันทึกทริป หนึ่งตัวต่อคือหนึ่งจังหวัด หนึ่งชั้นคือหนึ่งทริป สีของชั้นคือกลุ่มที่ไปด้วย

ทำด้วย React, TypeScript และ canvas ไม่มีเซิร์ฟเวอร์ ทริปเก็บในเบราว์เซอร์ของเครื่องที่ใช้เท่านั้น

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
pnpm e2e          # build แล้วเปิดเว็บจริงหลัง header และ rewrite ของ vercel.json
```

## ขึ้นเว็บบน Vercel

1. สร้างโปรเจกต์ใหม่ใน Vercel จาก repo นี้ ค่าต่างๆ อ่านจาก `vercel.json` และ `package.json` เฉพาะครั้งแรก ให้ตั้ง Build Command เป็น `node -v && pnpm -v && pnpm build` เพื่อให้ log บอกรุ่น
2. ดู log ของการ build ครั้งแรก ต้องเป็น Node 26 และ pnpm รุ่นเดียวกับใน `package.json`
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
- ถ้าเพิ่มเว็บไปที่หน้าจอโฮมของ iPhone แล้วไม่เห็นทริปเดิม ให้ดาวน์โหลดทริปจาก Safari แล้วนำเข้าในแอปบนหน้าจอโฮม
