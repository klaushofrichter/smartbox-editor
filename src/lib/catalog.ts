// The effect catalogue: which effects each module has, and the parameters of each with their ranges.
//
// The pedal's own catalogue is the vendor's data, and this repository holds none of it. What the app can use:
//
//   1. a catalogue file the visitor loads from disk (kept in this browser), for people who generated their own;
//   2. src/lib/catalog/public-catalog.json, when that file exists: a publishable catalogue with its attribution.
//      Dropping the file in is all it takes; the About panel then shows its attribution block;
//   3. src/lib/catalog/demo-catalog.json: INVENTED effects, numbers and ranges, for the demo and the tests.
//
// The invented catalogue is never used with a real pedal (SB-004): its numbers and ranges describe nothing, and a
// slider built from them would send values nobody verified. Without 1 or 2 a real pedal is shown with effect
// numbers and raw values, and effects and parameters cannot be changed; everything that needs no catalogue works.
//
// The format is the one the protocol library reads (protocol/catalog.js), with a few optional fields for display:
//   { format: 1, model, title?, invented?, notice?, attribution?: { text, sources?: [{ name, url, license }] },
//     modules: [{ id, name, effects: [{ id, name, params: [
//       { id, name, kind?: 'range' | 'toggle' | 'enum', min, max, step?, default, sync?, options?, unit?, centered? } ] }] }] }
// Unknown fields are kept and ignored.
import { indexCatalog, MODULE_COUNT, NOTE_DIVISIONS, PARAMETER_LIMIT, PARAMETER_SLOTS } from './protocol/index.js';
import demoCatalog from './catalog/demo-catalog.json';

export interface CatalogParam {
  id: number;
  name: string;
  kind?: 'range' | 'toggle' | 'enum';
  min: number;
  max: number;
  step?: number;
  default: number;
  /** The parameter number of this parameter's Sync switch in the same effect, or null. */
  sync?: number | null;
  options?: string[];
  unit?: string;
  centered?: boolean;
}
export interface CatalogEffect {
  id: number;
  name: string;
  params: CatalogParam[];
}
export interface CatalogModule {
  id: number;
  name: string;
  effects: CatalogEffect[];
}
export interface CatalogSource {
  name: string;
  url?: string;
  license?: string;
}
export interface CatalogFile {
  format: 1;
  model?: string;
  title?: string;
  invented?: boolean;
  notice?: string;
  attribution?: { text: string; sources?: CatalogSource[] };
  modules: CatalogModule[];
}
/** Lookups in a catalogue (protocol/catalog.js, indexCatalog), with this file's types. */
export interface CatalogIndex {
  catalog: CatalogFile;
  effect(module: number, effect: number): CatalogEffect | undefined;
  effects(module: number): CatalogEffect[];
  param(module: number, effect: number, parameter: number): CatalogParam | undefined;
  /** The parameters a Sync switch governs. */
  governedBy(module: number, effect: number, parameter: number): CatalogParam[];
}
export const indexOf = (catalog: CatalogFile) => indexCatalog(catalog) as unknown as CatalogIndex;
/** Where the catalogue in use comes from; 'none' when a real pedal is connected and no real catalogue is there. */
export type CatalogOrigin = 'user' | 'public' | 'demo' | 'none';

const isText = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 200;

/**
 * Checks a catalogue (parsed JSON) and returns it. Throws an Error that says what is wrong and where. Stricter
 * than the library's own check: the numbers must also fit what the send guard lets through.
 */
export function validateCatalog(data: unknown): CatalogFile {
  const file = data as CatalogFile;
  if (!file || typeof file !== 'object' || Array.isArray(file)) throw new Error('not a catalogue: expected a JSON object');
  if (file.format !== 1) throw new Error(`catalogue format ${JSON.stringify(file.format)} is not supported (expected 1)`);
  try {
    indexCatalog(file);
  } catch (e) {
    throw new Error(e instanceof Error ? e.message : String(e));
  }
  for (const module of file.modules) {
    if (module.id < 0 || module.id >= MODULE_COUNT) throw new Error(`module number ${module.id} is not 0 to ${MODULE_COUNT - 1}`);
    if (!isText(module.name)) throw new Error(`module ${module.id} has no name`);
    for (const effect of module.effects) {
      const where = `module ${module.name}, effect ${JSON.stringify(effect.name)}`;
      if (!isText(effect.name)) throw new Error(`module ${module.name}: effect ${effect.id} has no name`);
      if (effect.id < 0 || effect.id > 0xffffffff) throw new Error(`${where}: effect number ${effect.id} does not fit 32 bits`);
      for (const p of effect.params) {
        const at = `${where}, parameter ${JSON.stringify(p.name)}`;
        if (!isText(p.name)) throw new Error(`${where}: parameter ${p.id} has no name`);
        if (p.id < 0 || p.id >= PARAMETER_SLOTS) throw new Error(`${at}: parameter number ${p.id} is not 0 to ${PARAMETER_SLOTS - 1}`);
        if (Math.abs(p.min) > PARAMETER_LIMIT || Math.abs(p.max) > PARAMETER_LIMIT) throw new Error(`${at}: range ${p.min} to ${p.max} is beyond ±${PARAMETER_LIMIT}`);
        if (p.default < p.min || p.default > p.max) throw new Error(`${at}: default ${p.default} is outside ${p.min} to ${p.max}`);
        if (p.step !== undefined && !(typeof p.step === 'number' && p.step > 0)) throw new Error(`${at}: step ${JSON.stringify(p.step)} is not a positive number`);
        if (p.kind !== undefined && !['range', 'toggle', 'enum'].includes(p.kind)) throw new Error(`${at}: unknown kind ${JSON.stringify(p.kind)}`);
        if (p.kind === 'toggle' && (p.min !== 0 || p.max !== 1)) throw new Error(`${at}: a switch must have the values 0 and 1`);
        if (p.options !== undefined) {
          if (!Array.isArray(p.options) || !p.options.every(isText)) throw new Error(`${at}: options must be a list of texts`);
          if (p.kind === 'enum' && p.options.length !== p.max - p.min + 1) throw new Error(`${at}: ${p.options.length} options for the values ${p.min} to ${p.max}`);
        } else if (p.kind === 'enum') {
          throw new Error(`${at}: a choice needs options`);
        }
        if (p.unit !== undefined && typeof p.unit !== 'string') throw new Error(`${at}: unit must be text`);
      }
    }
  }
  if (file.attribution !== undefined && !isLongText(file.attribution?.text)) throw new Error('attribution needs a text');
  return file;
}
const isLongText = (v: unknown) => typeof v === 'string' && v.length > 0 && v.length <= 5000;

