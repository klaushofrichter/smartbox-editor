// Hardware status: what has been tried on a real Smart Box, and what only against the simulated pedal. Shown in
// the About panel, so nobody has to guess how far to trust a button. Update it with every hardware finding
// (and docs/decisions.md with it).

/** One line for the footer and the top of the About panel. */
export const HARDWARE_SUMMARY =
  'Receiving in Chrome: verified on a pedal. Sending from Chrome: the four reads the editor makes when it connects are verified on a pedal, through the same protocol library; writes from a browser have not been tried yet, and are so far tested only against a simulated pedal.';

export interface StatusRow {
  what: string;
  /** pedal: verified on a Smart Box; simulator: only against the simulated pedal; unknown: not tried at all. */
  status: 'pedal' | 'simulator' | 'unknown';
  note: string;
}

export const HARDWARE_STATUS: StatusRow[] = [
  { what: 'The messages themselves', status: 'pedal', note: 'Every read, live write, save, rename, setting and control change this editor uses was sent to a Smart Box (firmware V1.0.5, USB) by a native program on a Mac and checked there.' },
  { what: 'Receiving in the browser', status: 'pedal', note: 'Chrome on a Mac received the pedal’s reports and answers through WebMIDI with System Exclusive, complete and in order.' },
  { what: 'Reading from the browser', status: 'pedal', note: 'Chrome on a Mac sent the four reads of a connection (current preset, live sound, settings, preset names) through the same protocol library this editor uses: 80 of 80 were answered, as fast as for a native program.' },
  { what: 'Writing from the browser', status: 'simulator', note: 'No write has been sent to a pedal from a browser yet. Every button in this editor that changes something is tested only against the simulated pedal.' },
  { what: 'The editor’s screens and dialogs', status: 'simulator', note: 'Preset list, modules, chain, save and rename, settings, backups: browser tests against the simulated pedal, which answers as the protocol specification describes the hardware.' },
  { what: 'Global settings over their full range', status: 'pedal', note: 'A native program wrote both ends of each range to a pedal and read them back: brightness 0 and 10, master volume 0 and 100, the input, record and monitor levels −20 and 20 dB. The editor offers those ranges and nothing beyond them.' },
  { what: 'Values outside a range, parameters an effect does not have', status: 'pedal', note: 'Tried on a pedal by a native program: it clamps a value outside the range, and it writes a parameter number the current effect does not have into the effect’s first parameter. The editor sends neither: the protocol library refuses both.' },
  { what: 'Connecting by itself, unplugging and plugging in again', status: 'simulator', note: 'With the page allowed to use MIDI, the editor connects when it opens or the pedal is plugged in, with the same four reads. That the browser reports a real pedal coming and going as the tests assume has not been tried on a pedal.' },
  { what: 'The effect catalogue', status: 'pedal', note: 'Each effect of the shipped catalogue was selected on a pedal by a native program; the defaults were read from it and both ends of the ranges were stored as written (one default, the noise gate’s, could not be measured). Changing effects and parameters from a browser is a write: see above.' },
  { what: 'Other firmware versions, Windows, Linux, Edge', status: 'unknown', note: 'Not tried.' },
];

export const STATUS_LABEL: Record<StatusRow['status'], string> = {
  pedal: 'Verified on a pedal',
  simulator: 'Simulator only',
  unknown: 'Not tried',
};
