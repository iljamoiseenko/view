import { Share } from '@capacitor/share'
import { Filesystem, Directory } from '@capacitor/filesystem'
import { isNative, publicOrigin } from '../../native/platform'

export const planLink = plan => `${publicOrigin()}/p/${plan.id}`

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const field = document.createElement('textarea')
    field.value = text
    field.style.cssText = 'position:fixed;opacity:0'
    document.body.appendChild(field)
    field.select()
    const ok = document.execCommand('copy')
    field.remove()
    return ok
  }
}

// System share sheet with the link; where there's none, the link is copied.
// → 'shared' | 'copied' | 'dismissed' | 'failed'
export async function shareLink(plan, text) {
  const { value: canShare } = await Share.canShare().catch(() => ({ value: false }))
  if (!canShare) return (await copyText(planLink(plan))) ? 'copied' : 'failed'
  try {
    await Share.share({ text, url: planLink(plan) })
    return 'shared'
  } catch {
    return 'dismissed'
  }
}

const W = 1080
const H = 1920

function loadImage(src) {
  return new Promise(resolve => {
    if (!src) return resolve(null)
    const img = new Image()
    img.crossOrigin = 'anonymous' // otherwise the canvas can't be exported
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    // A separate address, so a copy cached without CORS headers isn't reused.
    img.src = src.includes('?') ? src : `${src}?card=1`
  })
}

function wrap(ctx, text, width, maxLines) {
  const lines = []
  let line = ''
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word
    if (line && ctx.measureText(next).width > width) { lines.push(line); line = word } else line = next
  }
  lines.push(line)
  if (lines.length > maxLines) {
    lines.length = maxLines
    lines[maxLines - 1] += '…'
  }
  return lines
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

// The part of a story Instagram doesn't cover with its own buttons is roughly
// y 250–1650. The bottom of it stays empty for the link sticker.
const TEXT_BOTTOM = 1450
export const STICKER_SPOT = { top: 1500 / H, height: 140 / H }

function cover(ctx, img, x, y, w, h) {
  const scale = Math.max(w / img.width, h / img.height)
  ctx.drawImage(img, x + (w - img.width * scale) / 2, y + (h - img.height * scale) / 2, img.width * scale, img.height * scale)
}

// 1080×1920 picture for stories: "Йдемо?", the whole poster, when and where.
// lines: { heading, invites, when, where }
export async function drawStory(plan, lines) {
  await Promise.all(['900 100px Onest', '700 40px Onest', '500 40px Onest', '60px Matemasie'].map(f => document.fonts.load(f, 'Йa').catch(() => {})))
  const poster = await loadImage(plan.event.image)
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  ctx.textAlign = 'center'
  ctx.imageSmoothingQuality = 'high'
  const mid = W / 2
  const width = W - 160
  const line = (text, font, size, y) => {
    let px = size
    do { ctx.font = `${font} ${px}px Onest, sans-serif`; px -= 2 } while (px > size * 0.7 && ctx.measureText(text).width > width)
    ctx.fillText(wrap(ctx, text, width, 1)[0], mid, y)
  }

  ctx.fillStyle = '#fc18f8'
  ctx.fillRect(0, 0, W, H)
  if (poster) {
    // Blurred copy as the background. Safari's canvas has no blur filter:
    // shrinking the picture and stretching it back, in steps, does the same.
    let small = poster
    for (const w of [360, 120, 40, 20, 40, 80, 160, 320, 640]) {
      const step = document.createElement('canvas')
      step.width = w
      step.height = Math.round(w * H / W)
      const c = step.getContext('2d')
      c.imageSmoothingQuality = 'high'
      cover(c, small, 0, 0, step.width, step.height)
      small = step
    }
    ctx.drawImage(small, 0, 0, W, H)
    ctx.fillStyle = 'rgba(10, 10, 12, 0.6)'
    ctx.fillRect(0, 0, W, H)
  }

  ctx.fillStyle = '#FFFFFF'
  ctx.font = '56px Matemasie'
  ctx.fillText('VIEW', mid, 290)
  line(lines.heading, 900, 150, 450)
  line(lines.invites, 700, 44, 520)

  // Text from the bottom up, the poster takes the height that's left.
  // Without a poster the title is larger and the text moves up to the middle.
  const [size, step, maxLines] = poster ? [52, 62, 2] : [92, 106, 4]
  let y = poster ? TEXT_BOTTOM : TEXT_BOTTOM - 260
  if (lines.where) { line(lines.where, 500, 44, y); y -= 62 }
  line(lines.when, 700, 46, y)
  y -= poster ? 66 : 100
  ctx.font = `900 ${size}px Onest, sans-serif`
  const title = wrap(ctx, plan.event.title, width, maxLines)
  for (const text of [...title].reverse()) { ctx.fillText(text, mid, y); y -= step }

  if (poster) {
    const top = 566
    const space = y - top
    const scale = Math.min(width / poster.width, space / poster.height)
    const w = poster.width * scale
    const h = poster.height * scale
    ctx.save()
    roundRect(ctx, mid - w / 2, top + (space - h) / 2, w, h, 36)
    ctx.clip()
    ctx.drawImage(poster, mid - w / 2, top + (space - h) / 2, w, h)
    ctx.restore()
  }
  return canvas
}

// Opens the share sheet with the drawn picture (Instagram → Stories); in a
// desktop browser it's downloaded. A picture can't carry a link: the caller
// copies it, to be added as a sticker.
export async function shareStory(plan, canvas) {
  if (isNative) {
    const data = canvas.toDataURL('image/jpeg', 0.93).split(',')[1]
    const { uri } = await Filesystem.writeFile({ path: `view-${plan.id}.jpg`, data, directory: Directory.Cache })
    await Share.share({ files: [uri] }).catch(() => {}) // dismissed
    return
  }
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.93))
  const file = new File([blob], 'view.jpg', { type: 'image/jpeg' })
  if (navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file] }).catch(() => {})
    return
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = 'view.jpg'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10000)
}
