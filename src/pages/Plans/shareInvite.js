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

// 1080×1920 picture for stories: "Йдемо?", the poster, when and where.
// lines: { heading, invites, when, where }
export async function drawStory(plan, lines) {
  await Promise.all(['900 100px Onest', '700 40px Onest', '500 40px Onest', '60px Matemasie'].map(f => document.fonts.load(f, 'Йa').catch(() => {})))
  const poster = await loadImage(plan.event.image)
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  ctx.textBaseline = 'alphabetic'

  ctx.fillStyle = '#fc18f8'
  ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = '#0A0A0A'
  ctx.font = '60px Matemasie'
  ctx.fillText('VIEW', 80, 210)
  let size = 250
  do { ctx.font = `900 ${size}px Onest, sans-serif`; size -= 10 } while (ctx.measureText(lines.heading).width > W - 160)
  ctx.fillText(lines.heading, 72, 510)

  // Text first, so the poster can take whatever height is left.
  ctx.font = '900 68px Onest, sans-serif'
  const title = wrap(ctx, plan.event.title, W - 280, 3)
  const textHeight = 150 + title.length * 78 + 64 + (lines.where ? 56 : 0) + 40
  const box = { x: 80, y: 590, w: W - 160, h: 1070 }
  ctx.save()
  roundRect(ctx, box.x, box.y, box.w, box.h, 56)
  ctx.clip()
  ctx.fillStyle = '#0E0E10'
  ctx.fillRect(box.x, box.y, box.w, box.h)
  if (poster) {
    const ph = box.h - textHeight
    const scale = Math.max(box.w / poster.width, ph / poster.height)
    const sw = box.w / scale
    const sh = ph / scale
    ctx.drawImage(poster, (poster.width - sw) / 2, (poster.height - sh) / 2, sw, sh, box.x, box.y, box.w, ph)
  }
  ctx.restore()

  let y = box.y + box.h - textHeight + 90
  ctx.fillStyle = '#fc18f8'
  ctx.font = '700 42px Onest, sans-serif'
  ctx.fillText(wrap(ctx, lines.invites, W - 280, 1)[0], 140, y)
  y += 24
  ctx.fillStyle = '#F4F4F5'
  ctx.font = '900 68px Onest, sans-serif'
  for (const line of title) { y += 78; ctx.fillText(line, 140, y) }
  ctx.fillStyle = '#D4D4D8'
  ctx.font = '500 42px Onest, sans-serif'
  y += 70
  ctx.fillText(lines.when, 140, y)
  if (lines.where) ctx.fillText(wrap(ctx, lines.where, W - 280, 1)[0], 140, y + 56)
  return canvas
}

// Opens the share sheet with the picture (Instagram → Stories); in a desktop
// browser it's downloaded. The link can't be part of a picture — the caller
// copies it, to be added as a sticker.
export async function shareStory(plan, lines) {
  const canvas = await drawStory(plan, lines)
  if (isNative) {
    const data = canvas.toDataURL('image/png').split(',')[1]
    const { uri } = await Filesystem.writeFile({ path: `view-${plan.id}.png`, data, directory: Directory.Cache })
    await Share.share({ files: [uri] }).catch(() => {}) // dismissed
    return
  }
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
  const file = new File([blob], 'view.png', { type: 'image/png' })
  if (navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file] }).catch(() => {})
    return
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = 'view.png'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10000)
}
