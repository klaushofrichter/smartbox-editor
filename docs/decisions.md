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
  *Superseded in part by SB-016:* the app now ships that catalogue, with the pedal's effect and parameter names. The
  rest stands: no vendor images, manual text, preset names of the pedal or research evidence.
- **SB-004 · 2026-12-11 · Claude** — The invented catalogue is never used with a real pedal, not even when someone
  loads it as their own file: its numbers and ranges describe nothing, and sliders built from them would send values
  nobody verified. A real pedal without a real catalogue is shown with effect numbers and raw values; effects and
  parameters cannot be changed then, everything else works. The library's opt-in for what was never tried on
  hardware (`untestedOnHardware`) is not used anywhere in the app.
  *Narrowed by SB-016:* with the shipped catalogue a real pedal has a real catalogue, so the read-only rule applies
  only when no catalogue could be loaded. The invented catalogue is still never used with a real pedal.
- **SB-005 · 2026-12-11 · Klaus** — Safe by construction, because sending from a browser has not been tried on the
  pedal yet. (1) Everything is sent by the library's client behind its send guard; the app builds no bytes, so
  factory reset, firmware commands and unknown bytes cannot be sent. (2) The editor never connects by itself: the
  Connect button starts it, and connecting does the four verified reads only (current preset, live buffer, settings,
  names). *The "never connects by itself" part is superseded by SB-015; the Connect button is still what starts the
  first connection, and connecting still does the four reads only.* (3) After that it follows the pedal's reports, and every write is caused by a user action. (4) What
  overwrites stored data (save, rename, global settings) asks first in a dialog that names what is overwritten, and
  only its yes passes the library's `confirm` flag. (5) Not in the app: copy, import, IR and Clone upload, saving or
  renaming a preset that is not the current one, restoring a backup. *Copy is in the app since SB-019, behind the
  same kind of dialog; the rest of the list stands.* (6) About shows a "Hardware status": what is
  verified on a pedal and what only against the simulated pedal.
- **SB-006 · 2026-12-11 · Claude** — Every persistent write is confirmed, each time; there is no "don't ask again"
  and no once-per-session confirmation. Global settings are collected in the settings panel and written together
  after one question that lists each setting with its value on the pedal and the new one. The jack type is written
  before the footswitch or expression target that depends on it.
- **SB-007 · 2026-12-11 · Claude** — When the pedal stops answering, the library's client stops sending; the editor
  shows a calm banner with Reconnect and never reconnects by itself (unchanged by SB-015: a pedal that is silent but
  still plugged in is not connected to again without a click). Reconnect closes the MIDI ports, leaves them
  closed for six seconds (the one silence observed on the pedal ended after some seconds without any program on the
  port), then connects again with the four reads. Answers the editor did not ask for (another program on the same
  port) are ignored, logged, and mentioned in a note.
- **SB-008 · 2026-12-11 · Claude** — Tuner, looper screen and drum machine are switched by control change; the pedal
  never reports their state, so the editor shows "last sent" and marks the panel "State not reported by the pedal".
  Drum rhythm and volume are offered once the editor has opened the drum editor, as they were verified that way.
  *The last sentence is superseded by SB-022; the looper's own controls are SB-018.*
- **SB-009 · 2026-12-11 · Claude** — Unsaved changes: the pedal says so only when something changes (`12 45`), not
  at connect, so the mark appears with the first change the editor sees. The differences are computed on request by
  reading the stored preset (a read) and comparing it with the live buffer; the save dialog shows them first.
  Switching presets with a known unsaved change asks first.
