import { useEffect, useRef, useState } from 'react'
import { EVENT_TYPES } from '../../data/initialData'
import './TelegramAdminApp.css'

const TODAY = new Date().toISOString().slice(0, 10)

const EMPTY_FORM = {
  title: '', date: TODAY, time: '19:00', endDate: '', endTime: '',
  price: '', isDonation: false, donationMinAmount: '', registrationUrl: '',
  type: 'other', description: '',
}

// Only ever reached with a real signed initData string when opened for real
// inside Telegram. The ?dev_init_data= override exists purely so this page
// can be built/tested from an ordinary browser tab (no Telegram client
// available here) — server/telegramWebApp.js verifies the signature either
// way, so a fabricated one is simply rejected with 401, same as any other
// tampering attempt.
function getInitData() {
  if (window.Telegram?.WebApp?.initData) return window.Telegram.WebApp.initData
  if (import.meta.env.DEV) {
    const fromQuery = new URLSearchParams(window.location.search).get('dev_init_data')
    if (fromQuery) return fromQuery
  }
  return ''
}

async function callApi(path, options = {}) {
  const res = await fetch(`/api/adminbot${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'X-Telegram-Init-Data': getInitData(),
      ...options.headers,
    },
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
  return data
}

// Separate from callApi() because a file upload must NOT send a JSON
// Content-Type — the browser sets its own multipart boundary header.
async function uploadImageFile(file) {
  const form = new FormData()
  form.append('image', file)
  const res = await fetch('/api/adminbot/upload', {
    method: 'POST',
    headers: { 'X-Telegram-Init-Data': getInitData() },
    body: form,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
  return data
}

export default function TelegramAdminApp() {
  const tgRef = useRef(null)
  const fileInputRef = useRef(null)
  const [ready, setReady] = useState(false)
  const [places, setPlaces] = useState([])
  const [placesError, setPlacesError] = useState(null)
  const [placeId, setPlaceId] = useState('')
  const [placeQuery, setPlaceQuery] = useState('')
  const [form, setForm] = useState(EMPTY_FORM)
  const [imageUrl, setImageUrl] = useState('')
  const [igLink, setIgLink] = useState('')
  const [igBusy, setIgBusy] = useState(false)
  const [igError, setIgError] = useState(null)
  const [igNote, setIgNote] = useState(null)
  const [imageBusy, setImageBusy] = useState(false)
  const [imageError, setImageError] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState(null)
  const [done, setDone] = useState(false)

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  async function handleFileChange(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setImageBusy(true)
    setImageError(null)
    try {
      const { url } = await uploadImageFile(file)
      setImageUrl(url)
    } catch (err) {
      setImageError(err.message)
    } finally {
      setImageBusy(false)
    }
  }

  // Fills the whole form from one Instagram post link: photo, caption as the
  // description, the venue (when the author's profile is saved on one of our
  // venues) and best-guess title/date/time/price/type parsed from the
  // caption. Anything the caption doesn't say keeps its current value.
  async function handleFetchInstagramPost() {
    if (!igLink.trim() || igBusy) return
    setIgBusy(true)
    setIgError(null)
    setIgNote(null)
    try {
      const post = await callApi('/fetch-instagram-post', { method: 'POST', body: JSON.stringify({ url: igLink.trim() }) })
      const f = post.fields || {}
      setForm(prev => ({
        ...prev,
        title: f.title || prev.title,
        date: f.date || prev.date,
        time: f.time || prev.time,
        endTime: f.endTime || '',
        type: f.type || prev.type,
        isDonation: !!f.isDonation,
        donationMinAmount: f.donationMinAmount ? String(f.donationMinAmount) : '',
        price: !f.isDonation && f.price != null ? String(f.price) : '',
        registrationUrl: f.registrationUrl || '',
        description: post.description || prev.description,
      }))
      if (post.image) setImageUrl(post.image)
      if (post.venue) setPlaceId(post.venue.id)
      const from = post.username ? `з поста @${post.username}` : 'з поста'
      setIgNote(post.venue
        ? `Заповнено ${from}. Перевірте поля перед публікацією.`
        : `Заповнено ${from}. Заклад не знайдено автоматично — оберіть його нижче.`)
      setIgLink('')
      tgRef.current?.HapticFeedback?.notificationOccurred('success')
    } catch (err) {
      setIgError(err.message)
      tgRef.current?.HapticFeedback?.notificationOccurred('error')
    } finally {
      setIgBusy(false)
    }
  }

  // The Telegram SDK must be loaded before anything else runs (it defines
  // window.Telegram.WebApp) — this page is the only one in the app that
  // needs it, so it's loaded here rather than globally in index.html.
  useEffect(() => {
    const script = document.createElement('script')
    script.src = 'https://telegram.org/js/telegram-web-app.js'
    script.onload = () => {
      const tg = window.Telegram?.WebApp
      tgRef.current = tg || null
      tg?.ready()
      tg?.expand()
      applyTheme(tg)
      setReady(true)
    }
    script.onerror = () => setReady(true) // still usable via ?dev_init_data in dev
    document.body.appendChild(script)
    return () => { document.body.removeChild(script) }
  }, [])

  useEffect(() => {
    if (!ready) return
    callApi('/places').then(setPlaces).catch(err => setPlacesError(err.message))
  }, [ready])

  // Telegram's own bottom button, not an in-page one — feels native and
  // matches the chat theme automatically. Falls back to a plain button
  // (rendered in JSX below) when there's no Telegram SDK at all, e.g. while
  // testing this page in an ordinary browser tab.
  useEffect(() => {
    const tg = tgRef.current
    if (!tg?.MainButton) return
    const canSubmit = !!(placeId && form.title.trim() && form.date && form.time) && !submitting
    tg.MainButton.setText(submitting ? 'Публікуємо…' : '✅ Опублікувати')
    tg.MainButton.setParams({ is_active: canSubmit, is_visible: !done })
    const onClick = () => handleSubmit()
    tg.MainButton.onClick(onClick)
    return () => tg.MainButton.offClick(onClick)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placeId, form, submitting, done])

  const filteredPlaces = placeQuery.trim()
    ? places.filter(p => p.name.toLowerCase().includes(placeQuery.trim().toLowerCase()))
    : places
  const selectedPlace = places.find(p => p.id === placeId)

  async function handleSubmit() {
    if (!placeId || !form.title.trim() || !form.date || !form.time || submitting) return
    setSubmitting(true)
    setSubmitError(null)
    try {
      await callApi('/events', {
        method: 'POST',
        body: JSON.stringify({
          placeId,
          title: form.title.trim(),
          description: form.description.trim(),
          date: form.date,
          time: form.time,
          endDate: form.endDate || null,
          endTime: form.endTime || null,
          type: form.type,
          price: !form.isDonation && form.price ? Number(form.price) : 0,
          isDonation: form.isDonation,
          donationMinAmount: form.isDonation && form.donationMinAmount ? Number(form.donationMinAmount) : null,
          registrationUrl: form.registrationUrl.trim() || null,
          image: imageUrl || null,
        }),
      })
      tgRef.current?.HapticFeedback?.notificationOccurred('success')
      setDone(true)
      setTimeout(() => tgRef.current?.close(), 1200)
    } catch (err) {
      tgRef.current?.HapticFeedback?.notificationOccurred('error')
      setSubmitError(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  if (!ready) return <div className="tga-loading">Завантаження…</div>

  if (done) {
    return (
      <div className="tga-page tga-page--done">
        <div className="tga-done-icon">✅</div>
        <div className="tga-done-text">Опубліковано!</div>
      </div>
    )
  }

  return (
    <div className="tga-page">
      <h1 className="tga-title">Новий івент</h1>

      <div className="tga-field tga-ig-box">
        <label className="tga-label">Заповнити з Instagram</label>
        <div className="tga-ig-link-row">
          <input
            className="tga-input"
            inputMode="url"
            placeholder="Вставте посилання на пост…"
            value={igLink}
            onChange={e => setIgLink(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') handleFetchInstagramPost() }}
          />
          <button type="button" className="tga-image-btn" onClick={handleFetchInstagramPost} disabled={igBusy || !igLink.trim()}>
            {igBusy ? 'Читаю…' : 'Заповнити'}
          </button>
        </div>
        {igError && <div className="tga-error">{igError}</div>}
        {igNote && <div className="tga-note">{igNote}</div>}
      </div>

      <div className="tga-field">
        <label className="tga-label">Заклад</label>
        {!placeId ? (
          <>
            <input
              className="tga-input"
              placeholder="Пошук закладу…"
              value={placeQuery}
              onChange={e => setPlaceQuery(e.target.value)}
            />
            {placesError && <div className="tga-error">{placesError}</div>}
            <div className="tga-place-list">
              {filteredPlaces.slice(0, 50).map(p => (
                <button key={p.id} type="button" className="tga-place-row" onClick={() => { setPlaceId(p.id); setPlaceQuery('') }}>
                  {p.name} <span className="tga-place-city">({p.city})</span>
                </button>
              ))}
              {placeQuery && filteredPlaces.length === 0 && <div className="tga-empty">Нічого не знайдено</div>}
            </div>
          </>
        ) : (
          <button type="button" className="tga-selected-place" onClick={() => setPlaceId('')}>
            <span>{selectedPlace?.name} <span className="tga-place-city">({selectedPlace?.city})</span></span>
            <span className="tga-change">Змінити</span>
          </button>
        )}
      </div>

      <div className="tga-field">
        <label className="tga-label">Фото</label>
        {imageUrl ? (
          <div className="tga-image-preview">
            <img src={imageUrl} alt="" />
            <button type="button" className="tga-image-remove" onClick={() => setImageUrl('')}>✕ Прибрати фото</button>
          </div>
        ) : (
          <>
            <button type="button" className="tga-image-btn" onClick={() => fileInputRef.current?.click()} disabled={imageBusy}>
              {imageBusy ? 'Завантажую…' : '📷 Завантажити фото'}
            </button>
            <input ref={fileInputRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={handleFileChange} />
          </>
        )}
        {imageError && <div className="tga-error">{imageError}</div>}
      </div>

      <div className="tga-field">
        <label className="tga-label">Назва *</label>
        <input className="tga-input" value={form.title} onChange={e => set('title', e.target.value)} />
      </div>

      <div className="tga-row">
        <div className="tga-field">
          <label className="tga-label">Дата *</label>
          <input className="tga-input" type="date" value={form.date} onChange={e => set('date', e.target.value)} />
        </div>
        <div className="tga-field">
          <label className="tga-label">Час *</label>
          <input className="tga-input" type="time" value={form.time} onChange={e => set('time', e.target.value)} />
        </div>
      </div>

      <div className="tga-row">
        <div className="tga-field">
          <label className="tga-label">Дата закінчення</label>
          <input className="tga-input" type="date" value={form.endDate} min={form.date} onChange={e => set('endDate', e.target.value)} />
        </div>
        <div className="tga-field">
          <label className="tga-label">Час закінчення</label>
          <input className="tga-input" type="time" value={form.endTime} onChange={e => set('endTime', e.target.value)} />
        </div>
      </div>

      <div className="tga-row">
        <div className="tga-field">
          {form.isDonation ? (
            <>
              <label className="tga-label">Донат від, грн</label>
              <input className="tga-input" type="number" min="0" placeholder="необов'язково" value={form.donationMinAmount} onChange={e => set('donationMinAmount', e.target.value)} />
            </>
          ) : (
            <>
              <label className="tga-label">Ціна (0 = безкоштовно)</label>
              <input className="tga-input" type="number" min="0" value={form.price} onChange={e => set('price', e.target.value)} />
            </>
          )}
          <label className="tga-check">
            <input type="checkbox" checked={form.isDonation} onChange={e => set('isDonation', e.target.checked)} />
            За донат
          </label>
        </div>
        <div className="tga-field">
          <label className="tga-label">Тип</label>
          <select className="tga-input" value={form.type} onChange={e => set('type', e.target.value)}>
            {Object.entries(EVENT_TYPES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </div>
      </div>

      <div className="tga-field">
        <label className="tga-label">Опис</label>
        <textarea className="tga-input tga-textarea" rows={8} value={form.description} onChange={e => set('description', e.target.value)} />
      </div>

      <div className="tga-field">
        <label className="tga-label">Посилання на реєстрацію</label>
        <input className="tga-input" type="url" inputMode="url" placeholder="необов'язково" value={form.registrationUrl} onChange={e => set('registrationUrl', e.target.value)} />
      </div>

      {submitError && <div className="tga-error">{submitError}</div>}

      {/* Only shown when there's no Telegram MainButton to use instead
          (i.e. this page opened in a plain browser, not inside Telegram). */}
      {!tgRef.current?.MainButton && (
        <button
          type="button"
          className="tga-submit"
          disabled={submitting || !placeId || !form.title.trim() || !form.date || !form.time}
          onClick={handleSubmit}
        >
          {submitting ? 'Публікуємо…' : '✅ Опублікувати'}
        </button>
      )}
    </div>
  )
}

function applyTheme(tg) {
  if (!tg?.themeParams) return
  const root = document.documentElement
  const p = tg.themeParams
  if (p.bg_color) root.style.setProperty('--tga-bg', p.bg_color)
  if (p.text_color) root.style.setProperty('--tga-text', p.text_color)
  if (p.hint_color) root.style.setProperty('--tga-hint', p.hint_color)
  if (p.button_color) root.style.setProperty('--tga-accent', p.button_color)
  if (p.secondary_bg_color) root.style.setProperty('--tga-bg-2', p.secondary_bg_color)
}
