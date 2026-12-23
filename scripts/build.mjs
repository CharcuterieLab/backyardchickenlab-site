// Backyard Chicken Lab static site builder.
// Content: content/<hub>/<slug>.md  ->  /<hub>/<slug>/
// Static pages: content/pages/<slug>.md  ->  /<slug>/
// No dependencies: Node 20+ only.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const site = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/site.json'), 'utf8'));
const hubs = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/hubs.json'), 'utf8'));
const BUILD_DATE = new Date().toISOString().slice(0, 10);

// ---------- helpers ----------
const esc = (s = '') => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const slugify = (s) => String(s).toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const abs = (p) => site.url + p;
// Amazon: links and buttons only render once site.amazonTag is set AND the product has a real ASIN.
const ASIN_RE = /^[A-Z0-9]{10}$/;
const amazonUrl = (asin) => (site.amazonTag && ASIN_RE.test(asin || '') ? `https://www.amazon.com/dp/${asin}?tag=${encodeURIComponent(site.amazonTag)}` : '');
const fmtDate = (d) => {
  if (!d) return '';
  const [y, m, day] = d.split('-').map(Number);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[m - 1]} ${day}, ${y}`;
};

function parseFile(file) {
  const raw = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  const m = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) throw new Error(`No frontmatter in ${file}`);
  const fm = {};
  for (const line of m[1].split('\n')) {
    const mm = line.match(/^([A-Za-z0-9_]+):\s*(.*)$/);
    if (!mm) continue;
    let v = mm[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    fm[mm[1]] = v;
  }
  return { fm, body: m[2].trim() };
}

// ---------- tiny markdown ----------
function inline(s) {
  let t = esc(s);
  t = t.replace(/`([^`]+)`/g, '<code>$1</code>');
  t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  t = t.replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
  t = t.replace(/\[([^\]]+)\]\(amazon:([^)\s]*)\)/g, (_, txt, asin) => {
    const u = amazonUrl(asin);
    return u ? `<a href="${u}" rel="sponsored nofollow noopener" target="_blank">${txt}</a>` : txt;
  });
  t = t.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, txt, url) => {
    const ext = /^https?:\/\//.test(url) && !url.startsWith(site.url);
    return `<a href="${url}"${ext ? ' rel="noopener" target="_blank"' : ''}>${txt}</a>`;
  });
  return t;
}

