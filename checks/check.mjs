#!/usr/bin/env node
// IV Engineering Standard — deterministic pre-push checks.
// Managed by `iv-standards sync`. Do not edit in a project repo; change it in iv-engineering-standards.
// Zero dependencies: runs with plain Node >= 18.
//
// Usage:
//   node .iv/checks/check.mjs [--no-scripts] [--no-diff] [--no-ai] [--base <branch>]   pre-push checks
//   node .iv/checks/check.mjs stamp [--tool <name>]   stamp .iv/last-review.md after an AI review
//   node .iv/checks/check.mjs review [--force]        run iv-review headless via claude / codex CLI
//   node .iv/checks/check.mjs onboard                 one-time how-it-works note (runs from prepare)
//
// Env: IV_SKIP_AI=1 skips the AI review gate (emergency only; logged to .iv/review-skips.log)
//      IV_AUTO_REVIEW=claude|codex|off overrides config.review.auto

import { execSync, spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

if (args[0] === 'onboard') {
  try {
    onboard();
  } catch {
    // never break npm install
  }
  process.exit(0);
}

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


function runChecks() {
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

  // ---------------------------------------------------------------- 3. AI review gate
  if (!flag('--no-ai')) aiReviewGate();

  // ---------------------------------------------------------------- report
  console.log('');
  for (const w of warnings) console.log(`⚠️  ${w}`);
  for (const f of failures) console.log(`❌ ${f}`);
  if (failures.length) {
    console.log(`\n✖ iv-standards: ${failures.length} MUST failure(s). Fix them, then push again.`);
    if (showGuide) console.log(reviewGuide());
    process.exitCode = 1; // not process.exit(): lets piped stdout flush on macOS
  } else {
    console.log(`\n✔ iv-standards: passed${warnings.length ? ` with ${warnings.length} warning(s)` : ''}`);
  }
}

// ================================================================ AI review gate

const REVIEW_FILE = '.iv/last-review.md';
const STAMP_RE = /<!-- iv-review: (.+?) -->/;

/** Hash of the committed diff vs base, excluding the review file itself. Same function for stamp and gate. */
function reviewTarget() {
  const baseRef = resolveBase(base);
  if (!baseRef) return null;
  const mb = sh(`git merge-base ${baseRef} HEAD`).trim();
  const diff = sh(`git diff --no-color --no-ext-diff ${mb} HEAD -- . ":(exclude)${REVIEW_FILE}"`);
  return {
    baseRef,
    head: sh('git rev-parse HEAD').trim(),
    empty: diff.trim() === '',
    diffHash: createHash('sha256').update(diff).digest('hex').slice(0, 16),
  };
}

function parseCounts(report) {
  const must = report.match(/^#{2,4}\s*MUST\s*\((\d+)\)/m);
  const should = report.match(/^#{2,4}\s*SHOULD\s*\((\d+)\)/m);
  if (!must) return null;
  return { must: Number(must[1]), should: should ? Number(should[1]) : 0 };
}

function readStamp() {
  if (!existsSync(REVIEW_FILE)) return null;
  const text = readFileSync(REVIEW_FILE, 'utf8');
  const m = text.match(STAMP_RE);
  if (!m) return { text, stamp: null };
  const stamp = Object.fromEntries(m[1].split(' ').map((kv) => kv.split('=')));
  return { text, stamp };
}

function stampReview(tool) {
  if (!existsSync(REVIEW_FILE)) {
    console.error(`✖ ${REVIEW_FILE} not found — save the iv-review report there first`);
    process.exitCode = 1;
    return;
  }
  const t = reviewTarget();
  if (!t) {
    console.error(`✖ base branch "${base}" not found — cannot stamp the review`);
    process.exitCode = 1;
    return;
  }
  const dirty = sh('git status --porcelain').split('\n').filter((l) => l && !l.endsWith(REVIEW_FILE));
  const report = readFileSync(REVIEW_FILE, 'utf8').replace(STAMP_RE, '').replace(/^\s+/, '');
  const counts = parseCounts(report);
  if (!counts) {
    console.error(`✖ ${REVIEW_FILE} has no "#### MUST (<n>)" heading — it is not an iv-review report`);
    process.exitCode = 1;
    return;
  }
  const line = `<!-- iv-review: head=${t.head} diff=${t.diffHash} base=${t.baseRef} must=${counts.must} should=${counts.should} tool=${tool} at=${new Date().toISOString()} -->`;
  writeFileSync(REVIEW_FILE, `${line}\n${report}`);
  console.log(`✔ stamped ${REVIEW_FILE}: MUST ${counts.must}, SHOULD ${counts.should}, diff ${t.diffHash} @ ${t.head.slice(0, 7)}`);
  if (dirty.length) {
    console.log(`⚠️  you have uncommitted changes — the review covers committed code only. Commit, then run iv-review again before pushing.`);
  }
  if (counts.must > 0) console.log(`✖ ${counts.must} MUST violation(s): fix them, commit, and run iv-review again. Push stays blocked until MUST = 0.`);
}

function aiReviewGate() {
  const rule = 'C-GIT-04';
  const reviewCfg = config.review ?? {};
  if (reviewCfg.required === false) return;
  if (process.env.IV_SKIP_AI === '1') {
    const t = reviewTarget();
    const who = safe('git config user.email') || 'unknown';
    appendFileSync('.iv/review-skips.log', `${new Date().toISOString()} ${who} head=${t?.head ?? '?'} branch=${safe('git rev-parse --abbrev-ref HEAD')}\n`);
    warn(rule, 'AI review SKIPPED with IV_SKIP_AI=1 — write "SKIPPED: <reason>" in the PR "AI review summary" and run iv-review before merge');
    return;
  }
  const t = reviewTarget();
  if (!t) {
    warn(rule, `base branch "${base}" not found — AI review gate skipped`);
    return;
  }
  if (t.empty) return; // nothing to review (e.g. pushing the base branch itself)

  console.log(`\n── AI review gate (diff ${t.diffHash} @ ${t.head.slice(0, 7)})`);
  let state = reviewState(t);

  if (state.status !== 'ok' && state.status !== 'must' && failures.length === 0) {
    const runner = pickRunner(reviewCfg);
    if (runner) {
      console.log(`   review ${{ missing: 'not found', invalid: 'not stamped', stale: 'out of date' }[state.status]} — running iv-review headless with ${runner.name} (set IV_AUTO_REVIEW=off to disable)…`);
      if (runHeadless(runner, reviewCfg.timeoutSec ?? 600)) state = reviewState(t);
    }
  }

  const how = 'see "How to run the AI review" below';
  if (state.status !== 'ok') showGuide = true;
  if (state.status === 'missing') fail(rule, `no AI review found (${REVIEW_FILE}) — ${how}`);
  else if (state.status === 'invalid') fail(rule, `${REVIEW_FILE} is not a stamped iv-review report — ${how}`);
  else if (state.status === 'stale') fail(rule, `AI review is out of date (reviewed diff ${state.stamp.diff}, now ${t.diffHash}) — ${how}`);
  else if (state.status === 'must') fail(rule, `AI review found ${state.stamp.must} MUST violation(s) — fix them, commit, and ${how}`);
  else {
    console.log(`   ✔ AI review up to date: MUST 0, SHOULD ${state.stamp.should} (${state.stamp.tool}, ${state.stamp.at})`);
    if (Number(state.stamp.should) > 0) warn(rule, `AI review has ${state.stamp.should} SHOULD item(s) — explain skipped ones in the PR`);
  }
}

function reviewState(t) {
  const r = readStamp();
  if (!r) return { status: 'missing' };
  if (!r.stamp || !r.stamp.diff || r.stamp.must === undefined) return { status: 'invalid' };
  if (r.stamp.diff !== t.diffHash) return { status: 'stale', stamp: r.stamp };
  if (Number(r.stamp.must) > 0) return { status: 'must', stamp: r.stamp };
  return { status: 'ok', stamp: r.stamp };
}

function pickRunner(reviewCfg, explicit = false) {
  let pref = process.env.IV_AUTO_REVIEW ?? reviewCfg.auto ?? 'detect';
  if (explicit && (pref === 'off' || pref === false)) pref = 'detect';
  if (pref === 'off' || pref === false) return null;
  const has = (bin) => spawnSync(process.platform === 'win32' ? 'where' : 'which', [bin], { stdio: 'ignore' }).status === 0;
  const runners = {
    claude: { name: 'claude', bin: 'claude' },
    codex: { name: 'codex', bin: 'codex' },
  };
  if (pref !== 'detect') return runners[pref] && has(runners[pref].bin) ? runners[pref] : null;
  return ['claude', 'codex'].map((k) => runners[k]).find((r) => has(r.bin)) ?? null;
}

function runHeadless(runner, timeoutSec) {
  const prompt =
    'Follow .iv/standards/iv-review.md exactly to review the committed diff of this branch. ' +
    'You are running non-interactively from a git pre-push hook: do not write or edit any file and do not run the stamp command. ' +
    'Print only the final report in the required markdown format, nothing else.';
  const dir = mkdtempSync(join(tmpdir(), 'iv-review-'));
  const out = join(dir, 'report.md');
  let r;
  if (runner.name === 'claude') {
    r = spawnSync(
      'claude',
      ['-p', prompt, '--allowedTools', 'Read', 'Grep', 'Glob', 'Bash(git diff:*)', 'Bash(git log:*)', 'Bash(git fetch:*)', 'Bash(git status:*)', 'Bash(git merge-base:*)', 'Bash(ls:*)'],
      { encoding: 'utf8', timeout: timeoutSec * 1000, maxBuffer: 32 * 1024 * 1024, stdio: ['ignore', 'pipe', 'inherit'] },
    );
    if (r.status === 0) writeFileSync(out, r.stdout);
  } else {
    r = spawnSync('codex', ['exec', '--sandbox', 'read-only', '--output-last-message', out, prompt], {
      encoding: 'utf8',
      timeout: timeoutSec * 1000,
      maxBuffer: 32 * 1024 * 1024,
      stdio: ['ignore', 'ignore', 'inherit'],
    });
  }
  if (r.status !== 0 || !existsSync(out)) {
    console.log(`   ⚠️  headless review with ${runner.name} failed (${r.error?.message ?? `exit ${r.status}`})`);
    return false;
  }
  const report = readFileSync(out, 'utf8');
  const start = report.search(/^#{2,4}\s*iv-review summary/m);
  writeFileSync(REVIEW_FILE, start >= 0 ? report.slice(start) : report);
  stampReview(runner.name);
  process.exitCode = undefined;
  console.log(`   report saved to ${REVIEW_FILE} — paste it into the PR "AI review summary"`);
  return true;
}

function safe(cmd) {
  try {
    return sh(cmd).trim();
  } catch {
    return '';
  }
}

// ================================================================ comments & ADR exceptions (C-EXC)

const adrCache = new Map();

/** Finds ADR-NNN references on a line and checks each exists in adrDir with status accepted. */
function adrRefs(at, text) {
  const ids = [...text.matchAll(/\bADR-(\d{3,})\b/g)].map((m) => m[1]);
  if (!ids.length) return { valid: false, ids };
  let valid = true;
  for (const id of ids) {
    const state = adrState(id);
    if (state !== 'accepted') {
      valid = false;
      fail('C-EXC-03', `${at}: references ADR-${id} but ${state === 'missing' ? `no ${adrDir()}/ADR-${id}-*.md exists` : `its status is "${state}", not accepted`}`);
    }
  }
  return { valid, ids };
}

function adrDir() {
  return (config.adrDir ?? 'docs/adr').replace(/\/$/, '');
}

function adrState(id) {
  if (adrCache.has(id)) return adrCache.get(id);
  let state = 'missing';
  const dir = adrDir();
  const ls = safe(`git ls-files -co --exclude-standard -- "${dir}"`).split('\n');
  const file = ls.find((f) => new RegExp(`(^|/)ADR-${id}([-_ ].*)?\\.md$`).test(f));
  if (file && existsSync(file)) {
    const m = readFileSync(file, 'utf8').match(/^\s*\**status\**\s*[:|]\s*\**\s*([A-Za-z-]+)/im);
    state = m ? m[1].toLowerCase() : 'unknown';
  }
  adrCache.set(id, state);
  return state;
}

function stripStrings(text) {
  return text.replace(/(["'`])(?:\\.|(?!\1).)*\1/g, '""');
}

/** Returns the comment part of a source line, or '' (rough: good enough for single added lines). */
function commentOf(text, isStyle) {
  const t = stripStrings(text);
  const block = t.match(/\/\*(.*?)(\*\/|$)/);
  if (block) return block[1];
  if (!isStyle) {
    const line = t.match(/(?:^|[^:])\/\/(.*)$/); // skip "://" in URLs
    if (line) return line[1];
  }
  const cont = t.match(/^\s*\*(?!\/)\s?(.*)$/); // continuation line of a block comment
  return cont ? cont[1] : '';
}

const SUPPRESS = /(?<![\w-])(eslint-disable(?:-next-line|-line)?|@ts-ignore|@ts-expect-error|@ts-nocheck|istanbul ignore|c8 ignore|v8 ignore|biome-ignore|stylelint-disable(?:-next-line|-line)?|NOSONAR|jscpd:ignore)/i;
const EXCUSE = new RegExp(
  [
    String.raw`\b(TODO|FIXME|HACK|XXX)\b`,
    String.raw`\bwork-?around\b`,
    String.raw`\btemporar(y|ily)\b`,
    String.raw`\bfor now\b`,
    String.raw`\bquick (fix|hack)\b`,
    String.raw`\b(intentional(ly)?|deliberately|on purpose)\b`,
    String.raw`\b(skip|skips|skipped|skipping|bypass|bypasses|bypassing|ignore|ignores|ignoring|disable|disables|disabling)\s+(the\s+)?(rule|lint|linter|check|checks|validation|guard|auth|test|tests|review|standard|type ?check)`,
    String.raw`\bnot\s+(yet\s+)?(implemented|validated|checked|handled|following|compliant|tested)\b`,
    String.raw`\b(violat\w*|exception to (the )?(rule|standard))\b`,
    String.raw`\b(C|B|F)-[A-Z0-9]+-\d{2}\b`, // citing a standard rule in code is almost always a waiver
    'ชั่วคราว', 'ไว้ก่อน', 'เดี๋ยวค่อย', 'ทีหลัง', 'ข้ามไป', 'ข้าม(การ)?(ตรวจ|เช็[คก]|validate|test)',
    'ยังไม่(ได้)?(ทำ|ตรวจ|เช็[คก]|validate|test)', 'ไม่ต้อง(ตรวจ|เช็[คก]|validate|test)', 'ยกเว้น(กฎ|มาตรฐาน)', 'จงใจ', 'ตั้งใจไม่',
  ].join('|'),
  'i',
);

function checkComments(file, at, text, adr, isCode, isTest) {
  const isStyle = /\.(css|scss|sass|less)$/.test(file);
  if (!isCode && !isStyle) return;
  const comment = commentOf(text, isStyle);

  // Skipped / focused tests are an excuse too.
  if (isTest && /\b(it|test|describe)\.(skip|todo|only)\s*\(|\bx(it|describe|test)\s*\(/.test(stripStrings(text)) && !adr.valid) {
    fail('C-EXC-01', `${at}: skipped or focused test — fix or delete the test (exceptions only via an accepted ADR)`);
  }
  if (!comment) return;

  if (SUPPRESS.test(comment) && !adr.valid) {
    fail('C-EXC-02', `${at}: suppression comment (${comment.match(SUPPRESS)[1]}) without an accepted ADR — fix the code, or write an ADR and reference it on this line (e.g. "-- ADR-012")`);
    return;
  }
  const excuse = comment.match(EXCUSE);
  if (excuse && !adr.ids.length) {
    fail('C-EXC-01', `${at}: comment looks like an excuse/deferral ("${excuse[0]}") — follow the rule, track work in a ticket, or record a real exception as an ADR`);
    return;
  }
  checkNoise(at, text, comment, isStyle);
}

// Noise comments (C-CMT-*): change logs, AI attribution, banners, step narration, commented-out code.
const CHANGELOG = new RegExp(
  [
    String.raw`^\s*(added|updated|fixed|changed|modified|removed|edited|refactored|new|renamed|moved|replaced)\b\s*(:|-|—|\(|by\b|on\b|to\b|from\b|this\b|for\b)`,
    String.raw`\b(changed|moved|renamed|replaced) from\b`,
    String.raw`^\s*(previously|old|was|before)\s*:`,
    String.raw`\((new|updated|fixed|added|changed)\)`,
    '^\\s*(เพิ่มใหม่|แก้ไขแล้ว|แก้ไข:|แก้จาก|เปลี่ยนจาก|ของเดิม|เดิมเป็น|อัปเดต:|อัพเดท:)',
  ].join('|'),
  'i',
);
const ATTRIBUTION = /\b(generated|written|added|created|updated|suggested|modified|fixed|refactored)\s+(by|with|using|via)\s+(an?\s+)?(ai|llm|claude|chatgpt|gpt[\w.-]*|copilot|cursor|codex|kiro|gemini|assistant)\b|\bai[- ](generated|assisted|written)\b|\bco-authored-by\b/i;
const BANNER = /^[\s=\-*#_~+/<>]{5,}$|^\s*[=\-*#_~]{3,}.{0,60}[=\-*#_~]{3,}\s*$/;
const STEP = /^\s*(step\s*\d+|ขั้นตอนที่\s*\d+)\b/i;
const CODE_LIKE = /^\s*(import\s|export\s|const\s|let\s|var\s|return\b|await\s|if\s*\(|for\s*\(|while\s*\(|function\s|class\s|throw\s|console\.|this\.|[\w$.\]\[]+\s*\(.*\)\s*;?\s*$|[\w$.]+\s*=[^=].*;\s*$|<\/?[A-Z][\w.]*[\s>/]|\}\s*(else|catch|finally)?\b.*\{?\s*$|[{}]\s*;?\s*$)/;

function checkNoise(at, text, comment, isStyle) {
  const c = comment.trim();
  if (!c) return;
  if (ATTRIBUTION.test(c)) return fail('C-CMT-02', `${at}: AI / authorship comment — remove it (git history already records who changed what)`);
  if (CHANGELOG.test(c)) return fail('C-CMT-02', `${at}: change-log comment ("${c.slice(0, 40)}") — remove it; describe the change in the commit / PR instead`);
  if (BANNER.test(c)) return fail('C-CMT-03', `${at}: banner / divider comment — remove it; split the file or use functions instead`);
  if (STEP.test(c)) return fail('C-CMT-01', `${at}: step-narration comment ("${c.slice(0, 40)}") — remove it; name functions / variables so the steps are obvious`);
  const lineComment = !isStyle && /(?:^|[^:])\/\/(.*)$/.test(stripStrings(text)) && !/\/\*/.test(stripStrings(text));
  if (lineComment && CODE_LIKE.test(c)) fail('C-CMT-04', `${at}: commented-out code — delete it (git keeps the history)`);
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
  // A line may break a rule only when it references an accepted ADR (e.g. "-- ADR-007").
  // ADR references only count (and are only validated) inside comments of source files;
  // docs, templates and markdown that merely mention ADR-NNN are not exceptions.
  const isSource = isCode || /\.(css|scss|sass|less)$/.test(file);
  const adr = isSource ? adrRefs(at, commentOf(text, /\.(css|scss|sass|less)$/.test(file))) : { valid: false, ids: [] };
  const allowed = () => adr.valid;

  checkComments(file, at, text, adr, isCode, isTest);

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
  if (!/\.(example|sample|template)$/.test(file)) { // secrets: no exception, not even with an ADR
    for (const [re, label] of secretPatterns) {
      if (re.test(text)) fail('C-SEC-01', `${at}: looks like a ${label} — move it to env`);
    }
  }

  if (ds && !isTest && !allowed()) checkDesignSystemLine(file, at, text);

  if (!isCode) return;

  if (!isTest && !isTooling && !allowed() && /\bconsole\.(log|debug)\s*\(/.test(text)) {
    fail('C-MNT-04', `${at}: console.log in production code — use the logger or remove it`);
  }

  const store = text.match(/\b(local|session)Storage\.setItem\(\s*["'`][^"'`]*(token|jwt|session|auth)/i);
  if (store && !allowed()) {
    fail('F-SEC-01', `${at}: token stored in ${store[1]}Storage — use an httpOnly cookie`);
  }

  const pub = text.match(/\bNEXT_PUBLIC_[A-Z0-9_]*(SECRET|PASSWORD|PRIVATE|DATABASE_URL)[A-Z0-9_]*/);
  if (pub && !allowed()) {
    fail('F-SEC-04', `${at}: ${pub[0]} would be bundled to the browser — keep it server-only`);
  }

  if (!isTest && !allowed() && /(:\s*any\b|\bas any\b|<any>|\bany\[\])/.test(stripStrings(text))) {
    fail('C-MNT-03', `${at}: \`any\` — use \`unknown\` and narrow, or a real type (exceptions only via an accepted ADR)`);
  }

  if (/dangerouslySetInnerHTML/.test(text) && !allowed()) {
    warn('F-SEC-08', `${at}: dangerouslySetInnerHTML — sanitize (DOMPurify); if it must stay, reference an accepted ADR on this line`);
  }

  if (/synchronize\s*:\s*true/.test(text)) {
    warn('B-REL-09', `${at}: TypeORM synchronize: true — use migrations outside local`);
  }

  if (/\$(queryRawUnsafe|executeRawUnsafe)\s*\(/.test(text) && !allowed()) {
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

// ---------------------------------------------------------------- review guide, review command, onboarding

function reviewGuide() {
  return [
    '',
    '┌─ How to run the AI review ─────────────────────────────────────────────',
    '│ Every push needs an AI review of your committed changes (MUST = 0).',
    '│',
    '│ Easiest — one command, works if `claude` or `codex` CLI is installed:',
    '│     npm run iv:review          (yarn iv:review / pnpm iv:review)',
    '│',
    '│ Or ask the AI in your editor, then push again:',
    '│     Claude Code   /iv-review',
    '│     Cursor        /iv-review',
    '│     Copilot       /iv-review   (VS Code chat, agent mode)',
    '│     Kiro          #iv-review   (type it in the chat)',
    '│     Codex         $iv-review',
    '│',
    '│ The review saves .iv/last-review.md — paste it into the PR description.',
    '│ Commit first: only committed code is reviewed. Any new commit needs a new review.',
    '└─────────────────────────────────────────────────────────────────────────',
  ].join('\n');
}

function reviewCommand() {
  const t = reviewTarget();
  if (!t) {
    console.error(`✖ base branch "${base}" not found — fetch it first (git fetch origin ${base})`);
    process.exitCode = 1;
    return;
  }
  if (t.empty) {
    console.log(`✔ nothing to review: no committed changes vs ${t.baseRef}`);
    return;
  }
  const dirty = sh('git status --porcelain').split('\n').filter((l) => l && !l.endsWith(REVIEW_FILE));
  if (dirty.length) console.log('⚠️  uncommitted changes are NOT reviewed — commit them first, then run this again.');
  let state = reviewState(t);
  if (state.status === 'ok' && !flag('--force')) {
    console.log(`✔ AI review already up to date: MUST 0, SHOULD ${state.stamp.should}. Push when ready.`);
    return;
  }
  const runner = pickRunner(config.review ?? {}, true);
  if (!runner) {
    console.log('✖ no `claude` or `codex` CLI found on this machine.');
    console.log(reviewGuide());
    process.exitCode = 1;
    return;
  }
  console.log(`▶ running iv-review with ${runner.name}… (about 20–60 s)`);
  if (!runHeadless(runner, config.review?.timeoutSec ?? 600)) {
    process.exitCode = 1;
    return;
  }
  state = reviewState(t);
  console.log(`\n${readFileSync(REVIEW_FILE, 'utf8').replace(STAMP_RE, '').trim()}\n`);
  if (state.status === 'ok') console.log('✔ MUST = 0 — you can push now.');
  else {
    console.log('✖ fix the MUST items above, commit, and run `npm run iv:review` again.');
    process.exitCode = 1;
  }
}

function onboard() {
  if (process.env.CI) return;
  const gitDir = safe('git rev-parse --absolute-git-dir');
  const marker = gitDir && join(gitDir, 'iv-onboarded');
  if (!marker || existsSync(marker)) return;
  console.log(
    [
      '',
      '╔══ IV Engineering Standard is set up in this repo ══════════════════════',
      '║ Before every git push, a pre-push hook runs lint, typecheck, tests,',
      '║ rule checks, and requires an AI review of your committed changes.',
      '║',
      '║   1. commit your work',
      '║   2. npm run iv:review      (or /iv-review in your AI editor)',
      '║   3. fix MUST items → commit → review again until MUST = 0',
      '║   4. git push, then paste .iv/last-review.md into the PR',
      '║',
      '║ Rules: .iv/standards/*.md · Help: README of iv-engineering-standards',
      '╚═════════════════════════════════════════════════════════════════════════',
      '',
    ].join('\n'),
  );
  try {
    writeFileSync(marker, new Date().toISOString());
  } catch {
    // read-only checkout: show the note again next time
  }
}

// ---------------------------------------------------------------- entry (last, after all module constants)
let showGuide = false;
if (args[0] === 'stamp') {
  stampReview(opt('--tool') ?? 'manual');
} else if (args[0] === 'review') {
  reviewCommand();
} else {
  runChecks();
}
