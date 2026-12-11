// Connecting to a pedal over WebMIDI (the simulated pedal of fake-midi.entry.ts behind the browser's interface), as
// ge150pro-editor connects (SB-015): by a click the first time, by itself once the browser allows MIDI, again when
// the pedal is plugged in. What is sent (the four reads, never a write), what is shown, and what happens when there
// is no pedal, no permission, a pedal another program holds, or a catalogue file of the visitor's own.
import {
  ACCEPTED_KEY, CATALOG_KEY, PERSISTENT, READS, SHIPPED, TERMS_VERSION, TEST_CATALOG, connect, currentPreset, expect, moduleButton, presetButton, receivedOpcodes,
  shippedModule, test, withPedal,
} from './helpers';

const connectButton = (page: import('@playwright/test').Page) => page.getByRole('main').getByRole('button', { name: 'Connect device' });
const pedal = <T,>(page: import('@playwright/test').Page, read: 'requests' | 'queries') => page.evaluate((key) => window.__pedal![key], read) as Promise<T>;
const onlyMessages = (page: import('@playwright/test').Page) => page.evaluate(() => window.__pedal!.sim.received.every((r) => r.kind === 'message'));
const notConnected = 'The pedal is not connected. The presets shown are from the last connection and may not match the pedal; nothing can be changed until it is connected again.';