function markdown(src) {
  const lines = src.split('\n');
  const out = [];
  const headings = [];
  let para = [];
  const flush = () => { if (para.length) { out.push(`<p>${inline(para.join(' '))}</p>`); para = []; } };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) { flush(); continue; }
    const pk = line.match(/^::pick\s+(.*)$/);
    if (pk) {
      flush();
      const o = {};
      for (const part of pk[1].split(';')) {
        const k = part.indexOf('=');
        if (k > 0) o[part.slice(0, k).trim()] = part.slice(k + 1).trim();
      }
      const u = amazonUrl(o.asin);
      out.push(`<div class="pick"${ASIN_RE.test(o.asin || '') ? '' : ' data-asin-missing="1"'}>${o.badge ? `<span class="pick-badge">${esc(o.badge)}</span>` : ''}<div class="pick-main"><strong class="pick-name">${esc(o.name || '')}</strong>${o.for ? `<span class="pick-for">${inline(o.for)}</span>` : ''}</div>${u ? `<a class="btn btn-yolk pick-btn" href="${u}" rel="sponsored nofollow noopener" target="_blank">Check price on Amazon</a>` : ''}</div>`);
      continue;
    }
    const em = line.match(/^::embed\s+([a-z0-9-]+)\s*$/);
    if (em) {
      flush();
      const f = path.join(ROOT, 'src/embeds', em[1] + '.html');
      out.push(fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : `<!-- missing embed ${em[1]} -->`);
      continue;
    }
    const dg = line.match(/^::diagram\s+(.*)$/);
    if (dg) {
      flush();
      const o = {};
      for (const part of dg[1].split(';')) {
        const k = part.indexOf('=');
        if (k > 0) o[part.slice(0, k).trim()] = part.slice(k + 1).trim();
      }
      const src = o.src || '';
      const pin = `https://www.pinterest.com/pin/create/button/?url=%%PAGEURL%%&media=%%ABS:${src}%%&description=${encodeURIComponent(o.alt || '')}`;
      out.push(`<figure class="diagram"><a href="${esc(src)}" target="_blank" rel="noopener"><img src="${esc(src)}" alt="${esc(o.alt || '')}" width="1200" height="1500" loading="lazy"></a><figcaption><span>${inline(o.caption || '')}</span><span class="diagram-share"><a href="${esc(src)}" download>Download</a><a href="${pin}" target="_blank" rel="noopener">Save to Pinterest</a></span></figcaption></figure>`);
      continue;
    }
    const h = line.match(/^(#{2,4})\s+(.*)$/);
    if (h) {
      flush();
      const level = h[1].length;
      const text = h[2].trim();
      const id = slugify(text);
      if (level === 2) headings.push({ id, text });
      out.push(`<h${level} id="${id}">${inline(text)}</h${level}>`);
      continue;
    }
    if (/^\s*[-*]\s+/.test(line)) {
      flush();
      const items = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) { items.push(lines[i].replace(/^\s*[-*]\s+/, '')); i++; }
      i--;
      out.push(`<ul>${items.map((x) => `<li>${inline(x)}</li>`).join('')}</ul>`);
      continue;
    }
    if (/^\s*\d+\.\s+/.test(line)) {
      flush();
      const items = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) { items.push(lines[i].replace(/^\s*\d+\.\s+/, '')); i++; }
      i--;
      out.push(`<ol>${items.map((x) => `<li>${inline(x)}</li>`).join('')}</ol>`);
      continue;
    }
    if (/^>\s?/.test(line)) {
      flush();
      const q = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) { q.push(lines[i].replace(/^>\s?/, '')); i++; }
      i--;
      out.push(`<blockquote><p>${inline(q.join(' '))}</p></blockquote>`);
      continue;
    }
    if (line.trim().startsWith('|') && lines[i + 1] && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1])) {
      flush();
      const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      const head = cells(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) { rows.push(cells(lines[i])); i++; }
      i--;
      out.push(`<div class="table-wrap"><table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
      continue;
    }
    para.push(line.trim());
  }
  flush();
  return { html: out.join('\n'), headings };
}

// FAQ = the "## Questions" section: each "### question" followed by its answer paragraphs.
function extractFaqs(body) {
  const m = body.match(/^## (Questions|FAQ)[^\n]*\n([\s\S]*?)(?=^## |$(?![\s\S]))/m);
  if (!m) return [];
  const faqs = [];
  const parts = m[2].split(/^### /m).slice(1);
  for (const p of parts) {
    const [q, ...rest] = p.split('\n');
    const a = rest.join(' ').replace(/\s+/g, ' ').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\*\*?/g, '').trim();
    if (q.trim() && a) faqs.push({ q: q.trim(), a });
  }
  return faqs;
}

// ---------- images ----------
// Drop a file at public/images/<hub>/<slug>.(webp|jpg|png) and the page picks it up.
const IMG_EXT = ['webp', 'jpg', 'jpeg', 'png'];
function findImage(base) {
  for (const e of IMG_EXT) {
    if (fs.existsSync(path.join(ROOT, 'public/images', `${base}.${e}`))) return `/images/${base}.${e}`;
  }
  return '';
}
// Read width/height from the file header (WebP, PNG, JPEG) so pages reserve space and don't jump while loading.
const dimCache = new Map();
function imgSize(src) {
  if (dimCache.has(src)) return dimCache.get(src);
  let d = null;
  try {
    const b = fs.readFileSync(path.join(ROOT, 'public', src));
    if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
      const c = b.toString('ascii', 12, 16);
      if (c === 'VP8 ') d = [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
      else if (c === 'VP8L') { const n = b.readUInt32LE(21); d = [(n & 0x3fff) + 1, ((n >> 14) & 0x3fff) + 1]; }
      else if (c === 'VP8X') d = [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
    } else if (b.readUInt32BE(0) === 0x89504e47) d = [b.readUInt32BE(16), b.readUInt32BE(20)];
    else if (b[0] === 0xff && b[1] === 0xd8) {
      for (let i = 2; i < b.length - 9;) {
        if (b[i] !== 0xff) { i++; continue; }
        const m = b[i + 1];
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) { d = [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; break; }
        i += 2 + b.readUInt16BE(i + 2);
      }
    }
  } catch { d = null; }
  dimCache.set(src, d);
  return d;
}
// Netlify Image CDN resizes on the fly, so cards get small files without keeping extra copies in the repo.
// `npm run serve` answers these URLs with the original file.
const cdn = (src, w) => `/.netlify/images?url=${encodeURIComponent(src)}&amp;w=${w}`;
const CARD_SIZES = '(max-width: 640px) 100vw, 400px';
function img(src, { alt = '', sizes = '100vw', widths = [480, 800, 1200], eager = false, cls = '' } = {}) {
  const d = imgSize(src);
  const srcset = d ? [...widths.filter((w) => w < d[0]).map((w) => `${cdn(src, w)} ${w}w`), `${src} ${d[0]}w`].join(', ') : '';
  return `<img${cls ? ` class="${cls}"` : ''} src="${src}"${srcset ? ` srcset="${srcset}" sizes="${sizes}"` : ''} alt="${esc(alt)}"${d ? ` width="${d[0]}" height="${d[1]}"` : ''}${eager ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async">`;
}

// ---------- load content ----------
const pages = [];
for (const hub of hubs) {
  const dir = path.join(ROOT, 'content', hub.slug);
  if (!fs.existsSync(dir)) continue;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.md')).sort()) {
    const { fm, body } = parseFile(path.join(dir, f));
    if (fm.draft === 'true') continue;
    const slug = f.replace(/\.md$/, '');
    const folder = fm.folder || hub.slug; // e.g. state chicken laws live in the start hub
    pages.push({ hub, slug, url: `/${folder}/${slug}/`, fm, body, faqs: extractFaqs(body), image: findImage(`${hub.slug}/${slug}`) });
  }
}
const statics = [];
const sdir = path.join(ROOT, 'content/pages');
if (fs.existsSync(sdir)) {
  for (const f of fs.readdirSync(sdir).filter((x) => x.endsWith('.md'))) {
    const { fm, body } = parseFile(path.join(sdir, f));
    statics.push({ slug: f.replace(/\.md$/, ''), url: `/${f.replace(/\.md$/, '')}/`, fm, body });
  }
}
const byUrl = new Map(pages.map((p) => [p.url, p]));
// Every hub gets a landing page. Until a hub has an article it lists its planned guides,
// carries noindex and stays out of the sitemap.
const builtHubs = hubs;
const hasArticles = (h) => pages.some((p) => p.hub === h);
const NAV_ORDER = ['start', 'breeds', 'coops', 'chicks', 'feeding', 'eggs', 'health', 'best', 'tools', 'diy'];
const navHubs = NAV_ORDER.map((s) => builtHubs.find((h) => h.slug === s)).filter(Boolean);

// ---------- layout ----------
const LOGO = `<svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true"><rect x="1" y="1" width="32" height="32" rx="9" fill="#8F2D26"/><path d="M7 16 17 8l10 8M9.500 15v11h15V15" stroke="#F2B33D" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/><ellipse cx="17" cy="20.500" rx="3" ry="3.800" fill="#FCF9F5"/></svg>`;

function layout({ title, description, url, body, schema = [], current = '', ogType = 'website', image = '', noindex = false }) {
  const branded = `${title} | ${site.name}`;
  const fullTitle = url === '/' || branded.length > 60 || title.includes(site.name) ? title : branded;
  const nav = navHubs.map((h) => `<a href="/${h.slug}/"${current === h.slug ? ' aria-current="page"' : ''}>${esc(h.nav)}</a>`).join('');
  const ld = schema.map((s) => `<script type="application/ld+json">${JSON.stringify(s)}</script>`).join('\n');
  return `<!doctype html>
<html lang="${site.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(description)}">
${noindex ? '<meta name="robots" content="noindex">\n' : ''}<link rel="canonical" href="${abs(url)}">
<meta property="og:type" content="${ogType}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${abs(url)}">
<meta property="og:site_name" content="${esc(site.name)}">
${image ? `<meta property="og:image" content="${abs(image)}">\n<meta name="twitter:card" content="summary_large_image">` : '<meta name="twitter:card" content="summary">'}
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,700;12..96,800&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/site.css">
${ld}
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="site-header">
  <div class="wrap header-inner">
    <a class="logo" href="/">${LOGO}<span>BackyardChicken<b>Lab</b></span></a>
    <nav class="main-nav" aria-label="Main">${nav}</nav>
    <div class="header-actions">
      <a class="btn btn-barn" href="/newsletter/">Get ${esc(site.newsletterName)}</a>
    </div>
  </div>
</header>
<main id="main">
${body}
</main>
<footer class="site-footer">
  <div class="wrap footer-inner">
    <div>
      <a class="logo logo-small" href="/">${LOGO}<span>BackyardChicken<b>Lab</b></span></a>
      <p>${esc(site.tagline)} Researched, sourced, straight answers.</p>
    </div>
    <nav aria-label="Footer"><a href="/start/">Start Here</a><a href="/about/">About</a><a href="/how-we-choose/">How We Choose</a><a href="/newsletter/">Newsletter</a><a href="/disclosure/">Disclosure</a><a href="/privacy/">Privacy</a></nav>
    <p class="fine">${esc(site.amazonDisclosure)} &copy; ${BUILD_DATE.slice(0, 4)} ${esc(site.name)}.</p>
  </div>
</footer>
<script src="/assets/site.js" defer></script>
<!-- Default Statcounter code for Backyard Chicken Lab http://backyardchickenlab.com -->
<script type="text/javascript">
var sc_project=13381838;
var sc_invisible=1;
var sc_security="90dae689";
</script>
<script type="text/javascript" src="https://www.statcounter.com/counter/counter.js" async></script>
<noscript><div class="statcounter"><a title="Web Analytics Made Easy - Statcounter" href="https://statcounter.com/" target="_blank"><img class="statcounter" src="https://c.statcounter.com/13381838/0/90dae689/1/" alt="Web Analytics Made Easy - Statcounter" referrerPolicy="no-referrer-when-downgrade"></a></div></noscript>
<!-- End of Statcounter Code -->
</body>
</html>`;
}

// Who is behind the site: one Organization and one Person, referenced by @id from every page.
const ORG_ID = `${site.url}/#organization`;
const AUTHOR_ID = `${site.url}/about/#author`;
const orgSchema = () => ({
  '@context': 'https://schema.org', '@type': 'Organization', '@id': ORG_ID, name: site.name, url: site.url, description: site.description,
  ...(site.logo ? { logo: { '@type': 'ImageObject', url: abs(site.logo), width: 512, height: 512 } } : {}),
  founder: { '@id': AUTHOR_ID },
});
const personSchema = () => ({
  '@type': 'Person', '@id': AUTHOR_ID, name: site.author, url: abs('/about/'), description: site.authorBio,
  worksFor: { '@id': ORG_ID }, knowsAbout: ['Backyard chickens', 'Chicken coops', 'Poultry care', 'Egg production'],
});
const publisherRef = { '@type': 'Organization', '@id': ORG_ID, name: site.name, url: site.url, ...(site.logo ? { logo: abs(site.logo) } : {}) };

const crumbs = (items) => ({
  '@context': 'https://schema.org', '@type': 'BreadcrumbList',
  itemListElement: items.map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it.name, item: abs(it.url) })),
});
const faqSchema = (faqs) => ({
  '@context': 'https://schema.org', '@type': 'FAQPage',
  mainEntity: faqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
});
const crumbHtml = (items) => `<nav class="crumbs" aria-label="Breadcrumb">${items.map((it, i) => i < items.length - 1 ? `<a href="${it.url}">${esc(it.name)}</a>` : `<span aria-current="page">${esc(it.name)}</span>`).join(' <span aria-hidden="true">›</span> ')}</nav>`;

