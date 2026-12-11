// The editor's state: one connection to a pedal (real or simulated), what the pedal last said about itself, and
// the actions of the user interface.
//
// Safety model (docs/decisions.md, SB-005, SB-015):
// - Connecting does four reads and nothing else: which preset is current, the live buffer, the global settings and
//   the preset names (`readAll`). The first connection needs a click on Connect, where the browser asks for
//   permission; after that the editor connects by itself when the page opens or the pedal is plugged in (SB-015),
//   at most once per plugging-in, and still with the four reads only.
// - After that the editor follows what the pedal reports and sends only what a user action asks for.
// - What overwrites stored data (save, rename, copy, global settings) goes through `ask` first: a dialog that names
//   what will be overwritten. Only its yes leads to a call with the confirm flag, and those calls are in this file
//   only (store.test.ts checks both). Deleting the looper's loop is asked about in the same way: it is not stored
//   data, but it cannot be brought back (SB-018).
// - Everything is sent by the protocol library's client, behind its send guard. This file never builds bytes.
import {
  ClientStoppedError, CLONE_MODULE, EXPRESSION_TARGETS, FOOTSWITCH_TARGETS, JACK, MODULES, NOTE_DIVISIONS, indexCatalog, NotAcknowledgedError, PedalSilentError, PRESET_COUNT,
  SETTING_BY_KEY, TEMPO_MAX, TEMPO_MIN, USER_PRESET_COUNT, VerifyError, isValidName, presetLabel,
} from './protocol/index.js';
import type { SmartBoxClient } from './protocol/index.js';
import type { Preset, Settings } from './protocol/messages.js';
import { chooseCatalog, clearUserCatalog, forLibrary, indexOf, paramName, saveUserCatalog, shippedCatalog, snap, type CatalogFile, type CatalogIndex, type CatalogOrigin, type CatalogParam } from './catalog';
import { backupFilename, compareBackup, makeBackup, type BackupFile, type CompareRow, type StoredPreset } from './backups';
import { moveModule } from './chain';
import { connectSimulated, connectUsb, ConnectError, midiPermission, watchPedal, type ConnectOptions, type Connection, type PedalWatch } from './device';
import { presetDiff, type DiffRow } from './diff';
import { errorText } from './files';
import { SILENCE_ADVICE } from './silence';
import { TrafficDecoder, type LogEntry } from './log';

export const APP_VERSION: string = import.meta.env?.VITE_APP_VERSION ?? 'development build';

/** 'unplugged': the pedal went away; what was read from it is still shown and nothing can be changed. */
export type Status = 'idle' | 'connecting' | 'ready' | 'stopped' | 'unplugged';

/** One staged change of the global settings, as the confirmation dialog lists it. */
export interface SettingChange {
  /** A key of the settings table, or 'footswitch:0' / 'footswitch:2' / 'footswitch:4' / 'expression'. */
  key: string;
  label: string;
  from: number;
  to: number;
  fromText: string;
  toText: string;
}

/** A question the user has to answer before the editor goes on. `answer(null)` is "cancel". */
export type Question =
  | { kind: 'save'; index: number; label: string; name: string; rows: DiffRow[]; answer: (a: { name: string } | null) => void }
  | { kind: 'rename'; index: number; label: string; name: string; answer: (a: { name: string } | null) => void }
  | { kind: 'settings'; changes: SettingChange[]; answer: (a: true | null) => void }
  | { kind: 'discard'; index: number; label: string; target: string; answer: (a: true | null) => void }
  /** Copy the stored preset `source` onto a user preset the dialog lets the user choose. */
  | { kind: 'copy'; source: number; label: string; name: string; /** the source is the current preset and has unsaved changes, which are not copied */ unsaved: boolean; current: number | null; names: string[]; answer: (a: { destination: number } | null) => void }
  | { kind: 'deleteLoop'; answer: (a: true | null) => void };

type Answer<K extends Question['kind']> = Parameters<Extract<Question, { kind: K }>['answer']>[0];
type Ask<K extends Question['kind']> = Omit<Extract<Question, { kind: K }>, 'answer'>;

export interface SelfTestResult {
  name: string;
  status: 'pass' | 'fail' | 'skip';
  detail: string;
}

/** What the pedal never reports: the last value this editor sent, or null while it sent none. */
export interface Unreported {
  tunerOpen: boolean | null;
  looperOpen: boolean | null;
  drums: { editorOpen: boolean | null; playing: boolean | null; rhythm: number | null; volume: number | null };
  /** The looper: the last command sent (not the looper's state), the volumes and the placement as last sent. */
  looper: { lastSent: 'record' | 'play' | 'stop' | 'delete' | null; recordVolume: number | null; playVolume: number | null; placement: 'pre' | 'post' | null };
}

const nothingSent = (): Unreported => ({
  tunerOpen: null,
  looperOpen: null,
  drums: { editorOpen: null, playing: null, rhythm: null, volume: null },
  looper: { lastSent: null, recordVolume: null, playVolume: null, placement: null },
});

const LOG_LIMIT = 400;
/**
 * How long the editor leaves the pedal's MIDI ports alone before it opens them again: the one silence that ended
 * without switching the pedal off ended after six seconds without any program on the port (SB-007).
 *
 * The rest counts from the moment the editor last let go of the ports: when it closed them, or lost them because the
 * pedal was unplugged (SB-025). It does not start anew when the ports reappear: ports that are gone are open to
 * nobody, so a pedal that was away for longer than the rest is connected to as soon as it is back.
 */
export const PORT_REST_MS = 6000;

/** How much of the ports' rest is left at `now`, in ms, when the editor let go of them at `releasedAt`. */
export const restLeft = (releasedAt: number, rest: number, now: number) => Math.max(0, releasedAt + rest - now);
const plain = <T,>(value: T): T => (value == null ? value : JSON.parse(JSON.stringify(value)));
const started = Date.now();

