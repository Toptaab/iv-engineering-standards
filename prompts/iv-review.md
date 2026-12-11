# iv-review — AI review against the IV Engineering Standard

You are reviewing the current branch against Inter Vision's engineering standard. The pre-push hook blocks `git push` until a stamped review of the current committed diff exists with 0 MUST violations. Do not edit source files, commit, or push. The only file you write is `.iv/last-review.md` (step 5).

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

If `origin/<base>` does not exist, use the local `<base>`. Review **committed** changes only (`<merge-base>..HEAD`), because that is what gets pushed. If `git status --porcelain` shows uncommitted changes, say so at the top of the report and tell the developer to commit and run iv-review again. Ignore lockfiles, generated files, `dist/`, `.next/` and the `.iv/` folder.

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
- **Excuse comments and exceptions (`C-EXC-*`)** — check this on every review, in every language the comments are written in (Thai and English):
  1. Report any added or changed comment that excuses, defers or waives a rule (e.g. "ไว้ก่อน", "ชั่วคราว", "for now", "workaround", "intentionally skip validation", "TODO", a rule ID cited to justify not following it) as `C-EXC-01` (MUST). The fix is always: remove the comment and follow the rule, or open a ticket, or write an ADR.
  2. Report suppression directives (`eslint-disable*`, `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck`, coverage ignores, `biome-ignore`, `NOSONAR`) and skipped/focused tests as `C-EXC-02` / `C-EXC-01` unless the same line references an ADR. For each referenced `ADR-NNN`, open the file in the ADR folder (`adrDir` in config, default `docs/adr`): it must exist, be `status: accepted`, and actually cover this rule and this code. Otherwise report `C-EXC-03`.
  3. If the diff adds or edits an ADR and sets `status: accepted`, list it under "ต้องตรวจเพิ่ม" so a human confirms the approval (`C-EXC-04`).
  4. Ordinary comments that explain business logic or a non-obvious algorithm are fine — do not report them.
  5. In the "ข้อยกเว้นที่ต้องเขียนเหตุผลใน PR" section, every MUST exception must name its ADR number.
- **Noise comments (`C-CMT-*`)** — for every comment added or kept in a touched file, ask: does it say something the code cannot? Report as MUST: comments that restate the code or narrate steps (`C-CMT-01`), change-log / authorship / AI attribution comments (`C-CMT-02`), banners and dividers (`C-CMT-03`), commented-out code (`C-CMT-04`), and existing noise comments left in lines the diff touched (`C-CMT-05`). Group many hits in one file into a single row (`file:line, line, …`). Do not report why-comments, unit notes, external-constraint notes, or JSDoc on public APIs.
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

## 5. Save and stamp
1. Write the report (exactly the markdown block above, without the surrounding code fence) to `.iv/last-review.md`, replacing the file if it exists. This file is gitignored.
2. Run `node .iv/checks/check.mjs stamp --tool <your tool name: claude | cursor | copilot | kiro | codex>`. It records the commit, a hash of the diff and the MUST count, which the pre-push hook checks. Show its output.
3. If you are told you are running non-interactively from a git hook, skip this section and print only the report.

After the report, if there are MUST items, end with one line telling the developer to fix them, commit, and run iv-review again before pushing. Do not offer to fix them automatically unless asked.
