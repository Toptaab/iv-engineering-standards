import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { activateHooks, ONBOARD, sync } from '../lib/sync.mjs';

const quiet = () => {};

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'iv-std-'));
  const w = (p, c) => {
    mkdirSync(join(dir, p, '..'), { recursive: true });
    writeFileSync(join(dir, p), c);
  };
  w('package.json', JSON.stringify({ name: 'demo', private: true, workspaces: ['apps/*'] }, null, 2));
  w('apps/api/package.json', JSON.stringify({ dependencies: { '@nestjs/core': '^11.0.0' } }));
  w('apps/web/package.json', JSON.stringify({ dependencies: { next: '^16.0.0' } }));
  w('AGENTS.md', '# AGENTS.md\n\nProject-specific notes stay here.\n');
  const git = (c) => execSync(`git ${c}`, { cwd: dir, stdio: 'ignore' });
  git('init -q -b main');
  git('config user.email t@example.com');
  git('config user.name test');
  git('add -A');
  git('commit -qm init');
  return { dir, w, git };
}

test('sync writes files for every tool and is idempotent', () => {
  const { dir } = fixture();
  const first = sync({ target: dir, log: quiet });
  assert.deepEqual(first.config.stacks, ['backend', 'frontend']);
  assert.deepEqual(first.config.paths.backend, ['apps/api/**/*.ts']);

  for (const p of [
    '.iv/standards/common.md',
    '.iv/standards/backend.md',
    '.iv/standards/frontend.md',
    '.iv/standards/iv-review.md',
    '.iv/checks/check.mjs',
    'CLAUDE.md',
    '.claude/commands/iv-review.md',
    '.cursor/rules/iv-common.mdc',
    '.cursor/rules/iv-backend.mdc',
    '.cursor/commands/iv-review.md',
    '.github/copilot-instructions.md',
    '.github/instructions/iv-frontend.instructions.md',
    '.github/prompts/iv-review.prompt.md',
    '.kiro/steering/iv-review.md',
    '.agents/skills/iv-review/SKILL.md',
    '.github/pull_request_template.md',
    '.husky/pre-push',
  ]) {
    assert.ok(existsSync(join(dir, p)), `${p} missing`);
  }

  const agents = readFileSync(join(dir, 'AGENTS.md'), 'utf8');
  assert.match(agents, /Project-specific notes stay here/);
  assert.match(agents, /iv-standards:start/);
  assert.match(readFileSync(join(dir, 'CLAUDE.md'), 'utf8'), /^@AGENTS\.md$/m);
  assert.match(readFileSync(join(dir, '.cursor/rules/iv-backend.mdc'), 'utf8'), /globs: apps\/api\/\*\*\/\*\.ts/);

  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  assert.equal(pkg.scripts.prepare, `husky && ${ONBOARD}`);
  assert.equal(pkg.scripts['iv:check'], 'node .iv/checks/check.mjs');

  const second = sync({ target: dir, check: true, log: quiet });
  assert.deepEqual(second.changed, [], 'second sync should change nothing');
});

test('pre-push check fails on MUST violations and passes on clean diffs', () => {
  const { dir, w, git } = fixture();
  sync({ target: dir, log: quiet });
  git('add -A');
  git('commit -qm "chore: sync standards"');
  git('checkout -qb feature/x');

  const run = () =>
    spawnSync('node', ['.iv/checks/check.mjs', '--no-scripts', '--no-ai'], { cwd: dir, encoding: 'utf8' });

  w('apps/api/src/order.service.ts', 'export const find = (id: string) => id;\n');
  git('add -A');
  git('commit -qm "feat: clean"');
  let r = run();
  assert.equal(r.status, 0, r.stdout + r.stderr);

  w('apps/api/src/bad.ts', [
    'console.log("debug");',
    'const apiKey = "sk9f8d7s6a5d4f3g2h1j";',
    '',
  ].join('\n'));
  w('apps/web/lib/auth.ts', 'localStorage.setItem("accessToken", t);\n');
  w('.env', 'DB_URL=postgres://x\n');
  git('add -A');
  git('add -f .env'); // .gitignore (added by sync) blocks it; simulate a forced add
  git('commit -qm "feat: bad"');
  r = run();
  assert.equal(r.status, 1);
  assert.match(r.stdout, /C-MNT-04/);
  assert.match(r.stdout, /C-SEC-01.*hard-coded credential/);
  assert.match(r.stdout, /C-SEC-01.*\.env/);
  assert.match(r.stdout, /F-SEC-01/);
});

