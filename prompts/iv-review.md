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

#### ต้องตรวจเพิ่ม
- <things you could not confirm from the code, with the rule ID>

#### ข้อยกเว้นที่ต้องเขียนเหตุผลใน PR
- <any SHOULD the developer chose to skip, or "ไม่มี">
```

Write "ไม่มี" under a heading that has no items. Keep each table cell to one short sentence. Order MUST items by risk (security first, then data, reliability, performance, maintainability).

After the report, if there are MUST items, end with one line telling the developer to fix them before pushing. Do not offer to fix them automatically unless asked.
