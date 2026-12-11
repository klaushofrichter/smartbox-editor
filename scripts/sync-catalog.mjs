// Copies the public effect catalogue into src/lib/catalog/public-catalog.json and records where it came from.
//
//   node scripts/sync-catalog.mjs ../smartbox     copy <checkout>/tools/public-catalog/qme20-public.json,
//                                                 write src/lib/catalog/public-catalog.synced.json
//   node scripts/sync-catalog.mjs --check         the file still equals what public-catalog.synced.json records
//
// The catalogue is built in the research repository (private) from SonicMaster's MIT-licensed data, measurements on
// a pedal and the names Klaus approved (docs/decisions.md, SB-016), and copied here unchanged: corrections go
// there first, then come here with this script. Only this one file is copied from that repository.
// src/lib/catalog.shipped.test.ts runs the --check part with every `npm test`.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = 'tools/public-catalog/qme20-public.json';
const target = join(root, 'src/lib/catalog/public-catalog.json');
const manifestPath = join(root, 'src/lib/catalog/public-catalog.synced.json');

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

/** What the file holds, counted here and not taken from its own `counts`. */
export function countCatalog(catalog) {
  const effects = catalog.modules.flatMap((m) => m.effects);
  const params = effects.flatMap((e) => e.params);
  return {
    modules: catalog.modules.length,
    effects: effects.length,
    parameters: params.length,
    parametersWithoutName: params.filter((p) => p.name == null).length,
    syncedParameters: params.filter((p) => p.sync != null).length,
  };
}

/** What differs between the file and its manifest; empty when nothing does. */
export function checkCatalog() {
  if (!existsSync(manifestPath)) return ['src/lib/catalog/public-catalog.synced.json is missing'];
  if (!existsSync(target)) return ['src/lib/catalog/public-catalog.json is missing'];
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  return sha256(readFileSync(target)) === manifest.sha256 ? [] : ['public-catalog.json differs from the synced copy'];
}

function sync(checkout) {
  const source = join(resolve(checkout), SOURCE);
  if (!existsSync(source)) throw new Error(`${source} does not exist: is ${checkout} a checkout of the research repository?`);
  const git = (...args) => execFileSync('git', ['-C', resolve(checkout), ...args], { encoding: 'utf8' }).trim();
  const dirty = git('status', '--porcelain', '--', SOURCE);
  if (dirty) throw new Error(`the catalogue has uncommitted changes in ${checkout}:\n${dirty}`);
  const bytes = readFileSync(source);
  const catalog = JSON.parse(bytes.toString('utf8'));
  if (catalog.format !== 1 || catalog.public !== true || !Array.isArray(catalog.modules)) throw new Error(`${source} is not a public catalogue (format 1, "public": true)`);
  writeFileSync(target, bytes);
  const counts = countCatalog(catalog);
  const manifest = {
    note: 'Copied by scripts/sync-catalog.mjs. Do not edit public-catalog.json here: change the catalogue where it is built, then sync again.',
    source: `${SOURCE} of the Smart Box research repository (private)`,
    commit: git('rev-parse', 'HEAD'),
    committed: git('log', '-1', '--format=%cI'),
    fileCommit: git('log', '-1', '--format=%H', '--', SOURCE),
    sha256: sha256(bytes),
    counts,
  };
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`synced the catalogue from commit ${manifest.commit.slice(0, 7)}: ${counts.modules} modules, ${counts.effects} effects, ${counts.parameters} parameters, ${counts.parametersWithoutName} without a name, ${counts.syncedParameters} Sync links`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [arg] = process.argv.slice(2);
  if (arg === '--check') {
    const problems = checkCatalog();
    for (const p of problems) console.error(p);
    if (problems.length) process.exit(1);
    console.log('src/lib/catalog/public-catalog.json equals the synced copy');
  } else if (arg) {
    sync(arg);
  } else {
    console.error('usage: node scripts/sync-catalog.mjs <checkout of the research repository> | --check');
    process.exit(2);
  }
}
