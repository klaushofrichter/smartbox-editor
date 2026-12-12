# Factory backup generator

A command-line tool that rebuilds the 100 presets of a new Smart Box as a backup file in the editor's format,
without a pedal. It takes them from two things you get from the vendor yourself: the firmware file and the app.

It reads files and writes one file. It never talks to a pedal.

**This repository contains neither input and none of the output.** The firmware, the app and the presets in them
are the vendor's. The tool only knows where in those files to look. Keep what it writes on your own computer.

## What you need

| Input | Where from | What the tool takes from it |
|---|---|---|
| The firmware file (`.bin`) | the vendor's download page for the Smart Box | the 50 factory presets, and the pedal's own table of effects and parameters with their ranges |
| The vendor's phone app, installed on this computer (on a Mac with Apple silicon, from the App Store) | found by itself in the Applications folder, or given with `--app` | a second, independent list of effects and parameters, including the cabinets and the IR and Clone slots that the firmware's table does not list |

Node 26 (`.nvmrc`) and `npm ci`.

## Use

```sh
npm run factory-backup -- path/to/firmware.bin --out path/to/folder
```

| Option | Meaning |
|---|---|
| `--out <folder>` | where the backup file goes (required) |
| `--app <path>` | the app bundle, or its `qme20_module_data.json`; left out, the installed app is found |
| `--no-app` | firmware only: no cross-check, and IR and Clone entries in the presets are not checked |
| `--compare <backup.json>` | says whether the result holds the same 100 presets as a backup the editor made from a pedal |

It writes `smartbox-backup-factory-<firmware version>.json`. P01–P50 are written as copies of F01–F50, which is
what a pedal holds before any preset is saved. In the editor, **Backups → Open a backup file…** shows it, and
**Compare with the pedal** tells you which of your presets differ from the factory state.

## What it checks before it writes

1. The file is a firmware file for this family (`HTFW` container) and holds exactly 50 presets.
2. Every effect that the firmware's table and the app both list is the same in both: name, parameters, value
   slots, ranges, steps and defaults.
3. Every preset uses, in each module, an effect that module has, with every value inside its range.
4. The protocol library encodes each preset and reads back exactly what went in.

If one check fails it says which and writes nothing.

## Limits

- Tried with firmware V1.0.5 and app 1.8.2 only. With those, the result held the same 100 presets as a backup read
  from a pedal that still had its factory presets. Another firmware version may lay its data out differently; the
  checks are there to stop the tool then.
- Presets only. The pedal's global settings are not in the editor's backup format, and their factory values are not
  known.
- The editor cannot write a backup back to a pedal yet, so the file is for looking at and comparing.

## How the firmware file is laid out

For those who want to check the tool's reading (`firmware.mjs`):

- Header: `HTFW`, the product name at 0x0C, a version field at 0x1C (`V`, 1, 0, 5 in V1.0.5, other bytes in
  V1.0.6; the tool takes the version from the text `V1.0.x` in the data instead), then from 0x38 one 16-byte entry per section:
  tag, address, offset, size (little-endian). Section data starts at 0x88. Nothing is compressed or encrypted.
- A factory preset is a 0x400-byte record `A5 5A 01 00 FF FF`, a 16-bit length 0x198, two bytes, the name
  (11 bytes), volume (1), tempo (2), the mask of switched-on modules (2), two bytes, the chain (10), ten 32-bit
  effect numbers, 80 parameter values as 32-bit floats (ten modules of eight slots), two 32-bit footswitch masks
  and two bytes.
- The effect table starts with `FF FF FF FF` and its size, has ten offsets from 0x14, one per module, each to a
  count and a list of offsets to effects. An effect is: number (4), four bytes, parameter count (1), three bytes,
  the offsets of its name and type name (2 each), then 24 bytes per parameter: two bytes, name offset (2), minimum,
  maximum, step and default as floats, the value slot (1) and three bytes; the names follow.

The tests (`node --test tools/factory-backup/`) build a made-up firmware file and a made-up app data file.
