// Connecting to a pedal over WebMIDI (the simulated pedal of fake-midi.entry.ts behind the browser's interface):
// what is sent, what is shown, and what happens when there is no pedal, no permission or no catalogue.
import { CATALOG_KEY, TEST_CATALOG, connect, currentPreset, expect, moduleButton, presetButton, receivedOpcodes, test, withPedal } from './helpers';

test('the page does not connect by itself; connecting sends the four reads and nothing else', async ({ page }) => {
  await withPedal(page, { current: 41 });
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Connect the Smart Box' })).toBeVisible();
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.__pedal!.requests)).toBe(0);

  await page.getByRole('main').getByRole('button', { name: 'Connect pedal' }).click();
  await expect(currentPreset(page)).toHaveText('P42 Cold Cloud');
  expect(await page.evaluate(() => window.__pedal!.requests)).toBe(1);
  // the live buffer between two reads of the current preset, then the settings and the names
  expect(await receivedOpcodes(page)).toEqual(['12 43', '12 41', '12 43', '12 10', '12 40']);
  expect(await page.evaluate(() => window.__pedal!.sim.received.every((r) => r.kind === 'message'))).toBe(true);

  await expect(page.locator('.presets li')).toHaveCount(100);
  await expect(presetButton(page, 'P42')).toHaveAttribute('aria-current', 'true');
  await expect(presetButton(page, 'F50')).toContainText('Deep Cloud');
  await expect(moduleButton(page, 'AMP')).toContainText('Paper Tweed');
  await expect(page.getByText('USB', { exact: true })).toBeVisible();

  // the activity log shows the conversation, the stray message after opening the port included
  await page.getByRole('button', { name: 'Activity log and self-test' }).click();
  const log = page.getByRole('log');
  await expect(log).toContainText('Connected to Smart Box');
  await expect(log).toContainText('acknowledgement with status 1 (arrives after a MIDI port is opened; ignored)');
  await expect(log).toContainText('read: which preset is current');
  await expect(log).toContainText('current preset is P42');
  await expect(log).toContainText('100 preset names (106 frames)');
  await expect(log).toContainText(/global settings \(18 records, firmware V/);

  await page.getByRole('button', { name: 'Disconnect' }).click();
  await expect(page.getByRole('heading', { name: 'Connect the Smart Box' })).toBeVisible();
  await expect(presetButton(page, 'P42')).toBeDisabled();
  expect((await receivedOpcodes(page)).length).toBe(5);
});

test('no pedal: a calm message, nothing sent', async ({ page }) => {
  await withPedal(page, { absent: true });
  await page.goto('./');
  await page.getByRole('main').getByRole('button', { name: 'Connect pedal' }).click();
  await expect(page.getByTestId('notice')).toContainText('No Smart Box found. Connect the pedal by USB');
  await expect(page.getByRole('heading', { name: 'Connect the Smart Box' })).toBeVisible();
  await page.getByTestId('notice').getByRole('button', { name: 'OK' }).click();
  await expect(page.getByTestId('notice')).toBeHidden();
  expect(await receivedOpcodes(page)).toEqual([]);
});

test('MIDI not allowed: the page says how to allow it', async ({ page }) => {
  await withPedal(page, { denied: true });
  await page.goto('./');
  await page.getByRole('main').getByRole('button', { name: 'Connect pedal' }).click();
  await expect(page.getByTestId('notice')).toContainText('The browser did not allow MIDI with System Exclusive');
  expect(await receivedOpcodes(page)).toEqual([]);
});

test('two pedals: the editor does not guess', async ({ page }) => {
  await withPedal(page, { two: true });
  await page.goto('./');
  await page.getByRole('main').getByRole('button', { name: 'Connect pedal' }).click();
  await expect(page.getByTestId('notice')).toContainText('More than one Smart Box found');
  expect(await receivedOpcodes(page)).toEqual([]);
});

test('the cable is pulled: the editor says so and offers to connect again', async ({ page }) => {
  await connect(page);
  await page.evaluate(() => window.__pedal!.unplug());
  await expect(page.getByTestId('notice')).toContainText('The pedal was unplugged or switched off');
  await expect(page.getByRole('heading', { name: 'Connect the Smart Box' })).toBeVisible();
});

test('without a catalogue a real pedal is shown in numbers; a catalogue file makes effects editable', async ({ page }) => {
  await connect(page, { catalog: false });
  await expect(moduleButton(page, 'AMP')).toContainText('Effect 1025');
  await expect(page.locator('.panel')).toContainText('No effect catalogue is loaded');
  await expect(page.locator('.panel').getByLabel('Effect')).toHaveCount(0);
  await expect(page.locator('.panel').getByRole('slider')).toHaveCount(0);
  // what needs no catalogue works
  const amp = page.locator('.panel').getByRole('switch', { name: 'AMP on' });
  await expect(amp).toBeChecked();
  await amp.click();
  await expect(amp).not.toBeChecked();
  await page.getByRole('button', { name: 'Increase Preset volume' }).click();
  await expect(page.getByRole('slider', { name: 'Preset volume' })).toHaveValue('61');
  expect(await page.evaluate(() => window.__pedal!.sim.live.volume)).toBe(61);

  // a file that is not a catalogue is refused with the reason
  await page.getByRole('button', { name: 'About, hardware status and terms of use' }).click();
  const about = page.getByRole('dialog', { name: 'Smart Box Editor' });
  await about.getByLabel('Load a catalogue file…').setInputFiles({ name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from('{"format":1,"modules":[{"id":44,"name":"X","effects":[]}]}') });
  await expect(about.getByRole('alert')).toContainText('broken.json was not accepted: module number 44 is not 0 to 9');
  expect(await page.evaluate((k) => localStorage.getItem(k), CATALOG_KEY)).toBeNull();

  // a catalogue file is kept in the browser and used from the next connection on
  await about.getByLabel('Load a catalogue file…').setInputFiles({ name: 'mine.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(TEST_CATALOG)) });
  await expect(about.getByRole('status')).toContainText('mine.json is kept in this browser (30 effects');
  await expect(about).toContainText('this browser uses your catalogue file');
  await about.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Disconnect' }).click();
  await page.getByRole('main').getByRole('button', { name: 'Connect pedal' }).click();
  await expect(moduleButton(page, 'AMP')).toContainText('Lantern 15');
  await expect(page.locator('.panel').getByRole('slider', { name: 'Gain' })).toHaveValue('30');

  // and can be removed again
  await page.getByRole('button', { name: 'About, hardware status and terms of use' }).click();
  await about.getByRole('button', { name: 'Remove my catalogue file' }).click();
  await expect(about).toContainText('No catalogue for a real pedal is loaded');
  expect(await page.evaluate((k) => localStorage.getItem(k), CATALOG_KEY)).toBeNull();
});