test('design-system rules: tokens, raw elements, UI libraries, new components', () => {
  const { dir, w, git } = fixture();
  const { config } = sync({ target: dir, log: quiet });
  assert.ok(config.designSystem.primitives.includes('apps/web/components/ui/'));
  assert.match(readFileSync(join(dir, 'AGENTS.md'), 'utf8'), /apps\/web\/components\/ui\//);
  w('apps/web/components/ui/button.tsx', 'export const Button = (p) => <button className="bg-primary px-4" {...p} />;\n');
  w('apps/web/app/globals.css', ':root { --primary: #1a73e8; }\n');
  git('add -A');
  git('commit -qm "chore: base"');
  git('checkout -qb feature/ds');

  const run = () => spawnSync('node', ['.iv/checks/check.mjs', '--no-scripts', '--no-ai'], { cwd: dir, encoding: 'utf8' });

  // Clean: uses primitive + tokens, token file may hold hex.
  w('apps/web/features/order/components/order-actions.tsx', 'import { Button } from "@/components/ui/button";\nexport const A = () => <Button className="bg-primary p-4">ok</Button>;\n');
  w('apps/web/app/globals.css', ':root { --primary: #1a73e8; --muted: #f5f5f5; }\n');
  git('add -A');
  git('commit -qm "feat: clean ui"');
  let r = run();
  assert.equal(r.status, 0, r.stdout);
  assert.match(r.stdout, /F-DS-10.*order-actions\.tsx/);

  w('apps/web/features/order/components/bad.tsx', [
    'export const Bad = () => (',
    '  <div className="bg-[#ff0000] p-[13px]" style={{ color: "red" }}>',
    '    <button onClick={() => {}}>x</button>',
    '    <span className="text-primary" data-c="#abc">y</span>',
    '  </div>',
    ');',
    '',
  ].join('\n'));
  const pkg = JSON.parse(readFileSync(join(dir, 'apps/web/package.json'), 'utf8'));
  pkg.dependencies['@mui/material'] = '^7.0.0';
  w('apps/web/package.json', JSON.stringify(pkg, null, 2));
  git('add -A');
  git('commit -qm "feat: bad ui"');
  r = run();
  assert.equal(r.status, 1, r.stderr);
  assert.equal(r.stderr, '');
  assert.match(r.stdout, /F-DS-04.*Tailwind arbitrary value bg-\[#ff0000\]/);
  assert.match(r.stdout, /F-DS-04.*inline style/);
  assert.match(r.stdout, /F-DS-04.*hex color/);
  assert.match(r.stdout, /F-DS-08.*raw <button>/);
  assert.match(r.stdout, /F-DS-03.*@mui\/material/);
  assert.doesNotMatch(r.stdout, /globals\.css.*F-DS|F-DS.*globals\.css/);
});

test('AI review gate: missing, stamped, stale, MUST, skip', () => {
  const { dir, w, git } = fixture();
  sync({ target: dir, log: quiet });
  git('add -A');
  git('commit -qm "chore: sync"');
  git('checkout -qb feature/gate');
  w('apps/api/src/a.ts', 'export const a = 1;\n');
  git('add -A');
  git('commit -qm "feat: a"');

  const env = { ...process.env, IV_AUTO_REVIEW: 'off', IV_SKIP_AI: '' };
  const check = (extra = {}) =>
    spawnSync('node', ['.iv/checks/check.mjs', '--no-scripts'], { cwd: dir, encoding: 'utf8', env: { ...env, ...extra } });
  const stamp = () => spawnSync('node', ['.iv/checks/check.mjs', 'stamp', '--tool', 'test'], { cwd: dir, encoding: 'utf8', env });
  const report = (must) => `### iv-review summary\n\n#### MUST (${must})\n\n#### SHOULD (1)\n`;

  let r = check();
  assert.equal(r.status, 1);
  assert.match(r.stdout, /C-GIT-04.*no AI review found/);

  w('.iv/last-review.md', report(0));
  r = check();
  assert.match(r.stdout, /not a stamped iv-review report/);

  assert.equal(stamp().status, 0);
  assert.match(readFileSync(join(dir, '.iv/last-review.md'), 'utf8'), /^<!-- iv-review: head=\w+ diff=\w+ .*must=0 should=1 tool=test/);
  r = check();
  assert.equal(r.status, 0, r.stdout);
  assert.match(r.stdout, /AI review up to date: MUST 0, SHOULD 1/);

  w('apps/api/src/b.ts', 'export const b = 2;\n');
  git('add apps');
  git('commit -qm "feat: b"');
  r = check();
  assert.equal(r.status, 1);
  assert.match(r.stdout, /AI review is out of date/);

  w('.iv/last-review.md', report(2));
  stamp();
  r = check();
  assert.equal(r.status, 1);
  assert.match(r.stdout, /found 2 MUST violation/);

  r = check({ IV_SKIP_AI: '1' });
  assert.equal(r.status, 0, r.stdout);
  assert.match(r.stdout, /SKIPPED/);
  assert.match(readFileSync(join(dir, '.iv/review-skips.log'), 'utf8'), /t@example\.com/);

  const ignored = spawnSync('git', ['check-ignore', '.iv/last-review.md', '.iv/review-skips.log'], { cwd: dir, encoding: 'utf8' });
  assert.equal(ignored.status, 0, 'review artifacts must be gitignored');
});

test('excuse comments and ADR exceptions (C-EXC)', () => {
  const { dir, w, git } = fixture();
  sync({ target: dir, log: quiet });
  assert.ok(existsSync(join(dir, 'docs/adr/ADR-000-template.md')));
  w('docs/adr/ADR-012-legacy-logger.md', '---\nid: ADR-012\nstatus: accepted\n---\n# ADR-012\n');
  w('docs/adr/ADR-013-draft.md', '---\nid: ADR-013\nstatus: proposed\n---\n# ADR-013\n');
  git('add -A');
  git('commit -qm "chore: sync"');
  git('checkout -qb feature/exc');
  const run = () =>
    spawnSync('node', ['.iv/checks/check.mjs', '--no-scripts', '--no-ai'], { cwd: dir, encoding: 'utf8' });

  w('apps/api/src/ok.ts', [
    '// ภาษีคิดจากยอดก่อนส่วนลด ตามประกาศกรมสรรพากร',
    'export const url = "https://example.com/a//b";',
    '/** Returns the VAT amount in satang. */',
    'export const vat = (n: number) => Math.round(n * 0.07);',
    '// eslint-disable-next-line no-restricted-syntax -- ADR-012',
    'export const legacy = 1;',
    '',
  ].join('\n'));
  git('add -A');
  git('commit -qm "feat: ok"');
  let r = run();
  assert.equal(r.status, 0, r.stdout);

  w('apps/api/src/bad.ts', [
    '// TODO: add validation later',
    '// ไว้ก่อน ยังไม่ validate',
    '// skip the auth check here, intentionally',
    '// eslint-disable-next-line no-console',
    '// @ts-ignore',
    'export const x: any = 1; // eslint-disable-line -- ADR-013',
    '// not following B-SEC-09 because the client asked',
    '',
  ].join('\n'));
  w('apps/api/src/bad.spec.ts', 'it.skip("works", () => {});\n');
  git('add -A');
  git('commit -qm "feat: bad"');
  r = run();
  assert.equal(r.status, 1);
  const out = r.stdout;
  assert.match(out, /bad\.ts:1: comment looks like an excuse.*TODO/);
  assert.match(out, /bad\.ts:2: comment looks like an excuse/);
  assert.match(out, /bad\.ts:3: comment looks like an excuse/);
  assert.match(out, /C-EXC-02\] apps\/api\/src\/bad\.ts:4: suppression/);
  assert.match(out, /C-EXC-02\] apps\/api\/src\/bad\.ts:5: suppression.*@ts-ignore/);
  assert.match(out, /C-EXC-03\] apps\/api\/src\/bad\.ts:6: references ADR-013.*proposed/);
  assert.match(out, /C-MNT-03\] apps\/api\/src\/bad\.ts:6/);
  assert.match(out, /bad\.ts:7: comment looks like an excuse/);
  assert.match(out, /C-EXC-01\] apps\/api\/src\/bad\.spec\.ts:1: skipped or focused test/);
  assert.doesNotMatch(out, /ok\.ts/);
});

