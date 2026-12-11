// The page without a pedal, in every browser: the first visit, the note where WebMIDI is missing, the demo with the
// simulated pedal inside the editor, the terms, and the phone's notice.
import { ACCEPTED_KEY, SHIPPED, TERMS_VERSION, currentPreset, expect, moduleButton, openDemo, presetButton, returning, shippedModule, test } from './helpers';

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
  await expect(intro).toContainText('Verified on a pedal from Chrome on 11 December 2026');
  await expect(intro).toContainText('Tried only against a simulated pedal so far: restoring presets (to a backup file or to factory), copying a preset, the looper controls');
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
  await expect(page.getByRole('button', { name: 'Connect device' })).toHaveCount(0);
  await page.getByRole('main').getByRole('button', { name: 'Try the demo' }).click();
  await expect(currentPreset(page)).toContainText('P01 Warm Glass');
  await expect(page).toHaveURL(/\?demo=1$/);
});

test('the demo: presets, modules, sliders and the chain on a simulated pedal, with the shipped catalogue', async ({ page, isMobile }) => {
  await openDemo(page, isMobile);
  await expect(page.locator('.demo-note')).toHaveText('Demo: a simulated pedal with made-up presets. Nothing is sent to a real pedal.');
  await expect(page.locator('.presets li')).toHaveCount(100);
  // the effects are those of the catalogue shipped with the app
  await expect(moduleButton(page, 'AMP')).toContainText(shippedModule('AMP').effects[0].name);
  await expect(moduleButton(page, 'RVB')).toContainText(shippedModule('RVB').effects[0].name);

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
  const delay = shippedModule('DLY');
  // every delay of the catalogue is offered, in the catalogue's order
  await expect(panel.getByLabel('Effect').locator('option')).toHaveText(delay.effects.map((e) => e.name));
  const echo = delay.effects.find((e) => e.name === 'Ping Pong')!;
  await panel.getByLabel('Effect').selectOption({ label: echo.name });
  await expect(moduleButton(page, 'DLY')).toContainText(echo.name);
  const mixDefault = echo.params.find((p) => p.name === 'Mix')!.default;
  const mix = panel.getByRole('slider', { name: 'Mix' });
  await expect(mix).toHaveValue(String(mixDefault));
  await panel.getByRole('button', { name: 'Increase Mix' }).click();
  await expect(mix).toHaveValue(String(mixDefault + 1));
  await mix.focus();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(mix).toHaveValue(String(mixDefault - 1));
  // a value with its unit; with Sync on it is one of the catalogue's note values
  const time = echo.params.find((p) => p.sync != null)!;
  await expect(panel.locator('output', { hasText: `${time.default} ${time.unit}` })).toBeVisible();
  await panel.getByRole('switch', { name: 'Sync' }).click();
  const note = panel.getByRole('combobox', { name: time.name });
  await expect(note.locator('option')).toHaveText(SHIPPED.noteDivisions.values);
  await note.selectOption({ label: '1/8D' });
  await expect(note).toHaveValue(String(SHIPPED.noteDivisions.values.indexOf('1/8D')));

  // a choice
  await moduleButton(page, 'FX1').click();
  const wah = shippedModule('FX1').effects.find((e) => e.params.some((p) => p.kind === 'enum'))!;
  const mode = wah.params.find((p) => p.kind === 'enum')!;
  await panel.getByLabel('Effect').selectOption({ label: wah.name });
  await panel.getByRole('combobox', { name: mode.name }).selectOption({ label: mode.options![1] });
  await expect(panel.getByRole('combobox', { name: mode.name })).toHaveValue(String(mode.min + 1));

  // the chain: NR one place towards the output
  await page.getByRole('button', { name: 'Move NR towards the output' }).click();
  await expect(page.locator('.chain .mname').first()).toHaveText('FX1');
  await expect(page.getByRole('button', { name: 'Move FX1 towards the input' })).toBeDisabled();

  // leaving the demo
  await page.getByRole('button', { name: 'Leave the demo' }).click();
  await expect(page.getByRole('heading', { name: 'Connect the Smart Box' })).toBeVisible();
  await expect(page).not.toHaveURL(/demo/);
});

