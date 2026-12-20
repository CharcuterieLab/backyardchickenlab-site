// Post-build checks. Errors fail the Netlify build; warnings are a to-do list.
// - canonical on every page points to its own URL (never the homepage by accident)
// - every internal link and asset resolves
// - titles unique, descriptions present
// - JSON-LD parses
// - warnings: thin pages, picks still missing an Amazon ID
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const site = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/site.json'), 'utf8'));

const files = [];
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    e.isDirectory() ? walk(p) : p.endsWith('.html') && files.push(p);
  }
})(DIST);

const errors = [];
const warnings = [];
const titles = new Map();
let picksWaiting = 0;
const pagesWaiting = new Set();

const urlOf = (f) => {
  const rel = path.relative(DIST, f).split(path.sep).join('/');
  if (rel === 'index.html') return '/';
  if (rel === '404.html') return '/404.html';
  return '/' + rel.replace(/index\.html$/, '');
};
const exists = (href) => {
  const clean = href.split('#')[0].split('?')[0];
  if (!clean) return true;
  const p = path.join(DIST, clean);
  if (clean.endsWith('/')) return fs.existsSync(path.join(p, 'index.html'));
  return fs.existsSync(p) || fs.existsSync(path.join(p, 'index.html'));
};

for (const f of files) {
  const html = fs.readFileSync(f, 'utf8');
  const url = urlOf(f);
  const canon = html.match(/<link rel="canonical" href="([^"]+)">/)?.[1];
  if (url !== '/404.html') {
    if (!canon) errors.push(`${url}: no canonical`);
    else if (canon !== site.url + url) errors.push(`${url}: canonical points to ${canon}`);
  }
  const title = html.match(/<title>([^<]*)<\/title>/)?.[1];
  if (!title) errors.push(`${url}: no <title>`);
  else if (titles.has(title)) errors.push(`${url}: duplicate title with ${titles.get(title)}`);
  else titles.set(title, url);
  if (title && title.replace(/&amp;/g, '&').length > 65) warnings.push(`${url}: title is ${title.length} characters (Google shows about 60)`);
  const desc = html.match(/<meta name="description" content="([^"]*)">/)?.[1] || '';
  if (!desc) errors.push(`${url}: no meta description`);
  else if (desc.length > 165) warnings.push(`${url}: description is ${desc.length} characters (aim for 120-160)`);
  for (const m of html.matchAll(/(?:href|src)="(\/[^"]*)"/g)) {
    if (!exists(m[1])) errors.push(`${url}: broken internal link ${m[1]}`);
  }
  for (const m of html.matchAll(/\/\.netlify\/images\?url=([^&"]+)/g)) {
    const src = decodeURIComponent(m[1]);
    if (!exists(src)) errors.push(`${url}: resized image points to missing ${src}`);
  }
  for (const m of html.matchAll(/<img [^>]*>/g)) {
    if (/class="statcounter"/.test(m[0])) continue;
    if (!/ width="\d+"/.test(m[0])) warnings.push(`${url}: image without width/height ${m[0].match(/src="([^"]+)"/)?.[1] || ''}`);
  }
  const waiting = (html.match(/data-asin-missing="1"/g) || []).length;
  if (waiting) { picksWaiting += waiting; pagesWaiting.add(url); }
  for (const m of html.matchAll(/<a [^>]*href="https:\/\/www\.amazon\.[^"]+"[^>]*>/g)) {
    if (!/rel="[^"]*sponsored/.test(m[0])) errors.push(`${url}: Amazon link without rel="sponsored"`);
  }
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    try { JSON.parse(m[1]); } catch { errors.push(`${url}: invalid JSON-LD`); }
  }
  if (html.includes('"@type":"Article"')) {
    const text = (html.match(/<article class="prose">([\s\S]*?)<aside class="nl/)?.[1] || '').replace(/<[^>]+>/g, ' ');
    const words = text.split(/\s+/).filter(Boolean).length;
    if (words < 300) warnings.push(`${url}: only ${words} words`);
  }
}

if (!fs.existsSync(path.join(DIST, 'llms.txt'))) errors.push('llms.txt missing');
for (const f of fs.readdirSync(path.join(ROOT, 'content'), { withFileTypes: true })) {
  if (!f.isDirectory() || f.name === 'pages') continue;
  for (const md of fs.readdirSync(path.join(ROOT, 'content', f.name)).filter((x) => x.endsWith('.md'))) {
    if (!/^published:/m.test(fs.readFileSync(path.join(ROOT, 'content', f.name, md), 'utf8'))) warnings.push(`content/${f.name}/${md}: no published: date (the Updated date is used instead)`);
  }
}
if (site.logo && !fs.existsSync(path.join(DIST, site.logo))) errors.push(`logo ${site.logo} missing`);
console.log(`Checked ${files.length} pages.`);
if (picksWaiting) {
  const msg = `${picksWaiting} product pick(s) on ${pagesWaiting.size} page(s) need an Amazon ID (ASIN); their buttons stay hidden until then.`;
  if (site.amazonTag) warnings.push(msg); else console.log(`note: ${msg} Buttons also need amazonTag in src/data/site.json.`);
}

for (const w of warnings) console.log(`warning: ${w}`);
if (errors.length) {
  for (const e of errors) console.error(`ERROR: ${e}`);
  console.error(`${errors.length} error(s). Fix before publishing.`);
  process.exit(1);
}
console.log('No errors.');