function newsletterBox(compact = false) {
  const form = site.newsletterFormAction
    ? `<form class="nl-form" action="${esc(site.newsletterFormAction)}" method="post" target="_blank"><label><span>Email address</span><input type="email" name="email" required placeholder="you@example.com"></label><button class="btn btn-yolk" type="submit">Send me the egg log</button></form>`
    : `<a class="btn btn-yolk" href="/newsletter/">Get the free printable egg log</a>`;
  return `<aside class="nl${compact ? ' nl-compact' : ''}" aria-label="Newsletter"><div><h2>${esc(site.newsletterName)}</h2><p>Seasonal flock care, one researched answer and one thing to do in the coop. Join and get the free printable egg log.</p></div>${form}</aside>`;
}

const pageTitle = (p) => p.fm.h1 || p.fm.title;
const card = (p) => `<a class="card${p.image ? ' has-img' : ''}" href="${p.url}" data-cluster="${esc(p.fm.cluster || '')}" data-search="${esc((pageTitle(p) + ' ' + (p.fm.description || '')).toLowerCase())}">${p.image ? img(p.image, { sizes: CARD_SIZES, widths: [400, 800] }) : ''}<strong>${esc(p.fm.card || pageTitle(p))}</strong><span>${esc(p.fm.description || '')}</span></a>`;

