// Accessibility of every screen, in the light and in the dark theme: axe-core's WCAG 2.2 AA rules find nothing.
// And the keyboard alone is enough to use the editor.
import { currentPreset, expect, expectAccessible, openDemo, presetButton, returning, test } from './helpers';

test('the first visit', async ({ page, isMobile }) => {
  await page.goto('./');
  if (isMobile) {
    await expect(page.getByText('Made for a computer')).toBeVisible();
    await expectAccessible(page);
    await page.getByRole('button', { name: 'Show the demo' }).click();
  }
  await expect(page.getByRole('dialog', { name: 'Smart Box Editor' })).toBeVisible();
  await expectAccessible(page);
});

test('the start screen', async ({ page, isMobile }) => {
  await returning(page);
  await page.goto('./');
  if (isMobile) {
    await page.getByRole('button', { name: 'Show the demo' }).click();
    await page.getByRole('button', { name: 'Leave the demo' }).click();
  }
  await expect(page.getByRole('heading', { name: 'Connect the Smart Box' })).toBeVisible();
  await expectAccessible(page);
});

// The editor in four states, a test each: eight scans (four states, two themes) in one test came near the 30 s limit
// on every browser and over it on Firefox.
test('the editor: sliders, the two sides, the footswitches as the preset has them', async ({ page, isMobile }) => {
  await openDemo(page, isMobile);
  await expectAccessible(page);
});

test('the editor: a footswitch assignment changed, and a module not offered for the other one', async ({ page, isMobile }) => {
  await openDemo(page, isMobile);
  const drv = page.getByRole('button', { name: 'DRV on the left footswitch' });
  const was = await drv.getAttribute('aria-pressed');
  await drv.click();
  await expect(drv).toHaveAttribute('aria-pressed', was === 'true' ? 'false' : 'true');
  await expectAccessible(page);
});

test('the editor: switches and a note value', async ({ page, isMobile }) => {
  await openDemo(page, isMobile);
  await page.locator('.chain .mod', { hasText: 'DLY' }).click();
  await page.locator('.panel').getByLabel('Effect').selectOption({ label: 'Ping Pong' });
  await page.locator('.panel').getByRole('switch', { name: 'Sync' }).click();
  await expect(page.locator('.panel')).toContainText('Sync is on');
  await expectAccessible(page);
});

test('the editor: the unsaved mark, choices, the log and the self-test', async ({ page, isMobile }) => {
  await openDemo(page, isMobile);
  await page.locator('.chain .mod', { hasText: 'FX1' }).click();
  await page.locator('.panel').getByLabel('Effect').selectOption({ label: 'Touch Wah' });
  await expect(page.locator('.panel').getByRole('combobox', { name: 'Mode' })).toBeVisible();
  await page.getByRole('button', { name: 'Activity log and self-test' }).click();
  await page.getByRole('button', { name: 'Self-test: reads', exact: true }).click();
  await expect(page.getByRole('list', { name: 'Self-test results' }).getByRole('listitem')).toHaveCount(6);
  await expectAccessible(page);
});

for (const [button, title] of [
  ['Pedal settings', 'Pedal settings'],
  ['Tuner, looper and drums', 'Tuner, looper and drums'],
  ['About, hardware status and terms of use', 'Smart Box Editor'],
]) {
  test(`the panel "${title}"`, async ({ page, isMobile }) => {
    await openDemo(page, isMobile);
    await page.getByRole('button', { name: button }).click();
    await expect(page.getByRole('dialog', { name: title })).toBeVisible();
    await expectAccessible(page);
  });
}

test('the About panel with the catalogue\'s sources and the licence text open', async ({ page, isMobile }) => {
  await openDemo(page, isMobile);
  await page.getByRole('button', { name: 'About, hardware status and terms of use' }).click();
  const about = page.getByRole('dialog', { name: 'Smart Box Editor' });
  await about.getByText("SonicMaster's copyright notice and licence").click();
  await expect(about).toContainText('Permission is hereby granted, free of charge');
  await expectAccessible(page);
});

test('backups, with a comparison', async ({ page, isMobile }) => {
  await openDemo(page, isMobile);
  await page.getByRole('button', { name: 'Backups' }).click();
  const backups = page.getByRole('dialog', { name: 'Backups' });
  const [download] = await Promise.all([page.waitForEvent('download'), backups.getByRole('button', { name: 'Back up the pedal now' }).click()]);
  await download.path();
  await backups.getByRole('button', { name: 'Compare with the pedal' }).click();
  await expect(backups).toContainText('The pedal holds the same 100 presets as this backup.');
  await expectAccessible(page);
});