- **SB-010 · 2026-12-11 · Claude** — Backups are files: all 100 presets read with `12 4F` into one JSON file
  (`smartbox-editor-backup`, version 1), which can be opened and compared with the pedal. Nothing is kept in the
  browser, and restoring is not part of version 1 (SB-005).
  *Restoring is in the app since SB-028.*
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
- **SB-015 · 2026-12-11 · Klaus** — "The connection to the device should be handled like we do for the GE150pro."
  This supersedes the "never connects by itself" part of SB-005; everything else there stands, and connecting still
  sends the four verified reads and nothing else, whoever starts it.
  *What ge150pro-editor does:* when the page opens it asks the browser for the pedal it was allowed before
  (`navigator.hid.getDevices()`) and connects without a click if it is there; otherwise it shows **Connect device**
  next to "Try the demo", and the first click opens the browser's device picker. A pedal that is unplugged leaves
  the last presets on the screen under a warning ("The pedal is not connected. The presets shown are from the last
  connection and may not match the pedal; nothing can be changed until it is connected again.") with a Connect
  device button; it does not connect again by itself when the pedal returns. A pedal that cannot be opened is
  reported as "Could not open … It is probably in use by … another browser tab; close that and connect again."
  The demo (`?demo`) never touches the pedal, and leaving it loads the page anew. With no pedal at the start of a
  browser session the About panel opens once.
  *What this editor does, for WebMIDI:*
  (1) *Page load.* The page asks `navigator.permissions.query({ name: 'midi', sysex: true })`. Only on "granted" does
  it ask for MIDI access (no prompt then) and connect if exactly the pedal's port pair is there. On "prompt",
  "denied", or when the browser cannot say, it asks for nothing and shows the Connect button: the nearest equivalent
  of "a device the browser already knows", since WebMIDI has no per-device permission and no device picker. The
  first click on **Connect device** is where the browser asks; the page connects by itself afterwards.
  (2) *Plugged in while the page is open.* Once MIDI is allowed the page listens to the MIDI access's `statechange`
  and connects when the pedal's ports appear. This goes beyond ge150pro-editor, which waits for a click after a
  replug; Klaus asked for it with this decision.
  (3) *Unplugged.* The same state and wording as ge150pro-editor: what was read stays on the screen under that
  warning, every control is disabled, and the header offers Connect device. The warning is shown only then; with
  nothing read yet the start page already says how to connect.
  (4) *No fast loop.* The editor connects by itself at most once per plugging-in, and not before the ports have
  rested six seconds since the last connection ended (SB-007's rest, the safer of the two: ge150pro-editor has
  none). An attempt that fails, or a pedal that does not answer, is not tried again until the pedal was unplugged
  and plugged in again or the user clicks. A pedal that goes silent while plugged in still gets the calm banner
  with Reconnect and no automatic attempt (SB-007).
  (5) *No repeated write.* A connection that is lost or closed sends nothing more, also when the port is back by
  then; what was waiting to be sent is dropped, open questions are cancelled, and the new connection starts with the
  four reads. The browser tests prove it with a write under way when the cable is pulled.
  (6) *Disconnect* (this editor has the button in the header) switches connecting by itself off until Connect
  device is used or the page is opened again. *The demo* asks the browser for nothing; leaving it does what
  opening the page does. *Another program on the pedal:* MIDI ports are usually shared, so this shows as answers
  nobody asked for (the existing note); where the ports cannot be opened the message is ge150pro-editor's, without
  its Linux udev hint, which is about HID. *About at the start of a session* without a pedal: as there.
  (7) *Wording:* "Connect device" and "Try the demo" replace "Connect pedal" and "Try without a pedal".
- **SB-016 · 2026-12-11 · Klaus** — "Ok to use the effect names in the public", and, for the 21 parameters that had
  no public source, "ok to use the names". This supersedes the "invented demo catalogue only" part of SB-003 and
  SB-004 for the shipped app.
  (1) The app ships `src/lib/catalog/public-catalog.json`: the public catalogue built in the research repository,
  copied unchanged by `scripts/sync-catalog.mjs <checkout>`, which records the source commit and a hash in
  `public-catalog.synced.json`; `npm test` fails when the copy differs. Only that one file is copied. At the time
  of this decision it holds 10 modules, 159 effects and 637 parameters, none without a name, and 60 Sync links.
  (2) Where it comes from, as each effect and parameter records in `source`: effect and parameter names, ranges,
  steps, kinds, option lists and Sync links from SonicMaster (MIT); defaults, three effect numbers, two delay
  effects, the accepted ranges, the delay menu's order and the note values measured on a pedal by this project;
  the names, kind and step of 21 parameters and three Sync links from the vendor's catalogue, with Klaus's
  approval. Names and numbers only: no descriptions or other vendor text.
  (3) SonicMaster's copyright notice and licence text are in `THIRD-PARTY-NOTICES.md`, in the About panel's
  catalogue block (which also says what this project measured) and in the README.
  (4) With the catalogue, effects and parameters can be changed on a real pedal; SB-004's read-only rule applies
  only when no catalogue could be loaded. Values are shown with the catalogue's units and kinds, Sync switches and
  note values come from it, and the effect menus keep its order (the delay menu's is the pedal's).
  (5) A catalogue file loaded by the visitor still overrides the shipped one.
  (6) *The demo* uses the shipped catalogue too, with made-up presets (each takes the next effect of every module,
  with the effect's defaults) and made-up preset names: the demo then shows what the editor shows with a pedal.
  The invented catalogue stays for the unit tests and for the browser tests that need a pedal with known, small
  contents, where it is loaded as a visitor's own file.
  (7) The catalogue is loaded on demand (a connection, the demo, the About panel after the first visit), not with
  the start page.
  (8) A parameter the catalogue knew by number only would be shown as "Parameter n" with the pedal's value and not
  be changed; none is left since the names were added, the code keeps the case.
- **SB-017 · 2026-12-11 · Claude** — Hardware status after the first run of the published editor on a pedal
  (11 December 2026, firmware V1.0.5, editor version 2026.12.10.2 in Chrome on a Mac; the research repository's test
  plan and its specification, sections 2 and 14). All six steps passed: connecting sent the reads of a connection
  and nothing else; the editor followed a footswitch and a preset change made on the pedal; the self-test's reads
  passed; preset volume and a module were written and read back; with the catalogue an effect and a parameter were
  changed; save and rename went through the dialogs on one user preset and were put back, after which all stored
  presets equalled the backup. So reading and these writes are **verified from a browser**: `11 42`, `11 43`,
  `11 47`, `11 48`, `11 49`, `11 4A`, `11 4C`, and the tuner, looper-screen, drum-editor and drum Play/Stop buttons.
  **Still simulator only**, and said so in About, the README and `CLAUDE.md`: a parameter knob turned by hand with
  the editor connected, backups from the editor, global settings from the editor, chain order (`11 44`) and
  footswitch assignment (`11 4D`) from the editor, copy and the looper controls from the editor (SB-018, SB-019),
  and connecting by itself after a replug (SB-015). SB-005's safeguards all stay.
- **SB-018 · 2026-12-11 · Claude** — A looper panel. The research session sent the looper's control changes to the
  pedal and saw each on its display (specification section 2): record volume and play volume (0–100), placement
  (Pre or Post), record on an empty looper, play (which ends a recording and plays the loop), stop, and delete on a
  stopped loop. The pedal reports none of them and no read shows the looper. So: (1) the panel offers exactly these,
  through the library, which allows only the values that were sent; (2) every line shows "last sent", as SB-008
  does, and the panel says plainly that the editor cannot see the looper: what was last sent is not the looper's
  state, since a footswitch changes it unseen; the editor therefore shows no "recording" or "playing" state of its
  own; (3) **Delete the loop asks first**, in a dialog, every time. It is not a write to stored data, but the
  recording cannot be brought back; the library asks for the same confirmation, and that call is in the store with
  the others; (4) the hint says what was tried and with the looper screen open, because nothing is known about
  these commands from the main screen, or about record with a loop already there.
- **SB-019 · 2026-12-11 · Claude** — Copying a preset. Verified on the pedal by the research session (specification
  section 9): `11 4B` copies a stored preset onto a user preset, name included; the pedal answers with the
  acknowledgement only and sends no "names changed" report although the name changes; its live sound and current
  preset stay as they were. So: (1) every row of the preset list has **Copy to…**; the source may be any preset, the
  destination a user preset other than the source, chosen in the dialog with none preselected; (2) the dialog names
  source and destination, warns that the destination's sound and name are overwritten, and offers **Back up first**,
  which copies nothing and opens Backups; only its yes passes `confirm` (SB-006); (3) afterwards the library reads
  both stored presets and the names itself, so the list is current without a report from the pedal; (4) what is
  copied is the stored preset: with unsaved changes on the source the dialog says they are not part of the copy;
  (5) **when the destination is the current preset the editor does not select it again by itself.** The
  specification documents selecting the current preset as a reload that discards unsaved changes, not as a step of
  copying, and a copy is documented to leave the live sound alone: reselecting would change what is heard, and throw
  away unsaved changes, without the user asking. The editor says that the pedal still plays the sound it had and
  that selecting the preset again loads the copy, and marks the preset as differing from what is stored (SB-020).
  The library does not assume either: it reads the live sound after such a copy, because that case was tried on the
  simulated pedal only.
- **SB-020 · 2026-12-11 · Claude** — Unsaved changes are shown only when known; this refines SB-009. On the pedal,
  "Review unsaved changes" was offered right after a preset was selected, when there were none. The pedal says
  whether a preset has unsaved changes only when that changes (`12 45`), and stays silent when a change is made to a
  preset that already had some (seen in the same run: no `12 45 01` after the editor's writes, because the preset
  carried the mark from an edit by hand). The editor now keeps three states. *Known to have changes*: after
  `12 45 01`, after a change made from the editor (if the pedal then says nothing, the preset already had changes),
  after a comparison that found differences, and after a copy onto the current preset: the mark and **Review
  unsaved changes**. *Known to have none*: after `12 45 00`, after a preset was selected (from the editor or on the
  pedal), after a save, after a comparison that found none: no mark and no button. *Not known*: from connecting
  until one of these happens: no mark, and the button reads **Compare with the stored preset**, which is the same
  read-only comparison under the name of what it does; its result settles the state. Switching presets asks first
  only when changes are known, as before.
- **SB-021 · 2026-12-11 · Claude** — A catalogue file loaded or removed in About applies at once. On the pedal, the
  file was only used after disconnecting and connecting again. The editor now chooses the catalogue again as a
  connection does, hands it to the library's client and draws with it. For a connected pedal nothing is sent: the
  live sound already holds the effect numbers and values, and the catalogue only names them and sets what may be
  sent. The demo's simulated pedal is made from its catalogue, so the demo starts anew instead. SB-004 holds
  unchanged: a file marked as invented is never used with a real pedal.
- **SB-022 · 2026-12-11 · Claude** — Drum rhythm and volume no longer wait for the drum editor; this supersedes the
  last sentence of SB-008. The research session sent both to the pedal from its main screen: they took effect, as
  the drum editor showed when it was opened, and neither started the drums (specification section 2). Turning the
  master volume on the pedal by hand sends no report either, so the settings panel's "read again" stays the way to
  see it.
- **SB-023 · 2026-12-11 · Klaus** — The factory backup generator is part of this repository, without any
  third-party data. `tools/factory-backup/` is a command-line tool that rebuilds the 100 presets of a new pedal as
  a backup file in the editor's format, from the vendor's firmware file and the vendor's app, both of which the
  user gets from the vendor. The repository holds the code that knows where in those files to look, a description
  of that layout, and tests that build made-up files. It holds no firmware, no app data and no output: the result
  contains the vendor's presets and preset names and stays on the user's computer (SB-003 unchanged). The tool
  refuses to write when firmware and app disagree or a preset does not fit the effects it uses. It never talks to
  a pedal, and it does not change that restoring a backup is not in the app.
  *The last clause is superseded by SB-028: the editor restores, also from the file this tool writes.*
- **SB-024 · 2026-12-11 · Claude** — Hardware status after the second run of the editor on a pedal (11 December
  2026, firmware V1.0.5, editor version 2026.12.11.1 in Chrome on a Mac; the research repository's test plan and its
  specification, sections 4.1 and 6).
  (1) **Verified on a pedal now**, and no longer "simulator only" in About, the README and `CLAUDE.md`: connecting
  by itself when the page opens (the reads of a connection and nothing else); chain order from the editor (`11 44`,
  a module one place and back); one global setting through the settings panel (`11 11`, with the question and the
  read afterwards); a backup from the editor (100 reads and nothing else, every preset equal to the same preset of
  an earlier backup); a parameter knob turned by hand, followed step by step; and the question before unsaved
  changes are left ("Discard and switch").
  (2) **Unplugging and plugging in again works, but the pedal can stop answering after a replug until it is
  switched off and on (seen once in two).** The unplug was shown at once both times. After the first replug the
  pedal answered nobody, also not a native program, until it was switched off and on; the editor did what SB-007
  and SB-015 ask: one attempt, then it stopped sending and said so. The second replug connected by itself. Nothing
  stored on the pedal was harmed.
  (3) **Still simulator only:** copying a preset, the looper controls, drum rhythm and volume with the drum editor
  closed (SB-022), footswitch assignment (SB-027), and the three states of the unsaved-changes button (SB-020, newer
  than that run).
  (4) **The "pedal has stopped answering" banner names three remedies, in this order:** Reconnect; switch the pedal
  off and on; restart the browser. The second is what ended the silence after the replug. The third is for what
  the same run showed about the browser: after the computer's MIDI service had been restarted, Chrome still listed
  the port and got no answers until Chrome itself was restarted. The earlier advice to unplug the pedal and reload
  the page is gone: a replug is what preceded the silence, and a reload does not restart the browser's MIDI. The
  activity log's line says the same in one sentence. The texts are in `src/lib/silence.ts`.
  (5) **Bluetooth is invisible to the editor**: switching it on or off on the pedal sends no report, and the
  settings read the same in both states. The README's limitations and the settings panel say so.
- **SB-025 · 2026-12-11 · Claude** — What the six-second rest of the MIDI ports (SB-007, SB-015) is counted from. In
  the second run the editor connected 1.5 s after the ports came back from an unplug of 17 s; that was the code's
  behaviour but written down nowhere. It is deliberate now: **the rest counts from the moment the editor last let
  go of the ports**, by closing them (Disconnect, a failed attempt, Reconnect) or by losing them to an unplug, **not
  from the ports' reappearance**. The reason for the rest is the one silence that ended after six seconds without
  any program on the port; ports that are unplugged are open to nobody, so that time counts. Consequences: a pedal
  that was away for six seconds or longer is connected to as soon as it is back; one that is back sooner waits for
  what is left of the six seconds; Reconnect closes the ports itself and therefore always rests in full; a click on
  **Connect device** is the user's decision and is not held back. The rest is not lengthened: the silence after the
  replug (SB-024) was on the pedal's side, it outlasted Reconnect's rest and a native program's attempts alike, and
  only switching the pedal off and on ended it. `restLeft` in `src/lib/store.svelte.ts` is the rule; the unit tests
  and a browser test hold it.
- **SB-026 · 2026-12-11 · Claude** — The settings panel reads the global settings every time it opens. In the second
  run the master volume was turned on the pedal by hand; the pedal reports no settings change (specification
  section 6), so the panel kept showing the old value until "Read again". Now: (1) opening the panel sends one
  `12 10`, and so does the window getting the focus back while the panel is open (coming back from the pedal or
  another program); "Read again" stays; (2) never on a timer: the editor does not poll; (3) the panel says when
  the values shown were read ("As read from the pedal at …"), and with the pedal not connected that they are the
  last ones read; (4) the read writes nothing and keeps changes that are being made in the panel; (5) no other
  part of the app shows a value from the global settings that can change on the pedal, so nothing else needed the
  same (a backup's file records the firmware version, which was read when connecting).
- **SB-027 · 2026-12-11 · Claude** — A footswitch panel. The second run found no control for footswitch assignment
  (`11 4D`), which the library has had as a verified live write. What the research established on a pedal
  (specification sections 6, 7 and 8.7): the live sound holds two sets of modules, one per footswitch, left then
  right; a module in a set is switched by that footswitch in stomp mode; `11 4D` adds one module to a set or
  removes it, changing exactly that and nothing else, and the pedal shows it at once; an assignment made on the
  pedal is reported (`12 4D`). So: (1) below the preset values the editor shows **Footswitches**: for the left and
  the right footswitch the nine modules as buttons, pressed where the pedal holds the assignment; (2) a click sends
  one `11 4D` and reads the live sound back, so the buttons show what the pedal holds, not what was clicked; (3) it
  is a **live write**, part of the preset's unsaved changes like a module switch: no question, stored only by a
  save, and listed in the review of unsaved changes; (4) `12 4D` reports are followed without sending anything.
  **Not built, because it is not verified:** (a) *a module on both footswitches at once* was never tried on a
  pedal; the editor does not offer it (the button says to remove the module from the other footswitch first) and
  still shows and lets remove such an assignment if a preset has one; (b) *the footswitch mode*: the pedal sends
  nothing when its footswitches change between preset mode and stomp mode, no read shows the mode, and the control
  change that would switch it was never sent to a pedal, so the editor neither shows nor switches it and the panel
  says so; (c) how many modules a footswitch can hold is not known beyond two; the editor sets no limit of its own
  and relies on the read-back. From the editor all of this is tested against the simulated pedal only.
- **SB-028 · 2026-12-11 · Klaus** — "Yes, we want to restore." The goal, in his words through the hardware session:
  "a backup file that can be written to the pedal to restore the original state." This supersedes "restoring a
  backup" in the not-in-the-app lists of SB-005 (5) and SB-010, and the last clause of SB-023. Everything else in
  SB-005 stands: the library's client and its send guard, no bytes built in the app, a question before stored data
  is overwritten.
- **SB-029 · 2026-12-11 · Claude** — What a restore does, from what the hardware session established on a pedal
  (specification sections 7, 8.7 and 9).
  (1) *Only user presets P01–P50 are written.* Writing to a factory preset was never tried and is not authorised:
  the editor never attempts it, in no path. Factory presets in a backup are compared, never written.
  (2) *Reset to factory:* for each chosen P(n), one copy (`11 4B`) from the pedal's own F(n), then the stored P(n)
  is read and compared with the stored F(n). Byte for byte; the copy that was verified on a pedal.
  (3) *From a backup file,* per chosen user preset, in this order: the pedal's stored preset already equals the
  file's (name and every field) → nothing to do; some stored preset on the pedal, factory or user, equals the
  file's preset in every field → one copy from it, the factory preset of the same number first, then one that
  already has the name, then the lowest number, and a rename (`11 4C`) if the name still differs; the pedal's own
  P(n) has the sound and only the name differs → a rename; else → rebuild.
  (4) *Rebuild:* select P(n) (`11 43`); bring the live sound to the file's preset with live writes for what
  differs only: chain order, module switches and the AMP's Clone bit, effects (each brings its defaults, so values
  come after and are worked out from a fresh read), Sync switches before the values they govern, the other
  parameters, preset volume, tempo, footswitch assignments (removals before assignments); read the live sound and
  compare every setting the effects use; only if equal, save under the file's name (`11 4A`); read the stored
  preset and judge it. A rename and a save are sent to the current preset only, which is why the preset is
  selected first: neither was tried on a pedal for another one.
  (5) *Two kinds of equal.* **Identical:** the stored preset equals what was wanted in every field, which is what
  the pedal sends as the same bytes. **Same settings:** every setting an effect uses, the name and section `0004`
  are equal, and values differ only in slots the module's effect does not use; the result gives their number. Such
  left-overs exist in real presets, and no live write reaches them: the library refuses a parameter number the
  effect lacks, because the pedal would write it into parameter 0 (SB-014). A copy restores them, so a preset
  that a stored preset still equals comes back identical all the same.
  (6) *Refused before anything is sent, with the reason in the plan,* for a preset that would have to be rebuilt:
  no catalogue; an effect that is not the catalogue's for its module; a value outside its range, a switch that is
  not 0 or 1, a note value outside 0–10 while Sync is on; a name the pedal cannot hold; preset volume, tempo,
  switches or chain order outside what the library sends; section `0004` other than `1, 1` (every preset read from
  a pedal has that, and no message is known that writes it); format fields that differ from the pedal's (nothing
  writes them); a module on both footswitches (never written to a pedal, SB-027). A refused preset is skipped and
  the run goes on with the others.
  (7) *Not built:* starting a rebuild from the most similar stored preset by a copy, to save writes. It would add
  a second persistent write per preset and a choice that is hard to test; a rebuild already writes only what
  differs.
  (8) The file the factory backup tool writes (SB-023) is a backup like any other: on a pedal whose factory presets
  equal it, every user preset that differs is restored by one copy.
- **SB-030 · 2026-12-11 · Claude** — The plan, the backup and the one question of a restore.
  (1) Opening a restore sends reads only: the comparison that settles whether the current preset has unsaved
  changes where that is not known, then all 100 stored presets. The dialog shows the plan from them: per user
  preset what the pedal holds, what it will become, and *no change*, *copy*, *rename*, *rebuild* or *skipped* with
  the reason. Only presets that would be written can be ticked; all of those are ticked at first.
  (2) **A backup made in this session is required, by a button, not by a checkbox.** "Back up first" writes the
  100 presets just read for the plan as a backup file, so it sends nothing more and holds exactly what the run
  will overwrite. A box to tick ("I have a backup") was the alternative: it asks for a claim instead of the file,
  and the file costs one click. A backup written from the Backups dialog counts as well, as long as nothing
  stored has changed since: the editor's own save, rename, copy or restore ends that, and so does a save or rename
  the pedal reports from its own controls, and a new connection.
  (3) **One question for the whole run:** the button names the count ("Overwrite 3 presets on the pedal") and the
  warning lists the presets. There is no further question per preset (SB-006 asks for one per persistent write;
  here the one question lists every write of the run, as the settings dialog does for its list). Copies, saves
  and renames are sent only after it; `confirm: true` for them is in the store's `restore`, after the question,
  and `store.test.ts` checks that.
  (4) Unsaved changes on the current preset are asked about before the plan opens, with the existing question
  ("Discard and go on"): a restore selects presets, which discards them. Nothing is discarded before the run.
  (5) The dialog says in one line that restoring has been tried only against a simulated pedal.
- **SB-031 · 2026-12-11 · Claude** — How a run behaves.
  (1) *Nothing is assumed.* After every copy and every save the stored preset is read (`12 4F`) and judged against
  what was wanted, whatever the library's own read-back said; the source of a copy is read again right before the
  copy and must still be what the plan saw; the live sound is read and compared before a save. What a save does to
  slots an effect does not use, and what an effect select does to a module's other slots, is not known from a
  pedal: the judgement after the read-back covers either behaviour.
  (2) *Never a save after a live compare that failed.*
  (3) *The first thing that does not fit ends the run:* a write that is not acknowledged, a pedal that stops
  answering, a read-back the library rejects, a live sound that still differs, a stored preset that is not what
  was wanted. Nothing more is sent and nothing is selected: the pedal is left as it is. The result names the
  presets that are done, the one that was under way, the step, and what is known: "stored P(n) was not changed"
  when no copy, save or rename had left for it; otherwise the stored preset is read once more if the pedal still
  answers, and the result says whether it is what was wanted, unchanged, or something else; if it cannot be read,
  that it holds either what it held or what the message wrote. A stored preset changes with one message only, so
  there is no half-written one.
  (4) When the run stopped in a rebuild, the preset under way is the current one and may hold unsaved changes of
  the run; the dialog says so and offers **Discard**, which selects that preset again. The editor does not do it
  by itself.
  (5) *Stop after this preset* ends a run after the preset under way; the others are "not done". A run cannot be
  closed away or left with Escape while it is under way.
  (6) *At the end of a run that was not stopped by a failure, the preset that was current before is selected
  again,* and the dialog says whether it was one of the restored ones. This is the one place where the editor
  selects by itself after a copy (SB-019 otherwise): the dialog announces it, the unsaved changes were asked about,
  and without it the pedal could keep playing a sound that is no longer stored anywhere.
  (7) *The report* is a text file the dialog offers ("Save the report"), not a download the page starts by itself:
  a download without a click, long after the click that started the run, is something browsers hold back. It lists
  every preset with the plan and the result, where a run stopped, what was done at the end, and how often an
  acknowledgement was late or an answer was asked for again. The activity log carries the same, with every message
  decoded as usual (a copy is decoded there now too).
  (8) Late and lost answers are the library's business as before (specification 4.1): a held acknowledgement is
  waited for and the write is not repeated, a read is asked once more. A connection that is lost in the middle of
  a run sends nothing more (SB-015).
- **SB-032 · 2026-12-11 · Claude** — Where a restore starts. In **Backups**: "Reset user presets to factory…" (all
  50 planned) and, with a backup file open, "Restore user presets from *file*…" (all 50 planned) and "Restore…" on
  each user preset of the file (that one preset). In the preset list: "Reset…" on each user preset (that one, from
  its factory preset). The single-preset ways are there so that the first run on a pedal can be on user preset 50
  alone. The demo restores like a pedal, against its simulated one. Hardware status: restore is "simulator only"
  in About, the README and `CLAUDE.md` until a run on a pedal.
- **SB-033 · 2026-12-11 · Claude** — The simulated pedal for restore, and what it assumes. It already copied, saved,
  loaded a stored preset on select, brought defaults on an effect select and kept section `0004` at `1, 1`. Marked
  as assumptions in the library now, and switchable for tests (`assumptions`): a save stores slots the effects do
  not use as the live sound holds them; an effect select leaves the module's slots the new effect does not use.
  Also assumed, as before: a copy onto the current preset leaves the live sound alone; a user preset as the source
  of a copy behaves like a factory preset; a factory preset as a destination is acknowledged and not stored (the
  editor never sends that). New faults for tests: an answer that comes late, and a fault at the nth message with
  an opcode (held acknowledgement, lost start, late answer, silence before or after the message is carried out), so
  that every step of a run can be hit. The library was changed in the research repository and synced.
- **SB-034 · 2026-12-11 · Claude** — A late answer is not another program. In the third run on a pedal (editor
  version 2026.12.11.2) the first answer to a `12 43` came 1.5 s late; the editor had asked again, as specification
  4.1 says, both answers arrived, and the editor showed "Another program seems to be talking to the pedal" although
  none was. The library's client now keeps count: for each of its own messages that ran into its time limit with
  nothing received, one answer of that kind that arrives within ten seconds is its own late answer (`lateAnswer`):
  dropped, never applied, noted in the activity log as "Late answer". The banner and its log line are for what
  nothing the editor sent explains: an answer to a read it never sent, an acknowledgement without a write; the
  banner's text says so. Ten seconds is a choice: long against the 1.5 s seen, short enough that a stranger is not
  excused for long. This amends the last sentence of SB-007.
- **SB-035 · 2026-12-11 · Claude** — Two honest controls in the tools panel, from the same run.
  (1) *Drum rhythm.* The hardware session says the pedal has 100 rhythms; control change 94 is verified for the
  values 0–9 only, and the library sends nothing else. Nothing wider is sent. The list is now called "Metronome
  type", the panel says that these are the ten types tried on a pedal and that more rhythms on the pedal are not
  yet supported, and the README lists it under "Not yet".
  (2) *A value that is not known is not stepped.* With the drum volume "not known", one step up sent 51: the
  slider stood at an invented 50. While the editor has sent no value, the drum volume and the looper's record and
  play volume now have no slider and no step buttons, only a number field and "Set"; the first value is typed in
  full, and the panel says why. After that the slider and the steps work from the value sent. Reviewed with the
  same question: the drum type is a list with no steps and shows "not known" until chosen; tuner, looper screen,
  drum editor, play/stop, the looper's transport and placement are buttons that send a fixed value each. The
  preset volume, tempo and every parameter show what the pedal reported, so their steps start from a real value.
- **SB-036 · 2026-12-11 · Claude** — Hardware status after the third run of the editor on a pedal (11 December
  2026, firmware V1.0.5, editor versions 2026.12.11.2 and 2026.12.11.3 in Chrome on a Mac; reported by the hardware
  session).
  (1) **Verified on a pedal now**, and no longer "simulator only" in About, the README and `CLAUDE.md`: opening and
  closing the drum editor; drum rhythm and volume, with the pedal on its main screen and with its drum screen
  open; the footswitch panel adding and removing a module (`11 4D`), after which the pedal's footswitch switched
  the assigned modules together and the editor followed; connecting by itself, again.
  (2) **A new fact for the drum panel:** with its drum screen open, the pedal's display does not redraw when a
  rhythm or volume arrives; the new value shows only after DRUM is pressed on the pedal to step to that item. The
  panel and the README say so in one line.
  (3) **Confirmed:** from "not known" the drum volume slider stood at 50 and one step sent 51 (SB-035 (2)), and a
  late answer was taken for another program (SB-034).
  (4) **Still simulator only:** restore (SB-028 to SB-033), copying a preset from the editor, the looper panel, the
  settings read again after a change made by hand (SB-026), and the three states of the unsaved-changes button. A
  module on both footswitches is still not offered (SB-027).

- **SB-037 · 2026-12-11 · Claude** — The preset names after a restore are the pedal's. In the restore runs on a
  pedal (editor version 2026.12.11.4, reported by the hardware session) user preset 50 was rebuilt from a file
  that also gave it another name; the result was "identical, byte for byte" and the pedal held the new name, but
  the preset list at the left still showed the old one. The plan of the next restore, which reads the stored
  presets, showed the right name.
  (1) *Why.* The editor's names came from the library's own check after a save, rename or copy, which reads the
  name directory last. A restore reads the stored preset itself and judges it, so a complaint of the library's
  check does not stop the run; but the check ends where it complains, before its read of the names, and nothing
  else read them. In that run no read of the names followed the save, so the library's check must have ended
  early there; which of its comparisons it was is not known from the report.
  (2) *Now.* After every run in which a copy, save or rename was sent, the editor reads the name directory from
  the pedal (`12 40`, one read, about a tenth of a second), also after a run that stopped or failed, as long as
  the pedal still answers and is connected. The list, the header and the copy dialog show that. If the read
  fails, the result says that the list may show older names. A read is chosen over the names of the stored reads
  the run made, so that the list equals the pedal whatever happened in between.
  (3) A complaint of the library's check during a run is no longer dropped: the activity log and the report quote
  it ("Saving P50: the library's own check afterwards said …"), so that the next run on a pedal shows what it was.
  (4) "Nothing is sent after a stop" (SB-031 (1)) meant writes and selects, and reads as such: after a stop the
  editor already read the preset under way; it now reads the names too. The result line says "wrote nothing more
  and selected nothing".
  (5) Reviewed, the other places that show names: the header and the list read the editor's names as they are;
  the copy dialog now does too instead of a copy taken when it opened; a comparison in **Backups** is dropped
  when the pedal's stored presets may have changed since (a restore, save, rename or copy, also one the pedal
  reports), with a line that says so, because it showed the pedal's names and differences of that moment.
