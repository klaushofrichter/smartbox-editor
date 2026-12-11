// Reads the effect list out of the vendor's app as installed on this computer. The app is only read as files; it
// is not run and nothing is copied from it but what the checks need in memory.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const DATA = ['Frameworks', 'App.framework', 'flutter_assets', 'assets', 'data'];
const appsIn = (dir) => (existsSync(dir) ? readdirSync(dir).filter((n) => n.endsWith('.app')).map((n) => join(dir, n)) : []);

/** The model's data file inside an app bundle. macOS installs a phone app as X.app/Wrapper/Y.app; either may be given. */
export function dataFileIn(appPath, model = 'qme20') {
  for (const bundle of [appPath, ...appsIn(join(appPath, 'Wrapper'))]) {
    const file = join(bundle, ...DATA, `${model}_module_data.json`);
    if (existsSync(file)) return file;
  }
  return null;
}

/** The data file of the one installed app that has it. Throws when there is none or more than one. */
export function findDataFile(dirs = ['/Applications', join(homedir(), 'Applications')], model = 'qme20') {
  const found = dirs.flatMap(appsIn).map((app) => dataFileIn(app, model)).filter(Boolean);
  if (found.length === 0) throw new Error(`no installed app with ${model}_module_data.json in ${dirs.join(', ')}: pass --app, or --no-app`);
  if (found.length > 1) throw new Error(`more than one app has the data file: ${found.join(', ')}. Pass --app.`);
  return found[0];
}

// the file writes some numbers as text
const num = (v, what) => { const n = typeof v === 'string' && v.trim() === '' ? NaN : Number(v); if (!Number.isFinite(n)) throw new Error(`app data: ${what} is not a number`); return n; };

/** The parsed data file -> modules in the pedal's order, each with its effects and their parameters. */
export function readAppCatalog(raw) {
  if (!Array.isArray(raw?.modules)) throw new Error('app data: no "modules" list');
  return { modules: raw.modules.map((m) => ({ name: m.name, effects: m.module.map((fx) => ({ id: num(fx.fxid, 'fxid'), name: fx.name,
    params: fx.alg.map((a) => ({ id: num(a.algId, 'algId'), name: a.name, min: num(a.min, 'min'), max: num(a.max, 'max'), step: num(a.step, 'step'), default: num(a.defaultValue, 'defaultValue') })) })) })) };
}

/** @param {string | undefined} app an app bundle, or the data file itself; left out, the installed app is found */
export function loadAppCatalog(app) {
  let file;
  if (!app) file = findDataFile();
  else if (app.endsWith('.json')) file = app;
  else { file = dataFileIn(app); if (!file) throw new Error(`no qme20_module_data.json in ${app}`); }
  return { file, catalog: readAppCatalog(JSON.parse(readFileSync(file, 'utf8'))) };
}
