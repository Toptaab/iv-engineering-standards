---
title: IV Engineering Standard — Frontend (Next.js)
version: 1.0.0-draft
applies_to: Next.js (App Router)
---
# IV Engineering Standard — Frontend (Next.js App Router)

> ใช้คู่กับ [common.md](common.md) ข้อในไฟล์นี้ขึ้นต้นด้วย `F-`
> ไม่บังคับ service เพิ่ม: ไม่ต้องมี Vercel, CDN หรือ RUM ที่เสียเงิน

## 1. Security

### 1.1 Token & session
- `F-SEC-01` **MUST** ห้ามเก็บ access / refresh token ใน `localStorage`, `sessionStorage`, หรือ cookie ที่ JS อ่านได้ ใช้ `httpOnly` + `secure` + `sameSite=lax|strict` cookie ที่ backend หรือ route handler ตั้งให้
- `F-SEC-02` **MUST** ตรวจ session/สิทธิ์ฝั่ง server ทุกจุดที่อ่าน/เขียนข้อมูล (Server Component, Route Handler, Server Action) `middleware.ts` ใช้ redirect ได้ แต่ไม่ถือเป็นการตรวจสิทธิ์ที่พอ
- `F-SEC-03` **MUST** ซ่อนปุ่มใน UI ไม่ใช่การตรวจสิทธิ์ backend ต้องตรวจซ้ำเสมอ (`B-SEC-08`)

### 1.2 Env & secret leakage
- `F-SEC-04` **MUST** ตัวแปรที่ขึ้นต้น `NEXT_PUBLIC_` จะถูก bundle ไป browser ห้ามใส่ secret, API key ฝั่ง server, DB URL, หรือ internal URL ที่ไม่ควรเปิดเผย
- `F-SEC-05` **MUST** โค้ดที่ใช้ secret หรือเรียก DB/API ภายในต้องอยู่ฝั่ง server เท่านั้น และไฟล์นั้น `import 'server-only'`
- `F-SEC-06` **MUST** ห้ามส่ง object ทั้งก้อนจาก server ไป Client Component ถ้ามี field อ่อนไหว เลือกเฉพาะ field ที่ UI ใช้
- `F-SEC-07` **SHOULD** validate env ทั้งฝั่ง server และ client ตอน build/start (zod / `@t3-oss/env-nextjs`)

### 1.3 XSS & input
- `F-SEC-08` **MUST** ห้าม `dangerouslySetInnerHTML` กับข้อมูลที่ผู้ใช้ป้อนได้ ถ้าจำเป็นต้อง sanitize (DOMPurify) และมี ADR (`C-EXC-03`)
- `F-SEC-09` **MUST** Server Action และ Route Handler validate input ด้วย zod ทุกตัว (ฟอร์มฝั่ง client validate เพื่อ UX เท่านั้น ไม่ใช่ security)
- `F-SEC-10` **MUST** ห้ามใช้ค่า URL จาก query string ไป redirect ตรง ๆ (open redirect) ให้ตรวจว่าเป็น path ภายใน
- `F-SEC-11` **SHOULD** ตั้ง security headers ใน `next.config` (`Content-Security-Policy`, `X-Frame-Options` / `frame-ancestors`, `Referrer-Policy`, `X-Content-Type-Options`)

---

## 2. Performance

### 2.1 Core Web Vitals budget
| Metric | เป้า (mobile, p75) |
|---|---|
| LCP | ≤ 2.5 s |
| INP | ≤ 200 ms |
| CLS | ≤ 0.1 |

- `F-PERF-01` **MUST** หน้าหลัก (landing, login, list, detail ที่ใช้บ่อย) วัดด้วย Lighthouse mobile ก่อน release และผ่าน budget ข้างบน (ใช้ Lighthouse / PageSpeed ฟรี)
- `F-PERF-02` **SHOULD** เก็บค่า CWV จริงด้วย `useReportWebVitals` ส่งเข้า log ของ backend เดิม