- **SB-038 · 2026-12-11 · Claude** — Changing the looper's Pre/Post asks first. On a pedal (third run, by camera;
  tried one by one with editor version 2026.12.11.4) a stopped loop of a few seconds became "Empty" when the
  placement was changed from Post to Pre; the record volume and the play volume left it. The editor never knows
  whether the looper holds a loop: a footswitch records one without a report.
  (1) *The rule:* every change of Pre/Post asks, the same way each time: "Changing Pre/Post deletes the loop on
  the pedal", with Cancel and one yes. The dialog has "Do not ask again until this page is reloaded"; ticked, the
  yes holds for the placement changes after it in this page, and no longer (it is not stored). Guessing from
  what the editor sent (Record since the last Delete) was rejected: it would stay silent exactly when the loop
  was recorded with the footswitch.
  (2) The panel states the fact in one line under the Pre and Post buttons, and after a placement the "last sent"
  line of the transport says that the placement emptied the looper, so that "last sent: play" does not suggest a
  loop that plays.
  (3) *The library* treats control change 67 like looper delete (64): the builder, the client and the send guard
  refuse it without `confirm: true`. The loop is not stored data, but it cannot be brought back, which is the
  guard's reason for 64. The simulated pedal empties its looper when the placement changes; from every state
  and in both directions is an assumption beyond the one case seen, and the placement it already has changes
  nothing there. Changed in the research repository and synced. This extends SB-018.
