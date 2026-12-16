#!/usr/bin/env node
import { resolve } from 'node:path';
import { activateHooks, sync, VERSION } from '../lib/sync.mjs';

const HELP = `iv-standards v${VERSION} — Inter Vision Engineering Standard

Usage:
  iv-standards [sync] [options] write/update the standard + AI tool files in a repo
  iv-standards check [options]  same as sync --check (exit 1 if files are out of date)

Options:
  --target <dir>        project repo root (default: current directory)
  --stack <list>        backend,frontend (default: detect from package.json / .iv/config.json)
  --base <branch>       base branch for review and diff checks (default: main)
  --dry-run             show what would change, write nothing
  --no-install          do not run the package manager install to activate the hook
  -h, --help            show this help
`;

const argv = process.argv.slice(2);
const cmd = argv[0] && !argv[0].startsWith('-') ? argv.shift() : 'sync'; // default: sync
const opt = (name) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};

if (cmd === 'help' || argv.includes('-h') || argv.includes('--help')) {
  console.log(HELP);
  process.exit(0);
}
if (cmd === '--version' || cmd === 'version') {
  console.log(VERSION);
  process.exit(0);
}
if (cmd !== 'sync' && cmd !== 'check') {
  console.error(`unknown command "${cmd}"\n\n${HELP}`);
  process.exit(2);
}

const check = cmd === 'check' || argv.includes('--check');
const target = resolve(opt('--target') ?? process.cwd());

try {
  const { changed, notes, config } = sync({
    target,
    stacks: opt('--stack')?.split(',').map((s) => s.trim()).filter(Boolean),
    base: opt('--base'),
    check,
    dryRun: argv.includes('--dry-run'),
  });
  for (const n of notes) console.log(`⚠️  ${n}`);
  if (check) {
    if (changed.length) {
      console.log(`✖ out of date (iv-standards v${VERSION}):\n${changed.map((p) => `  ${p}`).join('\n')}\nRun: npx github:Toptaab/iv-engineering-standards`);
      process.exit(1);
    }
    console.log(`✔ up to date with iv-standards v${VERSION}`);
  } else {
    console.log(`\n✔ iv-standards v${VERSION} synced (stacks: ${config.stacks.join(', ')}). ${changed.length} file(s) changed.`);
    if (!argv.includes('--dry-run')) {
      const hooks = activateHooks(target, { install: !argv.includes('--no-install') });
      if (hooks.active) {
        console.log(`✔ pre-push hook ${hooks.how}`);
      } else {
        const bar = '!'.repeat(72);
        console.log(`\n${bar}\n!! pre-push hook is NOT active: ${hooks.how}\n!! Nothing is checked on push until you run your package manager install\n!! (e.g. npm install) in ${target}\n${bar}`);
        process.exitCode = 2;
      }
    }
  }
} catch (e) {
  console.error(`✖ ${e.message}`);
  process.exit(1);
}
