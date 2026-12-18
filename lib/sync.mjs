// iv-standards sync — writes the IV Engineering Standard and per-tool AI files into a project repo.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync, chmodSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PKG_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const VERSION = JSON.parse(readFileSync(join(PKG_ROOT, 'package.json'), 'utf8')).version;
const BLOCK_START = '<!-- iv-standards:start (managed by `iv-standards sync`, do not edit inside) -->';
const BLOCK_END = '<!-- iv-standards:end -->';
const OWNED_HEADER = `<!-- Managed by iv-standards v${VERSION}. Do not edit; run \`npx github:Toptaab/iv-engineering-standards\` to update. -->`;
const STACKS = ['backend', 'frontend'];

const src = (p) => readFileSync(join(PKG_ROOT, p), 'utf8');

/**
 * @param {object} opts
 * @param {string} opts.target  project repo root
 * @param {string[]} [opts.stacks]  override detected stacks
 * @param {string} [opts.base]  base branch
 * @param {boolean} [opts.check]  only report drift, exit code 1 if out of date
 * @param {boolean} [opts.dryRun]
 * @param {(msg: string) => void} [opts.log]
 * @returns {{ changed: string[], notes: string[] }}
 */
export function sync(opts) {
  const target = opts.target;
  const log = opts.log ?? console.log;
  if (!existsSync(join(target, 'package.json'))) {
    throw new Error(`${target} has no package.json — run this in the project repo root`);
  }

  const config = loadOrCreateConfig(target, opts);
  const files = plan(config);
  const changed = [];
  const notes = [];

  for (const f of files) {
    const full = join(target, f.path);
    const before = existsSync(full) ? readFileSync(full, 'utf8') : null;
    let after;
    if (f.mode === 'owned') after = f.content;
    else if (f.mode === 'block') after = upsertBlock(before, f.content, f.prefixWhenNew);
    else if (f.mode === 'create') after = before ?? f.content;
    else if (f.mode === 'line') after = ensureLine(before, f.content, f.prefixWhenNew);
    else if (f.mode === 'json') after = f.transform(before);

    if (f.mode === 'create' && before !== null && f.mustContain && !before.includes(f.mustContain)) {
      notes.push(`${f.path} exists but has no "${f.mustContain}" section — add it by hand (see templates/pull_request_template.md)`);
    }
    if (after === before) continue;
    changed.push(f.path);
    if (opts.check || opts.dryRun) continue;
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, after);
    if (f.executable) chmodSync(full, 0o755);
  }

  if (!opts.check) {
    for (const p of changed) log(`  ${opts.dryRun ? 'would write' : 'wrote'} ${p}`);
  }
  return { changed, notes, config };
}

