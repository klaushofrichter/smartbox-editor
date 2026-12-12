// Restore: user presets back to the factory presets of the same number, or to a backup file. The plan is shown
// first, a backup made in this session is needed, one question names the count, and nothing that overwrites stored
// data reaches the pedal before its yes. Every backup here is invented: built from the simulated pedal's made-up
// presets and changed in the test.
import type { Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { PERSISTENT, connect, currentPreset, expect, expectAccessible, presetButton, receivedOpcodes, test } from './helpers';

type Stored = { index: number; name: string; preset: { volume: number; bpm: number; enabledMask: number; chain: number[]; effects: number[]; values: number[][]; footswitchMasks: number[]; section4?: number[] } };
const WRITES = ['11 42', '11 43', '11 44', '11 47', '11 48', '11 49', '11 4D', ...PERSISTENT];

const presets = (page: Page): Promise<Stored[]> => page.evaluate(() => window.__pedal!.sim.presets.map((p, index) => ({ index, name: p.name, preset: JSON.parse(JSON.stringify(p.preset)) })));
const sentFrom = async (page: Page, from: number) => (await receivedOpcodes(page)).slice(from);
const writesFrom = async (page: Page, from: number) => (await sentFrom(page, from)).filter((op) => WRITES.includes(op));
const persistentFrom = async (page: Page, from: number) => (await sentFrom(page, from)).filter((op) => PERSISTENT.includes(op));
const count = async (page: Page) => (await receivedOpcodes(page)).length;
/** A backup file as the editor writes it, from presets the test made up. */
const backupFile = (list: Stored[], name = 'invented-backup.json') => ({
  name,
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify({ format: 'smartbox-editor-backup', version: 1, created: '2026-12-01T10:00:00.000Z', app: 'test', firmware: null, presets: list })),
});
const same = (a: Stored, b: Stored) => JSON.stringify([a.name, a.preset]) === JSON.stringify([b.name, b.preset]);

async function openBackup(page: Page, list: Stored[], name?: string) {
  await page.getByRole('button', { name: 'Backups' }).click();
  const backups = page.getByRole('dialog', { name: 'Backups' });
  await backups.getByLabel('Open a backup file…').setInputFiles(backupFile(list, name));
  return backups;
}
const plan = (page: Page, title = 'Restore from a backup') => page.getByRole('dialog', { name: title });
const planRow = (dialog: ReturnType<typeof plan>, label: string) => dialog.locator('tbody tr').filter({ has: dialog.page().locator(`th:text-is("${label}")`) });
const results = (dialog: ReturnType<typeof plan>) => dialog.getByRole('list', { name: 'Result for each preset' }).getByRole('listitem');
/** "Back up first" in the plan: the file is written from the presets read for the plan, with no further read. */
async function backUpFirst(page: Page, dialog: ReturnType<typeof plan>) {
  await expect(dialog.getByRole('button', { name: 'Back up first' })).toBeVisible({ timeout: 15_000 }); // the plan is there
  const before = await count(page);
  const [download] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Back up first' }).click()]);
  expect(await count(page)).toBe(before);
  await expect(dialog.getByTestId('restore-backup-state')).toContainText(`Saved ${download.suggestedFilename()}`);
  return download;
}
/** "Close" below a result (the dialog's own ✕ has the same name). */
const closeResult = (dialog: ReturnType<typeof plan>) => dialog.locator('.actions').getByRole('button', { name: 'Close' }).click();
const confirmButton = (dialog: ReturnType<typeof plan>) => dialog.getByRole('button', { name: /^Overwrite \d+ presets? on the pedal$/ });
/** The changes most tests restore: P04 and P05 differ from every stored preset, so both are rebuilt. */
const twoRebuilds = (list: Stored[]) => {
  list[3].preset.values[3][0] = 71;
  list[3].preset.volume = 4;
  list[4].preset.volume = 5;
  return list;
};
async function startRebuilds(page: Page, arm: () => Promise<unknown> = async () => {}) {
  await connect(page);
  const backup = twoRebuilds(await presets(page));
  await openBackup(page, backup);
  await page.getByRole('button', { name: 'Restore user presets from invented-backup.json…' }).click();
  const dialog = plan(page);
  await expect(dialog.getByTestId('restore-summary')).toHaveText('48 no change · 0 copies · 2 to rebuild');
  await backUpFirst(page, dialog);
  const before = await count(page);
  await arm();
  await confirmButton(dialog).click();
  return { dialog, backup, before };
}

