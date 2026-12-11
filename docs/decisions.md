# Decisions

Product decisions marked Klaus are binding. New decisions go at the end, in the same format, in the pull request
that acts on them.

- **SB-001 · 2026-12-11 · Klaus** — A web editor for the SONICAKE Smart Box (QME-20), "like the GE150 Pro app"
  (klaushofrichter/ge150pro-editor): same structure, look, wording and features where they make sense for this pedal.
  Public repository, published on GitHub Pages, following the repository rules of Klaus's vault: `main` →
  `production`, Pages from `production` only, the checks `test`, `e2e` and `codeql`, calendar versions with a GitHub
  release per deploy, Dependabot, Conventional Commits.
- **SB-002 · 2026-12-11 · Claude** — The editor talks to the pedal over WebMIDI with System Exclusive, through the
  protocol library of the research repository (copied to `src/lib/protocol/`, never edited here, synced with
  `scripts/sync-protocol.mjs`). WebMIDI with System Exclusive is offered in Chromium browsers (Chrome, Edge) only:
  receiving the pedal's messages there is verified; Firefox's WebMIDI was never tried with the pedal and Safari has
  none. Other browsers get the page with a clear note and the demo.
- **SB-003 · 2026-12-11 · Klaus** — No vendor data in this repository: no catalogue from the vendor's app, no vendor
  images, no manual text, none of the pedal's preset names, no evidence from the research. The app ships an
  invented demo catalogue, marked as such (`src/lib/catalog/demo-catalog.json`). A publishable catalogue (built from
  MIT-licensed SonicMaster data and hardware-verified corrections) is being prepared in the research repository:
  when it exists as `src/lib/catalog/public-catalog.json` the app uses it and shows its attribution block in About,
  with no other change. Visitors can load a catalogue file of their own, kept in their browser.
- **SB-004 · 2026-12-11 · Claude** — The invented catalogue is never used with a real pedal, not even when someone
  loads it as their own file: its numbers and ranges describe nothing, and sliders built from them would send values
  nobody verified. A real pedal without a real catalogue is shown with effect numbers and raw values; effects and
  parameters cannot be changed then, everything else works. The library's opt-in for what was never tried on
  hardware (`untestedOnHardware`) is not used anywhere in the app.
- **SB-005 · 2026-12-11 · Klaus** — Safe by construction, because sending from a browser has not been tried on the
  pedal yet. (1) Everything is sent by the library's client behind its send guard; the app builds no bytes, so
  factory reset, firmware commands and unknown bytes cannot be sent. (2) The editor never connects by itself: the
  Connect button starts it, and connecting does the four verified reads only (current preset, live buffer, settings,
  names). (3) After that it follows the pedal's reports, and every write is caused by a user action. (4) What
  overwrites stored data (save, rename, global settings) asks first in a dialog that names what is overwritten, and
  only its yes passes the library's `confirm` flag. (5) Not in the app: copy, import, IR and Clone upload, saving or
  renaming a preset that is not the current one, restoring a backup. (6) About shows a "Hardware status": what is
  verified on a pedal and what only against the simulated pedal.
- **SB-006 · 2026-12-11 · Claude** — Every persistent write is confirmed, each time; there is no "don't ask again"
  and no once-per-session confirmation. Global settings are collected in the settings panel and written together
  after one question that lists each setting with its value on the pedal and the new one. The jack type is written
  before the footswitch or expression target that depends on it.
- **SB-007 · 2026-12-11 · Claude** — When the pedal stops answering, the library's client stops sending; the editor
  shows a calm banner with Reconnect and never reconnects by itself. Reconnect closes the MIDI ports, leaves them
  closed for six seconds (the one silence observed on the pedal ended after some seconds without any program on the
  port), then connects again with the four reads. Answers the editor did not ask for (another program on the same
  port) are ignored, logged, and mentioned in a note.
- **SB-008 · 2026-12-11 · Claude** — Tuner, looper screen and drum machine are switched by control change; the pedal
  never reports their state, so the editor shows "last sent" and marks the panel "State not reported by the pedal".
  Drum rhythm and volume are offered once the editor has opened the drum editor, as they were verified that way.
- **SB-009 · 2026-12-11 · Claude** — Unsaved changes: the pedal says so only when something changes (`12 45`), not
  at connect, so the mark appears with the first change the editor sees. The differences are computed on request by
  reading the stored preset (a read) and comparing it with the live buffer; the save dialog shows them first.
  Switching presets with a known unsaved change asks first.
