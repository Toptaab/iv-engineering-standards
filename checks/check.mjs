#!/usr/bin/env node
// IV Engineering Standard — deterministic pre-push checks.
// Managed by `iv-standards sync`. Do not edit in a project repo; change it in iv-engineering-standards.
// Zero dependencies: runs with plain Node >= 18.
//
// Usage: node .iv/checks/check.mjs [--no-scripts] [--no-diff] [--base <branch>]

import { execSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

const root = sh('git rev-parse --show-toplevel').trim();
process.chdir(root);

const config = readJson('.iv/config.json') ?? {};
const base = opt('--base') ?? config.baseBranch ?? 'main';
const maxDiffLines = config.maxDiffLines ?? 400;
const pkg = readJson('package.json') ?? {};
const ds = config.stacks?.includes('frontend') && config.designSystem
  ? {
      tokens: [].concat(config.designSystem.tokens ?? []),
      primitives: [].concat(config.designSystem.primitives ?? []),
      shared: [].concat(config.designSystem.shared ?? []),
    }
  : null;

const failures = [];
const warnings = [];
const fail = (rule, msg) => failures.push(`[${rule}] ${msg}`);
const warn = (rule, msg) => warnings.push(`[${rule}] ${msg}`);

console.log('▶ iv-standards check');

// ---------------------------------------------------------------- 1. scripts
if (!flag('--no-scripts')) {
  const pm = detectPackageManager();
  const scripts = pkg.scripts ?? {};
  const custom = config.checks ?? {};
  const steps = [
    ['lint', 'C-MNT-01', custom.lint ?? (scripts.lint ? `${pm} run lint` : null)],
    ['typecheck', 'C-MNT-02', custom.typecheck ?? (scripts.typecheck ? `${pm} run typecheck` : null)],
    ['test', 'C-TEST-01', custom.test ?? (scripts.test ? `${pm} run test` : null)],
  ];
  for (const [name, rule, cmd] of steps) {
    if (cmd === false) continue; // explicitly disabled in .iv/config.json
    if (!cmd) {
      warn(rule, `no "${name}" script in package.json (or "checks.${name}" in .iv/config.json) — skipped`);
      continue;
    }
    console.log(`\n── ${name}: ${cmd}`);
    const r = spawnSync(cmd, { shell: true, stdio: 'inherit', env: { ...process.env, CI: 'true' } });
    if (r.status !== 0) fail(rule, `${name} failed (${cmd})`);
  }
}

// ---------------------------------------------------------------- 2. diff rules
if (!flag('--no-diff')) {
  const baseRef = resolveBase(base);
  if (!baseRef) {
    warn('C-GIT-05', `base branch "${base}" not found locally or on origin — diff checks skipped`);
  } else {
    const mb = sh(`git merge-base ${baseRef} HEAD`).trim();
    console.log(`\n── diff rules vs ${baseRef} (${mb.slice(0, 7)})`);
    runDiffRules(mb);
  }
}

// ---------------------------------------------------------------- report
console.log('');
for (const w of warnings) console.log(`⚠️  ${w}`);
for (const f of failures) console.log(`❌ ${f}`);
if (failures.length) {
  console.log(`\n✖ iv-standards: ${failures.length} MUST failure(s). Fix them, then push again.`);
  process.exitCode = 1; // not process.exit(): lets piped stdout flush on macOS
} else {
  console.log(`\n✔ iv-standards: passed${warnings.length ? ` with ${warnings.length} warning(s)` : ''}`);
}

// ================================================================ helpers

function runDiffRules(mergeBase) {
  const ignore = [
    /(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?)$/,
    /(^|\/)(dist|build|\.next|coverage|node_modules)\//,
    /^\.iv\//,
    /\.min\.(js|css)$/,
    /\.snap$/,
    ...(config.ignore ?? []).map((p) => new RegExp(p)),
  ];
  const ignored = (f) => ignore.some((re) => re.test(f));

  // 2a. committed env files
  const changed = sh(`git diff --name-only --diff-filter=ACMR ${mergeBase} HEAD`).split('\n').filter(Boolean);
  for (const f of changed) {
    const name = f.split('/').pop();
    if (/^\.env(\..+)?$/.test(name) && !/\.(example|sample|template)$/.test(name)) {
      fail('C-SEC-01', `${f}: env file is committed — remove it and add to .gitignore`);
    }
  }

  // 2b. diff size
  let added = 0;
  let removed = 0;
  for (const line of sh(`git diff --numstat ${mergeBase} HEAD`).split('\n').filter(Boolean)) {
    const [a, r, f] = line.split('\t');
    if (a === '-' || ignored(f)) continue;
    added += Number(a);
    removed += Number(r);
  }
  const total = added + removed;
  console.log(`   ${changed.length} file(s), +${added} / -${removed}`);
  if (total > maxDiffLines) {
    warn('C-GIT-05', `diff is ${total} lines (> ${maxDiffLines}) — split the PR or explain why in the PR description`);
  }

  // 2c. design system: new component files and inventory (F-DS-02, F-DS-10)
  if (ds) {
    const addedFiles = sh(`git diff --name-only --diff-filter=A ${mergeBase} HEAD`).split('\n').filter(Boolean);
    const routeFile = /(^|\/)(page|layout|loading|error|global-error|not-found|template|default|route|middleware)\.[jt]sx?$/;
    const newComponents = addedFiles.filter(
      (f) => /\.[jt]sx$/.test(f) && !ignored(f) && !routeFile.test(f) && !/\.(test|spec|stories)\.[jt]sx$/.test(f),
    );
    const newDs = newComponents.filter((f) => inDir(f, ds.primitives) || inDir(f, ds.shared));
    for (const f of newComponents) {
      warn('F-DS-10', `${f}: new component — confirm nothing in ${[...ds.primitives, ...ds.shared].join(', ')} fits, and explain in the PR "Component ใหม่" section`);
    }
    if (newDs.length && !changed.some((f) => /(^|\/)components\/ui\/README\.md$|\.stories\.[jt]sx$/.test(f))) {
      warn('F-DS-02', `new design-system component(s) ${newDs.join(', ')} — add them to the component inventory (components/ui/README.md or Storybook)`);
    }
  }

  // 2d. line rules on added lines
  const diff = sh(`git diff --unified=0 --no-color --diff-filter=ACMR ${mergeBase} HEAD`);
  let file = null;
  let lineNo = 0;
  for (const raw of diff.split('\n')) {
    if (raw.startsWith('+++ ')) {
      file = raw.startsWith('+++ b/') ? raw.slice(6) : null;
      continue;
    }
    const hunk = raw.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (hunk) {
      lineNo = Number(hunk[1]);
      continue;
    }
    if (!file || ignored(file)) continue;
    if (raw.startsWith('+') && !raw.startsWith('+++')) {
      checkLine(file, lineNo, raw.slice(1));
      lineNo++;
    }
  }
}

function checkLine(file, line, text) {
  const at = `${file}:${line}`;
  const isCode = /\.(m?[jt]sx?|cjs)$/.test(file);
  const isTest = /(\.|\/)(spec|test|e2e-spec)\.[jt]sx?$|(^|\/)(__tests__|test|tests|e2e)\//.test(file);
  const isTooling = /(^|\/)(scripts|tools)\/|\.config\.(m?[jt]s|cjs)$|(^|\/)\.husky\//.test(file);
  const allowed = (tag) => text.includes(`iv-allow ${tag}`);

  // Secrets — any file type
  const secretPatterns = [
    [/AKIA[0-9A-Z]{16}/, 'AWS access key'],
    [/-----BEGIN (RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----/, 'private key'],
    [/\bgh[pousr]_[A-Za-z0-9]{36,}\b/, 'GitHub token'],
    [/\bxox[abpr]-[A-Za-z0-9-]{10,}/, 'Slack token'],
    [/\bsk_live_[A-Za-z0-9]{16,}/, 'Stripe live key'],
    [/\bAIza[0-9A-Za-z_-]{35}\b/, 'Google API key'],
    [
      /\b(password|passwd|secret|api[_-]?key|access[_-]?token|private[_-]?key|client[_-]?secret)\b["']?\s*[:=]\s*["'`](?!\s*$)(?![^"'`]*(\$\{|process\.env|example|changeme|your[-_]|xxx|<))[^"'`\s]{8,}["'`]/i,
      'hard-coded credential',
    ],
  ];
  if (!allowed('secret') && !/\.(example|sample|template)$/.test(file)) {
    for (const [re, label] of secretPatterns) {
      if (re.test(text)) fail('C-SEC-01', `${at}: looks like a ${label} — move it to env`);
    }
  }

  if (ds && !isTest && !allowed('ds')) checkDesignSystemLine(file, at, text);

  if (!isCode) return;

  if (!isTest && !isTooling && !allowed('console') && /\bconsole\.(log|debug)\s*\(/.test(text)) {
    fail('C-MNT-04', `${at}: console.log in production code — use the logger or remove it`);
  }

  const store = text.match(/\b(local|session)Storage\.setItem\(\s*["'`][^"'`]*(token|jwt|session|auth)/i);
  if (store && !allowed('storage')) {
    fail('F-SEC-01', `${at}: token stored in ${store[1]}Storage — use an httpOnly cookie`);
  }

  const pub = text.match(/\bNEXT_PUBLIC_[A-Z0-9_]*(SECRET|PASSWORD|PRIVATE|DATABASE_URL)[A-Z0-9_]*/);
  if (pub && !allowed('public-env')) {
    fail('F-SEC-04', `${at}: ${pub[0]} would be bundled to the browser — keep it server-only`);
  }

  if (!isTest && /(:\s*any\b|\bas any\b|<any>|@ts-ignore)/.test(text) && !/\/\/|\/\*/.test(text.replace(/["'`].*?["'`]/g, ''))) {
    warn('C-MNT-03', `${at}: any / @ts-ignore without a comment explaining why`);
  }

  if (/dangerouslySetInnerHTML/.test(text) && !allowed('html')) {
    warn('F-SEC-08', `${at}: dangerouslySetInnerHTML — sanitize and add "// iv-allow html: <reason>"`);
  }

  if (/synchronize\s*:\s*true/.test(text)) {
    warn('B-REL-09', `${at}: TypeORM synchronize: true — use migrations outside local`);
  }

  if (/\$(queryRawUnsafe|executeRawUnsafe)\s*\(/.test(text) && !allowed('raw-sql')) {
    fail('B-SEC-03', `${at}: unsafe raw SQL — use $queryRaw\`\` with parameters`);
  }
}

function uiLibs() {
  return /"(@mui\/[\w-]+|antd|@chakra-ui\/[\w-]+|@mantine\/[\w-]+|react-bootstrap|bootstrap|semantic-ui-react|primereact|@nextui-org\/[\w-]+|@heroui\/[\w-]+|flowbite-react|@ant-design\/[\w-]+|daisyui)"\s*:/;
}

function checkDesignSystemLine(file, at, text) {
  const isUi = /\.(jsx|tsx|css|scss|sass|less)$/.test(file);
  const isTokenFile = inDir(file, ds.tokens);
  const isPrimitive = inDir(file, ds.primitives);

  // F-DS-03: a second UI library
  if (/(^|\/)package\.json$/.test(file)) {
    const lib = text.match(uiLibs());
    if (lib) fail('F-DS-03', `${at}: adds UI library ${lib[1]} — the project must use one UI library (ADR needed)`);
    return;
  }
  if (!isUi || isTokenFile) return;

  // F-DS-04: hard-coded design values outside token files
  const code = text.replace(/\/\/.*$|\/\*.*?\*\//g, '');
  const isStyle = /\.(css|scss|sass|less)$/.test(file);
  const hex = /(?:^|[\s:'"`(\[,])#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})(?![\w-])/;
  if (hex.test(code) && (isStyle || !/\b(href|id|to)=/.test(code))) {
    fail('F-DS-04', `${at}: hard-coded hex color — use a design token (e.g. bg-primary, var(--primary))`);
  }
  if (/\b(rgba?|hsla?|oklch)\(\s*\d/.test(code)) {
    fail('F-DS-04', `${at}: hard-coded color function — use a design token`);
  }
  const arb = code.match(/\b(bg|text|border(?:-[trblxy])?|ring|outline|fill|stroke|from|via|to|shadow|p[xytrbl]?|m[xytrbl]?|gap(?:-[xy])?|space-[xy]|rounded(?:-[a-z]+)?|leading|tracking|font)-\[[^\]]+\]/);
  if (arb) {
    fail('F-DS-04', `${at}: Tailwind arbitrary value ${arb[0]} — use a token / theme key`);
  }
  if (/style=\{\{[^}]*\b(color|background(?:Color)?|padding\w*|margin\w*|fontSize|fontFamily|borderRadius|boxShadow|gap)\s*:\s*['"`\d]/.test(code)) {
    fail('F-DS-04', `${at}: inline style with a literal design value — use a token or primitive variant`);
  }

  // F-DS-08: raw interactive elements outside primitives
  if (!isPrimitive && /\.[jt]sx$/.test(file)) {
    const raw = code.match(/<(button|input|select|textarea|dialog)\b/);
    if (raw) fail('F-DS-08', `${at}: raw <${raw[1]}> — use the primitive from ${ds.primitives.join(' / ')}`);
  }
}

function inDir(file, dirs) {
  return dirs.some((d) => (d.endsWith('/') ? file.startsWith(d) : file === d || file.startsWith(`${d}/`) || file.startsWith(d)));
}

function resolveBase(b) {
  for (const ref of [`origin/${b}`, b]) {
    if (spawnSync('git', ['rev-parse', '--verify', '--quiet', ref], { stdio: 'ignore' }).status === 0) return ref;
  }
  return null;
}

function detectPackageManager() {
  if (existsSync('pnpm-lock.yaml')) return 'pnpm';
  if (existsSync('yarn.lock')) return 'yarn';
  if (existsSync('bun.lockb') || existsSync('bun.lock')) return 'bun';
  return 'npm';
}

function readJson(p) {
  const full = join(process.cwd(), p);
  if (!existsSync(full)) return null;
  try {
    return JSON.parse(readFileSync(full, 'utf8'));
  } catch {
    console.error(`⚠️  could not parse ${p}`);
    return null;
  }
}

function sh(cmd) {
  return execSync(cmd, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
}