### 2.2 Bundle
- `F-PERF-03` **SHOULD** First Load JS ต่อ route ≤ 200 KB (gzip) ดูจาก output ของ `next build`
- `F-PERF-04` **MUST** ใช้ Server Components เป็นค่าเริ่มต้น ใส่ `"use client"` ที่ component ใบล่างสุดที่ต้อง interactive เท่านั้น ห้ามใส่ที่ `layout` / `page` ทั้งหน้าโดยไม่มีเหตุผล
- `F-PERF-05` **SHOULD** import library ใหญ่ (chart, editor, map, pdf) ด้วย `next/dynamic` และ import เฉพาะส่วนที่ใช้ (ไม่ `import _ from 'lodash'`)
- `F-PERF-06` **SHOULD** ตรวจ bundle ด้วย `@next/bundle-analyzer` ก่อน release ใหญ่

### 2.3 Image & font
- `F-PERF-07` **MUST** ใช้ `next/image` (กำหนด `width`/`height` หรือ `fill` + `sizes`) และ `next/font` ห้าม `<img>` ดิบ และห้ามโหลด font จาก `<link>` ภายนอก
- `F-PERF-08` **MUST** รูปที่อยู่ใน repo ≤ 200 KB ต่อไฟล์ ใช้ WebP/AVIF/SVG; รูปใหญ่กว่านั้นเก็บนอก repo
- `F-PERF-09` **SHOULD** รูป LCP (hero) ใส่ `priority`

### 2.4 Data fetching
- `F-PERF-10` **MUST** fetch ข้อมูลใน Server Component เป็นหลัก ห้ามสร้าง waterfall ที่ไม่จำเป็น (request อิสระกันให้ใช้ `Promise.all`)
- `F-PERF-11` **SHOULD** กำหนด caching ให้ชัด (`revalidate`, `cache: 'no-store'`, `revalidateTag`) ไม่ปล่อยค่า default โดยไม่รู้ว่าเป็นอะไร
- `F-PERF-12` **SHOULD** list ที่ยาวใช้ pagination หรือ virtualization ไม่ render หลายพันแถว

---

## 3. Reliability & UX states
- `F-REL-01` **MUST** มี `app/error.tsx` และ `app/global-error.tsx` และ route group ที่โหลดข้อมูลมี `error.tsx` ของตัวเอง แสดงข้อความที่ผู้ใช้เข้าใจ + ปุ่มลองใหม่ ห้ามแสดง stack trace
- `F-REL-02` **MUST** route ที่โหลดข้อมูลมี `loading.tsx` หรือ `<Suspense>` + skeleton
- `F-REL-03` **MUST** มี `app/not-found.tsx` และเรียก `notFound()` เมื่อไม่พบ resource
- `F-REL-04` **MUST** ตัดสินใจจาก error `code` ของ API (`B-REL-03`) ไม่ใช่จาก `message`
- `F-REL-05` **MUST** ทุก mutation มีสถานะ pending (ปิดปุ่ม/กันกดซ้ำ) และแสดงผลสำเร็จ/ล้มเหลว
- `F-REL-07` **MUST** ทุก action ที่เปลี่ยนข้อมูล (สร้าง, แก้ไข, ลบ, submit ฟอร์ม, อนุมัติ/ปฏิเสธ, เปลี่ยนสถานะ, import, ส่งข้อความ/อีเมล) ต้องผ่าน confirm 1 ชั้นก่อนเรียก API เสมอ ด้วย `ConfirmDialog` จาก shared component (หรือ modal ที่มีขั้นตอนยืนยันในตัว) ห้ามยิง mutation ตรงจากการกดปุ่มครั้งเดียว
  - dialog บอกชัดว่ากำลังทำอะไรกับอะไร เช่น "ลบคำสั่งซื้อ #1024 ใช่ไหม" ไม่ใช่ "แน่ใจไหม" เฉย ๆ
  - ปุ่มยืนยันใช้คำกริยาของ action ("ลบ", "บันทึก", "อนุมัติ") ไม่ใช่ "ตกลง"; ปุ่มยกเลิกเป็นค่า focus เริ่มต้น
  - action ที่ย้อนไม่ได้ (ลบ, ส่งออกไปภายนอก, จ่ายเงิน) ใช้ variant `destructive` และบอกว่าย้อนไม่ได้
  - ระหว่างรอ API ปุ่มยืนยันอยู่ในสถานะ pending และกันกดซ้ำ (`F-REL-05`); ถ้าล้มเหลวให้ dialog ยังเปิดอยู่พร้อม error
  - ข้อยกเว้น (เช่น autosave, toggle ที่ต้องการความเร็ว) ต้องมี ADR
