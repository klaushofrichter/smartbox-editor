# Smart Box Editor

[![Release](https://img.shields.io/github/v/release/klaushofrichter/smartbox-editor)](https://github.com/klaushofrichter/smartbox-editor/releases)
[![PR checks](https://github.com/klaushofrichter/smartbox-editor/actions/workflows/pr-checks.yml/badge.svg)](https://github.com/klaushofrichter/smartbox-editor/actions/workflows/pr-checks.yml)
[![Deploy](https://github.com/klaushofrichter/smartbox-editor/actions/workflows/deploy-pages.yml/badge.svg?branch=production)](https://github.com/klaushofrichter/smartbox-editor/actions/workflows/deploy-pages.yml)
[![Dependabot](https://img.shields.io/badge/dependabot-enabled-025E8C?logo=dependabot&logoColor=white)](https://github.com/klaushofrichter/smartbox-editor/security/dependabot)

<!-- The Dependabot badge is a static assertion: it says that .github/dependabot.yml is there, not what Dependabot found. -->
<!-- No version numbers in this text: the release badge carries the version. -->

An editor for the **SONICAKE Smart Box (QME-20)** guitar multi-effects pedal that runs in the browser. Connect the
pedal by USB, open the page in Chrome or Edge, and edit presets, effects, the signal chain and the pedal's settings,
and keep backups. Nothing to install, and nothing leaves your computer.

**Open it: <https://klaushofrichter.github.io/smartbox-editor/>** — or
[try the demo](https://klaushofrichter.github.io/smartbox-editor/?demo=1) without a pedal (a simulated pedal with
made-up presets and the Smart Box's effects).

**Unofficial.** Not affiliated with or endorsed by SONICAKE, and it contains no vendor software. Product, model,
effect and parameter names are those of their owners and are used only to describe what the app works with. You use it at your own
risk, without any warranty: see the [terms of use](TERMS.md).

**Hardware status.** The messages the editor uses were verified on a Smart Box (firmware V1.0.5; V1.0.6 has the
same presets and effects, and was not run) by a native
program. On 11 December 2026 the editor itself (versions 2026.12.10.2 to 2026.12.11.4, in Chrome on a Mac) was run
on a pedal several times: connecting, also by itself when the page opens, following the pedal (a footswitch, preset
changes, a knob turned by hand), the self-test's reads, selecting presets, preset volume, modules, an effect and a
parameter with the catalogue, chain order, footswitch assignment, save and rename through the dialogs, copying a
preset, a global setting through the settings panel and reading the settings again after a change made on the
pedal by hand, a backup of all 100 presets, the tuner, the looper panel (screen, record, play, stop, delete,
volumes, Pre/Post), and the drum machine (editor, play and stop, metronome type, volume) all worked, each write
acknowledged and read back. **Restoring** was run on one user preset: from a backup by a copy and by a rebuild,
and as a reset to factory, each read back as identical, byte for byte. **Plugging the pedal in again** works, but
the pedal can stop answering after a replug until it is
switched off and on (seen once in two): see [If the pedal stops answering](#if-the-pedal-stops-answering).
**Not tried on a pedal yet, only against a simulated one:** restoring many presets in one run, rebuilding a preset
with left-over values in slots its effects do not use, copying onto the current preset or from a user preset,
reading the settings again when the window gets the focus back, a late acknowledgement of a save or copy, and the
three states of the unsaved-changes button. The About panel shows the current status in detail.

![The editor: preset list, signal chain, preset volume and tempo, and the DLY module's parameters](docs/screenshots/editor.png)

## How to use it

1. Connect the pedal to a computer by USB and switch it on. Close other programs that use it: two editors on one
   pedal confuse each other.
2. Open the page in Chrome or Edge and choose **Connect device**; allow "MIDI devices" when the browser asks.
   Connecting reads the current preset, the settings and the preset names, and changes nothing. From then on the
   page connects by itself.
3. Before you change anything, open **Backups** and choose **Back up the pedal now**.
4. Edit. Changes to effects are live on the pedal but not stored. **Save** stores the current sound in the current
   user preset; the editor shows what changed and asks first.

| Area | |
|---|---|
| Presets | The 100 presets (user P01–P50, factory F01–F50): select, step through; save and rename the current user preset; **Copy to…** copies any stored preset onto a user preset, after a dialog that names both and warns that the destination is overwritten; unsaved changes are marked, and switching away from them asks first |
| Effects | The nine modules (NR, FX1, DRV, AMP, IR, EQ, FX2, DLY, RVB): on/off, effect and every parameter, in both directions (turn a knob on the pedal and the slider follows). Sync switches turn a time or rate into a note value. The AMP's amp models or Clone |
| Chain | Move modules along the signal chain; DRV, AMP, IR and EQ move as one block |
| Preset values | Preset volume, tempo, tap tempo |
| Footswitches | Which modules the left and the right footswitch switch in stomp mode: assign and remove, live like any other change to the preset; an assignment made on the pedal shows at once |
| Pedal settings | Master volume, brightness, input, record and monitor levels, USB record mode, re-amp, energy saving, the EXP/FS jack and its targets, power options. Read from the pedal each time the panel opens; changes are collected first, then written after one question that lists them |
| Tuner, looper, drums | Open and close the tuner and the looper screen; looper record, play, stop, delete (asks first), record and play volume, Pre/Post (asks first: changing it empties the looper on the pedal); drum machine editor, play/stop, the ten metronome types, which are all the pedal has on firmware V1.0.5, volume. The pedal does not report their state, and the editor cannot see what the looper is doing: it shows what it last sent. A volume it has not sent yet is not known, so it is typed in first: no slider or step button starts from a made-up number |
| Backups | All 100 presets into one file (read requests only); open a backup and compare it with the pedal, preset by preset |
| Restore | Bring user presets (P01–P50) back to what a backup file holds, or to the factory presets of the same number: all of them, some, or one. The plan is shown first, a backup made in the same session is needed, and one question names how many presets are overwritten. See [Restoring](#restoring) |
| Tools | Review unsaved changes (or compare with the stored preset while the pedal has not said whether there are any; the pedal's own * means that something was written, so it may still show until the preset is selected again or saved), a self-test (reads, optionally two live writes that are put back), the activity log with every message decoded |

<img src="docs/screenshots/save.png" alt="Saving: the dialog lists what differs from the stored preset and asks for the name" width="700">

<img src="docs/screenshots/copy.png" alt="Copying a preset: the dialog names the source and the user preset that is overwritten, and offers a backup first" width="700">

<img src="docs/screenshots/looper.png" alt="The looper panel: record, play, stop, delete, volumes and placement, each shown as last sent, with a note that the editor cannot see the looper" width="700">

<img src="docs/screenshots/footswitches.png" alt="The footswitch panel: for the left and the right footswitch, the nine modules as buttons, pressed where a module is assigned" width="700">

### Restoring

**Backups → Reset user presets to factory…** and **Restore user presets from** *file* **…** bring user presets back.
One preset alone: **Reset…** on its row of the preset list, or **Restore…** on its row of an opened backup. Tried
on a Smart Box with single presets (a copy, a rebuild, a reset to factory); a run over many presets has been tried
only against a simulated pedal so far, so start with one preset.

1. The editor reads the 100 presets and shows the plan: for each user preset *no change*, *copy*, *rebuild* or
   *skipped* with the reason. Until here only reads are sent.
2. It asks for a backup of the pedal as it is now (**Back up first** writes the presets it has just read), and for
   one yes that names how many presets are overwritten. Tick the presets you want.
3. Then it works through them, reads every result back from the pedal and lists it. A text report can be saved.

<img src="docs/screenshots/restore-plan.png" alt="Restoring from a backup: the plan lists for each user preset what the pedal holds, what it will become, and whether it is left, copied, rebuilt or skipped; below it the backup made in this session and the one question that names how many presets are overwritten" width="700">

<img src="docs/screenshots/restore-result.png" alt="The result of a restore: each preset with identical or same settings and what was found when the stored preset was read back" width="700">

How a preset is brought back:

- **Reset to factory** is one copy on the pedal, from the factory preset of the same number (F07 onto P07).
- **From a backup**, a preset that some stored preset on the pedal already equals is copied from it (and renamed
  if only the name differs). Any other preset is **rebuilt**: selected, set to the backup's values with the same
  messages the sliders send, compared, and only then saved under the backup's name.
- **Factory presets are never written.** In a backup they are only compared.

Two kinds of "equal" in the result list:

- **Identical**: the stored preset equals what was wanted byte for byte. Every copy ends this way.
- **Same settings**: every setting the preset's effects use is equal, name included, and it sounds the same; but
  some values differ in slots its effects do not use. Presets can carry such left-overs of an effect chosen
  earlier, and no message of the editor can write them. Only a rebuilt preset can end this way; the list says how
  many values differ.

What is refused, with the reason in the plan: a preset whose effects or values the catalogue does not know or allow,
a name the pedal cannot hold, a module on both footswitches, and a preset whose section `0004` is not `1, 1`
(nothing is known that writes it).

If anything does not go as expected (the live sound does not match before the save, the pedal stops answering, a
read-back differs), the run stops there, nothing more is written or selected, and the dialog and the report say which presets are
done, which one was under way and what is known about it. A stored preset changes with one message only, a copy or
a save, so there is no half-written one. **Stop after this preset** ends a run cleanly. At the end the preset that
was current before is selected again, and after every run, also one that stopped, the preset names are read from
the pedal again, so the list shows what the pedal holds.

The factory state as a file, without a pedal that still has it: see
[The factory presets as a backup file](#the-factory-presets-as-a-backup-file); the editor restores from that file
like from any backup.

### Not yet

Left out on purpose until they are verified on a pedal: importing preset files, IR and Clone uploads, saving or
renaming a preset that is not the current one, a module on both footswitches at once, switching the footswitches
between preset mode and stomp mode. Restoring left-over values in slots an effect does not use, and writing factory
presets, are not possible with the messages known.

### What the editor cannot see

- **Bluetooth.** Switching Bluetooth on or off on the pedal tells the editor nothing, and the pedal's settings read
  the same either way: the editor neither shows nor switches it.
- **Settings changed on the pedal by hand**, such as the master volume, are not reported. The settings panel reads
  them each time it opens, and **Read again** does it on request.
- **Tuner, looper and drums**: the pedal reports none of them, so the editor shows what it last sent. With its
  drum screen open, the pedal's display does not redraw when a type or volume arrives from the editor, nor when
  the drum editor is opened again; the value shows after you press DRUM on the pedal once around its items. The
  ten metronome types the editor lists are all the pedal has on firmware V1.0.5.
- **Whether the looper holds a loop.** Changing Pre/Post empties the looper on the pedal, so the editor asks
  first, every time, unless you tell it not to ask again until the page is reloaded. The record and play volume
  leave the loop alone.
- **The pedal's own unsaved mark.** The * on the pedal's display means that something was written since the
  preset was selected, not that the sound differs from the stored preset. After a change that was taken back, the
  editor's comparison finds no difference while the pedal may still show its * until the preset is selected again
  or saved.
- **The footswitch mode** (preset mode or stomp mode) is not reported and cannot be read.

### Effect names and ranges: the catalogue

Which effects a module offers, and the name and range of each parameter, come from a catalogue that ships with the
app (`src/lib/catalog/public-catalog.json`; the numbers of effects and parameters are in the About panel).

- Effect names, parameter names, ranges, steps, kinds and Sync links are from
  [SonicMaster](https://github.com/Skyggedans/SonicMaster) (MIT licence, Copyright (c) 2026 Andrii Klaptsov).
- Measured on a pedal by this project (firmware V1.0.5): the parameter defaults, three effect numbers, two delay
  effects, the ranges the pedal accepts, the order of the delay menu and the note values of Sync.
- The names of 21 parameters that SonicMaster does not list are the pedal's own names for them.
- The demo uses the same catalogue, with made-up presets.
- **About → Load a catalogue file…** keeps a catalogue file of your own in your browser; it is used instead of
  the shipped one at once, also for a pedal that is already connected (nothing is sent for that). The format is described at the top of [`src/lib/catalog.ts`](src/lib/catalog.ts).
- Should no catalogue load, a pedal is shown with effect numbers and raw values; effects and parameters cannot be
  changed then, while switches, chain, volume, tempo, presets, settings and backups work.

### The factory presets as a backup file

`tools/factory-backup/` is a command-line tool that rebuilds the 100 presets of a new pedal as a backup file, from
the vendor's firmware file and the vendor's app on your computer, without a pedal. Open the file in **Backups** to
see which of your presets differ from the factory state, or to [restore](#restoring) user presets from it. Neither
the firmware, the app nor the result is part of this repository. See [its README](tools/factory-backup/README.md).

## Browser support

- **Chrome or Edge on a computer** (Windows, macOS, Linux): the page talks to the pedal over
  [WebMIDI](https://developer.mozilla.org/docs/Web/API/Web_MIDI_API) with System Exclusive. Tried so far: Chrome on
  macOS.
- **Firefox and Safari** show the page with a note and the demo; they cannot connect (Safari has no WebMIDI,
  Firefox's was never tried with the pedal).
- **Phones** get a short "made for a computer" notice and the demo.
- Light and dark theme (the system's, or the switch in the header); everything works with the keyboard.

## Good to know

- On the first visit a panel explains what the editor is and links the
  [terms of use](https://klaushofrichter.github.io/smartbox-editor/terms.html) ([TERMS.md](TERMS.md)). Once accepted
  (remembered in the browser, until the terms change) the ⓘ button shows it any time, with version, hardware status,
  catalogue and thanks.
- The first **Connect device** asks the browser for permission to use MIDI devices; the page connects by itself
  afterwards: when it is opened, and when the pedal is plugged in while it is open. Connecting only reads. Once the
  terms are accepted, the ⓘ panel also opens at the start of a browser session in which no pedal is connected.
- When the pedal is unplugged, a warning says so; the presets shown are then those of the last connection, and
  nothing can be changed. When the pedal is back the editor connects again and reads everything anew (at once when
  the pedal was away for six seconds or more, else when six seconds have passed since it was unplugged); nothing that was waiting to be sent is sent then. **Disconnect** keeps the editor disconnected until you
  choose Connect device again.
- The demo never touches a pedal.
- The editor never sends a factory reset or a firmware update: the protocol library cannot build those messages.
  Saving, renaming, copying a preset, settings and deleting the looper's loop ask first, every time. Changing the
  looper's Pre/Post, which empties the looper, asks too.
- A click on the dimmed area around a dialog closes only a dialog that holds nothing unsaved and asks nothing
  (About, Backups, the comparison with the stored preset). Every other dialog stays until you use its buttons or
  press Escape, and a restore that is running cannot be closed.
- A copy changes what is stored, not what the pedal plays: after copying onto the current preset, select it again
  to hear the copy.
- If the pedal stops answering, the editor stops sending and says so. It does not try again by itself: see
  [If the pedal stops answering](#if-the-pedal-stops-answering).
- The activity log (☰) shows every message in both directions, decoded, and can be saved as a text file: useful
  when something does not work as expected.

## Troubleshooting

### If the pedal stops answering

The editor then stops sending and shows a banner; nothing stored on the pedal is lost. Try these in order:

1. **Reconnect** (the button in the banner). The editor leaves the MIDI port alone for a few seconds, then connects
   again. Close other programs that use the pedal first.
2. **Switch the pedal off and on.** The editor connects again when the pedal is back. Unsaved changes to the
   current preset are gone then; stored presets and settings stay. This is what helps when the pedal went silent
   after its cable was pulled and plugged in again, which was seen once in two tries.
3. **Restart the browser**: close all its windows, not only the tab, then open the page again. A browser can keep
   listing the pedal and still get no answers, for example after the computer's MIDI service was restarted.

The activity log (☰) shows what was sent last and can be saved as a text file.

### Other things

- **"No Smart Box found"**: connect the pedal by USB, switch it on, and close other programs that use it.
- **The browser does not ask about MIDI devices**, or connecting says it is not allowed: allow "MIDI devices" for
  the site in the address bar, then connect again.
- **A note that another program seems to be talking to the pedal**: close the other editor; two at once confuse
  each other.

## Development

```sh
npm ci
npm run dev           # http://localhost:5173/smartbox-editor/ (add ?demo=1 for the demo)
npm test              # unit tests, and the protocol library's own tests
npm run check         # type check
npm run build && npm run preview   # the site as GitHub Pages serves it, under /smartbox-editor/
npm run e2e           # browser tests on the built app: Chromium against a simulated pedal; Pixel, iPhone, Firefox with the demo
npm run lighthouse    # Lighthouse on the built app
npm run screenshots   # renders docs/screenshots/
npm run test:links    # the addresses the app links to still answer (daily in CI, with a check of the published site)
```

Node 26 (`.nvmrc`). Type checking uses TypeScript 7 (`@typescript/native`, through `svelte-check --tsgo`); TypeScript
6 is installed as `typescript` because svelte-check still needs it. The browser tests need
`npx playwright install chromium firefox webkit` once.

Branches: work on a feature branch, open a pull request to `main`; a release is a pull request from `main` to
`production`. The checks `test`, `e2e` and `codeql` must pass. Every push to `production` publishes the app on GitHub
Pages with a calendar version (`YYYY.MM.DD.N`, shown in the About panel and the footer) and records it as a GitHub
release once the published page was seen with that version. Decisions are recorded in
[docs/decisions.md](docs/decisions.md).

### The protocol library

`src/lib/protocol/` is a copy of the Smart Box protocol library: framing, messages, the send guard, the client that
follows the pedal's conversation rules, the WebMIDI adapter and a simulated pedal ([its README](src/lib/protocol/README.md)).
It is developed in a private research repository, where every message was checked on a pedal, and copied here
unchanged:

```sh
node scripts/sync-protocol.mjs ../smartbox   # copies <checkout>/lib and records the commit and a hash per file
node scripts/sync-protocol.mjs --check       # the copy is still what was synced (part of npm test)
```

Do not edit the files here; change the library, then sync.

### The catalogue

`src/lib/catalog/public-catalog.json` is a copy too, of the public catalogue built in the same research repository:

```sh
node scripts/sync-catalog.mjs ../smartbox    # copies the one file and records the commit, a hash and the counts
node scripts/sync-catalog.mjs --check        # the copy is still what was synced (part of npm test)
```

Nothing else of the research repository is copied.

## License and attributions

The source code is under the [MIT license](LICENSE). Using the app is subject to the [terms of use](TERMS.md).

- The protocol library builds on what the open-source editor [SonicMaster](https://github.com/Skyggedans/SonicMaster)
  (MIT license) published about the pedal's messages: the framing, the ranges of the global settings, and the names
  of the footswitch and expression targets (`src/lib/protocol/constants.js` says where each comes from).
- The shipped effect catalogue takes its effect names, parameter names, ranges, steps, kinds and Sync links from
  SonicMaster's data files. SonicMaster is Copyright (c) 2026 Andrii Klaptsov and under the MIT licence; its
  copyright notice and licence text are in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) and in the app's About
  panel. Defaults, three effect numbers, two delay effects, the accepted ranges, the delay menu's order and the
  note values were measured on a pedal by this project.
- Other public sources the library's README names were read for the protocol; none of their text or data is here.
- No SONICAKE software, firmware, presets, preset names, images or manual text are part of this repository. Effect
  and parameter names are used as facts about the pedal ([docs/decisions.md](docs/decisions.md), SB-016).
