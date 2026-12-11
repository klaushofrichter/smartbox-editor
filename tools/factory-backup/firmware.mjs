// Reads the vendor's firmware file (HTFW container) as data. Nothing here talks to the pedal.
import { readFileSync } from 'node:fs';

export function openFirmware(path) {
  const f = readFileSync(path);
  if (f.subarray(0, 4).toString('latin1') !== 'HTFW') throw new Error('not an HTFW firmware file');
  const dv = new DataView(f.buffer, f.byteOffset, f.length);
  const sections = [];
  for (let o = 0x38; o < 0x88; o += 16) {
    const s = { tag: dv.getUint32(o, true), addr: dv.getUint32(o + 4, true), off: 0x88 + dv.getUint32(o + 8, true), size: dv.getUint32(o + 12, true) };
    if (s.size && s.off + s.size <= f.length) sections.push(s);
  }
  const z = f.indexOf(0, 0x0c);
  return { f, dv, sections, name: f.subarray(0x0c, z).toString('latin1'), version: firmwareVersion(f) };
}

/**
 * The version as the firmware shows it, e.g. "V1.0.6": the one text of the form `V<digit>.<digit>.<digit>`
 * followed by a zero byte. The header field at 0x1C read "V", 1, 0, 5 in V1.0.5 but holds other bytes in
 * V1.0.6, so it is only the fallback. null when neither gives one answer.
 */
export function firmwareVersion(f) {
  const found = new Set(f.toString('latin1').match(/V\d\.\d\.\d(?=\0)/g) ?? []);
  if (found.size === 1) return [...found][0];
  if (found.size === 0 && f[0x1c] === 0x56) return `V${f[0x1d]}.${f[0x1e]}.${f[0x1f]}`;
  return null;
}

const PRESET_LENGTH = 0x198;

/** The factory presets: 0x400-byte records `A5 5A 01 00 FF FF` + length 0x198. */
export function factoryPresets(fw) {
  const { f, dv } = fw; const out = [];
  for (const s of fw.sections) for (let o = s.off; o + 8 + PRESET_LENGTH <= s.off + s.size; o += 0x400) {
    if (f[o] !== 0xa5 || f[o + 1] !== 0x5a || dv.getUint16(o + 6, true) !== PRESET_LENGTH) continue;
    const b = o + 8; const nameBytes = f.subarray(b + 2, b + 13); const z = nameBytes.indexOf(0);
    const p = { address: s.addr + o - s.off, name: nameBytes.subarray(0, z < 0 ? 11 : z).toString('latin1'),
      volume: f[b + 13], bpm: dv.getUint16(b + 14, true), enabledMask: dv.getUint16(b + 16, true),
      chain: [...f.subarray(b + 20, b + 30)], effects: [], values: [], footswitchMasks: [dv.getUint32(b + 390, true), dv.getUint32(b + 394, true)],
      section4: [f[b + 398], f[b + 399]] };
    for (let i = 0; i < 10; i++) p.effects.push(dv.getUint32(b + 30 + 4 * i, true));
    for (let m = 0; m < 10; m++) { const row = []; for (let k = 0; k < 8; k++) row.push(dv.getFloat32(b + 70 + 4 * (m * 8 + k), true)); p.values.push(row); }
    out.push(p);
  }
  return out;
}

const r = (x) => Math.round(x * 1e4) / 1e4;

/** The effect table: header `FF FF FF FF`, total size, then per module a list of effect records. */
export function effectTable(fw) {
  const { f, dv } = fw;
  for (const s of fw.sections) for (let t = s.off; t + 0x40 < s.off + s.size; t += 0x1000) {
    if (dv.getUint32(t, true) !== 0xffffffff || f[t + 0x10] !== 0xff || dv.getUint32(t + 0x14, true) !== 0x40) continue;
    const size = dv.getUint32(t + 4, true); if (size < 0x40 || size > 0x40000) continue;
    const str = (o) => { const z = f.indexOf(0, o); return f.subarray(o, z).toString('latin1'); };
    const modules = [];
    for (let m = 0; m < 10; m++) {
      const mo = t + dv.getUint32(t + 0x14 + 4 * m, true); const count = dv.getUint32(mo, true); const effects = [];
      for (let e = 0; e < count; e++) {
        const o = t + dv.getUint32(mo + 4 + 4 * e, true); const n = f[o + 8]; const strings = o + 16 + 24 * n;
        const eff = { id: dv.getUint32(o, true), head: [...f.subarray(o + 4, o + 12)], name: str(strings + dv.getUint16(o + 12, true)), type: str(strings + dv.getUint16(o + 14, true)), params: [] };
        for (let k = 0; k < n; k++) { const p = o + 16 + 24 * k;
          eff.params.push({ slot: f[p + 20], name: str(strings + dv.getUint16(p + 2, true)), min: r(dv.getFloat32(p + 4, true)), max: r(dv.getFloat32(p + 8, true)), step: r(dv.getFloat32(p + 12, true)), default: r(dv.getFloat32(p + 16, true)), pre: [f[p], f[p + 1]], flags: [f[p + 21], f[p + 22], f[p + 23]] }); }
        effects.push(eff);
      }
      modules.push({ index: m, effects });
    }
    return { address: s.addr + t - s.off, size, modules };
  }
  throw new Error('effect table not found');
}
