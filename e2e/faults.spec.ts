// When the connection misbehaves as it did on the real pedal: an acknowledgement that is held back, a long answer
// that loses its first frames, and a pedal that stops answering. And another program on the same MIDI port.
import { connect, currentPreset, expect, expectAccessible, presetButton, receivedOpcodes, test, withPedal } from './helpers';

test('a held acknowledgement: the editor waits, asks which preset is current, and goes on', async ({ page }) => {
  await connect(page);
  await page.evaluate(() => window.__pedal!.sim.faults.holdNextAck());
  const amp = page.locator('.panel').getByRole('switch', { name: 'AMP on' });
  await amp.click();
  await expect(amp).not.toBeChecked({ timeout: 10_000 });
  await expect(page.getByTestId('notice')).toHaveCount(0);
  expect(await page.evaluate(() => window.__pedal!.sim.faultLog)).toEqual(['held acknowledgement']);
  // the write was not repeated: one 11 49, then the 12 43 that brought the acknowledgement along
  const ops = await receivedOpcodes(page);
  expect(ops.filter((op) => op === '11 49')).toHaveLength(1);
  expect(ops.slice(ops.indexOf('11 49'), ops.indexOf('11 49') + 2)).toEqual(['11 49', '12 43']);
  await page.getByRole('button', { name: 'Activity log and self-test' }).click();
  await expect(page.getByRole('log')).toContainText('the acknowledgement was late and arrived with the next answer');
  // and the editor still works
  await page.getByRole('button', { name: 'Increase Preset volume' }).click();
  await expect(page.getByRole('slider', { name: 'Preset volume' })).toHaveValue('61');
});

test('a long answer that lost its first frames: asked once more', async ({ page }) => {
  await connect(page);
  await page.evaluate(() => window.__pedal!.sim.faults.dropStartOfNextLongAnswer());
  await presetButton(page, 'P09').click();
  await expect(currentPreset(page)).toHaveText('P09 Thin Glass', { timeout: 10_000 });
  await expect(page.getByRole('slider', { name: 'Tempo' })).toHaveValue('98');
  expect(await page.evaluate(() => window.__pedal!.sim.faultLog)).toEqual(['lost start']);
  await expect(page.getByTestId('notice')).toHaveCount(0);
  await page.getByRole('button', { name: 'Activity log and self-test' }).click();
  await expect(page.getByRole('log')).toContainText('incomplete answer');
  await expect(page.getByRole('log')).toContainText('an answer was incomplete or missing; the editor asked once more');
});

test('silence: the editor stops sending, says so calmly, and reconnects on request', async ({ page }) => {
  test.setTimeout(60_000);
  await connect(page);
  await page.evaluate(() => window.__pedal!.sim.faults.goSilent());
  await page.locator('.panel').getByRole('switch', { name: 'AMP on' }).click();
  const banner = page.getByRole('alert');
  await expect(banner).toContainText('The pedal has stopped answering, so the editor has stopped sending.', { timeout: 10_000 });
  await expect(banner).toContainText('no acknowledgement for 11 49');
  // three things to try, in this order (seen on a pedal: SB-024)
  const remedies = banner.getByRole('listitem');
  await expect(remedies).toHaveText([/^Reconnect\. The editor leaves the MIDI port alone for a few seconds/, /^Switch the pedal off and on\./, /^Restart the browser\./]);
  await expect(banner).not.toContainText('reload this page');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Activity log and self-test' }).click();
  await expect(page.getByRole('log')).toContainText('The editor has stopped sending. Try in this order: Reconnect; switch the pedal off and on; restart the browser.');
  await page.getByRole('button', { name: 'Activity log and self-test' }).click();

  // nothing more is sent into the silence, whatever is clicked
  const sent = (await receivedOpcodes(page)).length;
  await expect(presetButton(page, 'P05')).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Increase Preset volume' })).toBeDisabled();
  await page.waitForTimeout(1500);
  expect((await receivedOpcodes(page)).length).toBe(sent);
  // the write was not repeated; the 12 43 check after it was asked once more, as any read is (SB-043 (4))
  expect((await receivedOpcodes(page)).slice(-3)).toEqual(['11 49', '12 43', '12 43']);

  // the pedal answers again once its port was left alone; the editor waits before it opens the port again
  await page.evaluate(() => window.__pedal!.sim.faults.wake());
  await banner.getByRole('button', { name: 'Reconnect' }).click();
  await expect(page.getByText('Leaving the MIDI port closed for 6 seconds, then connecting again').first()).toBeVisible();
  await page.waitForTimeout(3000);
  expect((await receivedOpcodes(page)).length).toBe(sent);
  await expect(currentPreset(page)).toContainText('P01', { timeout: 15_000 });
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect((await receivedOpcodes(page)).slice(sent)).toEqual(['12 43', '12 41', '12 43', '12 10', '12 40']);
});

