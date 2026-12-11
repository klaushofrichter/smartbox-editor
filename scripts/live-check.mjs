// The published site: the page and the terms answer 200 and carry the version of the release.
//
//   node scripts/live-check.mjs                      daily (links.yml): the version of the latest GitHub release
//   EXPECT_VERSION=2026.12.11.1 node scripts/…       after a deploy: waits up to WAIT_SECONDS for that version
//
// Before the first release there is nothing to check, and the script says so. With GITHUB_OUTPUT set it records
// what it saw (page_code, terms_code, served, checked_at) for the release notes.
import { appendFileSync } from 'node:fs';

const SITE = process.env.SITE ?? 'https://klaushofrichter.github.io/smartbox-editor/';
const REPO = process.env.GITHUB_REPOSITORY ?? 'klaushofrichter/smartbox-editor';
const wait = Number(process.env.WAIT_SECONDS ?? (process.env.EXPECT_VERSION ? 300 : 0));

async function latestRelease() {
  const headers = { accept: 'application/vnd.github+json', 'user-agent': 'live-check' };
  if (process.env.GITHUB_TOKEN) headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const response = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`GitHub answered ${response.status} for the latest release`);
  return (await response.json()).tag_name.replace(/^v/, '');
}

async function look(path) {
  const response = await fetch(`${SITE}${path}?check=${Date.now()}`, { headers: { 'cache-control': 'no-cache' }, signal: AbortSignal.timeout(30_000) });
  const html = await response.text();
  return { code: response.status, version: /<meta name="app-version" content="([^"]*)"/.exec(html)?.[1] ?? null, title: /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? null };
}

const expected = process.env.EXPECT_VERSION ?? (await latestRelease());
if (!expected) {
  console.log('No release yet: nothing is published, nothing to check.');
  process.exit(0);
}

const deadline = Date.now() + wait * 1000;
let page, terms;
for (;;) {
  [page, terms] = await Promise.all([look(''), look('terms.html')]);
  if ((page.code === 200 && page.version === expected && terms.code === 200 && terms.version === expected) || Date.now() >= deadline) break;
  console.log(`not yet: page ${page.code} version ${page.version}, terms ${terms.code}; waiting for ${expected}`);
  await new Promise((resolve) => setTimeout(resolve, 10_000));
}
console.log(`GET ${SITE} -> ${page.code}, title "${page.title}", version ${page.version}`);
console.log(`GET ${SITE}terms.html -> ${terms.code}, title "${terms.title}", version ${terms.version}`);
if (process.env.GITHUB_OUTPUT) {
  appendFileSync(process.env.GITHUB_OUTPUT, `page_code=${page.code}\nterms_code=${terms.code}\nserved=${page.version}\nchecked_at=${new Date().toISOString()}\n`);
}
const problems = [];
if (page.code !== 200) problems.push(`the page answers ${page.code}`);
if (page.version !== expected) problems.push(`the page shows version ${page.version}, expected ${expected}`);
if (page.title !== 'Smart Box Editor') problems.push(`the page's title is "${page.title}"`);
if (terms.code !== 200) problems.push(`the terms answer ${terms.code}`);
if (terms.version !== expected) problems.push(`the terms show version ${terms.version}, expected ${expected}`);
for (const problem of problems) console.error(`FAIL ${problem}`);
process.exit(problems.length ? 1 : 0);