/** The invented catalogue of the demo. */
export const DEMO_CATALOG = validateCatalog(demoCatalog);

// public-catalog.json is optional: the glob is empty while the file does not exist.
const publicFiles = import.meta.glob('./catalog/public-catalog.json', { eager: true, import: 'default' });

/** The catalogue shipped with the app, or null; `problem` says why a file that is there was not accepted. */
export function loadPublicCatalog(files: Record<string, unknown> = publicFiles): { catalog: CatalogFile | null; problem: string } {
  const data = Object.values(files)[0];
  if (data === undefined) return { catalog: null, problem: '' };
  try {
    const catalog = validateCatalog(data);
    if (catalog.invented) throw new Error('it is marked as invented');
    return { catalog, problem: '' };
  } catch (e) {
    return { catalog: null, problem: `public-catalog.json was not accepted: ${e instanceof Error ? e.message : String(e)}` };
  }
}
export const PUBLIC_CATALOG = loadPublicCatalog();

/** localStorage key of the catalogue the visitor loaded from a file. */
export const USER_CATALOG_KEY = 'smartbox-editor.catalog';
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const browserStore = (): Store | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
};

/** The visitor's own catalogue, or null. A stored file that no longer passes the check is ignored. */
export function loadUserCatalog(store: Store | null = browserStore()): CatalogFile | null {
  try {
    const text = store?.getItem(USER_CATALOG_KEY);
    return text ? validateCatalog(JSON.parse(text)) : null;
  } catch {
    return null;
  }
}

/** Checks a catalogue file's text and keeps it in this browser. Throws when it is not a catalogue. */
export function saveUserCatalog(text: string, store: Store | null = browserStore()): CatalogFile {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('the file is not JSON');
  }
  const catalog = validateCatalog(data);
  if (!store) throw new Error('this browser does not let the page store the file');
  try {
    store.setItem(USER_CATALOG_KEY, JSON.stringify(catalog));
  } catch {
    throw new Error('the file is too large for this browser to keep');
  }
  return catalog;
}

export function clearUserCatalog(store: Store | null = browserStore()) {
  try {
    store?.removeItem(USER_CATALOG_KEY);
  } catch {
    // nothing stored
  }
}

/**
 * The catalogue for a connection: the visitor's file first, then the shipped one. The invented catalogue only for
 * the simulated pedal; a real pedal without a real catalogue gets none.
 */
export function chooseCatalog(
  kind: 'usb' | 'simulated',
  user: CatalogFile | null = loadUserCatalog(),
  shipped: CatalogFile | null = PUBLIC_CATALOG.catalog,
): { catalog: CatalogFile | null; origin: CatalogOrigin } {
  // a file marked as invented (the demo's, saved from this repository) describes no pedal: never for a real one
  const fits = (c: CatalogFile | null) => c && !(kind === 'usb' && c.invented);
  if (fits(user)) return { catalog: user, origin: 'user' };
  if (fits(shipped)) return { catalog: shipped, origin: 'public' };
  if (kind === 'simulated') return { catalog: DEMO_CATALOG, origin: 'demo' };
  return { catalog: null, origin: 'none' };
}

export function catalogCounts(catalog: CatalogFile) {
  const effects = catalog.modules.flatMap((m) => m.effects);
  return { modules: catalog.modules.length, effects: effects.length, params: effects.reduce((n, e) => n + e.params.length, 0) };
}

/** The step of a parameter's slider. */
export const stepOf = (p: CatalogParam) => (p.step && p.step > 0 ? p.step : 1);

const decimals = (step: number) => {
  const text = String(step);
  return text.includes('.') ? text.length - text.indexOf('.') - 1 : 0;
};

/** A raw slider position as the value to send: on the parameter's grid, inside its range. */
export function snap(p: CatalogParam, value: number): number {
  const step = stepOf(p);
  const snapped = p.min + Math.round((value - p.min) / step) * step;
  return Number(Math.min(p.max, Math.max(p.min, snapped)).toFixed(decimals(step)));
}

/** A parameter's value as text: an option's label, or the number with its unit. */
export function formatValue(p: CatalogParam, value: number): string {
  if (p.options && (p.kind === 'enum' || p.kind === 'toggle')) return p.options[Math.round(value) - p.min] ?? String(value);
  const text = Number(value.toFixed(Math.max(decimals(stepOf(p)), 0))).toString();
  return p.unit ? `${text} ${p.unit}` : text;
}

/** The name of a note division, for a Time or Rate value while its Sync switch is on. */
export const divisionName = (value: number) => NOTE_DIVISIONS[Math.round(value)] ?? String(value);