- **SB-039 · 2026-12-11 · Claude** — The ten metronome types are all there is. On a pedal (11 December 2026,
  firmware V1.0.5) the Drum Type list was stepped through by hand: it holds exactly ten entries and starts again
  after the last, in the order of control change 94, values 0 to 9. Value 10, sent once by a native program, was
  ignored. The hardware session found the same ten, and no others, in the firmware files of V1.0.5 and V1.0.6. The
  "100 drum rhythms" of the vendor's product page are not on this firmware. The panel and the README
  no longer say that more rhythms are not yet supported; they say that these ten are all the pedal has on
  firmware V1.0.5, and the entry under "Not yet" is gone. Nothing changes in what is sent. Also seen: the pedal's
  Drum Type display redraws neither when a type arrives nor when the drum editor is opened again, only when DRUM
  is pressed once around its items; the panel's line says so. This amends SB-035 (1) and SB-036 (2).
- **SB-040 · 2026-12-11 · Claude** — One rule for a click outside a dialog. Klaus was surprised when the settings
  panel closed on a click on the dimmed area around it. ge150pro-editor closes every dialog that way; here
  dialogs hold more (staged settings, typed names, a plan, a report that is not saved yet).
  (1) *The rule:* a click or tap on the dimmed area closes a dialog only when it holds nothing typed, staged or
  unsaved and asks nothing. Those are **About** (after the terms are accepted; a catalogue file loaded there is
  used the moment it is chosen, nothing waits), **Backups** (not while it reads the pedal: closing would stop the
  backup), and the comparison with the stored preset. Every other dialog stays: the pedal settings, the tuner,
  looper and drum panel (it has typed numbers), every question (save, rename, copy, settings, delete the loop,
  Pre/Post, discard), and the restore dialog with its plan and its result.
  (2) It is a rule per dialog, not per state: the settings panel stays also when nothing is staged, so the same
  dialog always behaves the same. Backups while reading is the one exception, for the reason given.
  (3) Escape and the Close and Cancel buttons work as before; a running restore and the first visit's terms can
  still not be closed at all.
  (4) A press that starts inside a dialog and ends on the dimmed area (selecting text with the mouse) is not a
  click outside. The rule lives in `Dialog.svelte` (`outside`); the browser tests click and tap the dimmed area
  of every dialog.
