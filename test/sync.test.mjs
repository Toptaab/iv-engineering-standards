import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sync } from '../lib/sync.mjs';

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
  assert.equal(pkg.scripts.prepare, 'husky');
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
    spawnSync('node', ['.iv/checks/check.mjs', '--no-scripts'], { cwd: dir, encoding: 'utf8' });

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
