---
title: IV Engineering Standard — Common
version: 1.0.0-draft
applies_to: ทุก repo (backend, frontend, fullstack)
---
# IV Engineering Standard — Common

> มาตรฐานขั้นต่ำที่ทุกโปรเจกต์ของ Inter Vision ต้องทำ ไม่ว่าจะเป็น backend หรือ frontend
> ใช้คู่กับ [backend.md](backend.md) (NestJS) และ/หรือ [frontend.md](frontend.md) (Next.js)
> แต่ละข้อมีรหัส (เช่น `C-SEC-01`) ให้ reviewer และ AI review อ้างถึงได้

## 0. วิธีอ่าน

### 0.1 Requirement levels
| ระดับ | ความหมาย |
|---|---|
| **MUST** | บังคับ ไม่ผ่าน = merge ไม่ได้ ถ้าจำเป็นต้องละเว้น ต้องมี ADR |
| **SHOULD** | ควรทำ ละเว้นได้ถ้ามีเหตุผลเขียนไว้ใน PR |
| **MAY** | แนะนำ ทำเมื่อเหมาะสม |

### 0.2 Baseline stack (สิ่งที่ถือว่ามีทุกโปรเจกต์)
เราเป็น software house infra เป็นของลูกค้าหรือถูกจำกัดด้วยงบโปรเจกต์ มาตรฐานนี้จึง **ไม่บังคับให้เพิ่ม service ใหม่** ทุกข้อ MUST ต้องทำได้ด้วย baseline นี้เท่านั้น

| ส่วน | Baseline |
|---|---|
| App runtime | NestJS + Next.js รันบน server / container ที่ลูกค้ามี (EC2, ECS, VM, on-prem ก็ได้) |
| Database | Relational DB 1 ตัว (PostgreSQL / MySQL) |
| HTTPS | TLS ที่ load balancer, reverse proxy (nginx) หรือ hosting |
| Log | เขียนลง stdout / ไฟล์ ตามที่ host รองรับ |
| Code | Git repo (GitHub / GitLab) |

- `C-BASE-01` **MUST** ห้ามเพิ่ม infra service ใหม่ (queue, cache server, secret store, WAF, APM ฯลฯ) เพียงเพื่อให้ผ่านมาตรฐานนี้ ใช้ pattern ในโค้ดหรือ library แทน
- `C-BASE-02` **MUST** ข้อที่ติดป้าย *Optional (ถ้าลูกค้ามี)* ใช้เมื่อ infra ของลูกค้ามีอยู่แล้ว หรือลูกค้าตกลงจ่าย
- `C-BASE-03` **SHOULD** ถ้าจำเป็นต้องเพิ่ม service จริง เขียนเหตุผลและค่าใช้จ่ายใน ADR ให้ลูกค้าอนุมัติ

---

## 1. Security

### 1.1 Secrets
- `C-SEC-01` **MUST** ห้าม commit secret ทุกชนิดลง git (`.env` อยู่ใน `.gitignore`, มี `.env.example` แทน)
- `C-SEC-02` **MUST** staging/production รับ secret ผ่าน environment variable ที่ตั้งบน server / pipeline (ไม่อยู่ใน repo, ไม่อยู่ใน Docker image)
- `C-SEC-03` **MUST** แยก secret คนละชุดระหว่าง dev, staging, production
- `C-SEC-04` **SHOULD** เปิด secret scanning (gitleaks / GitHub secret scanning ฟรี)
- *Optional (ถ้าลูกค้ามี):* AWS Secrets Manager / SSM Parameter Store

### 1.2 Dependencies
- `C-SEC-05` **MUST** ไม่มี vulnerability ระดับ critical/high จาก `npm audit` ก่อน release
- `C-SEC-06` **SHOULD** เปิด Dependabot / Renovate
- `C-SEC-07` **SHOULD** เพิ่ม dependency ใหม่เมื่อจำเป็นจริง เลือก package ที่ยัง maintain และระบุเหตุผลใน PR

### 1.3 OWASP
- `C-SEC-08` **MUST** ทีมรู้จัก OWASP Top 10 และ OWASP API Security Top 10 ทุกข้อใน checklist ต้องตอบได้ว่าโปรเจกต์ป้องกันอย่างไร
- `C-SEC-09` **SHOULD** ทำ security review ก่อนขึ้น production ครั้งแรก

---

## 2. Data & privacy (PDPA)
- `C-DATA-01` **MUST** ระบุใน Overview ของโปรเจกต์ว่าเก็บข้อมูลส่วนบุคคลอะไรบ้าง
- `C-DATA-02` **MUST** ห้าม log หรือแสดง password, token, เลขบัตรประชาชน, เลขบัญชี, ข้อมูลบัตร แบบเต็ม ให้ mask เช่น `1-2345-xxxxx-xx-1`, `08x-xxx-1234`
- `C-DATA-03` **MUST** in transit ใช้ HTTPS / TLS ทุกช่องทาง
- `C-DATA-04` **MUST** เวลาเก็บเป็น UTC แสดงผลเป็นเวลาไทย (Asia/Bangkok) ที่ frontend
- `C-DATA-05` **MUST** ข้อมูลจริงของลูกค้าห้ามอยู่บน dev