function plan(config) {
  const stacks = config.stacks;
  const files = [];
  const owned = (path, content, extra = {}) => files.push({ path, content, mode: 'owned', ...extra });

  // 1. The standard itself, vendored so every tool can read it offline.
  owned('.iv/VERSION', `${VERSION}\n`);
  owned('.iv/standards/common.md', withHeader(src('nfr/common.md')));
  for (const s of STACKS) {
    if (stacks.includes(s)) owned(`.iv/standards/${s}.md`, withHeader(src(`nfr/${s}.md`)));
  }
  owned('.iv/standards/iv-review.md', withHeader(src('prompts/iv-review.md')));
  owned('.iv/checks/check.mjs', src('checks/check.mjs'), { executable: true });

  // 2. Shared agent instructions (Codex, Cursor, Copilot, Kiro read AGENTS.md natively).
  const agents = renderAgents(config);
  files.push({ path: 'AGENTS.md', content: agents, mode: 'block', prefixWhenNew: '# AGENTS.md\n\n' });

  // 3. Claude Code: CLAUDE.md imports AGENTS.md; /iv-review command.
  files.push({ path: 'CLAUDE.md', content: '@AGENTS.md', mode: 'block', prefixWhenNew: '# CLAUDE.md\n\n' });
  owned(
    '.claude/commands/iv-review.md',
    [
      '---',
      'description: Review this branch against the IV Engineering Standard (MUST/SHOULD report)',
      'allowed-tools: Bash(git diff:*), Bash(git fetch:*), Bash(git log:*), Bash(git status:*), Bash(git merge-base:*), Bash(node .iv/checks/check.mjs stamp:*), Read, Grep, Glob, Write(.iv/last-review.md)',
      '---',
      '',
      'Follow the instructions in @.iv/standards/iv-review.md exactly. Config: @.iv/config.json',
      '',
      'Extra focus from the user (may be empty): $ARGUMENTS',
      '',
    ].join('\n'),
  );

  // 4. Cursor: rules scoped by stack + /iv-review command.
  owned(
    '.cursor/rules/iv-common.mdc',
    mdc({ description: 'IV Engineering Standard — common rules', alwaysApply: true }, [
      'Follow every MUST rule in @.iv/standards/common.md. See AGENTS.md for how to apply the standard.',
    ]),
  );
  for (const s of stacks) {
    owned(
      `.cursor/rules/iv-${s}.mdc`,
      mdc({ description: `IV Engineering Standard — ${s} rules`, globs: globsFor(config, s), alwaysApply: false }, [
        `When editing these files, follow every MUST rule in @.iv/standards/${s}.md.`,
      ]),
    );
  }
  owned('.cursor/commands/iv-review.md', `# iv-review\n\nRead \`.iv/config.json\` and follow \`.iv/standards/iv-review.md\` exactly. Output only its report.\n`);

  // 5. GitHub Copilot: repo instructions, path instructions, prompt file.
  files.push({
    path: '.github/copilot-instructions.md',
    content: agents,
    mode: 'block',
    prefixWhenNew: '# Copilot instructions\n\n',
  });
  for (const s of stacks) {
    owned(
      `.github/instructions/iv-${s}.instructions.md`,
      [
        '---',
        `applyTo: "${globsFor(config, s).join(',')}"`,
        '---',
        OWNED_HEADER,
        '',
        `Follow every MUST rule in [the IV ${s} standard](../../.iv/standards/${s}.md) and [the common standard](../../.iv/standards/common.md) when writing or reviewing these files.`,
        '',
      ].join('\n'),
    );
  }
  owned(
    '.github/prompts/iv-review.prompt.md',
    [
      '---',
      'description: Review this branch against the IV Engineering Standard (MUST/SHOULD report)',
      '---',
      OWNED_HEADER,
      '',
      'Follow the instructions in [iv-review](../../.iv/standards/iv-review.md) exactly. The repo config is in [config](../../.iv/config.json).',
      '',
    ].join('\n'),
  );

  // 6. Kiro: AGENTS.md is always included; add stack steering by file match + manual #iv-review.
  for (const s of stacks) {
    owned(
      `.kiro/steering/iv-${s}.md`,
      [
        '---',
        'inclusion: fileMatch',
        `fileMatchPattern: "${kiroPattern(globsFor(config, s))}"`,
        '---',
        OWNED_HEADER,
        '',
        `Follow every MUST rule in the IV ${s} standard when editing these files:`,
        '',
        `#[[file:.iv/standards/${s}.md]]`,
        '',
      ].join('\n'),
    );
  }
  owned(
    '.kiro/steering/iv-review.md',
    [
      '---',
      'inclusion: manual',
      '---',
      OWNED_HEADER,
      '',
      'When this steering file is referenced (#iv-review), review the current branch by following these instructions exactly:',
      '',
      '#[[file:.iv/standards/iv-review.md]]',
      '',
    ].join('\n'),
  );

  // 7. Codex: AGENTS.md + repo skill.
  owned(
    '.agents/skills/iv-review/SKILL.md',
    [
      '---',
      'name: iv-review',
      'description: Review the current branch against the Inter Vision Engineering Standard and output a MUST/SHOULD violation report for the PR. Use when asked to review, run iv-review, or check the branch before opening a PR.',
      '---',
      OWNED_HEADER,
      '',
      'Read `.iv/config.json`, then follow `.iv/standards/iv-review.md` exactly and output only its report.',
      '',
    ].join('\n'),
  );

  // 8. Enforcement: PR template, husky pre-push, package.json scripts.
  files.push({
    path: '.github/pull_request_template.md',
    content: src('templates/pull_request_template.md'),
    mode: 'create',
    mustContain: 'AI review summary',
  });
  const adrDir = (config.adrDir ?? 'docs/adr').replace(/\/$/, '');
  files.push({ path: `${adrDir}/README.md`, content: src('templates/adr/README.md'), mode: 'create' });
  files.push({ path: `${adrDir}/ADR-000-template.md`, content: src('templates/adr/ADR-000-template.md'), mode: 'create' });
  files.push({ path: '.husky/pre-push', content: 'node .iv/checks/check.mjs', mode: 'line', executable: true });
  files.push({ path: 'package.json', mode: 'json', transform: patchPackageJson });
  files.push({ path: '.gitignore', content: '.env', mode: 'line', prefixWhenNew: '' });
  files.push({ path: '.gitignore', content: '.iv/last-review.md', mode: 'line', prefixWhenNew: '' });
  files.push({ path: '.gitignore', content: '.iv/review-skips.log', mode: 'line', prefixWhenNew: '' });

  return files;
}

