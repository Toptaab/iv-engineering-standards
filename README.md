# iv-engineering-standards

มาตรฐาน Engineering & NFR กลางของ Inter Vision สำหรับงาน NestJS + Next.js + TypeScript
พร้อม CLI `iv-standards` ที่ติดตั้งมาตรฐานลงทุก repo ให้ AI tool ทุกตัวที่ทีมใช้ (Claude Code, Cursor, Copilot, Kiro, Codex) อ่านจากแหล่งเดียวกัน และมี pre-push hook ตรวจกฎที่ตรวจด้วยเครื่องได้

## มีอะไรใน repo นี้

| Path | คืออะไร |
|---|---|
| `nfr/common.md` | กฎที่ทุก repo ต้องทำ (`C-…`) |
| `nfr/backend.md` | กฎ NestJS (`B-…`) |
| `nfr/frontend.md` | กฎ Next.js App Router (`F-…`) |
| `prompts/iv-review.md` | prompt สำหรับ AI review: diff กับ base branch แล้วรายงาน MUST / SHOULD ที่ไม่ผ่าน |
| `templates/AGENTS.md` | ส่วนที่ถูกใส่ลง `AGENTS.md` ของโปรเจกต์ |
| `templates/pull_request_template.md` | PR template ที่มีส่วน "AI review summary" |
| `checks/check.mjs` | pre-push check (ไม่มี dependency) |
| `bin/`, `lib/` | CLI `iv-standards` |

หลักการ: ทุกข้อ MUST ทำได้ด้วย baseline stack (app server + DB 1 ตัว) ไม่บังคับเพิ่ม infra ดู `nfr/common.md` §0.2

## ใช้กับโปรเจกต์

รันที่ root ของ repo โปรเจกต์ (ต้องมี `package.json`):

```bash
npx github:Toptaab/iv-engineering-standards
```

CLI จะเปิด pre-push hook ให้ทันที (ถ้ายังไม่มี husky จะรัน `npm install` / `pnpm install` / `yarn install` ให้เอง) ถ้าเปิดไม่สำเร็จจะขึ้นคำเตือนตัวใหญ่และ exit code 2 ใส่ `--no-install` ถ้าไม่อยากให้รัน install

ครั้งแรก CLI จะตรวจ `package.json` (รวม `apps/*`, `packages/*`, `services/*`) หา `@nestjs/core` / `next` แล้วสร้าง `.iv/config.json` ถ้าตรวจไม่เจอให้ระบุเอง: `--stack backend,frontend`

### ไฟล์ที่ถูกสร้างในโปรเจกต์

| Tool | ไฟล์ | สั่ง review |
|---|---|---|
| ทุกตัว | `.iv/standards/*.md` (สำเนามาตรฐาน), `.iv/config.json`, `AGENTS.md` (เฉพาะ block ที่มี marker) | – |
| Claude Code | `CLAUDE.md` (`@AGENTS.md`), `.claude/commands/iv-review.md` | `/iv-review` |
| Cursor | `.cursor/rules/iv-*.mdc` (common = always, backend/frontend ตาม glob), `.cursor/commands/iv-review.md` | `/iv-review` |
| GitHub Copilot | `.github/copilot-instructions.md`, `.github/instructions/iv-*.instructions.md`, `.github/prompts/iv-review.prompt.md` | `/iv-review` (VS Code) |
| Kiro | อ่าน `AGENTS.md` เอง + `.kiro/steering/iv-<stack>.md` (fileMatch), `.kiro/steering/iv-review.md` (manual) | พิมพ์ `#iv-review` ในแชท |
| Codex | อ่าน `AGENTS.md` เอง + `.agents/skills/iv-review/SKILL.md` | `$iv-review` หรือ "run iv-review" |
| Enforcement | `.husky/pre-push`, `.github/pull_request_template.md` (สร้างถ้ายังไม่มี), script `prepare: husky` + `iv:check`, `.env` ใน `.gitignore` | – |

