import { api, getToken } from '../api/client'

const SIZE = 600

// The middle square of the photo, small: that's all a round avatar shows.
async function toSquare(file) {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const side = Math.min(img.naturalWidth, img.naturalHeight)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = Math.min(SIZE, side)
    canvas.getContext('2d').drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, canvas.width, canvas.height)
    return await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.88)) || file
  } catch {
    return file // the server re-encodes anyway
  } finally {
    URL.revokeObjectURL(url)
  }
}

// Uploads the photo and makes it the user's avatar → its URL.
export async function uploadAvatar(userId, file) {
  const form = new FormData()
  form.append('image', await toSquare(file), 'avatar.jpg')
  const res = await fetch('/api/upload?avatar=1', { method: 'POST', headers: { Authorization: `Bearer ${getToken()}` }, body: form })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data.url) throw new Error(data.error || `HTTP ${res.status}`)
  return (await api.put(`/users/${userId}`, { avatarUrl: data.url })).avatarUrl
}