- **SB-041 · 2026-12-11 · Claude** — The pedal's own unsaved mark is not the editor's. On a pedal (third run) the
  display showed its * after the preset once a module had been added to a footswitch and removed again from the
  editor, while the editor's comparison found no difference to the stored preset. The pedal's mark means that
  something was written since the preset was selected, not that the sound differs; that is the pedal's behaviour
  and stays. The editor's comparison dialog and the README say in one line that the pedal may still show its *
  until the preset is selected again or saved. The editor's own mark is unchanged (SB-020).
- **SB-042 · 2026-12-11 · Claude** — Hardware status after the looper, copy, settings and restore runs on a pedal
  (11 December 2026, firmware V1.0.5, editor versions 2026.12.11.3 and 2026.12.11.4 in Chrome on a Mac; reported
  by the hardware session).
  (1) **Verified on a pedal now**, and no longer "simulator only" in About, the README and `CLAUDE.md`: the looper
  panel, every control, read from the pedal's display by a camera; copying a preset through the dialog (a factory
  preset onto user preset 50, twice); the settings read when the panel opens and "Read again" after a change made
  by hand; a restore of user preset 50 from a backup by a copy and by a rebuild, and its reset to factory from the
  preset list, each "identical, byte for byte", with the stored preset read 50 ms after the save already holding
  it; a volume that was not known, set by number.
  (2) **Still not tried on a pedal:** a rebuild of a preset with left-over values in slots its effects do not use
  (the "same settings" result), a restore of many presets in one run, a failure in the middle of a run, a copy
  onto the current preset, a copy with a user preset as the source, the settings re-read when the window gets the
  focus back, a late acknowledgement of a save or copy, the three states of the unsaved-changes button. The same
  module on both footswitches is still not offered (SB-027).
  (3) The restore dialog and the Backups panel no longer say "tried only against a simulated pedal": single
  presets are verified, larger runs are not, and they say that.
  (4) Firmware V1.0.6, as the hardware session read its firmware file, differs from V1.0.5 in one timing constant
  only: factory presets, effect table and names are identical. The status says that V1.0.6 has the same presets
  and effects, and that the editor was not run on it.