test('the demo: every effect of the shipped catalogue can be chosen and shows its parameters', async ({ page, isMobile }) => {
  test.setTimeout(120_000);
  await openDemo(page, isMobile);
  const panel = page.locator('.panel');
  let effects = 0;
  for (const module of SHIPPED.modules.filter((m) => m.name !== 'Clone')) {
    await moduleButton(page, module.name).click();
    await expect(panel.getByRole('heading', { name: module.name })).toBeVisible();
    for (const effect of module.effects) {
      await panel.getByLabel('Effect').selectOption(String(effect.id));
      await expect(panel.locator('.rows > *')).toHaveCount(effect.params.length);
      effects++;
    }
    // the last effect of the module, control by control: a name, and the catalogue's default
    const last = module.effects.at(-1)!;
    await expect(moduleButton(page, module.name)).toContainText(last.name);
    for (const p of last.params.filter((q) => q.kind === 'range')) {
      await expect(panel.locator(`#m${module.id}-p${p.id}`)).toHaveValue(String(p.default));
    }
  }
  expect(effects).toBe(SHIPPED.counts.effects - shippedModule('Clone').effects.length);
  await expect(page.getByTestId('notice')).toHaveCount(0);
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

test('the demo: a saved preset is reset to factory, after the plan, a backup and one question', async ({ page, isMobile }) => {
  await openDemo(page, isMobile);
  await page.getByRole('button', { name: 'Increase Preset volume' }).click();
  await page.getByRole('button', { name: 'Save preset' }).click();
  const save = page.getByRole('dialog', { name: 'Save P01' });
  await save.getByLabel('Name on the pedal').fill('Mine');
  await save.getByRole('button', { name: 'Save to P01' }).click();
  await expect(currentPreset(page)).toHaveText('P01 Mine');

  await page.getByRole('button', { name: 'Backups' }).click();
  await page.getByRole('dialog', { name: 'Backups' }).getByRole('button', { name: 'Reset user presets to factory…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Reset user presets to factory' });
  await expect(dialog.getByTestId('restore-hardware')).toContainText('tried only against a simulated pedal so far');
  await expect(dialog.getByTestId('restore-summary')).toHaveText('49 no change · 1 copy · 0 to rebuild', { timeout: 20_000 });
  await expect(dialog.locator('tbody tr').first()).toContainText('Copy from F01');
  const yes = dialog.getByRole('button', { name: 'Overwrite 1 preset on the pedal' });
  await expect(yes).toBeDisabled();
  const [backup] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Back up first' }).click()]);
  expect(backup.suggestedFilename()).toMatch(/^smartbox-backup-/);
  await yes.click();
  await expect(dialog.getByTestId('restore-outcome')).toContainText('Done. 1 preset: 1 identical.', { timeout: 20_000 });
  await expect(dialog).toContainText('P01, the preset that was current before, is selected again. It was restored');
  const [report] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Save the report' }).click()]);
  expect(report.suggestedFilename()).toMatch(/^smartbox-restore-report-/);
  await dialog.locator('.actions').getByRole('button', { name: 'Close' }).click();
  await page.getByRole('dialog', { name: 'Backups' }).getByRole('button', { name: 'Close' }).click();
  await expect(currentPreset(page)).toHaveText('P01 Warm Glass');
  await expect(page.getByRole('slider', { name: 'Preset volume' })).toHaveValue('60');
});

test('about: version, hardware status, catalogue and thanks', async ({ page, isMobile }) => {
  await openDemo(page, isMobile);
  await page.getByRole('button', { name: 'About, hardware status and terms of use' }).click();
  const about = page.getByRole('dialog', { name: 'Smart Box Editor' });
  await expect(about.getByTestId('app-version')).toHaveText('development build');
  await expect(about.getByTestId('hardware-summary')).toContainText('firmware V1.0.5, editor versions 2026.12.10.2 to 2026.12.11.3');
  await expect(about.getByTestId('hardware-summary')).toContainText('the pedal can stop answering after a replug until it is switched off and on (seen once in two)');
  await expect(about.getByRole('row', { name: /Writing from the browser: live changes/ })).toContainText('Verified on a pedal');
  await expect(about.getByRole('row', { name: /Writing from the browser: save and rename/ })).toContainText('Verified on a pedal');
  await expect(about.getByRole('row', { name: /Copying a preset/ })).toContainText('Simulator only');
  await expect(about.getByRole('row', { name: /Looper: record/ })).toContainText('Simulator only');
  // the second run on a pedal (SB-024)
  for (const verified of [/Global settings from the editor/, /Backups from the editor/, /^Chain order/, /^Connecting by itself/, /Unplugging and plugging in again/, /Asking before unsaved changes are left/, /^Following the pedal/]) {
    await expect(about.getByRole('row', { name: verified })).toContainText('Verified on a pedal');
  }
  // the third run on a pedal (SB-036)
  for (const verified of [/^Footswitch assignment/, /^Drum rhythm and volume/]) {
    await expect(about.getByRole('row', { name: verified })).toContainText('Verified on a pedal');
  }
  for (const simulated of [/The unsaved-changes button/, /^Restoring presets/, /^Reading the settings again/]) {
    await expect(about.getByRole('row', { name: simulated })).toContainText('Simulator only');
  }
  await expect(about.getByRole('row', { name: /Unplugging and plugging in again/ })).toContainText('seen once in two');
  await expect(about.getByRole('row', { name: /Reading from the browser/ })).toContainText('Verified on a pedal');
  await expect(about.getByRole('row', { name: /Receiving in the browser/ })).toContainText('Verified on a pedal');
  // the shipped catalogue, with where it comes from and the licence its source asks for
  await expect(about).toContainText(`This app ships a catalogue of the Smart Box's effects (${SHIPPED.counts.effects} effects, ${SHIPPED.counts.parameters} parameters)`);
  const sources = about.getByTestId('catalog-attribution');
  await expect(sources.getByRole('link', { name: 'SonicMaster' })).toHaveAttribute('href', 'https://github.com/Skyggedans/SonicMaster');
  await expect(sources).toContainText(`MIT licence, ${SHIPPED.sources.sonicmaster.copyright}`);
  await expect(sources).toContainText('Measured on a pedal by this project');
  await expect(sources).toContainText('the parameter defaults, three effect numbers, two delay effects, the ranges the pedal accepts');
  await sources.getByText("SonicMaster's copyright notice and licence").click();
  await expect(sources.locator('pre')).toContainText(SHIPPED.sources.sonicmaster.copyright);
  await expect(sources.locator('pre')).toContainText('Permission is hereby granted, free of charge');
  await expect(sources.locator('pre')).toContainText('THE SOFTWARE IS PROVIDED "AS IS"');
  await expect(about.getByRole('link', { name: 'SonicMaster' }).last()).toHaveAttribute('href', 'https://github.com/Skyggedans/SonicMaster');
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
