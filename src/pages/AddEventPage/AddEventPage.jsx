import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { useApp } from '../../context/AppContext'
import { useLanguage } from '../../context/LanguageContext'
import { api, getToken } from '../../api/client'
import { TYPES } from '../EventsPage/AppEventsView'
import { useIapProducts } from '../VenueAdmin/AppPlans'
import { SUBSCRIPTION_TIERS } from '../../data/initialData'
import { buy, iapAvailable } from '../../native/iap'
import { kyivDateString } from '../../utils/kyivDate'
import './AddEventPage.css'

// "+ Додати івент" (Account tab in the app), for venue accounts only: a
// step-by-step wizard for an event at their own venue, published right away.
// Placing an event needs an active plan or a one-time placement, bought on
// the last step. The draft survives leaving the page.

const DRAFT_KEY = 'view_event_draft'
const EMPTY = {
  title: '', type: '', description: '',
  date: '', time: '19:00', endDate: '', endTime: '',
  image: '',
  priceMode: 'free', price: '', donationMin: '', registrationUrl: '',
}
const STEPS = ['what', 'when', 'poster', 'price', 'review']

// Phone photos can be large or HEIC — re-encode to a JPEG (longest side
// 1600px) before uploading, so the server always gets a small, standard file.
async function toUploadableJpeg(file) {
  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.85))
    return blob ? new File([blob], 'poster.jpg', { type: 'image/jpeg' }) : file
  } catch {
    return file // the server re-encodes anyway
  }
}

const STEP_KEY = 'view_event_draft_step'
const loadStep = () => {
  try { return Number(sessionStorage.getItem(STEP_KEY)) || 0 } catch { return 0 }
}

const loadDraft = () => {
  try { return { ...EMPTY, ...JSON.parse(sessionStorage.getItem(DRAFT_KEY) || '{}') } } catch { return EMPTY }
}