export class Editor {
  status: Status = $state('idle');
  /** Why the editor is connecting slowly, e.g. while the MIDI port rests before a reconnect. */
  connectingNote = $state('');
  /** The pedal is plugged in again and the editor waits for the port's rest to end before it connects. */
  returningSoon = $state(false);
  kind: 'usb' | 'simulated' | null = $state(null);
  deviceName = $state('');
  /** Index of the current preset, 0-99. */
  current: number | null = $state(null);
  live: Preset | null = $state(null);
  /**
   * The current preset has unsaved changes: true, false, or null while that is not known. The pedal says so only
   * when it changes (`12 45`), not at connect; the editor also knows it after a change of its own, after comparing
   * with the stored preset, and after a copy onto the current preset (SB-009, SB-020).
   */
  dirty: boolean | null = $state(null);
  names: string[] = $state([]);
  settings: Settings | null = $state(null);
  /** When `settings` was read from the pedal (Date.now()). The pedal never reports a change to them (SB-026). */
  settingsReadAt: number | null = $state(null);
  unreported: Unreported = $state(nothingSent());
  /** The module whose panel is open, 0-8. */
  selectedModule = $state(3);
  /** A calm message about the last thing that did not work; '' when there is none. */
  notice = $state('');
  /** Why the client stopped sending (the pedal went silent). */
  stopReason = $state('');
  /** An answer arrived that this editor did not ask for: another program is probably talking to the pedal. */
  foreign = $state(false);
  log: LogEntry[] = $state([]);
  question = $state.raw<Question | null>(null);
  /** Values being dragged, by key, shown instead of the pedal's until the write is through. */
  edits: Record<string, number> = $state({});
  catalog = $state.raw<CatalogFile | null>(null);
  catalogOrigin: CatalogOrigin = $state('none');
  /** Reading all presets: how far it is. */
  progress: { what: string; done: number; total: number } | null = $state(null);
  selfTest: SelfTestResult[] | null = $state(null);
  /** Messages the simulated pedal refused. A correct editor leaves this at 0. */
  simRefused = $state(0);

  index = $state.raw<CatalogIndex | null>(null);
  /** What the editor itself knows about unsaved changes where the pedal has not said: see `dirty`. */
  private local: boolean | null = null;
  private conn: Connection | null = null;
  private decoder = new TrafficDecoder();
  private seq = 0;
  private unsubscribe: (() => void)[] = [];
  private jobs = new Map<string, { value: number; final: boolean; send: (value: number, final: boolean) => Promise<unknown> }>();
  private active = new Set<string>();
  private cancelRead = false;
  /** Test hook: time limits of the client. */
  timeouts: Record<string, number> | undefined;
  /** Test hook: sees a new connection before anything is read from it. */
  onConnection: ((connection: Connection) => void) | undefined;
  /** Test hook: how long the ports rest before a reconnect. */
  portRest = PORT_REST_MS;
  /** Test hook: the browser's MIDI. */
  midi = { permission: () => midiPermission(), watch: (onChange: (present: boolean) => void) => watchPedal(onChange), connect: (options: ConnectOptions) => connectUsb(options) };
  /** Test hook: the catalogue shipped with the app. */
  shipped: () => Promise<CatalogFile | null> = shippedCatalog;
  private watch: PedalWatch | null = null;
  /** The browser allows MIDI and the user has not disconnected: the editor connects by itself when the pedal is there. */
  private auto = false;
  /** The pedal that is plugged in now was already connected to, or tried: no further attempt without a click. */
  private autoSpent = false;
  private autoTimer: ReturnType<typeof setTimeout> | undefined;
  /** When the editor last let go of the pedal's ports: closed them, or lost them to an unplug. The rest counts from here. */
  private releasedAt = -Infinity;
  /** Where `settings` came from: the pedal's last answer to a settings read. */
  private settingsSource: unknown = null;

  get ready() {
    return this.status === 'ready';
  }

  get client(): SmartBoxClient | null {
    return this.conn?.client ?? null;
  }

  /** The simulated pedal of a demo connection, for the tests and the demo's own display. */
  get simulatedPedal() {
    return this.conn?.pedal ?? null;
  }

  // ---------------------------------------------------------------------------------------------------------------
  // The log

  note(text: string, warn = false) {
    this.addLog({ dir: 'note', hex: '', text, warn });
  }

  private addLog(line: Omit<LogEntry, 'seq' | 'at'>) {
    this.log.push({ ...line, seq: ++this.seq, at: Date.now() - started });
    if (this.log.length > LOG_LIMIT) this.log.splice(0, this.log.length - LOG_LIMIT);
  }

  clearLog() {
    this.log = [];
  }

  private traffic = (direction: 'out' | 'in', bytes: Uint8Array) => {
    for (const line of direction === 'out' ? this.decoder.sent(bytes) : this.decoder.received(bytes)) this.addLog(line);
    if (this.conn?.pedal) this.simRefused = this.conn.pedal.rejected.length;
  };

  // ---------------------------------------------------------------------------------------------------------------
  // Connecting

  /**
   * What the page does when it opens, as ge150pro-editor does with a pedal the browser already knows (SB-015): when
   * the browser already allows MIDI with System Exclusive for this page, watch for the pedal and connect to it if it
   * is there. Without that permission nothing is asked for: the Connect button does it, on a click.
   */
  async start(): Promise<boolean> {
    if (this.status !== 'idle') return false;
    if ((await this.midi.permission()) !== 'granted') return false;
    this.auto = true;
    try {
      this.watch ??= await this.midi.watch(this.onPorts);
    } catch {
      return false; // no MIDI after all: the Connect button says why when it is used
    }
    if (!this.watch.present() || this.status !== 'idle') return false;
    return this.connect('usb');
  }

  /** The pedal's ports appeared or went away while the page is open. */
  private onPorts = (present: boolean) => {
    if (present) return this.connectSoon();
    // gone: a pedal that comes back may be connected to once more
    this.autoSpent = false;
    clearTimeout(this.autoTimer);
    this.returningSoon = false;
  };