// ---------------------------------------------------------------- config

function loadOrCreateConfig(target, opts) {
  const p = join(target, '.iv/config.json');
  let config;
  if (existsSync(p)) {
    config = JSON.parse(readFileSync(p, 'utf8'));
  } else {
    const detected = detectStacks(target);
    config = {
      stacks: detected.stacks,
      baseBranch: 'main',
      maxDiffLines: 400,
      paths: detected.paths,
      checks: {},
      ignore: [],
    };
  }
  if (opts.stacks?.length) config.stacks = opts.stacks;
  if (opts.base) config.baseBranch = opts.base;
  for (const s of config.stacks) {
    if (!STACKS.includes(s)) throw new Error(`unknown stack "${s}" (use: ${STACKS.join(', ')})`);
    config.paths ??= {};
    config.paths[s] ??= ['**/*.{ts,tsx}'];
  }
  config.checks ??= {};
  if (config.checks.typecheck === undefined) {
    const cmd = defaultTypecheck(target);
    if (cmd) config.checks.typecheck = cmd;
  }
  if (config.stacks.includes('frontend') && !config.designSystem) {
    config.designSystem = defaultDesignSystem(target, globsFor(config, 'frontend'));
  }
  if (!config.stacks.length) {
    throw new Error('could not detect NestJS or Next.js — pass --stack backend,frontend');
  }
  // config.json is project-owned after creation, so write it through the normal path only when new or overridden.
  const json = `${JSON.stringify(config, null, 2)}\n`;
  if (!opts.check && !opts.dryRun) {
    const current = existsSync(p) ? readFileSync(p, 'utf8') : null;
    if (current !== json) {
      mkdirSync(dirname(p), { recursive: true });
      writeFileSync(p, json);
    }
  }
  return config;
}

function packageDirs(target) {
  const dirs = ['.'];
  for (const parent of ['apps', 'packages', 'services']) {
    const dir = join(target, parent);
    if (!existsSync(dir)) continue;
    for (const d of readdirSync(dir, { withFileTypes: true })) {
      if (d.isDirectory() && existsSync(join(dir, d.name, 'package.json'))) dirs.push(`${parent}/${d.name}`);
    }
  }
  return dirs;
}

/** tsc --noEmit for TypeScript projects that have no "typecheck" script; null when not needed. */
function defaultTypecheck(target) {
  const readPkg = (d) => {
    try {
      return JSON.parse(readFileSync(join(target, d, 'package.json'), 'utf8'));
    } catch {
      return {};
    }
  };
  const root = readPkg('.');
  if (root.scripts?.typecheck) return null;
  const dirs = packageDirs(target);
  const usesTs = dirs.some((d) => {
    const pkg = readPkg(d);
    return Boolean(pkg.dependencies?.typescript || pkg.devDependencies?.typescript);
  });
  if (!usesTs) return null;
  const tsc = 'npx --no-install tsc --noEmit';
  const sub = dirs.filter((d) => d !== '.' && existsSync(join(target, d, 'tsconfig.json')));
  if (sub.length) return sub.map((d) => `${tsc} -p ${d}`).join(' && ');
  return existsSync(join(target, 'tsconfig.json')) ? tsc : null;
}

/**
 * Activates the husky pre-push hook right away instead of waiting for the next install.
 * Returns { active, how } where how explains what was done or what is missing.
 */
