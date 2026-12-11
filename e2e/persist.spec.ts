// What overwrites stored data: saving and renaming the current preset, and the global settings. Each asks first,
// and nothing of the kind reaches the pedal before the dialog's yes.
import type { Page } from '@playwright/test';
import { PERSISTENT, connect, currentPreset, expect, presetButton, receivedOpcodes, test } from './helpers';

const persistent = async (page: Page) => (await receivedOpcodes(page)).filter((op) => PERSISTENT.includes(op));
const stored = (page: Page, index: number) => page.evaluate((i) => window.__pedal!.sim.presets[i], index);
const setting = (page: Page, tag: number) => page.evaluate((t) => window.__pedal!.sim.setting(t), tag);

test('save: the dialog shows what changed; cancel sends nothing, yes stores the preset', async ({ page }) => {
  await connect(page, { current: 6 });
  await page.getByRole('slider', { name: 'Preset volume' }).fill('35');
  await page.locator('.panel').getByRole('slider', { name: 'Gain' }).fill('44');
  await page.getByRole('button', { name: 'Save preset' }).click();
  const dialog = page.getByRole('dialog', { name: 'Save P07' });
  await expect(dialog).toContainText('This overwrites preset P07 on the pedal');
  await expect(dialog.getByRole('row', { name: /Volume/ })).toContainText('66');
  await expect(dialog.getByRole('row', { name: /Volume/ })).toContainText('35');
  await expect(dialog.getByRole('row', { name: /Gain/ })).toContainText('44');
  await expect(dialog.getByLabel('Name on the pedal')).toHaveValue('Slow Glass');
  expect(await persistent(page)).toEqual([]);

  // Escape, Cancel and the close button all leave the pedal as it is
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: 'Save preset' }).click();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
  expect(await persistent(page)).toEqual([]);
  expect((await stored(page, 6)).preset.volume).toBe(66);
  await expect(currentPreset(page)).toContainText('*');

  // a name the pedal cannot hold cannot be sent
  await page.getByRole('button', { name: 'Save preset' }).click();
  const name = dialog.getByLabel('Name on the pedal');
  await name.fill('What?');
  await expect(dialog.getByRole('button', { name: 'Save to P07' })).toBeDisabled();
  await name.fill('');
  await expect(dialog.getByRole('button', { name: 'Save to P07' })).toBeDisabled();
  await name.press('Enter');
  await expect(dialog).toBeVisible();
  expect(await persistent(page)).toEqual([]);

  await name.fill('Evening');
  await name.press('Enter');
  await expect(dialog).toBeHidden();
  await expect(currentPreset(page)).toHaveText('P07 Evening');
  await expect(presetButton(page, 'P07')).toContainText('Evening');
  expect(await persistent(page)).toEqual(['11 4A']);
  const now = await stored(page, 6);
  expect([now.name, now.preset.volume, now.preset.values[3][0]]).toEqual(['Evening', 35, 44]);
  // the factory preset of the same number is untouched
  expect((await stored(page, 56)).name).toBe('Slow Glass');
  await expect(page.getByTestId('banner')).toContainText('P07 · Evening');
});

test('save from the review of unsaved changes', async ({ page }) => {
  await connect(page);
  await page.getByRole('button', { name: 'Increase Preset volume' }).click();
  await page.getByRole('button', { name: 'Review unsaved changes' }).click();
  await page.getByRole('dialog', { name: 'Unsaved changes' }).getByRole('button', { name: 'Save…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Save P01' });
  await expect(dialog.getByRole('row', { name: /Volume/ })).toContainText('61');
  expect(await persistent(page)).toEqual([]);
  await dialog.getByRole('button', { name: 'Save to P01' }).click();
  await expect(dialog).toBeHidden();
  await expect(currentPreset(page)).toHaveText('P01 Warm Glass');
  expect(await persistent(page)).toEqual(['11 4A']);
});

test('rename: cancel sends nothing, yes stores the name and leaves the sound alone', async ({ page }) => {
  await connect(page, { current: 2 });
  await page.getByRole('button', { name: 'Rename preset' }).click();
  const dialog = page.getByRole('dialog', { name: 'Rename P03' });
  await expect(dialog).toContainText('This changes the name stored on the pedal for P03');
  await expect(dialog.getByRole('button', { name: 'Rename P03' })).toBeDisabled(); // the same name
  await dialog.getByLabel('New name').fill('Blue Hour');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  expect(await persistent(page)).toEqual([]);
  expect((await stored(page, 2)).name).toBe('Blue Glass');

  const before = (await stored(page, 2)).preset;
  await page.getByRole('button', { name: 'Rename preset' }).click();
  await dialog.getByLabel('New name').fill('Blue Hour');
  await dialog.getByRole('button', { name: 'Rename P03' }).click();
  await expect(dialog).toBeHidden();
  await expect(currentPreset(page)).toHaveText('P03 Blue Hour');
  await expect(presetButton(page, 'P03')).toContainText('Blue Hour');
  expect(await persistent(page)).toEqual(['11 4C']);
  expect(await stored(page, 2)).toEqual({ name: 'Blue Hour', preset: before });
});

