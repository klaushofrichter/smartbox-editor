// The activity log: every message between the editor and the pedal, decoded into a line of text. It is there to
// make the first tests on hardware readable: what was sent, what came back, what was not understood.
import {
  Assembler, CONTROL_CHANGES, MidiSplitter, MODULES, SETTING_BY_TAG, decodeFrame, hexBytes, parsePedalMessage, presetLabel,
} from './protocol/index.js';

export interface LogEntry {
  seq: number;
  /** Milliseconds since the page was opened. */
  at: number;
  /** out: sent by the editor; in: received from the pedal; note: something the editor noticed. */
  dir: 'out' | 'in' | 'note';
  /** The message's bytes as hex (shortened for long answers), empty for a note. */
  hex: string;
  text: string;
  /** Worth a second look: a damaged frame, an answer nobody asked for, a late acknowledgement. */
  warn: boolean;
}

const u32 = (d: Uint8Array, at: number) => new DataView(d.buffer, d.byteOffset, d.byteLength).getUint32(at, true);
const i32 = (d: Uint8Array, at: number) => new DataView(d.buffer, d.byteOffset, d.byteLength).getInt32(at, true);
const f32 = (d: Uint8Array, at: number) => new DataView(d.buffer, d.byteOffset, d.byteLength).getFloat32(at, true);
const label = (index: number) => (index >= 0 && index < 100 ? presetLabel(index) : `preset ${index}`);
const moduleName = (m: number) => MODULES[m] ?? `module ${m}`;
const number = (v: number) => Number(v.toFixed(3)).toString();
const nameIn = (d: Uint8Array, from: number, to: number) => {
  const field = d.subarray(from, to);
  const end = field.indexOf(0) < 0 ? field.length : field.indexOf(0);
  return String.fromCharCode(...field.subarray(0, end));
};
const shortHex = (d: Uint8Array) => (d.length <= 24 ? hexBytes(d) : `${hexBytes(d.subarray(0, 12))} … (${d.length} bytes)`);

/** What a message from the editor asks for. Only messages the send guard lets through get here. */
export function describeHostMessage(d: Uint8Array): string {
  const opcode = (d[0] << 8) | d[1];
  try {
    switch (opcode) {
      case 0x1243: return 'read: which preset is current';
      case 0x1210: return 'read: global settings';
      case 0x1240: return 'read: the 100 preset names';
      case 0x1241: return 'read: live buffer';
      case 0x124f: return `read: stored preset ${label(u32(d, 2))}`;
      case 0x1220: return 'read: IR names';
      case 0x1224: return 'read: Clone names';
      case 0x1143: return `select preset ${label(u32(d, 2))}`;
      case 0x1149: return u32(d, 2) === 9 ? `AMP uses ${u32(d, 6) ? 'Clone' : 'its models'}` : `${moduleName(u32(d, 2))} ${u32(d, 6) ? 'on' : 'off'}`;
      case 0x1147: return `${moduleName(u32(d, 2))}: effect ${u32(d, 10)}`;
      case 0x1148: return `${moduleName(u32(d, 2))}: parameter ${u32(d, 6)} = ${number(f32(d, 10))}`;
      case 0x1144: return `chain order ${Array.from(d.subarray(2, 11), moduleName).join(' → ')}`;
      case 0x1142: return d[2] === 1 ? `preset volume ${d[6]}` : `tempo ${d[6] | (d[7] << 8)} BPM`;
      case 0x114d: return `${d[2] === 0 ? 'left' : 'right'} footswitch: ${moduleName(d[3])} ${d[4] ? 'assigned' : 'removed'}`;
      case 0x1111: return `WRITE SETTING (stored on the pedal): ${SETTING_BY_TAG.get(u32(d, 2))?.key ?? `tag ${u32(d, 2)}`} = ${i32(d, 6)}`;
      case 0x1116: return `WRITE SETTING (stored on the pedal): external footswitch slot ${d[2]} = target ${d[3]}`;
      case 0x1117: return `WRITE SETTING (stored on the pedal): expression pedal target ${d[3]}`;
      case 0x114a: return `SAVE (stored on the pedal): live buffer to ${label(u32(d, 2))} as "${nameIn(d, 6, 16)}"`;
      case 0x114c: return `RENAME (stored on the pedal): ${label(u32(d, 2))} to "${nameIn(d, 6, 16)}"`;
      case 0x114b: return `COPY (stored on the pedal): ${label(d[4] | (d[5] << 8))} onto ${label(d[2] | (d[3] << 8))}, name included`;
      default: return 'message';
    }
  } catch {
    return 'message';
  }
}

