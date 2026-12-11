// Hardware status: what has been tried on a real Smart Box, and what only against the simulated pedal. Shown in
// the About panel, so nobody has to guess how far to trust a button. Update it with every hardware finding
// (and docs/decisions.md with it).

/** One line for the footer and the top of the About panel. */
export const HARDWARE_SUMMARY =
  'Verified on a pedal from Chrome on 11 December 2026 (firmware V1.0.5, editor version 2026.12.10.2): connecting, following the pedal, selecting presets, modules, effects and parameters, preset volume, save and rename, tuner, looper screen and drum buttons. Tried only against a simulated pedal so far: copying a preset, the looper controls, chain order, footswitch assignment, global settings and backups from the editor, and connecting by itself.';

export interface StatusRow {
  what: string;
  /** pedal: verified on a Smart Box; simulator: only against the simulated pedal; unknown: not tried at all. */
  status: 'pedal' | 'simulator' | 'unknown';
  note: string;
}

export const HARDWARE_STATUS: StatusRow[] = [
  { what: 'The messages themselves', status: 'pedal', note: 'Every read, live write, save, rename, copy, setting and control change this editor uses was sent to a Smart Box (firmware V1.0.5, USB) by a native program on a Mac and checked there.' },
  { what: 'Receiving in the browser', status: 'pedal', note: 'Chrome on a Mac received the pedal’s reports and answers through WebMIDI with System Exclusive, complete and in order.' },
  { what: 'Reading from the browser', status: 'pedal', note: 'This editor (version 2026.12.10.2) in Chrome on a Mac, 11 December 2026: connecting sent the reads of a connection and nothing else, twice; the self-test’s reads all passed; reading a stored preset back after a save worked.' },
  { what: 'Following the pedal', status: 'pedal', note: 'Same run: a footswitch that switches a module and a preset change made on the pedal showed in the editor at once. A parameter knob turned by hand with the editor connected has not been tried.' },
  { what: 'Writing from the browser: live changes', status: 'pedal', note: 'Same run, each acknowledged by the pedal and read back: selecting a preset, preset volume, a module on and off, choosing an effect (the editor showed the pedal’s defaults for it), a parameter. The tempo, which travels in the same message as the preset volume, was not changed in that run.' },
  { what: 'Writing from the browser: save and rename', status: 'pedal', note: 'Same run, on one user preset that was the current preset, through the editor’s dialogs: saved, renamed and put back; afterwards all 100 stored presets equalled the backup made before.' },
  { what: 'Tuner, looper screen, drum editor, drum Play and Stop', status: 'pedal', note: 'Same run: each button did on the pedal what it says. Drum rhythm and volume were sent by a native program, with the pedal’s drum editor open and closed.' },
  { what: 'Looper: record, play, stop, delete, volumes, Pre/Post', status: 'simulator', note: 'A native program sent each to a pedal with its looper screen open, and the pedal did it (one sequence; Record on an empty looper, Delete on a stopped one). From this editor they are tested only against the simulated pedal. The pedal reports nothing about the looper.' },
  { what: 'Copying a preset', status: 'simulator', note: 'A native program copied a factory preset onto a user preset that was not the current one; the copy equalled the source and the pedal’s live sound stayed. From this editor it is tested only against the simulated pedal; copying onto the current preset and copying a user preset have not been tried on a pedal at all.' },
  { what: 'Chain order, footswitch assignment', status: 'simulator', note: 'Sent to a pedal by a native program and checked there; from this editor only against the simulated pedal.' },
  { what: 'Global settings from the editor', status: 'simulator', note: 'A native program wrote both ends of each range to a pedal and read them back: brightness 0 and 10, master volume 0 and 100, the input, record and monitor levels −20 and 20 dB. The editor offers those ranges and nothing beyond them; its settings panel is tested only against the simulated pedal.' },
  { what: 'Backups from the editor', status: 'simulator', note: 'A backup reads the 100 stored presets, with the read the editor used on a pedal after a save. Reading all of them from the editor, and comparing a backup, is tested only against the simulated pedal.' },
  { what: 'Values outside a range, parameters an effect does not have', status: 'pedal', note: 'Tried on a pedal by a native program: it clamps a value outside the range, and it writes a parameter number the current effect does not have into the effect’s first parameter. The editor sends neither: the protocol library refuses both.' },
  { what: 'Connecting by itself, unplugging and plugging in again', status: 'simulator', note: 'With the page allowed to use MIDI, the editor connects when it opens or the pedal is plugged in, with the same reads. That the browser reports a real pedal coming and going as the tests assume has not been tried on a pedal.' },
  { what: 'The effect catalogue', status: 'pedal', note: 'Each effect of the shipped catalogue was selected on a pedal by a native program; the defaults were read from it and both ends of the ranges were stored as written (one default, the noise gate’s, could not be measured). From the editor, one effect and one parameter were changed on a pedal with this catalogue.' },
  { what: 'Other firmware versions, Windows, Linux, Edge', status: 'unknown', note: 'Not tried.' },
];

export const STATUS_LABEL: Record<StatusRow['status'], string> = {
  pedal: 'Verified on a pedal',
  simulator: 'Simulator only',
  unknown: 'Not tried',
};
