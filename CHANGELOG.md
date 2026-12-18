# Changelog

## 1.0.0-draft.8 — 2026-12-18
- แก้ Docker build พัง: `prepare` เรียก onboarding เฉพาะเมื่อมี `.iv/checks/check.mjs` (Dockerfile ที่ copy แค่ package.json ก่อน `yarn install` ไม่ MODULE_NOT_FOUND อีก) — sync แก้ค่า prepare แบบเก่าให้เอง

## 1.0.0-draft.7 — 2026-12-16
- sync เพิ่ม `checks.typecheck` ให้เอง (`npx --no-install tsc --noEmit`, หรือ `-p <app>` ต่อแอปใน monorepo) เมื่อโปรเจกต์ใช้ TypeScript และไม่มี script `typecheck`; ไม่ทับค่าที่ตั้งไว้แล้ว (รวม `false`)
- แก้บั๊ก `C-EXC-03`: ตรวจการอ้าง ADR เฉพาะใน comment ของไฟล์ source (ts/js/css) เท่านั้น ไฟล์ที่ kit สร้าง (AGENTS.md, copilot-instructions, PR template, docs/adr) ที่พูดถึง ADR-000 / ADR-012 ไม่ทำให้ push แรกพังอีก
- `npm run iv:review` คำสั่งเดียวรันรีวิวด้วย claude / codex CLI แล้ว stamp ให้ ไม่มี CLI ก็บอกวิธีรันราย tool
- ตอนโดนบล็อกเพราะยังไม่รีวิว แสดงกล่อง "How to run the AI review" บอกคำสั่งของทุก tool
- `npm install` ครั้งแรกในแต่ละเครื่องแสดงกล่องอธิบาย flow ก่อน push (ผ่าน `prepare`, ไม่ทำให้ install พังถ้าไม่ใช่ git repo)
- AGENTS.md: AI ต้องรัน iv-review เองก่อน push โดยไม่ต้องรอให้สั่ง
- sync เปิด pre-push hook ทันที: ถ้ายังไม่มี husky จะรัน install ของ package manager ที่ใช้ แล้วเรียก husky ตั้ง `core.hooksPath`; ถ้าไม่สำเร็จแสดงคำเตือนชัด ๆ และ exit 2 (`--no-install` เพื่อข้าม)

## 1.0.0-draft.6 — 2026-12-11
- เพิ่ม `C-CMT-01`…`C-CMT-05`: ห้าม comment รก — เล่าว่าโค้ดทำอะไร, Step 1/2/3, change-log / authorship / AI attribution, banner, โค้ดที่ comment ทิ้ง; AI ต้องลบ comment รกในไฟล์ที่แตะ
- pre-push จับ change-log, attribution, banner, step narration, commented-out code; iv-review จับ comment ที่เล่าโค้ด

## 1.0.0-draft.5 — 2026-12-11
- เพิ่ม `common.md` §3.6 (`C-EXC-01`…`C-EXC-05`): ห้าม comment แก้ตัว / ผัดผ่อน / TODO, ห้ามคำสั่งปิดการตรวจ และห้าม skip test; ข้อยกเว้นต้องเป็น ADR ที่ `accepted`; AI ห้ามอนุมัติ ADR เอง
- `C-MNT-03` (`any`) และ `C-MNT-05` (TODO / โค้ดที่ comment ทิ้ง) เป็น MUST ไม่มีข้อยกเว้นด้วย comment อีกต่อไป
- ยกเลิก `// iv-allow …`: บรรทัดที่ผิดกฎได้ต้องอ้าง `ADR-NNN` ที่มีไฟล์จริงและ `status: accepted`; secret ไม่มีข้อยกเว้น
- sync สร้าง `docs/adr/README.md` + `ADR-000-template.md`; pre-push ตรวจ comment แก้ตัว (ไทย + อังกฤษ), suppression, skip test, ADR ที่อ้าง
- AGENTS.md, iv-review, PR template อัปเดตตาม