ไฟล์ที่ CLI เป็นเจ้าของจะถูกเขียนทับทุกครั้งที่ sync อย่าแก้มือ ส่วน `AGENTS.md`, `CLAUDE.md`, `.github/copilot-instructions.md` แก้ได้ แต่ CLI จะแทนเฉพาะส่วนระหว่าง `<!-- iv-standards:start -->` กับ `<!-- iv-standards:end -->`

### อัปเดตมาตรฐาน

```bash
npx github:Toptaab/iv-engineering-standards
```

ตรวจว่าโปรเจกต์ใช้มาตรฐานเวอร์ชันล่าสุดไหม (exit 1 ถ้าไม่ตรง):

```bash
npx --yes github:Toptaab/iv-engineering-standards check
```

### `.iv/config.json`

```json
{
  "stacks": ["backend", "frontend"],
  "baseBranch": "main",
  "maxDiffLines": 400,
  "paths": { "backend": ["apps/api/**/*.ts"], "frontend": ["apps/web/**/*.{ts,tsx}"] },
  "checks": { "typecheck": "npm run typecheck -ws" },
  "ignore": ["^apps/api/src/generated/"],
  "designSystem": {
    "tokens": ["apps/web/app/globals.css", "apps/web/styles/", "apps/web/tailwind.config"],
    "primitives": ["apps/web/components/ui/", "packages/ui/"],
    "shared": ["apps/web/components/shared/"]
  }
}
```

- `paths` ใช้ทั้ง glob ของ Cursor/Copilot/Kiro และให้ AI review รู้ว่าไฟล์ไหนเป็น stack ไหน
- `checks.<lint|typecheck|test>` override คำสั่ง (ค่าเริ่มต้นคือ `npm run <name>` ถ้ามี script นั้น) ใส่ `false` เพื่อปิด; ถ้าโปรเจกต์ใช้ TypeScript แต่ไม่มี script `typecheck` sync จะใส่ `npx --no-install tsc --noEmit` ให้เอง
- `designSystem` path (prefix) ของ token, primitive, shared ใช้ทั้ง pre-push และ AI review ถ้าโปรเจกต์วางไฟล์ต่างจากค่าเริ่มต้นให้แก้ตรงนี้
- `ignore` เป็น regex ของ path ที่ไม่ต้องตรวจใน diff rules

## Pre-push check

`.husky/pre-push` รัน `node .iv/checks/check.mjs` ซึ่งทำเฉพาะสิ่งที่ตรวจด้วยเครื่องได้แน่นอน:

| ตรวจ | Rule | ผล |
|---|---|---|
| `lint`, `typecheck`, `test` script | C-MNT-01/02, C-TEST-01 | fail ถ้าไม่ผ่าน, warn ถ้าไม่มี script |
| `console.log` ในบรรทัดที่เพิ่ม (ไม่นับ test / scripts / config) | C-MNT-04 | fail |
| pattern ของ secret (AWS, GitHub, Slack, Stripe, Google, private key, `password = "..."`) | C-SEC-01 | fail |
| commit ไฟล์ `.env*` (ยกเว้น `.example` / `.sample`) | C-SEC-01 | fail |
| เก็บ token ใน `localStorage` / `sessionStorage` | F-SEC-01 | fail |
| `NEXT_PUBLIC_*SECRET*/PASSWORD/PRIVATE/DATABASE_URL` | F-SEC-04 | fail |
| `$queryRawUnsafe` / `$executeRawUnsafe` | B-SEC-03 | fail |
| diff เกิน `maxDiffLines` | C-GIT-05 | warn |
| hard-code สี (hex / rgb / hsl), Tailwind arbitrary (`p-[13px]`, `bg-[#f00]`), inline style ค่าดิบ นอกไฟล์ token | F-DS-04 | fail |
| `<button>` `<input>` `<select>` `<textarea>` `<dialog>` ดิบนอก primitive | F-DS-08 | fail |
| เพิ่ม UI library ตัวที่สอง (MUI, antd, Chakra, Mantine …) | F-DS-03 | fail |
| ไฟล์ component ใหม่ / primitive ใหม่ที่ยังไม่ลงรายการ | F-DS-10, F-DS-02 | warn |
| `dangerouslySetInnerHTML`, `synchronize: true` | F-SEC-08, B-REL-09 | warn |