  /**
   * The pedal was plugged in: connect to it by itself, once. Not before the ports have rested since the editor let
   * go of them (SB-007; counted from the close or the unplug, not from now: SB-025), and not again for the same
   * plugging-in: when this attempt fails, the next one needs a click, or the pedal unplugged and plugged in again.
   * So it cannot loop.
   */
  private connectSoon() {
    if (!this.auto || this.autoSpent || (this.status !== 'idle' && this.status !== 'unplugged')) return;
    this.autoSpent = true;
    const wait = restLeft(this.releasedAt, this.portRest, Date.now());
    this.returningSoon = wait > 0;
    clearTimeout(this.autoTimer);
    this.autoTimer = setTimeout(() => {
      this.returningSoon = false;
      if (this.auto && this.watch?.present() && (this.status === 'idle' || this.status === 'unplugged')) void this.connect('usb');
    }, wait);
  }

  /**
   * Connect to the pedal over USB (WebMIDI) or to the simulated pedal, then read the four things the editor shows:
   * current preset, live buffer, settings, names. Nothing else is sent, whoever started it: a click, the page
   * opening, or the pedal being plugged in.
   */
  async connect(kind: 'usb' | 'simulated'): Promise<boolean> {
    if (this.status === 'connecting') return false;
    clearTimeout(this.autoTimer);
    this.returningSoon = false;
    // one attempt per plugging-in, whoever made it (a click while no pedal is there uses none up)
    if (kind === 'usb' && this.watch?.present() !== false) this.autoSpent = true;
    await this.disconnect();
    this.status = 'connecting';
    this.kind = kind; // the page shows at once what it is connecting to (the demo's marks), while the catalogue loads
    this.notice = '';
    const { catalog, origin } = await chooseCatalog(kind, this.shipped);
    this.catalog = catalog;
    this.catalogOrigin = origin;
    this.index = catalog ? indexOf(catalog) : null;
    this.decoder = new TrafficDecoder();
    let conn: Connection | undefined;
    try {
      const options = { catalog, tap: this.traffic, onLost: () => conn && this.lost(conn), timeouts: this.timeouts };
      conn = kind === 'usb' ? await this.midi.connect(options) : connectSimulated(options);
      this.conn = conn;
      this.kind = conn.kind;
      this.deviceName = conn.name;
      this.attach(conn.client);
      if (conn.watch) {
        // the browser allows MIDI now: from here on the page follows the pedal being unplugged and plugged in
        this.auto = true;
        this.watch ??= conn.watch(this.onPorts);
      }
      this.note(`Connected to ${conn.name}. ${origin === 'none' ? 'No effect catalogue: effects and parameters are shown as numbers.' : `Effect catalogue: ${this.catalogTitle()}.`}`);
      conn.pedal?.open();
      this.onConnection?.(conn);
      await conn.client.readAll();
      if (this.conn !== conn) throw new Error('the pedal was unplugged');
      this.sync();
      this.status = 'ready';
      return true;
    } catch (e) {
      if (conn && this.conn !== conn) {
        // unplugged while connecting: nothing was shown yet
        this.status = 'idle';
        this.kind = null;
        this.deviceName = '';
        this.notice = 'The pedal was unplugged or switched off while the editor was connecting.';
        this.note(this.notice, true);
        if (this.watch?.present()) this.connectSoon();
        return false;
      }
      if (this.stopReason) return false; // the pedal went silent: the banner says so and offers Reconnect
      this.notice = e instanceof ConnectError ? e.message : `Connecting did not work: ${errorText(e)}`;
      this.note(this.notice, true);
      await this.disconnect();
      return false;
    } finally {
      this.connectingNote = '';
    }
  }

  catalogTitle(): string {
    if (!this.catalog) return 'none';
    if (this.catalogOrigin === 'public') return 'the one shipped with the app';
    return this.catalog.title ?? this.catalog.model ?? 'unnamed';
  }

  private attach(client: SmartBoxClient) {
    this.unsubscribe = [
      client.on('shadow', () => this.sync()),
      client.on('stopped', ({ reason }: { reason: string }) => {
        this.stopReason = reason;
        this.status = 'stopped';
        this.note(`The pedal does not answer (${reason}). The editor has stopped sending. ${SILENCE_ADVICE}`, true);
      }),
      client.on('stray', ({ status }: { status: number }) => {
        if (status === 1) return; // expected after a port is opened; the traffic line says so
        this.foreign = true;
        this.note('An acknowledgement arrived that this editor did not wait for. Another program may be talking to the pedal: close it, two editors at once cannot work.', true);
      }),
      client.on('report', (report: { type: string }) => {
        if (!['currentPreset', 'settings', 'names', 'stored', 'irNames', 'cloneNames'].includes(report.type)) return;
        this.foreign = true;
        this.note('An answer arrived that this editor did not ask for (or no longer waited for). It is ignored. If another program is talking to the pedal, close it.', true);
      }),
      // the pedal's own word on unsaved changes, and another preset, end what the editor worked out by itself
      client.on('dirty', () => { this.local = null; }),
      client.on('presetSelected', () => { this.local = null; }),
      client.on('protocolError', (error: Error) => this.note(`A message from the pedal was not understood and is ignored: ${error.message}`, true)),
      client.on('followError', (error: Error) => {
        if (!this.stopReason && !(error instanceof ClientStoppedError)) this.notice = `Reading the pedal's state again after its report did not work: ${error.message}`;
      }),
    ];
  }

  /** Copies what the client knows into the reactive state. */
  private sync() {
    const shadow = this.conn?.client.shadow;
    if (!shadow) return;
    if (shadow.currentPreset !== this.current) this.local = null;
    this.current = shadow.currentPreset;
    this.live = plain(shadow.live);
    this.dirty = this.local === true ? true : shadow.dirty ?? this.local;
    this.names = shadow.names ? shadow.names.slice() : [];
    if (shadow.settings !== this.settingsSource) {
      // a new answer to a settings read: the client keeps each answer as an object of its own
      this.settingsSource = shadow.settings;
      this.settingsReadAt = shadow.settings ? Date.now() : null;
    }
    this.settings = plain(shadow.settings);
    this.unreported = { tunerOpen: shadow.tunerOpen, looperOpen: shadow.looperOpen, drums: { ...shadow.drums }, looper: { ...shadow.looper } };
  }

