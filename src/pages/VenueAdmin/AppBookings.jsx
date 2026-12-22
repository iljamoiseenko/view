import { useLayoutEffect, useRef, useState } from 'react'
import { useLanguage } from '../../context/LanguageContext'
import { kyivDateString } from '../../utils/kyivDate'
import { unionOutline } from '../../utils/mergedZoneShape'
import { Icon } from './AppVenueHome'
import './AppBookings.css'

// The venue's bookings in the iOS app: pick a day, see who's coming. The floor
// plan is one tap away, everything set up once lives behind "Налаштування".
// State and actions come from BookingCalendarView, shared with the website.

const DAYS = 14
const shiftDay = (dateStr, days) => {
  const d = new Date(`${dateStr}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

// Bookings taken by phone were entered by the staff: nothing to confirm.
const isNew = b => !b.ownerConfirmedAt && b.source !== 'phone'

function DayStrip({ date, setDate, bookings }) {
  const { t, lang } = useLanguage()
  const weekday = new Intl.DateTimeFormat(lang === 'uk' ? 'uk-UA' : 'en-GB', { weekday: 'short', timeZone: 'UTC' })
  const today = kyivDateString()
  const days = Array.from({ length: DAYS }, (_, i) => shiftDay(today, i))
  const byDay = {}
  bookings.forEach(b => { (byDay[b.date] ??= []).push(b) })
  const custom = !days.includes(date)
  const short = d => `${Number(d.slice(8))} ${t('common.monthsShort')[Number(d.slice(5, 7)) - 1]}`

  return (
    <div className="abk-days">
      {/* The native date picker lies invisibly over the button. */}
      <label className={`abk-day abk-day--pick ${custom ? 'active' : ''}`}>
        <span className="abk-day__name">{custom ? short(date) : t('venueAdmin.bookingOtherDate')}</span>
        <Icon name="events" />
        <input type="date" value={date} aria-label={t('venueAdmin.bookingOtherDate')} onChange={e => e.target.value && setDate(e.target.value)} />
      </label>
      {days.map((day, i) => {
        const list = byDay[day] || []
        const name = i === 0 ? t('events.tabToday') : weekday.format(new Date(`${day}T12:00:00Z`))
        return (
          <button key={day} type="button" aria-pressed={day === date} className={`abk-day ${day === date ? 'active' : ''}`}
            aria-label={`${short(day)}, ${t('venueAdmin.bookingCountHint', list.length)}`} onClick={() => setDate(day)}>
            <span className="abk-day__name">{name}</span>
            <span className="abk-day__num">{Number(day.slice(8))}</span>
            <span className={`abk-day__count ${list.some(isNew) ? 'is-new' : ''}`}>{list.length || ''}</span>
          </button>
        )
      })}
    </div>
  )
}

export function BookingCard({ booking: b, table, confirming, cancelling, onConfirm, onCancel }) {
  const { t } = useLanguage()
  return (
    <article className={`abk-card ${isNew(b) ? 'is-new' : ''}`}>
      <div className="abk-card__top">
        <span className="abk-card__time">{b.time || '—'}</span>
        <div className="abk-card__info">
          <h3>{b.guestName || t('venueAdmin.bookingNoName')}</h3>
          <p>{[table, t('venueAdmin.bookingPopupGuests', b.partySize)].filter(Boolean).join(' · ')}</p>
        </div>
        {b.guestPhone && (
          <a className="abk-card__call" href={`tel:${b.guestPhone}`} aria-label={`${t('venueAdmin.bookingCall')}: ${b.guestPhone}`}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M21 16.5v3a2 2 0 0 1-2.2 2A17.5 17.5 0 0 1 3 5.7 2 2 0 0 1 5 3.5h3a1.5 1.5 0 0 1 1.5 1.3c.1 1 .4 2 .7 2.9a1.5 1.5 0 0 1-.3 1.6L8.7 10.5a14 14 0 0 0 5.3 5.3l1.2-1.2a1.5 1.5 0 0 1 1.6-.3c.9.3 1.9.6 2.9.7a1.5 1.5 0 0 1 1.3 1.5z" /></svg>
          </a>
        )}
      </div>
      {(b.occasion || b.note) && (
        <p className="abk-card__note">{[b.occasion && t(`tableBooking.occasions.${b.occasion}`), b.note].filter(Boolean).join(' · ')}</p>
      )}
      <div className="abk-card__foot">
        {isNew(b) ? (
          <button type="button" className="abk-card__confirm" disabled={confirming} onClick={onConfirm}>
            {t(confirming ? 'venueAdmin.bookingConfirming' : 'venueAdmin.bookingConfirmBtn')}
          </button>
        ) : (
          <span className="abk-card__ok">
            {t(b.source === 'phone' ? 'venueAdmin.bookingSourcePhone' : 'venueAdmin.bookingConfirmed')}
          </span>
        )}
        <button type="button" className="abk-card__cancel" disabled={cancelling} onClick={onCancel}>
          {t(cancelling ? 'venueAdmin.bookingCancelling' : 'venueAdmin.bookingCancelBtn')}
        </button>
      </div>
    </article>
  )
}

// "Стіл 15" doesn't fit a table drawn 30px wide, the number does.
const tableNumber = label => (label || '').replace(/^(стіл|столик|стол|table)\s*№?\s*(?=\S)/i, '')

// A zone's name goes along its longer side, or is left out when there's no room.
function zoneLabel(o, w, h) {
  const text = (o.label || '').trim()
  const length = text.length * 7 + 4
  if (!text) return null
  if (w >= length && h >= 14) return <span>{text}</span>
  if (h >= length && w >= 14) return <span className="is-vertical">{text}</span>
  return null
}

// The plan without its empty margins, fitted to the width of the screen. Drawn
// at its final size (not scaled down), so the text stays readable.
function FloorPlan({ floor, objects, countByTable, onTable }) {
  const { t } = useLanguage()
  const ref = useRef(null)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const measure = () => setWidth(ref.current?.clientWidth || 0)
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [])
  if (!objects.length) return <p className="abk-plan__empty">{t('venueAdmin.bookingPlanEmpty')}</p>

  const PAD = 12
  const x0 = Math.min(...objects.map(o => o.x))
  const y0 = Math.min(...objects.map(o => o.y))
  const w = Math.max(...objects.map(o => o.x + o.width)) - x0
  const h = Math.max(...objects.map(o => o.y + o.height)) - y0
  const k = Math.min(1, Math.max(0, width - PAD * 2) / w)
  const left = (width - w * k) / 2
  const box = o => ({ left: left + (o.x - x0) * k, top: PAD + (o.y - y0) * k, width: o.width * k, height: o.height * k })

  // Tables are smaller than a fingertip: a near miss opens the closest one.
  const tapNear = (e) => {
    const r = ref.current.getBoundingClientRect()
    const x = e.clientX - r.left, y = e.clientY - r.top
    let best = null, bestDist = 22
    objects.forEach(o => {
      if (o.kind !== 'table' || !o.isBookable) return
      const b = box(o)
      const d = Math.hypot(Math.max(b.left - x, 0, x - b.left - b.width), Math.max(b.top - y, 0, y - b.top - b.height))
      if (d < bestDist) { best = o; bestDist = d }
    })
    if (best) onTable(best.id)
  }

  return (
    <div className="abk-plan" ref={ref} style={{ height: h * k + PAD * 2 }} onClick={tapNear}>
      {width > 0 && [...objects].sort((a, b) => (a.kind === 'table') - (b.kind === 'table')).map(o => {
        const b = box(o)
        if (o.kind !== 'table') {
          const merged = o.parts?.length > 1
          return (
            <div key={o.id} className={`abk-zone ${merged ? 'is-merged' : ''}`} style={b}>
              <svg viewBox={`0 0 ${o.width} ${o.height}`} preserveAspectRatio="none" aria-hidden="true" style={{ color: o.color || undefined }}>
                {merged
                  ? unionOutline(o.parts).map((loop, i) => <polygon key={i} points={loop.map(([px, py]) => `${px - o.x},${py - o.y}`).join(' ')} />)
                  : <rect width={o.width} height={o.height} />}
              </svg>
              {zoneLabel(o, b.width, b.height)}
            </div>
          )
        }
        const count = countByTable[o.id] || 0
        const number = tableNumber(o.label)
        return (
          <button key={o.id} type="button" disabled={!o.isBookable}
            className={`abk-table ${o.shape === 'round' ? 'is-round' : ''} ${count ? 'is-booked' : ''}`}
            style={{ ...b, fontSize: Math.max(9, Math.min(14, (b.width - 4) / (number.length * 0.65))) }}
            aria-label={`${o.label}, ${count ? t('venueAdmin.bookingCount', count) : t('venueAdmin.bookingLegendFree')}`}
            onClick={e => { e.stopPropagation(); onTable(o.id) }}>
            {number}
            {count > 1 && <i>{count}</i>}
          </button>
        )
      })}
    </div>
  )
}

export default function AppBookings({
  date, setDate, bookings, dayBookings, loading, tableLabelById,
  floors, activeFloor, setActiveFloorId, activeObjects, countByTable, onTable,
  confirmingId, cancellingId, cancellingAll, onConfirm, onCancel, onCancelAll, onAdd,
  paused, pauseSaving, onTogglePaused, settings,
}) {
  const { t } = useLanguage()
  const [view, setView] = useState('list')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const guests = dayBookings.reduce((sum, b) => sum + (b.partySize || 0), 0)

  return (
    <div className="abk">
      <div className="abk-head">
        <h2>{t('venueAdmin.bookingAppTitle')}</h2>
        <button type="button" className="abk-add" onClick={onAdd}><Icon name="plus" />{t('venueAdmin.bookingAddShort')}</button>
        <button type="button" className="abk-gear" onClick={() => setSettingsOpen(true)} aria-label={t('venueAdmin.settingsToggle')}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round"><path d="M4 7h9M19 7h1M4 17h1M11 17h9" /><circle cx="16" cy="7" r="2.7" /><circle cx="8" cy="17" r="2.7" /></svg>
        </button>
      </div>

      {paused && (
        <div className="abk-paused">
          <span>{t('venueAdmin.bookingPausedNow')}</span>
          <button type="button" disabled={pauseSaving} onClick={onTogglePaused}>{t('venueAdmin.bookingResume')}</button>
        </div>
      )}

      <DayStrip date={date} setDate={setDate} bookings={bookings} />

      <div className="abk-views" role="tablist">
        {['list', 'plan'].map(key => (
          <button key={key} type="button" role="tab" aria-selected={view === key} className={view === key ? 'active' : ''} onClick={() => setView(key)}>
            {t(key === 'list' ? 'venueAdmin.bookingViewList' : 'venueAdmin.bookingViewPlan')}
          </button>
        ))}
      </div>

      {view === 'list' && (loading ? (
        <p className="abk-loading">{t('venueAdmin.bookingListLoading')}</p>
      ) : dayBookings.length === 0 ? (
        <div className="abk-empty">
          <Icon name="booking" />
          <h3>{t('venueAdmin.bookingListEmpty')}</h3>
          <p>{t('venueAdmin.bookingEmptyHint')}</p>
        </div>
      ) : (
        <>
          <p className="abk-sum">{t('venueAdmin.bookingCount', dayBookings.length)} · {t('venueAdmin.bookingPopupGuests', guests)}</p>
          <div className="abk-list">
            {dayBookings.map(b => (
              <BookingCard key={b.id} booking={b} table={tableLabelById[b.tableId]}
                confirming={confirmingId === b.id} cancelling={cancellingId === b.id}
                onConfirm={() => onConfirm(b)} onCancel={() => onCancel(b)} />
            ))}
          </div>
          {dayBookings.length > 1 && (
            <button type="button" className="abk-cancel-all" disabled={cancellingAll} onClick={onCancelAll}>
              {t(cancellingAll ? 'venueAdmin.bookingCancelling' : 'venueAdmin.bookingCancelAllBtn')}
            </button>
          )}
        </>
      ))}

      {view === 'plan' && activeFloor && (
        <>
          {floors.length > 1 && (
            <div className="abk-floors">
              {floors.map(f => (
                <button key={f.id} type="button" className={f.id === activeFloor.id ? 'active' : ''} onClick={() => setActiveFloorId(f.id)}>{f.name}</button>
              ))}
            </div>
          )}
          <FloorPlan key={activeFloor.id} floor={activeFloor} objects={activeObjects} countByTable={countByTable} onTable={onTable} />
          {activeObjects.length > 0 && <>
          <div className="abk-legend">
            <span><i className="abk-swatch" />{t('venueAdmin.bookingLegendFree')}</span>
            <span><i className="abk-swatch is-booked" />{t('venueAdmin.bookingLegendBooked')}</span>
          </div>
          <p className="abk-hint">{t('venueAdmin.bookingPlanHint')}</p>
          </>}
        </>
      )}

      {settingsOpen && (
        <div className="va-modal-overlay" onClick={() => setSettingsOpen(false)}>
          <div className="va-modal va-modal--sm" role="dialog" aria-modal="true" onClick={e => e.stopPropagation()}>
            <div className="va-modal__head">
              <h2>{t('venueAdmin.settingsToggle')}</h2>
              <button type="button" className="va-modal__close" aria-label={t('tableBooking.close')} onClick={() => setSettingsOpen(false)}>✕</button>
            </div>
            <div className="va-modal-body abk-settings">
              <label className="abk-switch">
                <span><b>{t('venueAdmin.pauseBookingsLabel')}</b>{t('venueAdmin.pauseBookingsHint')}</span>
                <input type="checkbox" role="switch" checked={!!paused} disabled={pauseSaving} onChange={onTogglePaused} />
              </label>
              {settings}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
