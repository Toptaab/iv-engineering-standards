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
- `F-SEC-08` **MUST** ห้าม `dangerouslySetInnerHTML` กับข้อมูลที่ผู้ใช้ป้อนได้ ถ้าจำเป็นต้อง sanitize (DOMPurify) และ comment เหตุผล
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

## 5. Maintainability

### 5.1 Structure
```
app/            # route, layout, loading/error/not-found
components/     # UI ที่ใช้ซ้ำ ไม่มี business logic
features/<name>/ # component + hook + schema ราย feature
lib/api/        # API client layer เดียว
lib/            # util, env, auth helper
```
- `F-MNT-01` **MUST** เรียก backend ผ่าน API layer เดียว (`lib/api`) ไม่ `fetch` กระจายทุก component
- `F-MNT-02` **SHOULD** type ของ request/response มาจาก OpenAPI หรือ shared schema ไม่เขียนซ้ำมือ
- `F-MNT-03` **SHOULD** component หนึ่งไฟล์ไม่เกิน ~250 บรรทัด ถ้าเกินให้แตก
- `F-MNT-04` **SHOULD** แสดงวันเวลาผ่าน helper กลางที่แปลงเป็น Asia/Bangkok (`C-DATA-04`)

### 5.2 Testing
| ระดับ | เป้า |
|---|---|
| Logic (hook, util, schema, server action) | **MUST** มี unit test (`F-TEST-01`) |
| Component | **SHOULD** ครอบ component ที่มี logic/state (Testing Library) (`F-TEST-02`) |
| E2E UI (Playwright) | **MAY** flow สำคัญ เช่น login, checkout |