test('reset one preset to factory from its row: plan, backup, one question, one copy, the result and the report', async ({ page }) => {
  await connect(page, { current: 49 });
  await page.evaluate(() => {
    const { presets } = window.__pedal!.sim;
    presets[49] = { name: 'Mine', preset: { ...JSON.parse(JSON.stringify(presets[49].preset)), volume: 3 } };
    window.__pedal!.sim.hand.selectPreset(49); // the pedal plays what it stores, as after a save made on it
  });
  await expect(page.getByRole('slider', { name: 'Preset volume' })).toHaveValue('3');
  const before = await count(page);
  await page.getByRole('button', { name: 'Reset P50 to factory…' }).click();
  const dialog = plan(page, 'Reset user presets to factory');
  await expect(dialog.getByTestId('restore-hardware')).toContainText('Restoring single presets has been tried on a Smart Box: by a copy, by a rebuild and as a reset to factory');
  // one row, for this preset only
  await expect(dialog.getByRole('table').locator('tbody tr')).toHaveCount(1, { timeout: 15_000 });
  await expect(planRow(dialog, 'P50')).toContainText('Copy from F50');
  await expect(dialog.getByTestId('restore-warning')).toContainText('This overwrites 1 user preset on the pedal (P50)');
  await expectAccessible(page);
  // until a backup was made in this session the question cannot be answered with yes
  const yes = dialog.getByRole('button', { name: 'Overwrite 1 preset on the pedal' });
  await expect(yes).toBeDisabled();
  expect(await writesFrom(page, before)).toEqual([]);
  expect((await sentFrom(page, before)).filter((op) => op !== '12 4F')).toEqual([]); // 100 reads of stored presets, nothing else
  const download = await backUpFirst(page, dialog);
  const saved = JSON.parse(readFileSync(await download.path(), 'utf8'));
  expect(saved.presets[49]).toMatchObject({ index: 49, name: 'Mine' }); // the pedal as it is before the restore
  await expect(yes).toBeEnabled();
  // unticked, nothing can be overwritten
  await dialog.getByRole('checkbox', { name: 'Overwrite P50' }).uncheck();
  await expect(dialog.getByRole('button', { name: 'Overwrite 0 presets on the pedal' })).toBeDisabled();
  await dialog.getByRole('checkbox', { name: 'Overwrite P50' }).check();
  expect(await writesFrom(page, before)).toEqual([]);

  await yes.click();
  await expect(dialog.getByTestId('restore-outcome')).toContainText('Done. 1 preset: 1 identical.', { timeout: 15_000 });
  await expect(results(dialog)).toHaveText([/^P50\s*Deep Cloud\s*Identical\s*Identical to what was wanted, byte for byte\.$/]);
  await expect(dialog).toContainText('P50, the preset that was current before, is selected again. It was restored, so the pedal now plays the restored sound.');
  expect(await writesFrom(page, before)).toEqual(['11 4B', '11 43']);
  const now = await presets(page);
  expect(same(now[49], { ...now[99], index: 49 })).toBe(true);
  await expectAccessible(page);
  const [report] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Save the report' }).click()]);
  expect(report.suggestedFilename()).toMatch(/^smartbox-restore-report-\d{4}-\d\d-\d\d-\d{4}\.txt$/);
  const text = readFileSync(await report.path(), 'utf8');
  expect(text).toContain('Reset user presets to the factory presets of the same number');
  expect(text).toMatch(/P50 {2}Deep Cloud {2}Identical {6}planned: Copy from F50/);
  expect(text).toContain('The run went through to the end.');
  await closeResult(dialog);
  await expect(dialog).toBeHidden();
  await expect(currentPreset(page)).toHaveText('P50 Deep Cloud');
  await expect(page.getByRole('slider', { name: 'Preset volume' })).toHaveValue(String(now[99].preset.volume));
  // the activity log has the run, decoded as usual
  await page.getByRole('button', { name: 'Activity log and self-test' }).click();
  await expect(page.getByRole('log')).toContainText('Restore: 1 user preset will be overwritten (reset to factory).');
  await expect(page.getByRole('log')).toContainText('COPY (stored on the pedal): F50 onto P50, name included');
  await expect(page.getByRole('log')).toContainText('Restore P50: Identical to what was wanted, byte for byte.');
});

test('cancel, Escape and the close button leave the plan without sending anything', async ({ page }) => {
  await connect(page);
  await page.evaluate(() => { window.__pedal!.sim.presets[4].preset.volume = 1; });
  for (const leave of ['Cancel', 'Close', 'Escape']) {
    const before = await count(page);
    await page.getByRole('button', { name: 'Reset P05 to factory…' }).click();
    const dialog = plan(page, 'Reset user presets to factory');
    await expect(planRow(dialog, 'P05')).toContainText('Copy from F05', { timeout: 15_000 });
    if (leave === 'Escape') await page.keyboard.press('Escape');
    else await dialog.getByRole('button', { name: leave, exact: true }).click();
    await expect(dialog).toBeHidden();
    expect(await writesFrom(page, before)).toEqual([]);
  }
  expect((await presets(page))[4].preset.volume).toBe(1);
});