export default function AddEventPage() {
  const { currentUser, loading, refreshCurrentUser } = useAuth()
  const { places, reload } = useApp()
  const { t } = useLanguage()
  const navigate = useNavigate()
  const { products } = useIapProducts()

  const [form, setForm] = useState(loadDraft)
  const [step, setStep] = useState(loadStep)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const [uploading, setUploading] = useState(false)
  const [done, setDone] = useState(null)

  const ownPlace = places.find(p => p.id === currentUser?.placeId)
  const current = STEPS[Math.min(step, STEPS.length - 1)]

  useEffect(() => {
    try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify(form)) } catch { /* private mode */ }
  }, [form])

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
    try { sessionStorage.setItem(STEP_KEY, String(step)) } catch { /* private mode */ }
  }, [step])

  const set = (key, value) => setForm(f => ({ ...f, [key]: value }))

  if (loading) return null

  const validate = () => {
    if (current === 'what') {
      if (!form.title.trim()) return t('addEvent.errTitle')
      if (!form.type) return t('addEvent.errType')
    }
    if (current === 'when') {
      if (!form.date) return t('addEvent.errDate')
      if (form.date < kyivDateString()) return t('addEvent.errPast')
      if (!form.time) return t('addEvent.errTime')
      if (form.endDate && form.endDate < form.date) return t('addEvent.errEnd')
    }
    if (current === 'price' && form.priceMode === 'paid' && !(Number(form.price) > 0)) return t('addEvent.errPrice')
    return ''
  }

  const next = () => {
    const message = validate()
    setError(message)
    if (!message) setStep(s => Math.min(s + 1, STEPS.length - 1))
  }
  const back = () => { setError(''); step === 0 ? navigate(-1) : setStep(s => s - 1) }

  const handleImage = async (file) => {
    if (!file) return
    setUploading(true)
    setError('')
    try {
      const body = new FormData()
      body.append('image', await toUploadableJpeg(file))
      const res = await fetch('/api/upload', { method: 'POST', headers: { Authorization: `Bearer ${getToken()}` }, body })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.url) throw new Error(`${data.error || t('addEvent.errUpload')} (HTTP ${res.status})`)
      set('image', data.url)
    } catch (err) {
      setError(err.message || t('addEvent.errUpload'))
    } finally {
      setUploading(false)
    }
  }

  const hasAccess = currentUser.subscriptionStatus === 'active' || currentUser.eventCredits > 0

  const submit = async () => {
    setBusy('submit')
    setError('')
    try {
      const event = await api.post('/events', {
        title: form.title.trim(),
        type: form.type,
        description: form.description.trim(),
        date: form.date,
        time: form.time,
        endDate: form.endDate || null,
        endTime: form.endTime || null,
        placeId: currentUser.placeId,
        image: form.image,
        price: form.priceMode === 'paid' ? Number(form.price) : 0,
        isDonation: form.priceMode === 'donation',
        donationMinAmount: form.priceMode === 'donation' && form.donationMin ? Number(form.donationMin) : null,
        registrationUrl: form.registrationUrl.trim() || null,
      })
      try { sessionStorage.removeItem(DRAFT_KEY); sessionStorage.removeItem(STEP_KEY) } catch { /* private mode */ }
      await Promise.all([refreshCurrentUser(), reload?.()])
      setDone(event)
    } catch (err) {
      setError(err.message === 'SUBSCRIPTION_REQUIRED' ? t('addEvent.errNeedPayment') : err.message)
    } finally {
      setBusy('')
    }
  }

  // Buy a one-time placement ('event') or a plan, then publish.
  const payAndSubmit = async (item) => {
    setBusy(item)
    setError('')
    try {
      const bought = await buy(item)
      if (!bought) return
      await refreshCurrentUser()
      await submit()
    } catch (err) {
      setError(err.message || t('appPlans.error'))
    } finally {
      setBusy('')
    }
  }

  if (done) {
    return (
      <div className="aep">
        <div className="container aep__gate">
          <span className="aep__gate-icon">🎉</span>
          <h1>{t('addEvent.publishedTitle')}</h1>
          <p>{t('addEvent.publishedText')}</p>
          <Link to={`/event/${done.id}`} className="btn btn-dark">{t('addEvent.viewEvent')}</Link>
          <button type="button" className="btn btn-outline" onClick={() => { setForm(EMPTY); setStep(0); setDone(null) }}>
            {t('addEvent.addAnother')}
          </button>
        </div>
      </div>
    )
  }

  const typeLabel = TYPES.find(([key]) => key === form.type)
  const dateLabel = form.date
    ? new Date(`${form.date}T00:00:00`).toLocaleDateString('uk-UA', { day: 'numeric', month: 'long', weekday: 'long' })
    : ''

  return (
    <div className="aep">
      <div className="container">
        <div className="aep__top">
          <button type="button" className="aep__back" onClick={back} aria-label={t('common.back')}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="m15 5-7 7 7 7" /></svg>
          </button>
          <span className="aep__counter">{t('addEvent.stepOf', step + 1, STEPS.length)}</span>
        </div>
        <div className="aep__progress"><span style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} /></div>

        <h1 className="aep__title">{t(`addEvent.step_${current}`)}</h1>
        <p className="aep__hint">{t(`addEvent.hint_${current}`)}</p>

        {current === 'what' && (
          <div className="aep__fields">
            <label className="aep__label">{t('addEvent.name')}
              <input className="input" value={form.title} onChange={e => set('title', e.target.value)} placeholder={t('addEvent.namePlaceholder')} maxLength={120} />
            </label>
            <span className="aep__label">{t('addEvent.type')}</span>
            <div className="aep__types">
              {TYPES.map(([key, emoji]) => (
                <button key={key} type="button" className={`aep__type ${form.type === key ? 'active' : ''}`} onClick={() => set('type', key)}>
                  <span>{emoji}</span>{t(`eventTypes.${key}`)}
                </button>
              ))}
            </div>
            <label className="aep__label">{t('addEvent.description')}
              <textarea className="input textarea" rows={5} value={form.description} onChange={e => set('description', e.target.value)} placeholder={t('addEvent.descriptionPlaceholder')} />
            </label>
          </div>
        )}

        {current === 'when' && (
          <div className="aep__fields">
            <div className="aep__row">
              <label className="aep__label">{t('addEvent.date')}
                <input className="input" type="date" min={kyivDateString()} value={form.date} onChange={e => set('date', e.target.value)} />
              </label>
              <label className="aep__label">{t('addEvent.time')}
                <input className="input" type="time" value={form.time} onChange={e => set('time', e.target.value)} />
              </label>
            </div>
            <div className="aep__row">
              <label className="aep__label">{t('addEvent.endDate')}
                <input className="input" type="date" min={form.date || kyivDateString()} value={form.endDate} onChange={e => set('endDate', e.target.value)} />
              </label>
              <label className="aep__label">{t('addEvent.endTime')}
                <input className="input" type="time" value={form.endTime} onChange={e => set('endTime', e.target.value)} />
              </label>
            </div>
            <p className="aep__note">{t('addEvent.endOptional')}</p>
          </div>
        )}

        {current === 'poster' && (
          <div className="aep__fields">
            <label className={`aep__poster ${form.image ? 'has-image' : ''}`}>
              {form.image
                ? <img src={form.image} alt="" />
                : <span className="aep__poster-empty"><span>🖼️</span>{uploading ? t('addEvent.uploading') : t('addEvent.posterPick')}</span>}
              <input type="file" accept="image/*" onChange={e => handleImage(e.target.files?.[0])} disabled={uploading} />
            </label>
            {form.image && (
              <button type="button" className="btn btn-outline" onClick={() => set('image', '')}>{t('addEvent.posterRemove')}</button>
            )}
          </div>
        )}

        {current === 'price' && (
          <div className="aep__fields">
            <div className="aep__segment">
              {['free', 'paid', 'donation'].map(key => (
                <button key={key} type="button" className={form.priceMode === key ? 'active' : ''} onClick={() => set('priceMode', key)}>
                  {t(`addEvent.price_${key}`)}
                </button>
              ))}
            </div>
            {form.priceMode === 'paid' && (
              <label className="aep__label">{t('addEvent.priceAmount')}
                <input className="input" type="number" inputMode="numeric" min="1" value={form.price} onChange={e => set('price', e.target.value)} placeholder="300" />
              </label>
            )}
            {form.priceMode === 'donation' && (
              <label className="aep__label">{t('addEvent.donationMin')}
                <input className="input" type="number" inputMode="numeric" min="0" value={form.donationMin} onChange={e => set('donationMin', e.target.value)} placeholder="100" />
              </label>
            )}
            <label className="aep__label">{t('addEvent.link')}
              <input className="input" type="url" inputMode="url" value={form.registrationUrl} onChange={e => set('registrationUrl', e.target.value)} placeholder="https://" />
            </label>
          </div>
        )}

        {current === 'review' && (
          <div className="aep__fields">
            <div className="aep__preview">
              {form.image ? <img src={form.image} alt="" /> : <span className="aep__preview-ph">🎟️</span>}
              <div>
                <span className="aep__preview-meta">{typeLabel ? `${typeLabel[1]} ${t(`eventTypes.${form.type}`)}` : ''}</span>
                <b>{form.title}</b>
                <small>{dateLabel}{form.time ? ` · ${form.time}` : ''}</small>
                <small>📍 {ownPlace?.name}</small>
              </div>
            </div>
            {hasAccess ? (
              <div className="aep__access">
                <p>{currentUser.subscriptionStatus === 'active'
                  ? t('addEvent.includedInPlan', t(`subscriptionTiers.${currentUser.subscriptionTier}`))
                  : t('addEvent.creditsLeft', currentUser.eventCredits)}</p>
                <button type="button" className="btn btn-dark aep__primary" disabled={!!busy} onClick={submit}>
                  {busy === 'submit' ? t('addEvent.sending') : t('addEvent.publish')}
                </button>
              </div>
            ) : (
              <div className="aep__pay">
                <h2>{t('addEvent.payTitle')}</h2>
                <button type="button" className="aep__offer aep__offer--single" disabled={!!busy || !iapAvailable || !products?.event} onClick={() => payAndSubmit('event')}>
                  <span>
                    <b>{t('addEvent.single')}</b>
                    <small>{t('addEvent.singleText')}</small>
                  </span>
                  <strong>{busy === 'event' ? '…' : products?.event?.priceString ?? '—'}</strong>
                </button>
                <p className="aep__pay-or">{t('addEvent.orPackage')}</p>
                {Object.keys(SUBSCRIPTION_TIERS).map(tier => (
                  <button key={tier} type="button" className="aep__offer" disabled={!!busy || !iapAvailable || !products?.[tier]} onClick={() => payAndSubmit(tier)}>
                    <span>
                      <b>{t(`subscriptionTiers.${tier}`)}</b>
                      <small>{t('venueAdmin.eventsLimitText', SUBSCRIPTION_TIERS[tier].eventsPerMonth)}</small>
                    </span>
                    <strong>{busy === tier ? '…' : products?.[tier] ? `${products[tier].priceString}${t('venueAdmin.perMonth')}` : '—'}</strong>
                  </button>
                ))}
                {!iapAvailable && <p className="aep__note">{t('addEvent.payInApp')}</p>}
                <p className="aep__legal">{t('appPlans.legal')}</p>
              </div>
            )}
          </div>
        )}

        {error && <p className="aep__error">{error}</p>}

        {current !== 'review' && (
          <button type="button" className="btn btn-dark aep__primary aep__next" onClick={next} disabled={uploading}>
            {t('addEvent.next')}
          </button>
        )}
      </div>
    </div>
  )
}
