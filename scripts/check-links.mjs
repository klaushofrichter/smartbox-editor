// The addresses the app links to (src/lib/links.ts) still answer. Runs daily and on pull requests (links.yml); a
// failure means a link needs updating, not that the editor is broken. The published site itself is checked by
// scripts/live-check.mjs.
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../src/lib/links.ts', import.meta.url), 'utf8');
const urls = [...source.matchAll(/'(https:\/\/[^']+)'/g)].map((m) => m[1]).filter((url) => new URL(url).hostname !== 'klaushofrichter.github.io');
if (urls.length < 2) throw new Error('src/lib/links.ts lists fewer links than expected');

let failed = 0;
for (const url of urls) {
  let status;
  try {
    status = (await fetch(url, { redirect: 'follow', headers: { 'user-agent': 'link-check' }, signal: AbortSignal.timeout(30_000) })).status;
  } catch (e) {
    status = e instanceof Error ? e.message : String(e);
  }
  const ok = status === 200;
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${status} ${url}`);
}
process.exit(failed ? 1 : 0);
