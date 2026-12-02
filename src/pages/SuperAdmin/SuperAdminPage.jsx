import { useState, useEffect, useRef } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { useApp } from '../../context/AppContext'
import { useLanguage } from '../../context/LanguageContext'
import { api } from '../../api/client'
import { PLACE_TYPES, EVENT_TYPES, CITIES, CUISINE_LIST, TICKET_TYPES, COLLECTIONS, SUBSCRIPTION_TIERS } from '../../data/initialData'
import { getPlaceTypeLabel } from '../../utils/placeType'
import { getEventTypeLabel } from '../../utils/eventType'
import { ALL_DAY_TIME, isAllDay, formatEventTimeRange, isEventPast } from '../../utils/eventTime'
import { eventPriceLabel } from '../../utils/eventPrice'
import { kyivDateString } from '../../utils/kyivDate'
import SearchableSelect from '../../components/SearchableSelect/SearchableSelect'
import './SuperAdminPage.css'

const EMPTY_PLACE = {
  name: '', type: 'restaurant', city: CITIES[0], address: '',
  description: '', cuisine: '', phone: '', workingHours: '',
  website: '', menuUrl: '', photos: [''], tags: '', collections: [], rating: '',
  petsFriendly: false, kidsRoom: false, ticketsUrl: '', customType: '',
  openingSoon: false, openingDate: '',
  instagramUrl: '', facebookUrl: '', tiktokUrl: '', threadsUrl: '', telegramUrl: '', youtubeUrl: '',
}
const EMPTY_EVENT = {
  placeId: '', title: '', description: '', date: '',
  time: '19:00', type: 'live_music', price: 0, image: '', customType: '', registrationUrl: null, address: '',
  endDate: '', endTime: '',
  isDonation: false, donationMinAmount: '',
}
const EMPTY_ACCOUNT = { name: '', username: '', password: '', placeId: '' }
const EMPTY_BANNER = {
  title: '', subtitle: '', image: '', linkSlug: COLLECTIONS[0]?.slug || '',
  bgColor: '#1a1a1a', sortOrder: 0,
}
const EMPTY_CURATED = {
  title: '', authorName: '', authorRole: '', authorAvatar: '', authorAvatarPosition: '50% 50%',
  coverImage: '', icon: '', placeIds: [], sortOrder: 0,
}

// ── Reusable Modal ───────────────────────────────────────────────────────────
function Modal({ title, onClose, children, size }) {
  return (
    <div className="sa-overlay" onClick={onClose}>
      <div className={`sa-modal ${size === 'sm' ? 'sa-modal--sm' : ''}`} onClick={e => e.stopPropagation()}>
        <div className="sa-modal__head">
          <h2>{title}</h2>
          <button className="sa-modal__close" onClick={onClose}>✕</button>
        </div>
        {children}
      </div>
    </div>
  )
}

// ── Image Upload Input ───────────────────────────────────────────────────────
function ImageInput({ value, onChange, placeholder }) {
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
    } catch { /* silently fail */ }
    finally { setUploading(false) }
  }

  return (
    <div className="sa-img-input">
      {value && (
        <div className="sa-img-preview">
          <img src={value} alt="" />
          <button type="button" className="sa-img-remove" onClick={() => onChange('')}>✕</button>
        </div>
      )}
      <div className="sa-img-controls">
        <input
          className="input"
          type="text"
          value={value}
          onChange={e => onChange(e.target.value)}
          placeholder={placeholder || 'https://...'}
          style={{ flex: 1 }}
        />
        <button
          type="button"
          className="sa-upload-btn"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
        >
          {uploading ? '...' : t('superAdmin.uploadFile')}
        </button>
        <input ref={inputRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={handleFile} />
      </div>
    </div>
  )
}

// ── Avatar focal-point picker — drag the marker to pick what shows in the
// round avatar crop (stored as a CSS object-position string, e.g. "62% 30%") ──
function AvatarPositionPicker({ src, value, onChange }) {
  const { t } = useLanguage()
  const boxRef = useRef()
  const [dragging, setDragging] = useState(false)
  const position = value || '50% 50%'
  const [px, py] = position.split(' ').map(v => parseFloat(v) || 50)

  const setFromEvent = (e) => {
    const rect = boxRef.current.getBoundingClientRect()
    const point = e.touches ? e.touches[0] : e
    const x = Math.min(100, Math.max(0, ((point.clientX - rect.left) / rect.width) * 100))
    const y = Math.min(100, Math.max(0, ((point.clientY - rect.top) / rect.height) * 100))
    onChange(`${x.toFixed(0)}% ${y.toFixed(0)}%`)
  }

  useEffect(() => {
    if (!dragging) return
    const onMove = (e) => setFromEvent(e)
    const onUp = () => setDragging(false)
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    window.addEventListener('touchmove', onMove)
    window.addEventListener('touchend', onUp)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      window.removeEventListener('touchmove', onMove)
      window.removeEventListener('touchend', onUp)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dragging])

  if (!src) return null

  return (
    <div className="sa-avatar-pos">
      <div
        className="sa-avatar-pos__box"
        ref={boxRef}
        onMouseDown={e => { setDragging(true); setFromEvent(e) }}
        onTouchStart={e => { setDragging(true); setFromEvent(e) }}
      >
        <img src={src} alt="" style={{ objectPosition: position }} draggable={false} />
        <span className="sa-avatar-pos__marker" style={{ left: `${px}%`, top: `${py}%` }} />
      </div>
      <div className="sa-avatar-pos__side">
        <div className="sa-avatar-pos__preview">
          <img src={src} alt="" style={{ objectPosition: position }} draggable={false} />
        </div>
        <p className="sa-avatar-pos__hint">{t('superAdmin.avatarPositionHint')}</p>
      </div>
    </div>
  )
}

// ── Place Stats (view analytics — superadmin bypasses the Standard/Pro gate) ──
function PlaceStats({ placeId }) {
  const { t, lang } = useLanguage()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    api.get(`/places/${placeId}/stats`).then(setData).catch(err => setError(err.message))
  }, [placeId])

  if (error) return <div className="sa-modal-body"><p className="sa-empty">{error}</p></div>
  if (!data) return <div className="sa-modal-body"><p className="sa-empty">{t('venueAdmin.statsLoading')}</p></div>

  const max = Math.max(1, ...data.daily.map(d => d.count))

  return (
    <div className="sa-modal-body">
      <div className="va-stats-cards">
        <div className="va-stats-card">
          <div className="va-stats-card__value">{data.total}</div>
          <div className="va-stats-card__label">{t('venueAdmin.statsTotalViews')}</div>
        </div>
        <div className="va-stats-card">
          <div className="va-stats-card__value">{data.last7}</div>
          <div className="va-stats-card__label">{t('venueAdmin.statsLast7')}</div>
        </div>
        <div className="va-stats-card">
          <div className="va-stats-card__value">{data.last30}</div>
          <div className="va-stats-card__label">{t('venueAdmin.statsLast30')}</div>
        </div>
      </div>
      <div className="va-stats-chart-title">{t('venueAdmin.statsChartTitle')}</div>
      <div className="va-stats-chart">
        {data.daily.map(d => (
          <div key={d.date} className="va-stats-bar" title={`${new Date(d.date).toLocaleDateString(lang === 'uk' ? 'uk-UA' : 'en-US')}: ${d.count}`}>
            <div className="va-stats-bar__fill" style={{ height: `${Math.max(Math.round((d.count / max) * 100), d.count > 0 ? 6 : 2)}%` }} />
            <div className="va-stats-bar__day">{new Date(d.date).getDate()}</div>
          </div>
        ))}
      </div>
    </div>
  )
}

// ── Address list input (multiple locations via a "+" button) ─────────────────
// Internally works with the same address string format PlaceDetailPage etc.
// already parse — entries joined by the 📍 pin emoji.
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
    <div className="sa-address-list">
      {addresses.map((addr, i) => (
        <div key={i} className="sa-address-row">
          <input
            className="input"
            required={i === 0}
            value={addr}
            onChange={e => setAt(i, e.target.value)}
            placeholder={placeholder}
          />
          {addresses.length > 1 && (
            <button type="button" className="sa-rm-btn" onClick={() => removeAt(i)}>✕</button>
          )}
        </div>
      ))}
      <button type="button" className="btn btn-outline btn-sm" onClick={addOne}>
        + {t('superAdmin.addAddress')}
      </button>
    </div>
  )
}

