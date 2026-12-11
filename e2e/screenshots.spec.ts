// The README's screenshots, from the demo and the simulated pedal (made-up presets; in the demo, the effects of the shipped catalogue):
//   npm run screenshots
// They are written to docs/screenshots/ at twice the size of the 1440 × 900 window. SCREENSHOT_COPY_DIR names a
// folder that gets a copy of each.
import type { Locator, Page } from '@playwright/test';
import { copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { connect, currentPreset, expect, moduleButton, openDemo, presetButton, test } from './helpers';

async function shot(page: Page | Locator, name: string) {
  const path = `docs/screenshots/${name}.png`;
  await page.screenshot({ path });
  const copy = process.env.SCREENSHOT_COPY_DIR;
  if (copy) {
    mkdirSync(copy, { recursive: true });
    copyFileSync(path, join(copy, `${name}.png`));
  }
}

test.use({ colorScheme: 'dark' });

test('welcome', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('dialog', { name: 'Smart Box Editor' })).toBeVisible();
  await shot(page, 'welcome');
});

test('start', async ({ page }) => {
  await connect(page);
  await page.getByRole('button', { name: 'Disconnect' }).click();
  await expect(page.getByRole('heading', { name: 'Connect the Smart Box' })).toBeVisible();
  await shot(page, 'start');
});

for (const scheme of ['dark', 'light'] as const) {
  test(`editor ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await openDemo(page, false);
    await presetButton(page, 'P12').click();
    await moduleButton(page, 'DLY').click();
    await page.locator('.panel').getByLabel('Effect').selectOption({ label: 'Ping Pong' });
    await page.locator('.panel').getByRole('slider', { name: 'F.Back' }).fill('62');
    await page.getByRole('button', { name: 'Move FX2 towards the input' }).click();
    await expect(currentPreset(page)).toContainText('*');
    await page.mouse.move(700, 880);
    await shot(page, scheme === 'dark' ? 'editor' : 'editor-light');
  });
}

test('save', async ({ page }) => {
  await openDemo(page, false);
  await presetButton(page, 'P12').click();
  await page.getByRole('slider', { name: 'Preset volume' }).fill('58');
  await moduleButton(page, 'DLY').click();
  await page.locator('.panel').getByRole('switch', { name: 'Sync' }).click();
  await page.locator('.panel').getByRole('combobox', { name: 'Time' }).selectOption({ label: '1/8D' });
  await moduleButton(page, 'RVB').click();
  await page.locator('.panel').getByLabel('Effect').selectOption({ label: 'Hall' });
  await page.getByRole('button', { name: 'Save preset' }).click();
  const dialog = page.getByRole('dialog', { name: 'Save P12' });
  await dialog.getByLabel('Name on the pedal').fill('Evening');
  await shot(page, 'save');
});

test('settings', async ({ page }) => {
  await openDemo(page, false);
  await page.getByRole('button', { name: 'Pedal settings' }).click();
  const panel = page.getByRole('dialog', { name: 'Pedal settings' });
  await panel.getByRole('slider', { name: 'Display brightness' }).fill('8');
  await panel.getByLabel('USB records').selectOption({ label: 'Dry signal' });
  await shot(page, 'settings');
});

test('backups', async ({ page }) => {
  await connect(page);
  await page.getByRole('button', { name: 'Backups' }).click();
  const backups = page.getByRole('dialog', { name: 'Backups' });
  const [download] = await Promise.all([page.waitForEvent('download'), backups.getByRole('button', { name: 'Back up the pedal now' }).click()]);
  await download.path();
  await page.evaluate(() => {
    const { presets } = window.__pedal!.sim;
    presets[2].name = 'Changed';
    presets[2].preset.bpm = 200;
    presets[2].preset.values[3][0] = 72;
    presets[40].preset.volume = 80;
  });
  await backups.getByRole('button', { name: 'Compare with the pedal' }).click();
  await expect(backups).toContainText('2 of 100 presets differ from the pedal.');
  await backups.locator('details', { hasText: 'P03' }).locator('summary').click();
  await shot(page, 'backups');
});

test('looper', async ({ page }) => {
  await openDemo(page, false);
  await page.getByRole('button', { name: 'Tuner, looper and drums' }).click();
  const looper = page.getByRole('dialog', { name: 'Tuner, looper and drums' }).getByRole('region', { name: 'Looper' });
  await looper.getByRole('button', { name: 'Open the looper screen' }).click();
  await looper.getByRole('slider', { name: 'Record volume' }).fill('80');
  await looper.getByRole('slider', { name: 'Play volume' }).fill('90');
  await looper.getByRole('button', { name: 'Post (after the effects)' }).click();
  await looper.getByRole('button', { name: 'Record', exact: true }).click();
  await looper.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(looper.getByTestId('looper-transport-state')).toHaveText('last sent: play');
  await page.mouse.move(700, 880);
  await shot(page, 'looper');
});

test('footswitches', async ({ page }) => {
  await openDemo(page, false);
  await presetButton(page, 'P12').click();
  const section = page.getByTestId('footswitches');
  const nr = section.getByRole('button', { name: 'NR on the left footswitch' });
  await nr.click();
  await expect(nr).toHaveAttribute('aria-pressed', 'true');
  await page.mouse.move(700, 880);
  await shot(section, 'footswitches');
});

test('copy', async ({ page }) => {
  await openDemo(page, false);
  await page.getByRole('button', { name: 'Copy F12 to…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Copy F12 to…' });
  await dialog.getByLabel('Copy onto').selectOption({ index: 8 });
  await expect(dialog.getByTestId('copy-warning')).toBeVisible();
  await shot(page, 'copy');
});

test('activity', async ({ page }) => {
  await connect(page);
  await page.getByRole('button', { name: 'Activity log and self-test' }).click();
  await moduleButton(page, 'DLY').click();
  await page.locator('.panel').getByRole('slider', { name: 'Mix' }).fill('45');
  await page.evaluate(() => window.__pedal!.sim.hand.setModule(1, true));
  await page.getByRole('button', { name: 'Self-test: reads and live writes' }).click();
  await expect(page.getByRole('list', { name: 'Self-test results' }).getByRole('listitem')).toHaveCount(7);
  await shot(page, 'activity');
});