// ---------- article ----------
function renderArticle(p) {
  const { fm } = p;
  // `layout: tool`: the first ::embed moves up under the short answer, at full width.
  const toolLine = fm.layout === 'tool' ? (p.body.match(/^::embed .*$/m) || [''])[0] : '';
  const toolHtml = toolLine ? markdown(toolLine).html : '';
  const { html: rawHtml, headings } = markdown(toolLine ? p.body.replace(toolLine, '') : p.body);
  const html = rawHtml.replace(/%%PAGEURL%%/g, encodeURIComponent(abs(p.url))).replace(/%%ABS:([^%]+)%%/g, (m, u) => encodeURIComponent(abs(u)));
  const diagramImg = (p.body.match(/^::diagram\s+.*?src=([^;\s]+)/m) || [])[1] || '';
  const facts = (fm.facts || '').split('|').map((x) => x.split('=').map((s) => s.trim())).filter((x) => x.length === 2 && x[0]);
  const related = (fm.related || '').split(',').map((s) => s.trim()).filter(Boolean).map((u) => byUrl.get(u)).filter(Boolean);
  const siblings = pages.filter((q) => q !== p && q.hub === p.hub && q.fm.cluster === fm.cluster && !related.includes(q)).slice(0, 3);
  const others = pages.filter((q) => q !== p && q.hub === p.hub && !related.includes(q) && !siblings.includes(q)).slice(0, Math.max(0, 4 - siblings.length - related.length));
  const rel = [...related, ...siblings, ...others].slice(0, 6);
  const sources = (fm.sources || '').split(';').map((s) => s.split('|').map((x) => x.trim())).filter((x) => x[0]);
  const items = [{ name: 'Home', url: '/' }, { name: p.hub.name, url: `/${p.hub.slug}/` }, { name: fm.card || pageTitle(p), url: p.url }];
  const schema = [
    crumbs(items),
    {
      '@context': 'https://schema.org', '@type': 'Article', headline: pageTitle(p), description: fm.description,
      datePublished: fm.published || fm.updated, dateModified: fm.updated, mainEntityOfPage: abs(p.url),
      author: personSchema(),
      publisher: publisherRef,
    },
  ];
  if (toolHtml) schema.push({ '@context': 'https://schema.org', '@type': 'WebApplication', name: pageTitle(p), url: abs(p.url), description: fm.description, applicationCategory: 'LifestyleApplication', operatingSystem: 'Any', offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }, publisher: publisherRef });
  if (p.faqs.length) schema.push(faqSchema(p.faqs));
  const heroHtml = p.image ? `<figure class="hero-img">${img(p.image, { alt: fm.imageAlt || 'Illustration: ' + pageTitle(p), sizes: '(max-width: 900px) 100vw, 860px', eager: !toolHtml })}<figcaption>Illustration</figcaption></figure>` : '';
  const body = `
<div class="wrap article-head">
  ${crumbHtml(items)}
  <h1>${esc(pageTitle(p))}</h1>
  <p class="byline">By <a href="/about/">${esc(site.author)}</a> · ${fm.published && fm.published !== fm.updated ? `Published ${fmtDate(fm.published)} · ` : ''}Updated ${fmtDate(fm.updated)}${sources.length ? ' · Fact-checked against the sources listed below' : ''}</p>
  ${(fm.disclosure === 'yes' || /^::pick|\(amazon:/m.test(p.body)) ? `<p class="disclosure">Research-based picks, not hands-on tests: see <a href="/how-we-choose/">how we choose</a>. ${esc(site.amazonDisclosure)} <a href="/disclosure/">Disclosure</a>.</p>` : ''}
  ${fm.answer ? `<div class="answer"><strong>Short answer:</strong> ${inline(fm.answer)}</div>` : ''}
  ${toolHtml ? '' : heroHtml}
  ${facts.length ? `<dl class="facts">${facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : ''}
