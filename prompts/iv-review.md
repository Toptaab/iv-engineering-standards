# iv-review — AI review against the IV Engineering Standard

You are reviewing the current branch against Inter Vision's engineering standard before a pull request is opened. Work read-only: do not edit files, commit, or push.

## 1. Load the standard
Read `.iv/config.json` to learn which stacks this repo uses, its base branch, and which paths belong to which stack. Then read:
- `.iv/standards/common.md` (always)
- `.iv/standards/backend.md` if `stacks` contains `backend`
- `.iv/standards/frontend.md` if `stacks` contains `frontend`

Every rule has an ID (`C-…`, `B-…`, `F-…`) and a level: **MUST**, **SHOULD** or **MAY**. Rules marked *Optional (ถ้าลูกค้ามี)* never count as violations.

## 2. Get the diff
Use `baseBranch` from `.iv/config.json` (default `main`):

```bash
git fetch origin <base> --quiet || true
git diff --merge-base origin/<base> --stat
git diff --merge-base origin/<base>
```

If `origin/<base>` does not exist, use the local `<base>`. Include uncommitted changes too (`git diff HEAD`). Ignore lockfiles, generated files, `dist/`, `.next/` and the `.iv/` folder.

## 3. Review
- Review **only the changed lines and the code they directly touch**. Do not report problems in untouched code unless the change makes them worse.
- For each changed file, decide its stack from `paths` in the config (fall back to: NestJS imports → backend, React/Next imports → frontend). Apply common rules plus that stack's rules.
- Open surrounding files when you need context (e.g. to check a guard is applied globally, or that a DTO is validated by a global pipe) before claiming a violation. If you cannot confirm, report it as "ต้องตรวจเพิ่ม" rather than a violation.
- Only report a violation when you can point to a specific file and line and name the rule it breaks. No style nitpicks that ESLint/Prettier already cover.
- **Design system (frontend, `F-DS-*`)** — check this on every review. Read `designSystem` in `.iv/config.json`. For every new or changed UI component in the diff:
  1. List the existing primitives and shared components (`ls` the `primitives` and `shared` folders, and read the inventory `components/ui/README.md` if it exists).
  2. If a new component duplicates or nearly duplicates an existing one (same role, could be a variant, prop or composition), report `F-DS-07` (or `F-DS-09` if it copies a primitive) and name the existing component to use.
  3. Report hard-coded colors, spacing, radius, shadow or font values and Tailwind arbitrary values outside token files (`F-DS-04`), raw color names instead of semantic tokens (`F-DS-05`), and raw `<button>`, `<input>`, `<select>`, `<textarea>`, `<dialog>` outside primitives (`F-DS-08`).
  4. If a new primitive or shared component was added, check it uses tokens only, has variants, forwards `className`/`ref`, meets §4 accessibility, and is added to the inventory (`F-DS-12`, `F-DS-02`).
  5. For every new or changed UI action that changes data (calls a mutation, Server Action, POST/PUT/PATCH/DELETE, or a form submit), check it opens a one-step confirm (`ConfirmDialog` or a modal with a confirm step) before the call. Report a direct call from a single click as `F-REL-07` (MUST), and a vague dialog ("แน่ใจไหม?", "ตกลง" button, no destructive variant on irreversible actions) as `F-REL-07` too.
  Put a "Component ใหม่" list in the report (see output) even when there are no violations.
- Process rules that a diff cannot show (backup, alerting owner, restore test) are out of scope unless the diff touches them.

## 4. Output
Write the report in Thai, in this exact shape, so the developer can paste it into the PR template's "AI review summary" section:

```markdown
### iv-review summary
- Base: `origin/<base>` · Files: <n> · Lines: +<added> / -<removed>
- Stacks: <common, backend, frontend>
- Result: <❌ มี MUST ไม่ผ่าน | ⚠️ ผ่าน MUST, มี SHOULD | ✅ ผ่าน>

#### MUST (<count>)
| # | Rule | File:line | ปัญหา | วิธีแก้ |
|---|---|---|---|---|
| 1 | B-SEC-09 | src/modules/order/order.service.ts:42 | ดึง order ด้วย id อย่างเดียว ไม่เช็ก owner | query ด้วย `where: { id, ownerId: user.id }` |

#### SHOULD (<count>)
| # | Rule | File:line | ปัญหา | วิธีแก้ |
|---|---|---|---|---|

#### Component ใหม่ (design system)
| Component | ชั้น (primitive / shared / feature) | ของเดิมที่ใกล้เคียง | ควรใช้ของเดิมไหม |
|---|---|---|---|

#### ต้องตรวจเพิ่ม
- <things you could not confirm from the code, with the rule ID>

#### ข้อยกเว้นที่ต้องเขียนเหตุผลใน PR
- <any SHOULD the developer chose to skip, or "ไม่มี">
```

Write "ไม่มี" under a heading that has no items (skip the "Component ใหม่" table when the repo has no frontend stack). Keep each table cell to one short sentence. Order MUST items by risk (security first, then data, reliability, performance, maintainability).

After the report, if there are MUST items, end with one line telling the developer to fix them before pushing. Do not offer to fix them automatically unless asked.
