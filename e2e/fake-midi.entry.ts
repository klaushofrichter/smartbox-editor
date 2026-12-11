// A simulated Smart Box behind the browser's WebMIDI, for the browser tests: built into one script
// (e2e/global-setup.ts) and injected before the editor loads, it replaces navigator.requestMIDIAccess. The editor then
// runs its real connection code (src/lib/device.ts, the library's WebMIDI adapter and client) against the library's
// simulated pedal, which answers frame by frame, one frame a millisecond, as the hardware does. Nothing here ships
// with the editor.
//
//   window.__pedalOptions   set by the test before this script: see FakeOptions
//   window.__pedal.sim      the SimulatedPedal: hand.*, faults.*, received, rejected, dangerous, ruleBreaks, presets…
//   window.__pedal.unplug() the USB cable is pulled: the ports stay listed as disconnected, as in Chrome
//   window.__pedal.plug()   the pedal is plugged in (again, or for the first time with `absent`)
//   window.__pedal.inject(hex)  a message arrives that the editor did not ask for (another program on the port)
//   window.__pedal.requests how often the page asked for MIDI access
//   window.__pedal.queries  how often the page asked whether MIDI is already allowed
//
// The permission is as in Chrome: "prompt" until a request for MIDI access succeeds (the test's click stands for the
// visitor's yes), "granted" from the start with `granted` (a visitor who allowed it on an earlier visit), "denied"
// with `denied`. navigator.permissions.query is replaced for the name "midi" only.
import { SimulatedPedal } from '../src/lib/protocol/sim/pedal.js';
import { encodeMessage, fromHex } from '../src/lib/protocol/index.js';
import { createDemoState } from '../src/lib/demo';
import demoCatalog from '../src/lib/catalog/demo-catalog.json';
import publicCatalog from '../src/lib/catalog/public-catalog.json';

export interface FakeOptions {
  /** No pedal plugged in (yet: `plug()` plugs it in later). */
  absent?: boolean;
  /** The browser already allows MIDI with System Exclusive for this page, from an earlier visit. */
  granted?: boolean;
  /** Another program holds the pedal's ports: they are listed but cannot be opened. */
  busy?: boolean;
  /** The pedal has the effects of the catalogue shipped with the app (default: those of the invented test catalogue). */
  realCatalog?: boolean;
  /** The browser refuses MIDI with System Exclusive. */
  denied?: boolean;
  /** Two pedals are connected. */
  two?: boolean;
  /** The pedal's current preset at connect, 0-99. */
  current?: number;
  /** The pedal knows no effect catalogue: effect numbers are taken as they come. */
  noCatalog?: boolean;
}

type Listener = (event: { data?: Uint8Array; port?: unknown }) => void;

class FakePort {
  state = 'connected';
  connection = 'closed';
  manufacturer = 'Simulated';
  private listeners = new Map<string, Set<Listener>>();
  constructor(readonly type: 'input' | 'output', readonly name: string, readonly id: string) {}
  addEventListener(type: string, listener: Listener) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(listener);
  }
  removeEventListener(type: string, listener: Listener) {
    this.listeners.get(type)?.delete(listener);
  }
  emit(type: string, event: { data?: Uint8Array } = {}) {
    for (const listener of Array.from(this.listeners.get(type) ?? [])) listener({ ...event, port: this });
  }
  async open() {
    if (options.busy) throw new DOMException('the port is in use', 'InvalidAccessError');
    if (this.state !== 'connected') throw new DOMException('the port is not connected', 'InvalidAccessError');
    this.connection = 'open';
    return this;
  }
  async close() {
    this.connection = 'closed';
    return this;
  }
}

const options: FakeOptions = (window as unknown as { __pedalOptions?: FakeOptions }).__pedalOptions ?? {};
const pedalCatalog = options.realCatalog ? publicCatalog : demoCatalog;
const catalog = options.noCatalog ? undefined : pedalCatalog;
const state = createDemoState(pedalCatalog as never);
state.current = options.current ?? 0;
const sim = new SimulatedPedal({ catalog: catalog as never, state });

const input = new FakePort('input', 'Smart Box', 'in-1');
const output = Object.assign(new FakePort('output', 'Smart Box', 'out-1'), {
  send(bytes: Uint8Array) {
    if (output.state !== 'connected') throw new DOMException('the port is not connected', 'InvalidStateError');
    sim.send(Uint8Array.from(bytes));
  },
});
sim.connect((bytes: Uint8Array) => {
  if (input.state === 'connected' && input.connection === 'open') input.emit('midimessage', { data: bytes });
});

/** The pedal's ports are known to the browser: from the first time it was plugged in. */
let listed = !options.absent;
if (options.absent) input.state = output.state = 'disconnected';
let permission: 'granted' | 'prompt' | 'denied' = options.denied ? 'denied' : options.granted ? 'granted' : 'prompt';

/** Every MIDIAccess the page got: each hears about ports that come and go. */
const accesses: { emit(): void }[] = [];
const portsChanged = () => {
  input.emit('statechange');
  output.emit('statechange');
  for (const access of accesses) access.emit();
};

const handle = {
  sim,
  requests: 0,
  queries: 0,
  unplug() {
    input.state = output.state = 'disconnected';
    input.connection = output.connection = 'closed';
    portsChanged();
  },
  plug() {
    listed = true;
    input.state = output.state = 'connected';
    portsChanged();
  },
  inject(hex: string) {
    for (const wire of encodeMessage(fromHex(hex))) input.emit('midimessage', { data: wire });
  },
};
(window as unknown as { __pedal: typeof handle }).__pedal = handle;

const second = [new FakePort('input', 'Smart Box', 'in-2'), new FakePort('output', 'Smart Box', 'out-2')];
// other MIDI devices on the computer must be left alone
const other = [new FakePort('input', 'Some Keyboard', 'in-9'), new FakePort('output', 'Some Keyboard', 'out-9')];

Object.defineProperty(navigator, 'requestMIDIAccess', {
  configurable: true,
  value: async (asked?: { sysex?: boolean }) => {
    handle.requests++;
    if (permission === 'denied') throw new DOMException('Permission denied', 'NotAllowedError');
    if (!asked?.sysex) throw new DOMException('the editor must ask for System Exclusive', 'SecurityError');
    permission = 'granted';
    sim.open(); // a freshly started MIDI server answers 14 08 01 a moment after the port is opened
    const listeners = new Set<() => void>();
    const ports = (index: 0 | 1) => {
      const present = [...(listed ? [[input, output][index]] : []), ...(options.two ? [second[index]] : []), other[index]];
      return new Map(present.map((p) => [p.id, p]));
    };
    const access = {
      sysexEnabled: true,
      get inputs() {
        return ports(0);
      },
      get outputs() {
        return ports(1);
      },
      addEventListener: (type: string, listener: () => void) => void (type === 'statechange' && listeners.add(listener)),
      removeEventListener: (_type: string, listener: () => void) => void listeners.delete(listener),
      emit: () => Array.from(listeners).forEach((listener) => listener()),
    };
    accesses.push(access);
    return access;
  },
});

// "Is MIDI with System Exclusive already allowed?" The page may ask for MIDI access without a click only after a yes.
const permissions = navigator.permissions;
const realQuery = permissions?.query?.bind(permissions);
if (permissions) {
  Object.defineProperty(permissions, 'query', {
    configurable: true,
    value: async (descriptor: { name: string; sysex?: boolean }) => {
      if (descriptor?.name !== 'midi') return realQuery!(descriptor as PermissionDescriptor);
      handle.queries++;
      return { name: 'midi', state: permission };
    },
  });
}