// ── Photo Grid Input (multi-upload, drag & drop, ⋯ menu, 10-photo cap) ────────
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
    <div className="sa-photo-grid">
      {!atLimit && (
        <div
          className={`sa-photo-drop ${dragOver ? 'sa-photo-drop--over' : ''}`}
          onDragOver={e => { e.preventDefault(); setDragOver(true) }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
        >
          <div className="sa-photo-drop__icon">🖼️</div>
          <p className="sa-photo-drop__text">{t('superAdmin.dragToUpload')}</p>
          <div className="sa-photo-drop__actions">
            <button type="button" className="btn btn-dark btn-sm" onClick={() => fileInputRef.current?.click()} disabled={uploading}>
              {uploading ? '...' : t('superAdmin.uploadFile')}
            </button>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setUrlDraft(v => v === null ? '' : null)}>
              {t('superAdmin.addByUrl')}
            </button>
          </div>
          {urlDraft !== null && (
            <div className="sa-photo-url-row" onClick={e => e.stopPropagation()}>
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

      <div className="sa-photo-tiles">
        {photos.map((ph, i) => (
          <div key={i} className="sa-photo-tile">
            <img src={ph} alt="" />
            {i === 0 && <span className="sa-photo-tile__cover">{t('superAdmin.coverLabel')}</span>}
            <button type="button" className="sa-photo-tile__menu-btn" onClick={e => { e.stopPropagation(); setOpenMenu(m => m === i ? null : i) }}>⋯</button>
            {openMenu === i && (
              <div className="sa-photo-tile__menu" ref={menuRef}>
                {i !== 0 && (
                  <button type="button" onClick={() => { makeCover(i); setOpenMenu(null) }}>{t('superAdmin.useAsCover')}</button>
                )}
                <button type="button" className="sa-photo-tile__menu-remove" onClick={() => { removeAt(i); setOpenMenu(null) }}>{t('common.delete')}</button>
              </div>
            )}
          </div>
        ))}
        {Array.from({ length: MAX_PHOTOS - photos.length }).map((_, idx) => (
          <button
            type="button"
            key={`empty-${idx}`}
            className="sa-photo-tile sa-photo-tile--empty"
            onClick={() => fileInputRef.current?.click()}
          />
        ))}
      </div>
      <span className="sa-photo-count">{photos.length} / {MAX_PHOTOS}</span>
    </div>
  )
}

// ── Place Form ───────────────────────────────────────────────────────────────
function PlaceForm({ initial, onSave, onClose }) {
  const { t } = useLanguage()
  const [f, setF] = useState({
    ...EMPTY_PLACE,
    ...initial,
    photos: initial?.photos?.length ? initial.photos : [''],
    tags: Array.isArray(initial?.tags) ? initial.tags.join(', ') : (initial?.tags || ''),
    collections: Array.isArray(initial?.collections) ? initial.collections : [],
  })
  const isTicketType = TICKET_TYPES.includes(f.type)
  const set = (k, v) => setF(p => ({ ...p, [k]: v }))
  const toggleCollection = (slug) => {
    set('collections', f.collections.includes(slug) ? f.collections.filter(c => c !== slug) : [...f.collections, slug])
  }

  const submit = (e) => {
    e.preventDefault()
    onSave({
      ...f,
      photos: f.photos.filter(Boolean),
      tags: f.tags ? f.tags.split(',').map(t => t.trim()).filter(Boolean) : [],
      rating: f.rating ? parseFloat(f.rating) : undefined,
    })
  }

  return (
    <form onSubmit={submit} className="sa-form">
      <div className="sa-grid">
        <div className="sa-col2"><label className="sa-label">{t('superAdmin.fieldName')}</label>
          <input className="input" required value={f.name} onChange={e => set('name', e.target.value)} /></div>
        <div><label className="sa-label">{t('superAdmin.fieldType')}</label>
          <select className="input" value={f.type} onChange={e => set('type', e.target.value)}>
            {Object.keys(PLACE_TYPES).map(k => <option key={k} value={k}>{t(`placeTypes.${k}`)}</option>)}</select>
          {f.type === 'other' && (
            <input className="input" style={{ marginTop: 6 }}
              placeholder={t('superAdmin.customTypePh')}
              value={f.customType || ''}
              onChange={e => set('customType', e.target.value)} />
          )}
        </div>
        <div><label className="sa-label">{t('superAdmin.fieldCity')}</label>
          <select className="input" value={f.city} onChange={e => set('city', e.target.value)}>
            {CITIES.map(c => <option key={c} value={c}>{c}</option>)}</select></div>
        <div className="sa-col2">
          <label className="sa-label">{t('superAdmin.fieldAddress')}</label>
          <AddressListInput value={f.address} onChange={v => set('address', v)} />
        </div>
        {!isTicketType && (
          <div><label className="sa-label">{t('superAdmin.fieldCuisine')}</label>
            <input className="input" list="sa-cuisine" value={f.cuisine} onChange={e => set('cuisine', e.target.value)} />
            <datalist id="sa-cuisine">{CUISINE_LIST.map(c => <option key={c} value={c} />)}</datalist></div>
        )}
        <div><label className="sa-label">{t('superAdmin.fieldRating')}</label>
          <input className="input" type="number" min="1" max="5" step="0.1" value={f.rating} onChange={e => set('rating', e.target.value)} /></div>
        <div><label className="sa-label">{t('superAdmin.fieldPhone')}</label>
          <input className="input" value={f.phone} onChange={e => set('phone', e.target.value)} /></div>
        <div><label className="sa-label">{t('superAdmin.fieldWorkingHours')}</label>
          <input className="input" value={f.workingHours} onChange={e => set('workingHours', e.target.value)} placeholder={t('superAdmin.fieldWorkingHoursPh')} /></div>
        <div className="sa-col2"><label className="sa-label">{t('superAdmin.fieldWebsite')}</label>
          <input className="input" type="url" value={f.website} onChange={e => set('website', e.target.value)} placeholder="https://" /></div>
        <div className="sa-col2"><label className="sa-label">{t('superAdmin.fieldMenuUrl')}</label>
          <input className="input" type="url" value={f.menuUrl || ''} onChange={e => set('menuUrl', e.target.value)} placeholder={t('superAdmin.menuUrlPh')} /></div>
        <div className="sa-col2"><label className="sa-label">{t('superAdmin.fieldDescription')}</label>
          <textarea className="input textarea" rows={3} value={f.description} onChange={e => set('description', e.target.value)} /></div>
        <div className="sa-col2"><label className="sa-label">{t('superAdmin.fieldTags')}</label>
          <input className="input" value={f.tags} onChange={e => set('tags', e.target.value)} placeholder={t('superAdmin.fieldTagsPh')} /></div>
        {/* Opening soon */}
        <div className="sa-col2">
          <label className="sa-label">{t('superAdmin.sectionOpening')}</label>
          <label className="toggle-switch">
            <input type="checkbox" checked={!!f.openingSoon} onChange={e => set('openingSoon', e.target.checked)} />
            <span className="toggle-switch__track" />
            <span className="toggle-switch__label">{t('superAdmin.openingSoonToggle')}</span>
          </label>
          {f.openingSoon && (
            <input className="input" type="date" style={{ marginTop: 10, maxWidth: 200 }}
              value={f.openingDate || ''} onChange={e => set('openingDate', e.target.value)} />
          )}
        </div>
        {/* Socials */}
        <div className="sa-col2">
          <label className="sa-label">{t('superAdmin.sectionSocials')}</label>
          <div className="sa-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <input className="input" type="url" value={f.instagramUrl || ''} onChange={e => set('instagramUrl', e.target.value)} placeholder={t('superAdmin.fieldInstagram')} />
            <input className="input" type="url" value={f.facebookUrl || ''} onChange={e => set('facebookUrl', e.target.value)} placeholder={t('superAdmin.fieldFacebook')} />
            <input className="input" type="url" value={f.tiktokUrl || ''} onChange={e => set('tiktokUrl', e.target.value)} placeholder={t('superAdmin.fieldTiktok')} />
            <input className="input" type="url" value={f.threadsUrl || ''} onChange={e => set('threadsUrl', e.target.value)} placeholder={t('superAdmin.fieldThreads')} />
            <input className="input" type="url" value={f.telegramUrl || ''} onChange={e => set('telegramUrl', e.target.value)} placeholder={t('superAdmin.fieldTelegram')} />
            <input className="input" type="url" value={f.youtubeUrl || ''} onChange={e => set('youtubeUrl', e.target.value)} placeholder={t('superAdmin.fieldYoutube')} />
          </div>
        </div>
        {/* Booking / Tickets */}
        {!isTicketType && (
          <div className="sa-col2">
            <label className="sa-label">{t('superAdmin.fieldBooking')}</label>
            <label className="toggle-switch">
              <input type="checkbox" checked={!!f.bookingEnabled} onChange={e => set('bookingEnabled', e.target.checked)} />
              <span className="toggle-switch__track" />
              <span className="toggle-switch__label">{t('superAdmin.bookingToggle')}</span>
            </label>
            {f.bookingEnabled && (
              <input className="input" type="tel" required style={{ marginTop: 10, maxWidth: 320 }}
                value={f.bookingPhone || ''} onChange={e => set('bookingPhone', e.target.value)}
                placeholder={t('superAdmin.bookingPhonePh')} />
            )}
          </div>
        )}
        {isTicketType && (
          <div className="sa-col2">
            <label className="sa-label">{t('superAdmin.fieldTicketsUrl')}</label>
            <input className="input" type="url" style={{ maxWidth: 400 }}
              value={f.ticketsUrl || ''} onChange={e => set('ticketsUrl', e.target.value)}
              placeholder={t('superAdmin.ticketsUrlPh')} />
          </div>
        )}
        {/* Amenities */}
        <div className="sa-col2">
          <label className="sa-label">{t('superAdmin.fieldAmenities')}</label>
          <div className="va-amenities">
            <label className="toggle-switch">
              <input type="checkbox" checked={!!f.petsFriendly} onChange={e => set('petsFriendly', e.target.checked)} />
              <span className="toggle-switch__track" />
              <span className="toggle-switch__label">{t('superAdmin.petsFriendlyToggle')}</span>
            </label>
            <label className="toggle-switch">
              <input type="checkbox" checked={!!f.kidsRoom} onChange={e => set('kidsRoom', e.target.checked)} />
              <span className="toggle-switch__track" />
              <span className="toggle-switch__label">{t('superAdmin.kidsRoomToggle')}</span>
            </label>
          </div>
        </div>
        {/* Collections */}
        <div className="sa-col2">
          <label className="sa-label">{t('superAdmin.fieldCollections')}</label>
          <div className="sa-marks">
            {COLLECTIONS.map(c => (
              <label key={c.slug} className={`sa-mark-check ${f.collections.includes(c.slug) ? 'checked' : ''}`}>
                <input
                  type="checkbox"
                  checked={f.collections.includes(c.slug)}
                  onChange={() => toggleCollection(c.slug)}
                />
                <span>{c.icon} {t(`collectionsList.${c.slug}`)}</span>
              </label>
            ))}
          </div>
        </div>
        <div className="sa-col2">
          <label className="sa-label">{t('superAdmin.fieldPhotos')}</label>
          <PhotoGridInput value={f.photos} onChange={v => set('photos', v.length ? v : [''])} />
        </div>
      </div>
      <div className="sa-modal__foot">
        <button type="button" className="btn btn-outline" onClick={onClose}>{t('common.cancel')}</button>
        <button type="submit" className="btn btn-dark">{initial?.id ? t('common.save') : t('common.add')}</button>
      </div>
    </form>
  )
}

// ── Event Form ───────────────────────────────────────────────────────────────
function EventForm({ initial, places, onSave, onClose }) {
  const { t } = useLanguage()
  const [f, setF] = useState({ ...EMPTY_EVENT, ...initial })
  const set = (k, v) => setF(p => ({ ...p, [k]: v }))
  const venueOptions = [
    { value: '', label: t('superAdmin.noVenueOption') },
    ...places.map(p => ({ value: p.id, label: `${p.name} (${p.city})` })),
  ]
  return (
    <form onSubmit={e => {
      e.preventDefault()
      onSave({
        ...f,
        price: Number(f.price),
        donationMinAmount: f.isDonation && f.donationMinAmount ? Number(f.donationMinAmount) : null,
      })
    }} className="sa-form">
      <div className="sa-grid">
        <div className="sa-col2"><label className="sa-label">{t('superAdmin.fieldVenue')}</label>
          <SearchableSelect
            options={venueOptions}
            value={f.placeId}
            onChange={v => set('placeId', v)}
            placeholder={t('superAdmin.noVenueOption')}
            searchPlaceholder={t('superAdmin.searchVenuePh')}
            noResultsText={t('superAdmin.noVenueMatch')}
          />
          {!f.placeId && (
            <input
              className="input"
              style={{ marginTop: 8 }}
              placeholder={t('superAdmin.eventAddressPh')}
              value={f.address || ''}
              onChange={e => set('address', e.target.value)}
            />
          )}
        </div>
        <div className="sa-col2"><label className="sa-label">{t('superAdmin.fieldEventTitle')}</label>
          <input className="input" required value={f.title} onChange={e => set('title', e.target.value)} /></div>
        <div><label className="sa-label">{t('superAdmin.fieldType')}</label>
          <select className="input" value={f.type} onChange={e => set('type', e.target.value)}>
            {Object.keys(EVENT_TYPES).map(k => <option key={k} value={k}>{t(`eventTypes.${k}`)}</option>)}</select>
          {f.type === 'other' && (
            <input className="input" style={{ marginTop: 6 }}
              placeholder={t('superAdmin.customTypePh')}
              value={f.customType || ''}
              onChange={e => set('customType', e.target.value)} />
          )}
        </div>
        <div><label className="sa-label">{t('superAdmin.fieldPriceFree')}</label>
          <input className="input" type="number" min="0" value={f.price} disabled={f.isDonation}
            onChange={e => set('price', e.target.value)} />
          <label className="toggle-switch" style={{ marginTop: 8 }}>
            <input type="checkbox" checked={!!f.isDonation} onChange={e => set('isDonation', e.target.checked)} />
            <span className="toggle-switch__track" />
            <span className="toggle-switch__label">{t('superAdmin.donationToggle')}</span>
          </label>
          {f.isDonation && (
            <input className="input" type="number" min="0" style={{ marginTop: 6 }}
              placeholder={t('superAdmin.donationMinAmountPh')}
              value={f.donationMinAmount || ''}
              onChange={e => set('donationMinAmount', e.target.value)} />
          )}
        </div>
        <div><label className="sa-label">{t('superAdmin.fieldDate')}</label>
          <input className="input" type="date" required value={f.date} onChange={e => set('date', e.target.value)} /></div>
        <div><label className="sa-label">{t('superAdmin.fieldEndDate')}</label>
          <input className="input" type="date" min={f.date || undefined} value={f.endDate || ''} onChange={e => set('endDate', e.target.value)} />
        </div>
        <div><label className="sa-label">{t('superAdmin.fieldTime')}</label>
          {!isAllDay(f.time) && (
            <input className="input" type="time" required value={f.time} onChange={e => set('time', e.target.value)} />
          )}
          <label className="toggle-switch" style={{ marginTop: isAllDay(f.time) ? 0 : 8 }}>
            <input type="checkbox" checked={isAllDay(f.time)} onChange={e => set('time', e.target.checked ? ALL_DAY_TIME : '19:00')} />
            <span className="toggle-switch__track" />
            <span className="toggle-switch__label">{t('superAdmin.allDayToggle')}</span>
          </label>
        </div>
        {!isAllDay(f.time) && (
          <div><label className="sa-label">{t('superAdmin.fieldEndTime')}</label>
            <input className="input" type="time" value={f.endTime || ''} onChange={e => set('endTime', e.target.value)} />
          </div>
        )}
        <div className="sa-col2"><label className="sa-label">{t('superAdmin.fieldDescription')}</label>
          <textarea className="input textarea" rows={3} required value={f.description} onChange={e => set('description', e.target.value)} /></div>
        <div className="sa-col2">
          <label className="sa-label">{t('superAdmin.fieldImage')}</label>
          <ImageInput value={f.image} onChange={v => set('image', v)} placeholder="https://..." />
        </div>
        <div className="sa-col2">
          <label className="toggle-switch">
            <input type="checkbox" checked={f.registrationUrl != null}
              onChange={e => set('registrationUrl', e.target.checked ? '' : null)} />
            <span className="toggle-switch__track" />
            <span className="toggle-switch__label">{t('superAdmin.registrationToggle')}</span>
          </label>
          {f.registrationUrl != null && (
            <input className="input" type="url" required style={{ marginTop: 10 }}
              value={f.registrationUrl} onChange={e => set('registrationUrl', e.target.value)}
              placeholder={t('superAdmin.registrationUrlPh')} />
          )}
        </div>
      </div>
      <div className="sa-modal__foot">
        <button type="button" className="btn btn-outline" onClick={onClose}>{t('common.cancel')}</button>
        <button type="submit" className="btn btn-dark">{initial?.id ? t('common.save') : t('common.add')}</button>
      </div>
    </form>
  )
}

// ── Account Form ─────────────────────────────────────────────────────────────
function AccountForm({ places, onSave, onClose }) {
  const { t } = useLanguage()
  const [f, setF] = useState({ ...EMPTY_ACCOUNT, placeId: places[0]?.id || '' })
  const set = (k, v) => setF(p => ({ ...p, [k]: v }))
  return (
    <form onSubmit={e => { e.preventDefault(); onSave(f) }} className="sa-form">
      <div className="sa-grid">
        <div className="sa-col2"><label className="sa-label">{t('superAdmin.fieldVenueName')}</label>
          <input className="input" required value={f.name} onChange={e => set('name', e.target.value)} placeholder={t('superAdmin.venueNamePh')} /></div>
        <div className="sa-col2"><label className="sa-label">{t('superAdmin.fieldLogin')}</label>
          <input className="input" required value={f.username} onChange={e => set('username', e.target.value)} placeholder={t('superAdmin.loginPh')} /></div>
        <div className="sa-col2"><label className="sa-label">{t('superAdmin.fieldPassword')}</label>
          <input className="input" required value={f.password} onChange={e => set('password', e.target.value)} minLength={6} placeholder={t('superAdmin.passwordPh')} /></div>
        <div className="sa-col2"><label className="sa-label">{t('superAdmin.fieldLinkVenue')}</label>
          <select className="input" value={f.placeId} onChange={e => set('placeId', e.target.value)}>
            <option value="">{t('superAdmin.selectVenue')}</option>
            {places.map(p => <option key={p.id} value={p.id}>{p.name} ({p.city})</option>)}
          </select></div>
      </div>
      <div className="sa-modal__foot">
        <button type="button" className="btn btn-outline" onClick={onClose}>{t('common.cancel')}</button>
        <button type="submit" className="btn btn-dark">{t('superAdmin.createAccountBtn')}</button>
      </div>
    </form>
  )
}

// ── Banner Form ───────────────────────────────────────────────────────────────
function BannerForm({ initial, onSave, onClose }) {
  const { t } = useLanguage()
  const [f, setF] = useState({ ...EMPTY_BANNER, ...initial })
  const set = (k, v) => setF(p => ({ ...p, [k]: v }))

  return (
    <form onSubmit={e => { e.preventDefault(); onSave(f) }} className="sa-form">
      <div className="sa-grid">
        <div className="sa-col2">
          <label className="sa-label">{t('superAdmin.fieldBannerImage')}</label>
          <ImageInput value={f.image} onChange={v => set('image', v)} placeholder={t('superAdmin.bannerImagePh')} />
        </div>
        <div className="sa-col2">
          <label className="sa-label">{t('superAdmin.fieldTitle')}</label>
          <input className="input" required value={f.title} onChange={e => set('title', e.target.value)} placeholder={t('superAdmin.bannerTitlePh')} />
        </div>
        <div className="sa-col2">
          <label className="sa-label">{t('superAdmin.fieldSubtitle')}</label>
          <input className="input" value={f.subtitle} onChange={e => set('subtitle', e.target.value)} placeholder={t('superAdmin.bannerSubtitlePh')} />
        </div>
        <div>
          <label className="sa-label">{t('superAdmin.fieldCategory')}</label>
          <select className="input" required value={f.linkSlug} onChange={e => set('linkSlug', e.target.value)}>
            {COLLECTIONS.map(m => (
              <option key={m.slug} value={m.slug}>{m.icon} {t(`collectionsList.${m.slug}`)}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="sa-label">{t('superAdmin.fieldBgColor')}</label>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input type="color" value={f.bgColor} onChange={e => set('bgColor', e.target.value)} style={{ width: 44, height: 36, border: 'none', borderRadius: 6, cursor: 'pointer', padding: 2 }} />
            <input className="input" value={f.bgColor} onChange={e => set('bgColor', e.target.value)} style={{ flex: 1 }} placeholder="#1a1a1a" />
          </div>
        </div>
        <div>
          <label className="sa-label">{t('superAdmin.fieldSortOrder')}</label>
          <input className="input" type="number" min="0" value={f.sortOrder} onChange={e => set('sortOrder', Number(e.target.value))} />
        </div>
        {/* Banner preview */}
        {(f.image || f.title) && (
          <div className="sa-col2">
            <label className="sa-label">{t('superAdmin.previewLabel')}</label>
            <div className="sa-banner-preview" style={f.image ? { backgroundImage: `url(${f.image})` } : { background: f.bgColor }}>
              <div className="sa-banner-preview__overlay" />
              <div className="sa-banner-preview__content">
                {f.subtitle && <p className="sa-banner-preview__sub">{f.subtitle}</p>}
                <h3 className="sa-banner-preview__title">{f.title || t('superAdmin.previewTitleFallback')}</h3>
                <span className="sa-banner-preview__cta">{t('superAdmin.watch')}</span>
              </div>
            </div>
          </div>
        )}
      </div>
      <div className="sa-modal__foot">
        <button type="button" className="btn btn-outline" onClick={onClose}>{t('common.cancel')}</button>
        <button type="submit" className="btn btn-dark">{initial?.id ? t('common.save') : t('superAdmin.addBanner')}</button>
      </div>
    </form>
  )
}

// ── Curated List Form (авторські підбірки) ─────────────────────────────────────
function CuratedListForm({ initial, places, onSave, onClose }) {
  const { t } = useLanguage()
  const [f, setF] = useState({ ...EMPTY_CURATED, ...initial })
  const set = (k, v) => setF(p => ({ ...p, [k]: v }))
  const [placeToAdd, setPlaceToAdd] = useState('')

  const addPlace = () => {
    if (!placeToAdd || f.placeIds.includes(placeToAdd)) return
    set('placeIds', [...f.placeIds, placeToAdd])
    setPlaceToAdd('')
  }
  const removePlace = (id) => set('placeIds', f.placeIds.filter(pid => pid !== id))
  const movePlace = (index, dir) => {
    const next = [...f.placeIds]
    const j = index + dir
    if (j < 0 || j >= next.length) return
    ;[next[index], next[j]] = [next[j], next[index]]
    set('placeIds', next)
  }

  return (
    <form onSubmit={e => { e.preventDefault(); onSave(f) }} className="sa-form">
      <div className="sa-grid">
        <div>
          <label className="sa-label">{t('superAdmin.fieldCuratorAvatar')}</label>
          <ImageInput value={f.authorAvatar} onChange={v => set('authorAvatar', v)} placeholder="https://..." />
          <AvatarPositionPicker
            src={f.authorAvatar}
            value={f.authorAvatarPosition}
            onChange={v => set('authorAvatarPosition', v)}
          />
        </div>
        <div>
          <label className="sa-label">{t('superAdmin.fieldCuratorName')}</label>
          <input className="input" required value={f.authorName} onChange={e => set('authorName', e.target.value)} placeholder={t('superAdmin.curatorNamePh')} />
          <div style={{ marginTop: 10 }}>
            <label className="sa-label">{t('superAdmin.fieldCuratorRole')}</label>
            <input className="input" value={f.authorRole} onChange={e => set('authorRole', e.target.value)} placeholder={t('superAdmin.curatorRolePh')} />
          </div>
        </div>
        <div className="sa-col2">
          <label className="sa-label">{t('superAdmin.fieldListTitle')}</label>
          <input className="input" required value={f.title} onChange={e => set('title', e.target.value)} placeholder={t('superAdmin.listTitlePh')} />
        </div>
        <div className="sa-col2">
          <label className="sa-label">{t('superAdmin.fieldCoverImage')}</label>
          <ImageInput value={f.coverImage} onChange={v => set('coverImage', v)} placeholder="https://..." />
        </div>
        <div>
          <label className="sa-label">{t('superAdmin.fieldSortOrder')}</label>
          <input className="input" type="number" min="0" value={f.sortOrder} onChange={e => set('sortOrder', Number(e.target.value))} />
        </div>
        <div className="sa-col2">
          <label className="sa-label">{t('superAdmin.fieldListPlaces')}</label>
          <div style={{ display: 'flex', gap: 8 }}>
            <select className="input" value={placeToAdd} onChange={e => setPlaceToAdd(e.target.value)}>
              <option value="">{t('superAdmin.selectVenue')}</option>
              {places.filter(p => !f.placeIds.includes(p.id)).map(p => (
                <option key={p.id} value={p.id}>{p.name} ({p.city})</option>
              ))}
            </select>
            <button type="button" className="btn btn-outline btn-sm" onClick={addPlace}>+ {t('common.add')}</button>
          </div>
          <div className="sa-curated-places">
            {f.placeIds.map((pid, i) => {
              const p = places.find(pl => pl.id === pid)
              return (
                <div key={pid} className="sa-curated-place">
                  <span className="sa-curated-place__num">{i + 1}</span>
                  <span className="sa-curated-place__name">{p ? p.name : pid}</span>
                  <button type="button" className="sa-icon-btn" disabled={i === 0} onClick={() => movePlace(i, -1)}>↑</button>
                  <button type="button" className="sa-icon-btn" disabled={i === f.placeIds.length - 1} onClick={() => movePlace(i, 1)}>↓</button>
                  <button type="button" className="sa-icon-btn sa-btn-icon--danger" onClick={() => removePlace(pid)}>✕</button>
                </div>
              )
            })}
            {f.placeIds.length === 0 && <p className="sa-muted" style={{ fontSize: 13, marginTop: 8 }}>{t('superAdmin.noPlacesSelected')}</p>}
          </div>
        </div>
      </div>
      <div className="sa-modal__foot">
        <button type="button" className="btn btn-outline" onClick={onClose}>{t('common.cancel')}</button>
        <button type="submit" className="btn btn-dark">{initial?.id ? t('common.save') : t('superAdmin.addCuratedList')}</button>
      </div>
    </form>
  )
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function SuperAdminPage() {
  const { currentUser, logout } = useAuth()
  const { places, events, banners, curatedLists, addPlace, updatePlace, deletePlace, addEvent, updateEvent, deleteEvent, addBanner, updateBanner, deleteBanner, addCuratedList, updateCuratedList, deleteCuratedList, reload } = useApp()
  const { t } = useLanguage()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()

  const [tab, setTab] = useState('places')

  // Events submitted by organizers (guest accounts) waiting for review.
  const [pendingEvents, setPendingEvents] = useState([])
  const [reviewingId, setReviewingId] = useState(null)
  useEffect(() => {
    api.get('/events/pending').then(list => setPendingEvents(Array.isArray(list) ? list : [])).catch(() => {})
  }, [])
  const reviewEvent = async (event, decision) => {
    setReviewingId(event.id)
    try {
      await api.post(`/events/${event.id}/${decision}`, {})
      setPendingEvents(list => list.filter(e => e.id !== event.id))
      if (decision === 'approve') reload?.()
    } catch (err) {
      alert(err.message)
    } finally {
      setReviewingId(null)
    }
  }
  const [modal, setModal] = useState(null)
  const [confirm, setConfirm] = useState(null)
  const [venueUsers, setVenueUsers] = useState([])
  const [geocoding, setGeocoding] = useState(false)
  const [geocodeResult, setGeocodeResult] = useState(null)
  const [viewsSummary, setViewsSummary] = useState({})

  const [igPlaceId, setIgPlaceId] = useState('')
  const [igStatus, setIgStatus] = useState(null)
  const [igDrafts, setIgDrafts] = useState([])
  const [igLoading, setIgLoading] = useState(false)
  const [igSyncing, setIgSyncing] = useState(false)
  const [igError, setIgError] = useState(null)

  const [adminBotStatus, setAdminBotStatus] = useState(null)
  const [adminBotError, setAdminBotError] = useState(null)

  useEffect(() => {
    api.get('/users').then(users => setVenueUsers(users.filter(u => u.role === 'venue'))).catch(() => {})
  }, [])

  useEffect(() => {
    if (tab !== 'instagram') return
    api.get('/telegram/adminbot-status').then(setAdminBotStatus).catch(err => setAdminBotError(err.message))
  }, [tab])

  const handleConnectAdminBot = async () => {
    setAdminBotError(null)
    try {
      const { url } = await api.get('/telegram/link-adminbot')
      window.open(url, '_blank', 'noopener')
      let attempts = 0
      const poll = setInterval(async () => {
        attempts++
        const status = await api.get('/telegram/adminbot-status').catch(() => null)
        if (status) setAdminBotStatus(status)
        if (status?.connected || attempts >= 20) clearInterval(poll)
      }, 2000)
    } catch (err) { setAdminBotError(err.message) }
  }

  const handleDisconnectAdminBot = async () => {
    try {
      await api.delete('/telegram/link-adminbot')
      setAdminBotStatus(s => ({ ...s, connected: false, activePlaceId: null }))
    } catch (err) { setAdminBotError(err.message) }
  }

  const [threadsStatus, setThreadsStatus] = useState(null)
  const [threadsDrafts, setThreadsDrafts] = useState([])
  const [threadsSyncing, setThreadsSyncing] = useState(false)
  const [threadsError, setThreadsError] = useState(null)
  const [threadsEdits, setThreadsEdits] = useState({})

  useEffect(() => {
    if (tab !== 'threads') return
    Promise.all([api.get('/threads/status'), api.get('/threads/drafts')])
      .then(([status, drafts]) => { setThreadsStatus(status); setThreadsDrafts(drafts) })
      .catch(err => setThreadsError(err.message))
  }, [tab])

  const handleConnectThreads = async () => {
    try {
      const { url } = await api.get('/threads/connect-url')
      window.location.href = url
    } catch (err) { setThreadsError(err.message) }
  }

  const handleDisconnectThreads = async () => {
    try {
      await api.delete('/threads/connection')
      setThreadsStatus(s => ({ ...s, connected: false }))
      setThreadsDrafts([])
    } catch (err) { setThreadsError(err.message) }
  }

  const handleSyncThreads = async () => {
    setThreadsSyncing(true)
    setThreadsError(null)
    try {
      const { drafts } = await api.post('/threads/sync', {})
      setThreadsDrafts(drafts)
      setThreadsStatus(s => ({ ...s, last_synced_at: Date.now() }))
    } catch (err) {
      setThreadsError(err.message)
    } finally {
      setThreadsSyncing(false)
    }
  }

  const handleApproveThreadsDraft = async (draft) => {
    try {
      await api.post(`/threads/drafts/${draft.id}/approve`, { reply: threadsEdits[draft.id] ?? draft.drafted_reply })
      setThreadsDrafts(prev => prev.filter(d => d.id !== draft.id))
    } catch (err) { setThreadsError(err.message) }
  }

  const handleRejectThreadsDraft = async (draftId) => {
    try {
      await api.post(`/threads/drafts/${draftId}/reject`, {})
      setThreadsDrafts(prev => prev.filter(d => d.id !== draftId))
    } catch (err) { setThreadsError(err.message) }
  }

  useEffect(() => {
    api.get('/places/views-summary').then(setViewsSummary).catch(() => {})
  }, [])

  // Picks up back from the Instagram OAuth redirect (server/routes/instagram.js)
  useEffect(() => {
    if (searchParams.get('tab') !== 'instagram') return
    const placeId = searchParams.get('placeId')
    setTab('instagram')
    if (placeId) setIgPlaceId(placeId)
    if (searchParams.get('ig_error')) setIgError(t('superAdmin.igConnectError'))
    setSearchParams({}, { replace: true })
  }, [])

  useEffect(() => {
    if (tab !== 'instagram' || !igPlaceId) { setIgStatus(null); setIgDrafts([]); return }
    setIgLoading(true)
    setIgError(null)
    Promise.all([
      api.get(`/instagram/status?placeId=${igPlaceId}`),
      api.get(`/instagram/drafts?placeId=${igPlaceId}`),
    ]).then(([status, drafts]) => { setIgStatus(status); setIgDrafts(drafts) })
      .catch(err => setIgError(err.message))
      .finally(() => setIgLoading(false))
  }, [tab, igPlaceId])

  const handleConnectInstagram = async () => {
    try {
      const { url } = await api.get(`/instagram/connect-url?placeId=${igPlaceId}`)
      window.location.href = url
    } catch (err) { setIgError(err.message) }
  }

  const handleDisconnectInstagram = async () => {
    try {
      await api.delete(`/instagram/connections/${igPlaceId}`)
      setIgStatus(s => ({ ...s, connected: false }))
      setIgDrafts([])
    } catch (err) { setIgError(err.message) }
  }

  const handleSyncInstagram = async () => {
    setIgSyncing(true)
    setIgError(null)
    try {
      const { drafts } = await api.post('/instagram/sync', { placeId: igPlaceId })
      setIgDrafts(drafts)
      setIgStatus(s => ({ ...s, last_synced_at: Date.now() }))
    } catch (err) {
      setIgError(err.message)
    } finally {
      setIgSyncing(false)
    }
  }

  const openDraftInModal = (draft) => {
    setModal({
      type: 'event',
      data: {
        placeId: igPlaceId,
        title: draft.title || '',
        description: draft.description || '',
        date: draft.date || '',
        time: draft.time || '19:00',
        endDate: draft.end_date || '',
        endTime: draft.end_time || '',
        price: draft.price ?? 0,
        type: draft.type || 'other',
        image: draft.image || '',
      },
      _draftId: draft.id,
    })
  }

  const handleRejectDraft = async (draftId) => {
    try {
      await api.post(`/instagram/drafts/${draftId}/reject`)
      setIgDrafts(prev => prev.filter(d => d.id !== draftId))
    } catch (err) { setIgError(err.message) }
  }

  const handleSavePlace = async (data) => {
    if (data.id) await updatePlace(data.id, data)
    else await addPlace(data)
    setModal(null)
  }

  const handleSaveEvent = async (data) => {
    const draftId = modal?._draftId
    if (data.id) await updateEvent(data.id, data)
    else await addEvent(data)
    if (draftId) {
      try { await api.post(`/instagram/drafts/${draftId}/approve`) } catch { /* event is already created either way */ }
      setIgDrafts(prev => prev.filter(d => d.id !== draftId))
    }
    setModal(null)
  }

  const handleSaveAccount = async (data) => {
    const created = await api.post('/users', data)
    setVenueUsers(prev => [...prev, created])
    setModal(null)
  }

  const handleSaveBanner = async (data) => {
    if (data.id) await updateBanner(data.id, data)
    else await addBanner(data)
    setModal(null)
  }

  const handleToggleBoost = async (p) => {
    const isActive = p.topUntil && p.topUntil > Date.now()
    if (isActive) await api.delete(`/places/${p.id}/boost`)
    else await api.post(`/places/${p.id}/boost`, {})
    await reload()
  }

  // Grants (or revokes) full table-booking access for this venue regardless
  // of its subscription tier — for demos/onboarding, or as a one-off courtesy.
  const handleToggleBookingAccess = async (p) => {
    await api.put(`/places/${p.id}/booking-access`, { enabled: !p.tableBookingFreeAccess })
    await reload()
  }

  const handleToggleActive = async (u) => {
    const updated = await api.put(`/users/${u.id}`, { isActive: !u.isActive })
    setVenueUsers(prev => prev.map(x => x.id === u.id ? updated : x))
  }

  const handleChangeTier = async (u, tier) => {
    const updated = await api.put(`/users/${u.id}`, { subscriptionTier: tier })
    setVenueUsers(prev => prev.map(x => x.id === u.id ? updated : x))
  }

  const handleToggleBanner = async (b) => {
    await updateBanner(b.id, { active: !b.active })
  }

  const handleToggleFeatured = async (ev) => {
    await updateEvent(ev.id, { featuredOnHome: !ev.featuredOnHome })
  }

  const handleSaveCuratedList = async (data) => {
    if (data.id) await updateCuratedList(data.id, data)
    else await addCuratedList(data)
    setModal(null)
  }

  const handleToggleCuratedList = async (c) => {
    await updateCuratedList(c.id, { active: !c.active })
  }

  const handleConfirm = async () => {
    if (!confirm) return
    if (confirm.type === 'place') await deletePlace(confirm.id)
    else if (confirm.type === 'event') await deleteEvent(confirm.id)
    else if (confirm.type === 'banner') await deleteBanner(confirm.id)
    else if (confirm.type === 'curated') await deleteCuratedList(confirm.id)
    else if (confirm.type === 'account') {
      await api.delete(`/users/${confirm.id}`)
      setVenueUsers(prev => prev.filter(u => u.id !== confirm.id))
    }
    setConfirm(null)
  }

  const getPlaceName = (pid) => places.find(p => p.id === pid)?.name || '—'
  const today = kyivDateString()

  const handleGeocodeMissing = async () => {
    setGeocoding(true)
    setGeocodeResult(null)
    try {
      const result = await api.post('/places/geocode-missing', {})
      setGeocodeResult(result)
      await reload()
    } catch {
      setGeocodeResult({ error: true })
    } finally {
      setGeocoding(false)
    }
  }

  return (
    <div className="sa-page">
      <div className="sa-topbar">
        <div className="container sa-topbar__inner">
          <div className="sa-topbar__brand">
            <span className="sa-topbar__logo">VIEW</span>
            <span className="sa-topbar__role">{t('superAdmin.role')}</span>
          </div>
          <div className="sa-topbar__stats">
            <span>{t('superAdmin.statVenues', places.length)}</span>
            <span>·</span>
            <span>{t('superAdmin.statEvents', events.length)}</span>
            <span>·</span>
            <span>{t('superAdmin.statBanners', banners.length)}</span>
            <span>·</span>
            <span>{t('superAdmin.statCurated', curatedLists.length)}</span>
            <span>·</span>
            <span>{t('superAdmin.statAccounts', venueUsers.length)}</span>
          </div>
          <button className="sa-logout" onClick={() => { logout(); navigate('/') }}>{t('superAdmin.logout')}</button>
        </div>
      </div>

      <div className="container sa-body">
        <div className="sa-tabs">
          {[
            { v: 'places',   l: t('superAdmin.tabVenues'),   c: places.length },
            { v: 'events',   l: t('superAdmin.tabEvents'),   c: events.length },
            { v: 'review',   l: t('superAdmin.tabReview'),   c: pendingEvents.length },
            { v: 'banners',  l: t('superAdmin.tabBanners'),  c: banners.length },
            { v: 'curated',  l: t('superAdmin.tabCurated'),  c: curatedLists.length },
            { v: 'accounts', l: t('superAdmin.tabAccounts'), c: venueUsers.length },
            { v: 'instagram', l: t('superAdmin.tabInstagram'), c: igDrafts.length },
            { v: 'threads', l: t('superAdmin.tabThreads'), c: threadsDrafts.length },
          ].map(tb => (
            <button key={tb.v} className={`sa-tab ${tab === tb.v ? 'active' : ''}`} onClick={() => setTab(tb.v)}>
              {tb.l} <span className="sa-tab__count">{tb.c}</span>
            </button>
          ))}
        </div>

        {/* ── PLACES ── */}
        {tab === 'places' && (
          <div className="sa-section">
            <div className="sa-section__head">
              <h2>{t('superAdmin.tabVenues')}</h2>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                {geocodeResult && !geocodeResult.error && (
                  <span style={{ fontSize: 13, color: 'var(--text-2)' }}>
                    {t('superAdmin.geocodeDone', geocodeResult.updated, geocodeResult.total)}
                    {geocodeResult.failed?.length > 0 && t('superAdmin.geocodeFailed', geocodeResult.failed.length)}
                  </span>
                )}
                {geocodeResult?.error && (
                  <span style={{ fontSize: 13, color: 'var(--vivid)' }}>{t('superAdmin.geocodeError')}</span>
                )}
                <button className="btn btn-outline btn-sm" onClick={handleGeocodeMissing} disabled={geocoding}>
                  {geocoding ? t('superAdmin.geocodeRunning') : t('superAdmin.geocodeButton')}
                </button>
                <button className="btn btn-dark btn-sm" onClick={() => setModal({ type: 'place', data: null })}>{t('superAdmin.addVenue')}</button>
              </div>
            </div>
            <div className="sa-table-wrap">
              <table className="sa-table">
                <thead><tr>
                  <th>{t('superAdmin.thPhoto')}</th><th>{t('superAdmin.thName')}</th><th>{t('superAdmin.thType')}</th><th>{t('superAdmin.thCity')}</th>
                  <th>{t('superAdmin.thCollections')}</th><th>{t('superAdmin.thRating')}</th><th>{t('superAdmin.thEvents')}</th><th>{t('superAdmin.thViews')}</th><th>{t('superAdmin.thActions')}</th>
                </tr></thead>
                <tbody>
                  {places.map(p => {
                    const isTop = p.topUntil && p.topUntil > Date.now()
                    return (
                    <tr key={p.id} className={isTop ? 'sa-row--boosted' : ''}>
                      <td><img src={p.photos?.[0] || 'https://picsum.photos/seed/d/60/40'} alt="" className="sa-thumb" /></td>
                      <td>
                        <span className="sa-main">{isTop && '🚀 '}{p.name}</span>
                        <span className="sa-sub">{p.address}</span>
                      </td>
                      <td><span className={`badge badge-${p.type}`}>{getPlaceTypeLabel(p, t)}</span></td>
                      <td>{p.city}</td>
                      <td>
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                          {Array.isArray(p.collections) && p.collections.map(slug => {
                            const c = COLLECTIONS.find(x => x.slug === slug)
                            return c ? <span key={slug} className="sa-mark-badge">{c.icon}</span> : null
                          })}
                        </div>
                      </td>
                      <td>{p.rating ? `${p.rating}` : '—'}</td>
                      <td className="sa-center">{events.filter(e => e.placeId === p.id).length}</td>
                      <td className="sa-center">
                        <button className="sa-views-btn" onClick={() => setModal({ type: 'stats', data: p })}>
                          {viewsSummary[p.id] || 0}
                        </button>
                      </td>
                      <td>
                        <div className="sa-actions">
                          <button
                            className="sa-icon-btn"
                            title={isTop ? t('superAdmin.unboostButton') : t('superAdmin.boostButton')}
                            onClick={() => handleToggleBoost(p)}
                          >
                            {isTop ? '⬇️' : '🚀'}
                          </button>
                          <button
                            className="sa-icon-btn"
                            title={t('superAdmin.demoBookingButton')}
                            onClick={() => navigate(`/venue/tables?placeId=${p.id}`)}
                          >
                            🪑
                          </button>
                          <button
                            className="sa-icon-btn"
                            title={p.tableBookingFreeAccess ? t('superAdmin.bookingAccessRevokeButton') : t('superAdmin.bookingAccessGrantButton')}
                            onClick={() => handleToggleBookingAccess(p)}
                          >
                            {p.tableBookingFreeAccess ? '🔓' : '🔒'}
                          </button>
                          <button className="sa-icon-btn" onClick={() => setModal({ type: 'place', data: p })}>✏️</button>
                          <button className="sa-icon-btn" onClick={() => setConfirm({ type: 'place', id: p.id, name: p.name })}>🗑️</button>
                        </div>
                      </td>
                    </tr>
                  )})}
                </tbody>
              </table>
              {places.length === 0 && <div className="sa-empty">{t('superAdmin.noVenues')}</div>}
            </div>
          </div>
        )}

        {/* ── EVENTS ── */}
        {tab === 'events' && (
          <div className="sa-section">
            <div className="sa-section__head">
              <h2>{t('superAdmin.tabEvents')}</h2>
              <button className="btn btn-dark btn-sm" onClick={() => setModal({ type: 'event', data: null })}>
                {t('superAdmin.addEvent')}
              </button>
            </div>
            <div className="sa-table-wrap">
              <table className="sa-table">
                <thead><tr>
                  <th>{t('superAdmin.thEventTitle')}</th><th>{t('superAdmin.thEventType')}</th><th>{t('superAdmin.thEventVenue')}</th>
                  <th>{t('superAdmin.thDate')}</th><th>{t('superAdmin.thTime')}</th><th>{t('superAdmin.thPrice')}</th>
                  <th>{t('superAdmin.thFeatured')}</th><th>{t('superAdmin.thActions')}</th>
                </tr></thead>
                <tbody>
                  {[...events].sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time)).map(ev => {
                    const isPast = isEventPast(ev, today)
                    return (
                      <tr key={ev.id} className={isPast ? 'sa-row--past' : ''}>
                        <td className="sa-main">{ev.title}</td>
                        <td className="sa-nowrap"><span className={`badge badge-event-${ev.type}`}>{getEventTypeLabel(ev, t)}</span></td>
                        <td className="sa-muted">{getPlaceName(ev.placeId)}</td>
                        <td className="sa-nowrap">{ev.date}{ev.endDate && ev.endDate !== ev.date ? ` – ${ev.endDate}` : ''}</td>
                        <td className="sa-nowrap">{formatEventTimeRange(ev, t)}</td>
                        <td className="sa-nowrap">{ev.price === 0 || ev.isDonation ? <span className="sa-free">{eventPriceLabel(ev, t)}</span> : eventPriceLabel(ev, t)}</td>
                        <td className="sa-nowrap">
                          <button
                            className={`sa-toggle ${ev.featuredOnHome ? 'sa-toggle--active' : 'sa-toggle--inactive'}`}
                            onClick={() => handleToggleFeatured(ev)}
                            title={t('superAdmin.featuredHint')}
                          >
                            {ev.featuredOnHome ? t('superAdmin.active') : t('superAdmin.inactive')}
                          </button>
                        </td>
                        <td className="sa-nowrap">
                          <div className="sa-actions">
                            <button className="sa-icon-btn" onClick={() => setModal({ type: 'event', data: ev })}>✏️</button>
                            <button className="sa-icon-btn" onClick={() => setConfirm({ type: 'event', id: ev.id, name: ev.title })}>🗑️</button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
              {events.length === 0 && <div className="sa-empty">{t('superAdmin.noEvents')}</div>}
            </div>
          </div>
        )}

        {/* ── INSTAGRAM (auto-draft events, superadmin-only) ── */}
        {/* ── EVENTS IN REVIEW (from organizers) ── */}
        {tab === 'review' && (
          <div className="sa-section">
            <div className="sa-section__head">
              <h2>{t('superAdmin.tabReview')}</h2>
            </div>
            {pendingEvents.length === 0 ? (
              <p style={{ padding: '24px 28px', color: 'var(--text-3)' }}>{t('superAdmin.reviewEmpty')}</p>
            ) : (
              <div className="sa-review">
                {pendingEvents.map(ev => {
                  const venue = places.find(p => p.id === ev.placeId)
                  return (
                    <div key={ev.id} className="sa-review__item">
                      {ev.image ? <img src={ev.image} alt="" /> : <div className="sa-review__ph">🎟️</div>}
                      <div className="sa-review__body">
                        <b>{ev.title}</b>
                        <span>{getEventTypeLabel(ev, t)} · {ev.date} {ev.time}{ev.endDate ? ` → ${ev.endDate} ${ev.endTime || ''}` : ''}</span>
                        <span>📍 {venue ? venue.name : ev.address}</span>
                        <span>{ev.isDonation ? t('common.donation') : ev.price ? `${ev.price} ${t('common.currency')}` : t('common.free')}{ev.registrationUrl ? ` · ${ev.registrationUrl}` : ''}</span>
                        {ev.organizer && <span>👤 {ev.organizer.name} · {ev.organizer.email}</span>}
                        {ev.description && <p>{ev.description}</p>}
                        <div className="sa-review__actions">
                          <button className="btn btn-dark btn-sm" disabled={reviewingId === ev.id} onClick={() => reviewEvent(ev, 'approve')}>{t('superAdmin.reviewApprove')}</button>
                          <button className="btn btn-outline btn-sm" disabled={reviewingId === ev.id} onClick={() => reviewEvent(ev, 'reject')}>{t('superAdmin.reviewReject')}</button>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {tab === 'instagram' && (
          <div className="sa-section">
            <div className="sa-section__head">
              <h2>{t('superAdmin.igTitle')}</h2>
            </div>

            <div className="sa-ig-status">
              {adminBotError && <span className="sa-sub" style={{ color: 'var(--error)' }}>{adminBotError}</span>}
              {!adminBotStatus ? null : !adminBotStatus.enabled ? (
                <span className="sa-sub">{t('superAdmin.adminBotNotConfigured')}</span>
              ) : !adminBotStatus.connected ? (
                <>
                  <span className="sa-sub">{t('superAdmin.adminBotHint')}</span>
                  <button className="btn btn-dark btn-sm" onClick={handleConnectAdminBot}>{t('superAdmin.adminBotConnectBtn')}</button>
                </>
              ) : (
                <>
                  <span className="sa-main">{t('superAdmin.adminBotConnected')}</span>
                  <button className="btn btn-outline btn-sm" onClick={handleDisconnectAdminBot}>{t('superAdmin.adminBotDisconnectBtn')}</button>
                </>
              )}
            </div>

            <div className="sa-col2" style={{ maxWidth: 420, padding: '0 24px 20px' }}>
              <label className="sa-label">{t('superAdmin.fieldVenue')}</label>
              <SearchableSelect
                options={places.map(p => ({ value: p.id, label: `${p.name} (${p.city})` }))}
                value={igPlaceId}
                onChange={setIgPlaceId}
                placeholder={t('superAdmin.igSelectVenuePh')}
                searchPlaceholder={t('superAdmin.searchVenuePh')}
                noResultsText={t('superAdmin.noVenueMatch')}
              />
            </div>

            {!igPlaceId && <div className="sa-empty">{t('superAdmin.igSelectVenueHint')}</div>}
            {igPlaceId && igLoading && <div className="sa-empty">{t('common.loading')}</div>}

            {igPlaceId && !igLoading && (
              <>
                {igError && <div className="sa-empty" style={{ color: 'var(--error)' }}>{igError}</div>}

                {/* Instagram OAuth connect/sync — only relevant to that one source;
                    Telegram-forwarded drafts below don't depend on any of this. */}
                {igStatus?.enabled ? (
                  <div className="sa-ig-status">
                    {!igStatus.connected ? (
                      <button className="btn btn-dark btn-sm" onClick={handleConnectInstagram}>{t('superAdmin.igConnectBtn')}</button>
                    ) : (
                      <>
                        <div>
                          <span className="sa-main">@{igStatus.ig_username}</span>
                          <span className="sa-sub">
                            {t('superAdmin.igLastSynced')}: {igStatus.last_synced_at ? new Date(igStatus.last_synced_at).toLocaleString() : '—'}
                          </span>
                        </div>
                        <div className="sa-actions">
                          <button className="btn btn-outline btn-sm" onClick={handleSyncInstagram} disabled={igSyncing}>
                            {igSyncing ? t('superAdmin.igSyncing') : t('superAdmin.igSyncBtn')}
                          </button>
                          <button className="btn btn-outline btn-sm" onClick={handleDisconnectInstagram}>{t('superAdmin.igDisconnectBtn')}</button>
                        </div>
                      </>
                    )}
                  </div>
                ) : (
                  <div className="sa-ig-status"><span className="sa-sub">{t('superAdmin.igNotConfigured')}</span></div>
                )}

                {igDrafts.length === 0 ? (
                  <div className="sa-empty">{t('superAdmin.igNoDrafts')}</div>
                ) : (
                  <div className="sa-banners-list">
                    {igDrafts.map(d => (
                      <div key={d.id} className="sa-banner-row">
                        <div
                          className="sa-banner-row__thumb"
                          style={d.image ? { backgroundImage: `url(${d.image})` } : { background: '#1a1a1a' }}
                        />
                        <div className="sa-banner-row__info">
                          <span className="sa-main">{d.title || t('superAdmin.igUntitled')}</span>
                          <span className="sa-sub">
                            {d.date} {d.time} · {d.source === 'telegram' ? t('superAdmin.igSourceTelegram') : t('superAdmin.igSourceInstagram')}
                          </span>
                          {d.source_permalink && (
                            <a href={d.source_permalink} target="_blank" rel="noreferrer" className="sa-sub">{t('superAdmin.igViewPost')}</a>
                          )}
                        </div>
                        <div className="sa-banner-row__actions">
                          <button className="btn btn-dark btn-sm" onClick={() => openDraftInModal(d)}>{t('superAdmin.igApproveBtn')}</button>
                          <button className="btn btn-outline btn-sm" onClick={() => handleRejectDraft(d.id)}>{t('superAdmin.igRejectBtn')}</button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* ── THREADS (keyword search + reply drafts, superadmin-only) ── */}
        {tab === 'threads' && (
          <div className="sa-section">
            <div className="sa-section__head">
              <h2>{t('superAdmin.threadsTitle')}</h2>
            </div>

            {threadsError && <div className="sa-empty" style={{ color: 'var(--error)' }}>{threadsError}</div>}

            {!threadsStatus ? (
              <div className="sa-empty">{t('common.loading')}</div>
            ) : !threadsStatus.enabled ? (
              <div className="sa-empty">{t('superAdmin.threadsNotConfigured')}</div>
            ) : (
              <>
                <div className="sa-ig-status">
                  {!threadsStatus.connected ? (
                    <button className="btn btn-dark btn-sm" onClick={handleConnectThreads}>{t('superAdmin.threadsConnectBtn')}</button>
                  ) : (
                    <>
                      <div>
                        <span className="sa-main">@{threadsStatus.username}</span>
                        <span className="sa-sub">
                          {t('superAdmin.igLastSynced')}: {threadsStatus.last_synced_at ? new Date(threadsStatus.last_synced_at).toLocaleString() : '—'}
                        </span>
                      </div>
                      <div className="sa-actions">
                        <button className="btn btn-outline btn-sm" onClick={handleSyncThreads} disabled={threadsSyncing}>
                          {threadsSyncing ? t('superAdmin.igSyncing') : t('superAdmin.threadsSyncBtn')}
                        </button>
                        <button className="btn btn-outline btn-sm" onClick={handleDisconnectThreads}>{t('superAdmin.igDisconnectBtn')}</button>
                      </div>
                    </>
                  )}
                </div>

                {threadsStatus.connected && (
                  threadsDrafts.length === 0 ? (
                    <div className="sa-empty">{t('superAdmin.threadsNoDrafts')}</div>
                  ) : (
                    <div className="sa-banners-list">
                      {threadsDrafts.map(d => (
                        <div key={d.id} className="sa-banner-row" style={{ alignItems: 'flex-start' }}>
                          <div className="sa-banner-row__info">
                            <span className="sa-main">@{d.source_username}</span>
                            <span className="sa-sub">{d.source_text}</span>
                            {d.source_permalink && (
                              <a href={d.source_permalink} target="_blank" rel="noreferrer" className="sa-sub">{t('superAdmin.threadsViewPost')}</a>
                            )}
                            <textarea
                              className="input textarea"
                              style={{ marginTop: 8 }}
                              rows={2}
                              value={threadsEdits[d.id] ?? d.drafted_reply ?? ''}
                              onChange={e => setThreadsEdits(prev => ({ ...prev, [d.id]: e.target.value }))}
                            />
                          </div>
                          <div className="sa-banner-row__actions">
                            <button className="btn btn-dark btn-sm" onClick={() => handleApproveThreadsDraft(d)}>{t('superAdmin.threadsApproveBtn')}</button>
                            <button className="btn btn-outline btn-sm" onClick={() => handleRejectThreadsDraft(d.id)}>{t('superAdmin.igRejectBtn')}</button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )
                )}
              </>
            )}
          </div>
        )}

        {/* ── BANNERS ── */}
        {tab === 'banners' && (
          <div className="sa-section">
            <div className="sa-section__head">
              <h2>{t('superAdmin.bannersTitle')}</h2>
              <button className="btn btn-dark btn-sm" onClick={() => setModal({ type: 'banner', data: null })}>{t('superAdmin.addBanner')}</button>
            </div>
            {banners.length === 0 ? (
              <div className="sa-empty">
                <p>{t('superAdmin.noBannersTitle')}</p>
              </div>
            ) : (
              <div className="sa-banners-list">
                {[...banners].sort((a, b) => a.sortOrder - b.sortOrder).map(b => {
                  const mark = COLLECTIONS.find(m => m.slug === b.linkSlug)
                  return (
                    <div key={b.id} className={`sa-banner-row ${!b.active ? 'inactive' : ''}`}>
                      <div
                        className="sa-banner-row__thumb"
                        style={b.image ? { backgroundImage: `url(${b.image})` } : { background: b.bgColor }}
                      >
                        <div className="sa-banner-row__thumb-overlay" />
                        <span className="sa-banner-row__title-preview">{b.title}</span>
                      </div>
                      <div className="sa-banner-row__info">
                        <span className="sa-main">{b.title}</span>
                        {b.subtitle && <span className="sa-sub">{b.subtitle}</span>}
                        <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                          <span className="sa-mark-badge" style={{ fontSize: 12 }}>
                            {mark ? `${mark.icon} ${t(`collectionsList.${mark.slug}`)}` : b.linkSlug}
                          </span>
                          <span className="sa-sub">{t('superAdmin.order', b.sortOrder)}</span>
                        </div>
                      </div>
                      <div className="sa-banner-row__actions">
                        <button
                          className={`sa-toggle ${b.active ? 'sa-toggle--active' : 'sa-toggle--inactive'}`}
                          onClick={() => handleToggleBanner(b)}
                        >
                          {b.active ? t('superAdmin.active') : t('superAdmin.inactive')}
                        </button>
                        <button className="sa-icon-btn" onClick={() => setModal({ type: 'banner', data: b })}>✏️</button>
                        <button className="sa-icon-btn sa-btn-icon--danger" onClick={() => setConfirm({ type: 'banner', id: b.id, name: b.title })}>🗑️</button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {/* ── CURATED LISTS (авторські підбірки) ── */}
        {tab === 'curated' && (
          <div className="sa-section">
            <div className="sa-section__head">
              <h2>{t('superAdmin.curatedTitle')}</h2>
              <button className="btn btn-dark btn-sm" onClick={() => setModal({ type: 'curated', data: null })}>{t('superAdmin.addCuratedList')}</button>
            </div>
            {curatedLists.length === 0 ? (
              <div className="sa-empty">
                <p>{t('superAdmin.noCuratedTitle')}</p>
              </div>
            ) : (
              <div className="sa-banners-list">
                {[...curatedLists].sort((a, b) => a.sortOrder - b.sortOrder).map(c => (
                  <div key={c.id} className={`sa-banner-row ${!c.active ? 'inactive' : ''}`}>
                    <div
                      className="sa-banner-row__thumb"
                      style={c.coverImage ? { backgroundImage: `url(${c.coverImage})` } : { background: '#1a1a1a' }}
                    >
                      <div className="sa-banner-row__thumb-overlay" />
                      <span className="sa-banner-row__title-preview">{c.icon} {c.title}</span>
                    </div>
                    <div className="sa-banner-row__info">
                      <span className="sa-main">{c.title}</span>
                      <span className="sa-sub">{c.authorName}{c.authorRole ? ` · ${c.authorRole}` : ''}</span>
                      <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                        <span className="sa-mark-badge" style={{ fontSize: 12 }}>
                          {t('curated.placesCount', c.placeIds.length)}
                        </span>
                        <span className="sa-sub">{t('superAdmin.order', c.sortOrder)}</span>
                      </div>
                    </div>
                    <div className="sa-banner-row__actions">
                      <button
                        className={`sa-toggle ${c.active ? 'sa-toggle--active' : 'sa-toggle--inactive'}`}
                        onClick={() => handleToggleCuratedList(c)}
                      >
                        {c.active ? t('superAdmin.active') : t('superAdmin.inactive')}
                      </button>
                      <button className="sa-icon-btn" onClick={() => setModal({ type: 'curated', data: c })}>✏️</button>
                      <button className="sa-icon-btn sa-btn-icon--danger" onClick={() => setConfirm({ type: 'curated', id: c.id, name: c.title })}>🗑️</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── ACCOUNTS ── */}
        {tab === 'accounts' && (
          <div className="sa-section">
            <div className="sa-section__head">
              <h2>{t('superAdmin.accountsTitle')}</h2>
              <button className="btn btn-dark btn-sm" onClick={() => setModal({ type: 'account', data: null })}>{t('superAdmin.createAccount')}</button>
            </div>
            <div className="sa-table-wrap">
              <table className="sa-table">
                <thead><tr>
                  <th>{t('superAdmin.thAccName')}</th><th>{t('superAdmin.thAccLogin')}</th><th>{t('superAdmin.thAccPassword')}</th><th>{t('superAdmin.thAccVenue')}</th><th>{t('superAdmin.thAccTier')}</th><th>{t('superAdmin.thAccStatus')}</th><th>{t('superAdmin.thActions')}</th>
                </tr></thead>
                <tbody>
                  {venueUsers.map(u => (
                    <tr key={u.id}>
                      <td><span className="sa-main">{u.name}</span></td>
                      <td><code style={{fontSize:13}}>{u.username || u.email}</code></td>
                      <td><code style={{fontSize:13, color: u.plainPass ? 'var(--text)' : 'var(--text-3)'}}>{u.plainPass || '—'}</code></td>
                      <td className="sa-muted">{getPlaceName(u.placeId)}</td>
                      <td>
                        <select
                          className="input sa-tier-select"
                          value={u.subscriptionTier || 'basic'}
                          onChange={e => handleChangeTier(u, e.target.value)}
                        >
                          <option value="basic">{t('superAdmin.noTierOption')}</option>
                          {Object.keys(SUBSCRIPTION_TIERS).map(tier => (
                            <option key={tier} value={tier}>{t(`subscriptionTiers.${tier}`)}</option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <button className={`sa-toggle ${u.isActive ? 'sa-toggle--active' : 'sa-toggle--inactive'}`} onClick={() => handleToggleActive(u)}>
                          {u.isActive ? t('superAdmin.active') : t('superAdmin.inactive')}
                        </button>
                      </td>
                      <td>
                        <div className="sa-actions">
                          <button className="sa-icon-btn" onClick={() => setConfirm({ type: 'account', id: u.id, name: u.name })}>🗑️</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {venueUsers.length === 0 && <div className="sa-empty">{t('superAdmin.noAccounts')}</div>}
            </div>
          </div>
        )}
      </div>

      {/* ── Modals ── */}
      {modal?.type === 'place' && (
        <Modal title={modal.data ? t('superAdmin.modalEditVenue') : t('superAdmin.modalNewVenue')} onClose={() => setModal(null)}>
          <PlaceForm initial={modal.data} onSave={handleSavePlace} onClose={() => setModal(null)} />
        </Modal>
      )}
      {modal?.type === 'stats' && (
        <Modal title={`${t('venueAdmin.statsTitle')} — ${modal.data.name}`} onClose={() => setModal(null)}>
          <PlaceStats placeId={modal.data.id} />
        </Modal>
      )}
      {modal?.type === 'event' && (
        <Modal title={modal.data ? t('superAdmin.modalEditEvent') : t('superAdmin.modalNewEvent')} onClose={() => setModal(null)}>
          <EventForm initial={modal.data} places={places} onSave={handleSaveEvent} onClose={() => setModal(null)} />
        </Modal>
      )}
      {modal?.type === 'banner' && (
        <Modal title={modal.data ? t('superAdmin.modalEditBanner') : t('superAdmin.modalNewBanner')} onClose={() => setModal(null)}>
          <BannerForm initial={modal.data} onSave={handleSaveBanner} onClose={() => setModal(null)} />
        </Modal>
      )}
      {modal?.type === 'curated' && (
        <Modal title={modal.data ? t('superAdmin.modalEditCurated') : t('superAdmin.modalNewCurated')} onClose={() => setModal(null)}>
          <CuratedListForm initial={modal.data} places={places} onSave={handleSaveCuratedList} onClose={() => setModal(null)} />
        </Modal>
      )}
      {modal?.type === 'account' && (
        <Modal title={t('superAdmin.modalNewAccount')} onClose={() => setModal(null)}>
          <AccountForm places={places} onSave={handleSaveAccount} onClose={() => setModal(null)} />
        </Modal>
      )}
      {confirm && (
        <Modal title={t('common.confirmTitle')} onClose={() => setConfirm(null)} size="sm">
          <div style={{ padding: '16px 24px', fontSize: 14, color: 'var(--text-2)' }}>
            {t('superAdmin.confirmDelete', confirm.name)}
            {confirm.type === 'place' && <p style={{ marginTop: 8, color: 'var(--error)' }}>{t('superAdmin.confirmDeleteVenueNote')}</p>}
          </div>
          <div className="sa-modal__foot">
            <button className="btn btn-outline" onClick={() => setConfirm(null)}>{t('common.cancel')}</button>
            <button className="btn btn-danger" onClick={handleConfirm}>{t('common.delete')}</button>
          </div>
        </Modal>
      )}
    </div>
  )
}