export function activateHooks(target, { install = true, log = console.log } = {}) {
  const git = (args) => spawnSync('git', args, { cwd: target, encoding: 'utf8' });
  if (git(['rev-parse', '--is-inside-work-tree']).status !== 0) return { active: false, how: 'not a git repository' };
  const hooksPath = () => git(['config', '--get', 'core.hooksPath']).stdout.trim();
  if (hooksPath() === '.husky/_' && existsSync(join(target, '.husky/_/pre-push'))) return { active: true, how: 'already active' };

  const hasHusky = () => existsSync(join(target, 'node_modules/husky'));
  if (!hasHusky() && install) {
    const pm = existsSync(join(target, 'pnpm-lock.yaml')) ? 'pnpm' : existsSync(join(target, 'yarn.lock')) ? 'yarn' : existsSync(join(target, 'bun.lockb')) || existsSync(join(target, 'bun.lock')) ? 'bun' : 'npm';
    log(`\n── installing husky (${pm} install) so the pre-push hook works now…`);
    const r = spawnSync(pm, ['install'], { cwd: target, stdio: 'inherit', shell: process.platform === 'win32' });
    if (r.status !== 0) return { active: false, how: `${pm} install failed` };
  }
  if (!hasHusky()) return { active: false, how: 'husky is not installed' };
  const r = spawnSync(process.execPath, [join(target, 'node_modules/husky/bin.js')], { cwd: target, encoding: 'utf8' });
  if (r.status !== 0 || hooksPath() !== '.husky/_') return { active: false, how: `husky setup failed: ${(r.stderr || r.stdout).trim()}` };
  return { active: true, how: 'activated (core.hooksPath = .husky/_)' };
}

