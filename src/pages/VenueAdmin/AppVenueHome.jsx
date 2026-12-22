import { Link } from 'react-router-dom'
import { Share } from '@capacitor/share'
import { useLanguage } from '../../context/LanguageContext'
import { publicOrigin } from '../../native/platform'
import { Row } from '../AccountPage/AccountPage'
import '../AccountPage/AccountPage.css'
import './AppVenueHome.css'

// Venue dashboard home in the iOS app: what the venue looks like right now,
// what to do next, and every section one tap away — instead of the website's
// strip of seven tabs. Each section opens as its own screen (/venue?tab=...),
// so the back button and swipe-back work as everywhere else in the app.

const I = {
  place: <path d="M3 10.5 12 4l9 6.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" />,
  events: <><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>,
  booking: <><rect x="3.5" y="5" width="17" height="16" rx="2.5" /><path d="M3.5 10h17M8 2.5V7M16 2.5V7" /><path d="m9 15.3 2.2 2.2 4-4" /></>,
  stats: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  boost: <><path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z" /><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z" /><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5" /><circle cx="16" cy="8" r="1.2" /></>,
  plan: <path d="m12 3 2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.5 6.6 19.5l1.2-6-4.5-4.2 6.1-.7z" />,
  login: <><rect x="4.5" y="10.5" width="15" height="10" rx="2" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" /></>,
  telegram: <path d="M21 4 3 11l6 2.5M21 4l-3 16-9-6.5M21 4 9 13.5V19l3-3" />,
  plus: <path d="M12 5v14M5 12h14" />,
  share: <><path d="M12 15V3M7.5 7.5 12 3l4.5 4.5" /><path d="M8 10H6.5A1.5 1.5 0 0 0 5 11.5v8A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5v-8a1.5 1.5 0 0 0-1.5-1.5H16" /></>,
  lock: <><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>,
  eye: <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>,
}

export function Icon({ name }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      {I[name]}
    </svg>
  )
}

// What a guest needs to decide to come — drives the "profile filled" meter.
function profileChecklist(place, t) {
  const photos = (place.photos || []).filter(Boolean).length
  const socials = [place.instagramUrl, place.facebookUrl, place.tiktokUrl, place.telegramUrl].some(Boolean)
  return [
    { done: photos >= 3, label: t('appVenue.todoPhotos') },
    { done: (place.description || '').trim().length >= 40, label: t('appVenue.todoDescription') },
    { done: !!place.workingHours, label: t('appVenue.todoHours') },
    { done: !!place.phone, label: t('appVenue.todoPhone') },
    { done: socials, label: t('appVenue.todoSocials') },
    { done: (place.collections || []).length > 0, label: t('appVenue.todoCollections') },
  ]
}

