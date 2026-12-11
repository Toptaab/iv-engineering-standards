## Inter Vision Engineering Standard

This repository follows the Inter Vision Engineering & NFR Standard. These files are managed by `iv-standards sync`; do not edit them by hand.

- Config: `.iv/config.json` (stacks: {{STACKS}}, base branch: `{{BASE}}`)
- Rules that always apply: `.iv/standards/common.md`
{{STACK_LINES}}
- AI review procedure: `.iv/standards/iv-review.md`

When you write or change code in this repo:
1. Read the standard files above that match the code you are touching, and follow every **MUST** rule. Follow **SHOULD** rules unless there is a reason, and say what the reason is.
2. Rules marked *Optional (ถ้าลูกค้ามี)* apply only when the client's infra already has that service. Never add a new infra service (queue, cache server, secret store, WAF, APM) just to satisfy a rule.
3. Do not use `console.log` in production code, do not commit secrets or `.env`, and keep TypeScript `strict` with no unexplained `any`.
{{DS_RULE}}4. Use Conventional Commits and branch names `feature/…`, `fix/…`, `hotfix/…`, `chore/…`.
4a. **Never write comments that excuse, defer or waive a rule.** No "for now", "temporary", "workaround", "intentionally not …", TODO/FIXME/HACK,
    no comments citing a rule ID to explain why you skipped it, no `eslint-disable`, `@ts-ignore`, `@ts-expect-error`, coverage-ignore, and no
    skipped tests. Normal comments that explain business logic are fine. If you find such comments in code you touch, remove them.
    If you cannot meet a rule, stop and tell the user. A real exception is a human decision recorded as an ADR in `{{ADR_DIR}}/ADR-NNN-*.md`
    (copy `ADR-000-template.md`); you may draft it with `status: proposed` but never set it to `accepted`. Code that relies on an accepted ADR
    references only its number on that line, e.g. `// eslint-disable-next-line no-console -- ADR-012`. Secrets have no exceptions.
5. When asked to "review", "iv-review", or to check the branch before a PR, follow `.iv/standards/iv-review.md` exactly and output its report format.

The pre-push hook (`.husky/pre-push` → `node .iv/checks/check.mjs`) runs lint, typecheck, tests and simple rule checks, then requires an up-to-date stamped AI review (`.iv/last-review.md`) with 0 MUST violations. If a push is blocked for the review, run iv-review (step 5) and push again. Do not bypass the hook with `--no-verify` or `IV_SKIP_AI=1` unless the user explicitly asks.
