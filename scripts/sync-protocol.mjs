// Copies the Smart Box protocol library into src/lib/protocol/ and records where it came from.
//
//   node scripts/sync-protocol.mjs ../smartbox     copy <checkout>/lib, write src/lib/protocol.synced.json
//   node scripts/sync-protocol.mjs --check         the files still equal what src/lib/protocol.synced.json records
//
// The library is developed in the research repository (private) and copied here unchanged: fixes go there first,
// then come here with this script. Nothing else of that repository is copied: no evidence, no vendor data.
// src/lib/protocol.test.ts runs the --check part with every `npm test`.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const target = join(root, 'src/lib/protocol');
const manifestPath = join(root, 'src/lib/protocol.synced.json');

/** Every file below `dir` but the manifest, as sorted paths relative to it. */
function listFiles(dir) {
  const out = [];
  (function walk(d) {
    for (const name of readdirSync(d).sort()) {
      const path = join(d, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (path !== manifestPath) out.push(relative(dir, path).split('\\').join('/'));
    }
  })(dir);
  return out;
}

const sha256 = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');

/** What differs between the folder and its manifest; empty when nothing does. */
export function checkProtocol() {
  if (!existsSync(manifestPath)) return ['src/lib/protocol.synced.json is missing'];
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const problems = [];
  const present = new Set(listFiles(target));
  for (const [file, hash] of Object.entries(manifest.files)) {
    if (!present.delete(file)) problems.push(`${file} is missing`);
    else if (sha256(join(target, file)) !== hash) problems.push(`${file} differs from the synced copy`);
  }
  for (const file of present) problems.push(`${file} is not part of the synced copy`);
  return problems;
}

function sync(checkout) {
  const source = join(resolve(checkout), 'lib');
  if (!existsSync(join(source, 'client.js'))) throw new Error(`${source} is not the protocol library (no client.js)`);
  const git = (...args) => execFileSync('git', ['-C', resolve(checkout), ...args], { encoding: 'utf8' }).trim();
  const dirty = git('status', '--porcelain', '--', 'lib');
  if (dirty) throw new Error(`the library has uncommitted changes in ${checkout}:\n${dirty}`);
  rmSync(target, { recursive: true, force: true });
  cpSync(source, target, { recursive: true });
  const files = Object.fromEntries(listFiles(target).map((file) => [file, sha256(join(target, file))]));
  const manifest = {
    note: 'Copied by scripts/sync-protocol.mjs. Do not edit these files here: change the library, then sync again.',
    source: 'the lib/ folder of the Smart Box research repository (private)',
    commit: git('rev-parse', 'HEAD'),
    committed: git('log', '-1', '--format=%cI'),
    files,
  };
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`synced ${Object.keys(files).length} files from commit ${manifest.commit.slice(0, 7)}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [arg] = process.argv.slice(2);
  if (arg === '--check') {
    const problems = checkProtocol();
    for (const p of problems) console.error(p);
    if (problems.length) process.exit(1);
    console.log('src/lib/protocol equals the synced copy');
  } else if (arg) {
    sync(arg);
  } else {
    console.error('usage: node scripts/sync-protocol.mjs <checkout of the research repository> | --check');
    process.exit(2);
  }
}