test('a pedal that never answers: connecting ends with the calm banner, after one retry', async ({ page }) => {
  test.setTimeout(60_000);
  await withPedal(page);
  await page.goto('./');
  await page.evaluate(() => window.__pedal!.sim.faults.goSilent());
  await page.getByRole('main').getByRole('button', { name: 'Connect device' }).click();
  await expect(page.getByRole('alert')).toContainText('The pedal has stopped answering', { timeout: 15_000 });
  await expect(page.getByRole('alert')).toContainText('no complete answer to 12 43, asked twice');
  await expect(page.getByRole('alert').getByRole('listitem')).toHaveText([/^Reconnect\./, /^Switch the pedal off and on\./, /^Restart the browser\./]);
  await page.waitForTimeout(1500);
  expect(await receivedOpcodes(page)).toEqual(['12 43', '12 43']);
});

test('another program on the same MIDI port: its answers are ignored, and the editor says so', async ({ page }) => {
  await connect(page);
  // the other program asked which preset is current, and wrote something that was acknowledged
  await page.evaluate(() => window.__pedal!.inject('12 43 07 00'));
  const note = page.getByRole('status').filter({ hasText: 'Another program seems to be talking to the pedal' });
  await expect(note).toBeVisible();
  await expect(currentPreset(page)).toContainText('P01'); // not taken as news about the current preset
  await expectAccessible(page);
  await note.getByRole('button', { name: 'OK' }).click();
  await expect(note).toBeHidden();
  await page.evaluate(() => window.__pedal!.inject('14 08 00'));
  await expect(note).toBeVisible();
  await page.getByRole('button', { name: 'Activity log and self-test' }).click();
  await expect(page.getByRole('log')).toContainText('An answer arrived to a read this editor never sent');
  await expect(page.getByRole('log')).toContainText('An acknowledgement arrived although this editor had written nothing');
  // the editor still works
  await page.getByRole('button', { name: 'Increase Preset volume' }).click();
  await expect(page.getByRole('slider', { name: 'Preset volume' })).toHaveValue('61');
});

test('a late answer to the editor’s own read is noted as late; no "another program" banner', async ({ page }) => {
  // Seen on a pedal: selecting a preset, the first answer to 12 43 came 1.5 s late; the editor had asked again,
  // both answers arrived, and the editor took the second for another program's.
  await connect(page);
  await page.evaluate(() => window.__pedal!.sim.faults.when(0x1243, 'delay'));
  await presetButton(page, 'P09').click();
  await expect(currentPreset(page)).toHaveText('P09 Thin Glass', { timeout: 10_000 });
  await page.getByRole('button', { name: 'Activity log and self-test' }).click();
  await expect(page.getByRole('log')).toContainText('Late answer: the pedal answered a read that the editor had already asked again. The second answer is ignored.');
  await expect(page.getByRole('log')).toContainText('an answer was incomplete or missing; the editor asked once more');
  await expect(page.getByText('Another program seems to be talking to the pedal')).toHaveCount(0);
  await expect(page.getByRole('log')).not.toContainText('never sent');
  await expect(page.getByTestId('notice')).toHaveCount(0);
  expect(await page.evaluate(() => window.__pedal!.sim.faultLog)).toEqual(['late answer']);
  expect((await receivedOpcodes(page)).filter((op) => op === '11 43')).toHaveLength(1); // the write was not repeated
  // a real stranger is still told apart afterwards
  await page.evaluate(() => window.__pedal!.inject('12 43 07 00'));
  await expect(page.getByRole('status').filter({ hasText: 'Another program seems to be talking to the pedal' })).toContainText('an answer to a read it never asked for, or an acknowledgement without a write');
  await expect(currentPreset(page)).toContainText('P09');
});

test('a message that is not understood is ignored and shown in the log', async ({ page }) => {
  await connect(page);
  await page.getByRole('button', { name: 'Activity log and self-test' }).click();
  await page.evaluate(() => window.__pedal!.inject('12 99 01'));
  await expect(page.getByRole('log')).toContainText('not understood: unknown opcode');
  await expect(page.getByRole('log')).toContainText('A message from the pedal was not understood and is ignored');
  await page.getByRole('button', { name: 'Increase Preset volume' }).click();
  await expect(page.getByRole('slider', { name: 'Preset volume' })).toHaveValue('61');
});

test('switching the pedal off and on ends the silence: the editor connects again by itself, with the four reads', async ({ page }) => {
  test.setTimeout(60_000);
  await connect(page);
  await page.evaluate(() => window.__pedal!.sim.faults.goSilent());
  await page.locator('.panel').getByRole('switch', { name: 'AMP on' }).click();
  await expect(page.getByTestId('silent')).toBeVisible({ timeout: 10_000 });
  // off: the ports go away; on: they are back, and the pedal answers again
  await page.evaluate(() => window.__pedal!.unplug());
  const before = (await receivedOpcodes(page)).length;
  await expect(page.getByTestId('silent')).toHaveCount(0);
  await expect(page.getByTestId('unplugged')).toBeVisible();
  await page.evaluate(() => {
    window.__pedal!.sim.faults.wake();
    window.__pedal!.plug();
  });
  await expect(page.getByText('USB', { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect((await receivedOpcodes(page)).slice(before)).toEqual(['12 43', '12 41', '12 43', '12 10', '12 40']);
});