  /** Lets go of the connection: nothing waits to be sent any more, and nothing of it is sent later. */
  private detach(): Connection | null {
    const conn = this.conn;
    this.conn = null;
    for (const off of this.unsubscribe.splice(0)) off();
    this.jobs.clear();
    this.cancelRead = true;
    this.question?.answer(null);
    this.local = null;
    this.edits = {};
    this.stopReason = '';
    this.foreign = false;
    this.progress = null;
    if (conn?.kind === 'usb') this.releasedAt = Date.now();
    return conn;
  }

  async disconnect() {
    const conn = this.detach();
    this.status = 'idle';
    this.kind = null;
    this.deviceName = '';
    this.current = null;
    this.live = null;
    this.dirty = null;
    this.names = [];
    this.settings = null;
    this.settingsSource = null;
    this.settingsReadAt = null;
    this.unreported = nothingSent();
    this.selfTest = null;
    if (conn) {
      await conn.close();
      this.note(`Disconnected from ${conn.name}.`);
    }
  }

  /** The Disconnect button: the editor then stays disconnected until Connect is used or the page is opened again. */
  async disconnectByUser() {
    this.auto = false;
    clearTimeout(this.autoTimer);
    this.returningSoon = false;
    await this.disconnect();
  }

  /**
   * The pedal was unplugged or switched off. As in ge150pro-editor, what was read stays on the screen, marked as
   * the last connection's, and nothing can be changed. When the pedal comes back the editor connects again
   * (`connectSoon`) and reads everything anew; nothing that was waiting to be sent is sent then.
   */
  private lost(conn: Connection) {
    if (this.conn !== conn) return;
    const shown = this.status === 'ready' || this.status === 'stopped';
    this.detach();
    void conn.close();
    this.note('The pedal was unplugged or switched off.', true);
    if (shown) this.status = 'unplugged'; // while connecting, connect() ends it when its read gives up
  }