## 1.0.0-draft.4 — 2026-12-11
- บังคับ AI review ก่อน push (`C-GIT-04`): pre-push ต้องเจอ `.iv/last-review.md` ที่ stamp ตรงกับ diff ปัจจุบัน และ MUST = 0
- `node .iv/checks/check.mjs stamp` บันทึก HEAD, hash ของ diff, จำนวน MUST/SHOULD ลงไฟล์รีวิว; iv-review ทุก tool เรียกเองตอนจบ
- ถ้าเครื่องมี `claude` หรือ `codex` CLI และรีวิวหายหรือเก่า pre-push รัน iv-review แบบ headless ให้อัตโนมัติ (`review.auto` / `IV_AUTO_REVIEW`)
- ทางออกฉุกเฉิน `IV_SKIP_AI=1` บันทึกลง `.iv/review-skips.log` และต้องเขียน "SKIPPED" ใน PR
- iv-review ตรวจเฉพาะ committed diff; `.iv/last-review.md` และ log ถูก gitignore
- คำสั่งหลักเหลือ `npx github:Toptaab/iv-engineering-standards` (sync เป็นค่าเริ่มต้น)

## 1.0.0-draft.3 — 2026-12-11
- เพิ่ม `F-REL-07` (MUST): ทุก action ที่เปลี่ยนข้อมูลต้องผ่าน confirm dialog 1 ชั้นเสมอ (`ConfirmDialog` ใน shared) บอก action + เป้าหมาย, ปุ่มเป็นคำกริยา, destructive variant สำหรับ action ที่ย้อนไม่ได้
- `F-DS-01` บังคับให้ shared มี `ConfirmDialog`
- AGENTS.md, iv-review และ PR checklist ตรวจข้อนี้

## 1.0.0-draft.2 — 2026-12-11
- เพิ่ม `nfr/frontend.md` §5 Design System (`F-DS-01`…`F-DS-14`): ทุกโครงการต้องมี design token, primitive (`components/ui/`), shared (`components/shared/`) และรายการ component; ห้าม craft component ใหม่ถ้าของเดิมใช้ได้
- `.iv/config.json` มี `designSystem` (tokens / primitives / shared) ตรวจหาค่าเริ่มต้นให้อัตโนมัติ
- pre-push: fail เมื่อ hard-code สี / Tailwind arbitrary value / inline style นอกไฟล์ token, ใช้ `<button>`/`<input>` ดิบนอก primitive, เพิ่ม UI library ตัวที่สอง; warn ทุก component ไฟล์ใหม่ และเมื่อ primitive ใหม่ไม่ได้ลงรายการ
- iv-review ตรวจ design system ทุกครั้ง + ตาราง "Component ใหม่"; AGENTS.md สั่ง AI ให้ค้นของเดิมก่อนสร้าง; PR template มีส่วน "Component ใหม่"
- pre-push ใช้ `process.exitCode` แทน `process.exit` กัน output ขาดบน macOS

## 1.0.0-draft.1 — 2026-12-11
- แยก NFR draft เป็น `nfr/common.md`, `nfr/backend.md`, `nfr/frontend.md` พร้อมรหัสกฎ (`C-`, `B-`, `F-`)
- ขยาย frontend: CWV budget, bundle/image size, error/loading/not-found, a11y พื้นฐาน, ห้ามเก็บ token ใน localStorage, `NEXT_PUBLIC_` leakage, Server Action validation
- `prompts/iv-review.md` — AI review prompt (diff กับ base, รายงาน MUST/SHOULD)
- CLI `iv-standards sync | check` สร้างไฟล์ให้ Claude Code, Cursor, Copilot, Kiro, Codex
- `checks/check.mjs` — pre-push แบบ deterministic (lint, typecheck, test, console.log, secret, .env, token ใน storage, diff size)
- PR template มีส่วน "AI review summary"