test('reset many to factory from Backups: only the ticked presets are overwritten', async ({ page }) => {
  await connect(page);
  await page.evaluate(() => {
    const { presets } = window.__pedal!.sim;
    for (const i of [2, 7, 20, 33]) presets[i] = { name: `Mine ${i}`, preset: { ...JSON.parse(JSON.stringify(presets[i].preset)), bpm: 41 } };
  });
  await page.getByRole('button', { name: 'Backups' }).click();
  await page.getByRole('dialog', { name: 'Backups' }).getByRole('button', { name: 'Reset user presets to factory…' }).click();
  const dialog = plan(page, 'Reset user presets to factory');
  await expect(dialog.getByTestId('restore-summary')).toHaveText('46 no change · 4 copies · 0 to rebuild', { timeout: 15_000 });
  await expect(dialog.getByRole('table').locator('tbody tr')).toHaveCount(50);
  await expect(dialog.getByRole('checkbox')).toHaveCount(4); // only what would be written can be ticked
  await expect(planRow(dialog, 'P01')).toContainText('No change: the pedal already holds it');
  await expect(dialog.getByTestId('restore-warning')).toContainText('This overwrites 4 user presets on the pedal (P03, P08, P21, P34)');
  await dialog.getByRole('button', { name: 'Tick none' }).click();
  await expect(dialog.getByTestId('restore-warning')).toHaveText('No preset is ticked.');
  await dialog.getByRole('button', { name: 'Tick all' }).click();
  await dialog.getByRole('checkbox', { name: 'Overwrite P08' }).uncheck();
  await backUpFirst(page, dialog);
  const before = await count(page);
  await dialog.getByRole('button', { name: 'Overwrite 3 presets on the pedal' }).click();
  await expect(dialog.getByTestId('restore-outcome')).toContainText('Done. 3 presets: 3 identical.', { timeout: 15_000 });
  await expect(results(dialog)).toHaveCount(3);
  expect(await writesFrom(page, before)).toEqual(['11 4B', '11 4B', '11 4B', '11 43']);
  const now = await presets(page);
  for (const i of [2, 20, 33]) expect(same(now[i], { ...now[i + 50], index: i })).toBe(true);
  expect(now[7].name).toBe('Mine 7');
  await closeResult(dialog);
  // the list shows the names the pedal has now
  await page.getByRole('dialog', { name: 'Backups' }).getByRole('button', { name: 'Close' }).click();
  await expect(presetButton(page, 'P03')).toContainText(now[52].name);
  await expect(presetButton(page, 'P08')).toContainText('Mine 7');
});