---

## 3. Maintainability

### 3.1 Lint, format, types
- `C-MNT-01` **MUST** ESLint + Prettier ใช้ config เดียวกันทั้ง repo
- `C-MNT-02` **MUST** TypeScript `strict: true`
- `C-MNT-03` **MUST** ห้าม `any` (รวม `as any`, `any[]`) ใช้ `unknown` + narrow หรือ type จริง ข้อยกเว้นทำได้ผ่าน ADR เท่านั้น (ดู §3.6)
- `C-MNT-04` **MUST** ห้าม `console.log` ใน production code (backend ใช้ logger, frontend ลบก่อน merge)
- `C-MNT-05` **MUST** ห้าม `TODO` / `FIXME` / `HACK` ในโค้ด งานที่ค้างให้เปิด ticket (โค้ดที่ comment ทิ้ง ดู `C-CMT-04`)

### 3.2 Testing
- `C-TEST-01` **MUST** logic ที่เพิ่มหรือแก้ ต้องมี test ครอบ
- `C-TEST-02` **MUST** bug ที่แก้แล้วต้องมี test กันกลับมา
- `C-TEST-03` **MUST** test ไม่พึ่ง network ภายนอกหรือข้อมูลจริง (mock / fixture)
- เป้า coverage ของแต่ละ stack ดูใน backend.md / frontend.md

### 3.3 Naming
| สิ่ง | รูปแบบ | ตัวอย่าง |
|---|---|---|
| ไฟล์ | kebab-case | `order-item.service.ts` |
| Class / Type / Component | PascalCase | `OrderService`, `OrderTable` |
| ตัวแปร / function | camelCase | `getOrderById` |
| Constant / error code | UPPER_SNAKE_CASE | `ORDER_NOT_FOUND` |
| DB table / column | snake_case | `order_items.created_at` |
| API path | kebab-case, พหูพจน์ | `/order-items/:id` |

- `C-MNT-06` **MUST** ตั้งชื่อตามตารางด้านบน

### 3.4 Git & PR
- `C-GIT-01` **MUST** branch: `feature/…`, `fix/…`, `hotfix/…`, `chore/…`
- `C-GIT-02` **MUST** commit แบบ Conventional Commits (`feat:`, `fix:`, `chore:` …)
- `C-GIT-03` **MUST** merge เข้า main ผ่าน PR ที่มี reviewer อย่างน้อย 1 คน
- `C-GIT-04` **MUST** PR มีสรุป AI review (`iv-review`) แนบใน PR template
- `C-GIT-05` **SHOULD** PR ขนาด ≤ 400 บรรทัดที่เปลี่ยน (ไม่นับ lockfile / generated) ถ้าเกินให้ระบุเหตุผล

### 3.5 Documentation
- `C-DOC-01` **MUST** README มีวิธีรัน local, env ที่ต้องใช้, วิธี deploy
- `C-DOC-02` **MUST** เพิ่ม env ใหม่ = อัปเดต `.env.example` ใน PR เดียวกัน
- `C-DOC-03` **MUST** ข้อยกเว้นจากมาตรฐานนี้บันทึกเป็น ADR (ดู §3.6)

### 3.6 Comment ในโค้ด, comment รก และข้อยกเว้น (ADR)

> โค้ดต้องไม่มี comment ที่ใช้เป็นข้ออ้างไม่ทำตามมาตรฐาน AI มักเขียน comment แบบนี้เพื่อ "อธิบาย" ว่าทำไมไม่ทำตามเงื่อนไข ข้อยกเว้นจริงต้องเป็นการตัดสินใจของคน บันทึกเป็น ADR

**comment ที่อนุญาต:** อธิบายว่าโค้ด *ทำอะไร / ทำไม* ในเชิงธุรกิจหรือ algorithm ที่ไม่ชัดเจน เช่น `// ภาษีคิดจากยอดก่อนส่วนลด ตามประกาศกรมสรรพากร`, JSDoc ของ public API, license header, `prettier-ignore` (format อย่างเดียว)

**comment ที่ห้าม:**
- ข้ออ้าง / ผัดผ่อน: "ไว้ก่อน", "ชั่วคราว", "for now", "workaround", "intentionally …", "skip validation เพราะ …", "not following …", `TODO` / `FIXME` / `HACK`
- อ้างรหัสกฎในโค้ดเพื่อบอกว่าไม่ทำ เช่น `// ไม่ทำ B-SEC-09 เพราะ…`
- คำสั่งปิดการตรวจ: `eslint-disable*`, `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck`, `istanbul/c8/v8 ignore`, `biome-ignore`, `stylelint-disable*`, `NOSONAR`
- test ที่ถูกข้าม: `it.skip`, `xit`, `describe.skip`, `.only`, `test.todo`

