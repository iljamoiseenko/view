const fs = require('fs')
const path = require('path')

const APP_URL = process.env.APP_URL || 'https://viewtoday.site'
const DEFAULT_IMAGE = `${APP_URL}/favicon.png`

// dist/index.html is a static build artifact — read it once and reuse the
// string for every request instead of hitting the filesystem each time.
let cachedHtml = null
function loadIndexHtml(distPath) {
  if (!cachedHtml) cachedHtml = fs.readFileSync(path.join(distPath, 'index.html'), 'utf8')
  return cachedHtml
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

// Strips HTML/markdown-ish leftovers and collapses whitespace so a venue's
// free-text description reads cleanly as a one-line meta description.
function toPlainSummary(text, maxLen = 200) {
  const plain = String(text || '').replace(/\s+/g, ' ').trim()
  return plain.length > maxLen ? `${plain.slice(0, maxLen - 1)}…` : plain
}

// A stored photo/image can be an absolute URL (pasted in by an admin) or a
// relative one from our own /uploads — OG/Twitter image tags require an
// absolute URL either way.
function toAbsoluteUrl(url) {
  if (!url) return DEFAULT_IMAGE
  return /^https?:\/\//.test(url) ? url : `${APP_URL}${url.startsWith('/') ? '' : '/'}${url}`
}

// Swaps the page's default <title>/meta tags (see index.html) for real
// content — this is what makes a shared /place or /event link show the
// venue's actual name/photo in Telegram, Facebook, etc. Those bots don't
// execute JS, so this has to happen before the HTML leaves the server; a
// client-side-only fix (e.g. updating document.title in React) would not
// have worked for link previews, only for the browser tab/search indexing.
//
// `bodyHtml` goes inside <div id="root"> — the page's real content (heading,
// date, venue, description, links to related pages) as plain HTML, so a
// crawler gets it in the first pass instead of an empty div that only fills
// in once JS runs (Google renders JS in a separate, much later queue, and
// for a young site may never get to it for low-priority pages). React's
// createRoot().render() in src/main.jsx replaces it as soon as the app
// mounts, so real users only ever see it for the moment before that.
function renderPageHtml(distPath, { title, description, image, url, type = 'website', jsonLd, bodyHtml }) {
  const html = loadIndexHtml(distPath)
  const safeTitle = escapeHtml(title)
  const safeDesc = escapeHtml(toPlainSummary(description))
  const safeImage = escapeHtml(toAbsoluteUrl(image))
  const safeUrl = escapeHtml(url)

  let result = html
    .replace(/<title>.*?<\/title>/, `<title>${safeTitle}</title>`)
    .replace(/<meta name="description" content=".*?">/, `<meta name="description" content="${safeDesc}">`)
    .replace(/<link rel="canonical" href=".*?">/, `<link rel="canonical" href="${safeUrl}">`)
    .replace(/<meta property="og:type" content=".*?">/, `<meta property="og:type" content="${escapeHtml(type)}">`)
    .replace(/<meta property="og:title" content=".*?">/, `<meta property="og:title" content="${safeTitle}">`)
    .replace(/<meta property="og:description" content=".*?">/, `<meta property="og:description" content="${safeDesc}">`)
    .replace(/<meta property="og:image" content=".*?">/, `<meta property="og:image" content="${safeImage}">`)
    .replace(/<meta property="og:url" content=".*?">/, `<meta property="og:url" content="${safeUrl}">`)
    .replace(/<meta name="twitter:title" content=".*?">/, `<meta name="twitter:title" content="${safeTitle}">`)
    .replace(/<meta name="twitter:description" content=".*?">/, `<meta name="twitter:description" content="${safeDesc}">`)
    .replace(/<meta name="twitter:image" content=".*?">/, `<meta name="twitter:image" content="${safeImage}">`)

  // Structured data (schema.org) for Google rich results — a separate
  // <script> block, not a meta-tag swap, so it's inserted rather than
  // replaced. `</script` inside the JSON (e.g. a venue description
  // containing that literal text) would otherwise prematurely close the
  // tag, so it's escaped the same way a browser-embedded JSON blob needs.
  if (jsonLd) {
    const safeJson = JSON.stringify(jsonLd).replace(/</g, '\\u003c')
    result = result.replace('</head>', `<script type="application/ld+json">${safeJson}</script>\n  </head>`)
  }

  if (bodyHtml) {
    result = result.replace('<div id="root"></div>', () => `<div id="root">${SSR_STYLE}${bodyHtml}</div>`)
  }

  return result
}

// Just enough styling that the pre-rendered content reads as a plain, tidy
// page rather than raw markup during the instant before React takes over.
// Lives inside #root, so it disappears together with that content.
const SSR_STYLE = '<style>.ssr{max-width:760px;margin:0 auto;padding:88px 20px 48px;font:16px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#111}.ssr h1{font-size:28px;line-height:1.2;margin:0 0 12px}.ssr h2{font-size:19px;margin:28px 0 10px}.ssr a{color:inherit}.ssr p{margin:0 0 10px;white-space:pre-line}.ssr ul{padding-left:18px;margin:0}.ssr li{margin:4px 0}.ssr .meta{color:#555;margin-bottom:14px}</style>'

const MONTHS_GENITIVE = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня']

// '2026-12-13' -> '13 грудня 2026'
function formatDateUk(isoDate) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDate || ''))
  if (!m) return String(isoDate || '')
  return `${Number(m[3])} ${MONTHS_GENITIVE[Number(m[2]) - 1]} ${m[1]}`
}

function escapeXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

// `entries` is [{ path, lastmod?, changefreq?, priority? }] — lastmod is an
// ISO date string, the rest are the usual sitemap-protocol hints.
function buildSitemapXml(entries) {
  const urls = entries.map(e => [
    '  <url>',
    `    <loc>${escapeXml(APP_URL + e.path)}</loc>`,
    e.lastmod ? `    <lastmod>${escapeXml(e.lastmod)}</lastmod>` : '',
    e.changefreq ? `    <changefreq>${escapeXml(e.changefreq)}</changefreq>` : '',
    e.priority != null ? `    <priority>${e.priority}</priority>` : '',
    '  </url>',
  ].filter(Boolean).join('\n')).join('\n')

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`
}

module.exports = { APP_URL, DEFAULT_IMAGE, renderPageHtml, buildSitemapXml, toAbsoluteUrl, escapeHtml, toPlainSummary, formatDateUk }