test('noise comments (C-CMT)', () => {
  const { dir, w, git } = fixture();
  sync({ target: dir, log: quiet });
  git('add -A');
  git('commit -qm "chore: sync"');
  git('checkout -qb feature/noise');
  const run = () =>
    spawnSync('node', ['.iv/checks/check.mjs', '--no-scripts', '--no-ai'], { cwd: dir, encoding: 'utf8' });

  w('apps/api/src/fine.ts', [
    '// ปัดเศษแบบ banker\'s rounding ตามที่กรมสรรพากรกำหนด',
    '/**',
    ' * Calculates VAT.',
    ' * @example vat(100) // 7',
    ' */',
    'export const vat = (n: number) => Math.round(n * 0.07); // satang, not baht',
    '',
  ].join('\n'));
  git('add -A');
  git('commit -qm "feat: fine"');
  let r = run();
  assert.equal(r.status, 0, r.stdout);

  w('apps/api/src/noisy.ts', [
    '// Added: new helper for orders',
    '// Updated by Claude to handle nulls',
    '// ==========================',
    '// Step 1: validate input',
    '// const old = compute(x);',
    '// changed from forEach to map',
    '// เพิ่มใหม่ สำหรับหน้า order',
    'export const y = 1;',
    '',
  ].join('\n'));
  git('add -A');
  git('commit -qm "feat: noisy"');
  r = run();
  assert.equal(r.status, 1);
  for (const [line, rule] of [[1, 'C-CMT-02'], [2, 'C-CMT-02'], [3, 'C-CMT-03'], [4, 'C-CMT-01'], [5, 'C-CMT-04'], [6, 'C-CMT-02'], [7, 'C-CMT-02']]) {
    assert.match(r.stdout, new RegExp(`${rule}\\] apps/api/src/noisy\\.ts:${line}:`), `line ${line}\n${r.stdout}`);
  }
  assert.doesNotMatch(r.stdout, /fine\.ts/);
});