test('the questions before saving, renaming, writing settings and discarding', async ({ page, isMobile }) => {
  await openDemo(page, isMobile);
  await page.getByRole('button', { name: 'Increase Preset volume' }).click();
  await page.getByRole('button', { name: 'Save preset' }).click();
  await expect(page.getByRole('dialog', { name: 'Save P01' })).toBeVisible();
  await expectAccessible(page);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Rename preset' }).click();
  await expect(page.getByRole('dialog', { name: 'Rename P01' })).toBeVisible();
  await expectAccessible(page);
  await page.keyboard.press('Escape');
  await presetButton(page, 'P02').click();
  await expect(page.getByRole('dialog', { name: 'Unsaved changes' })).toBeVisible();
  await expectAccessible(page);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Pedal settings' }).click();
  await page.getByLabel('USB records').selectOption({ label: 'Dry signal' });
  await page.getByRole('button', { name: 'Write 1 change to the pedal…' }).click();
  await expect(page.getByRole('dialog', { name: 'Write settings to the pedal' })).toBeVisible();
  await expectAccessible(page);
});

test('the questions before copying a preset and deleting the loop', async ({ page, isMobile }) => {
  await openDemo(page, isMobile);
  await page.getByRole('button', { name: 'Copy F02 to…' }).click();
  const copy = page.getByRole('dialog', { name: 'Copy F02 to…' });
  await expect(copy).toBeVisible();
  await expectAccessible(page); // no destination chosen yet
  await copy.getByLabel('Copy onto').selectOption({ index: 1 });
  await expect(copy.getByTestId('copy-warning')).toContainText('P01 is the current preset');
  await expectAccessible(page);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Tuner, looper and drums' }).click();
  const tools = page.getByRole('dialog', { name: 'Tuner, looper and drums' });
  await tools.getByRole('button', { name: 'Pre (before the effects)' }).click();
  const placement = page.getByRole('dialog', { name: 'Change Pre/Post' });
  await expect(placement).toBeVisible();
  await expectAccessible(page); // the question before Pre/Post, with its checkbox
  await placement.getByRole('checkbox', { name: 'Do not ask again until this page is reloaded' }).check();
  await placement.getByRole('button', { name: 'Change to Pre and empty the looper' }).click();
  await expect(tools.getByTestId('looper-placement-state')).toHaveText('last sent: Pre');
  await expectAccessible(page); // a pressed placement, "last sent"
  await tools.getByRole('button', { name: 'Delete the loop…' }).click();
  await expect(page.getByRole('dialog', { name: 'Delete the loop' })).toBeVisible();
  await expectAccessible(page);
});

test('restore: the plan and the result', async ({ page, isMobile }) => {
  await openDemo(page, isMobile);
  await page.getByRole('button', { name: 'Increase Preset volume' }).click();
  await page.getByRole('button', { name: 'Save preset' }).click();
  await page.getByRole('dialog', { name: 'Save P01' }).getByRole('button', { name: 'Save to P01' }).click();
  await page.getByRole('button', { name: 'Backups' }).click();
  await page.getByRole('dialog', { name: 'Backups' }).getByRole('button', { name: 'Reset user presets to factory…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Reset user presets to factory' });
  await expect(dialog.getByTestId('restore-summary')).toBeVisible({ timeout: 20_000 });
  await expectAccessible(page); // the plan: 50 rows, a checkbox, the backup that is still missing
  await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Back up first' }).click()]);
  await expectAccessible(page);
  await dialog.getByRole('button', { name: 'Overwrite 1 preset on the pedal' }).click();
  await expect(dialog.getByTestId('restore-outcome')).toContainText('Done.', { timeout: 20_000 });
  await expectAccessible(page); // the result list
});

test('the terms of use', async ({ page }) => {
  await page.goto('./terms.html');
  await expect(page.getByRole('heading', { name: 'Terms of use', level: 1 })).toBeVisible();
  await expectAccessible(page);
});

test('the keyboard alone: open the demo, change a preset and a value, save with the dialog', async ({ page, isMobile }) => {
  await returning(page);
  await page.goto('./');
  const start = page.getByRole('button', { name: isMobile ? 'Show the demo' : 'Try the demo' }).first();
  await start.focus();
  await page.keyboard.press('Enter');
  await expect(currentPreset(page)).toContainText('P01');
  // every control has a visible focus mark
  await presetButton(page, 'P02').focus();
  expect(await presetButton(page, 'P02').evaluate((el) => getComputedStyle(el).outlineStyle)).not.toBe('none');
  await page.keyboard.press('Enter');
  await expect(currentPreset(page)).toContainText('P02');
  // the order of the page: after the preset list comes what the preset holds
  await page.getByRole('slider', { name: 'Preset volume' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('slider', { name: 'Preset volume' })).toHaveValue('62');
  await page.getByRole('button', { name: 'Save preset' }).focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Save P02' });
  await expect(dialog).toBeVisible();
  // the focus is inside the dialog and stays there
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab');
    // inside the dialog, or on the browser's own controls (the page then has no focused element)
    expect(await page.evaluate(() => document.activeElement === document.body || !!document.activeElement?.closest('dialog'))).toBe(true);
  }
  await dialog.getByLabel('Name on the pedal').focus();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('Keys only');
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  await expect(currentPreset(page)).toHaveText('P02 Keys only');
});