</div>
${toolHtml ? `<div class="wrap calc-wrap">${toolHtml}${heroHtml}</div>` : ''}
<div class="wrap article-grid">
  ${headings.length > 2 ? `<nav class="toc" aria-label="On this page"><strong>On this page</strong>${headings.map((h) => `<a href="#${h.id}">${esc(h.text)}</a>`).join('')}</nav>` : ''}
  <article class="prose">
    ${html}
    ${fm.labnote ? `<aside class="labnote"><strong>${esc(site.author)}\'s note</strong><p>${inline(fm.labnote)}</p></aside>` : ''}
    ${newsletterBox(true)}
    ${rel.length ? `<section class="related" aria-label="Related guides"><h2>Keep reading</h2><div class="cards">${rel.map(card).join('')}</div></section>` : ''}
    ${sources.length ? `<p class="sources"><strong>Sources:</strong> ${sources.map(([n, u]) => u ? `<a href="${esc(u)}" rel="noopener" target="_blank">${esc(n)}</a>` : esc(n)).join(' · ')}</p>` : ''}
  </article>
</div>`;
  if (p.image || diagramImg) schema[1].image = abs(p.image || diagramImg);
  return layout({ title: fm.title, description: fm.description, url: p.url, body, schema, current: p.hub.slug, ogType: 'article', image: p.image || diagramImg });
}

// ---------- hub ----------
function renderHub(hub) {
  const hp = pages.filter((p) => p.hub === hub);
  const clusters = hub.clusters.filter((c) => hp.some((p) => p.fm.cluster === c.id));
  const loose = hp.filter((p) => !hub.clusters.some((c) => c.id === p.fm.cluster));
  const url = `/${hub.slug}/`;
  const hubImg = findImage(`hubs/${hub.slug}`);
  const items = [{ name: 'Home', url: '/' }, { name: hub.name, url }];
  const schema = [crumbs(items), { '@context': 'https://schema.org', '@type': 'CollectionPage', name: hub.title, description: hub.description, url: abs(url) }];
  if (hub.faqs?.length) schema.push(faqSchema(hub.faqs));
  const body = `