/** What a complete message from the pedal says. */
export function describePedalMessage(d: Uint8Array): { text: string; warn: boolean } {
  let m;
  try {
    m = parsePedalMessage(d);
  } catch (e) {
    return { text: `not understood: ${e instanceof Error ? e.message : String(e)}`, warn: true };
  }
  switch (m.type) {
    case 'ack':
      return m.status === 0
        ? { text: 'acknowledged', warn: false }
        : { text: `acknowledgement with status ${m.status}${m.status === 1 ? ' (arrives after a MIDI port is opened; ignored)' : ''}`, warn: m.status !== 1 };
    case 'currentPreset': return { text: `current preset is ${label(m.index)}`, warn: false };
    case 'presetSelected': return { text: `report: preset changed to ${label(m.index)}`, warn: false };
    case 'settings': return { text: `global settings (${m.settings.records.length} records, firmware ${m.settings.firmwareText})`, warn: false };
    case 'names': return { text: `${m.names.length} preset names`, warn: false };
    case 'live': return { text: 'live buffer', warn: false };
    case 'stored': return { text: `stored preset "${m.name}"`, warn: false };
    case 'irNames': return { text: `${m.names.length} IR names`, warn: false };
    case 'cloneNames': return { text: `${m.names.length} Clone names`, warn: false };
    case 'changed': return { text: `report: ${m.domain === 1 ? 'the current preset' : m.domain === 2 ? 'the preset names' : `domain ${m.domain}`} changed`, warn: false };
    case 'dirty': return { text: `report: the preset ${m.dirty ? 'has unsaved changes' : 'has no unsaved changes'}`, warn: false };
    case 'parameter': return { text: `report: ${moduleName(m.module)} parameter ${m.parameter} = ${number(m.value)}`, warn: false };
    case 'module': return { text: `report: ${moduleName(m.module)} ${m.on ? 'on' : 'off'}`, warn: false };
    case 'moduleMask': return { text: `report: modules on: ${MODULES.filter((_, i) => i < 9 && (m.mask >>> i) & 1).join(' ') || 'none'}`, warn: false };
    case 'effect': return { text: `report: ${moduleName(m.module)} effect ${m.effect}`, warn: false };
    case 'chain': return { text: `report: chain order ${m.order.slice(0, 9).map(moduleName).join(' → ')}`, warn: false };
    case 'footswitch': return { text: `report: ${m.footswitch === 0 ? 'left' : 'right'} footswitch: ${moduleName(m.module)} ${m.assigned ? 'assigned' : 'removed'}`, warn: false };
    case 'presetVolume': return { text: `report: preset volume ${m.volume}`, warn: false };
    case 'tempo': return { text: `report: tempo ${m.bpm} BPM`, warn: false };
    case 'syncChanged': return { text: 'report: a Sync switch changed', warn: false };
    default: return { text: 'message', warn: false };
  }
}

function describeControlChange(bytes: Uint8Array): string {
  const known = (CONTROL_CHANGES as Record<number, { name: string } | undefined>)[bytes[1]];
  return `control change ${bytes[1]} (${known?.name ?? 'unknown'}) = ${bytes[2]}`;
}

/** Turns the raw bytes of both directions into log lines; long answers become one line when their last frame is in. */
export class TrafficDecoder {
  private outSplit = new MidiSplitter();
  private inSplit = new MidiSplitter();
  private assembler = new Assembler();

  /** @returns one line per message the editor sent */
  sent(bytes: ArrayLike<number>): Omit<LogEntry, 'seq' | 'at'>[] {
    const lines: Omit<LogEntry, 'seq' | 'at'>[] = [];
    for (const item of this.outSplit.push(bytes)) {
      if (item.type === 'midi') {
        lines.push({ dir: 'out', hex: hexBytes(item.bytes), text: describeControlChange(item.bytes), warn: false });
        continue;
      }
      try {
        const { data } = decodeFrame(item.bytes);
        lines.push({ dir: 'out', hex: shortHex(data), text: describeHostMessage(data), warn: false });
      } catch {
        lines.push({ dir: 'out', hex: shortHex(item.bytes), text: 'bytes that are not a frame', warn: true });
      }
    }
    return lines;
  }

  /** @returns one line per complete message received, and one per frame that could not be used */
  received(bytes: ArrayLike<number>): Omit<LogEntry, 'seq' | 'at'>[] {
    const lines: Omit<LogEntry, 'seq' | 'at'>[] = [];
    for (const item of this.inSplit.push(bytes)) {
      if (item.type !== 'sysex') {
        lines.push({ dir: 'in', hex: shortHex(item.bytes), text: item.type === 'midi' ? 'a MIDI message that is not System Exclusive' : 'bytes that are not a MIDI message', warn: item.type !== 'midi' });
        continue;
      }
      let frame;
      try {
        frame = decodeFrame(item.bytes);
      } catch (e) {
        lines.push({ dir: 'in', hex: shortHex(item.bytes), text: `damaged frame: ${e instanceof Error ? e.message : String(e)}`, warn: true });
        continue;
      }
      const { message, error } = this.assembler.push(frame);
      if (error) lines.push({ dir: 'in', hex: '', text: `incomplete answer: ${error.message}`, warn: true });
      if (message) {
        const { text, warn } = describePedalMessage(message);
        lines.push({ dir: 'in', hex: shortHex(message), text: frame.count > 1 ? `${text} (${frame.count} frames)` : text, warn });
      }
    }
    return lines;
  }
}
