// Hardware status: what has been tried on a real Smart Box, and what only against the simulated pedal. Shown in
// the About panel, so nobody has to guess how far to trust a button. Update it with every hardware finding
// (and docs/decisions.md with it).

/** One line for the footer and the top of the About panel. */
export const HARDWARE_SUMMARY =
  'Verified on a pedal from Chrome on 11 December 2026 (firmware V1.0.5, editor versions 2026.12.10.2 and 2026.12.11.1): connecting, also by itself, following the pedal, selecting presets, modules, effects and parameters, chain order, preset volume, save and rename, a global setting, a backup, tuner, looper screen and drum buttons. Plugging the pedal in again works, but the pedal can stop answering after a replug until it is switched off and on (seen once in two). Tried only against a simulated pedal so far: copying a preset, the looper controls, drum rhythm and volume with the drum editor closed, footswitch assignment, and the three states of the unsaved-changes button.';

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
  { what: 'Following the pedal', status: 'pedal', note: 'Both runs: a footswitch that switches a module, preset changes, a module button and a parameter knob turned by hand (each step) showed in the editor at once.' },
  { what: 'What the pedal never reports', status: 'pedal', note: 'Seen in the second run: the master volume turned by hand is not reported, so the settings panel reads the settings each time it opens. Bluetooth switched on or off on the pedal is not reported either, and the settings read the same in both states: the editor cannot show it.' },
  { what: 'Writing from the browser: live changes', status: 'pedal', note: 'Same run, each acknowledged by the pedal and read back: selecting a preset, preset volume, a module on and off, choosing an effect (the editor showed the pedal’s defaults for it), a parameter. The tempo, which travels in the same message as the preset volume, was not changed in that run.' },
  { what: 'Writing from the browser: save and rename', status: 'pedal', note: 'Same run, on one user preset that was the current preset, through the editor’s dialogs: saved, renamed and put back; afterwards all 100 stored presets equalled the backup made before.' },
  { what: 'Tuner, looper screen, drum editor, drum Play and Stop', status: 'pedal', note: 'First run: each button did on the pedal what it says.' },
  { what: 'Drum rhythm and volume', status: 'simulator', note: 'Sent to a pedal by a native program, with the pedal’s drum editor open and closed. From this editor with the drum editor closed they are tested only against the simulated pedal.' },
  { what: 'Looper: record, play, stop, delete, volumes, Pre/Post', status: 'simulator', note: 'A native program sent each to a pedal with its looper screen open, and the pedal did it (one sequence; Record on an empty looper, Delete on a stopped one). From this editor they are tested only against the simulated pedal. The pedal reports nothing about the looper.' },
  { what: 'Copying a preset', status: 'simulator', note: 'A native program copied a factory preset onto a user preset that was not the current one; the copy equalled the source and the pedal’s live sound stayed. From this editor it is tested only against the simulated pedal; copying onto the current preset and copying a user preset have not been tried on a pedal at all.' },
  { what: 'Chain order', status: 'pedal', note: 'Second run (editor version 2026.12.11.1): a module moved one place towards the input and back from the editor; each write was acknowledged and the live sound afterwards was as before.' },
  { what: 'Footswitch assignment', status: 'simulator', note: 'A native program assigned a module to the left footswitch of a pedal and removed it; the pedal showed it and reported an assignment made by hand. The editor’s footswitch panel is tested only against the simulated pedal. A module on both footswitches at once has not been tried on a pedal at all, so the editor does not offer it.' },
  { what: 'Asking before unsaved changes are left', status: 'pedal', note: 'Second run: with changes on the current preset, selecting another one asked first (“Discard and switch”), before anything was sent.' },
  { what: 'The unsaved-changes button’s three states', status: 'simulator', note: 'No button while the preset is known to have no changes, “Review unsaved changes” while it has some, “Compare with the stored preset” while the pedal has not said: newer than the second run, tested only against the simulated pedal.' },
  { what: 'Global settings from the editor', status: 'pedal', note: 'Second run: the display brightness was changed by one step and back through the settings panel; each time the question listed the one change, the write was acknowledged and the settings were read again. A native program wrote both ends of each range to a pedal and read them back: brightness 0 and 10, master volume 0 and 100, the input, record and monitor levels −20 and 20 dB. The editor offers those ranges and nothing beyond them.' },
  { what: 'Backups from the editor', status: 'pedal', note: 'Second run: “Back up the pedal now” sent 100 reads and nothing else, and every preset in the file equalled the same preset of a backup made by a native program the day before. Comparing a backup with the pedal is tested only against the simulated pedal.' },
  { what: 'Values outside a range, parameters an effect does not have', status: 'pedal', note: 'Tried on a pedal by a native program: it clamps a value outside the range, and it writes a parameter number the current effect does not have into the effect’s first parameter. The editor sends neither: the protocol library refuses both.' },
  { what: 'Connecting by itself', status: 'pedal', note: 'Second run: with the page allowed to use MIDI, the editor connected when it was opened, without a click, with the reads of a connection and nothing else.' },
  { what: 'Unplugging and plugging in again', status: 'pedal', note: 'Second run, two tries. Unplugging showed the “not connected” warning at once, both times. Plugged in again, the editor connected by itself. It works, but the pedal can stop answering after a replug until it is switched off and on (seen once in two): the editor asked once, stopped sending and said so, and nothing stored on the pedal was harmed.' },
  { what: 'The effect catalogue', status: 'pedal', note: 'Each effect of the shipped catalogue was selected on a pedal by a native program; the defaults were read from it and both ends of the ranges were stored as written (one default, the noise gate’s, could not be measured). From the editor, one effect and one parameter were changed on a pedal with this catalogue.' },
  { what: 'Other firmware versions, Windows, Linux, Edge', status: 'unknown', note: 'Not tried.' },
];

export const STATUS_LABEL: Record<StatusRow['status'], string> = {
  pedal: 'Verified on a pedal',
  simulator: 'Simulator only',
  unknown: 'Not tried',
};
