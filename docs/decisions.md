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
