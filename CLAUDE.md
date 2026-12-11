# Guidance for Claude

This repository is the Smart Box Editor: a public web app (Svelte 5, Vite, TypeScript) that edits a SONICAKE Smart
Box (QME-20) over WebMIDI, published on GitHub Pages. Read `docs/decisions.md` first; decisions marked Klaus are
binding. Record new decisions there (SB-nnn, same format) in the same pull request.

## Safety (binding, SB-005)

- Never send a factory reset, a firmware or update command, or unknown bytes. Everything goes through the protocol
  library's client and its send guard (`src/lib/protocol/`); the app builds no bytes and never uses
  `untestedOnHardware`.
- `src/lib/protocol/` is a copy. Do not edit it: change the library in the research repository, then
  `node scripts/sync-protocol.mjs <checkout>`. `npm test` fails when the copy differs from `src/lib/protocol.synced.json`.
- What overwrites stored data (save, rename, copy, global settings) asks the user first in a dialog, every time, and
  only its yes passes `confirm`. Deleting the looper's loop asks the same way (SB-018), and so does changing the
  looper's Pre/Post, which empties the looper on the pedal (SB-038): its dialog may be told not to ask again until
  the page is reloaded, nothing longer. The `confirm: true` calls live in `src/lib/store.svelte.ts` only;
  `store.test.ts` checks it.
- Restore (SB-028 to SB-033, `src/lib/restore.ts`) is one question for a whole run: the plan on the screen, a
  backup written in this session, a yes that names the count. Keep its rules: user presets only, never a factory
  preset as destination; a copy where a stored preset already equals what is wanted, else select, live writes,
  compare the live sound, save, and never a save after a compare that failed; every stored result read back and
  judged ("identical" or "same settings"); the first thing that does not fit stops the run and nothing is written
  or selected after it; after every run that wrote, also a stopped one, the preset names are read from the pedal
  (SB-037); no parameter number an effect lacks is ever written, so left-over values in unused slots stay
  unrestored. It assumes nothing about what a save or an effect select does to unused slots.
- A copy leaves the pedal's live sound alone. The editor never selects a preset by itself after one (SB-019). A
  restore is the one exception, said in its dialog: it selects presets it rebuilds or renames, and at the end the
  preset that was current before (SB-031).
- Connecting does the four reads and nothing else, whoever starts it. The first connection needs a click (the
  browser asks for MIDI there); after that the editor connects by itself when the page opens or the pedal is plugged
  in, like ge150pro-editor (SB-015): at most once per plugging-in, never before the port's six-second rest (counted
  from when the editor closed or lost the port, not from its return: SB-025), never into a pedal that went silent
  while plugged in, and a lost connection sends nothing more. Keep it that way: no timer that retries, and no
  polling either: what the pedal does not report (the global settings) is read when its panel opens (SB-026).
  Every write is caused by a user action.
- Not in the app, until a decision says otherwise: import, IR or Clone upload, saving or renaming a preset that is
  not current (a restore selects first), writing a factory preset. The ten metronome types are all the drum types
  the pedal has on firmware V1.0.5 (SB-039); control change 94 is never sent with another value.
- From a browser, on a pedal (SB-017, SB-024, SB-036, SB-042): connecting, also by itself, following the pedal (a
  knob turned by hand included), the self-test's reads, and the writes `11 42`, `11 43`, `11 44`, `11 47`, `11 48`,
  `11 49`, `11 4A`, `11 4B` (copy, a factory preset onto a user preset that was not current), `11 4C`, `11 4D` (the
  footswitch panel) and one global setting (`11 11`) are verified, with the tuner, the looper panel (all controls),
  the drum buttons, drum rhythm and volume, unknown volumes set by number, a backup, the settings read on opening
  the panel and "Read again" after a change by hand, the question before unsaved changes are left, and a restore of
  one user preset: by a copy, by a rebuild, and as a reset to factory, each "identical". Replug: works, but the
  pedal can stop answering after a replug until it is switched off and on (seen once in two). Simulator only so
  far: a restore of many presets, a rebuild of a preset with left-over values in unused slots ("same settings"), a
  failure in the middle of a run, a copy onto the current preset or from a user preset, the settings re-read on
  window focus (SB-026), a late acknowledgement of a save or copy, and the three states of the unsaved-changes
  button. A module on both footswitches is not offered. When that changes, update `src/lib/hardware.ts` (the
  "Hardware status" in About), the README and a decision.
