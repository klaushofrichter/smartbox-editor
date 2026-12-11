// The protocol library in src/lib/protocol/ is a copy (scripts/sync-protocol.mjs). It must stay the copy: a fix
// belongs in the library, then comes here with the script.
import { expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { checkProtocol } from '../../scripts/sync-protocol.mjs';

test('src/lib/protocol equals the synced copy', () => {
  expect(checkProtocol()).toEqual([]);
});

test('the copy records the commit it came from', () => {
  const manifest = JSON.parse(readFileSync('src/lib/protocol.synced.json', 'utf8'));
  expect(manifest.commit).toMatch(/^[0-9a-f]{40}$/);
  expect(Object.keys(manifest.files)).toContain('guard.js');
  expect(Object.keys(manifest.files)).toContain('never.js');
});
