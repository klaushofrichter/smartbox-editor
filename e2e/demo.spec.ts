// The page without a pedal, in every browser: the first visit, the note where WebMIDI is missing, the demo with the
// simulated pedal inside the editor, the terms, and the phone's notice.
import { ACCEPTED_KEY, TERMS_VERSION, currentPreset, expect, moduleButton, openDemo, presetButton, returning, test } from './helpers';

test('the first visit explains what this is and asks for the terms', async ({ page, isMobile }) => {
  await page.goto('./');
  if (isMobile) {
    await expect(page.getByText('Made for a computer')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Terms of use' })).toHaveAttribute('href', './terms.html');
    await page.getByRole('button', { name: 'Show the demo' }).click();
  }
  const intro = page.getByRole('dialog', { name: 'Smart Box Editor' });
  await expect(intro).toBeVisible();
  await expect(intro).toContainText('not a SONICAKE product');
  await expect(intro).toContainText('writes from a browser have not been tried yet');
  await expect(intro.getByRole('link', { name: 'terms of use' })).toHaveAttribute('href', './terms.html');
  // it cannot be closed without an answer
  await expect(intro.getByRole('button', { name: 'Close' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(intro).toBeVisible();
  await intro.getByRole('button', { name: 'I understand, continue' }).click();
  await expect(intro).toBeHidden();
  expect(await page.evaluate((k) => localStorage.getItem(k), ACCEPTED_KEY)).toBe(TERMS_VERSION);
  await page.reload();
  if (isMobile) await page.getByRole('button', { name: 'Show the demo' }).click();
  await expect(page.getByRole('button', { name: 'About, hardware status and terms of use' })).toBeVisible();
  await expect(intro).toBeHidden();
});

test('without WebMIDI the page says so and offers the demo', async ({ page, browserName, isMobile }) => {
  // Firefox and WebKit as they are; Chromium as a browser without the interface
  if (browserName === 'chromium') await page.addInitScript(() => delete (Navigator.prototype as { requestMIDIAccess?: unknown }).requestMIDIAccess);
  await returning(page);
  await page.goto('./');
  if (isMobile) {
    await page.getByRole('button', { name: 'Show the demo' }).click();
    await page.getByRole('button', { name: 'Leave the demo' }).click();
  }
  await expect(page.getByTestId('unsupported')).toContainText('This browser cannot connect to the pedal');
  await expect(page.getByTestId('unsupported')).toContainText('Chrome or Edge on a computer');
  await expect(page.getByRole('button', { name: 'Connect pedal' })).toHaveCount(0);
  await page.getByRole('main').getByRole('button', { name: 'Try without a pedal' }).click();
  await expect(currentPreset(page)).toContainText('P01 Warm Glass');
  await expect(page).toHaveURL(/\?demo=1$/);
});

test('the demo: presets, modules, sliders and the chain on a simulated pedal', async ({ page, isMobile }) => {
  await openDemo(page, isMobile);
  await expect(page.locator('.demo-note')).toContainText('Nothing is sent to a real pedal');
  await expect(page.locator('.presets li')).toHaveCount(100);

  await presetButton(page, 'P03').click();
  await expect(currentPreset(page)).toContainText('P03 Blue Glass');
  await expect(presetButton(page, 'P03')).toHaveAttribute('aria-current', 'true');
  await page.getByRole('button', { name: 'Next preset' }).click();
  await expect(currentPreset(page)).toContainText('P04 Dark Glass');

  // a module: switch, effect, a parameter by its step button and by the keyboard
  await moduleButton(page, 'DLY').click();
  const panel = page.locator('.panel');
  await expect(panel.getByRole('heading', { name: 'DLY' })).toBeVisible();
  const dly = panel.getByRole('switch', { name: 'DLY on' });
  const was = await dly.isChecked();
  await dly.click();
  await expect(dly).toBeChecked({ checked: !was });
  await expect(currentPreset(page)).toContainText('*');
  await panel.getByLabel('Effect').selectOption({ label: 'Twin Echo' });
  await expect(moduleButton(page, 'DLY')).toContainText('Twin Echo');
  const mix = panel.getByRole('slider', { name: 'Mix' });
  await expect(mix).toHaveValue('25');
  await panel.getByRole('button', { name: 'Increase Mix' }).click();
  await expect(mix).toHaveValue('26');
  await mix.focus();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(mix).toHaveValue('24');
  await panel.getByLabel('Mode').selectOption({ label: 'C' });
  await expect(panel.getByLabel('Mode')).toHaveValue('2');

  // the chain: NR one place towards the output
  await page.getByRole('button', { name: 'Move NR towards the output' }).click();
  await expect(page.locator('.chain .mname').first()).toHaveText('FX1');
  await expect(page.getByRole('button', { name: 'Move FX1 towards the input' })).toBeDisabled();

  // leaving the demo
  await page.getByRole('button', { name: 'Leave the demo' }).click();
  await expect(page.getByRole('heading', { name: 'Connect the Smart Box' })).toBeVisible();
  await expect(page).not.toHaveURL(/demo/);
});

test('the demo: saving asks first and shows what changed', async ({ page, isMobile }) => {
  await openDemo(page, isMobile);
  await page.getByRole('button', { name: 'Increase Preset volume' }).click();
  await expect(page.getByTestId('banner')).toContainText('Changes are live on the pedal');
  await page.getByRole('button', { name: 'Save preset' }).click();
  const dialog = page.getByRole('dialog', { name: 'Save P01' });
  await expect(dialog).toContainText('This overwrites preset P01 on the pedal');
  await expect(dialog.getByRole('row', { name: /Volume/ })).toContainText('60');
  await dialog.getByLabel('Name on the pedal').fill('Mine');
  await dialog.getByRole('button', { name: 'Save to P01' }).click();
  await expect(dialog).toBeHidden();
  await expect(currentPreset(page)).toHaveText('P01 Mine');
  await expect(presetButton(page, 'P01')).toContainText('Mine');
});

test('about: version, hardware status, catalogue and thanks', async ({ page, isMobile }) => {
  await openDemo(page, isMobile);
  await page.getByRole('button', { name: 'About, hardware status and terms of use' }).click();
  const about = page.getByRole('dialog', { name: 'Smart Box Editor' });
  await expect(about.getByTestId('app-version')).toHaveText('development build');
  await expect(about.getByTestId('hardware-summary')).toContainText('tested only against a simulated pedal');
  await expect(about.getByRole('row', { name: /Writing from the browser/ })).toContainText('Simulator only');
  await expect(about.getByRole('row', { name: /Reading from the browser/ })).toContainText('Verified on a pedal');
  await expect(about.getByRole('row', { name: /Receiving in the browser/ })).toContainText('Verified on a pedal');
  await expect(about).toContainText('No catalogue for a real pedal is loaded');
  await expect(about.getByRole('link', { name: 'SonicMaster' })).toHaveAttribute('href', 'https://github.com/Skyggedans/SonicMaster');
  await page.keyboard.press('Escape');
  await expect(about).toBeHidden();
  // the focus is back on the button that opened the panel
  await expect(page.getByRole('button', { name: 'About, hardware status and terms of use' })).toBeFocused();
});

test('the theme follows the system and can be switched', async ({ page, isMobile }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await openDemo(page, isMobile);
  const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(await background()).toBe('rgb(241, 241, 237)');
  await page.getByRole('button', { name: 'Switch to the dark theme' }).click();
  expect(await background()).toBe('rgb(58, 59, 62)');
  await page.reload();
  if (isMobile) await page.getByRole('button', { name: 'Show the demo' }).click();
  await expect(page.getByRole('button', { name: 'Switch to the light theme' })).toBeVisible();
  expect(await background()).toBe('rgb(58, 59, 62)');
});

test('the terms of use are a page of their own', async ({ page }) => {
  await page.goto('./terms.html');
  await expect(page).toHaveTitle('Terms of use · Smart Box Editor');
  await expect(page.getByRole('heading', { name: 'Terms of use', level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'You use it at your own risk' })).toBeVisible();
  await expect(page.getByRole('main')).toContainText('not affiliated with, endorsed by or supported by SONICAKE');
  await page.getByRole('link', { name: '← Smart Box Editor' }).first().click();
  await expect(page).toHaveURL(/\/smartbox-editor\/$/);
});

test('nothing scrolls sideways', async ({ page, isMobile }) => {
  await openDemo(page, isMobile);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