<section class="wrap hub-head">
  ${crumbHtml(items)}
  <h1>${esc(hub.h1)}</h1>
  <p class="lead">${esc(hub.intro)}</p>
  ${hubImg ? `<figure class="hub-img">${img(hubImg, { alt: hub.imageAlt || 'Illustration: ' + hub.name, sizes: '(max-width: 1000px) 100vw, 960px', eager: true })}</figure>` : ''}
  ${hp.length ? `<div class="finder">
    <label class="search"><span class="sr">Search ${esc(hub.name)}</span><input type="search" placeholder="Search ${hp.length} ${esc(hub.name.toLowerCase())} guides" data-finder-input></label>
    ${clusters.length > 1 ? `<div class="chips" role="group" aria-label="Filter by topic"><button type="button" class="chip" aria-pressed="true" data-chip="">All</button>${clusters.map((c) => `<button type="button" class="chip" aria-pressed="false" data-chip="${c.id}">${esc(c.name)}</button>`).join('')}</div>` : ''}
  </div>` : ''}
</section>
${!hp.length && hub.planned?.length ? `<section class="wrap hub-body"><h2>Guides on the way</h2><p class="muted">We're researching and writing these now.</p><ul class="planned">${hub.planned.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></section>` : ''}
${hp.length ? `<section class="wrap hub-body" data-finder>
  ${clusters.map((c) => `<div class="cluster" data-cluster-group="${c.id}"><h2>${esc(c.name)}</h2><div class="cards">${hp.filter((p) => p.fm.cluster === c.id).map(card).join('')}</div></div>`).join('')}
  ${loose.length ? `<div class="cluster" data-cluster-group=""><h2>More guides</h2><div class="cards">${loose.map(card).join('')}</div></div>` : ''}
  <p class="empty" hidden data-finder-empty>No guides match that search yet.</p>
</section>` : ''}
${hub.faqs?.length ? `<section class="wrap hub-faq"><h2>Questions</h2>${hub.faqs.map((f) => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('')}${hub.sources?.length ? `<p class="sources"><strong>Sources:</strong> ${hub.sources.map((s) => `<a href="${esc(s.url)}" rel="noopener" target="_blank">${esc(s.name)}</a>`).join(' · ')}</p>` : ''}</section>` : ''}
<div class="wrap">${newsletterBox()}</div>`;
  return layout({ title: hub.title, description: hub.description, url, body, schema, current: hub.slug, image: hubImg, noindex: !hp.length });
}

// ---------- home ----------
function renderHome() {
  const latest = [...pages].sort((a, b) => (b.fm.updated || '').localeCompare(a.fm.updated || '')).slice(0, 6);
  const featured = ['/start/how-to-start-a-backyard-flock/', '/coops/chicken-coop-size/', '/feeding/what-to-feed-chickens/'].map((u) => byUrl.get(u)).filter(Boolean);
  const homeImg = findImage('home/hero');
  const schema = [{ '@context': 'https://schema.org', '@type': 'WebSite', '@id': `${site.url}/#website`, name: site.name, url: site.url, description: site.description, publisher: { '@id': ORG_ID } }, orgSchema()];
  const body = `
<section class="hero">
  <div class="wrap hero-inner">
    <div class="hero-copy">
      <p class="eyebrow">Researched chicken-keeping advice</p>
      <h1>${esc(site.tagline)}</h1>
      <p class="lead">Coop, breed, feed and health advice built from university extension guides and veterinary sources. We compare what they say so you get one straight answer.</p>
      <div class="hero-ctas"><a class="btn btn-yolk btn-lg" href="/start/">New to chickens? Start here</a><a class="btn btn-outline btn-lg" href="/coops/">Plan your coop</a></div>
    </div>
    <div class="hero-panel">
      <p class="panel-title">Before you buy chicks</p>
      <ul class="panel-list">
        <li><b>Check your local rules</b><span>City, county and HOA: hen limits, roosters, permits</span></li>
        <li><b>Size the coop for grown hens</b><span>Plan the space per adult bird, not per chick</span></li>
        <li><b>Plan for predators</b><span>Walls, roof, floor and latches</span></li>
        <li><b>Set up the brooder first</b><span>Warm and running before the chicks arrive</span></li>
      </ul>
      <a href="/start/">Start Here</a>
    </div>
  </div>
</section>
<section class="wrap section">
  <h2 class="section-title">Start with your question</h2>
  <div class="hub-grid">
    ${builtHubs.map((h) => `<a class="hub-card" href="/${h.slug}/">${findImage(`hubs/${h.slug}`) ? img(findImage(`hubs/${h.slug}`), { sizes: CARD_SIZES, widths: [400, 800] }) : ''}<strong>${esc(h.name)}</strong><span>${esc(h.intro)}</span></a>`).join('')}
  </div>
</section>
${featured.length ? `<section class="wrap section"><h2 class="section-title">Most useful right now</h2><div class="cards cards-3">${featured.map(card).join('')}</div></section>` : ''}
<section class="wrap section">
  <h2 class="section-title">The numbers to know first</h2>
  <div class="table-wrap"><table>
    <thead><tr><th>Question</th><th>Short answer</th><th>Source</th></tr></thead>
    <tbody>
      <tr><td><a href="/coops/">Coop space</a></td><td>At least 3 sq ft per bird with a run; 8 to 10 sq ft per bird without outdoor access</td><td><a href="https://extension.oregonstate.edu/catalog/pub/ec-1644-backyard-chicken-coop-design" rel="noopener" target="_blank">Oregon State Extension</a></td></tr>
      <tr><td><a href="/coops/">Nest boxes</a></td><td>One for about every four birds</td><td><a href="https://extension.oregonstate.edu/catalog/pub/ec-1644-backyard-chicken-coop-design" rel="noopener" target="_blank">Oregon State Extension</a></td></tr>
      <tr><td><a href="/feeding/">Feed per hen</a></td><td>Roughly a quarter pound a day</td><td><a href="https://www.aces.edu/blog/topics/farming/backyard-small-poultry-flock-management-series-feeding-the-laying-hen/" rel="noopener" target="_blank">Alabama Extension</a></td></tr>
      <tr><td><a href="/feeding/">When to start layer feed</a></td><td>At 18 to 20 weeks, or at the first egg if that comes sooner</td><td><a href="https://extension.oregonstate.edu/catalog/pnw-477-how-feed-your-laying-hens" rel="noopener" target="_blank">Oregon State Extension</a></td></tr>
      <tr><td><a href="/eggs/">First egg</a></td><td>Usually between 18 and 22 weeks, depending on breed</td><td><a href="https://extension.arizona.edu/publication/nine-common-reasons-your-hens-arent-laying" rel="noopener" target="_blank">University of Arizona Extension</a></td></tr>
      <tr><td><a href="/health/">Kids and chickens</a></td><td>Children under 5 shouldn't handle chicks or other poultry; everyone washes hands after</td><td><a href="https://www.cdc.gov/healthy-pets/about/backyard-poultry.html" rel="noopener" target="_blank">CDC</a></td></tr>
    </tbody>
  </table></div>
</section>
${latest.length ? `<section class="wrap section"><h2 class="section-title">Newest guides</h2><div class="cards cards-3">${latest.map(card).join('')}</div></section>` : ''}
<div class="wrap">${newsletterBox()}</div>`;
  return layout({ title: `${site.name}: ${site.tagline}`, description: site.description, url: '/', body: homeImg ? body.replace('<div class="hero-panel">', `<div class="hero-panel has-img">${img(homeImg, { cls: 'panel-img', alt: 'Illustration: a small backyard flock outside a wooden coop', sizes: '(max-width: 900px) 100vw, 520px', widths: [520, 800], eager: true })}`) : body, schema, image: homeImg });
}

