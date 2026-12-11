// What to do when the pedal stops answering, in the order to try it. On a pedal, the second run of the editor
// (docs/decisions.md, SB-024) saw two kinds of silence that Reconnect does not end: after a replug the pedal itself
// answered nobody until it was switched off and on, and a browser that was running while the computer's MIDI service
// was restarted kept listing the port but got no answers until the browser was restarted.

export interface Remedy {
  /** What to do, as the banner's list shows it in bold. */
  step: string;
  /** What it does, or what to know before doing it. */
  note: string;
}

export const SILENCE_REMEDIES: readonly Remedy[] = [
  { step: 'Reconnect', note: 'The editor leaves the MIDI port alone for a few seconds, then connects again. Close other programs that use the pedal first.' },
  { step: 'Switch the pedal off and on', note: 'The editor connects again when the pedal is back. Unsaved changes to the current preset are gone then.' },
  { step: 'Restart the browser', note: 'Close all its windows, not only this tab, then open this page again.' },
];

/** The same three, as one sentence for the activity log. */
export const SILENCE_ADVICE = 'Try in this order: Reconnect; switch the pedal off and on; restart the browser.';
