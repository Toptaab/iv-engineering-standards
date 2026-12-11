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
5. When asked to "review", "iv-review", or to check the branch before a PR, follow `.iv/standards/iv-review.md` exactly and output its report format.

The pre-push hook (`.husky/pre-push` → `node .iv/checks/check.mjs`) runs lint, typecheck, tests and simple rule checks, then requires an up-to-date stamped AI review (`.iv/last-review.md`) with 0 MUST violations. If a push is blocked for the review, run iv-review (step 5) and push again. Do not bypass the hook with `--no-verify` or `IV_SKIP_AI=1` unless the user explicitly asks.
