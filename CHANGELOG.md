# Changelog

## 1.0.0-draft.1 — 2026-12-11
- แยก NFR draft เป็น `nfr/common.md`, `nfr/backend.md`, `nfr/frontend.md` พร้อมรหัสกฎ (`C-`, `B-`, `F-`)
- ขยาย frontend: CWV budget, bundle/image size, error/loading/not-found, a11y พื้นฐาน, ห้ามเก็บ token ใน localStorage, `NEXT_PUBLIC_` leakage, Server Action validation
- `prompts/iv-review.md` — AI review prompt (diff กับ base, รายงาน MUST/SHOULD)
- CLI `iv-standards sync | check` สร้างไฟล์ให้ Claude Code, Cursor, Copilot, Kiro, Codex
- `checks/check.mjs` — pre-push แบบ deterministic (lint, typecheck, test, console.log, secret, .env, token ใน storage, diff size)
- PR template มีส่วน "AI review summary"
