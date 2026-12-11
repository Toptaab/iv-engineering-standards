# Changelog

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