function defaultDesignSystem(target, frontendGlobs) {
  const roots = [...new Set(frontendGlobs.map((g) => g.slice(0, g.search(/[*{]/) === -1 ? g.length : g.search(/[*{]/))))];
  const ds = { tokens: [], primitives: [], shared: [] };
  for (const r of roots) {
    for (const base of [r, `${r}src/`]) {
      ds.tokens.push(`${base}app/globals.css`, `${base}styles/`, `${base}tailwind.config`);
      ds.primitives.push(`${base}components/ui/`);
      ds.shared.push(`${base}components/shared/`);
    }
  }
  // Monorepo shared UI package, if present.
  for (const pkgDir of ['packages/ui/', 'packages/design-system/']) {
    if (existsSync(join(target, pkgDir))) {
      ds.primitives.push(pkgDir);
      ds.tokens.push(`${pkgDir}src/styles/`, `${pkgDir}styles/`, `${pkgDir}tokens`);
    }
  }
  return ds;
}

function detectStacks(target) {
  const stacks = new Set();
  const paths = { backend: [], frontend: [] };
  for (const d of packageDirs(target)) {
    const pkg = JSON.parse(readFileSync(join(target, d, 'package.json'), 'utf8'));
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    const prefix = d === '.' ? '' : `${d}/`;
    if (deps['@nestjs/core']) {
      stacks.add('backend');
      paths.backend.push(`${prefix}**/*.ts`);
    }
    if (deps.next) {
      stacks.add('frontend');
      paths.frontend.push(`${prefix}**/*.{ts,tsx}`);
    }
  }
  const result = { stacks: STACKS.filter((s) => stacks.has(s)), paths: {} };
  for (const s of result.stacks) result.paths[s] = paths[s];
  return result;
}

// ---------------------------------------------------------------- renderers

function renderAgents(config) {
  const stackLines = config.stacks
    .map((s) => `- ${s === 'backend' ? 'Backend (NestJS)' : 'Frontend (Next.js)'} rules for \`${globsFor(config, s).join('`, `')}\`: \`.iv/standards/${s}.md\``)
    .join('\n');
  return src('templates/AGENTS.md')
    .replace('{{STACKS}}', config.stacks.join(', '))
    .replace('{{BASE}}', config.baseBranch)
    .replace('{{STACK_LINES}}\n', stackLines ? `${stackLines}\n` : '')
    .replace('{{DS_RULE}}', renderDsRule(config))
    .replace(/\{\{ADR_DIR\}\}/g, (config.adrDir ?? 'docs/adr').replace(/\/$/, ''))
    .trimEnd();
}

function renderDsRule(config) {
  const ds = config.designSystem;
  if (!config.stacks.includes('frontend') || !ds) return '';
  const list = (a) => [].concat(a).map((p) => `\`${p}\``).join(', ');
  return [
    '3a. UI must be built from the project design system (`.iv/standards/frontend.md` §5). Before creating any component, search the primitives',
    `    (${list(ds.primitives)}) and shared components (${list(ds.shared)}) and reuse or extend them with a variant.`,
    `    Create a new component only when nothing fits, and say why. Use design tokens (${list(ds.tokens)}) for every color, spacing,`,
    '    radius, shadow and font value: no hex/rgb literals, no Tailwind arbitrary values like `p-[13px]`, no raw `<button>`/`<input>` outside primitives.',
    '3b. Every action that changes data (create, update, delete, submit, approve, change status, import, send) must open the shared `ConfirmDialog`',
    '    (one confirm step) before calling the API. Name the action and the target in the dialog, use the action verb on the confirm button,',
    '    use the destructive variant for irreversible actions, and keep the dialog open with the error if the call fails (`F-REL-07`).',
    '',
  ].join('\n');
}

function mdc(front, body) {
  const lines = ['---', `description: ${front.description}`];
  if (front.globs) lines.push(`globs: ${front.globs.join(',')}`);
  lines.push(`alwaysApply: ${front.alwaysApply}`, '---', OWNED_HEADER, '', ...body, '');
  return lines.join('\n');
}

function globsFor(config, stack) {
  return [].concat(config.paths?.[stack] ?? ['**/*.{ts,tsx}']);
}

function kiroPattern(globs) {
  return globs.length === 1 ? globs[0] : `{${globs.join(',')}}`;
}

function withHeader(md) {
  // Keep YAML front matter first if present.
  if (md.startsWith('---\n')) {
    const end = md.indexOf('\n---\n', 4);
    return `${md.slice(0, end + 5)}${OWNED_HEADER}\n${md.slice(end + 5)}`;
  }
  return `${OWNED_HEADER}\n\n${md}`;
}

// ---------------------------------------------------------------- merge helpers

export function upsertBlock(existing, content, prefixWhenNew = '') {
  const block = `${BLOCK_START}\n${content.trimEnd()}\n${BLOCK_END}`;
  if (existing === null) return `${prefixWhenNew}${block}\n`;
  const start = existing.indexOf(BLOCK_START);
  const end = existing.indexOf(BLOCK_END);
  if (start >= 0 && end > start) {
    return existing.slice(0, start) + block + existing.slice(end + BLOCK_END.length);
  }
  return `${existing.trimEnd()}\n\n${block}\n`;
}

function ensureLine(existing, line, prefixWhenNew = '') {
  if (existing === null) return `${prefixWhenNew}${line}\n`;
  if (existing.split('\n').some((l) => l.trim() === line)) return existing;
  return `${existing.trimEnd()}\n${line}\n`;
}

// Runs the one-time onboarding note only when .iv/ is present, so installs that copy just
// package.json first (Docker layer caching, CI caches) do not fail with MODULE_NOT_FOUND.
export const ONBOARD =
  `node -e "require('fs').existsSync('.iv/checks/check.mjs')&&require('child_process').spawnSync(process.execPath,['.iv/checks/check.mjs','onboard'],{stdio:'inherit'})"`;
const LEGACY_ONBOARD = / && node \.iv\/checks\/check\.mjs onboard(?=$| )/;

function patchPackageJson(before) {
  const pkg = JSON.parse(before);
  pkg.scripts ??= {};
  const prepare = pkg.scripts.prepare;
  let next = (prepare || 'husky').replace(LEGACY_ONBOARD, '');
  if (!/\bhusky\b/.test(next)) next = `${next} && husky`;
  if (!next.includes(ONBOARD)) next = `${next} && ${ONBOARD}`;
  pkg.scripts.prepare = next;
  pkg.scripts['iv:check'] = 'node .iv/checks/check.mjs';
  pkg.scripts['iv:review'] = 'node .iv/checks/check.mjs review';
  pkg.devDependencies ??= {};
  if (!pkg.devDependencies.husky && !pkg.dependencies?.husky) pkg.devDependencies.husky = '^9.1.7';
  const indent = before.match(/^(\s+)"/m)?.[1] ?? '  ';
  const after = `${JSON.stringify(pkg, null, indent)}\n`;
  return JSON.stringify(JSON.parse(before)) === JSON.stringify(pkg) ? before : after;
}

export { VERSION };