### AI review gate (บังคับรีวิวก่อน push)

หลังผ่าน check ข้างบน pre-push จะเช็ก `.iv/last-review.md`:

| สถานะ | ผล |
|---|---|
| ไม่มีไฟล์ / ไม่ได้ stamp | บล็อก ให้รัน iv-review |
| stamp ไม่ตรงกับ diff ปัจจุบัน (commit เพิ่มหลังรีวิว, rebase แล้ว diff เปลี่ยน) | บล็อก ให้รีวิวใหม่ |
| MUST > 0 | บล็อก ให้แก้แล้วรีวิวใหม่ |
| MUST = 0 | ผ่าน (SHOULD แสดงเป็น warning) |

- **คำสั่งเดียวจบ:** `npm run iv:review` รันรีวิวด้วย `claude` หรือ `codex` CLI ที่มีในเครื่อง แสดงผล แล้ว stamp ให้ ถ้าไม่มี CLI จะบอกวิธีรันใน editor แต่ละตัว
- **dev ไม่ต้องจำ:** ครั้งแรกที่รัน `npm install` จะขึ้นกล่องอธิบายขั้นตอน (commit → `npm run iv:review` → แก้ MUST → push) หนึ่งครั้งต่อเครื่อง; ตอนโดนบล็อก pre-push แสดงกล่อง "How to run the AI review" บอกคำสั่งของทุก tool; และ AGENTS.md สั่งให้ AI ทุกตัวรันรีวิวเองก่อน push
- **รีวิวเองใน tool:** iv-review เขียนรายงานลง `.iv/last-review.md` แล้วรัน `node .iv/checks/check.mjs stamp` ซึ่งบันทึก commit, hash ของ diff และจำนวน MUST/SHOULD ไว้บรรทัดแรก
- **รีวิวอัตโนมัติ:** ถ้าเครื่องมี `claude` หรือ `codex` CLI และรีวิวหาย / เก่า pre-push จะรัน iv-review แบบ headless ให้เอง (ทดสอบแล้วประมาณ 20 วินาที) ปิดได้ด้วย `"review": { "auto": "off" }` ใน config หรือ `IV_AUTO_REVIEW=off`; บังคับตัวที่ใช้ด้วย `"claude"` / `"codex"`
- รีวิวเฉพาะโค้ดที่ commit แล้ว ให้ commit ก่อนแล้วค่อยรีวิว
- `.iv/last-review.md` ถูก gitignore: เป็นผลเฉพาะเครื่อง ถ้า commit เข้าไป diff จะเปลี่ยนทุกครั้งที่รีวิว (ไก่กับไข่) ให้ก๊อปเนื้อหาไปวางใน PR แทน
- **ฉุกเฉิน:** `IV_SKIP_AI=1 git push` ข้ามเฉพาะ AI gate (check อื่นยังรัน) บันทึกลง `.iv/review-skips.log` และต้องเขียน `SKIPPED: <เหตุผล>` ใน PR แล้วรีวิวให้เสร็จก่อน merge
- ปิดทั้ง gate ระดับโปรเจกต์: `"review": { "required": false }` (ต้องมี ADR)

รันเองได้ด้วย `npm run iv:check` (เพิ่ม `-- --no-scripts` เพื่อตรวจเฉพาะ diff, `-- --no-ai` เพื่อข้าม AI gate ตอนลองเอง)
ไม่มี escape hatch ด้วย comment: บรรทัดที่ต้องผิดกฎจริงต้องอ้าง ADR ที่ `accepted` แล้ว เช่น `// eslint-disable-next-line no-console -- ADR-012` (ดูหัวข้อถัดไป) ข้อมูลลับไม่มีข้อยกเว้น

