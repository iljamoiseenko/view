import { useState, useRef, useEffect } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { useApp } from '../../context/AppContext'
import { useLanguage } from '../../context/LanguageContext'
import { api } from '../../api/client'
import { isNative, publicOrigin } from '../../native/platform'
import DeleteAccount from '../../components/DeleteAccount/DeleteAccount'
import { PLACE_TYPES, EVENT_TYPES, CITIES, CUISINE_LIST, TICKET_TYPES, COLLECTIONS, SUBSCRIPTION_TIERS } from '../../data/initialData'
import { getEventTypeLabel } from '../../utils/eventType'
import { ALL_DAY_TIME, isAllDay, formatEventTimeRange } from '../../utils/eventTime'
import { eventPriceLabel } from '../../utils/eventPrice'
import BookingCalendarView from './BookingCalendarView'
import './VenueAdminPage.css'

// Table booking requires the Premium tier specifically — keep this in sync
// with the equivalent gate in server/routes/tableBooking.js.
const BOOKING_REQUIRES_SUBSCRIPTION = true

const EMPTY_LOGIN_FORM = { currentPassword: '', username: '' }
const EMPTY_PASSWORD_FORM = { currentPassword: '', newPassword: '', confirmPassword: '' }

const EMPTY_EVENT = {
  title: '', description: '', date: '', time: '19:00',
  type: 'live_music', price: 0, image: '', customType: '', registrationUrl: null,
  endDate: '', endTime: '',
  isDonation: false, donationMinAmount: '',
}

// ── Photo input with file upload + URL fallback ──────────────────────────────
function PhotoInput({ value, onChange, placeholder }) {
  const { t } = useLanguage()
  const inputRef = useRef()
  const [uploading, setUploading] = useState(false)

  const handleFile = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true)
    try {
      const form = new FormData()
      form.append('image', file)
      const token = localStorage.getItem('view_token')
      const res = await fetch('/api/upload', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      })
      const data = await res.json()
      if (data.url) onChange(data.url)
    } catch {
      // silently fall through
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className="va-photo-input">
      {value && (
        <div className="va-photo-preview">
          <img src={value} alt="" />
          <button type="button" className="va-photo-remove" onClick={() => onChange('')}>✕</button>
        </div>
      )}
      <div className="va-photo-controls">
        <input
          className="input va-photo-url"
          type="text"
          value={value}
          onChange={e => onChange(e.target.value)}
          placeholder={placeholder || 'https://...'}
        />
        <button
          type="button"
          className="va-photo-upload-btn"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
        >
          {uploading ? '...' : t('venueAdmin.uploadFile')}
        </button>
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={handleFile}
        />
      </div>
    </div>
  )
}

// ── Photo grid input (multi-upload, drag & drop, cover tile) ────────────────
// ── Address list input (multiple locations via a "+" button) ─────────────────
// Internally works with the same address string format PlaceDetailPage etc.
// already parse — entries joined by the 📍 pin emoji. Mount this with a `key`
// tied to the place's id (see usages below) — placeForm hydrates asynchronously
// after the venue's data arrives, and this component's own list state is only
// derived from `value` once, on mount.
function AddressListInput({ value, onChange, placeholder }) {
  const { t } = useLanguage()
  const [addresses, setAddresses] = useState(() => {
    const parsed = (value || '').split(/📍|\n/).map(s => s.trim()).filter(Boolean)
    return parsed.length ? parsed : ['']
  })

  const commit = (next) => {
    setAddresses(next)
    onChange(next.filter(s => s.trim()).join('📍'))
  }
  const setAt = (i, v) => { const next = [...addresses]; next[i] = v; commit(next) }
  const addOne = () => commit([...addresses, ''])
  const removeAt = (i) => commit(addresses.filter((_, j) => j !== i))

  return (
    <div className="va-address-list">
      {addresses.map((addr, i) => (
        <div key={i} className="va-address-row">
          <input
            className="input"
            required={i === 0}
            value={addr}
            onChange={e => setAt(i, e.target.value)}
            placeholder={placeholder}
          />
          {addresses.length > 1 && (
            <button type="button" className="va-rm-photo" onClick={() => removeAt(i)}>✕</button>
          )}
        </div>
      ))}
      <button type="button" className="btn btn-outline btn-sm" onClick={addOne}>
        + {t('venueAdmin.addAddress')}
      </button>
    </div>
  )
}

const MAX_PHOTOS = 10

function PhotoGridInput({ value, onChange }) {
  const { t } = useLanguage()
  const fileInputRef = useRef()
  const menuRef = useRef()
  const [uploading, setUploading] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  const [urlDraft, setUrlDraft] = useState(null)
  const [openMenu, setOpenMenu] = useState(null)

  const photos = value.filter(Boolean)
  const atLimit = photos.length >= MAX_PHOTOS

  useEffect(() => {
    if (openMenu === null) return
    const handler = (e) => { if (menuRef.current && !menuRef.current.contains(e.target)) setOpenMenu(null) }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [openMenu])

  const uploadFiles = async (fileList) => {
    const files = Array.from(fileList).filter(f => f.type.startsWith('image/')).slice(0, MAX_PHOTOS - photos.length)
    if (!files.length) return
    setUploading(true)
    try {
      const token = localStorage.getItem('view_token')
      const urls = []
      for (const file of files) {
        const form = new FormData()
        form.append('image', file)
        const res = await fetch('/api/upload', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form })
        const data = await res.json()
        if (data.url) urls.push(data.url)
      }
      if (urls.length) onChange([...photos, ...urls].slice(0, MAX_PHOTOS))
    } catch { /* silently fail */ }
    finally { setUploading(false) }
  }

  const handleFileInput = (e) => { uploadFiles(e.target.files); e.target.value = '' }
  const handleDrop = (e) => {
    e.preventDefault()
    setDragOver(false)
    if (e.dataTransfer.files?.length) uploadFiles(e.dataTransfer.files)
  }
  const makeCover = (i) => {
    if (i === 0) return
    const next = [...photos]
    const [item] = next.splice(i, 1)
    next.unshift(item)
    onChange(next)
  }
  const removeAt = (i) => onChange(photos.filter((_, j) => j !== i))
  const addUrl = () => {
    if (urlDraft && urlDraft.trim() && !atLimit) onChange([...photos, urlDraft.trim()].slice(0, MAX_PHOTOS))
    setUrlDraft(null)
  }

  return (
    <div className="va-photo-grid">
      {!atLimit && (
        <div
          className={`va-photo-drop ${dragOver ? 'va-photo-drop--over' : ''}`}
          onDragOver={e => { e.preventDefault(); setDragOver(true) }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
        >
          <div className="va-photo-drop__icon">🖼️</div>
          <p className="va-photo-drop__text">{t('venueAdmin.dragToUpload')}</p>
          <div className="va-photo-drop__actions">
            <button type="button" className="btn btn-dark btn-sm" onClick={() => fileInputRef.current?.click()} disabled={uploading}>
              {uploading ? '...' : t('venueAdmin.uploadFile')}
            </button>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setUrlDraft(v => v === null ? '' : null)}>
              {t('venueAdmin.addByUrl')}
            </button>
          </div>
          {urlDraft !== null && (
            <div className="va-photo-url-row" onClick={e => e.stopPropagation()}>
              <input
                className="input" autoFocus value={urlDraft} placeholder="https://..."
                onChange={e => setUrlDraft(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addUrl() } }}
              />
              <button type="button" className="btn btn-dark btn-sm" onClick={addUrl}>{t('common.add')}</button>
            </div>
          )}
          <input ref={fileInputRef} type="file" accept="image/*" multiple style={{ display: 'none' }} onChange={handleFileInput} />
        </div>
      )}

      <div className="va-photo-tiles">
        {photos.map((ph, i) => (
          <div key={i} className="va-photo-tile">
            <img src={ph} alt="" />
            {i === 0 && <span className="va-photo-tile__cover">{t('venueAdmin.coverLabel')}</span>}
            <button type="button" className="va-photo-tile__menu-btn" onClick={e => { e.stopPropagation(); setOpenMenu(m => m === i ? null : i) }}>⋯</button>
            {openMenu === i && (
              <div className="va-photo-tile__menu" ref={menuRef}>
                {i !== 0 && (
                  <button type="button" onClick={() => { makeCover(i); setOpenMenu(null) }}>{t('venueAdmin.useAsCover')}</button>
                )}
                <button type="button" className="va-photo-tile__menu-remove" onClick={() => { removeAt(i); setOpenMenu(null) }}>{t('common.delete')}</button>
              </div>
            )}
          </div>
        ))}
        {Array.from({ length: MAX_PHOTOS - photos.length }).map((_, idx) => (
          <button
            type="button"
            key={`empty-${idx}`}
            className="va-photo-tile va-photo-tile--empty"
            onClick={() => fileInputRef.current?.click()}
          />
        ))}
      </div>
      <span className="va-photo-count">{photos.length} / {MAX_PHOTOS}</span>
    </div>
  )
}

// ── Cuisine select with a free-text "Інше" option ────────────────────────────
// "custom mode" is tracked separately from the value itself — otherwise clearing
// the free-text field to '' looks identical to "nothing selected" and the field
// disappears, forcing the user back to the dropdown to re-enter custom mode.
function CuisineSelect({ value, onChange }) {
  const { t } = useLanguage()
  const knownCuisines = CUISINE_LIST.filter(c => c !== 'Інше')
  const [customMode, setCustomMode] = useState(!!value && !knownCuisines.includes(value))

  const selectVal = customMode ? 'Інше' : (value || '')

  return (
    <>
      <select className="input" value={selectVal}
        onChange={e => {
          if (e.target.value === 'Інше') {
            setCustomMode(true)
            onChange('')
          } else {
            setCustomMode(false)
            onChange(e.target.value)
          }
        }}>
        <option value="">{t('venueAdmin.chooseOption')}</option>
        {CUISINE_LIST.map(c => <option key={c} value={c}>{c}</option>)}
      </select>
      {customMode && (
        <input className="input" style={{ marginTop: 6 }}
          placeholder={t('venueAdmin.customCuisinePh')}
          value={value || ''}
          onChange={e => onChange(e.target.value)} />
      )}
    </>
  )
}

