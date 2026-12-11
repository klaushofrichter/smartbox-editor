// Hardware status: what has been tried on a real Smart Box, and what only against the simulated pedal. Shown in
// the About panel, so nobody has to guess how far to trust a button. Update it with every hardware finding
// (and docs/decisions.md with it).

/** One line for the footer and the top of the About panel. */
export const HARDWARE_SUMMARY =
  'Receiving the pedal’s messages in Chrome is verified on a pedal. Sending from a browser is not: everything this editor sends has so far been tested only against a simulated pedal.';

export interface StatusRow {
  what: string;
  /** pedal: verified on a Smart Box; simulator: only against the simulated pedal; unknown: not tried at all. */
  status: 'pedal' | 'simulator' | 'unknown';
  note: string;
}

export const HARDWARE_STATUS: StatusRow[] = [
  { what: 'The messages themselves', status: 'pedal', note: 'Every read, live write, save, rename, setting and control change this editor uses was sent to a Smart Box (firmware V1.0.5, USB) by a native program on a Mac and checked there.' },
  { what: 'Receiving in the browser', status: 'pedal', note: 'Chrome on a Mac received the pedal’s reports and answers through WebMIDI with System Exclusive, complete and in order.' },
  { what: 'Sending from the browser', status: 'simulator', note: 'No message has been sent to a pedal from a browser yet. The first connection, the four reads it makes and every button in this editor are tested only against the simulated pedal.' },
  { what: 'The editor’s screens and dialogs', status: 'simulator', note: 'Preset list, modules, chain, save and rename, settings, backups: browser tests against the simulated pedal, which answers as the protocol specification describes the hardware.' },
  { what: 'Global settings over their full range', status: 'simulator', note: 'On the pedal each setting was changed by one step and restored. The ranges offered here come from published sources.' },
  { what: 'Other firmware versions, Windows, Linux, Edge', status: 'unknown', note: 'Not tried.' },
];

export const STATUS_LABEL: Record<StatusRow['status'], string> = {
  pedal: 'Verified on a pedal',
  simulator: 'Simulator only',
  unknown: 'Not tried',
};