- **SB-043 · 2026-12-11 · Claude** — A save is read back after 150 ms, and once more if needed. In the restore runs
  on a pedal (11 December 2026, restore run 2, found afterwards in the listener log; research repository
  `docs/editor-hardware-test.md`, "After the save, read back too early") the pedal acknowledged the save (`11 4A`)
  **before it stored it**: the library's stored read of P50, answered 53 ms after the acknowledgement, still held
  the old preset; the restore's own read at +81 ms held the new one, equal to the live buffer and the file. The
  library's check after the save therefore failed with "differs from the live buffer", and the restore noted it as
  a complaint although nothing was wrong. This replaces SB-014 (4) and corrects SB-042 (1), which took the
  restore's own read for the library's.
  (1) The library (synced from the research repository) now waits 150 ms after the acknowledgement of a save or a
  rename, and if the stored preset or the name does not show it yet, reads once more after another 150 ms; only a
  second read that still differs is a failure, and its message says "(2 reads)". A copy (`11 4B`) keeps its 50 ms:
  a read 53 ms after its acknowledgement already held the copy, in three runs. Its simulated pedal stores a save
  80 ms after the acknowledgement, so the tests run against the pedal's timing.
  (2) The restore keeps its own read and judgement of every stored result (SB-030) and still notes what the
  library says. With the longer wait the library's complaint appears in the run report only when the stored
  preset really differs after two reads; a test checks that a save stored 80 ms or 200 ms after its
  acknowledgement gives none.
  (3) The unit tests use the library's store timing instead of a shortened one. The hardware status in About says
  what happened on the pedal.
  (4) The same sync brings three fixes from a code review of the library (not seen on a pedal): a late
  acknowledgement of an earlier write no longer completes the write that is waiting; the `12 43` check after a
  missing acknowledgement is asked once more before the client stops (so the editor's "the pedal stopped
  answering" banner comes after write, `12 43`, `12 43`); and a broken frame from other traffic no longer makes
  the editor's own late answer look like another program ("Another program seems to be talking to the pedal").