test('a rename made on the pedal by another way shows up in the list', async ({ page }) => {
  await connect(page);
  // the pedal says "the names changed"; the editor reads them again
  await page.evaluate(() => {
    window.__pedal!.sim.presets[4].name = 'By hand';
    window.__pedal!.inject('12 1B 02 00 00 00');
  });
  await expect(presetButton(page, 'P05')).toContainText('By hand');
});

test('settings: changes are collected, listed in one question, and written only after its yes', async ({ page }) => {
  await connect(page);
  await page.getByRole('button', { name: 'Pedal settings' }).click();
  const panel = page.getByRole('dialog', { name: 'Pedal settings' });
  await expect(panel).toContainText(/Firmware V\d/);
  const write = panel.getByRole('button', { name: /^Write \d+ changes? to the pedal/ });
  await expect(write).toBeDisabled();
  await expect(panel.getByRole('slider', { name: 'Display brightness' })).toHaveValue('5');
  await expect(panel.getByRole('slider', { name: 'Monitor level' })).toHaveValue('-10');
  await expect(panel.getByLabel('USB records')).toHaveValue('1');

  await panel.getByRole('slider', { name: 'Display brightness' }).fill('8');
  await panel.getByRole('button', { name: 'Decrease Monitor level' }).click();
  await panel.getByLabel('USB records').selectOption({ label: 'Dry signal' });
  await panel.getByLabel('Energy saving').selectOption({ label: 'Off' });
  await panel.getByLabel('Expression pedal controls').selectOption({ label: 'DLY' });
  await expect(write).toHaveText('Write 5 changes to the pedal…');
  expect(await persistent(page)).toEqual([]);

  await write.click();
  const ask = page.getByRole('dialog', { name: 'Write settings to the pedal' });
  await expect(ask).toContainText('Global settings are stored on the pedal at once');
  await expect(ask.getByRole('row', { name: /Display brightness/ })).toContainText('8');
  await expect(ask.getByRole('row', { name: /Monitor level/ })).toContainText('-11 dB');
  await expect(ask.getByRole('row', { name: /USB records/ })).toContainText('Dry signal');
  await expect(ask.getByRole('row', { name: /Expression pedal controls/ })).toContainText('DLY');
  await ask.getByRole('button', { name: 'Cancel' }).click();
  expect(await persistent(page)).toEqual([]);
  expect(await setting(page, 0x0203)).toBe(5);

  // back in the panel the changes are still there; discard one of them by setting it back
  await expect(write).toHaveText('Write 5 changes to the pedal…');
  await panel.getByLabel('Energy saving').selectOption({ label: 'On' });
  await expect(write).toHaveText('Write 4 changes to the pedal…');
  await write.click();
  await ask.getByRole('button', { name: 'Write 4 settings' }).click();
  await expect(write).toHaveText('Write 0 changes to the pedal…');
  await expect(panel).toBeVisible();
  expect(await persistent(page)).toEqual(['11 11', '11 11', '11 11', '11 17']);
  expect([await setting(page, 0x0203), await setting(page, 0x0402), await setting(page, 0x0404), await setting(page, 0x0204), await setting(page, 0x0409)]).toEqual([8, -11, 0, 1, [0, 6]]);
  await expect(panel.getByRole('slider', { name: 'Display brightness' })).toHaveValue('8');
});

test('settings: the jack type decides which targets are offered; the pedal’s own menu shows after "Read again"', async ({ page }) => {
  await connect(page);
  await page.getByRole('button', { name: 'Pedal settings' }).click();
  const panel = page.getByRole('dialog', { name: 'Pedal settings' });
  await expect(panel.getByLabel('External footswitch')).toHaveCount(0);
  await panel.getByLabel('EXP/FS jack').selectOption({ label: 'Dual footswitch' });
  await panel.getByRole('button', { name: 'Write 1 change to the pedal…' }).click();
  await page.getByRole('dialog', { name: 'Write settings to the pedal' }).getByRole('button', { name: 'Write 1 setting' }).click();
  await expect(panel.getByLabel('External footswitch 1')).toHaveValue('12');
  await expect(panel.getByLabel('Expression pedal controls')).toHaveCount(0);
  await panel.getByLabel('External footswitch 2').selectOption({ label: 'Tuner' });
  await panel.getByRole('button', { name: 'Write 1 change to the pedal…' }).click();
  await page.getByRole('dialog', { name: 'Write settings to the pedal' }).getByRole('button', { name: 'Write 1 setting' }).click();
  await expect(panel.getByRole('button', { name: /^Write 0 changes/ })).toBeDisabled();
  await expect(panel.getByLabel('External footswitch 2')).toHaveValue('17');
  expect(await setting(page, 0x0408)).toEqual([2, 12, 17]);
  expect(await persistent(page)).toEqual(['11 11', '11 16']);

  // the master volume is turned on the pedal: no report comes, "Read again" shows it
  await page.evaluate(() => window.__pedal!.sim.hand.setSetting(0x0202, 73));
  await expect(panel.getByRole('slider', { name: 'Master volume' })).toHaveValue('50');
  await panel.getByRole('button', { name: 'Read again' }).click();
  await expect(panel.getByRole('slider', { name: 'Master volume' })).toHaveValue('73');
  await expect(panel.getByRole('button', { name: 'Discard changes' })).toBeDisabled();
});