- `F-REL-06` **SHOULD** ข้อความ error/empty state เป็นภาษาที่ผู้ใช้เข้าใจ และแยก empty state ออกจาก error state

---

## 4. Accessibility (พื้นฐาน)
- `F-A11Y-01` **MUST** ใช้ element ตามความหมาย (`button` สำหรับ action, `a`/`Link` สำหรับนำทาง) ห้าม `div onClick`
- `F-A11Y-02` **MUST** รูปที่มีความหมายมี `alt` ที่อธิบาย รูปตกแต่งใช้ `alt=""`
- `F-A11Y-03` **MUST** ทุก input มี `<label>` (หรือ `aria-label`) และ error ของฟอร์มผูกด้วย `aria-describedby`
- `F-A11Y-04` **MUST** ใช้งานด้วยคีย์บอร์ดได้: tab ถึงทุก control, เห็น focus ring, modal กัก focus และปิดด้วย Esc
- `F-A11Y-05` **SHOULD** สีตัวอักษรผ่าน contrast WCAG AA (4.5:1) และไม่สื่อสถานะด้วยสีอย่างเดียว
- `F-A11Y-06` **SHOULD** เปิด `eslint-plugin-jsx-a11y` (มากับ `eslint-config-next`) และตั้ง `<html lang="th">` ตามภาษาหลัก

---

## 5. Design System

ทุกโครงการที่มี UI ต้องมี design system ของตัวเอง 4 ชั้น และ UI ทุกจอต้องประกอบจากชั้นเหล่านี้ ไม่ craft component ใหม่เองโดยไม่จำเป็น
ใช้ของที่มีในโค้ดล้วน (CSS variables, Tailwind theme, component ใน repo) ไม่บังคับ service เพิ่ม

| ชั้น | อยู่ที่ (ค่าเริ่มต้น) | คืออะไร |
|---|---|---|
| Design token | `app/globals.css`, `styles/tokens.css`, `tailwind.config.*` | สี, typography, spacing, radius, shadow, z-index, breakpoint, motion เป็น CSS variable / theme key |
| Primitive component | `components/ui/` | Button, Input, Select, Checkbox, Dialog, Tooltip, Badge, Card … ไม่มี business logic (เช่น shadcn/ui ที่ปรับ token แล้ว) |
| Shared component | `components/shared/` | ประกอบจาก primitive ใช้ข้าม feature เช่น DataTable, PageHeader, FormField, EmptyState, ConfirmDialog |
| Feature component | `features/<name>/components/` | เฉพาะ feature ประกอบจาก primitive + shared เท่านั้น |

path จริงของแต่ละโครงการกำหนดใน `.iv/config.json` → `designSystem`

### 5.1 ต้องมี
- `F-DS-01` **MUST** ทุกโครงการมี design token, primitive component และ shared component ตั้งแต่ sprint แรก ก่อนเริ่มทำหน้าจอ feature โดย shared ต้องมี `ConfirmDialog` อย่างน้อย (ใช้กับ `F-REL-07`)
- `F-DS-02` **MUST** มีรายการ component ที่มีอยู่ (`components/ui/README.md` หรือ Storybook / หน้า `/design` ที่ปิดใน production) บอกชื่อ, variant, ใช้เมื่อไหร่ อัปเดตทุกครั้งที่เพิ่ม primitive / shared
- `F-DS-03` **MUST** UI library หลักมีชุดเดียว ห้ามผสม (เช่น shadcn + MUI + antd) ถ้าจำเป็นต้องมี ADR