test('a first visit: nothing is asked of the browser before the click; connecting sends the four reads and nothing else', async ({ page }) => {
  await withPedal(page, { current: 41 });
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Connect the Smart Box' })).toBeVisible();
  await expect(page.getByRole('main')).toContainText('The page connects by itself afterwards.');
  await page.waitForTimeout(500);
  // the page asked whether MIDI is already allowed, and on "not yet" asked for nothing
  expect(await pedal(page, 'queries')).toBe(1);
  expect(await pedal(page, 'requests')).toBe(0);

  await connectButton(page).click();
  await expect(currentPreset(page)).toHaveText('P42 Cold Cloud');
  expect(await pedal(page, 'requests')).toBe(1);
  expect(await receivedOpcodes(page)).toEqual(READS);
  expect(await onlyMessages(page)).toBe(true);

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

test('MIDI already allowed and the pedal there: the page connects by itself, with the four reads and nothing else', async ({ page }) => {
  await withPedal(page, { granted: true, current: 41 });
  await page.goto('./');
  await expect(currentPreset(page)).toHaveText('P42 Cold Cloud', { timeout: 10_000 });
  await expect(page.getByText('USB', { exact: true })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByTestId('notice')).toHaveCount(0);
  expect(await receivedOpcodes(page)).toEqual(READS);
  expect(await onlyMessages(page)).toBe(true);
  expect(await pedal(page, 'requests')).toBe(2); // one to watch the ports, one for the connection
  // and stays quiet afterwards
  await page.waitForTimeout(1500);
  expect(await receivedOpcodes(page)).toEqual(READS);
});

test('MIDI already allowed, no pedal yet: the start page, and the connection when the pedal is plugged in', async ({ page }) => {
  await withPedal(page, { granted: true, absent: true });
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Connect the Smart Box' })).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page.getByTestId('notice')).toHaveCount(0);
  expect(await receivedOpcodes(page)).toEqual([]);

  await page.evaluate(() => window.__pedal!.plug());
  await expect(currentPreset(page)).toHaveText('P01 Warm Glass', { timeout: 10_000 });
  expect(await receivedOpcodes(page)).toEqual(READS);
  expect(await onlyMessages(page)).toBe(true);
});

test('no pedal at the start of a browser session: the About panel says what this is', async ({ page }) => {
  // terms accepted on an earlier visit, a new browser session
  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [ACCEPTED_KEY, TERMS_VERSION]);
  await page.goto('./');
  const about = page.getByRole('dialog', { name: 'Smart Box Editor' });
  await expect(about).toBeVisible();
  await about.getByRole('button', { name: 'Close' }).click();
  await expect(about).toBeHidden();
  // once per session
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Connect the Smart Box' })).toBeVisible();
  await page.waitForTimeout(300);
  await expect(about).toBeHidden();
});

test('the cable is pulled and put back: what was read stays, marked as not connected; the editor connects again and sends no write', async ({ page }) => {
  test.setTimeout(60_000);
  await connect(page, { current: 6 });
  await page.getByRole('button', { name: 'Increase Preset volume' }).click(); // a live write, acknowledged
  await expect(currentPreset(page)).toContainText('*');
  await expect(page.getByRole('slider', { name: 'Preset volume' })).toHaveValue('67');

  await page.evaluate(() => window.__pedal!.unplug());
  // counted with the cable out: the write's read-back and the read after the pedal's report may still have been on
  // their way a moment ago, and are not the reconnect's
  const before = (await receivedOpcodes(page)).length;
  const banner = page.getByTestId('unplugged');
  await expect(banner).toContainText(notConnected);
  await expect(banner).toHaveRole('alert');
  // the last connection's presets are still there, and nothing can be changed
  await expect(currentPreset(page)).toContainText('P07');
  await expect(page.locator('.presets li')).toHaveCount(100);
  await expect(presetButton(page, 'P08')).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Increase Preset volume' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Save preset' })).toBeDisabled();
  await expect(page.locator('.panel').getByRole('switch', { name: 'AMP on' })).toBeDisabled();
  await expect(banner.getByRole('button', { name: 'Connect device' })).toBeVisible();
  await expect(page.getByText('USB', { exact: true })).toHaveCount(0);

  // back again: the editor leaves the port alone for its six seconds, then connects by itself
  await page.evaluate(() => window.__pedal!.plug());
  await expect(banner).toContainText('The pedal is back: connecting again in a few seconds.');
  await page.waitForTimeout(3000);
  expect((await receivedOpcodes(page)).length).toBe(before);
  await expect(page.getByText('USB', { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(banner).toHaveCount(0);
  await expect(currentPreset(page)).toContainText('P07');
  await expect(presetButton(page, 'P08')).toBeEnabled();
  // the reconnect: the four reads, no write, and nothing that overwrites stored data in the whole session
  expect((await receivedOpcodes(page)).slice(before)).toEqual(READS);
  expect((await receivedOpcodes(page)).filter((op) => PERSISTENT.includes(op))).toEqual([]);
  expect(await onlyMessages(page)).toBe(true);
  await page.waitForTimeout(1000);
  expect((await receivedOpcodes(page)).length).toBe(before + READS.length);
});

test('a pedal that was unplugged for longer than the port\'s rest is connected to as soon as it is back (SB-025)', async ({ page }) => {
  test.setTimeout(60_000);
  await connect(page);
  await page.evaluate(() => window.__pedal!.unplug());
  const before = (await receivedOpcodes(page)).length;
  const banner = page.getByTestId('unplugged');
  await expect(banner).toBeVisible();
  // the rest counts from the unplug: after more than six seconds without the pedal, none of it is left
  await page.waitForTimeout(6500);
  expect((await receivedOpcodes(page)).length).toBe(before);
  await page.evaluate(() => window.__pedal!.plug());
  await expect(page.getByText('USB', { exact: true })).toBeVisible({ timeout: 2500 }); // not another six seconds
  await expect(banner).toHaveCount(0);
  expect((await receivedOpcodes(page)).slice(before)).toEqual(READS);
});

test('a write that was under way when the cable was pulled is not repeated after the reconnect', async ({ page }) => {
  test.setTimeout(60_000);
  await connect(page);
  // the pedal no longer answers (it is losing power): the write is still waiting for its acknowledgement when the
  // cable goes
  await page.evaluate(() => window.__pedal!.sim.faults.goSilent());
  await page.locator('.panel').getByRole('switch', { name: 'AMP on' }).click();
  await expect.poll(async () => (await receivedOpcodes(page)).at(-1)).toBe('11 49');
  await page.evaluate(() => window.__pedal!.unplug());
  const before = (await receivedOpcodes(page)).length;
  await expect(page.getByTestId('unplugged')).toBeVisible();
  // longer than the client waits for the acknowledgement: what it would send next must not reach the pedal either
  await page.waitForTimeout(2500);
  await page.evaluate(() => {
    window.__pedal!.sim.faults.wake();
    window.__pedal!.plug();
  });
  await expect(page.getByText('USB', { exact: true })).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(1500);
  expect((await receivedOpcodes(page)).slice(before)).toEqual(READS);
  await expect(page.getByTestId('notice')).toHaveCount(0);
});

test('the Connect button of the not-connected warning connects at once', async ({ page }) => {
  await connect(page);
  const before = (await receivedOpcodes(page)).length;
  await page.evaluate(() => window.__pedal!.unplug());
  const banner = page.getByTestId('unplugged');
  await expect(banner).toBeVisible();
  await banner.getByRole('button', { name: 'Connect device' }).click();
  await expect(page.getByTestId('notice')).toContainText('No Smart Box found');
  await page.evaluate(() => window.__pedal!.plug());
  await connectButton(page).click();
  await expect(page.getByText('USB', { exact: true })).toBeVisible({ timeout: 10_000 });
  expect((await receivedOpcodes(page)).slice(before)).toEqual(READS);
});

test('a pedal another program holds: the page says so, sends nothing and does not try again by itself', async ({ page }) => {
  test.setTimeout(60_000);
  await withPedal(page, { granted: true, busy: true });
  await page.goto('./');
  await expect(page.getByTestId('notice')).toContainText('Could not open the Smart Box');
  await expect(page.getByTestId('notice')).toContainText('It is probably in use by another program or another browser tab; close that and connect again.');
  await expect(page.getByRole('heading', { name: 'Connect the Smart Box' })).toBeVisible();
  const requests = await pedal<number>(page, 'requests');
  await page.waitForTimeout(8000); // longer than the port's rest
  expect(await pedal(page, 'requests')).toBe(requests);
  expect(await receivedOpcodes(page)).toEqual([]);
});

test('the demo leaves MIDI alone; leaving it is like opening the page', async ({ page }) => {
  await withPedal(page, { granted: true });
  await page.goto('./?demo=1');
  await expect(currentPreset(page)).toContainText('P01');
  await expect(page.locator('.demo-note')).toBeVisible();
  await page.waitForTimeout(500);
  expect(await pedal(page, 'requests')).toBe(0);
  expect(await receivedOpcodes(page)).toEqual([]);
  await page.getByRole('button', { name: 'Leave the demo' }).click();
  await expect(page.getByText('USB', { exact: true })).toBeVisible({ timeout: 10_000 });
  expect(await receivedOpcodes(page)).toEqual(READS);
});

test('no pedal: a calm message, nothing sent', async ({ page }) => {
  await withPedal(page, { absent: true });
  await page.goto('./');
  await page.getByRole('main').getByRole('button', { name: 'Connect device' }).click();
  await expect(page.getByTestId('notice')).toContainText('No Smart Box found. Connect the pedal by USB');
  await expect(page.getByRole('heading', { name: 'Connect the Smart Box' })).toBeVisible();
  await page.getByTestId('notice').getByRole('button', { name: 'OK' }).click();
  await expect(page.getByTestId('notice')).toBeHidden();
  expect(await receivedOpcodes(page)).toEqual([]);
});

test('MIDI not allowed: the page says how to allow it', async ({ page }) => {
  await withPedal(page, { denied: true });
  await page.goto('./');
  await page.getByRole('main').getByRole('button', { name: 'Connect device' }).click();
  await expect(page.getByTestId('notice')).toContainText('The browser did not allow MIDI with System Exclusive');
  expect(await receivedOpcodes(page)).toEqual([]);
});

test('two pedals: the editor does not guess', async ({ page }) => {
  await withPedal(page, { two: true });
  await page.goto('./');
  await page.getByRole('main').getByRole('button', { name: 'Connect device' }).click();
  await expect(page.getByTestId('notice')).toContainText('More than one Smart Box found');
  expect(await receivedOpcodes(page)).toEqual([]);
});

test('the shipped catalogue with a pedal: effects by name, editable, the delay menu in its order, Sync as note values', async ({ page }) => {
  await withPedal(page, { granted: true, realCatalog: true, catalog: false });
  await page.goto('./');
  const live = () => page.evaluate(() => window.__pedal!.sim.live);
  const panel = page.locator('.panel');
  const amp = shippedModule('AMP');
  const delay = shippedModule('DLY');
  await expect(moduleButton(page, 'AMP')).toContainText(amp.effects[0].name, { timeout: 10_000 });
  expect(await receivedOpcodes(page)).toEqual(READS);

  // another amp, and one of its parameters
  await expect(panel.getByLabel('Effect')).toBeEnabled();
  await panel.getByLabel('Effect').selectOption({ label: amp.effects[1].name });
  await expect(moduleButton(page, 'AMP')).toContainText(amp.effects[1].name);
  expect((await live()).effects[3]).toBe(amp.effects[1].id);
  const first = amp.effects[1].params[0];
  await expect(panel.getByRole('slider', { name: first.name, exact: true })).toHaveValue(String(first.default));
  await panel.getByRole('button', { name: `Increase ${first.name}`, exact: true }).click();
  await expect.poll(async () => (await live()).values[3][first.id]).toBe(first.default + 1);

  // the delay menu follows the catalogue, which is the pedal's menu order
  await moduleButton(page, 'DLY').click();
  await expect(panel.getByLabel('Effect').locator('option')).toHaveText(delay.effects.map((e) => e.name));
  const echo = delay.effects.find((e) => e.name === 'Ping Pong')!;
  await panel.getByLabel('Effect').selectOption({ label: echo.name });
  const time = echo.params.find((p) => p.sync != null)!;
  await expect(panel.getByRole('slider', { name: time.name })).toHaveAttribute('aria-valuetext', `${time.default} ${time.unit}`);
  await panel.getByRole('switch', { name: 'Sync' }).click();
  const note = panel.getByRole('combobox', { name: time.name });
  await expect(note.locator('option')).toHaveText(SHIPPED.noteDivisions.values);
  await note.selectOption({ label: '1/8D' });
  await expect.poll(async () => (await live()).values[7][time.id]).toBe(SHIPPED.noteDivisions.values.indexOf('1/8D'));

  // About names the catalogue and its sources
  await page.getByRole('button', { name: 'About, hardware status and terms of use' }).click();
  const about = page.getByRole('dialog', { name: 'Smart Box Editor' });
  await expect(about).toContainText(`This app ships a catalogue of the Smart Box's effects (${SHIPPED.counts.effects} effects, ${SHIPPED.counts.parameters} parameters)`);
  await expect(about.getByTestId('catalog-attribution')).toContainText(SHIPPED.sources.sonicmaster.copyright);
});

test("a catalogue file of the visitor's own overrides the shipped one, and can be removed", async ({ page }) => {
  // a pedal whose effects the shipped catalogue does not know (the invented ones)
  await connect(page, { catalog: false });
  await expect(moduleButton(page, 'AMP')).toContainText('Effect 1025');
  await expect(page.locator('.panel')).toContainText('This effect is not in the catalogue in use');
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

  // a catalogue file is kept in the browser and used at once, for the connection there is (SB-021): no reconnect,
  // and nothing is sent to the pedal for it
  const sent = await page.evaluate(() => window.__pedal!.sim.received.length);
  const requests = await pedal<number>(page, 'requests');
  await about.getByLabel('Load a catalogue file…').setInputFiles({ name: 'mine.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(TEST_CATALOG)) });
  await expect(about.getByRole('status')).toContainText('mine.json is kept in this browser (30 effects');
  await expect(about.getByRole('status')).toContainText('is in use now, also for the pedal that is connected: nothing was sent to it');
  await expect(about).toContainText('This browser uses your catalogue file');
  await about.getByRole('button', { name: 'Close' }).click();
  await expect(moduleButton(page, 'AMP')).toContainText('Lantern 15');
  await expect(page.locator('.panel').getByLabel('Effect')).toBeEnabled();
  await expect(page.locator('.panel').getByRole('slider', { name: 'Gain' })).toHaveValue('30');
  expect(await page.evaluate(() => window.__pedal!.sim.received.length)).toBe(sent);
  expect(await pedal<number>(page, 'requests')).toBe(requests);
  await expect(page.getByRole('button', { name: 'Disconnect' })).toBeVisible();
  // and the library works with it: a parameter of the file's effect is written and read back
  await page.locator('.panel').getByRole('slider', { name: 'Gain' }).fill('44');
  await expect.poll(() => page.evaluate(() => window.__pedal!.sim.live.values[3][0])).toBe(44);
  await page.locator('.panel').getByLabel('Effect').selectOption({ index: 1 });
  await expect(moduleButton(page, 'AMP')).not.toContainText('Lantern 15');

  // removed again, it is gone at once too: back to the shipped catalogue, which does not know this pedal's effects
  await page.getByRole('button', { name: 'About, hardware status and terms of use' }).click();
  await about.getByRole('button', { name: 'Remove my catalogue file' }).click();
  await expect(about).toContainText("This app ships a catalogue of the Smart Box's effects");
  await expect(about.getByRole('status')).toContainText('the editor uses the catalogue shipped with the app now, also for the pedal that is connected');
  expect(await page.evaluate((k) => localStorage.getItem(k), CATALOG_KEY)).toBeNull();
  await about.getByRole('button', { name: 'Close' }).click();
  await expect(moduleButton(page, 'AMP')).toContainText(/Effect \d+/);
  await expect(page.locator('.panel')).toContainText('This effect is not in the catalogue in use');
  await expect(page.locator('.panel').getByRole('slider')).toHaveCount(0);
  expect(await pedal<number>(page, 'requests')).toBe(requests);
});
