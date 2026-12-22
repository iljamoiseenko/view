const { kyivDateString } = require('./kyivDate')

// Reads one public Instagram post from its link: caption, full-size image and
// author, via the post's public embed page (instagram.com/p/<code>/embed/
// captioned/ — what sites use to embed a post). The post page itself only
// exposes Open Graph preview tags: no caption, and og:image is a 640×640
// square crop. The embed page is undocumented HTML, so if Instagram changes
// it, fetchPost() fails loudly instead of returning half-filled data.

const BROWSER_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15'

function decodeEntities(s) {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, x) => String.fromCodePoint(parseInt(x, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&quot;/g, '"').replace(/&#039;|&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
}

// /p/CODE/, /reel/CODE/, /tv/CODE/, or the same under /<username>/... Accepts
// the link inside other text (the share sheet often adds some), http, any
// instagram.com subdomain (m., www.) and instagr.am.
function findInstagramUrl(text) {
  const m = /(?<![\w.\/-])(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:instagram\.com|instagr\.am)\/[^\s<>"']*/i.exec(String(text || ''))
  if (!m) return null
  try { return new URL(/^https?:/i.test(m[0]) ? m[0] : `https://${m[0]}`) } catch { return null }
}

function shortcodeFromUrl(url) {
  const parsed = findInstagramUrl(url)
  if (!parsed || parsed.pathname.startsWith('/share/')) return null
  const m = /\/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/.exec(parsed.pathname)
  return m ? m[1] : null
}

// Share-sheet links (instagram.com/share/p/XYZ/, /share/reel/XYZ/, /share/XYZ/)
// carry a share token, not the post's code — Instagram redirects them to the
// real /p/CODE/ link, so follow that.
async function resolveShortcode(text) {
  const parsed = findInstagramUrl(text)
  if (!parsed) return null
  if (!parsed.pathname.startsWith('/share/')) return shortcodeFromUrl(parsed.href)
  try {
    const res = await fetch(`https://www.instagram.com${parsed.pathname}`, { headers: { 'User-Agent': BROWSER_UA }, redirect: 'follow' })
    const code = shortcodeFromUrl(res.url)
    if (code) return code
    const html = await res.text()
    const canonical = /<link[^>]+rel="canonical"[^>]+href="([^"]+)"/.exec(html) || /property="og:url"[^>]+content="([^"]+)"/.exec(html)
    return canonical ? shortcodeFromUrl(decodeEntities(canonical[1])) : null
  } catch { return null }
}

async function fetchPost(url) {
  const code = await resolveShortcode(url)
  if (!code) throw Object.assign(new Error('Not an Instagram post link'), { code: 'BAD_URL' })

  const res = await fetch(`https://www.instagram.com/p/${code}/embed/captioned/`, { headers: { 'User-Agent': BROWSER_UA } })
  if (!res.ok) throw Object.assign(new Error(`Instagram returned ${res.status}`), { code: 'FETCH_FAILED' })
  const html = await res.text()

  // <div class="Caption"><a class="CaptionUsername" …>user</a><br /><br />TEXT
  // then either <div class="CaptionComments"> or, on a post with no
  // comments, just </div> — the caption has no divs of its own, so it ends
  // at whichever of those comes first.
  const capStart = html.indexOf('class="Caption"')
  let username = null
  let caption = ''
  if (capStart !== -1) {
    const capEnd = Math.min(...['<div', '</div>'].map(tag => html.indexOf(tag, capStart)).filter(i => i !== -1))
    const block = html.slice(capStart, capEnd)
    username = (/class="CaptionUsername"[^>]*>([^<]+)<\/a>/.exec(block) || [])[1] || null
    const textHtml = block.replace(/^[^>]*>/, '').replace(/<a class="CaptionUsername"[\s\S]*?<\/a>/, '')
    caption = decodeEntities(textHtml.replace(/<br\s*\/?>/g, '\n').replace(/<[^>]+>/g, '')).trim()
  }

  // The image's srcset lists the original and every downscaled copy — the
  // 1080px one is plenty (it's resized to ≤1600px on save anyway) and
  // several times smaller to download than the original. The same list also
  // has square crops of a non-square post (stp=c0.136.1136.1136a_…): never
  // those, they cut the poster's top and bottom off.
  let imageUrl = null
  const imgTag = (/<img[^>]*class="EmbeddedMediaImage"[^>]*>/.exec(html) || [])[0]
  if (imgTag) {
    const srcset = (/srcset="([^"]+)"/.exec(imgTag) || [])[1]
    const isCrop = u => /[?&]stp=c\d/.test(u)
    const candidates = srcset
      ? decodeEntities(srcset).split(',').map(s => s.trim().split(/\s+/)).map(([u, w]) => ({ u, w: parseInt(w, 10) || 0 })).filter(c => !isCrop(c.u))
      : []
    const best = candidates.filter(c => c.w >= 1080).sort((a, b) => a.w - b.w)[0]
      || candidates.sort((a, b) => b.w - a.w)[0]
    imageUrl = best ? best.u : decodeEntities((/src="([^"]+)"/.exec(imgTag) || [])[1] || '') || null
  }

  if (!caption && !imageUrl) {
    throw Object.assign(new Error('No caption or image found (private account, or Instagram changed its page)'), { code: 'NOTHING_FOUND' })
  }
  return { username, caption, imageUrl }
}

// ── Best-guess event fields from the caption — no AI, plain patterns. ──────
// Every result only prefills the form; the admin checks it before publishing.

const MONTHS = {
  січня: 1, січень: 1, лютого: 2, лютий: 2, березня: 3, березень: 3, квітня: 4, квітень: 4,
  травня: 5, травень: 5, червня: 6, червень: 6, липня: 7, липень: 7, серпня: 8, серпень: 8,
  вересня: 9, вересень: 9, жовтня: 10, жовтень: 10, листопада: 11, листопад: 11, грудня: 12, грудень: 12,
  января: 1, февраля: 2, марта: 3, апреля: 4, мая: 5, июня: 6, июля: 7, августа: 8,
  сентября: 9, октября: 10, ноября: 11, декабря: 12,
}

const pad = n => String(n).padStart(2, '0')

// No year in the text: this year, unless that date is more than ~half a
// year behind — a December post announcing "5 січня" means next January,
// but one about "4 грудня" read on the 8th is an event that already
// happened, and should show up as such rather than jump to next year.
function resolveDate(day, month, year) {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  if (year) {
    const y = year < 100 ? 2000 + year : year
    return `${y}-${pad(month)}-${pad(day)}`
  }
  const today = kyivDateString()
  const thisYear = Number(today.slice(0, 4))
  const candidate = `${thisYear}-${pad(month)}-${pad(day)}`
  const daysBehind = (Date.parse(today) - Date.parse(candidate)) / 86400000
  return daysBehind > 180 ? `${thisYear + 1}-${pad(month)}-${pad(day)}` : candidate
}

function guessDate(text) {
  const found = []
  const monthWords = Object.keys(MONTHS).join('|')
  const named = new RegExp(`(\\d{1,2})\\s+(${monthWords})(?:\\s+(\\d{4}))?`, 'gi')
  for (const m of text.matchAll(named)) found.push({ at: m.index, date: resolveDate(Number(m[1]), MONTHS[m[2].toLowerCase()], m[3] ? Number(m[3]) : null) })
  // 11.12 / 11/12 / 11.12.2026 — but not a time like 19.00 (month 0 is rejected)
  for (const m of text.matchAll(/(?<![\d:.])(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?(?![\d:])/g)) {
    found.push({ at: m.index, date: resolveDate(Number(m[1]), Number(m[2]), m[3] ? Number(m[3]) : null) })
  }
  return found.filter(f => f.date).sort((a, b) => a.at - b.at)[0]?.date || null
}

function guessTimes(text) {
  // "18:00–23:00" / "18:00 - 23:00" -> start and end
  const range = /\b([01]?\d|2[0-3])[:.]([0-5]\d)\s*[-–—]\s*([01]?\d|2[0-3])[:.]([0-5]\d)\b/.exec(text)
  if (range) return { time: `${pad(range[1])}:${range[2]}`, endTime: `${pad(range[3])}:${range[4]}` }
  // Prefer a colon time; a dotted one only right after a time word, since
  // "11.12" on its own is far more likely a date than 11:12.
  const colon = /\b([01]?\d|2[0-3]):([0-5]\d)\b/.exec(text)
  if (colon) return { time: `${pad(colon[1])}:${colon[2]}`, endTime: null }
  const dotted = /(?:\bо|\bз|початок|старт|начало|\bв|\bat)\s*(?:о\s*)?([01]?\d|2[0-3])\.([0-5]\d)\b/i.exec(text)
  if (dotted) return { time: `${pad(dotted[1])}:${dotted[2]}`, endTime: null }
  return { time: null, endTime: null }
}

function guessPrice(text) {
  const donation = /донат|donation/i.test(text)
  if (donation) {
    const amount = /(?:донат|donation)[^\d\n]{0,20}(\d[\d\s]{0,6})\s*(?:грн|₴|uah)?/i.exec(text)
    return { isDonation: true, donationMinAmount: amount ? Number(amount[1].replace(/\s/g, '')) : null, price: 0 }
  }
  if (/вхід\s*[-–—:]?\s*(вільний|безкоштовн|free)|безкоштовн|free entry|вход свободный|бесплатн/i.test(text)) {
    return { isDonation: false, donationMinAmount: null, price: 0 }
  }
  const price = /(\d[\d\s]{0,6})\s*(?:грн|₴|uah)/i.exec(text)
  return { isDonation: false, donationMinAmount: null, price: price ? Number(price[1].replace(/\s/g, '')) : null }
}

// First match wins, so more specific kinds come before broad ones
// (a lecture that mentions parties is still a lecture).
const TYPE_RULES = [
  [/лекці|лекци|lecture|дискусі|дискусси|презентаці|розмова/i, 'cultural_event'],
  [/квіз|квиз|quiz/i, 'quiz'],
  [/стендап|stand-?up/i, 'standup'],
  [/вистав[аиуіо]?(?![а-яіїєґ])|спектакл|театральн|theat(er|re) (show|play)/i, 'theater_show'],
  [/майстер-?клас|мастер-?класс|workshop/i, 'master_class'],
  [/кінопоказ|кіновечір|кино|фільм|movie/i, 'movie_night'],
  [/джаз|jazz/i, 'jazz'],
  [/\bdj\b|діджей|диджей/i, 'dj'],
  [/дегустаці|дегустаци|винн/i, 'wine'],
  [/настільн|настольн|board game/i, 'board_games'],
  [/ярмар|маркет|market/i, 'market'],
  [/концерт|наживо|live|гурт/i, 'live_music'],
  [/вечірк|вечеринк|party/i, 'theme_night'],
]

function guessType(text) {
  return (TYPE_RULES.find(([re]) => re.test(text)) || [null, 'other'])[1]
}

const stripSymbols = s => s.replace(/[\p{Extended_Pictographic}️‍]/gu, '').trim()

// The longest «quoted» phrase is usually the event's own name (a lecture or
// show title); otherwise the head of the first line, cut at its first dash
// or full stop ("B-sides - це про музику…" -> "B-sides").
function guessTitle(text) {
  const quoted = [...text.matchAll(/«([^»]{6,120})»/g)].map(m => m[1]).sort((a, b) => b.length - a.length)[0]
  if (quoted) return `«${quoted}»`
  const firstLine = stripSymbols((text.split('\n').find(l => stripSymbols(l)) || ''))
  const head = firstLine.split(/\s[-–—]\s|\.\s|:\s/)[0].trim()
  return (head.length >= 3 ? head : firstLine).slice(0, 100)
}

function guessRegistrationUrl(text) {
  const m = /https?:\/\/[^\s)]+/i.exec(text)
  return m && !/instagram\.com/i.test(m[0]) ? m[0] : null
}

function guessEventFields(caption) {
  const text = caption || ''
  return {
    title: guessTitle(text),
    date: guessDate(text),
    ...guessTimes(text),
    ...guessPrice(text),
    type: guessType(text),
    registrationUrl: guessRegistrationUrl(text),
  }
}

module.exports = { fetchPost, guessEventFields, shortcodeFromUrl }