- **SB-010 · 2026-12-11 · Claude** — Backups are files: all 100 presets read with `12 4F` into one JSON file
  (`smartbox-editor-backup`, version 1), which can be opened and compared with the pedal. Nothing is kept in the
  browser, and restoring is not part of version 1 (SB-005).
- **SB-011 · 2026-12-11 · Klaus** — The public-pages baseline applies: Playwright projects for desktop Chromium,
  Pixel, iPhone WebKit and desktop Firefox with `failOnFlakyTests` and no retries; axe-core WCAG 2.2 AA with zero
  violations in the light and the dark theme; Lighthouse performance at least 90 (median of three) and accessibility,
  best practices and SEO at 100, in the `e2e` job; a live check of the published site after each release and daily.
  Chromium runs every flow against the simulated pedal behind WebMIDI; the other projects cover the page without a
  pedal.
- **SB-012 · 2026-12-11 · Claude** — On a phone the page shows a "made for a computer" notice first, with the demo one
  tap away; Lighthouse's mobile runs therefore measure that notice and the terms, and the editor itself is measured
  with Lighthouse's desktop settings. CodeQL results are not uploaded; `.github/scripts/codeql-gate.sh` fails the
  check on any finding that is not listed in `.github/codeql-accepted.tsv`.
- **SB-013 · 2026-12-11 · Claude** — One CodeQL finding is accepted in `.github/codeql-accepted.tsv`:
  `js/prototype-polluting-assignment` in `src/lib/protocol/client.js` (`values[module][parameter] = …`). Both indexes
  are whole numbers by then, because the message builder that runs first refuses anything else; the file is the
  library's copy and is not edited here. To be removed from the list when the library carries an explicit check.
  *Removed with SB-014:* the library now writes that slot through a check of its own (whole numbers that name an
  existing slot), and the list of accepted findings is empty again.
- **SB-014 · 2026-12-11 · Claude** — Answers from the pedal (tests of 10 and 11 December in the research repository,
  firmware V1.0.5) and what changed with them. The library was changed there and synced; nothing in the copy was
  edited here.
  (1) *A Sync switch written with the state it already has* is only acknowledged: no report, and the time or rate it
  governs keeps its value. The simulated pedal assumed the opposite. The library no longer writes a switch that
  already has the state asked for.
  (2) *A parameter number the current effect does not have* is not stored where it was written: the pedal puts the
  value into the effect's parameter 0. The library now refuses such a write always (its `untestedOnHardware` opt-in
  for this case is gone) and needs a catalogue for every parameter write; the editor also drops a control that is
  out of date instead of asking the library. For an effect number outside the catalogue nothing is known about
  what the pedal does, so the library keeps refusing it unless opted in, and the editor never opts in (SB-004).
  (3) *A value outside a parameter's range* is clamped by the pedal at both ends, with Sync on or off, and
  acknowledged. The choice here is to refuse, not to clamp and report: the library sends in-range values only and
  says so in the error, with no opt-in, and the editor's sliders and lists stay inside the range (a note value is
  brought into 0–10 before it is sent).
  (4) *Save needs no settle time*: the pedal's acknowledgement of a save takes about 110 ms and a read 50 ms after
  it held the new preset. The read-back after save and rename now follows 50 ms after the acknowledgement instead
  of one second.
  (5) *Tap tempo*: nothing on the first tap, the tempo from the second, nothing for taps slower than 40 BPM, as the
  simulated pedal already did. The other assumptions of the simulated pedal that the pedal confirmed are now
  stated as facts in the library.
  (6) *Global settings* are verified at both ends of their ranges (brightness 0–10, master volume 0–100, the four
  levels −20…20 dB), stored as written: the ranges the settings panel offers.
  (7) *Sending from Chrome works for reads*: 80 of 80 reads answered through the library's WebMIDI adapter and
  guarded client, one message per frame, as fast as for a native program. Hardware status, in About, the README
  and `CLAUDE.md`: receiving in Chrome verified; sending from Chrome verified for the four reads of a connection;
  writes from a browser not yet tried. SB-005 stays as it is: every safeguard there remains until writes from a
  browser are verified too.
  (8) The CodeQL finding accepted in SB-013 is fixed at its source in the library and removed from
  `.github/codeql-accepted.tsv`.