test('nothing to restore: the plan says so and offers no yes', async ({ page }) => {
  await connect(page);
  const before = await count(page);
  await page.getByRole('button', { name: 'Backups' }).click();
  await page.getByRole('dialog', { name: 'Backups' }).getByRole('button', { name: 'Reset user presets to factory…' }).click();
  const dialog = plan(page, 'Reset user presets to factory');
  await expect(dialog.getByTestId('restore-warning')).toHaveText('Nothing to restore: the pedal already holds all of this.', { timeout: 15_000 });
  await expect(dialog.getByRole('button', { name: 'Overwrite 0 presets on the pedal' })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  expect(await writesFrom(page, before)).toEqual([]);
});

test('restore from an invented backup: no change, copy, copy and rename, rename, rebuild (identical and same settings), skipped', async ({ page }) => {
  test.setTimeout(60_000);
  await connect(page);
  const backup = await presets(page);
  backup[5].preset.volume = 17; // equals nothing on the pedal: rebuilt, and comes out identical
  backup[5].preset.values[3][0] = 71;
  backup[5].name = 'Rebuilt';
  backup[6].preset.section4 = [1, 2]; // no message writes this
  backup[6].preset.bpm = 77;
  backup[7].preset.bpm = 177; // rebuilt, but a left-over value in a slot its effect does not use cannot be written
  backup[7].preset.values[0][6] = 21;
  backup[8].preset.effects[3] = 4242; // not an effect of the catalogue
  backup[9].preset.values[3][0] = 500; // outside the range
  await page.evaluate(() => {
    const { presets } = window.__pedal!.sim;
    presets[1].preset.volume = 2; // the backup's P02 still equals F02: one copy
    presets[2].name = 'Renamed'; // F03 has sound and name: one copy
    presets[3].name = 'Lonely'; // nothing else holds this sound…
    presets[53].preset.volume = 99; // …since F04 differs now: a rename
    presets[4] = { name: 'Else', preset: JSON.parse(JSON.stringify(presets[30].preset)) };
    presets[54].name = 'Other'; // F05 has the sound under another name: copy, then rename
  });
  const before = await count(page);
  const backups = await openBackup(page, backup);
  await backups.getByRole('button', { name: 'Restore user presets from invented-backup.json…' }).click();
  const dialog = plan(page);
  await expect(dialog.getByTestId('restore-summary')).toHaveText('41 no change · 4 copies · 2 to rebuild · 3 skipped', { timeout: 15_000 });
  await expect(dialog).toContainText('Each user preset you tick is overwritten with the preset of that number in invented-backup.json.');
  await expect(planRow(dialog, 'P02')).toContainText('Copy from F02');
  await expect(planRow(dialog, 'P03')).toContainText('Copy from F03');
  await expect(planRow(dialog, 'P04')).toContainText('Rename to “Dark Glass”: the sound is already there');
  await expect(planRow(dialog, 'P05')).toContainText('Copy from F05, then rename to “Soft Glass”');
  await expect(planRow(dialog, 'P06')).toContainText('Rebuild: select it, set what differs, compare, save');
  await expect(planRow(dialog, 'P07')).toContainText('Skipped: its section 0004 is 1, 2, not 1, 1 as in every preset read from a pedal; no message is known that writes it');
  await expect(planRow(dialog, 'P09')).toContainText('Skipped: effect number 4242 is not in the catalogue for AMP');
  await expect(planRow(dialog, 'P10')).toContainText('Skipped: AMP Gain is 500, outside 0 to 100');
  await expect(dialog).toContainText('A rebuilt preset can come out with the same settings instead');
  await expect(dialog.getByRole('checkbox')).toHaveCount(6); // a skipped preset cannot be ticked
  await expectAccessible(page);
  await backUpFirst(page, dialog);
  expect(await writesFrom(page, before)).toEqual([]);

  await dialog.getByRole('button', { name: 'Overwrite 6 presets on the pedal' }).click();
  // while it runs the dialog cannot be closed away
  await expect(dialog.getByRole('button', { name: 'Stop after this preset' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Close' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId('restore-outcome')).toContainText('Done. 6 presets: 5 identical, 1 same settings.', { timeout: 30_000 });
  await expect(results(dialog)).toHaveText([
    /^P02.*Identical\s*Identical to what was wanted, byte for byte\.$/,
    /^P03.*Identical/,
    /^P04\s*Dark Glass\s*Identical/,
    /^P05\s*Soft Glass\s*Identical/,
    /^P06\s*Rebuilt\s*Identical/,
    /^P08.*Same settings\s*Same settings: every setting its effects use is equal\. 1 value in slots the effects do not use differs; live writes cannot set those, and they do not change the sound\.$/,
  ]);
  expect(await writesFrom(page, before)).toEqual([
    '11 4B', '11 4B', // P02, P03
    '11 43', '11 4C', // P04: selected, renamed
    '11 4B', '11 43', '11 4C', // P05: copied, selected, renamed
    '11 43', '11 48', '11 42', '11 4A', // P06: selected, a parameter, the volume, saved
    '11 43', '11 42', '11 4A', // P08: selected, the tempo, saved
    '11 43', // the preset that was current before
  ]);
  const now = await presets(page);
  for (const i of [0, 1, 2, 3, 4, 5]) expect(same(now[i], backup[i]), `P${i + 1}`).toBe(true);
  expect(now[7].preset.bpm).toBe(177);
  expect(now[7].preset.values[0][6]).toBe(0);
  expect([now[6].preset.bpm, now[8].preset.effects[3], now[9].preset.values[3][0]]).not.toEqual([77, 4242, 500]);
  // factory presets are compared, never written
  expect([now[53].preset.volume, now[54].name]).toEqual([99, 'Other']);
  await expect(dialog).toContainText('P01, the preset that was current before, is selected again; it was not changed by this run.');
  await expectAccessible(page);
  const [report] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Save the report' }).click()]);
  const text = readFileSync(await report.path(), 'utf8');
  expect(text).toContain('Restore user presets from the backup file invented-backup.json');
  expect(text).toContain('6 presets: 5 identical, 1 same settings.');
  await closeResult(dialog);
  await expect(currentPreset(page)).toContainText('P01');
  // compared with the pedal now, the backup differs only where presets were skipped or could not be identical
  await backups.getByRole('button', { name: 'Compare with the pedal' }).click();
  await expect(backups).toContainText('5 of 100 presets differ from the pedal.', { timeout: 15_000 });
});

test('one preset of an opened backup: "Restore…" on its row plans and writes that preset only', async ({ page }) => {
  await connect(page);
  const backup = await presets(page);
  backup[49].preset.volume = 17;
  backup[49].name = 'Fifty';
  backup[10].preset.volume = 18;
  const backups = await openBackup(page, backup);
  // user presets have the button, factory presets do not
  await expect(backups.getByRole('button', { name: /^Restore P\d\d from this backup…$/ })).toHaveCount(50);
  await expect(backups.getByRole('button', { name: /^Restore F\d\d/ })).toHaveCount(0);
  const before = await count(page);
  await backups.getByRole('button', { name: 'Restore P50 from this backup…' }).click();
  const dialog = plan(page);
  await expect(dialog.getByRole('table').locator('tbody tr')).toHaveCount(1, { timeout: 15_000 });
  await expect(planRow(dialog, 'P50')).toContainText('Rebuild');
  await backUpFirst(page, dialog);
  await dialog.getByRole('button', { name: 'Overwrite 1 preset on the pedal' }).click();
  await expect(dialog.getByTestId('restore-outcome')).toContainText('Done. 1 preset: 1 identical.', { timeout: 15_000 });
  expect(await persistentFrom(page, before)).toEqual(['11 4A']);
  const now = await presets(page);
  expect(same(now[49], backup[49])).toBe(true);
  expect(now[10].preset.volume).not.toBe(18); // the other difference of the file was not asked for
  // the rebuild also renamed the preset: the list at the left shows the pedal's name (SB-037)
  await expect(presetButton(page, 'P50')).toContainText('Fifty');
  // a backup counts until something stored changes: the run just changed something, so the next plan asks again
  await closeResult(dialog);
  await backups.getByRole('button', { name: 'Restore P11 from this backup…' }).click();
  await expect(dialog.getByRole('button', { name: 'Back up first' })).toBeVisible({ timeout: 15_000 });
  await expect(dialog.getByRole('button', { name: 'Overwrite 1 preset on the pedal' })).toBeDisabled();
});

// Seen on a pedal (11 December 2026): after P50 was rebuilt from a file that also renamed it, the list at the left
// kept the old name. The names are read from the pedal after every run (SB-037), whatever the library's own check
// after the save did; here the pedal's save drops what the live sound holds in unused slots, so that check ends early.
test('after a rebuild that renames a preset, the list, the header, the copy dialog and Backups show what the pedal holds', async ({ page }) => {
  await connect(page);
  await page.evaluate(() => {
    const { sim } = window.__pedal!;
    sim.assumptions.saveKeepsUnusedSlots = false;
    sim.presets[49].preset.values[1][7] = 9; // a left-over in a slot the effect does not use
  });
  const backup = await presets(page);
  const old = backup[49].name;
  backup[49].preset.volume = 60;
  backup[49].name = 'RESTORE 1';
  const backups = await openBackup(page, backup);
  await backups.getByRole('button', { name: 'Compare with the pedal' }).click();
  await expect(backups).toContainText('1 of 100 presets differ from the pedal.', { timeout: 15_000 });
  await expect(backups).toContainText(`(on the pedal: ${old})`);
  await expect(presetButton(page, 'P50')).toContainText(old);

  await backups.getByRole('button', { name: 'Restore P50 from this backup…' }).click();
  const dialog = plan(page);
  await expect(planRow(dialog, 'P50')).toContainText('Rebuild', { timeout: 15_000 });
  await backUpFirst(page, dialog);
  const before = await count(page);
  await dialog.getByRole('button', { name: 'Overwrite 1 preset on the pedal' }).click();
  await expect(dialog.getByTestId('restore-outcome')).toContainText('Done. 1 preset: 1 same settings.', { timeout: 15_000 });
  // what the library's check said is not lost, and the names were read once, last
  await expect(dialog).toContainText('Saving P50: the library’s own check afterwards said “the stored preset read after the save differs from the live buffer (2 reads)”');
  expect((await sentFrom(page, before)).at(-1)).toBe('12 40');
  expect(await persistentFrom(page, before)).toEqual(['11 4A']);
  expect((await presets(page))[49].name).toBe('RESTORE 1');
  await closeResult(dialog);

  // the comparison made before the run is not shown as the pedal's state any more
  await expect(backups.getByTestId('compare-outdated')).toHaveText("The pedal's presets were changed since the comparison. Compare again to see how they stand now.");
  await expect(backups).not.toContainText(`(on the pedal: ${old})`);
  await expectAccessible(page);
  await backups.getByRole('button', { name: 'Compare with the pedal' }).click();
  await expect(backups).toContainText('The pedal holds the same 100 presets as this backup.', { timeout: 15_000 });
  await expect(backups).not.toContainText('(on the pedal:');
  await backups.getByRole('button', { name: 'Close' }).click();

  // the list at the left, the header and the copy dialog
  await expect(presetButton(page, 'P50')).toContainText('RESTORE 1');
  await expect(presetButton(page, 'P50')).not.toContainText(old);
  await page.getByRole('button', { name: 'Copy F02 to…' }).click();
  const copy = page.getByRole('dialog', { name: 'Copy F02 to…' });
  await expect(copy.getByLabel('Copy onto').locator('option', { hasText: 'P50' })).toHaveText('P50 RESTORE 1');
  await copy.getByRole('button', { name: 'Cancel' }).click();
  await presetButton(page, 'P50').click();
  await expect(currentPreset(page)).toContainText('P50 RESTORE 1');
});

test('a backup made in Backups in this session counts; a file that is not a backup opens nothing', async ({ page }) => {
  await connect(page);
  await page.evaluate(() => { window.__pedal!.sim.presets[4].preset.volume = 1; });
  await page.getByRole('button', { name: 'Backups' }).click();
  const backups = page.getByRole('dialog', { name: 'Backups' });
  await expect(backups).toContainText('Open a backup file to restore from it.');
  await Promise.all([page.waitForEvent('download'), backups.getByRole('button', { name: 'Back up the pedal now' }).click()]);
  await backups.getByRole('button', { name: 'Reset user presets to factory…' }).click();
  const dialog = plan(page, 'Reset user presets to factory');
  await expect(dialog.getByTestId('restore-backup-state')).toHaveText('A backup of this pedal was saved in this session, and nothing stored was changed since.', { timeout: 15_000 });
  await expect(dialog.getByRole('button', { name: 'Back up first' })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Overwrite 1 preset on the pedal' }).click();
  await expect(dialog.getByTestId('restore-outcome')).toContainText('Done. 1 preset: 1 identical.', { timeout: 15_000 });
});

test('unsaved changes are asked about before the plan; "Cancel" keeps them', async ({ page }) => {
  await connect(page);
  await page.evaluate(() => { window.__pedal!.sim.presets[4].preset.volume = 1; });
  await page.getByRole('slider', { name: 'Preset volume' }).fill('35');
  await expect(currentPreset(page)).toContainText('*');
  const before = await count(page);
  await page.getByRole('button', { name: 'Reset P05 to factory…' }).click();
  const ask = page.getByRole('dialog', { name: 'Unsaved changes' });
  await expect(ask).toContainText('P01 has unsaved changes. A restore selects presets on the pedal, which discards them, on the pedal too.');
  await ask.getByRole('button', { name: 'Cancel' }).click();
  await expect(plan(page, 'Reset user presets to factory')).toHaveCount(0);
  expect((await sentFrom(page, before)).filter((op) => op === '12 4F' || WRITES.includes(op))).toEqual([]); // no plan was read, nothing written
  await page.getByRole('button', { name: 'Reset P05 to factory…' }).click();
  await ask.getByRole('button', { name: 'Discard and go on' }).click();
  const dialog = plan(page, 'Reset user presets to factory');
  await backUpFirst(page, dialog);
  expect(await page.evaluate(() => window.__pedal!.sim.live.volume)).toBe(35); // nothing discarded yet
  await dialog.getByRole('button', { name: 'Overwrite 1 preset on the pedal' }).click();
  await expect(dialog.getByTestId('restore-outcome')).toContainText('Done.', { timeout: 15_000 });
  await closeResult(dialog);
  await expect(currentPreset(page)).toHaveText('P01 Warm Glass'); // selected again: the stored sound, no mark
  await expect(page.getByRole('slider', { name: 'Preset volume' })).toHaveValue('60');
});

test('stopping a run: the preset under way is finished, the rest is not done, the current preset is selected again', async ({ page }) => {
  test.setTimeout(60_000);
  await connect(page);
  const backup = await presets(page);
  for (const i of [1, 2, 3, 4, 5, 6]) backup[i].preset.volume = 20 + i;
  await openBackup(page, backup);
  await page.getByRole('button', { name: 'Restore user presets from invented-backup.json…' }).click();
  const dialog = plan(page);
  await expect(dialog.getByTestId('restore-summary')).toHaveText('44 no change · 0 copies · 6 to rebuild', { timeout: 15_000 });
  await backUpFirst(page, dialog);
  const before = await count(page);
  // the pedal holds the first save back for a second, so that the click lands while P02 is under way
  await page.evaluate(() => window.__pedal!.sim.faults.when(0x114a, 'holdAck'));
  await dialog.getByRole('button', { name: 'Overwrite 6 presets on the pedal' }).click();
  await expect(dialog.getByRole('status')).toContainText('Preset 1 of 6: saving P02');
  await dialog.getByRole('button', { name: 'Stop after this preset' }).click();
  await expect(dialog.getByTestId('restore-outcome')).toContainText('Stopped as you asked, after the preset that was under way. 6 presets: 1 identical, 5 not done.', { timeout: 15_000 });
  await expect(results(dialog).nth(1)).toContainText('Not done: the run was stopped before this preset.');
  expect(await persistentFrom(page, before)).toEqual(['11 4A']);
  const now = await presets(page);
  expect(now.slice(1, 7).map((p) => p.preset.volume === backup[p.index].preset.volume)).toEqual([true, false, false, false, false, false]);
  expect(await page.evaluate(() => window.__pedal!.sim.current)).toBe(0);
  expect(await page.evaluate(() => window.__pedal!.sim.dirty)).toBe(false);
});

test('the live sound does not come out as wanted: nothing is saved, the run stops, and "Discard" selects the preset again', async ({ page }) => {
  // a pedal that acknowledges a parameter write of the AMP and does not apply it
  const { dialog, before } = await startRebuilds(page, () => page.evaluate(() => {
    const sim = window.__pedal!.sim as unknown as { _applyParameter: (m: number, p: number, v: number) => unknown };
    const real = sim._applyParameter.bind(sim);
    sim._applyParameter = (m, p, v) => (m === 3 ? { syncChanged: false, applied: v, slot: p, changed: true } : real(m, p, v));
  }));
  const outcome = dialog.getByTestId('restore-outcome');
  await expect(outcome).toContainText('The restore stopped at P04 while comparing the live sound with what is wanted', { timeout: 15_000 });
  await expect(outcome).toContainText('(AMP Gain: 30 instead of 71), so nothing was saved');
  await expect(outcome).toContainText('Stored P04 was not changed: no message that overwrites it had been sent. P04 is the current preset, and its live sound may hold changes from this run that are not saved. Nothing was sent after that.');
  await expect(results(dialog)).toHaveText([/^P04.*Failed/, /^P05.*Not done\s*Not done: the run had stopped\.$/]);
  await expect(dialog).toContainText('The run stopped early; the editor wrote nothing more and selected nothing.');
  expect(await persistentFrom(page, before)).toEqual([]);
  expect((await writesFrom(page, before)).at(-1)).toBe('11 42');
  await expectAccessible(page);
  // the pedal is left as it is: P04 selected, with the changes of the run
  expect(await page.evaluate(() => [window.__pedal!.sim.current, window.__pedal!.sim.dirty])).toEqual([3, true]);
  await dialog.getByRole('button', { name: 'Discard: select P04 again' }).click();
  await expect.poll(() => page.evaluate(() => window.__pedal!.sim.dirty)).toBe(false);
  expect((await writesFrom(page, before)).at(-1)).toBe('11 43');
  const [report] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Save the report' }).click()]);
  expect(readFileSync(await report.path(), 'utf8')).toContain('THE RUN STOPPED at P04 while comparing the live sound with what is wanted');
  await closeResult(dialog);
  await expect(currentPreset(page)).toHaveText('P04 Dark Glass');
});

for (const [what, opcode, nth, fault] of [
  ['a held acknowledgement at a live write', 0x1148, 1, 'held acknowledgement'],
  ['a held acknowledgement at the save', 0x114a, 1, 'held acknowledgement'],
  ['a lost start of the stored preset read after the save', 0x124f, 1, 'lost start'],
  ['a lost start of the live sound read before the save', 0x1241, 3, 'lost start'],
  ['a late answer', 0x1243, 2, 'late answer'],
] as const) {
  test(`${what} in the middle of a run: the editor deals with it and the run goes through`, async ({ page }) => {
    const kind = fault === 'held acknowledgement' ? 'holdAck' : fault === 'lost start' ? 'dropStart' : 'delay';
    const { dialog, backup, before } = await startRebuilds(page, () => page.evaluate(([o, f, n]) => window.__pedal!.sim.faults.when(o as number, f as 'holdAck', n as number), [opcode, kind, nth]));
    await expect(dialog.getByTestId('restore-outcome')).toContainText('Done. 2 presets: 2 identical.', { timeout: 20_000 });
    expect(await page.evaluate(() => window.__pedal!.sim.faultLog)).toEqual([fault]);
    expect(await persistentFrom(page, before)).toEqual(['11 4A', '11 4A']); // nothing was repeated
    const now = await presets(page);
    for (const i of [3, 4]) expect(same(now[i], backup[i])).toBe(true);
    await expect(dialog).toContainText(fault === 'held acknowledgement' ? '1 × an acknowledgement was late and arrived with the next answer' : fault === 'lost start' ? '1 × an answer was incomplete or missing; the editor asked once more.' : '1 × a late answer arrived after the editor had asked again; it was ignored.');
    await expect(page.getByText('Another program seems to be talking to the pedal')).toHaveCount(0);
  });
}

test('a held acknowledgement at a copy: waited for, not repeated', async ({ page }) => {
  await connect(page);
  await page.evaluate(() => {
    window.__pedal!.sim.presets[6].preset.volume = 1;
    window.__pedal!.sim.faults.when(0x114b, 'holdAck');
  });
  await page.getByRole('button', { name: 'Reset P07 to factory…' }).click();
  const dialog = plan(page, 'Reset user presets to factory');
  await backUpFirst(page, dialog);
  const before = await count(page);
  await dialog.getByRole('button', { name: 'Overwrite 1 preset on the pedal' }).click();
  await expect(dialog.getByTestId('restore-outcome')).toContainText('Done. 1 preset: 1 identical.', { timeout: 15_000 });
  expect(await persistentFrom(page, before)).toEqual(['11 4B']);
});

for (const [what, opcode, fault, stage, known] of [
  ['the select', 0x1143, 'silent', 'selecting P04', 'Stored P04 was not changed: no message that overwrites it had been sent.'],
  ['a live write', 0x1148, 'silent', 'setting parameters, volume, tempo and footswitches', 'Stored P04 was not changed: no message that overwrites it had been sent.'],
  ['the save, which is not carried out', 0x114a, 'silent', 'saving P04', 'Whether stored P04 was changed is not known: the pedal did not answer after “saving P04”.'],
  ['the save, which is carried out and not answered', 0x114a, 'silentAfter', 'saving P04', 'Whether stored P04 was changed is not known: the pedal did not answer after “saving P04”.'],
  ['the read after the save', 0x124f, 'silent', 'saving P04', 'Whether stored P04 was changed is not known'],
] as const) {
  test(`silence at ${what}: the run stops, nothing more is sent, and the result says what is known`, async ({ page }) => {
    test.setTimeout(60_000);
    const { dialog, backup, before } = await startRebuilds(page, () => page.evaluate(([o, f]) => window.__pedal!.sim.faults.when(o as number, f as 'silent'), [opcode, fault]));
    const outcome = dialog.getByTestId('restore-outcome');
    await expect(outcome).toContainText(`The restore stopped at P04 while ${stage}`, { timeout: 20_000 });
    await expect(outcome).toContainText(known);
    await expect(outcome).toContainText('Nothing was sent after that.');
    await expect(results(dialog)).toHaveText([/^P04.*Failed/, /^P05.*Not done/]);
    await expect(dialog.getByRole('button', { name: /^Discard/ })).toHaveCount(0); // nothing can be sent to a silent pedal
    const sent = await persistentFrom(page, before);
    expect(sent).toEqual(stage === 'saving P04' ? ['11 4A'] : []);
    const now = await presets(page);
    expect(same(now[3], backup[3])).toBe(fault === 'silentAfter' || opcode === 0x124f);
    expect(now[4].preset.volume).not.toBe(5);
    // nothing is sent into the silence
    const total = await count(page);
    await page.waitForTimeout(1500);
    expect(await count(page)).toBe(total);
    const [report] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Save the report' }).click()]);
    expect(readFileSync(await report.path(), 'utf8')).toContain(`THE RUN STOPPED at P04 while ${stage}`);
    await closeResult(dialog);
    // the calm banner with its three remedies is there, as for any silence
    await expect(page.getByRole('alert').filter({ hasText: 'The pedal has stopped answering' })).toBeVisible();
  });
}

for (const [what, fault, copied] of [['not carried out', 'silent', false], ['carried out and not answered', 'silentAfter', true]] as const) {
  test(`silence at a copy that is ${what}`, async ({ page }) => {
    test.setTimeout(60_000);
    await connect(page);
    await page.evaluate(() => {
      window.__pedal!.sim.presets[6].preset.volume = 1;
      window.__pedal!.sim.presets[7].preset.volume = 1;
    });
    await page.getByRole('button', { name: 'Backups' }).click();
    await page.getByRole('dialog', { name: 'Backups' }).getByRole('button', { name: 'Reset user presets to factory…' }).click();
    const dialog = plan(page, 'Reset user presets to factory');
    await backUpFirst(page, dialog);
    const before = await count(page);
    await page.evaluate((f) => window.__pedal!.sim.faults.when(0x114b, f), fault);
    await dialog.getByRole('button', { name: 'Overwrite 2 presets on the pedal' }).click();
    const outcome = dialog.getByTestId('restore-outcome');
    await expect(outcome).toContainText('The restore stopped at P07 while copying F07 onto P07', { timeout: 20_000 });
    await expect(outcome).toContainText('Whether stored P07 was changed is not known: the pedal did not answer after “copying F07 onto P07”. It holds either what it held before or what the message wrote; a stored preset changes with that one message only.');
    expect(await persistentFrom(page, before)).toEqual(['11 4B']);
    const now = await presets(page);
    expect(now[6].preset.volume === now[56].preset.volume).toBe(copied);
    expect(now[7].preset.volume).toBe(1);
  });
}

test('the pedal is unplugged in the middle of a run: the result stays, and nothing is sent when it is back', async ({ page }) => {
  const { dialog, before } = await startRebuilds(page, () => page.evaluate(() => window.__pedal!.sim.faults.when(0x1148, 'holdAck')));
  await expect(dialog.getByRole('status')).toContainText('setting parameters');
  await page.evaluate(() => window.__pedal!.unplug());
  await expect(dialog.getByTestId('restore-outcome')).toContainText('The restore stopped at P04', { timeout: 15_000 });
  await expect(dialog.getByTestId('restore-outcome')).toContainText('Stored P04 was not changed');
  expect(await persistentFrom(page, before)).toEqual([]);
  await closeResult(dialog);
  await expect(page.getByTestId('unplugged')).toBeVisible();
});