export default function AppVenueHome({
  place, upcomingEvents, eventsCount, currentUser, stats, statsLocked, boostQuota,
  hasBookingAccess, canCreateEvent, onOpen, onNewEvent, onLogout,
}) {
  const { t, lang } = useLanguage()
  const locale = lang === 'uk' ? 'uk-UA' : 'en-US'
  const cover = (place.photos || []).find(Boolean)
  const checklist = profileChecklist(place, t)
  const done = checklist.filter(c => c.done).length
  const percent = Math.round((done / checklist.length) * 100)
  const nextTodo = checklist.find(c => !c.done)
  const activePlan = currentUser?.subscriptionStatus === 'active'
  const boostedUntil = boostQuota?.topUntil && boostQuota.topUntil > Date.now() ? boostQuota.topUntil : null

  const share = () => Share.share({ title: place.name, url: `${publicOrigin()}/place/${place.id}` }).catch(() => {})

  const actions = [
    { key: 'event', icon: 'plus', label: t('appVenue.actionEvent'), onClick: canCreateEvent ? onNewEvent : () => onOpen('events'), accent: true },
    { key: 'boost', icon: 'boost', label: boostedUntil ? t('appVenue.actionBoosted') : t('appVenue.actionBoost'), onClick: () => onOpen('boost') },
    { key: 'booking', icon: 'booking', label: t('appVenue.actionBooking'), onClick: () => onOpen('booking') },
    { key: 'share', icon: 'share', label: t('common.share'), onClick: share },
  ]

  return (
    <div className="avh">
      {/* Venue card */}
      <div className="avh-hero">
        <div className="avh-hero__media">
          {cover ? <img src={cover} alt="" /> : <div className="avh-hero__ph">{(place.name || 'V').charAt(0)}</div>}
          <span className={`avh-status ${place.published ? 'is-live' : ''}`}>
            <i />{place.published ? t('appVenue.statusLive') : t('appVenue.statusDraft')}
          </span>
          {boostedUntil && <span className="avh-boosted">🚀 {t('appVenue.inTop')}</span>}
          <div className="avh-hero__title">
            <h1>{place.name}</h1>
            <p>{[t(`placeTypes.${place.type}`), place.city].filter(Boolean).join(' · ')}</p>
          </div>
        </div>
        <div className="avh-hero__bar">
          <Link to={`/place/${place.id}`} className="avh-hero__view">
            <Icon name="eye" />{t('appVenue.viewAsGuest')}
          </Link>
          <button type="button" className="avh-hero__edit" onClick={() => onOpen('place')}>
            {t('appVenue.edit')}
          </button>
        </div>
      </div>

      {/* Not live yet / profile not filled: the one thing to do next */}
      {(!place.published || percent < 100) && (
        <button type="button" className={`avh-todo ${place.published ? '' : 'avh-todo--draft'}`} onClick={() => onOpen('place')}>
          <span className="avh-todo__ring" style={{ '--p': percent }}><b>{percent}%</b></span>
          <span className="avh-todo__text">
            <b>{place.published ? t('appVenue.todoTitle') : t('appVenue.draftTitle')}</b>
            <small>{place.published ? t('appVenue.todoNext', nextTodo?.label) : t('appVenue.draftText')}</small>
          </span>
          <svg className="avh-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="m9 6 6 6-6 6" /></svg>
        </button>
      )}

      {/* Quick actions */}
      <div className="avh-actions">
        {actions.map(a => (
          <button key={a.key} type="button" className={`avh-action ${a.accent ? 'avh-action--accent' : ''}`} onClick={a.onClick}>
            <span className="avh-action__icon"><Icon name={a.icon} /></span>
            <span className="avh-action__label">{a.label}</span>
          </button>
        ))}
      </div>

      {/* Key numbers */}
      <div className="avh-kpis">
        <button type="button" className="avh-kpi" onClick={() => onOpen('stats')}>
          <span className="avh-kpi__label">{t('appVenue.kpiViews')}</span>
          {statsLocked
            ? <span className="avh-kpi__value avh-kpi__value--locked"><Icon name="lock" /></span>
            : <span className="avh-kpi__value">{stats ? stats.last7 : '—'}</span>}
          <span className="avh-kpi__sub">{t('appVenue.kpiViewsSub')}</span>
        </button>
        <button type="button" className="avh-kpi" onClick={() => onOpen('events')}>
          <span className="avh-kpi__label">{t('appVenue.kpiEvents')}</span>
          <span className="avh-kpi__value">{upcomingEvents.length}</span>
          <span className="avh-kpi__sub">{t('appVenue.kpiEventsSub')}</span>
        </button>
        <button type="button" className="avh-kpi" onClick={() => onOpen('subscription')}>
          <span className="avh-kpi__label">{t('appVenue.kpiPlan')}</span>
          <span className={`avh-kpi__value avh-kpi__value--text ${activePlan ? '' : 'is-off'}`}>
            {activePlan ? t(`subscriptionTiers.${currentUser.subscriptionTier}`) : t('appVenue.noPlan')}
          </span>
          <span className="avh-kpi__sub">
            {activePlan && currentUser.subscriptionRenewsAt
              ? t('appVenue.planUntil', new Date(currentUser.subscriptionRenewsAt).toLocaleDateString(locale, { day: 'numeric', month: 'short' }))
              : t('appVenue.choosePlan')}
          </span>
        </button>
      </div>

      {/* Upcoming events */}
      <div className="avh-block">
        <div className="avh-block__head">
          <h2>{t('appVenue.upcoming')}</h2>
          {eventsCount > 0 && <button type="button" onClick={() => onOpen('events')}>{t('appVenue.all')}</button>}
        </div>
        {upcomingEvents.length === 0 ? (
          <button type="button" className="avh-empty" onClick={canCreateEvent ? onNewEvent : () => onOpen('events')}>
            <span className="avh-empty__icon"><Icon name="events" /></span>
            <span>
              <b>{t('appVenue.noEventsTitle')}</b>
              <small>{t('appVenue.noEventsText')}</small>
            </span>
          </button>
        ) : (
          <div className="acc-group avh-events">
            {upcomingEvents.slice(0, 3).map(ev => {
              const date = new Date(`${ev.date}T00:00`)
              return (
                <Link key={ev.id} to={`/event/${ev.id}`} className="avh-event">
                  <span className="avh-event__date">
                    <b>{date.getDate()}</b>
                    <small>{date.toLocaleDateString(locale, { month: 'short' }).replace('.', '')}</small>
                  </span>
                  <span className="avh-event__text">
                    <b>{ev.title}</b>
                    <small>{ev.time && ev.time !== '00:00' ? ev.time : t('appVenue.allDay')} · 👁 {ev.views || 0}</small>
                  </span>
                  {ev.image && <img src={ev.image} alt="" />}
                </Link>
              )
            })}
          </div>
        )}
      </div>

      {/* All sections */}
      <p className="avh-caption">{t('appVenue.sectionVenue')}</p>
      <div className="acc-group">
        <Row onClick={() => onOpen('place')} icon={<Icon name="place" />} label={t('appVenue.rowProfile')} value={`${percent}%`} />
        <Row onClick={() => onOpen('events')} icon={<Icon name="events" />} label={t('venueAdmin.tabEvents')} value={eventsCount || ''} />
        <Row onClick={() => onOpen('booking')} icon={<Icon name="booking" />} label={t('venueAdmin.tabBooking')}
          value={hasBookingAccess ? (place.tableBookingPaused ? t('appVenue.paused') : '') : <Icon name="lock" />} />
        <Row onClick={() => onOpen('stats')} icon={<Icon name="stats" />} label={t('venueAdmin.tabStats')} value={statsLocked ? <Icon name="lock" /> : ''} />
        <Row onClick={() => onOpen('boost')} icon={<Icon name="boost" />} label={t('venueAdmin.tabBoost')}
          value={boostQuota?.limit ? t('appVenue.boostsLeft', boostQuota.remaining) : ''} />
      </div>

      <p className="avh-caption">{t('appVenue.sectionAccount')}</p>
      <div className="acc-group">
        <Row onClick={() => onOpen('subscription')} icon={<Icon name="plan" />} label={t('venueAdmin.tabSubscription')}
          value={activePlan ? t(`subscriptionTiers.${currentUser.subscriptionTier}`) : t('appVenue.noPlan')} />
        <Row onClick={() => onOpen('account')} icon={<Icon name="login" />} label={t('appVenue.rowLogin')} />
        <Row onClick={() => onOpen('account', 'telegram')} icon={<Icon name="telegram" />} label={t('appVenue.rowTelegram')}
          value={currentUser?.telegramLinked ? t('appVenue.on') : t('appVenue.off')} />
      </div>

      <div className="acc-group">
        <Row onClick={onLogout} label={t('venueAdmin.logout')} danger />
      </div>
    </div>
  )
}