- A pedal that stops answering gets the calm banner with three remedies in this order: Reconnect, switch the pedal
  off and on, restart the browser (`src/lib/silence.ts`, SB-024).
- Footswitch assignment is a live write, one module on one footswitch at a time; the footswitch mode is not in the
  app (SB-027).
- What the pedal never reports (tuner, looper, drums) is shown as "last sent", never as the pedal's state (SB-008,
  SB-018). Unsaved changes are shown only when known (SB-020), and they are the editor's comparison: the pedal's own
  * means "something was written" and may stay after a change was taken back (SB-041). A value that is not known gets no slider and no step
  button: it is typed in first, so nothing is sent that starts from a made-up number (SB-035).
- A late answer to the editor's own question is not "another program": the library tells them apart (`lateAnswer`),
  the log notes it, and the banner is for messages nothing the editor sent explains (SB-034).
- The library refuses a parameter number the current effect does not have and a value outside its range, with no
  opt-in (SB-014). Offer only what the catalogue lists for the effect the module has now.

## Vendor data (binding, SB-003, SB-016)

- No vendor images, manual text, preset names of the pedal or research evidence in this repository. The research
  repository is private: copy nothing from it but `lib/` and the public catalogue.
- `src/lib/catalog/public-catalog.json` is the shipped catalogue (effect and parameter names, ranges: SB-016) and a
  copy. Do not edit it: `node scripts/sync-catalog.mjs <checkout>`; `npm test` fails when it differs from
  `public-catalog.synced.json`. Its source's copyright notice and licence text stay in `THIRD-PARTY-NOTICES.md`,
  the About panel and the README.
- `tools/factory-backup/` (SB-023) reads the vendor's firmware file and app on the user's computer. Neither they,
  nor anything read from them, nor the tool's output belong in this repository; its tests use made-up files.
- The demo catalogue is invented and marked so. It is for the tests and is never used with a real pedal (SB-004).
- No model identifiers anywhere in the repository; the two trailer lines of a commit are the only exception.

## Conventions

- Branches: feature branch → pull request into `main`; a release is a pull request `main` → `production`. Pages
  deploys from `production` only. Do not push to either directly.
- Conventional Commits; the subject says what changed for the user. Release notes are made from the commit messages
  (`scripts/release-notes.sh`), so write bodies that read well there.
- Workflows keep their names and job names (`test`, `e2e`, `codeql`; `build`, `deploy`; `links`): branch protection
  and the badges refer to them.
- No retries-as-pass and no skipped tests. A flaky test is a failure to fix at its cause.
- Dialogs (SB-040): a click or tap on the dimmed area closes only a dialog that holds nothing typed, staged or
  unsaved and asks nothing (`outside` on `Dialog.svelte`: About, Backups while it is not reading, the comparison
  with the stored preset). Everything else stays; Escape and the Close and Cancel buttons work everywhere except
  in a running restore and on the first visit's terms.
- Wording: plain sentences, as in ge150pro-editor. "Pedal", "preset", "module", "effect", "live" versus "stored".

## Testing

```sh
npm ci
npm test              # vitest (store, connecting, catalogue, diff, backups, restore, log), the library's own tests and the tools' (node --test)
npm run check         # svelte-check with TypeScript 7
npm run build
npm run e2e           # Playwright: chromium (all flows, simulated pedal behind WebMIDI), pixel, iphone, firefox
npm run lighthouse    # the built site: performance ≥ 90, the other categories 100
npm run screenshots   # docs/screenshots/
node scripts/audit.mjs
```

The browsers come from `npx playwright install chromium firefox webkit`. The simulated pedal for the browser tests
is `e2e/fake-midi.entry.ts` (the library's `sim/pedal.js` behind a replaced `navigator.requestMIDIAccess` and
`navigator.permissions.query`; it can be allowed already, plugged in later, unplugged, or held by another
program, and it has the invented effects or, with `realCatalog`, the shipped catalogue's); every test
ends by checking that the pedal was sent nothing dangerous, nothing it rejected and nothing against the conversation
rules (`e2e/helpers.ts`). Node 26 (`.nvmrc`).