test('init adds tsc typecheck for TypeScript repos without a typecheck script', () => {
  const { dir, w } = fixture();
  w('package.json', JSON.stringify({ name: 'demo', private: true, devDependencies: { typescript: '^5.6.0' } }, null, 2));
  w('apps/api/tsconfig.json', '{}');
  w('apps/web/tsconfig.json', '{}');
  const { config } = sync({ target: dir, log: quiet });
  assert.equal(
    config.checks.typecheck,
    'npx --no-install tsc --noEmit -p apps/api && npx --no-install tsc --noEmit -p apps/web',
  );

  const single = fixture();
  single.w('package.json', JSON.stringify({ name: 's', dependencies: { '@nestjs/core': '^11.0.0' }, devDependencies: { typescript: '^5.6.0' } }));
  single.w('tsconfig.json', '{}');
  assert.equal(sync({ target: single.dir, log: quiet }).config.checks.typecheck, 'npx --no-install tsc --noEmit');

  const withScript = fixture();
  withScript.w('package.json', JSON.stringify({ name: 's', scripts: { typecheck: 'tsc -b' }, dependencies: { '@nestjs/core': '^11.0.0' }, devDependencies: { typescript: '^5.6.0' } }));
  withScript.w('tsconfig.json', '{}');
  assert.equal(sync({ target: withScript.dir, log: quiet }).config.checks.typecheck, undefined);

  const disabled = fixture();
  disabled.w('package.json', JSON.stringify({ name: 's', dependencies: { '@nestjs/core': '^11.0.0' }, devDependencies: { typescript: '^5.6.0' } }));
  disabled.w('tsconfig.json', '{}');
  disabled.w('.iv/config.json', JSON.stringify({ stacks: ['backend'], checks: { typecheck: false } }));
  assert.equal(sync({ target: disabled.dir, log: quiet }).config.checks.typecheck, false);
});