### Comment แก้ตัว, comment รก และ ADR (C-EXC, C-CMT)

AI ชอบเขียน comment อธิบายว่าทำไมไม่ทำตามกฎ ("ไว้ก่อน", "for now", "intentionally skip …", `TODO`, `eslint-disable`) มาตรฐานนี้ห้ามทั้งหมด ข้อยกเว้นจริงต้องเป็น ADR ที่คนอนุมัติ

| ตรวจใน pre-push | Rule | ผล |
|---|---|---|
| comment แก้ตัว / ผัดผ่อน (ไทย + อังกฤษ), `TODO` `FIXME` `HACK`, อ้างรหัสกฎใน comment | C-EXC-01 | fail |
| `it.skip` `xit` `describe.skip` `.only` `test.todo` | C-EXC-01 | fail |
| `eslint-disable*` `@ts-ignore` `@ts-expect-error` `@ts-nocheck` coverage-ignore `biome-ignore` `NOSONAR` ที่ไม่อ้าง ADR | C-EXC-02 | fail |
| อ้าง `ADR-NNN` ที่ไม่มีไฟล์ หรือสถานะไม่ใช่ `accepted` | C-EXC-03 | fail |
| `any` / `as any` | C-MNT-03 | fail |
| comment บันทึกการเปลี่ยนแปลง / คนเขียน (`Added:`, `Updated by Claude`, `changed from`, `เพิ่มใหม่`) | C-CMT-02 | fail |
| banner / divider (`// =====`) | C-CMT-03 | fail |
| `// Step 1: …` | C-CMT-01 | fail |
| โค้ดที่ comment ทิ้ง (`// const x = foo();`) | C-CMT-04 | fail |

- comment อธิบาย business logic / algorithm, JSDoc, license header, `prettier-ignore` ใช้ได้ตามปกติ
- ADR อยู่ที่ `docs/adr/ADR-NNN-<ชื่อ>.md` (sync สร้าง `README.md` + `ADR-000-template.md` ให้; เปลี่ยน path ได้ด้วย `adrDir` ใน config)
- AI ร่าง ADR เป็น `proposed` ได้ แต่ห้ามตั้ง `accepted` เอง iv-review จะยกทุก ADR ที่ถูกตั้ง `accepted` ใน diff ขึ้นมาให้คนยืนยัน
- iv-review ตรวจ comment แก้ตัวที่ regex จับไม่ได้ด้วย (สำนวนอื่น ๆ ทุกภาษา) และ comment ที่เล่าว่าโค้ดทำอะไร (`// loop users`) ซึ่งต้องใช้วิจารณญาณ

กฎที่ต้องใช้วิจารณญาณ (IDOR, N+1, error format ฯลฯ) ไม่อยู่ใน hook ให้ AI review (`iv-review`) และคน review ตรวจ

## Workflow ของ dev

1. เขียนโค้ด AI tool อ่านมาตรฐานผ่าน `AGENTS.md` / rules ของ tool นั้นอัตโนมัติ
2. commit แล้วสั่ง `iv-review` ใน tool ที่ใช้ แก้ MUST ให้หมด (หรือ push เลย ถ้ามี claude / codex CLI hook จะรีวิวให้)
3. `git push` → pre-push check + AI review gate
4. เปิด PR วางเนื้อหา `.iv/last-review.md` ในส่วน "AI review summary"

## พัฒนา repo นี้

```bash
npm test
```

แก้กฎใน `nfr/` แล้ว bump `version` ใน `package.json` และเขียน `CHANGELOG.md` ทุกครั้ง โปรเจกต์จะเห็นเวอร์ชันใน `.iv/VERSION`

## ยังไม่ทำ (v2)
- GitHub reusable workflow / CI
- publish ขึ้น npm (ตอนนี้ใช้ `npx github:…`)
- mobile, shared package, starter template