function renderStatic(s) {
  const { html } = markdown(s.body);
  const items = [{ name: 'Home', url: '/' }, { name: s.fm.h1 || s.fm.title, url: s.url }];
  if (s.fm.layout === 'tool') {
    const faqs = extractFaqs(s.body);
    const schema = [crumbs(items), { '@context': 'https://schema.org', '@type': 'WebApplication', name: s.fm.h1 || s.fm.title, url: abs(s.url), description: s.fm.description, applicationCategory: 'LifestyleApplication', operatingSystem: 'Any', offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }, publisher: publisherRef }];
    if (faqs.length) schema.push(faqSchema(faqs));
    const tbody = `<div class="wrap article-head tool-head">${crumbHtml(items)}<h1>${esc(s.fm.h1 || s.fm.title)}</h1>${s.fm.lead ? `<p class="lead">${inline(s.fm.lead)}</p>` : ''}</div><div class="wrap tool-page">${html}</div><div class="wrap">${newsletterBox()}</div>`;
    return layout({ title: s.fm.title, description: s.fm.description, url: s.url, body: tbody, schema, image: s.fm.image || '' });
  }
  const body = `<div class="wrap article-head">${crumbHtml(items)}<h1>${esc(s.fm.h1 || s.fm.title)}</h1></div><div class="wrap narrow"><article class="prose">${html}${s.slug === 'newsletter' ? (site.newsletterFormAction ? newsletterBox() : '<p><strong>Sign-ups open soon.</strong> The form will appear here when the first issue is ready.</p>') : ''}</article></div>`;
  const extra = s.slug === 'about' ? [{ '@context': 'https://schema.org', '@type': 'ProfilePage', url: abs(s.url), mainEntity: personSchema() }, orgSchema()] : [];
  return layout({ title: s.fm.title, description: s.fm.description, url: s.url, body, schema: [crumbs(items), ...extra] });
}