### 5.2 Token
- `F-DS-04` **MUST** ค่าสี, spacing, radius, shadow, font-size, font-family มาจาก token เท่านั้น ห้าม hard-code (`#1a73e8`, `rgb(...)`, `style={{ padding: 13 }}`) และห้าม Tailwind arbitrary value (`bg-[#1a73e8]`, `p-[13px]`, `text-[15px]`) นอกไฟล์ token
- `F-DS-05` **MUST** สีใช้ชื่อตามความหมาย (`primary`, `destructive`, `muted-foreground`) ไม่ใช่ชื่อสีดิบ (`blue-500`) ในโค้ด feature เพื่อเปลี่ยน theme / brand ได้ที่จุดเดียว
- `F-DS-06` **SHOULD** รองรับ dark mode หรือ multi-brand ได้ด้วยการสลับ token อย่างเดียว

### 5.3 ใช้ของที่มีก่อน (ห้าม craft เอง)
- `F-DS-07` **MUST** ก่อนสร้าง component ใหม่ ต้องค้นใน primitive และ shared ก่อน ถ้ามีตัวที่ใช้ได้ หรือทำได้ด้วย variant / prop / composition ให้ใช้ตัวเดิม
- `F-DS-08` **MUST** โค้ด feature / page ห้ามใช้ element ฟอร์มและ interactive ดิบ (`<button>`, `<input>`, `<select>`, `<textarea>`, `<dialog>`) ให้ใช้ primitive แทน element ดิบใช้ได้เฉพาะใน `components/ui/`
- `F-DS-09` **MUST** ห้าม copy primitive ไปแก้ใน feature (fork) ถ้าต้องการหน้าตาใหม่ ให้เพิ่ม variant ใน primitive ตัวเดิม
- `F-DS-10` **MUST** component ใหม่ทุกตัวต้องระบุใน PR ส่วน "Component ใหม่" ว่าทำไมใช้ของเดิมไม่ได้
- `F-DS-11` **SHOULD** component ใน feature ที่ถูกใช้ ≥ 2 feature ให้ย้ายขึ้น shared

### 5.4 เพิ่ม primitive / shared
- `F-DS-12` **MUST** primitive / shared ใหม่ใช้ token ล้วน, มี variant ผ่าน `cva` (หรือแบบเดียวกันทั้งโปรเจกต์), รองรับ `className` + `ref`, ผ่านข้อ a11y ใน §4 และเพิ่มในรายการ `F-DS-02`
- `F-DS-13` **SHOULD** แยก PR เพิ่ม / แก้ design system ออกจาก PR feature และให้ Tech Lead หรือ owner ของ design system review
- `F-DS-14` **SHOULD** ไอคอนใช้ library เดียว (เช่น `lucide-react`) ผ่าน wrapper หรือขนาดจาก token

---

## 6. Maintainability

### 6.1 Structure
```
app/            # route, layout, loading/error/not-found
components/ui/      # primitive (design system)
components/shared/  # shared component (design system)
features/<name>/    # component + hook + schema ราย feature
styles/tokens.css   # design token (หรือใน app/globals.css)
lib/api/        # API client layer เดียว
lib/            # util, env, auth helper
```
- `F-MNT-01` **MUST** เรียก backend ผ่าน API layer เดียว (`lib/api`) ไม่ `fetch` กระจายทุก component
- `F-MNT-02` **SHOULD** type ของ request/response มาจาก OpenAPI หรือ shared schema ไม่เขียนซ้ำมือ
- `F-MNT-03` **SHOULD** component หนึ่งไฟล์ไม่เกิน ~250 บรรทัด ถ้าเกินให้แตก
- `F-MNT-04` **SHOULD** แสดงวันเวลาผ่าน helper กลางที่แปลงเป็น Asia/Bangkok (`C-DATA-04`)

### 6.2 Testing
| ระดับ | เป้า |
|---|---|
| Logic (hook, util, schema, server action) | **MUST** มี unit test (`F-TEST-01`) |
| Component | **SHOULD** ครอบ component ที่มี logic/state (Testing Library) (`F-TEST-02`) |
| E2E UI (Playwright) | **MAY** flow สำคัญ เช่น login, checkout |
