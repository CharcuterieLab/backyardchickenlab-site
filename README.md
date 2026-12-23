# BackyardChickenLab.com

Static site for backyardchickenlab.com. No dependencies: Node 20+ only. Netlify runs `npm run build && npm run check` and publishes `dist/`. Same engine as birdfeederslab.com.

## Add or edit a page

Each article is one Markdown file in `content/<hub>/<slug>.md` and builds to `/<hub>/<slug>/`.

```md
---
title: "SEO title (under ~60 characters)"
h1: "On-page heading"
card: "Short name for cards and breadcrumbs"
description: "Meta description, 120-160 characters."
cluster: sizing
published: 2026-12-14
updated: 2026-12-14
answer: "2-3 sentence short answer shown at the top."
facts: Label=Value | Label=Value
related: /coops/chicken-run-size/, /coops/nest-boxes/
sources: Name|https://url; Name|https://url
---
Body in Markdown. A "## Questions" section with "### question" headings
becomes the page FAQ and its FAQPage schema automatically.
```

- `cluster` is a cluster id from `src/data/hubs.json`. Hubs, FAQs, FAQ sources and planned guides live there too. Nav order is `NAV_ORDER` in `scripts/build.mjs`.
- Every hub has a landing page from day one. Until it has an article, it shows its `planned` list, carries `noindex` and stays out of the sitemap. All three change automatically with the first article.
- `draft: true` in the frontmatter keeps a page out of the build.
- State chicken laws: put them in `content/start/` with `folder: chicken-laws` so they build at `/chicken-laws/<state>/`.
- Product picks: `::pick name=...; badge=...; asin=TBD; for=...`. Tools: `::embed <name>` pulls in `src/embeds/<name>.html`. On a page with `layout: tool`, the first embed sits right under the short answer. Calculator styles are in `public/assets/tools.css`; raise the `?v=` number in each embed when you change it.
- Static pages (about, disclosure, privacy, newsletter, how we choose) are in `content/pages/`.
- Images: save to `public/images/<hub>/<slug>.webp` and the page uses it automatically. Hub banners: `public/images/hubs/<hub>.webp`; homepage: `public/images/home/hero.webp`. Alt text comes from `imageAlt:`. Width and height are read from the file, and cards and heroes get smaller copies through Netlify Image CDN (`/.netlify/images`), so upload one full-size image and nothing else.
- `llms.txt` (a site map for AI assistants) is generated on every build from hub intros and each guide's `answer`.
- Titles get " | Backyard Chicken Lab" only when that still fits in 60 characters.
- `published:` is the date a guide first went live; never change it. Bump `updated:` when you revise a guide. The byline shows both once they differ.
- Logo: `public/images/logo.png` (square PNG, 512×512) is the logo Google and AI search see in the Organization schema; `public/apple-touch-icon.png` is the phone home-screen icon. The header logo and favicon stay SVG.
- Site settings are in `src/data/site.json`, including `amazonTag` and the beehiiv `newsletterFormAction`.

## Check before publishing

```
npm run build
npm run check
npm run serve      # preview at http://localhost:4173
```

`check` fails on broken internal links, wrong canonicals, duplicate titles, missing descriptions or bad JSON-LD. It also warns about thin pages.

## Rules

1. Answer first. 2. Every fact traced to a named extension, government or vet source. 3. One original element per page. 4. Never claim hands-on testing or invent results, prices or quotes. 5. One owner page per keyword. 6. No Amazon links in ebooks, PDFs or printables. 7. One illustrated hero style; no AI pictures of real products.
