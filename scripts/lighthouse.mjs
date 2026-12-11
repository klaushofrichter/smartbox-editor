// Lighthouse against the built site, as the public-pages baseline asks: performance at least 90 (the median of
// three runs) and accessibility, best practices and SEO at 100 (in every run).
//
//   npm run build && node scripts/lighthouse.mjs            starts `vite preview` itself
//   node scripts/lighthouse.mjs https://…/smartbox-editor/  an address that is already served
//
// Phones get the "made for a computer" notice, so the mobile runs measure that page and the terms; the editor
// itself (the demo) is measured as a computer sees it. Reports go to lighthouse-out/.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import * as chromeLauncher from 'chrome-launcher';
import lighthouse, { desktopConfig } from 'lighthouse';

const RUNS = 3;
const PERFORMANCE = 0.9;
const FULL = ['accessibility', 'best-practices', 'seo'];
const PAGES = [
  { path: '', form: 'mobile', what: 'start page on a phone' },
  { path: 'terms.html', form: 'mobile', what: 'terms of use on a phone' },
  { path: '?demo=1', form: 'desktop', what: 'the demo on a computer' },
  { path: '', form: 'desktop', what: 'start page on a computer' },
];

const given = process.argv[2];
const base = given ?? 'http://localhost:4174/smartbox-editor/';
const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

async function answers(url) {
  try {
    return (await fetch(url)).ok;
  } catch {
    return false;
  }
}

let server = null;
if (!given) {
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', '4174', '--strictPort'], { stdio: ['ignore', 'ignore', 'inherit'] });
  for (let i = 0; i < 50 && !(await answers(base)); i++) await new Promise((resolve) => setTimeout(resolve, 200));
  if (!(await answers(base))) {
    server.kill();
    throw new Error(`the preview server did not answer at ${base}`);
  }
}

mkdirSync('lighthouse-out', { recursive: true });
const chrome = await chromeLauncher.launch({
  chromePath: process.env.CHROME_PATH ?? chromium.executablePath(),
  chromeFlags: ['--headless=new', '--no-sandbox', '--disable-gpu'],
});
const failures = [];
try {
  for (const page of PAGES) {
    const url = base + page.path;
    const scores = { performance: [], accessibility: [], 'best-practices': [], seo: [] };
    for (let run = 1; run <= RUNS; run++) {
      const result = await lighthouse(url, { port: chrome.port, output: 'json', logLevel: 'error' }, page.form === 'desktop' ? desktopConfig : undefined);
      if (!result || result.lhr.runtimeError) throw new Error(`Lighthouse could not load ${url}: ${result?.lhr.runtimeError?.message ?? 'no result'}`);
      const name = `${page.form}-${page.path.replace(/\W+/g, '-') || 'start'}-${run}`;
      writeFileSync(`lighthouse-out/${name}.json`, result.report);
      for (const key of Object.keys(scores)) scores[key].push(result.lhr.categories[key].score);
      for (const key of FULL) {
        if (result.lhr.categories[key].score === 1) continue;
        const failed = result.lhr.categories[key].auditRefs
          .map((ref) => result.lhr.audits[ref.id])
          .filter((audit) => audit.score !== null && audit.score < 1 && audit.scoreDisplayMode !== 'informative')
          .map((audit) => audit.id);
        failures.push(`${page.what}, run ${run}: ${key} is ${Math.round(result.lhr.categories[key].score * 100)}, not 100 (${failed.join(', ')})`);
      }
    }
    const performance = median(scores.performance);
    if (performance < PERFORMANCE) failures.push(`${page.what}: performance ${Math.round(performance * 100)} (median of ${RUNS}) is below ${PERFORMANCE * 100}`);
    const show = (key) => scores[key].map((s) => Math.round(s * 100)).join('/');
    console.log(`${page.what} (${page.form}, ${url}): performance ${show('performance')} median ${Math.round(performance * 100)}, accessibility ${show('accessibility')}, best practices ${show('best-practices')}, SEO ${show('seo')}`);
  }
} finally {
  await chrome.kill();
  server?.kill();
}
if (failures.length) {
  for (const failure of failures) console.error(`FAIL ${failure}`);
  process.exit(1);
}
console.log('Lighthouse: every page is within the baseline');