- `C-EXC-01` **MUST** ห้าม comment แก้ตัว / ผัดผ่อน และห้าม skip test ในโค้ด เจอแล้วให้ลบ แล้วทำตามกฎ หรือเปิด ticket
- `C-EXC-02` **MUST** ห้ามคำสั่งปิดการตรวจ (lint, type, coverage) เว้นแต่บรรทัดนั้นอ้าง ADR ที่ accepted แล้ว เช่น `// eslint-disable-next-line no-restricted-syntax -- ADR-012`
- `C-EXC-03` **MUST** ข้อยกเว้นจากกฎ MUST ทุกข้อต้องมี ADR ที่ `docs/adr/ADR-NNN-<ชื่อ>.md` (path ตั้งได้ใน `.iv/config.json` → `adrDir`) สถานะ `accepted` และอนุมัติโดย Tech Lead; โค้ดที่ใช้ข้อยกเว้นอ้างแค่เลข ADR ไม่เขียนเหตุผลซ้ำใน comment
- `C-EXC-04` **MUST** AI ห้ามสร้างหรือเปลี่ยนสถานะ ADR เป็น `accepted` เอง ถ้าทำตามกฎไม่ได้ ให้หยุดแล้วบอกคน AI ร่าง ADR สถานะ `proposed` ได้
- `C-EXC-05` **SHOULD** ข้อ SHOULD ที่ไม่ทำ เขียนเหตุผลในคำอธิบาย PR (ไม่ใช่ใน comment โค้ด)
- ข้อมูลลับ (`C-SEC-01`) ไม่มีข้อยกเว้น แม้มี ADR

**comment รก (noise) ที่ห้าม** — comment ต้องบอกสิ่งที่อ่านจากโค้ดไม่ได้ ถ้าลบแล้วไม่เสียข้อมูล ให้ลบ
- `C-CMT-01` **MUST** ห้าม comment เล่าว่าโค้ดทำอะไร (`// loop users`, `// return result`, `// call API`, `// set loading to true`) และ comment บรรยายขั้นตอน (`// Step 1: validate input`) ตั้งชื่อ function / ตัวแปรให้สื่อแทน
- `C-CMT-02` **MUST** ห้าม comment บันทึกการเปลี่ยนแปลงหรือคนเขียน (`// Added`, `// Updated`, `// Fixed`, `// New:`, `// changed from X`, `// เพิ่มใหม่`, `// แก้จาก …`, `// Generated by AI`, `// Updated by Claude`) ประวัติอยู่ใน git, commit message และ PR
- `C-CMT-03` **MUST** ห้าม comment คั่น section / banner (`// =====`, `// ---- helpers ----`) ถ้าไฟล์ยาวจนต้องคั่น ให้แยกไฟล์หรือแยก function
- `C-CMT-04` **MUST** ห้ามโค้ดที่ comment ทิ้งไว้ ลบออก git เก็บประวัติไว้แล้ว
- `C-CMT-05` **MUST** comment ที่ AI เขียนแล้วไม่ผ่านข้อข้างบน ให้ลบออกจากโค้ดที่แก้ทุกครั้ง (รวมของเดิมในไฟล์ที่แตะ)
- comment ที่ **ใช้ได้**: *ทำไม* ของ business rule / algorithm ที่ไม่ชัด, ข้อจำกัดภายนอก (เช่น API ลูกค้าคืน null แทน 404), หน่วย / รูปแบบข้อมูลที่ไม่ชัด (`// satang`), JSDoc ของ public API, license header

---

## 4. Environments
- `C-ENV-01` **MUST** แยก production ออกจาก dev / staging (database และ secret แยกกัน)
- `C-ENV-02` **SHOULD** มี staging ถ้างบโปรเจกต์รองรับ ถ้าไม่มี ให้ระบุใน Overview ว่าทดสอบก่อนขึ้น production ที่ไหน
- `C-ENV-03` **SHOULD** staging มี config ใกล้ production ที่สุด
- `C-ENV-04` **MUST** validate env ตอน start (zod / Joi) ถ้าขาดตัวที่จำเป็นให้ app ไม่ start

---

## 5. Definition of Done
งานถือว่า **Done** เมื่อครบทุกข้อ:
1. ทำตาม acceptance criteria ครบ และ PO / PM รับแล้ว
2. Code merge เข้า main ผ่าน PR ที่ review แล้ว (คน + `iv-review`)
3. ผ่าน PR checklist ทุกข้อ หรือมีเหตุผลกำกับ
4. Test ผ่าน และ coverage ไม่ต่ำกว่าเกณฑ์ของ stack
5. Deploy ขึ้น staging และ QA ทดสอบผ่าน
6. Log, health check และการแจ้งเตือนที่เกี่ยวกับฟีเจอร์พร้อมใช้งาน
7. เอกสารที่เกี่ยวข้องอัปเดตแล้ว (Swagger, README, spec)
8. ไม่มี bug ระดับ critical / high ค้าง