// ── Event Modal ──────────────────────────────────────────────────────────────
function EventModal({ initial, placeId, onSave, onClose }) {
  const { t } = useLanguage()
  const [form, setForm] = useState({ ...EMPTY_EVENT, placeId, ...initial })
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  return (
    <div className="va-modal-overlay" onClick={onClose}>
      <div className="va-modal" onClick={e => e.stopPropagation()}>
        <div className="va-modal__head">
          <h2>{initial?.id ? t('venueAdmin.modalEditEvent') : t('venueAdmin.modalNewEvent')}</h2>
          <button className="va-modal__close" onClick={onClose}>✕</button>
        </div>
        <form className="va-modal__form" onSubmit={e => {
          e.preventDefault()
          onSave({
            ...form,
            price: Number(form.price),
            donationMinAmount: form.isDonation && form.donationMinAmount ? Number(form.donationMinAmount) : null,
          })
        }}>
          <div className="va-modal-body">
            <div className="va-field-group">
              <div className="va-field va-field--full">
                <label className="va-label">{t('venueAdmin.fieldName')}</label>
                <input className="input" required value={form.title}
                  onChange={e => set('title', e.target.value)} placeholder={t('venueAdmin.eventNamePh')} />
              </div>
            </div>

            <div className="va-field-group">
              <div className="va-field">
                <label className="va-label">{t('venueAdmin.fieldEventType')}</label>
                <select className="input" value={form.type} onChange={e => set('type', e.target.value)}>
                  {Object.keys(EVENT_TYPES).map(k => <option key={k} value={k}>{t(`eventTypes.${k}`)}</option>)}
                </select>
                {form.type === 'other' && (
                  <input className="input" style={{ marginTop: 6 }}
                    placeholder={t('venueAdmin.customTypePh')}
                    value={form.customType || ''}
                    onChange={e => set('customType', e.target.value)} />
                )}
              </div>
              <div className="va-field">
                <label className="va-label">{t('venueAdmin.fieldPrice')}</label>
                <input className="input" type="number" min="0" value={form.price}
                  disabled={form.isDonation}
                  onChange={e => set('price', e.target.value)} />
                <label className="toggle-switch" style={{ marginTop: 8 }}>
                  <input type="checkbox" checked={!!form.isDonation}
                    onChange={e => set('isDonation', e.target.checked)} />
                  <span className="toggle-switch__track" />
                  <span className="toggle-switch__label">{t('venueAdmin.donationToggle')}</span>
                </label>
                {form.isDonation && (
                  <input className="input" type="number" min="0" style={{ marginTop: 6 }}
                    placeholder={t('venueAdmin.donationMinAmountPh')}
                    value={form.donationMinAmount || ''}
                    onChange={e => set('donationMinAmount', e.target.value)} />
                )}
              </div>
            </div>

            <div className="va-field-group">
              <div className="va-field">
                <label className="va-label">{t('venueAdmin.fieldEventDate')}</label>
                <input className="input" type="date" required value={form.date}
                  onChange={e => set('date', e.target.value)} />
              </div>
              <div className="va-field">
                <label className="va-label">{t('venueAdmin.fieldEventTime')}</label>
                {!isAllDay(form.time) && (
                  <input className="input" type="time" required value={form.time}
                    onChange={e => set('time', e.target.value)} />
                )}
                <label className="toggle-switch" style={{ marginTop: isAllDay(form.time) ? 0 : 8 }}>
                  <input type="checkbox" checked={isAllDay(form.time)}
                    onChange={e => set('time', e.target.checked ? ALL_DAY_TIME : '19:00')} />
                  <span className="toggle-switch__track" />
                  <span className="toggle-switch__label">{t('venueAdmin.allDayToggle')}</span>
                </label>
              </div>
            </div>

            <div className="va-field-group">
              <div className="va-field">
                <label className="va-label">{t('venueAdmin.fieldEventEndDate')}</label>
                <input className="input" type="date" min={form.date || undefined} value={form.endDate || ''}
                  onChange={e => set('endDate', e.target.value)} />
              </div>
              {!isAllDay(form.time) && (
                <div className="va-field">
                  <label className="va-label">{t('venueAdmin.fieldEventEndTime')}</label>
                  <input className="input" type="time" value={form.endTime || ''}
                    onChange={e => set('endTime', e.target.value)} />
                </div>
              )}
            </div>

            <div className="va-field-group">
              <div className="va-field va-field--full">
                <label className="va-label">{t('venueAdmin.fieldEventDesc')}</label>
                <textarea className="input textarea" rows={3} required value={form.description}
                  onChange={e => set('description', e.target.value)} placeholder={t('venueAdmin.eventDescPh')} />
              </div>
            </div>

            <div className="va-field-group">
              <div className="va-field va-field--full">
                <label className="va-label">{t('venueAdmin.fieldEventPhoto')}</label>
                <PhotoInput value={form.image} onChange={v => set('image', v)} />
              </div>
            </div>

            <div className="va-field-group">
              <div className="va-field va-field--full">
                <label className="toggle-switch">
                  <input type="checkbox" checked={form.registrationUrl != null}
                    onChange={e => set('registrationUrl', e.target.checked ? '' : null)} />
                  <span className="toggle-switch__track" />
                  <span className="toggle-switch__label">{t('venueAdmin.registrationToggle')}</span>
                </label>
                {form.registrationUrl != null && (
                  <input className="input" type="url" required style={{ marginTop: 10 }}
                    value={form.registrationUrl} onChange={e => set('registrationUrl', e.target.value)}
                    placeholder={t('venueAdmin.registrationUrlPh')} />
                )}
              </div>
            </div>
          </div>
          <div className="va-modal__foot">
            <button type="button" className="btn btn-outline" onClick={onClose}>{t('common.cancel')}</button>
            <button type="submit" className="btn btn-dark">
              {initial?.id ? t('venueAdmin.saveEvent') : t('venueAdmin.addEventBtn')}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

const TABS = ['place', 'boost', 'events', 'stats', 'booking', 'instagram', 'account', 'subscription']

// ── Main VenueAdminPage ──────────────────────────────────────────────────────
export default function VenueAdminPage() {
  const { currentUser, logout, refreshCurrentUser } = useAuth()
  const { places, events, updatePlace, addEvent, updateEvent, deleteEvent } = useApp()
  const { t, lang } = useLanguage()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()

  const place = places.find(p => p.id === currentUser?.placeId)
  const myEvents = events.filter(e => e.placeId === currentUser?.placeId)
    .sort((a, b) => a.date.localeCompare(b.date))

  // The active tab lives in the URL (?tab=...) so a reload (or a bookmarked/
  // shared link) lands back on the same tab instead of always resetting to
  // "Мій заклад".
  const [tab, setTabState] = useState(() => {
    const fromUrl = searchParams.get('tab')
    // No subscription tab in the iOS app (see .web-only in native.css).
    if (isNative && fromUrl === 'subscription') return 'place'
    return TABS.includes(fromUrl) ? fromUrl : 'place'
  })
  const setTab = (next) => {
    setTabState(next)
    setSearchParams(prev => {
      const params = new URLSearchParams(prev)
      params.set('tab', next)
      return params
    }, { replace: true })
  }
  const [thankYouVisible, setThankYouVisible] = useState(searchParams.get('payment') === 'return')
  const [paymentPending, setPaymentPending] = useState(searchParams.get('payment') === 'return')
  const [paymentActivated, setPaymentActivated] = useState(false)
  const [paymentFailed, setPaymentFailed] = useState(false)
  const [paymentFailReason, setPaymentFailReason] = useState('')
  const [paymentTier, setPaymentTier] = useState('')

  // Returned from WayForPay — poll the actual payment record (not just user.subscriptionStatus,
  // which could already be 'active' from a prior period and mask a failed renewal/upgrade) so a
  // declined card is reported as a real failure instead of sitting in "processing" forever.
  useEffect(() => {
    if (searchParams.get('payment') !== 'return') return
    const orderRef = searchParams.get('order')
    if (!orderRef) {
      // No order reference (e.g. a stale bookmarked return link) — fall back to the
      // best-effort check we can still do.
      let attempts = 0
      const poll = setInterval(async () => {
        attempts++
        const user = await refreshCurrentUser().catch(() => null)
        if (user?.subscriptionStatus === 'active') {
          clearInterval(poll)
          setPaymentPending(false)
          setPaymentActivated(true)
          setSearchParams({}, { replace: true })
        } else if (attempts >= 6) {
          clearInterval(poll)
          setPaymentPending(false)
          setSearchParams({}, { replace: true })
        }
      }, 3000)
      return () => clearInterval(poll)
    }

    let attempts = 0
    const poll = setInterval(async () => {
      attempts++
      try {
        const result = await api.get(`/subscriptions/status/${orderRef}`)
        if (result.status === 'approved') {
          clearInterval(poll)
          await refreshCurrentUser().catch(() => null)
          setPaymentPending(false)
          setPaymentActivated(true)
          setPaymentTier(result.tier || '')
          setSearchParams({}, { replace: true })
          return
        }
        if (result.status === 'failed') {
          clearInterval(poll)
          setPaymentPending(false)
          setPaymentFailed(true)
          setPaymentFailReason(result.reason || '')
          setSearchParams({}, { replace: true })
          return
        }
      } catch { /* transient — keep polling until attempts run out */ }
      if (attempts >= 6) {
        clearInterval(poll)
        setPaymentPending(false)
        setSearchParams({}, { replace: true })
      }
    }, 3000)
    return () => clearInterval(poll)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleContinueToAccount = () => {
    setThankYouVisible(false)
    setTab(paymentTier === 'event' ? 'events' : 'subscription')
  }

  const ONBOARDING_STEPS = 3
  const [onboardingVisible, setOnboardingVisible] = useState(searchParams.get('onboarding') === '1')
  const [onboardingStep, setOnboardingStep] = useState(() => {
    const saved = Number(localStorage.getItem('view_onboarding_step'))
    return saved >= 1 && saved <= ONBOARDING_STEPS ? saved : 1
  })
  const [onboardingSaving, setOnboardingSaving] = useState(false)

  // Survive a reload mid-onboarding (e.g. after coming back from the WayForPay page) —
  // each step's own data is already saved to the server on "Далі", so only the step
  // index itself needs to persist client-side.
  useEffect(() => {
    if (onboardingVisible) localStorage.setItem('view_onboarding_step', String(onboardingStep))
  }, [onboardingStep, onboardingVisible])

  const finishOnboarding = () => {
    setOnboardingVisible(false)
    localStorage.removeItem('view_onboarding_step')
    setSearchParams({}, { replace: true })
    setTab('place')
  }

  const saveOnboardingStep = async () => {
    if (!place) return
    let data = null
    if (onboardingStep === 1) {
      data = { name: placeForm.name, type: placeForm.type, customType: placeForm.customType, city: placeForm.city, address: placeForm.address, cuisine: placeForm.cuisine }
    } else if (onboardingStep === 2) {
      data = { photos: (placeForm.photos || []).filter(Boolean) }
    } else if (onboardingStep === 3) {
      data = {
        instagramUrl: placeForm.instagramUrl, facebookUrl: placeForm.facebookUrl, tiktokUrl: placeForm.tiktokUrl,
        threadsUrl: placeForm.threadsUrl, telegramUrl: placeForm.telegramUrl, youtubeUrl: placeForm.youtubeUrl,
        collections: placeForm.collections || [],
      }
    }
    if (!data) return
    setOnboardingSaving(true)
    try {
      // Onboarding only drafts data — the venue goes live via a deliberate "Зберегти
      // зміни" in the full editor, not just by clicking through the wizard.
      const updated = await updatePlace(place.id, { ...data, skipPublish: true })
      setPlaceForm(f => ({ ...f, ...updated, tags: Array.isArray(updated.tags) ? updated.tags.join(', ') : '', collections: Array.isArray(updated.collections) ? updated.collections : [] }))
    } catch {
      // best-effort — the full editor is always there to fix it later
    } finally {
      setOnboardingSaving(false)
    }
  }

  const handleOnboardingNext = async () => {
    await saveOnboardingStep()
    if (onboardingStep < ONBOARDING_STEPS) setOnboardingStep(s => s + 1)
    else finishOnboarding()
  }

  const handleOnboardingSkip = () => {
    if (onboardingStep < ONBOARDING_STEPS) setOnboardingStep(s => s + 1)
    else finishOnboarding()
  }

  const [eventModal, setEventModal] = useState(null)
  const [eventError, setEventError] = useState(null)
  const [deleteConfirm, setDeleteConfirm] = useState(null)
  const [saved, setSaved] = useState(false)
  const [wasFirstPublish, setWasFirstPublish] = useState(false)

  const [accountTab, setAccountTab] = useState('login')
  const [loginForm, setLoginForm] = useState(EMPTY_LOGIN_FORM)
  const [loginError, setLoginError] = useState('')
  const [loginSaving, setLoginSaving] = useState(false)
  const [passwordForm, setPasswordForm] = useState(EMPTY_PASSWORD_FORM)
  const [passwordError, setPasswordError] = useState('')
  const [passwordSaving, setPasswordSaving] = useState(false)
  const [accountSaved, setAccountSaved] = useState(false)
  const [telegramLinking, setTelegramLinking] = useState(false)
  const [telegramError, setTelegramError] = useState('')
  const [telegramDisconnecting, setTelegramDisconnecting] = useState(false)

  const [placeForm, setPlaceForm] = useState(() => {
    if (!place) return {}
    return {
      ...place,
      photos: place.photos?.length ? place.photos : [''],
      tags: Array.isArray(place.tags) ? place.tags.join(', ') : '',
      collections: Array.isArray(place.collections) ? place.collections : [],
    }
  })

  // places load asynchronously — hydrate the form once the venue's data arrives
  const placeFormInitialized = useRef(!!place)
  useEffect(() => {
    if (place && !placeFormInitialized.current) {
      placeFormInitialized.current = true
      setPlaceForm({
        ...place,
        photos: place.photos?.length ? place.photos : [''],
        tags: Array.isArray(place.tags) ? place.tags.join(', ') : '',
        collections: Array.isArray(place.collections) ? place.collections : [],
      })
    }
  }, [place])

  const isTicketType = TICKET_TYPES.includes(placeForm.type)

  const [boostQuota, setBoostQuota] = useState(null)
  const [boosting, setBoosting] = useState(false)
  const [boostError, setBoostError] = useState('')
  const [statsData, setStatsData] = useState(null)
  const [statsLoading, setStatsLoading] = useState(false)
  const [statsLocked, setStatsLocked] = useState(false)
  const [checkoutError, setCheckoutError] = useState('')
  const [checkingOutTier, setCheckingOutTier] = useState(null)
  const [buyingEventCredit, setBuyingEventCredit] = useState(false)
  const [eventCreditError, setEventCreditError] = useState('')

  // If the user navigates to WayForPay and then hits the browser's back button, some
  // browsers restore this page from bfcache exactly as it was mid-checkout — button
  // stuck disabled forever. Clear the loading state whenever the page is restored this way.
  useEffect(() => {
    const onPageShow = (e) => { if (e.persisted) setCheckingOutTier(null) }
    window.addEventListener('pageshow', onPageShow)
    return () => window.removeEventListener('pageshow', onPageShow)
  }, [])
  const [cancelling, setCancelling] = useState(false)
  const [cancelError, setCancelError] = useState('')
  const hasActiveSub = currentUser?.subscriptionStatus === 'active'
  const hasBookingAccess = BOOKING_REQUIRES_SUBSCRIPTION
    ? ((hasActiveSub && currentUser?.subscriptionTier === 'premium') || !!place?.tableBookingFreeAccess)
    : true
  const eventCredits = currentUser?.eventCredits || 0
  const canCreateEvent = hasActiveSub || eventCredits > 0

  useEffect(() => {
    if (!place?.id) return
    api.get(`/places/${place.id}/boost-quota`).then(setBoostQuota).catch(() => {})
  }, [place?.id])

  useEffect(() => {
    if (tab !== 'stats' || !place?.id) return
    setStatsLoading(true)
    setStatsLocked(false)
    api.get(`/places/${place.id}/stats`)
      .then(data => setStatsData(data))
      .catch(err => {
        if (err.message === 'ANALYTICS_REQUIRES_UPGRADE') setStatsLocked(true)
      })
      .finally(() => setStatsLoading(false))
  }, [tab, place?.id])

  const [bookingFloors, setBookingFloors] = useState([])
  const [bookingLoading, setBookingLoading] = useState(false)
  const [linkCopied, setLinkCopied] = useState(false)

  useEffect(() => {
    if (tab !== 'booking' || !place?.id) return
    setBookingLoading(true)
    api.get(`/table-booking/${place.id}/floors`)
      .then(setBookingFloors)
      .catch(() => {})
      .finally(() => setBookingLoading(false))
  }, [tab, place?.id])

  const bookingTablesCount = bookingFloors.reduce((sum, f) => sum + (f.tableCount || 0), 0)

  const [bookingNoteDraft, setBookingNoteDraft] = useState('')
  const [bookingNoteSaving, setBookingNoteSaving] = useState(false)
  const [bookingNoteSaved, setBookingNoteSaved] = useState(false)
  const bookingNoteInitialized = useRef(false)
  useEffect(() => {
    if (tab === 'booking' && place && !bookingNoteInitialized.current) {
      bookingNoteInitialized.current = true
      setBookingNoteDraft(place.bookingNote || '')
    }
  }, [tab, place])
  const saveBookingNote = async () => {
    setBookingNoteSaving(true)
    try {
      await updatePlace(place.id, { bookingNote: bookingNoteDraft, skipPublish: true })
      setBookingNoteSaved(true)
      setTimeout(() => setBookingNoteSaved(false), 2000)
    } finally {
      setBookingNoteSaving(false)
    }
  }

  const bookingLink = place?.id ? `${publicOrigin()}/book/${place.id}` : ''
  const copyBookingLink = () => {
    // Show the "copied" feedback right away rather than waiting on the
    // clipboard promise — if the browser silently denies clipboard
    // permission (happens in some embedded/automation contexts), the button
    // still gives feedback instead of doing nothing.
    setLinkCopied(true)
    setTimeout(() => setLinkCopied(false), 2000)
    navigator.clipboard?.writeText(bookingLink)?.catch(() => {})
  }

  // ── Instagram auto-draft tab ──────────────────────────────────────────
  const [igStatus, setIgStatus] = useState(null)
  const [igDrafts, setIgDrafts] = useState([])
  const [igLoading, setIgLoading] = useState(false)
  const [igSyncing, setIgSyncing] = useState(false)
  const [igError, setIgError] = useState('')

  const loadInstagramTab = async () => {
    if (!place?.id) return
    setIgLoading(true)
    setIgError('')
    try {
      const status = await api.get(`/instagram/status?placeId=${place.id}`)
      setIgStatus(status)
      if (status.connected) {
        setIgDrafts(await api.get(`/instagram/drafts?placeId=${place.id}`))
      }
    } catch (err) {
      setIgError(err.message)
    } finally {
      setIgLoading(false)
    }
  }

  useEffect(() => {
    if (tab === 'instagram') loadInstagramTab()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, place?.id])

  // Back from Instagram's OAuth redirect — server already stored the
  // connection; this just reflects it without a manual refresh, and strips
  // the query params so re-navigating here doesn't replay the same toast.
  useEffect(() => {
    if (tab !== 'instagram') return
    if (searchParams.get('connected') || searchParams.get('ig_error')) {
      if (searchParams.get('ig_error')) setIgError(t('venueAdmin.igConnectError'))
      loadInstagramTab()
      setSearchParams(prev => { const p = new URLSearchParams(prev); p.delete('connected'); p.delete('ig_error'); return p }, { replace: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, searchParams])

  const handleConnectInstagram = async () => {
    setIgError('')
    try {
      const { url } = await api.get(`/instagram/connect-url?placeId=${place.id}`)
      window.location.href = url
    } catch (err) {
      setIgError(err.message)
    }
  }

  const handleDisconnectInstagram = async () => {
    await api.delete(`/instagram/connections/${place.id}`)
    setIgStatus({ enabled: true, connected: false })
    setIgDrafts([])
  }

  const handleSyncInstagram = async () => {
    setIgSyncing(true)
    setIgError('')
    try {
      const res = await api.post('/instagram/sync', { placeId: place.id })
      setIgDrafts(res.drafts)
    } catch (err) {
      setIgError(err.message)
    } finally {
      setIgSyncing(false)
    }
  }

  const openDraftInModal = (draft) => {
    setEventModal({
      title: draft.title || '',
      description: draft.description || '',
      date: draft.date || '',
      time: draft.time || '19:00',
      endDate: draft.end_date || '',
      endTime: draft.end_time || '',
      price: draft.price || 0,
      type: draft.type || 'live_music',
      image: draft.image || '',
      _draftId: draft.id,
    })
  }

  const handleRejectDraft = async (draftId) => {
    await api.post(`/instagram/drafts/${draftId}/reject`, {})
    setIgDrafts(prev => prev.filter(d => d.id !== draftId))
  }

  const handleBoost = async () => {
    if (!place) return
    setBoosting(true)
    setBoostError('')
    try {
      const updated = await api.post(`/places/${place.id}/boost`, {})
      setPlaceForm(f => ({ ...f, topUntil: updated.topUntil, boostedAt: updated.boostedAt }))
      const quota = await api.get(`/places/${place.id}/boost-quota`)
      setBoostQuota(quota)
    } catch (err) {
      setBoostError(err.message)
    } finally {
      setBoosting(false)
    }
  }

  const handleCancelPlan = async () => {
    if (!window.confirm(t('venueAdmin.cancelPlanConfirm'))) return
    setCancelling(true)
    setCancelError('')
    try {
      await api.post('/subscriptions/cancel', {})
      await refreshCurrentUser()
    } catch (err) {
      setCancelError(err.message || t('venueAdmin.cancelPlanError'))
    } finally {
      setCancelling(false)
    }
  }

  const handleChoosePlan = async (tierKey) => {
    setCheckingOutTier(tierKey)
    setCheckoutError('')
    try {
      const { action, fields } = await api.post('/subscriptions/checkout', { tier: tierKey })
      const form = document.createElement('form')
      form.method = 'POST'
      form.action = action
      Object.entries(fields).forEach(([key, value]) => {
        const input = document.createElement('input')
        input.type = 'hidden'
        input.name = key
        input.value = value
        form.appendChild(input)
      })
      document.body.appendChild(form)
      form.submit()
    } catch (err) {
      setCheckoutError(err.message)
      setCheckingOutTier(null)
    }
  }

  const handleBuyEventCredit = async () => {
    setBuyingEventCredit(true)
    setEventCreditError('')
    try {
      const { action, fields } = await api.post('/subscriptions/checkout-event', {})
      const form = document.createElement('form')
      form.method = 'POST'
      form.action = action
      Object.entries(fields).forEach(([key, value]) => {
        const input = document.createElement('input')
        input.type = 'hidden'
        input.name = key
        input.value = value
        form.appendChild(input)
      })
      document.body.appendChild(form)
      form.submit()
    } catch (err) {
      setEventCreditError(err.message)
      setBuyingEventCredit(false)
    }
  }

  const setField = (k, v) => setPlaceForm(f => ({ ...f, [k]: v }))

  const handleSavePlace = async (e) => {
    e.preventDefault()
    const firstPublish = !place.published
    const data = {
      ...placeForm,
      photos: (placeForm.photos || []).filter(Boolean),
      tags: placeForm.tags ? placeForm.tags.split(',').map(t => t.trim()).filter(Boolean) : [],
      rating: placeForm.rating ? parseFloat(placeForm.rating) : undefined,
    }
    const updated = await updatePlace(place.id, data)
    setPlaceForm(f => ({ ...f, ...updated, tags: Array.isArray(updated.tags) ? updated.tags.join(', ') : '', collections: Array.isArray(updated.collections) ? updated.collections : [] }))
    setWasFirstPublish(firstPublish)
    setSaved(true)
    setTimeout(() => setSaved(false), 3000)
  }

  const handleSaveEvent = async (data) => {
    // Approving an Instagram draft reuses this exact same "create event" path
    // (same subscription/credit checks, same validation) — the only extra
    // step is telling the server afterward which draft to retire so it stops
    // showing up as still-pending. Never sent to /api/events itself.
    const { _draftId, ...eventData } = data
    try {
      if (eventData.id) await updateEvent(eventData.id, eventData)
      else {
        await addEvent(eventData)
        // A credit-funded event just spent that credit server-side — resync
        // so the gate/counter reflect it without a manual page reload.
        if (!hasActiveSub) await refreshCurrentUser().catch(() => null)
      }
      if (_draftId) {
        await api.post(`/instagram/drafts/${_draftId}/approve`, {}).catch(() => null)
        setIgDrafts(prev => prev.filter(d => d.id !== _draftId))
      }
      setEventModal(null)
    } catch (err) {
      if (err.message === 'SUBSCRIPTION_REQUIRED') {
        // The locally cached subscription status was stale (e.g. it expired
        // since login) — the server correctly rejected the save; resync so
        // the "Додати" button/gate reflect the real state, and close the
        // form instead of leaving it stuck with no feedback.
        await refreshCurrentUser().catch(() => null)
        setEventModal(null)
        setEventError(t('venueAdmin.subRequiredText'))
      } else {
        setEventError(err.message || t('venueAdmin.saveEventError'))
      }
      setTimeout(() => setEventError(null), 5000)
    }
  }

  const handleDeleteEvent = async () => {
    if (deleteConfirm) await deleteEvent(deleteConfirm.id)
    setDeleteConfirm(null)
  }

  const handleLogout = () => { logout(); navigate('/') }

  const setLoginField = (k, v) => setLoginForm(f => ({ ...f, [k]: v }))
  const setPasswordField = (k, v) => setPasswordForm(f => ({ ...f, [k]: v }))

  const showAccountSaved = () => {
    setAccountSaved(true)
    setTimeout(() => setAccountSaved(false), 3000)
  }

  const handleSaveLogin = async (e) => {
    e.preventDefault()
    setLoginError('')

    const newUsername = loginForm.username.trim()
    if (!loginForm.currentPassword) return setLoginError(t('venueAdmin.errCurrentPasswordRequired'))
    if (!newUsername) return setLoginError(t('venueAdmin.errNothingToChange'))

    setLoginSaving(true)
    try {
      await api.put(`/users/${currentUser.id}`, {
        currentPassword: loginForm.currentPassword,
        username: newUsername,
      })
      setLoginForm(EMPTY_LOGIN_FORM)
      showAccountSaved()
    } catch (err) {
      setLoginError(err.message)
    } finally {
      setLoginSaving(false)
    }
  }

  const handleSavePassword = async (e) => {
    e.preventDefault()
    setPasswordError('')

    const newPassword = passwordForm.newPassword
    if (!passwordForm.currentPassword) return setPasswordError(t('venueAdmin.errCurrentPasswordRequired'))
    if (!newPassword) return setPasswordError(t('venueAdmin.errNothingToChange'))
    if (newPassword.length < 6) return setPasswordError(t('venueAdmin.errPasswordLen'))
    if (newPassword !== passwordForm.confirmPassword) return setPasswordError(t('venueAdmin.errPasswordMismatch'))

    setPasswordSaving(true)
    try {
      await api.put(`/users/${currentUser.id}`, {
        currentPassword: passwordForm.currentPassword,
        password: newPassword,
      })
      setPasswordForm(EMPTY_PASSWORD_FORM)
      showAccountSaved()
    } catch (err) {
      setPasswordError(err.message)
    } finally {
      setPasswordSaving(false)
    }
  }

  // Opens the bot in a new tab and starts polling refreshCurrentUser — the
  // link only actually connects once the owner taps "Start" over there, and
  // that happens asynchronously outside this tab, so there's no single event
  // to react to.
  const handleConnectTelegram = async () => {
    setTelegramError('')
    setTelegramLinking(true)
    try {
      const { url } = await api.get('/telegram/link-owner')
      window.open(url, '_blank', 'noopener')
      let attempts = 0
      const poll = setInterval(async () => {
        attempts++
        const user = await refreshCurrentUser().catch(() => null)
        if (user?.telegramLinked || attempts >= 20) {
          clearInterval(poll)
          setTelegramLinking(false)
        }
      }, 3000)
    } catch (err) {
      setTelegramError(err.message === 'TELEGRAM_NOT_CONFIGURED' ? t('venueAdmin.telegramNotConfigured') : t('venueAdmin.telegramError'))
      setTelegramLinking(false)
    }
  }

  const handleDisconnectTelegram = async () => {
    setTelegramError('')
    setTelegramDisconnecting(true)
    try {
      await api.delete('/telegram/link-owner')
      await refreshCurrentUser().catch(() => null)
    } catch {
      setTelegramError(t('venueAdmin.telegramDisconnectError'))
    } finally {
      setTelegramDisconnecting(false)
    }
  }

  if (!place) {
    return (
      <div className="container" style={{ padding: '64px 24px', textAlign: 'center' }}>
        <h2>{t('venueAdmin.notFoundTitle')}</h2>
        <p style={{ color: 'var(--text-2)', marginTop: 8 }}>{t('venueAdmin.notFoundText')}</p>
      </div>
    )
  }

  if (thankYouVisible) {
    const state = paymentActivated ? 'active' : (paymentFailed ? 'failed' : (paymentPending ? 'pending' : 'delayed'))
    const suffix = { active: '', pending: 'Pending', failed: 'Failed', delayed: 'Delayed' }[state]
    const icon = { active: '✓', pending: <span className="va-thankyou__spinner" />, failed: '✕', delayed: '!' }[state]
    return (
      <div className="va-thankyou">
        <div className="va-thankyou__card">
          <div className={`va-thankyou__icon va-thankyou__icon--${state}`}>
            {icon}
          </div>
          <h1 className="va-thankyou__title">{t(`venueAdmin.thankYou${suffix}Title`)}</h1>
          <p className="va-thankyou__text">
            {t(state === 'active' && paymentTier === 'event' ? 'venueAdmin.thankYouEventText' : `venueAdmin.thankYou${suffix}Text`)}
          </p>
          {paymentFailed && paymentFailReason && (
            <p className="va-thankyou__reason">{t('venueAdmin.thankYouFailedReason', paymentFailReason)}</p>
          )}
          <button className="btn btn-dark va-thankyou__btn" onClick={handleContinueToAccount}>
            {t(paymentFailed ? 'venueAdmin.thankYouFailedBtn' : 'venueAdmin.thankYouBtn')}
          </button>
        </div>
      </div>
    )
  }

  if (onboardingVisible) {
    const progress = Math.round((onboardingStep / ONBOARDING_STEPS) * 100)
    return (
      <div className="va-onboarding">
        <div className="va-onboarding__card">
          <div className="va-onboarding__head">
            <span className="va-onboarding__logo">VIEW</span>
            <span className="va-onboarding__step-of">{t('venueAdmin.onboardingStepOf', onboardingStep, ONBOARDING_STEPS)}</span>
          </div>
          <div className="va-onboarding__progress-track">
            <div className="va-onboarding__progress-bar" style={{ width: `${progress}%` }} />
          </div>
          <div className="va-onboarding__progress-pct">{progress}%</div>

          <div key={onboardingStep} className="va-onboarding__step">
            {onboardingStep === 1 && (
              <>
                <h1 className="va-onboarding__title">{t('venueAdmin.onboardingStep1Title')}</h1>
                <p className="va-onboarding__sub">{t('venueAdmin.onboardingStep1Sub')}</p>
                <div className="va-field-group">
                  <div className="va-field va-field--full">
                    <label className="va-label">{t('venueAdmin.fieldName')}</label>
                    <input className="input"
                      value={placeForm.name === 'Мій заклад' ? '' : (placeForm.name || '')}
                      placeholder={t('venueAdmin.onboardingNamePh')}
                      onChange={e => setField('name', e.target.value)} />
                  </div>
                </div>
                <div className="va-field-group">
                  <div className="va-field">
                    <label className="va-label">{t('venueAdmin.fieldType')}</label>
                    <select className="input" value={placeForm.type || 'restaurant'} onChange={e => setField('type', e.target.value)}>
                      {Object.keys(PLACE_TYPES).map(k => <option key={k} value={k}>{t(`placeTypes.${k}`)}</option>)}
                    </select>
                    {placeForm.type === 'other' && (
                      <input className="input" style={{ marginTop: 6 }}
                        placeholder={t('venueAdmin.customTypePh')}
                        value={placeForm.customType || ''}
                        onChange={e => setField('customType', e.target.value)} />
                    )}
                  </div>
                  <div className="va-field">
                    <label className="va-label">{t('venueAdmin.fieldCity')}</label>
                    <select className="input" value={placeForm.city || ''} onChange={e => setField('city', e.target.value)}>
                      {CITIES.map(c => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                </div>
                <div className="va-field-group">
                  <div className="va-field va-field--full">
                    <label className="va-label">{t('venueAdmin.fieldAddress')}</label>
                    <AddressListInput key={placeForm.id || 'new'} value={placeForm.address} onChange={v => setField('address', v)} />
                  </div>
                </div>
                {!TICKET_TYPES.includes(placeForm.type) && (
                  <div className="va-field-group">
                    <div className="va-field va-field--full">
                      <label className="va-label">{t('venueAdmin.fieldCuisine')}</label>
                      <CuisineSelect value={placeForm.cuisine} onChange={v => setField('cuisine', v)} />
                    </div>
                  </div>
                )}
              </>
            )}

            {onboardingStep === 2 && (
              <>
                <h1 className="va-onboarding__title">{t('venueAdmin.onboardingStep2Title')}</h1>
                <p className="va-onboarding__sub">{t('venueAdmin.onboardingStep2Sub')}</p>
                <PhotoGridInput value={placeForm.photos || ['']} onChange={v => setField('photos', v.length ? v : [''])} />
              </>
            )}

            {onboardingStep === 3 && (
              <>
                <h1 className="va-onboarding__title">{t('venueAdmin.onboardingStep3Title')}</h1>
                <p className="va-onboarding__sub">{t('venueAdmin.onboardingStep3Sub')}</p>
                <div className="va-form-grid">
                  <div className="va-field">
                    <label className="va-label">{t('venueAdmin.fieldInstagram')}</label>
                    <input className="input" type="url" value={placeForm.instagramUrl || ''} onChange={e => setField('instagramUrl', e.target.value)} placeholder="https://instagram.com/..." />
                  </div>
                  <div className="va-field">
                    <label className="va-label">{t('venueAdmin.fieldFacebook')}</label>
                    <input className="input" type="url" value={placeForm.facebookUrl || ''} onChange={e => setField('facebookUrl', e.target.value)} placeholder="https://facebook.com/..." />
                  </div>
                  <div className="va-field">
                    <label className="va-label">{t('venueAdmin.fieldTiktok')}</label>
                    <input className="input" type="url" value={placeForm.tiktokUrl || ''} onChange={e => setField('tiktokUrl', e.target.value)} placeholder="https://tiktok.com/@..." />
                  </div>
                  <div className="va-field">
                    <label className="va-label">{t('venueAdmin.fieldTelegram')}</label>
                    <input className="input" type="url" value={placeForm.telegramUrl || ''} onChange={e => setField('telegramUrl', e.target.value)} placeholder="https://t.me/..." />
                  </div>
                </div>
                <div className="va-onboarding__collections-title">{t('venueAdmin.sectionCollections')}</div>
                <div className="va-marks">
                  {COLLECTIONS.map(c => {
                    const checked = Array.isArray(placeForm.collections) && placeForm.collections.includes(c.slug)
                    return (
                      <label key={c.slug} className={`va-mark-check ${checked ? 'checked' : ''}`}>
                        <input type="checkbox" checked={checked} onChange={() => setField('collections', checked
                          ? placeForm.collections.filter(s => s !== c.slug)
                          : [...(placeForm.collections || []), c.slug])} />
                        <span className="va-mark-check__icon">{c.icon}</span>
                        <span>{t(`collectionsList.${c.slug}`)}</span>
                      </label>
                    )
                  })}
                </div>
              </>
            )}
          </div>

          <div className="va-onboarding__actions">
            <button type="button" className="va-onboarding__skip" onClick={handleOnboardingSkip}>
              {onboardingStep < ONBOARDING_STEPS ? t('venueAdmin.onboardingSkip') : t('venueAdmin.onboardingSkipToDashboard')}
            </button>
            {/* Was hidden on the last step back when that step was plan-selection
                (choosing a plan itself finished onboarding) — now the last step
                collects real form data, so it needs its own save-and-finish action
                instead of only the no-save "Skip" button above. */}
            <button type="button" className="btn btn-dark va-onboarding__next" onClick={handleOnboardingNext} disabled={onboardingSaving}>
              {onboardingSaving
                ? t('venueAdmin.onboardingSaving')
                : (onboardingStep < ONBOARDING_STEPS ? t('venueAdmin.onboardingNext') : t('venueAdmin.onboardingFinish'))}
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="va-page">
      {/* Topbar */}
      <div className="va-topbar">
        <div className="container va-topbar__inner">
          <div className="va-topbar__info">
            <span className="va-topbar__logo">VIEW</span>
            <span className="va-topbar__sep">·</span>
            <span className="va-topbar__name">{place.name}</span>
          </div>
          <div className="va-topbar__actions">
            <Link to={`/place/${place.id}`} className="btn btn-outline btn-sm text-white" target="_blank">
              {t('venueAdmin.viewPage')}
            </Link>
            <button className="va-logout" onClick={handleLogout}>{t('venueAdmin.logout')}</button>
          </div>
        </div>
      </div>

      {/* Unpublished banner */}
      {!place.published && (
        <div className="va-unpublished-banner">
          <div className="container va-unpublished-banner__inner">
            <span className="va-unpublished-banner__dot" />
            <span>{t('venueAdmin.unpublishedBanner')}</span>
          </div>
        </div>
      )}

      <div className="container va-body">
        {/* Nav */}
        <div className="va-nav">
          <button className={`va-nav-item ${tab === 'place' ? 'active' : ''}`} onClick={() => setTab('place')}>
            {t('venueAdmin.tabVenue')}
          </button>
          <button className={`va-nav-item ${tab === 'boost' ? 'active' : ''}`} onClick={() => setTab('boost')}>
            {t('venueAdmin.tabBoost')}
          </button>
          <button className={`va-nav-item ${tab === 'events' ? 'active' : ''}`} onClick={() => setTab('events')}>
            {t('venueAdmin.tabEvents')}
            <span className="va-nav-item__count">{myEvents.length}</span>
          </button>
          <button className={`va-nav-item ${tab === 'stats' ? 'active' : ''}`} onClick={() => setTab('stats')}>
            {t('venueAdmin.tabStats')}
          </button>
          <button className={`va-nav-item ${tab === 'booking' ? 'active' : ''}`} onClick={() => setTab('booking')}>
            {t('venueAdmin.tabBooking')}
          </button>
          <button className={`va-nav-item ${tab === 'instagram' ? 'active' : ''}`} onClick={() => setTab('instagram')}>
            {t('venueAdmin.tabInstagram')}
            {igDrafts.length > 0 && <span className="va-nav-item__count">{igDrafts.length}</span>}
          </button>
          <button className={`va-nav-item ${tab === 'account' ? 'active' : ''}`} onClick={() => setTab('account')}>
            {t('venueAdmin.tabAccount')}
          </button>
          <button className={`va-nav-item web-only ${tab === 'subscription' ? 'active' : ''}`} onClick={() => setTab('subscription')}>
            {t('venueAdmin.tabSubscription')}
          </button>
        </div>

        <div className="va-content">
        {/* Tab: Boost */}
        {tab === 'boost' && (
          <>
            <div className="va-boost-card">
              <div className="va-boost-card__info">
                <div className="va-boost-card__title">🚀 {t('venueAdmin.sectionBoost')}</div>
                <p className="va-boost-card__hint">{t('venueAdmin.boostHint')}</p>
                {boostQuota && (
                  boostQuota.limit === 0 ? (
                    <p className="va-boost-card__locked">{t('venueAdmin.boostLocked')} — {t('venueAdmin.boostLockedHint')}</p>
                  ) : (
                    <p className="va-boost-card__quota">{t('venueAdmin.boostQuotaText', boostQuota.used, boostQuota.limit)}</p>
                  )
                )}
                {boostError && <p className="va-boost-card__error">{boostError}</p>}
              </div>
              <div className="va-boost-card__action">
                {boostQuota?.topUntil && boostQuota.topUntil > Date.now() ? (
                  <span className="va-boost-card__active">
                    {t('venueAdmin.boostActiveUntil', new Date(boostQuota.topUntil).toLocaleString(lang === 'uk' ? 'uk-UA' : 'en-US', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }))}
                  </span>
                ) : (
                  <button
                    type="button"
                    className="btn btn-dark"
                    onClick={handleBoost}
                    disabled={boosting || !boostQuota || boostQuota.limit === 0 || boostQuota.remaining <= 0}
                  >
                    {t('venueAdmin.boostButton')}
                  </button>
                )}
              </div>
            </div>
          </>
        )}

        {/* Tab: Place */}
        {tab === 'place' && (
          <>
            <div className="va-section">
            <div className="va-section__head">
              <h2>{t('venueAdmin.editVenueTitle')}</h2>
            </div>
            <form onSubmit={handleSavePlace}>

              {/* ── Group 1: Основна інформація ── */}
              <div className="va-form-section">
                <div className="va-form-section__title">{t('venueAdmin.sectionMain')}</div>
                <div className="va-form-grid">
                  <div className="va-field va-field--full">
                    <label className="va-label">{t('venueAdmin.fieldName')}</label>
                    <input className="input" required value={placeForm.name || ''}
                      onChange={e => setField('name', e.target.value)} />
                  </div>
                  <div className="va-field">
                    <label className="va-label">{t('venueAdmin.fieldType')}</label>
                    <select className="input" value={placeForm.type || 'restaurant'}
                      onChange={e => setField('type', e.target.value)}>
                      {Object.keys(PLACE_TYPES).map(k => <option key={k} value={k}>{t(`placeTypes.${k}`)}</option>)}
                    </select>
                    {placeForm.type === 'other' && (
                      <input className="input" style={{ marginTop: 6 }}
                        placeholder={t('venueAdmin.customTypePh')}
                        value={placeForm.customType || ''}
                        onChange={e => setField('customType', e.target.value)} />
                    )}
                  </div>
                  <div className="va-field">
                    <label className="va-label">{t('venueAdmin.fieldCity')}</label>
                    <select className="input" value={placeForm.city || ''}
                      onChange={e => setField('city', e.target.value)}>
                      {CITIES.map(c => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                  <div className="va-field va-field--full">
                    <label className="va-label">{t('venueAdmin.fieldAddress')}</label>
                    <AddressListInput key={placeForm.id || 'new'} value={placeForm.address} onChange={v => setField('address', v)} />
                  </div>
                  <div className="va-field va-field--full">
                    <label className="va-label">{t('venueAdmin.fieldDescription')}</label>
                    <textarea className="input textarea" rows={4}
                      value={placeForm.description || ''}
                      onChange={e => setField('description', e.target.value)} />
                  </div>
                </div>
              </div>

              {/* ── Group: Відкриття закладу ── */}
              <div className="va-form-section">
                <div className="va-form-section__title">{t('venueAdmin.sectionOpening')}</div>
                <label className="toggle-switch">
                  <input
                    type="checkbox"
                    checked={!!placeForm.openingSoon}
                    onChange={e => setField('openingSoon', e.target.checked)}
                  />
                  <span className="toggle-switch__track" />
                  <span className="toggle-switch__label">{t('venueAdmin.openingSoonToggle')}</span>
                </label>
                {placeForm.openingSoon && (
                  <div className="va-field" style={{ marginTop: 14, maxWidth: 240 }}>
                    <label className="va-label">{t('venueAdmin.fieldOpeningDate')}</label>
                    <input className="input" type="date" value={placeForm.openingDate || ''}
                      onChange={e => setField('openingDate', e.target.value)} />
                  </div>
                )}
              </div>

              {/* ── Group 2: Контакти та деталі ── */}
              <div className="va-form-section">
                <div className="va-form-section__title">{t('venueAdmin.sectionContacts')}</div>
                <div className="va-form-grid">
                  <div className="va-field">
                    <label className="va-label">{t('venueAdmin.fieldPhone')}</label>
                    <input className="input" value={placeForm.phone || ''}
                      onChange={e => setField('phone', e.target.value)} placeholder={t('venueAdmin.phonePh')} />
                  </div>
                  {!isTicketType && (
                    <div className="va-field">
                      <label className="va-label">{t('venueAdmin.fieldCuisine')}</label>
                      <CuisineSelect value={placeForm.cuisine} onChange={v => setField('cuisine', v)} />
                    </div>
                  )}
                  <div className="va-field">
                    <label className="va-label">{t('venueAdmin.fieldWorkingHours')}</label>
                    <input className="input" value={placeForm.workingHours || ''}
                      onChange={e => setField('workingHours', e.target.value)}
                      placeholder={t('venueAdmin.workingHoursPh')} />
                  </div>
                  <div className="va-field">
                    <label className="va-label">{t('venueAdmin.fieldWebsite')}</label>
                    <input className="input" type="url" value={placeForm.website || ''}
                      onChange={e => setField('website', e.target.value)} placeholder="https://" />
                  </div>
                  <div className="va-field">
                    <label className="va-label">{t('venueAdmin.fieldMenuUrl')}</label>
                    <input className="input" type="url" value={placeForm.menuUrl || ''}
                      onChange={e => setField('menuUrl', e.target.value)} placeholder={t('venueAdmin.menuUrlPh')} />
                  </div>
                </div>
              </div>

              {/* ── Group: Бронювання / Квитки ── */}
              {!isTicketType && (
                <div className="va-form-section">
                  <div className="va-form-section__title">{t('venueAdmin.sectionBooking')}</div>
                  <label className="toggle-switch">
                    <input
                      type="checkbox"
                      checked={!!placeForm.bookingEnabled}
                      onChange={e => setField('bookingEnabled', e.target.checked)}
                    />
                    <span className="toggle-switch__track" />
                    <span className="toggle-switch__label">{t('venueAdmin.bookingToggle')}</span>
                  </label>
                  {placeForm.bookingEnabled && (
                    <div className="va-field" style={{ marginTop: 14, maxWidth: 320 }}>
                      <label className="va-label">{t('venueAdmin.fieldBookingPhone')}</label>
                      <input className="input" type="tel" required={!!placeForm.bookingEnabled}
                        value={placeForm.bookingPhone || ''}
                        onChange={e => setField('bookingPhone', e.target.value)}
                        placeholder={t('venueAdmin.phonePh')} />
                    </div>
                  )}
                </div>
              )}
              {isTicketType && (
                <div className="va-form-section">
                  <div className="va-form-section__title">{t('venueAdmin.sectionTickets')}</div>
                  <div className="va-field" style={{ maxWidth: 400 }}>
                    <label className="va-label">{t('venueAdmin.fieldTicketsUrl')}</label>
                    <input className="input" type="url"
                      value={placeForm.ticketsUrl || ''}
                      onChange={e => setField('ticketsUrl', e.target.value)}
                      placeholder={t('venueAdmin.ticketsUrlPh')} />
                  </div>
                </div>
              )}

              {/* ── Group: Соціальні мережі ── */}
              <div className="va-form-section">
                <div className="va-form-section__title">{t('venueAdmin.sectionSocials')}</div>
                <div className="va-form-grid">
                  <div className="va-field">
                    <label className="va-label">{t('venueAdmin.fieldInstagram')}</label>
                    <input className="input" type="url" value={placeForm.instagramUrl || ''}
                      onChange={e => setField('instagramUrl', e.target.value)} placeholder="https://instagram.com/..." />
                  </div>
                  <div className="va-field">
                    <label className="va-label">{t('venueAdmin.fieldFacebook')}</label>
                    <input className="input" type="url" value={placeForm.facebookUrl || ''}
                      onChange={e => setField('facebookUrl', e.target.value)} placeholder="https://facebook.com/..." />
                  </div>
                  <div className="va-field">
                    <label className="va-label">{t('venueAdmin.fieldTiktok')}</label>
                    <input className="input" type="url" value={placeForm.tiktokUrl || ''}
                      onChange={e => setField('tiktokUrl', e.target.value)} placeholder="https://tiktok.com/@..." />
                  </div>
                  <div className="va-field">
                    <label className="va-label">{t('venueAdmin.fieldThreads')}</label>
                    <input className="input" type="url" value={placeForm.threadsUrl || ''}
                      onChange={e => setField('threadsUrl', e.target.value)} placeholder="https://threads.net/@..." />
                  </div>
                  <div className="va-field">
                    <label className="va-label">{t('venueAdmin.fieldTelegram')}</label>
                    <input className="input" type="url" value={placeForm.telegramUrl || ''}
                      onChange={e => setField('telegramUrl', e.target.value)} placeholder="https://t.me/..." />
                  </div>
                  <div className="va-field">
                    <label className="va-label">{t('venueAdmin.fieldYoutube')}</label>
                    <input className="input" type="url" value={placeForm.youtubeUrl || ''}
                      onChange={e => setField('youtubeUrl', e.target.value)} placeholder="https://youtube.com/@..." />
                  </div>
                </div>
              </div>

              {/* ── Group: Зручності ── */}
              <div className="va-form-section">
                <div className="va-form-section__title">{t('venueAdmin.sectionAmenities')}</div>
                <div className="va-amenities">
                  <label className="toggle-switch">
                    <input
                      type="checkbox"
                      checked={!!placeForm.petsFriendly}
                      onChange={e => setField('petsFriendly', e.target.checked)}
                    />
                    <span className="toggle-switch__track" />
                    <span className="toggle-switch__label">{t('venueAdmin.petsFriendlyToggle')}</span>
                  </label>
                  <label className="toggle-switch">
                    <input
                      type="checkbox"
                      checked={!!placeForm.kidsRoom}
                      onChange={e => setField('kidsRoom', e.target.checked)}
                    />
                    <span className="toggle-switch__track" />
                    <span className="toggle-switch__label">{t('venueAdmin.kidsRoomToggle')}</span>
                  </label>
                </div>
              </div>

              {/* ── Group: Добірки ── */}
              <div className="va-form-section">
                <div className="va-form-section__title">{t('venueAdmin.sectionCollections')}</div>
                <p className="va-marks-hint">{t('venueAdmin.collectionsHint')}</p>
                <div className="va-marks">
                  {COLLECTIONS.map(c => {
                    const checked = Array.isArray(placeForm.collections) && placeForm.collections.includes(c.slug)
                    return (
                      <label key={c.slug} className={`va-mark-check ${checked ? 'checked' : ''}`}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => setField('collections', checked
                            ? placeForm.collections.filter(s => s !== c.slug)
                            : [...(placeForm.collections || []), c.slug]
                          )}
                        />
                        <span className="va-mark-check__icon">{c.icon}</span>
                        <span>{t(`collectionsList.${c.slug}`)}</span>
                      </label>
                    )
                  })}
                </div>
              </div>

              {/* ── Group 3: Фотографії ── */}
              <div className="va-form-section">
                <div className="va-form-section__title">{t('venueAdmin.sectionPhotos')}</div>
                <PhotoGridInput value={placeForm.photos || ['']} onChange={v => setField('photos', v.length ? v : [''])} />
              </div>

              <div className="va-form-footer">
                <button type="submit" className="btn btn-dark">
                  {place.published ? t('venueAdmin.saveChanges') : t('venueAdmin.saveAndPublish')}
                </button>
              </div>
            </form>
            </div>
          </>
        )}

        {/* Tab: Events */}
        {tab === 'events' && (
          <div className="va-section">
            <div className="va-section__head">
              <h2>{t('venueAdmin.myEventsTitle')}</h2>
              {canCreateEvent && (
                <button className="btn btn-dark btn-sm" onClick={() => setEventModal({})}>
                  {t('venueAdmin.newEvent')}
                </button>
              )}
            </div>

            {!hasActiveSub && eventCredits > 0 && (
              <p className="va-event-credits-note">{t('venueAdmin.eventCreditsAvailable', eventCredits)}</p>
            )}

            {!canCreateEvent && (
              <div className="va-sub-required">
                <p className="va-sub-required__title">{t('venueAdmin.subRequiredTitle')}</p>
                <p className="va-sub-required__text">{t('venueAdmin.subRequiredText')}</p>
                <div className="va-sub-required__actions">
                  <button className="btn btn-dark web-only" onClick={() => setTab('subscription')}>
                    {t('venueAdmin.subRequiredBtn')}
                  </button>
                  <button type="button" className="btn btn-outline web-only" disabled={buyingEventCredit} onClick={handleBuyEventCredit}>
                    {buyingEventCredit ? t('venueAdmin.eventCreditBuying') : t('venueAdmin.eventCreditBuyBtn')}
                  </button>
                </div>
                {eventCreditError && <p className="va-plans-notice va-plans-notice--error">{eventCreditError}</p>}
              </div>
            )}

            {myEvents.length === 0 && canCreateEvent && (
              <div className="va-empty">
                <p>{t('venueAdmin.noEventsText')}</p>
              </div>
            )}

            {myEvents.length > 0 && (
              <div className="va-table-wrap">
                <table className="va-table">
                  <thead>
                    <tr>
                      <th>{t('venueAdmin.thTitle')}</th>
                      <th>{t('venueAdmin.thType')}</th>
                      <th>{t('venueAdmin.thDate')}</th>
                      <th>{t('venueAdmin.thTime')}</th>
                      <th>{t('venueAdmin.thPrice')}</th>
                      <th>{t('venueAdmin.thViews')}</th>
                      <th>{t('venueAdmin.thActions')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {myEvents.map(ev => (
                      <tr key={ev.id}>
                        <td className="va-table__main">{ev.title}</td>
                        <td>
                          <span className={`badge badge-event-${ev.type}`}>
                            {getEventTypeLabel(ev, t)}
                          </span>
                        </td>
                        <td>{ev.date}{ev.endDate && ev.endDate !== ev.date ? ` – ${ev.endDate}` : ''}</td>
                        <td>{formatEventTimeRange(ev, t)}</td>
                        <td>{ev.price === 0 || ev.isDonation ? <span className="va-free">{eventPriceLabel(ev, t)}</span> : eventPriceLabel(ev, t)}</td>
                        <td>👁 {ev.views || 0}</td>
                        <td>
                          <div className="va-actions">
                            <button className="va-btn-icon" onClick={() => setEventModal(ev)}>✏️</button>
                            <button className="va-btn-icon" onClick={() => setDeleteConfirm(ev)}>🗑️</button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Tab: Stats */}
        {tab === 'stats' && (
          <div className="va-section">
            <div className="va-section__head">
              <h2>{t('venueAdmin.statsTitle')}</h2>
            </div>
            {statsLocked && (
              <div className="va-sub-required">
                <p className="va-sub-required__title">{t('venueAdmin.statsLockedTitle')}</p>
                <p className="va-sub-required__text">{t('venueAdmin.statsLockedText')}</p>
                <button className="btn btn-dark web-only" onClick={() => setTab('subscription')}>{t('venueAdmin.subRequiredBtn')}</button>
              </div>
            )}
            {!statsLocked && statsLoading && (
              <div className="va-empty"><p>{t('venueAdmin.statsLoading')}</p></div>
            )}
            {!statsLocked && !statsLoading && statsData && (
              <div style={{ padding: '20px 28px 28px' }}>
                <div className="va-stats-cards">
                  <div className="va-stats-card">
                    <div className="va-stats-card__value">{statsData.total}</div>
                    <div className="va-stats-card__label">{t('venueAdmin.statsTotalViews')}</div>
                  </div>
                  <div className="va-stats-card">
                    <div className="va-stats-card__value">{statsData.last7}</div>
                    <div className="va-stats-card__label">{t('venueAdmin.statsLast7')}</div>
                  </div>
                  <div className="va-stats-card">
                    <div className="va-stats-card__value">{statsData.last30}</div>
                    <div className="va-stats-card__label">{t('venueAdmin.statsLast30')}</div>
                  </div>
                </div>
                <div className="va-stats-chart-title">{t('venueAdmin.statsChartTitle')}</div>
                <div className="va-stats-chart">
                  {(() => {
                    const max = Math.max(1, ...statsData.daily.map(d => d.count))
                    return statsData.daily.map(d => (
                      <div key={d.date} className="va-stats-bar" title={`${new Date(d.date).toLocaleDateString(lang === 'uk' ? 'uk-UA' : 'en-US')}: ${d.count}`}>
                        <div className="va-stats-bar__fill" style={{ height: `${Math.max(Math.round((d.count / max) * 100), d.count > 0 ? 6 : 2)}%` }} />
                        <div className="va-stats-bar__day">{new Date(d.date).getDate()}</div>
                      </div>
                    ))
                  })()}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Tab: Booking */}
        {tab === 'booking' && (
          <div className="va-section">
            <div className="va-section__head">
              <h2>{t('venueAdmin.bookingTabTitle')}</h2>
            </div>

            {!hasBookingAccess && (
              <div className="va-sub-required">
                <p className="va-sub-required__title">{t('venueAdmin.subRequiredTitle')}</p>
                <p className="va-sub-required__text">{t('venueAdmin.bookingSubRequiredText')}</p>
                <button className="btn btn-dark web-only" onClick={() => setTab('subscription')}>
                  {t('venueAdmin.subRequiredBtn')}
                </button>
              </div>
            )}

            {hasBookingAccess && bookingLoading && (
              <div className="va-empty"><p>{t('venueAdmin.statsLoading')}</p></div>
            )}

            {hasBookingAccess && !bookingLoading && bookingFloors.length === 0 && (
              <div className="va-empty va-booking-empty">
                <p className="va-booking-empty__title">{t('venueAdmin.bookingNoLayoutTitle')}</p>
                <p>{t('venueAdmin.bookingNoLayoutText')}</p>
                <button className="btn btn-dark" onClick={() => navigate('/venue/tables')}>
                  {t('venueAdmin.bookingSetupBtn')}
                </button>
              </div>
            )}

            {hasBookingAccess && !bookingLoading && bookingFloors.length > 0 && (
              <div className="va-booking-card">
                <div className="va-booking-card__info">
                  <p className="va-booking-card__count">
                    {t('venueAdmin.bookingFloorsCount', bookingFloors.length)} · {t('venueAdmin.bookingTablesCount', bookingTablesCount)}
                  </p>
                  <label className="va-booking-card__link-label">{t('venueAdmin.bookingPublicLinkLabel')}</label>
                  <div className="va-booking-card__link-row">
                    <input className="input" readOnly value={bookingLink} onClick={e => e.target.select()} />
                    <div className="va-booking-card__copy-wrap">
                      <button
                        type="button"
                        className={`btn btn-outline va-booking-card__copy-btn ${linkCopied ? 'is-copied' : ''}`}
                        onClick={copyBookingLink}
                        title={t('venueAdmin.bookingCopyLink')}
                        aria-label={t('venueAdmin.bookingCopyLink')}
                      >
                        {linkCopied ? (
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
                        ) : (
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>
                        )}
                      </button>
                      {linkCopied && <span className="va-booking-card__copy-toast">{t('venueAdmin.bookingLinkCopied')}</span>}
                    </div>
                  </div>
                </div>
                <div className="va-booking-card__actions">
                  <button className="btn btn-outline" onClick={() => navigate('/venue/tables')}>
                    {t('venueAdmin.bookingEditLayoutBtn')}
                  </button>
                  <a className="btn btn-outline" href={bookingLink} target="_blank" rel="noopener noreferrer">
                    {t('venueAdmin.bookingViewPublicBtn')}
                  </a>
                </div>
              </div>
            )}

            {hasBookingAccess && !bookingLoading && bookingFloors.length > 0 && (
              <div className="va-field va-booking-note">
                <label className="va-label">{t('venueAdmin.fieldBookingNote')}</label>
                <textarea
                  className="input textarea"
                  rows={4}
                  value={bookingNoteDraft}
                  onChange={e => setBookingNoteDraft(e.target.value)}
                  placeholder={t('venueAdmin.bookingNotePh')}
                />
                <button type="button" className="btn btn-outline btn-sm" disabled={bookingNoteSaving} onClick={saveBookingNote}>
                  {bookingNoteSaved ? '✅' : t('common.save')}
                </button>
              </div>
            )}

            {hasBookingAccess && !bookingLoading && bookingFloors.length > 0 && (
              <BookingCalendarView
                placeId={place.id}
                tableBookingPaused={place.tableBookingPaused}
                onTogglePaused={paused => updatePlace(place.id, { tableBookingPaused: paused, skipPublish: true })}
              />
            )}
          </div>
        )}

        {/* Tab: Instagram */}
        {tab === 'instagram' && (
          <div className="va-section">
            <div className="va-section__head">
              <h2>{t('venueAdmin.igTitle')}</h2>
            </div>
            <div style={{ padding: '0 28px 28px' }}>
              <p className="va-plans-sub">{t('venueAdmin.igSub')}</p>

              {igError && <div className="va-plans-notice va-plans-notice--error" style={{ margin: '12px 0' }}>{igError}</div>}

              {igLoading && <div className="va-empty"><p>{t('venueAdmin.statsLoading')}</p></div>}

              {!igLoading && igStatus && !igStatus.enabled && (
                <div className="va-empty"><p>{t('venueAdmin.igNotConfigured')}</p></div>
              )}

              {!igLoading && igStatus?.enabled && !igStatus.connected && (
                <button className="btn btn-dark" onClick={handleConnectInstagram}>{t('venueAdmin.igConnectBtn')}</button>
              )}

              {!igLoading && igStatus?.enabled && igStatus.connected && (
                <>
                  <div className="va-ig-connected">
                    <span className="va-ig-connected__handle">📷 @{igStatus.ig_username}</span>
                    <button type="button" className="btn btn-outline btn-sm" onClick={handleSyncInstagram} disabled={igSyncing}>
                      {igSyncing ? t('venueAdmin.igSyncing') : t('venueAdmin.igSyncBtn')}
                    </button>
                    <button type="button" className="btn btn-outline btn-sm" onClick={handleDisconnectInstagram}>
                      {t('venueAdmin.igDisconnectBtn')}
                    </button>
                  </div>

                  {igDrafts.length === 0 ? (
                    <p className="va-plans-sub" style={{ marginTop: 16 }}>{t('venueAdmin.igNoDrafts')}</p>
                  ) : (
                    <div className="va-ig-drafts">
                      {igDrafts.map(draft => (
                        <div key={draft.id} className="va-ig-draft-card">
                          {draft.image && <img src={draft.image} alt="" className="va-ig-draft-card__img" />}
                          <div className="va-ig-draft-card__body">
                            <strong>{draft.title || t('venueAdmin.igUntitled')}</strong>
                            <span className="va-ig-draft-card__meta">{draft.date} {draft.time !== 'allday' ? draft.time : ''}</span>
                            {draft.source_permalink && (
                              <a href={draft.source_permalink} target="_blank" rel="noopener noreferrer">{t('venueAdmin.igViewPost')}</a>
                            )}
                          </div>
                          <div className="va-ig-draft-card__actions">
                            <button type="button" className="btn btn-dark btn-sm" onClick={() => openDraftInModal(draft)}>
                              {t('venueAdmin.igApproveBtn')}
                            </button>
                            <button type="button" className="btn btn-outline btn-sm" onClick={() => handleRejectDraft(draft.id)}>
                              {t('venueAdmin.igRejectBtn')}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {/* Tab: Account */}
        {tab === 'account' && (
          <div className="va-section">
            <div className="va-section__head">
              <h2>{t('venueAdmin.accountTitle')}</h2>
            </div>

            <div className="va-subtabs">
              <button className={`va-subtab ${accountTab === 'login' ? 'active' : ''}`} onClick={() => setAccountTab('login')}>
                {t('venueAdmin.subTabLogin')}
              </button>
              <button className={`va-subtab ${accountTab === 'password' ? 'active' : ''}`} onClick={() => setAccountTab('password')}>
                {t('venueAdmin.subTabPassword')}
              </button>
              <button className={`va-subtab ${accountTab === 'telegram' ? 'active' : ''}`} onClick={() => setAccountTab('telegram')}>
                {t('venueAdmin.subTabTelegram')}
              </button>
            </div>

            {accountTab === 'login' && (
              <form onSubmit={handleSaveLogin}>
                <div className="va-form-section">
                  <p className="va-marks-hint">{t('venueAdmin.loginHint')}</p>
                  <div className="va-form-grid">
                    <div className="va-field">
                      <label className="va-label">{t('venueAdmin.fieldCurrentPassword')}</label>
                      <input className="input" type="password" required
                        value={loginForm.currentPassword}
                        onChange={e => setLoginField('currentPassword', e.target.value)} />
                    </div>
                    <div className="va-field">
                      <label className="va-label">{t('venueAdmin.fieldNewUsername')}</label>
                      <input className="input" required value={loginForm.username}
                        onChange={e => setLoginField('username', e.target.value)} />
                    </div>
                  </div>
                  {loginError && <p className="va-account-error">{loginError}</p>}
                </div>
                <div className="va-form-footer">
                  <button type="submit" className="btn btn-dark" disabled={loginSaving}>
                    {t('venueAdmin.saveAccount')}
                  </button>
                </div>
              </form>
            )}

            {accountTab === 'password' && (
              <form onSubmit={handleSavePassword}>
                <div className="va-form-section">
                  <p className="va-marks-hint">{t('venueAdmin.passwordHint')}</p>
                  <div className="va-form-grid">
                    <div className="va-field">
                      <label className="va-label">{t('venueAdmin.fieldCurrentPassword')}</label>
                      <input className="input" type="password" required
                        value={passwordForm.currentPassword}
                        onChange={e => setPasswordField('currentPassword', e.target.value)} />
                    </div>
                    <div />
                    <div className="va-field">
                      <label className="va-label">{t('venueAdmin.fieldNewPassword')}</label>
                      <input className="input" type="password" required value={passwordForm.newPassword}
                        onChange={e => setPasswordField('newPassword', e.target.value)}
                        placeholder={t('venueAdmin.newPasswordPh')} />
                    </div>
                    <div className="va-field">
                      <label className="va-label">{t('venueAdmin.fieldConfirmPassword')}</label>
                      <input className="input" type="password" required value={passwordForm.confirmPassword}
                        onChange={e => setPasswordField('confirmPassword', e.target.value)} />
                    </div>
                  </div>
                  {passwordError && <p className="va-account-error">{passwordError}</p>}
                </div>
                <div className="va-form-footer">
                  <button type="submit" className="btn btn-dark" disabled={passwordSaving}>
                    {t('venueAdmin.saveAccount')}
                  </button>
                </div>
              </form>
            )}

            {accountTab === 'telegram' && (
              <div className="va-form-section">
                <p className="va-marks-hint">{t('venueAdmin.telegramHint')}</p>
                {telegramError && <p className="va-account-error">{telegramError}</p>}
                {currentUser?.telegramLinked ? (
                  <>
                    <p className="va-telegram-status va-telegram-status--on">✅ {t('venueAdmin.telegramConnected')}</p>
                    <button type="button" className="btn btn-outline va-telegram-disconnect" disabled={telegramDisconnecting} onClick={handleDisconnectTelegram}>
                      {telegramDisconnecting ? t('venueAdmin.telegramDisconnecting') : t('venueAdmin.telegramDisconnectBtn')}
                    </button>
                  </>
                ) : (
                  <>
                    <button type="button" className="btn btn-dark" disabled={telegramLinking} onClick={handleConnectTelegram}>
                      {telegramLinking ? t('venueAdmin.telegramWaiting') : t('venueAdmin.telegramConnectBtn')}
                    </button>
                    {telegramLinking && <p className="va-telegram-status">{t('venueAdmin.telegramWaitingHint')}</p>}
                  </>
                )}
              </div>
            )}

            <div style={{ padding: '0 28px 28px' }}>
              <DeleteAccount />
            </div>
          </div>
        )}

        {/* Tab: Subscription */}
        {tab === 'subscription' && (
          <div className="va-section">
            <div className="va-section__head">
              <h2>{t('venueAdmin.subscriptionTitle')}</h2>
            </div>
            <div style={{ padding: '20px 28px 0' }}>
              <p className="va-plans-sub">{t('venueAdmin.subscriptionSub')}</p>
              {hasActiveSub && currentUser?.subscriptionRenewsAt && (
                <p className="va-plans-renewal">
                  {t(currentUser.subscriptionAutoRenew ? 'venueAdmin.nextRenewalOn' : 'venueAdmin.activeUntilCancelled',
                    new Date(currentUser.subscriptionRenewsAt).toLocaleDateString(lang === 'uk' ? 'uk-UA' : 'en-US', { day: '2-digit', month: '2-digit', year: 'numeric' }))}
                </p>
              )}
            </div>
            <div className="va-plans">
              {Object.keys(SUBSCRIPTION_TIERS).map(tierKey => {
                const tierInfo = SUBSCRIPTION_TIERS[tierKey]
                const isCurrent = hasActiveSub && currentUser?.subscriptionTier === tierKey
                const isPopular = tierKey === 'premium'
                return (
                  <div key={tierKey} className={`va-plan-card ${isCurrent ? 'current' : ''} ${isPopular ? 'popular' : ''}`}>
                    {isPopular && <span className="va-plan-card__badge">{t('venueAdmin.popularBadge')}</span>}
                    {isCurrent && !isPopular && <span className="va-plan-card__badge va-plan-card__badge--current">{t('venueAdmin.currentPlanBadge')}</span>}
                    <div className="va-plan-card__name va-plan-card__name--vivid">{t(`subscriptionTiers.${tierKey}`)}</div>
                    <div className="va-plan-card__price">
                      <span className="va-plan-card__price-amount">${tierInfo.price}</span>
                      <span className="va-plan-card__price-period">{t('venueAdmin.perMonth')}</span>
                    </div>
                    <ul className="va-plan-card__features">
                      <li>
                        <span className="va-plan-card__check">✓</span>
                        {tierInfo.eventsPerMonth ? t('venueAdmin.eventsLimitText', tierInfo.eventsPerMonth) : t('venueAdmin.eventsUnlimitedText')}
                      </li>
                      {tierInfo.boostsPerMonth > 0 && (
                        <li>
                          <span className="va-plan-card__check">✓</span>
                          {t('venueAdmin.boostsLimitText', tierInfo.boostsPerMonth)}
                        </li>
                      )}
                      {(tierKey === 'pro' || tierKey === 'premium') && (
                        <li>
                          <span className="va-plan-card__check">✓</span>
                          {t('venueAdmin.analyticsFeatureText')}
                        </li>
                      )}
                      {tierInfo.bookingEnabled && (
                        <li>
                          <span className="va-plan-card__check">✓</span>
                          {t('venueAdmin.bookingFeatureText')}
                        </li>
                      )}
                      <li>
                        <span className="va-plan-card__check">✓</span>
                        {t('venueAdmin.supportFeatureText')}
                      </li>
                    </ul>
                    <button
                      type="button"
                      className={`btn ${isCurrent ? 'btn-outline' : 'btn-dark'} va-plan-card__btn`}
                      disabled={isCurrent || !!checkingOutTier}
                      onClick={() => handleChoosePlan(tierKey)}
                    >
                      {isCurrent ? t('venueAdmin.currentPlanBtn') : t('venueAdmin.choosePlanBtn')}
                    </button>
                  </div>
                )
              })}
            </div>
            {checkoutError && <p className="va-plans-notice va-plans-notice--error">{checkoutError}</p>}
            {hasActiveSub && currentUser?.subscriptionAutoRenew && (
              <div style={{ padding: '0 28px 28px' }}>
                <button type="button" className="btn btn-outline" disabled={cancelling} onClick={handleCancelPlan}>
                  {cancelling ? t('venueAdmin.cancelPlanLoading') : t('venueAdmin.cancelPlanBtn')}
                </button>
                {cancelError && <p className="va-plans-notice va-plans-notice--error">{cancelError}</p>}
              </div>
            )}
          </div>
        )}
        </div>
      </div>

      {/* Modals */}
      {eventModal !== null && (
        <EventModal
          initial={eventModal}
          placeId={place.id}
          onSave={handleSaveEvent}
          onClose={() => setEventModal(null)}
        />
      )}

      {/* Save toast */}
      {saved && (
        <div className="va-toast">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <path d="M20 6L9 17l-5-5"/>
          </svg>
          {wasFirstPublish ? t('venueAdmin.publishedToast') : t('venueAdmin.savedToast')}
        </div>
      )}

      {accountSaved && (
        <div className="va-toast">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <path d="M20 6L9 17l-5-5"/>
          </svg>
          {t('venueAdmin.accountSaved')}
        </div>
      )}

      {eventError && (
        <div className="va-toast va-toast--error">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
          </svg>
          {eventError}
        </div>
      )}

      {deleteConfirm && (
        <div className="va-modal-overlay" onClick={() => setDeleteConfirm(null)}>
          <div className="va-modal va-modal--sm" onClick={e => e.stopPropagation()}>
            <div className="va-modal__head">
              <h2>{t('venueAdmin.deleteEventTitle')}</h2>
              <button className="va-modal__close" onClick={() => setDeleteConfirm(null)}>✕</button>
            </div>
            <div style={{ padding: '20px 24px', fontSize: 14, color: 'var(--text-2)' }}>
              {t('venueAdmin.deleteEventText', deleteConfirm.title)}
            </div>
            <div className="va-modal__foot">
              <button className="btn btn-outline" onClick={() => setDeleteConfirm(null)}>{t('common.cancel')}</button>
              <button className="btn btn-danger" onClick={handleDeleteEvent}>{t('common.delete')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
