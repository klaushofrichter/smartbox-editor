// Tuner, looper and drums by control change (deleting the loop asks first); backups; the self-test and the activity log.
import type { Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { PERSISTENT, connect, expect, receivedOpcodes, test } from './helpers';

const sim = <T>(page: Page, expression: string) => page.evaluate(`window.__pedal.sim.${expression}`) as Promise<T>;
const controlChanges = (page: Page) => page.evaluate(() => window.__pedal!.sim.received.filter((r) => r.kind === 'control-change').map((r) => r.bytes));

test('tuner, looper screen and drum machine: sent as control changes, shown as "last sent"', async ({ page }) => {
  await connect(page);
  await page.getByRole('button', { name: 'Tuner, looper and drums' }).click();
  const tools = page.getByRole('dialog', { name: 'Tuner, looper and drums' });
  await expect(tools).toContainText('State not reported by the pedal');
  await expect(tools.getByTestId('tuner-state')).toHaveText('nothing sent yet');

  await tools.getByRole('button', { name: 'Open the tuner' }).click();
  await expect(tools.getByTestId('tuner-state')).toHaveText('last sent: open');
  expect(await sim(page, 'tunerOpen')).toBe(true);
  await tools.getByRole('button', { name: 'Close the tuner' }).click();
  await expect(tools.getByTestId('tuner-state')).toHaveText('last sent: close');
  expect(await sim(page, 'tunerOpen')).toBe(false);

  await tools.getByRole('button', { name: 'Open the looper screen' }).click();
  await expect(tools.getByTestId('looper-state')).toHaveText('last sent: open');
  expect(await sim(page, 'looperOpen')).toBe(true);

  // rhythm and volume need no open drum editor, and do not start the drums (SB-022)
  const drums = tools.getByRole('region', { name: 'Drum machine' });
  await expect(tools.getByTestId('drum-editor-state')).toHaveText('nothing sent yet');
  // the list is the ten metronome types, and says that the pedal has no others (SB-039)
  await expect(tools.getByLabel('Metronome type').locator('option:not([disabled])')).toHaveCount(10);
  await expect(tools.getByTestId('drum-note')).toContainText('These ten metronome types are all the pedal has on firmware V1.0.5');
  await expect(tools.getByTestId('drum-note')).not.toContainText('not yet supported');
  await expect(tools.getByTestId('drum-redraw-note')).toContainText('after you press DRUM on the pedal once around its items');
  await expect(tools.getByTestId('drum-rhythm-state')).toHaveText('nothing sent yet');
  await expect(tools.getByTestId('drum-redraw-note')).toContainText('the pedal\'s display does not redraw when a type or volume arrives');
  await tools.getByLabel('Metronome type').selectOption({ label: 'Metro 6/8' });
  await expect(tools.getByTestId('drum-rhythm-state')).toHaveText('last sent: Metro 6/8');
  // The drum volume is not known until one is sent: no slider and no step button that would start from a
  // made-up number (on a pedal, one step up from "not known" sent 51). The first value is typed.
  await expect(drums.getByRole('slider')).toHaveCount(0);
  await expect(drums.getByRole('button', { name: /Increase|Decrease/ })).toHaveCount(0);
  await expect(tools.getByTestId('unknown-note')).toContainText('there is no slider and no step button');
  const volume = drums.getByRole('spinbutton', { name: 'Drum volume' });
  await expect(volume).toHaveValue('');
  await expect(drums.getByRole('button', { name: 'Set' })).toBeDisabled();
  await volume.press('ArrowUp'); // a step in an empty field is the field's own doing and sends nothing
  await volume.fill('101');
  await expect(drums.getByRole('button', { name: 'Set' })).toBeDisabled();
  expect(await page.evaluate(() => window.__pedal!.sim.received.filter((r) => r.kind === 'control-change' && r.bytes[1] === 95))).toEqual([]);
  await volume.fill('35');
  await volume.press('Enter');
  await expect(drums.getByRole('slider', { name: 'Drum volume' })).toHaveValue('35');
  await expect(drums.locator('output', { hasText: 'last sent: 35' })).toBeVisible();
  // now that a value is known, a step is one step from it
  await drums.getByRole('button', { name: 'Increase Drum volume' }).click();
  await expect(drums.locator('output', { hasText: 'last sent: 36' })).toBeVisible();
  // the line shows the value on its way; the pedal has it a moment later
  await expect.poll(() => page.evaluate(() => window.__pedal!.sim.received.filter((r) => r.kind === 'control-change' && r.bytes[1] === 95).map((r) => r.bytes[2]))).toEqual([35, 36]);
  await expect.poll(() => sim(page, 'drums')).toEqual({ editorOpen: false, playing: false, rhythm: 7, volume: 36 });
  await expect(tools.getByTestId('drum-editor-state')).toHaveText('nothing sent yet');
  await tools.getByRole('button', { name: 'Open the drum editor' }).click();
  await expect(tools.getByTestId('drum-editor-state')).toHaveText('last sent: open');
  await drums.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(tools.getByTestId('drum-play-state')).toHaveText('last sent: play');
  await expect.poll(() => sim(page, 'drums')).toEqual({ editorOpen: true, playing: true, rhythm: 7, volume: 36 });
  await drums.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect.poll(() => sim(page, 'drums.playing')).toBe(false);

  expect(await controlChanges(page)).toEqual([
    [0xb0, 58, 127], [0xb0, 58, 0], [0xb0, 59, 127], [0xb0, 94, 7], [0xb0, 95, 35], [0xb0, 95, 36], [0xb0, 92, 127], [0xb0, 93, 127], [0xb0, 93, 0],
  ]);
  // what is done on the pedal itself stays invisible: the line keeps saying what was sent
  await page.evaluate(() => window.__pedal!.sim.hand.setTuner(true));
  await expect(tools.getByTestId('tuner-state')).toHaveText('last sent: close');
});

test('the looper: record, play, stop, volumes and Pre/Post, shown as "last sent" with a note that the editor cannot see it', async ({ page }) => {
  await connect(page);
  await page.getByRole('button', { name: 'Tuner, looper and drums' }).click();
  const tools = page.getByRole('dialog', { name: 'Tuner, looper and drums' });
  const looper = tools.getByRole('region', { name: 'Looper' });
  await expect(looper.getByTestId('looper-note')).toContainText('The editor cannot see the looper.');
  await expect(looper.getByTestId('looper-note')).toContainText('which is not the looper\'s state');
  await expect(looper.getByTestId('looper-transport-state')).toHaveText('nothing sent yet');
  await expect(looper.getByTestId('looper-placement-state')).toHaveText('nothing sent yet');
  // the volumes are not known until one is sent: no slider, no step buttons, a number to type
  await expect(looper.getByRole('slider')).toHaveCount(0);
  await expect(looper.getByRole('button', { name: /Increase|Decrease/ })).toHaveCount(0);
  await expect(looper.getByText('Not known: type 0 to 100 and choose Set.')).toHaveCount(2);

  await looper.getByRole('button', { name: 'Open the looper screen' }).click();
  await looper.getByRole('spinbutton', { name: 'Record volume' }).fill('80');
  await looper.getByRole('spinbutton', { name: 'Record volume' }).press('Enter');
  await expect(looper.locator('output', { hasText: 'last sent: 80' })).toBeVisible();
  await looper.getByRole('spinbutton', { name: 'Play volume' }).fill('89');
  await looper.locator('form', { hasText: 'Play volume' }).getByRole('button', { name: 'Set' }).click();
  await looper.getByRole('button', { name: 'Increase Play volume' }).click();
  await expect(looper.locator('output', { hasText: 'last sent: 90' })).toBeVisible();
  // Pre/Post asks first, since it empties the looper (SB-038)
  const ask = page.getByRole('dialog', { name: 'Change Pre/Post' });
  await looper.getByRole('button', { name: 'Pre (before the effects)' }).click();
  await ask.getByRole('button', { name: 'Change to Pre and empty the looper' }).click();
  await expect(looper.getByTestId('looper-placement-state')).toHaveText('last sent: Pre');
  await expect(looper.getByRole('button', { name: 'Pre (before the effects)' })).toHaveAttribute('aria-pressed', 'true');
  await expect(looper.getByTestId('looper-transport-state')).toHaveText('last sent: a change of Pre/Post, which empties the looper');
  await expect.poll(() => sim(page, 'looper')).toEqual({ state: 'empty', recordVolume: 80, playVolume: 90, placement: 'pre' });

  await looper.getByRole('button', { name: 'Record', exact: true }).click();
  await expect(looper.getByTestId('looper-transport-state')).toHaveText('last sent: record');
  await expect.poll(() => sim(page, 'looper.state')).toBe('recording');
  await looper.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(looper.getByTestId('looper-transport-state')).toHaveText('last sent: play');
  await expect.poll(() => sim(page, 'looper.state')).toBe('playing');
  await looper.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(looper.getByTestId('looper-transport-state')).toHaveText('last sent: stop');
  await expect.poll(() => sim(page, 'looper.state')).toBe('stopped');
  await looper.getByRole('button', { name: 'Post (after the effects)' }).click();
  await ask.getByRole('button', { name: 'Change to Post and empty the looper' }).click();
  await expect(looper.getByTestId('looper-placement-state')).toHaveText('last sent: Post');
  // as on the pedal: the stopped loop is gone, and the panel says what the editor did
  await expect.poll(() => sim(page, 'looper.state')).toBe('empty');
  await expect(looper.getByTestId('looper-transport-state')).toHaveText('last sent: stop, then a change of Pre/Post, which empties the looper');

  expect(await controlChanges(page)).toEqual([
    [0xb0, 59, 127], [0xb0, 65, 80], [0xb0, 66, 89], [0xb0, 66, 90], [0xb0, 67, 127], [0xb0, 60, 127], [0xb0, 62, 127], [0xb0, 62, 0], [0xb0, 67, 0],
  ]);
  // a footswitch on the pedal starts the loop again: the editor does not notice, and keeps saying what it sent
  await page.evaluate(() => window.__pedal!.sim.hand.setLooperState({ state: 'playing', playVolume: 10 }));
  await expect(looper.getByTestId('looper-transport-state')).toHaveText('last sent: stop, then a change of Pre/Post, which empties the looper');
  await expect(looper.locator('output', { hasText: 'last sent: 90' })).toBeVisible();
  // none of this is part of a preset: no unsaved mark, and nothing but control changes went out after connecting
  await expect(page.getByTestId('current-preset')).not.toContainText('*');
  expect(await receivedOpcodes(page)).toEqual(['12 43', '12 41', '12 43', '12 10', '12 40']);
});

test('the looper: deleting the loop asks first, and sends nothing without the yes', async ({ page }) => {
  await connect(page);
  await page.getByRole('button', { name: 'Tuner, looper and drums' }).click();
  const looper = page.getByRole('dialog', { name: 'Tuner, looper and drums' }).getByRole('region', { name: 'Looper' });
  await looper.getByRole('button', { name: 'Record', exact: true }).click();
  await looper.getByRole('button', { name: 'Play', exact: true }).click();
  await looper.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect.poll(() => sim(page, 'looper.state')).toBe('stopped');
  const sent = [[0xb0, 60, 127], [0xb0, 62, 127], [0xb0, 62, 0]];

  const ask = page.getByRole('dialog', { name: 'Delete the loop' });
  // the dialog open: nothing sent. Cancel, Escape and the close button: nothing sent
  for (const leave of ['Cancel', 'Close', 'Escape']) {
    await looper.getByRole('button', { name: 'Delete the loop…' }).click();
    await expect(ask).toContainText('This erases the loop recorded in the pedal\'s looper. It cannot be brought back.');
    expect(await controlChanges(page)).toEqual(sent);
    if (leave === 'Escape') await page.keyboard.press('Escape');
    else await ask.getByRole('button', { name: leave }).click();
    await expect(ask).toBeHidden();
    expect(await controlChanges(page)).toEqual(sent);
  }
  expect(await sim(page, 'looper.state')).toBe('stopped');
  await expect(looper.getByTestId('looper-transport-state')).toHaveText('last sent: stop');

  await looper.getByRole('button', { name: 'Delete the loop…' }).click();
  await ask.getByRole('button', { name: 'Delete the loop' }).click();
  await expect(ask).toBeHidden();
  await expect(looper.getByTestId('looper-transport-state')).toHaveText('last sent: delete');
  await expect.poll(() => sim(page, 'looper.state')).toBe('empty');
  expect(await controlChanges(page)).toEqual([...sent, [0xb0, 64, 127]]);
  // the tools panel is still there under the question
  await expect(looper).toBeVisible();
});

// Seen on a pedal (11 December 2026): a stopped loop was gone after Post was changed to Pre; the volumes left it.
test('the looper: changing Pre/Post asks first, sends nothing without the yes, and can be told not to ask again', async ({ page }) => {
  await connect(page);
  await page.getByRole('button', { name: 'Tuner, looper and drums' }).click();
  const looper = page.getByRole('dialog', { name: 'Tuner, looper and drums' }).getByRole('region', { name: 'Looper' });
  await expect(looper.getByTestId('looper-placement-note')).toHaveText('Changing Pre/Post empties the looper on the pedal: a loop in it is deleted. The record and play volume leave it alone.');
  await looper.getByRole('button', { name: 'Record', exact: true }).click();
  await looper.getByRole('button', { name: 'Play', exact: true }).click();
  await looper.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect.poll(() => sim(page, 'looper.state')).toBe('stopped');
  // the volumes ask nothing and leave the loop
  await looper.getByRole('spinbutton', { name: 'Record volume' }).fill('80');
  await looper.getByRole('spinbutton', { name: 'Record volume' }).press('Enter');
  await expect(looper.locator('output', { hasText: 'last sent: 80' })).toBeVisible();
  const sent = [[0xb0, 60, 127], [0xb0, 62, 127], [0xb0, 62, 0], [0xb0, 65, 80]];
  expect(await sim(page, 'looper.state')).toBe('stopped');

  const ask = page.getByRole('dialog', { name: 'Change Pre/Post' });
  // the dialog open: nothing sent. Cancel, the close button, Escape and a click beside the dialog: nothing sent
  for (const leave of ['Cancel', 'Close', 'Escape', 'outside']) {
    await looper.getByRole('button', { name: 'Pre (before the effects)' }).click();
    await expect(ask).toContainText('Changing Pre/Post deletes the loop on the pedal.');
    await expect(ask).toContainText('The editor cannot see whether the looper holds a loop, so it asks every time.');
    expect(await controlChanges(page)).toEqual(sent);
    if (leave === 'outside') {
      await page.mouse.click(4, 4);
      await expect(ask).toBeVisible(); // a question is not answered by a click beside it (SB-040)
      await ask.getByRole('button', { name: 'Cancel' }).click();
    } else if (leave === 'Escape') await page.keyboard.press('Escape');
    else await ask.getByRole('button', { name: leave }).click();
    await expect(ask).toBeHidden();
    expect(await controlChanges(page)).toEqual(sent);
  }
  expect(await sim(page, 'looper')).toMatchObject({ state: 'stopped', placement: 'post' });
  await expect(looper.getByTestId('looper-placement-state')).toHaveText('nothing sent yet');

  await looper.getByRole('button', { name: 'Pre (before the effects)' }).click();
  await ask.getByRole('button', { name: 'Change to Pre and empty the looper' }).click();
  await expect(ask).toBeHidden();
  await expect(looper.getByTestId('looper-placement-state')).toHaveText('last sent: Pre');
  await expect.poll(() => sim(page, 'looper')).toMatchObject({ state: 'empty', placement: 'pre' });
  expect(await controlChanges(page)).toEqual([...sent, [0xb0, 67, 127]]);

  // asked again the next time; "do not ask again" holds until the page is reloaded
  await looper.getByRole('button', { name: 'Post (after the effects)' }).click();
  await ask.getByRole('checkbox', { name: 'Do not ask again until this page is reloaded' }).check();
  await ask.getByRole('button', { name: 'Change to Post and empty the looper' }).click();
  await expect(looper.getByTestId('looper-placement-state')).toHaveText('last sent: Post');
  await looper.getByRole('button', { name: 'Pre (before the effects)' }).click();
  await expect(looper.getByTestId('looper-placement-state')).toHaveText('last sent: Pre');
  await expect(ask).toBeHidden();
  expect(await controlChanges(page)).toEqual([...sent, [0xb0, 67, 127], [0xb0, 67, 0], [0xb0, 67, 127]]);
  // the tools panel is still there under the question, and nothing but control changes went out
  await expect(looper).toBeVisible();
  expect(await receivedOpcodes(page)).toEqual(['12 43', '12 41', '12 43', '12 10', '12 40']);
});

test('backup: all 100 presets into a file with read requests only; the file compares equal with the pedal', async ({ page }) => {
  await connect(page);
  const before = (await receivedOpcodes(page)).length;
  await page.getByRole('button', { name: 'Backups' }).click();
  const backups = page.getByRole('dialog', { name: 'Backups' });
  const [download] = await Promise.all([page.waitForEvent('download'), backups.getByRole('button', { name: 'Back up the pedal now' }).click()]);
  expect(download.suggestedFilename()).toMatch(/^smartbox-backup-\d{4}-\d{2}-\d{2}-\d{4}\.json$/);
  const file = JSON.parse(readFileSync(await download.path(), 'utf8'));
  expect(file).toMatchObject({ format: 'smartbox-editor-backup', version: 1, app: 'development build' });
  expect(file.firmware).toMatch(/^V\d/);
  expect(file.presets).toHaveLength(100);
  expect(file.presets[57]).toMatchObject({ index: 57, name: 'Wide Glass' });
  expect(file.presets[57].preset).toEqual(await sim(page, 'presets[57].preset'));
  await expect(backups.getByRole('status')).toContainText(`Saved ${download.suggestedFilename()} with 100 presets`);
  expect((await receivedOpcodes(page)).slice(before)).toEqual(Array(100).fill('12 4F'));

  // the backup just read is shown and can be compared
  await expect(backups.getByRole('list', { name: 'Presets in the backup' }).getByRole('listitem')).toHaveCount(100);
  await backups.getByRole('button', { name: 'Compare with the pedal' }).click();
  await expect(backups).toContainText('The pedal holds the same 100 presets as this backup.');

  // something changes on the pedal; the same file, opened from disk, shows what
  await page.evaluate(() => {
    const { presets } = window.__pedal!.sim;
    presets[2].name = 'Changed';
    presets[2].preset.bpm = 200;
    presets[40].preset.values[3][0] = 99;
  });
  await backups.getByLabel('Open a backup file…').setInputFiles({ name: 'my-backup.json', mimeType: 'application/json', buffer: readFileSync(await download.path()) });
  await expect(backups.getByRole('heading', { name: 'my-backup.json' })).toBeVisible();
  await backups.getByRole('button', { name: 'Compare with the pedal' }).click();
  await expect(backups).toContainText('2 of 100 presets differ from the pedal.');
  const p03 = backups.locator('details', { hasText: 'P03' });
  await expect(p03).toContainText('P03 · Blue Glass (on the pedal: Changed) · 2 differences');
  await p03.locator('summary').click();
  await expect(p03.getByRole('row', { name: /Tempo/ })).toContainText('200 BPM');
  await expect(backups.locator('details', { hasText: 'P41' })).toContainText('1 difference');
  expect((await receivedOpcodes(page)).filter((op) => PERSISTENT.includes(op))).toEqual([]);
  expect(new Set((await receivedOpcodes(page)).slice(before))).toEqual(new Set(['12 4F']));
});

test('backup: a file that is not a backup is refused; reading can be stopped', async ({ page }) => {
  await connect(page);
  await page.getByRole('button', { name: 'Backups' }).click();
  const backups = page.getByRole('dialog', { name: 'Backups' });
  await backups.getByLabel('Open a backup file…').setInputFiles({ name: 'notes.json', mimeType: 'application/json', buffer: Buffer.from('{"hello":1}') });
  await expect(backups.getByRole('alert')).toHaveText('notes.json: the file is not a Smart Box Editor backup');

  let downloads = 0;
  page.on('download', () => downloads++);
  await backups.getByRole('button', { name: 'Back up the pedal now' }).click();
  await expect(backups.getByRole('progressbar')).toBeVisible();
  await backups.getByRole('button', { name: 'Stop' }).click();
  await expect(backups.getByRole('alert')).toHaveText('The backup was not finished; no file was written.');
  await expect(backups.getByRole('progressbar')).toBeHidden();
  expect(downloads).toBe(0);
  expect((await receivedOpcodes(page)).filter((op) => op === '12 4F').length).toBeLessThan(100);
});

test('self-test: reads only, or reads and two live writes that are put back', async ({ page }) => {
  await connect(page);
  await page.getByRole('button', { name: 'Activity log and self-test' }).click();
  const before = (await receivedOpcodes(page)).length;
  await page.getByRole('button', { name: 'Self-test: reads', exact: true }).click();
  const results = page.getByRole('list', { name: 'Self-test results' });
  await expect(results.getByRole('listitem')).toHaveCount(6);
  await expect(results).toContainText('PASS Live buffer, read twice: 10 modules, volume 60, 90 BPM');
  await expect(results).toContainText('PASS Stored preset P01: "Warm Glass"');
  await expect(results).toContainText('SKIP Live writes: not asked for');
  await expect(results).not.toContainText('FAIL');
  expect((await receivedOpcodes(page)).slice(before).every((op) => op.startsWith('12 '))).toBe(true);

  await page.getByRole('button', { name: 'Self-test: reads and live writes' }).click();
  await expect(results.getByRole('listitem')).toHaveCount(7);
  await expect(results).toContainText('PASS Preset volume, set and put back: 60 → 61 → 60');
  await expect(results).toContainText('PASS Tempo, set and put back: 90 → 91 → 90 BPM');
  expect(await page.evaluate(() => [window.__pedal!.sim.live.volume, window.__pedal!.sim.live.bpm])).toEqual([60, 90]);
  expect((await receivedOpcodes(page)).filter((op) => PERSISTENT.includes(op))).toEqual([]);
  await expect(page.getByRole('log')).toContainText('Self-test: 7 passed, 0 failed.');
});

test('the activity log: decoded messages, saved as a text file, cleared', async ({ page }) => {
  await connect(page);
  await page.getByRole('button', { name: 'Activity log and self-test' }).click();
  await expect(page.getByRole('button', { name: 'Activity log and self-test' })).toHaveAttribute('aria-expanded', 'true');
  const log = page.getByRole('log');
  await page.locator('.panel').getByRole('switch', { name: 'AMP on' }).click();
  await expect(log).toContainText('AMP off');
  await expect(log).toContainText('report: the preset has unsaved changes');
  await expect(log.locator('.entry', { hasText: 'AMP off' }).locator('code')).toHaveText('11 49 03 00 00 00 00 00 00 00');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save log' }).click()]);
  expect(download.suggestedFilename()).toBe('smartbox-editor-log.txt');
  const text = readFileSync(await download.path(), 'utf8');
  expect(text).toContain('Smart Box Editor development build');
  expect(text).toMatch(/→ 12 43 {2}read: which preset is current/);
  expect(text).toMatch(/← 14 08 00 {2}acknowledged/);
  await page.getByRole('button', { name: 'Clear log' }).click();
  await expect(log).toContainText('Nothing yet');
  await page.getByRole('button', { name: 'Activity log and self-test' }).click();
  await expect(log).toBeHidden();
});