  /**
   * After the pedal went silent: close the ports, leave them alone for a while, connect again. Never called in a
   * loop; the user starts it with the Reconnect button.
   */
  async reconnect(): Promise<boolean> {
    const kind = this.kind;
    if (!kind || this.status === 'connecting') return false;
    clearTimeout(this.autoTimer);
    this.returningSoon = false;
    await this.disconnect();
    if (kind === 'usb' && this.portRest > 0) {
      this.status = 'connecting';
      this.connectingNote = `Leaving the MIDI port closed for ${Math.round(this.portRest / 1000)} seconds, then connecting again`;
      await new Promise((resolve) => setTimeout(resolve, this.portRest));
      this.status = 'idle';
    }
    return this.connect(kind);
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Running an action

  /** Runs one action against the pedal; a failure becomes a calm notice, and the state is read again. */
  private async run<T>(what: string, action: (client: SmartBoxClient) => Promise<T>): Promise<T | undefined> {
    const client = this.conn?.client;
    if (!client || this.status !== 'ready') return undefined;
    const before = { ...client.stats };
    try {
      const result = await action(client);
      this.notice = '';
      return result;
    } catch (e) {
      await this.failed(what, e, client);
      return undefined;
    } finally {
      if (client.stats.lateAcks > before.lateAcks) this.note(`${what}: the acknowledgement was late and arrived with the next answer. The editor waited for it and went on.`, true);
      if (client.stats.retriedReads > before.retriedReads) this.note(`${what}: an answer was incomplete or missing; the editor asked once more.`, true);
    }
  }

  /** For the tests: an action as the buttons run it. */
  run_for_test<T>(what: string, action: (client: SmartBoxClient) => Promise<T>) {
    return this.run(what, action);
  }

  /**
   * An action that changes the live sound. Afterwards the preset has unsaved changes: the pedal says so with
   * `12 45 01` when the preset was clean, and says nothing when it already had some, so where the pedal has not
   * spoken the editor now knows by itself (SB-020).
   */
  private async edit<T>(what: string, action: (client: SmartBoxClient) => Promise<T>): Promise<T | undefined> {
    const result = await this.run(what, action);
    if (result !== undefined) this.changedHere();
    return result;
  }

  private changedHere() {
    const shadow = this.conn?.client.shadow;
    if (!shadow || shadow.dirty !== null) return; // the pedal has said which it is
    this.local = true;
    this.sync();
  }

  private async failed(what: string, e: unknown, client: SmartBoxClient) {
    if (e instanceof ClientStoppedError || e instanceof PedalSilentError || this.stopReason) return; // the banner says it
    if (this.conn?.client !== client) return; // disconnected meanwhile
    const reread = e instanceof NotAcknowledgedError || e instanceof VerifyError;
    this.notice = e instanceof NotAcknowledgedError
      ? `${what}: the pedal did not acknowledge it. Whether it was applied is not known; the editor has read the pedal's state again.`
      : `${what} did not work: ${errorText(e)}${reread ? ' The editor has read the pedal’s state again.' : ''}`;
    this.note(this.notice, true);
    if (reread) {
      try {
        await client.readLive();
      } catch {
        // the next action will say what is wrong
      }
    }
  }

  /**
   * For values that change many times a second (a slider being dragged): only the newest value waits while a
   * write is in flight, the ones in between are skipped. `final` is the write when the slider is released.
   */
  private async stream(key: string, value: number, final: boolean, send: (value: number, final: boolean) => Promise<unknown>) {
    if (this.status !== 'ready') return;
    this.edits[key] = value;
    this.jobs.set(key, { value, final, send });
    if (this.active.has(key)) return;
    this.active.add(key);
    try {
      for (let job = this.jobs.get(key); job; job = this.jobs.get(key)) {
        this.jobs.delete(key);
        await job.send(job.value, job.final);
      }
    } finally {
      this.active.delete(key);
      delete this.edits[key];
    }
  }

  /** Puts a question to the user and waits for the answer; null is "cancel". */
  private ask<K extends Question['kind']>(question: Ask<K>): Promise<Answer<K>> {
    this.question?.answer(null);
    return new Promise((resolve) => {
      const open = {
        ...question,
        answer: (a: Answer<K>) => {
          if (this.question === open) this.question = null;
          resolve(a);
        },
      } as unknown as Question;
      this.question = open;
    });
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Presets

  presetName(index: number): string {
    return this.names[index] ?? '';
  }

  /** Select a preset. With unsaved changes the user is asked first: selecting discards them, on the pedal too. */
  async select(index: number): Promise<void> {
    if (!this.ready || index < 0 || index >= PRESET_COUNT) return;
    if (this.dirty && this.current !== null) {
      const ok = await this.ask<'discard'>({ kind: 'discard', index: this.current, label: presetLabel(this.current), target: presetLabel(index) });
      if (!ok) return;
    }
    const done = await this.run(`Selecting ${presetLabel(index)}`, (client) => client.selectPreset(index));
    if (done !== undefined) {
      // a selected preset is loaded as stored, also when it is the current one again
      this.local = null;
      this.sync();
    }
  }

  step(direction: 1 | -1) {
    if (this.current === null) return Promise.resolve();
    return this.select((this.current + direction + PRESET_COUNT) % PRESET_COUNT);
  }

  /** The current preset is a user preset: it can be saved and renamed. */
  get storable() {
    return this.ready && this.current !== null && this.current < USER_PRESET_COUNT;
  }

  /**
   * What differs between the stored preset and the live buffer. Reads the stored preset (a read, nothing else).
   * Where the pedal has not said whether the preset has unsaved changes, the comparison settles it.
   */
  async unsavedChanges(): Promise<DiffRow[] | undefined> {
    const index = this.current;
    if (index === null) return undefined;
    const rows = await this.run('Comparing with the stored preset', async (client) => {
      const stored = await client.readStored(index);
      const { live } = await client.readLive();
      return presetDiff(stored.preset, live, this.index);
    });
    const shadow = this.conn?.client.shadow;
    if (rows && shadow && shadow.currentPreset === index && shadow.dirty === null) {
      this.local = rows.length > 0;
      this.sync();
    }
    return rows;
  }

  /**
   * Save the live buffer to the current user preset. The dialog shows what differs from the stored preset and asks
   * for the name; only its "Save" leads to the write.
   */
  async save(): Promise<boolean> {
    const index = this.current;
    if (!this.storable || index === null) return false;
    const rows = await this.unsavedChanges();
    if (!rows) return false;
    const answer = await this.ask<'save'>({ kind: 'save', index, label: presetLabel(index), name: this.presetName(index), rows });
    if (!answer || !isValidName(answer.name) || this.current !== index) return false;
    const done = await this.run(`Saving ${presetLabel(index)}`, (client) => client.savePreset(index, answer.name, { confirm: true }));
    if (done === undefined) return false;
    this.local = null; // stored and live are the same now
    this.sync();
    return true;
  }

  /** Rename the current user preset, after the dialog's yes. */
  async rename(): Promise<boolean> {
    const index = this.current;
    if (!this.storable || index === null) return false;
    const answer = await this.ask<'rename'>({ kind: 'rename', index, label: presetLabel(index), name: this.presetName(index) });
    if (!answer || !isValidName(answer.name) || answer.name === this.presetName(index) || this.current !== index) return false;
    const done = await this.run(`Renaming ${presetLabel(index)}`, (client) => client.renamePreset(index, answer.name, { confirm: true }));
    return done !== undefined;
  }

  /**
   * Copy a stored preset onto a user preset (SB-019). The dialog names the source, lets the user choose the
   * destination and warns that it is overwritten; only its yes leads to the write. The pedal copies what is stored,
   * not unsaved changes, and leaves its live sound alone: when the destination is the current preset, the editor
   * says so and selects nothing by itself.
   */
  async copy(source: number): Promise<boolean> {
    if (!this.ready || !Number.isInteger(source) || source < 0 || source >= PRESET_COUNT) return false;
    const label = presetLabel(source);
    const answer = await this.ask<'copy'>({ kind: 'copy', source, label, name: this.presetName(source), unsaved: source === this.current && this.dirty === true, current: this.current, names: this.names.slice() });
    if (!answer) return false;
    const { destination } = answer;
    if (!Number.isInteger(destination) || destination < 0 || destination >= USER_PRESET_COUNT || destination === source) return false;
    const target = presetLabel(destination);
    const done = await this.run(`Copying ${label} onto ${target}`, (client) => client.copyPreset(destination, source, { confirm: true }));
    if (done === undefined) return false;
    this.note(`Copied ${label} onto ${target}; the preset names were read again.`);
    if (done.destinationIsCurrent && done.liveEqualsStored === false) {
      // what the pedal plays is no longer what is stored under the current preset
      this.local = true;
      this.notice = `${label} was copied onto ${target}. ${target} is the current preset, and the pedal still plays the sound it had: a copy changes what is stored, not the live sound. Select ${target} again to hear the copy; that discards the sound playing now.`;
    }
    this.sync();
    return true;
  }

  // ---------------------------------------------------------------------------------------------------------------
  // The live sound

  moduleOn(module: number): boolean {
    return !!this.live && ((this.live.enabledMask >>> module) & 1) === 1;
  }

  setModule(module: number, on: boolean) {
    return this.edit(`Switching a module ${on ? 'on' : 'off'}`, (client) => client.setModule(module, on));
  }

  /** The AMP uses Clone (true) or its amp models (false). */
  setAmpClone(useClone: boolean) {
    return this.edit('Switching the AMP mode', (client) => client.setAmpMode(useClone));
  }

  /** Effects and parameters can be changed: there is a catalogue that knows their numbers and ranges. */
  get canEditEffects() {
    return this.ready && this.index !== null;
  }

  setEffect(module: number, effect: number) {
    // choosing the effect the module already has changes nothing on the pedal: nothing is sent
    if (!this.index?.effect(module, effect) || this.live?.effects[module] === effect) return Promise.resolve(undefined);
    return this.edit('Choosing an effect', (client) => client.setEffect(module, effect));
  }

  /** The value of a parameter as the slider shows it: the one being dragged, else the pedal's. */
  paramValue(module: number, parameter: number): number {
    return this.edits[`p${module}.${parameter}`] ?? this.live?.values[module]?.[parameter] ?? 0;
  }

  /**
   * Set a parameter of the module's current effect. `final`: the slider was released, read the value back.
   *
   * Only what the catalogue lists for the effect the module has now is sent, and only inside its range: the pedal
   * writes a parameter number the effect does not have into the effect's parameter 0, and clamps a value outside
   * the range (SB-014). The library refuses both as well; this keeps a control that is out of date (the effect was
   * just changed on the pedal) from producing an error message.
   */
  setParameter(module: number, param: CatalogParam, value: number, final: boolean) {
    const effect = this.live && this.index?.effect(module, this.live.effects[module]);
    // a parameter the catalogue knows by number only is shown, not changed
    if (!effect?.params.some((p) => p.id === param.id) || param.name === null || !Number.isFinite(value)) return Promise.resolve(undefined);
    const synced = param.sync != null && this.live?.values[module]?.[param.sync] === 1;
    const send = synced ? Math.min(NOTE_DIVISIONS.length - 1, Math.max(0, Math.round(value))) : snap(param, value);
    return this.stream(`p${module}.${param.id}`, send, final, (v, last) =>
      this.edit(`Setting ${paramName(param)}`, (client) => client.setParameter(module, param.id, v, { readBack: last })));
  }

  /** Turn the Sync switch that governs `param` on or off; the pedal then puts a note division or the default into it. */
  setSync(module: number, param: CatalogParam, sync: boolean) {
    return this.edit(`Switching Sync ${sync ? 'on' : 'off'}`, (client) => client.setSynced(module, param.id, { sync }));
  }

  /** Move a module one place in the chain; DRV, AMP, IR and EQ move together. */
  moveModule(module: number, direction: -1 | 1) {
    const order = this.live && moveModule(this.live.chain, module, direction);
    if (!order) return Promise.resolve(undefined);
    return this.edit('Changing the chain order', (client) => client.setChain(order));
  }

  /** Whether `module` is assigned to a footswitch (0 left, 1 right), as the live sound says. */
  footswitchHas(footswitch: number, module: number): boolean {
    return !!this.live && (((this.live.footswitchMasks[footswitch] ?? 0) >>> module) & 1) === 1;
  }

  /**
   * Whether the editor offers this change of a footswitch's modules (SB-027). Removing is always offered. Assigning
   * is offered for a module that is on neither footswitch: a module on both at once was never tried on a pedal.
   */
  canAssignFootswitch(footswitch: number, module: number, assigned: boolean): boolean {
    if (!this.live || ![0, 1].includes(footswitch) || !Number.isInteger(module) || module < 0 || module >= CLONE_MODULE) return false;
    if (this.footswitchHas(footswitch, module) === assigned) return false;
    return !assigned || !this.footswitchHas(1 - footswitch, module);
  }

  /**
   * Assign a module to one of the pedal's two footswitches, or remove it (`11 4D`). A live write like a module
   * switch: part of the preset's unsaved changes, stored only by a save. The live sound is read back afterwards,
   * so the panel shows what the pedal holds.
   */
  assignFootswitch(footswitch: number, module: number, assigned: boolean) {
    if (!this.canAssignFootswitch(footswitch, module, assigned)) return Promise.resolve(undefined);
    const what = `${assigned ? 'Assigning' : 'Removing'} ${MODULES[module]} ${assigned ? 'to' : 'from'} the ${footswitch === 0 ? 'left' : 'right'} footswitch`;
    return this.edit(what, (client) => client.assignFootswitch(footswitch, module, assigned));
  }

  get volume(): number {
    return this.edits.volume ?? this.live?.volume ?? 0;
  }

  setVolume(volume: number, final: boolean) {
    return this.stream('volume', Math.round(volume), final, (v, last) => this.edit('Setting the preset volume', (client) => client.setPresetVolume(v, { readBack: last })));
  }

  get tempo(): number {
    return this.edits.tempo ?? this.live?.bpm ?? 120;
  }

  setTempo(bpm: number, final: boolean) {
    const value = Math.min(TEMPO_MAX, Math.max(TEMPO_MIN, Math.round(bpm)));
    return this.stream('tempo', value, final, (v, last) => this.edit('Setting the tempo', (client) => client.setTempo(v, { readBack: last })));
  }

  /** One tap; from the second tap on the pedal reports the tempo it worked out. */
  tap() {
    return this.run('Tap tempo', (client) => client.tapTempo());
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Tuner, looper and drum machine: control changes. The pedal never reports their state.

  setTuner(open: boolean) {
    return this.run(`${open ? 'Opening' : 'Closing'} the tuner`, (client) => client.setTuner(open));
  }

  setLooperScreen(open: boolean) {
    return this.run(`${open ? 'Opening' : 'Closing'} the looper screen`, (client) => client.setLooperScreen(open));
  }

  setDrumEditor(open: boolean) {
    return this.run(`${open ? 'Opening' : 'Closing'} the drum editor`, (client) => client.setDrumEditor(open));
  }

  setDrumPlaying(playing: boolean) {
    return this.run(`${playing ? 'Starting' : 'Stopping'} the drums`, (client) => client.setDrumPlaying(playing));
  }

  setDrumRhythm(rhythm: number) {
    return this.run('Choosing the drum rhythm', (client) => client.setDrumRhythm(rhythm));
  }

  get drumVolume(): number | null {
    return this.edits.drumVolume ?? this.unreported.drums.volume;
  }

  setDrumVolume(volume: number) {
    return this.stream('drumVolume', Math.round(volume), true, (v) => this.run('Setting the drum volume', (client) => client.setDrumVolume(v)));
  }

  // The looper (SB-018). No read shows it, so the panel shows what was last sent and says so.

  looperRecord() {
    return this.run('Looper: record', (client) => client.looperRecord());
  }

  looperPlay() {
    return this.run('Looper: play', (client) => client.looperPlay());
  }

  looperStop() {
    return this.run('Looper: stop', (client) => client.looperStop());
  }

  /** Delete the loop, after the dialog's yes: the recording cannot be brought back. */
  async deleteLoop(): Promise<boolean> {
    if (!this.ready) return false;
    const ok = await this.ask<'deleteLoop'>({ kind: 'deleteLoop' });
    if (!ok) return false;
    const done = await this.run('Looper: delete', async (client) => {
      await client.looperDelete({ confirm: true });
      return true;
    });
    return done === true;
  }

  get looperRecordVolume(): number | null {
    return this.edits.looperRecordVolume ?? this.unreported.looper.recordVolume;
  }

  setLooperRecordVolume(volume: number) {
    return this.stream('looperRecordVolume', Math.round(volume), true, (v) => this.run('Setting the looper’s record volume', (client) => client.setLooperRecordVolume(v)));
  }

  get looperPlayVolume(): number | null {
    return this.edits.looperPlayVolume ?? this.unreported.looper.playVolume;
  }

  setLooperPlayVolume(volume: number) {
    return this.stream('looperPlayVolume', Math.round(volume), true, (v) => this.run('Setting the looper’s play volume', (client) => client.setLooperPlayVolume(v)));
  }

  setLooperPlacement(placement: 'pre' | 'post') {
    return this.run(`Putting the looper ${placement === 'pre' ? 'before' : 'after'} the effects`, (client) => client.setLooperPlacement(placement));
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Global settings

  /**
   * Read the global settings again: one read (`12 10`), nothing else. The pedal does not report changes made in
   * its own menu or with its volume knob, so the settings panel does this every time it opens (SB-026).
   */
  refreshSettings() {
    return this.run('Reading the settings', (client) => client.readSettings());
  }

  /**
   * Write staged changes of the global settings. They are stored on the pedal at once, so the dialog lists every
   * one first; only its yes leads to the writes. The jack type goes first: the targets depend on it.
   */
  async writeSettings(changes: SettingChange[]): Promise<boolean> {
    if (!this.ready || changes.length === 0) return false;
    const ok = await this.ask<'settings'>({ kind: 'settings', changes: plain(changes) });
    if (!ok) return false;
    const ordered = [...changes].sort((a, b) => Number(b.key === 'jackType') - Number(a.key === 'jackType'));
    for (const change of ordered) {
      const done = await this.run(`Writing ${change.label}`, (client) => {
        if (change.key === 'expression') return client.setExpressionTarget(change.to, { confirm: true });
        if (change.key.startsWith('footswitch:')) return client.setFootswitchTarget(Number(change.key.slice(11)), change.to, { confirm: true });
        return client.writeSetting(change.key, change.to, { confirm: true });
      });
      if (done === undefined) return false;
    }
    return true;
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Backups: reads only

  /** Reads all 100 stored presets. Null when it was stopped or failed. */
  async readAllPresets(what: string): Promise<StoredPreset[] | null> {
    if (!this.ready || this.progress) return null;
    this.cancelRead = false;
    this.progress = { what, done: 0, total: PRESET_COUNT };
    const presets: StoredPreset[] = [];
    try {
      for (let index = 0; index < PRESET_COUNT; index++) {
        if (this.cancelRead) return null;
        const stored = await this.run(`Reading ${presetLabel(index)}`, (client) => client.readStored(index));
        if (!stored) return null;
        presets.push({ index, name: stored.name, preset: stored.preset });
        this.progress = { what, done: index + 1, total: PRESET_COUNT };
        await new Promise((resolve) => setTimeout(resolve, 0)); // let the page draw the progress and take a click on Stop
      }
      return presets;
    } finally {
      this.progress = null;
    }
  }

  stopReading() {
    this.cancelRead = true;
  }

  /** All presets of the pedal as a backup. */
  async backup(): Promise<{ filename: string; backup: BackupFile } | null> {
    const presets = await this.readAllPresets('Reading the presets');
    if (!presets) return null;
    const created = new Date();
    const backup = makeBackup(presets, { created, app: APP_VERSION, firmware: this.settings?.firmwareText ?? null });
    this.note(`Backup: read ${presets.length} presets from the pedal.`);
    return { filename: backupFilename(created), backup };
  }

  /** A backup against what the pedal holds now. */
  async compare(backup: BackupFile): Promise<CompareRow[] | null> {
    const presets = await this.readAllPresets('Comparing with the pedal');
    return presets ? compareBackup(backup, presets, this.index) : null;
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Self-test

  /**
   * Reads the pedal's state twice and compares; with `writes`, also changes the preset volume and the tempo by one
   * step, reads them back and puts them back. Nothing is stored, but the pedal marks the preset as changed.
   */
  async runSelfTest(writes: boolean): Promise<void> {
    const client = this.conn?.client;
    if (!client || !this.ready) return;
    const results: SelfTestResult[] = [];
    this.selfTest = results;
    const add = (r: SelfTestResult) => {
      results.push(r);
      this.selfTest = [...results];
    };
    const check = async (name: string, test: () => Promise<string>) => {
      try {
        add({ name, status: 'pass', detail: await test() });
      } catch (e) {
        add({ name, status: 'fail', detail: errorText(e) });
      }
    };
    await check('Current preset', async () => `${presetLabel(await client.readCurrentPreset())}`);
    await check('Live buffer, read twice', async () => {
      const a = await client.readLive();
      const b = await client.readLive();
      if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error('two reads in a row differ');
      return `${a.live.moduleCount} modules, volume ${a.live.volume}, ${a.live.bpm} BPM`;
    });
    await check('Global settings', async () => `firmware ${(await client.readSettings()).firmwareText}`);
    await check('Preset names', async () => `${(await client.readNames()).length} names`);
    const index = this.current;
    if (index !== null) await check(`Stored preset ${presetLabel(index)}`, async () => `"${(await client.readStored(index)).name}"`);
    if (!writes || !this.live) {
      add({ name: 'Live writes', status: 'skip', detail: 'not asked for' });
    } else {
      const cycle = async (unit: string, original: number, changed: number, set: (v: number) => Promise<Preset | null>, get: (p: Preset) => number) => {
        try {
          const live = await set(changed);
          if (!live || get(live) !== changed) throw new Error(`sent ${changed}, the pedal reads ${live ? get(live) : 'nothing'}`);
          return `${original} → ${changed} → ${original} ${unit}`.trim();
        } finally {
          const back = await set(original);
          if (!back || get(back) !== original) throw new Error(`putting ${original} back did not work: set it by hand`);
        }
      };
      const { volume, bpm } = this.live;
      await check('Preset volume, set and put back', () => cycle('', volume, volume < 100 ? volume + 1 : volume - 1, (v) => client.setPresetVolume(v), (p) => p.volume));
      await check('Tempo, set and put back', () => cycle('BPM', bpm, bpm < TEMPO_MAX ? bpm + 1 : bpm - 1, (v) => client.setTempo(v), (p) => p.bpm));
    }
    if (writes) this.changedHere();
    this.sync();
    this.note(`Self-test: ${results.filter((r) => r.status === 'pass').length} passed, ${results.filter((r) => r.status === 'fail').length} failed.`, results.some((r) => r.status === 'fail'));
  }

  // ---------------------------------------------------------------------------------------------------------------
  // The catalogue file

  /**
   * Keep a catalogue file in this browser and use it at once, also for the pedal that is connected (SB-021).
   * Throws when it is not a catalogue.
   */
  async loadCatalogFile(text: string): Promise<CatalogFile> {
    const file = saveUserCatalog(text);
    await this.applyCatalog();
    return file;
  }

  async removeCatalogFile() {
    clearUserCatalog();
    await this.applyCatalog();
  }

  /**
   * The catalogue to use has changed: choose again, as a connection does, and draw with it. Nothing is sent to a
   * pedal for this: the live sound already holds the effect numbers and values, and only their names, ranges and
   * what the library lets through come from the catalogue. The demo's pedal is made from its catalogue, so the
   * demo starts anew.
   */
  private async applyCatalog() {
    const kind = this.kind;
    if (!kind || this.status === 'connecting') return; // nothing shown yet: the connection chooses
    if (kind === 'simulated') return void (await this.connect('simulated'));
    const conn = this.conn;
    const { catalog, origin } = await chooseCatalog(kind, this.shipped);
    if (this.conn !== conn || this.kind !== kind) return;
    this.catalog = catalog;
    this.catalogOrigin = origin;
    this.index = catalog ? indexOf(catalog) : null;
    this.edits = {};
    this.jobs.clear();
    const library = forLibrary(catalog);
    if (conn) conn.client.catalog = library ? indexCatalog(library) : null;
    this.note(origin === 'none' ? 'No effect catalogue: effects and parameters are shown as numbers.' : `Effect catalogue: ${this.catalogTitle()}, in use from now on.`);
  }
}

export const editor = new Editor();

/** The settings the panel offers, with how each is shown. Ranges are those of the protocol library's table. */
export interface SettingControl {
  key: string;
  label: string;
  kind: 'range' | 'switch' | 'choice';
  min: number;
  max: number;
  unit?: string;
  options?: string[];
  help?: string;
}

const range = (key: string, label: string, unit?: string, help?: string): SettingControl => {
  const [min, max] = SETTING_BY_KEY.get(key)!.write!;
  return { key, label, kind: 'range', min, max, unit, help };
};
const toggle = (key: string, label: string, help?: string): SettingControl => ({ key, label, kind: 'switch', min: 0, max: 1, options: ['Off', 'On'], help });

export const SETTING_CONTROLS: SettingControl[] = [
  range('masterVolume', 'Master volume'),
  range('brightness', 'Display brightness'),
  range('inputLevel', 'Input level', 'dB'),
  range('usbRecordLevel', 'USB record level', 'dB'),
  range('monitorLevel', 'Monitor level', 'dB'),
  range('bluetoothRecordLevel', 'Bluetooth record level', 'dB'),
  { key: 'usbRecordMode', label: 'USB records', kind: 'choice', min: 0, max: 1, options: ['Dry signal', 'Wet signal'] },
  toggle('reAmp', 'Re-amp'),
  toggle('eco', 'Energy saving'),
  toggle('powerConfirm', 'Confirm before power off'),
  toggle('batteryOnly', 'Battery-only mode'),
  { key: 'jackType', label: 'EXP/FS jack', kind: 'choice', min: JACK.expression, max: JACK.dualFootswitch, options: ['Expression pedal', 'Single footswitch', 'Dual footswitch'] },
];

/** The target controls that belong to a jack type; they are written with their own messages. */
export function targetControls(jackType: number): SettingControl[] {
  const fs = (slot: number, label: string): SettingControl => ({ key: `footswitch:${slot}`, label, kind: 'choice', min: 0, max: FOOTSWITCH_TARGETS.length - 1, options: [...FOOTSWITCH_TARGETS] });
  if (jackType === JACK.expression) return [{ key: 'expression', label: 'Expression pedal controls', kind: 'choice', min: 0, max: EXPRESSION_TARGETS.length - 1, options: [...EXPRESSION_TARGETS] }];
  if (jackType === JACK.singleFootswitch) return [fs(0, 'External footswitch')];
  if (jackType === JACK.dualFootswitch) return [fs(2, 'External footswitch 1'), fs(4, 'External footswitch 2')];
  return [];
}

/** The value a settings control shows, from the settings as read. */
export function settingValue(settings: Settings, key: string): number {
  if (key === 'expression') return (settings.values.expression as number[])[1];
  if (key.startsWith('footswitch:')) return (settings.values.footswitchTargets as number[])[Number(key.slice(11)) / 2];
  return settings.values[key] as number;
}

export function settingText(control: SettingControl, value: number): string {
  if (control.options) return control.options[value - control.min] ?? String(value);
  return control.unit ? `${value > 0 && control.min < 0 ? '+' : ''}${value} ${control.unit}` : String(value);
}