// ---------- write ----------
function write(url, html) {
  const file = url === '/' ? path.join(DIST, 'index.html') : path.join(DIST, url, 'index.html');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, html);
}
function copyDir(from, to) {
  if (!fs.existsSync(from)) return;
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    const a = path.join(from, e.name), b = path.join(to, e.name);
    e.isDirectory() ? copyDir(a, b) : fs.copyFileSync(a, b);
  }
}

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });
copyDir(path.join(ROOT, 'public'), DIST);

write('/', renderHome());
for (const h of builtHubs) write(`/${h.slug}/`, renderHub(h));
for (const p of pages) write(p.url, renderArticle(p));
for (const s of statics) write(s.url, renderStatic(s));
fs.writeFileSync(path.join(DIST, '404.html'), layout({
  title: 'Page not found', description: 'That page flew the coop.', url: '/404.html',
  body: `<div class="wrap narrow article-head"><h1>That page flew the coop</h1><p class="lead">Try <a href="/start/">Start Here</a> or one of the sections below.</p></div><div class="wrap"><div class="hub-grid">${builtHubs.map((h) => `<a class="hub-card" href="/${h.slug}/"><strong>${esc(h.name)}</strong></a>`).join('')}</div></div>`,
}).replace('<link rel="canonical"', '<meta name="robots" content="noindex">\n<link rel="canonical"'));

const urls = ['/', ...builtHubs.filter(hasArticles).map((h) => `/${h.slug}/`), ...pages.map((p) => p.url), ...statics.map((s) => s.url)];
const lastmod = (u) => byUrl.get(u)?.fm.updated || BUILD_DATE;
fs.writeFileSync(path.join(DIST, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${abs(u)}</loc><lastmod>${lastmod(u)}</lastmod></url>`).join('\n')}\n</urlset>\n`);
fs.writeFileSync(path.join(DIST, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${site.url}/sitemap.xml\n`);

// llms.txt (llmstxt.org): a plain map of the site for AI assistants and answer engines.
const plain = (s = '') => s.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[*`]/g, '').replace(/\s+/g, ' ').trim();
const llms = [`# ${site.name}`, '', `> ${site.description}`, '',
  `Guides are written by ${site.author} from university extension, government and veterinary sources, which are listed at the end of each guide. Product picks are research-based, not hands-on tests.`, ''];
for (const h of builtHubs.filter(hasArticles)) {
  llms.push(`## ${h.name}`, '', `- [${h.h1}](${abs(`/${h.slug}/`)}): ${plain(h.intro)}`);
  for (const p of pages.filter((q) => q.hub === h)) llms.push(`- [${pageTitle(p)}](${abs(p.url)}): ${plain(p.fm.answer || p.fm.description)}`);
  llms.push('');
}
llms.push('## About', '', ...statics.map((s) => `- [${s.fm.h1 || s.fm.title}](${abs(s.url)}): ${plain(s.fm.description)}`), '');
fs.writeFileSync(path.join(DIST, 'llms.txt'), llms.join('\n'));

console.log(`Built ${1 + builtHubs.length + pages.length + statics.length} pages: ${pages.length} articles, ${builtHubs.length} hubs, ${statics.length} static pages + home.`);