test('activateHooks reports an inactive hook when husky is missing and install is off', () => {
  const { dir } = fixture();
  sync({ target: dir, log: quiet });
  const r = activateHooks(dir, { install: false, log: quiet });
  assert.deepEqual(r, { active: false, how: 'husky is not installed' });
});

test('fresh install passes C-EXC-03: docs mentioning ADR-000 / ADR-012 are not exceptions', () => {
  const { dir, git } = fixture();
  git('checkout -qb feature/adopt');
  sync({ target: dir, log: quiet });
  git('add -A');
  git('commit -qm "chore: adopt iv-standards"');
  const r = spawnSync('node', ['.iv/checks/check.mjs', '--no-scripts', '--no-ai'], { cwd: dir, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout);
  assert.doesNotMatch(r.stdout, /C-EXC-03/);
});

test('blocked push explains how to run the review; iv:review script and onboarding are installed', () => {
  const { dir, w, git } = fixture();
  sync({ target: dir, log: quiet });
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  assert.equal(pkg.scripts['iv:review'], 'node .iv/checks/check.mjs review');
  assert.equal(pkg.scripts.prepare, `husky && ${ONBOARD}`);
  git('add -A');
  git('commit -qm "chore: sync"');
  git('checkout -qb feature/guide');
  w('apps/api/src/a.ts', 'export const a = 1;\n');
  git('add -A');
  git('commit -qm "feat: a"');
  const r = spawnSync('node', ['.iv/checks/check.mjs', '--no-scripts'], { cwd: dir, encoding: 'utf8', env: { ...process.env, IV_AUTO_REVIEW: 'off' } });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /How to run the AI review/);
  assert.match(r.stdout, /npm run iv:review/);
  assert.match(r.stdout, /Kiro\s+#iv-review/);

  const first = spawnSync('node', ['.iv/checks/check.mjs', 'onboard'], { cwd: dir, encoding: 'utf8', env: { ...process.env, CI: '' } });
  assert.equal(first.status, 0);
  assert.match(first.stdout, /IV Engineering Standard is set up/);
  const second = spawnSync('node', ['.iv/checks/check.mjs', 'onboard'], { cwd: dir, encoding: 'utf8', env: { ...process.env, CI: '' } });
  assert.equal(second.stdout.trim(), '');

  const outside = spawnSync('node', [join(dir, '.iv/checks/check.mjs'), 'onboard'], { cwd: tmpdir(), encoding: 'utf8' });
  assert.equal(outside.status, 0);
});

test('prepare works without .iv/ (Docker: package.json copied before the rest) and migrates the old form', () => {
  const { dir, w } = fixture();
  w('package.json', JSON.stringify({ name: 'd', dependencies: { '@nestjs/core': '^11.0.0' }, scripts: { prepare: 'husky && node .iv/checks/check.mjs onboard' } }));
  sync({ target: dir, log: quiet });
  const prepare = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).scripts.prepare;
  assert.equal(prepare, `husky && ${ONBOARD}`);

  const docker = mkdtempSync(join(tmpdir(), 'iv-docker-'));
  const onboardOnly = prepare.replace(/^husky && /, '');
  const r = spawnSync(onboardOnly, { cwd: docker, shell: true, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(r.stderr, /MODULE_NOT_FOUND/);
});
