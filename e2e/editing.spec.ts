// Editing the live sound on a pedal, and following what is done on the pedal itself.
import type { Page } from '@playwright/test';
import { PERSISTENT, connect, currentPreset, expect, expectAccessible, moduleButton, presetButton, receivedOpcodes, test } from './helpers';

const live = (page: Page) => page.evaluate(() => window.__pedal!.sim.live);
const panel = (page: Page) => page.locator('.panel');

test.afterEach(async ({ page }) => {
  // nothing in these flows overwrites stored data
  expect((await receivedOpcodes(page)).filter((op) => PERSISTENT.includes(op))).toEqual([]);
});

test('selecting presets: from the list and with the arrows', async ({ page }) => {
  await connect(page);
  await presetButton(page, 'P07').click();
  await expect(currentPreset(page)).toHaveText('P07 Slow Glass');
  expect(await page.evaluate(() => window.__pedal!.sim.current)).toBe(6);
  await expect(page.getByRole('slider', { name: 'Tempo' })).toHaveValue('96');
  await page.getByRole('button', { name: 'Previous preset' }).click();
  await expect(currentPreset(page)).toHaveText('P06 Loud Glass');
  await presetButton(page, 'F50').click();
  await expect(currentPreset(page)).toHaveText('F50 Deep Cloud');
  await page.getByRole('button', { name: 'Next preset' }).click();
  await expect(currentPreset(page)).toHaveText('P01 Warm Glass');
  // factory presets cannot be saved to or renamed
  await presetButton(page, 'F01').click();
  await expect(page.getByRole('button', { name: 'Save preset' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Rename preset' })).toBeDisabled();
});

test('a module: switch, effect, sliders, a choice', async ({ page }) => {
  await connect(page);
  await moduleButton(page, 'FX2').click();
  await expect(moduleButton(page, 'FX2')).toHaveAttribute('aria-pressed', 'true');
  const fx2 = panel(page).getByRole('switch', { name: 'FX2 on' });
  await expect(fx2).not.toBeChecked();
  await fx2.click();
  await expect(fx2).toBeChecked();
  await expect(moduleButton(page, 'FX2')).toContainText('On');
  expect(((await live(page)).enabledMask >> 6) & 1).toBe(1);
  await expect(currentPreset(page)).toContainText('*');
  await expect(page.getByTestId('banner')).toContainText('Changes are live on the pedal');

  await panel(page).getByLabel('Effect').selectOption({ label: 'Flutter' });
  await expect(moduleButton(page, 'FX2')).toContainText('Flutter');
  expect((await live(page)).effects[6]).toBe(1795);
  // the new effect comes up with its defaults
  await expect(panel(page).getByRole('slider', { name: 'Depth' })).toHaveValue('40');
  await expect(panel(page).getByRole('slider', { name: 'Speed' })).toHaveValue('50');

  await panel(page).getByRole('slider', { name: 'Depth' }).fill('83');
  await expect(panel(page).locator('output', { hasText: '83' })).toBeVisible();
  await expect.poll(async () => (await live(page)).values[6][0]).toBe(83);
  await panel(page).getByRole('button', { name: 'Decrease Speed' }).click();
  await expect.poll(async () => (await live(page)).values[6][1]).toBe(49);
  await panel(page).getByLabel('Shape').selectOption({ label: 'Ramp' });
  await expect.poll(async () => (await live(page)).values[6][2]).toBe(2);
  await expect(panel(page).getByLabel('Shape')).toHaveValue('2');
});

test('a slider with a fine step and a unit', async ({ page }) => {
  await connect(page);
  await moduleButton(page, 'FX2').click();
  const rate = panel(page).getByRole('slider', { name: 'Rate' });
  await expect(rate).toHaveValue('1');
  await rate.fill('2.4');
  await expect(panel(page).locator('output', { hasText: '2.4 Hz' })).toBeVisible();
  await expect.poll(async () => (await live(page)).values[6][1]).toBeCloseTo(2.4, 5);
  await expect(rate).toHaveAttribute('aria-valuetext', '2.4 Hz');
});

test('Sync: the time becomes a note value, and a time again when Sync is off', async ({ page }) => {
  await connect(page);
  await moduleButton(page, 'DLY').click();
  await expect(panel(page).getByRole('slider', { name: 'Time' })).toHaveValue('500');
  await panel(page).getByRole('switch', { name: 'Sync' }).click();
  const time = panel(page).getByRole('combobox', { name: 'Time' });
  await expect(time).toHaveValue('4'); // the pedal puts 1/4 there
  await expect(panel(page)).toContainText('Note value at 90 BPM (Sync is on)');
  await time.selectOption({ label: '1/8D' });
  await expect.poll(async () => (await live(page)).values[7]).toEqual([20, 8, 30, 1, 0, 0, 0, 0]);
  await panel(page).getByRole('switch', { name: 'Sync' }).click();
  await expect(panel(page).getByRole('slider', { name: 'Time' })).toHaveValue('500'); // the default, not the old value
  expect((await live(page)).values[7][3]).toBe(0);
});

test('the AMP: amp models or Clone', async ({ page }) => {
  await connect(page);
  await expect(panel(page).getByRole('heading', { name: 'AMP' })).toBeVisible();
  await expect(panel(page).getByRole('button', { name: 'Amp models' })).toHaveAttribute('aria-pressed', 'true');
  await panel(page).getByRole('button', { name: 'Clone' }).click();
  await expect(panel(page).getByRole('button', { name: 'Clone' })).toHaveAttribute('aria-pressed', 'true');
  expect(((await live(page)).enabledMask >> 9) & 1).toBe(1);
  await expect(moduleButton(page, 'AMP')).toContainText('Slot A');
  await panel(page).getByLabel('Effect').selectOption({ label: 'Slot B' });
  expect((await live(page)).effects[9]).toBe(2562);
  await panel(page).getByRole('slider', { name: 'Gain' }).fill('64');
  await expect.poll(async () => (await live(page)).values[9][0]).toBe(64);
  await panel(page).getByRole('button', { name: 'Amp models' }).click();
  await expect(moduleButton(page, 'AMP')).toContainText('Lantern 15');
});

test('the chain: modules move, the amp block as one', async ({ page }) => {
  await connect(page);
  const names = () => page.locator('.chain .mname').allTextContents();
  expect(await names()).toEqual(['NR', 'FX1', 'DRV', 'AMP', 'IR', 'EQ', 'FX2', 'DLY', 'RVB']);
  await expect(page.getByRole('button', { name: 'Move NR towards the input' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Move RVB towards the output' })).toBeDisabled();
  await page.getByRole('button', { name: 'Move FX2 towards the input' }).click();
  await expect.poll(names).toEqual(['NR', 'FX1', 'FX2', 'DRV', 'AMP', 'IR', 'EQ', 'DLY', 'RVB']);
  expect((await live(page)).chain).toEqual([0, 1, 6, 2, 3, 4, 5, 7, 8, 9]);
  await page.getByRole('button', { name: 'Move IR towards the output' }).click();
  await expect.poll(names).toEqual(['NR', 'FX1', 'FX2', 'DLY', 'DRV', 'AMP', 'IR', 'EQ', 'RVB']);
  // with the keyboard
  await page.getByRole('button', { name: 'Move RVB towards the input' }).focus();
  await page.keyboard.press('Enter');
  await expect.poll(names).toEqual(['NR', 'FX1', 'FX2', 'DLY', 'RVB', 'DRV', 'AMP', 'IR', 'EQ']);
  expect((await live(page)).chain).toEqual([0, 1, 6, 7, 8, 2, 3, 4, 5, 9]);
});

test('footswitches: a module is assigned and removed with a live write, read back; the other footswitch is not offered meanwhile (SB-027)', async ({ page }) => {
  await connect(page);
  const section = page.getByTestId('footswitches');
  const left = section.getByRole('group', { name: 'Left footswitch' });
  const right = section.getByRole('group', { name: 'Right footswitch' });
  const pressed = async (group: typeof left) => (await group.getByRole('button', { pressed: true }).allTextContents()).map((t) => t.trim());
  const names = ['NR', 'FX1', 'DRV', 'AMP', 'IR', 'EQ', 'FX2', 'DLY', 'RVB'];
  const of = (mask: number) => names.filter((_, m) => (mask >> m) & 1);
  const masks = async () => (await live(page)).footswitchMasks;
  // what the pedal holds, left and right
  const before = await masks();
  expect(await pressed(left)).toEqual(of(before[0]));
  expect(await pressed(right)).toEqual(of(before[1]));
  await expect(left.getByRole('button')).toHaveText(names);
  await expectAccessible(page);

  const free = names.findIndex((_, m) => !((before[0] | before[1]) >> m & 1));
  const name = names[free];
  const sent = (await receivedOpcodes(page)).length;
  const button = left.getByRole('button', { name: `${name} on the left footswitch` });
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  expect((await masks())[0]).toBe(before[0] | (1 << free));
  expect((await masks())[1]).toBe(before[1]);
  // one live write, then the live sound read back
  expect((await receivedOpcodes(page)).slice(sent)).toEqual(['11 4D', '12 43', '12 41', '12 43']);
  expect(await page.evaluate((n) => window.__pedal!.sim.received.filter((r) => r.kind === 'message')[n].bytes, sent)).toEqual([0x11, 0x4d, 0, free, 1]);
  await expect(currentPreset(page)).toContainText('*'); // an unsaved change of the preset
  // the same module is not offered for the other footswitch while it is on this one
  const other = right.getByRole('button', { name: `${name} on the right footswitch` });
  await expect(other).toBeDisabled();
  await expect(other).toHaveAttribute('title', `${name} is on the other footswitch: remove it there first`);
  await expectAccessible(page);

  // it shows among the unsaved changes
  await page.getByRole('button', { name: 'Review unsaved changes' }).click();
  const review = page.getByRole('dialog', { name: 'Unsaved changes' });
  await expect(review.getByRole('row', { name: /Left switches/ })).toContainText(name);
  await review.getByRole('button', { name: 'Close' }).click();

  // and back
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  expect(await masks()).toEqual(before);
  await expect(other).toBeEnabled();
  expect(await page.evaluate(() => window.__pedal!.sim.received.filter((r) => r.kind === 'message').filter((r) => r.bytes[1] === 0x4d).map((r) => r.bytes))).toEqual([[0x11, 0x4d, 0, free, 1], [0x11, 0x4d, 0, free, 0]]);
  // on the right footswitch
  await other.click();
  await expect(other).toHaveAttribute('aria-pressed', 'true');
  expect((await masks())[1]).toBe(before[1] | (1 << free));
  await other.click();
  await expect(other).toHaveAttribute('aria-pressed', 'false');
  expect(await masks()).toEqual(before);
  // the stored preset was not touched
  expect(await page.evaluate(() => window.__pedal!.sim.presets[0].preset.footswitchMasks)).toEqual(before);
});

test('footswitches: an assignment made on the pedal is reported (12 4D) and shows at once, with nothing sent', async ({ page }) => {
  await connect(page);
  const section = page.getByTestId('footswitches');
  const before = (await live(page)).footswitchMasks;
  const free = [0, 1, 2, 3, 4, 5, 6, 7, 8].find((m) => !((before[0] | before[1]) >> m & 1))!;
  const name = ['NR', 'FX1', 'DRV', 'AMP', 'IR', 'EQ', 'FX2', 'DLY', 'RVB'][free];
  const button = section.getByRole('button', { name: `${name} on the right footswitch` });
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  const sent = (await receivedOpcodes(page)).length;
  await page.evaluate((m) => window.__pedal!.sim.hand.assignFootswitch(1, m, true), free);
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await expect(currentPreset(page)).toContainText('*');
  await page.evaluate((m) => window.__pedal!.sim.hand.assignFootswitch(1, m, false), free);
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  expect((await receivedOpcodes(page)).length).toBe(sent);
  await page.getByRole('button', { name: 'Activity log and self-test' }).click();
  await expect(page.getByRole('log')).toContainText(`report: right footswitch: ${name} assigned`);
  // unplugged: shown as last read, not offered
  await page.evaluate(() => window.__pedal!.unplug());
  await expect(page.getByTestId('unplugged')).toBeVisible();
  for (const b of await section.getByRole('button').all()) await expect(b).toBeDisabled();
});

test('preset volume, tempo and tap', async ({ page }) => {
  await connect(page);
  await page.getByRole('slider', { name: 'Preset volume' }).fill('35');
  await expect.poll(async () => (await live(page)).volume).toBe(35);
  await page.getByRole('slider', { name: 'Tempo' }).fill('172');
  await expect.poll(async () => (await live(page)).bpm).toBe(172);
  await expect(page.locator('output', { hasText: '172 BPM' })).toBeVisible();
  // two taps half a second apart: the pedal works out about 120 BPM and reports it
  await page.getByRole('button', { name: 'Tap', exact: true }).click();
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'Tap', exact: true }).click();
  await expect.poll(async () => Number(await page.getByRole('slider', { name: 'Tempo' }).inputValue())).toBeLessThan(135);
  expect(Number(await page.getByRole('slider', { name: 'Tempo' }).inputValue())).toBeGreaterThan(100);
});

test('the editor follows what is done on the pedal', async ({ page }) => {
  await connect(page);
  const hand = (fn: string) => page.evaluate(`window.__pedal.sim.hand.${fn}`);
  // a knob
  await hand('setParameter(3, 0, 77)');
  await expect(panel(page).getByRole('slider', { name: 'Gain' })).toHaveValue('77');
  await expect(currentPreset(page)).toContainText('*');
  // a module button and a footswitch in stomp mode
  await hand('setModule(1, true)');
  await expect(moduleButton(page, 'FX1')).toContainText('On');
  await hand('pressFootswitch(1)');
  await expect(moduleButton(page, 'DLY')).toContainText('Off');
  await expect(moduleButton(page, 'RVB')).toContainText('Off');
  // another effect: the editor reads the new values
  await hand('selectEffect(3, 1026)');
  await expect(moduleButton(page, 'AMP')).toContainText('Granite 100');
  await expect(panel(page).getByRole('slider', { name: 'Presence' })).toHaveValue('40');
  // chain, volume, tempo
  await hand('setChain([1, 0, 2, 3, 4, 5, 6, 7, 8, 9])');
  await expect(page.locator('.chain .mname').first()).toHaveText('FX1');
  await hand('setPresetVolume(12)');
  await expect(page.getByRole('slider', { name: 'Preset volume' })).toHaveValue('12');
  await hand('setTempo(201)');
  await expect(page.getByRole('slider', { name: 'Tempo' })).toHaveValue('201');
  // another preset: everything is read again, the change mark is gone
  await hand('selectPreset(84)');
  await expect(currentPreset(page)).toHaveText('F35 Soft River');
  await expect(presetButton(page, 'F35')).toHaveAttribute('aria-current', 'true');
  await expect(page.getByRole('slider', { name: 'Tempo' })).toHaveValue('124');
  // the log names the reports
  await page.getByRole('button', { name: 'Activity log and self-test' }).click();
  await expect(page.getByRole('log')).toContainText('report: AMP parameter 0 = 77');
  await expect(page.getByRole('log')).toContainText('report: preset changed to F35');
});

// Seen on a pedal (third run): after a module was added to a footswitch and removed again, the pedal showed its *
// while the editor's comparison found no difference. The comparison says whose mark is whose (SB-041).
test('a change that was taken back: the comparison finds no difference and says that the pedal may still show its *', async ({ page }) => {
  await connect(page);
  await presetButton(page, 'P07').click();
  await expect(currentPreset(page)).toHaveText('P07 Slow Glass');
  await page.getByRole('button', { name: 'Increase Preset volume' }).click();
  await page.getByRole('button', { name: 'Decrease Preset volume' }).click();
  expect(await page.evaluate(() => window.__pedal!.sim.dirty)).toBe(true); // the pedal's own mark stays
  await page.getByRole('button', { name: 'Review unsaved changes' }).click();
  const review = page.getByRole('dialog', { name: 'Unsaved changes' });
  await expect(review).toContainText('The current sound equals P07 as stored on the pedal.');
  await expect(review.getByTestId('pedal-mark-note')).toHaveText(
    'This is the editor\'s comparison. The pedal\'s own mark (the * after the preset on its display) means that something was written since the preset was selected, not that it differs: the pedal may still show its * until the preset is selected again or saved.',
  );
  await expectAccessible(page);
  // a click beside this dialog closes it: it holds nothing and asks nothing (SB-040)
  await page.mouse.click(4, 4);
  await expect(review).toBeHidden();
});

test('"Review unsaved changes" is offered only when there are some; while that is not known, a comparison is (SB-020)', async ({ page }) => {
  await connect(page);
  const review = page.getByRole('button', { name: 'Review unsaved changes' });
  const compare = page.getByRole('button', { name: 'Compare with the stored preset' });
  // at connect the pedal has not said whether the preset has unsaved changes
  await expect(page.getByTestId('banner')).toContainText('P01 · Warm Glass');
  await expect(compare).toBeVisible();
  await expect(review).toHaveCount(0);
  await expect(currentPreset(page)).not.toContainText('*');

  // right after selecting a preset there are none: neither button (as seen on the pedal, where one was shown)
  await presetButton(page, 'P07').click();
  await expect(currentPreset(page)).toHaveText('P07 Slow Glass');
  await expect(page.getByTestId('banner')).toContainText('P07 · Slow Glass');
  await expect(review).toHaveCount(0);
  await expect(compare).toHaveCount(0);

  // a change made here: the pedal says so
  await page.getByRole('button', { name: 'Increase Preset volume' }).click();
  await expect(review).toBeVisible();
  await expect(currentPreset(page)).toContainText('*');
  // a preset selected on the pedal: none again
  await page.evaluate(() => window.__pedal!.sim.hand.selectPreset(8));
  await expect(currentPreset(page)).toHaveText('P09 Thin Glass');
  await expect(review).toHaveCount(0);
  await expect(compare).toHaveCount(0);
  // a change made on the pedal
  await page.evaluate(() => window.__pedal!.sim.hand.setPresetVolume(20));
  await expect(review).toBeVisible();
  await expect(compare).toHaveCount(0);
  // (after a save there are none either: e2e/persist.spec.ts)
});

test('unsaved changes not known at connect: a change made here settles it, and so does the comparison', async ({ page }) => {
  // the preset was changed by hand before the editor connected: the pedal carries the mark and says nothing at connect
  await connect(page, { current: 4 });
  await page.evaluate(() => {
    const { sim } = window.__pedal!;
    sim.live.bpm = 111;
    sim.dirty = true;
  });
  const review = page.getByRole('button', { name: 'Review unsaved changes' });
  const compare = page.getByRole('button', { name: 'Compare with the stored preset' });
  await expect(compare).toBeVisible();
  await compare.click();
  const dialog = page.getByRole('dialog', { name: 'Stored preset and current sound' });
  await expect(dialog.getByRole('row', { name: /Tempo/ })).toContainText('111 BPM');
  await dialog.getByRole('button', { name: 'Close' }).click();
  // now it is known
  await expect(review).toBeVisible();
  await expect(currentPreset(page)).toContainText('*');
  expect((await receivedOpcodes(page)).slice(5)).toEqual(['12 4F', '12 43', '12 41', '12 43']);
});

test('unsaved changes not known at connect: the comparison that finds none removes the button', async ({ page }) => {
  await connect(page, { current: 4 });
  const compare = page.getByRole('button', { name: 'Compare with the stored preset' });
  await compare.click();
  const dialog = page.getByRole('dialog', { name: 'Stored preset and current sound' });
  await expect(dialog).toContainText('The current sound equals P05 as stored on the pedal.');
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(compare).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Review unsaved changes' })).toHaveCount(0);
});

test('unsaved changes not known at connect: a pedal that already carries the mark says nothing more, and the editor knows from its own change', async ({ page }) => {
  await connect(page, { current: 4 });
  // as on the pedal in the first hardware run: edited by hand before, so no "unsaved changes" report follows a write
  await page.evaluate(() => (window.__pedal!.sim.dirty = true));
  await expect(page.getByRole('button', { name: 'Compare with the stored preset' })).toBeVisible();
  await expect(currentPreset(page)).not.toContainText('*');
  await page.getByRole('button', { name: 'Increase Preset volume' }).click();
  await expect(page.getByRole('button', { name: 'Review unsaved changes' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Compare with the stored preset' })).toHaveCount(0);
  await expect(currentPreset(page)).toContainText('*');
  await page.getByRole('button', { name: 'Activity log and self-test' }).click();
  await expect(page.getByRole('log')).not.toContainText('report: the preset has unsaved changes');
});

test('unsaved changes: switching asks first, and the differences can be reviewed', async ({ page }) => {
  await connect(page);
  await page.getByRole('slider', { name: 'Preset volume' }).fill('35');
  await panel(page).getByRole('slider', { name: 'Gain' }).fill('44');
  await expect(currentPreset(page)).toContainText('*');

  await page.getByRole('button', { name: 'Review unsaved changes' }).click();
  const review = page.getByRole('dialog', { name: 'Unsaved changes' });
  await expect(review.getByRole('row', { name: /Volume/ })).toContainText('60');
  await expect(review.getByRole('row', { name: /Volume/ })).toContainText('35');
  await expect(review.getByRole('row', { name: /Gain/ })).toContainText('44');
  await review.getByRole('button', { name: 'Close' }).click();

  await presetButton(page, 'P05').click();
  const ask = page.getByRole('dialog', { name: 'Unsaved changes' });
  await expect(ask).toContainText('P01 has unsaved changes. Switching to P05 discards them');
  await ask.getByRole('button', { name: 'Cancel' }).click();
  await expect(currentPreset(page)).toContainText('P01');
  expect(await page.evaluate(() => window.__pedal!.sim.current)).toBe(0);
  expect(await receivedOpcodes(page)).not.toContain('11 43');

  await presetButton(page, 'P05').click();
  await ask.getByRole('button', { name: 'Discard and switch' }).click();
  await expect(currentPreset(page)).toHaveText('P05 Soft Glass');
  // reloading the same preset is offered as such
  await page.getByRole('button', { name: 'Increase Preset volume' }).click();
  await presetButton(page, 'P05').click();
  await page.getByRole('dialog', { name: 'Unsaved changes' }).getByRole('button', { name: 'Discard and reload' }).click();
  await expect(page.getByRole('slider', { name: 'Preset volume' })).toHaveValue('64');
  await expect(currentPreset(page)).toHaveText('P05 Soft Glass');
});
