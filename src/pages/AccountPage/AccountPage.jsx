import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import Consent from '../../components/Consent/Consent'
import { useLanguage } from '../../context/LanguageContext'
import { useFavorites } from '../../context/FavoritesContext'
import { api } from '../../api/client'
import { isAppShell } from '../../native/platform'
import SocialTiles from '../../components/SocialTiles/SocialTiles'
import { getReturnTo } from '../../utils/returnTo'
import { claimBookings } from '../../utils/bookingClaims'
import { kyivDateString } from '../../utils/kyivDate'
import './AccountPage.css'

// "Account" tab of the iOS app: profile, links that live in the site's header
// menu and footer on the web, language, logout and account deletion.

const Chevron = () => (
  <svg className="acc-row__chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="m9 6 6 6-6 6" />
  </svg>
)

export function Row({ to, href, onClick, label, value, danger, icon }) {
  const content = (
    <>
      {icon && <span className="acc-row__icon">{icon}</span>}
      <span className={`acc-row__label ${danger ? 'acc-row__label--danger' : ''}`}>{label}</span>
      {value && <span className="acc-row__value">{value}</span>}
      {!danger && <Chevron />}
    </>
  )
  if (to) return <Link to={to} className="acc-row">{content}</Link>
  if (href) return <a href={href} target="_blank" rel="noreferrer" className="acc-row">{content}</a>
  return <button type="button" className="acc-row" onClick={onClick}>{content}</button>
}

export const RowIcon = ({ d }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
)
export const ICONS = {
  saved: 'M12 20.5s-7.5-4.6-9.2-9.4C1.6 7.6 3.9 4 7.4 4c2 0 3.5 1.1 4.6 2.6C13.1 5.1 14.6 4 16.6 4c3.5 0 5.8 3.6 4.6 7.1-1.7 4.8-9.2 9.4-9.2 9.4z',
  plans: 'M9.500 11.700a3.700 3.700 0 1 0 0-7.400 3.700 3.700 0 0 0 0 7.400zM2.500 20c.600-3.700 3.400-5.800 7-5.800s6.400 2.100 7 5.800M19 7v6M16 10h6',
  bookings: 'M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v11a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5zM4 9h16M8 2.5v3M16 2.5v3M8 13h3',
  venue: 'M4 9.5V20h16V9.5M2.5 9.5 5 4h14l2.5 5.5M9.5 20v-5.5h5V20',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
}

// Next upcoming table booking, shown as a card at the top of a guest's account.
function NextBooking() {
  const { t } = useLanguage()
  const [booking, setBooking] = useState(undefined)

  useEffect(() => {
    claimBookings().then(() => api.get('/table-booking/my/bookings'))
      .then(list => {
        const today = kyivDateString()
        const upcoming = (Array.isArray(list) ? list : [])
          .filter(b => b.date >= today)
          .sort((a, b) => a.date === b.date ? (a.time || '').localeCompare(b.time || '') : a.date.localeCompare(b.date))
        setBooking(upcoming[0] || null)
      })
      .catch(() => setBooking(null))
  }, [])

  if (!booking) return null
  const date = new Date(`${booking.date}T00:00:00`)
  return (
    <Link to="/my-bookings" className="acc-booking">
      <span className="acc-booking__label">{t('account.nextBooking')}</span>
      <span className="acc-booking__place">{booking.placeName}</span>
      <span className="acc-booking__when">
        {date.getDate()} {t('common.monthsFull')[date.getMonth()]}{booking.time ? ` · ${booking.time}` : ''} · {t('venueAdmin.bookingPopupGuests', booking.partySize)}
      </span>
    </Link>
  )
}

export default function AccountPage() {
  const { currentUser, logout } = useAuth()
  const { t } = useLanguage()
  const { saved } = useFavorites()
  const navigate = useNavigate()
  const [signInError, setSignInError] = useState('')

  // Came here to sign in from another screen (inviting friends): go on from there.
  useEffect(() => {
    const path = currentUser && getReturnTo(currentUser.role)
    if (path) navigate(path)
  }, [currentUser?.id])

  const role = currentUser?.role
  const handleLogout = () => {
    logout()
    navigate('/account', { replace: true })
  }

  const savedCount = saved.places.length + saved.events.length

  return (
    <div className="acc-page">
      <div className="container acc-inner">
        <h1 className="acc-title">{t('tabs.account')}</h1>

        {currentUser ? (
          <Link to="/profile" className="acc-profile" aria-label={`${currentUser.name}. ${t('profile.edit')}`}>
            <div className="acc-profile__avatar">
              {currentUser.avatarUrl
                ? <img src={currentUser.avatarUrl} alt="" />
                : <span>{(currentUser.name || '?').trim().charAt(0).toUpperCase()}</span>}
            </div>
            <div className="acc-profile__text">
              <span className="acc-profile__name">{currentUser.name}</span>
              <span className="acc-profile__meta">
                {t(`account.role_${role}`)}{currentUser.email && !currentUser.email.endsWith('@users.viewtoday.site') ? ` · ${currentUser.email}` : ''}
              </span>
            </div>
            <Chevron />
          </Link>
        ) : (
          <>
            {/* Guests: Google / Apple tiles, or create an account with email */}
            <div className="acc-guest">
              <p className="acc-guest__title">{t('account.guestTitle')}</p>
              <p className="acc-guest__text">{t('account.guestText')}</p>
              <SocialTiles onError={setSignInError} />
              {signInError && <p className="acc-guest__error">{signInError}</p>}
              {isAppShell && <div className="acc-guest__or"><span>{t('account.or')}</span></div>}
              <Link to="/register-guest" className="acc-guest__create">{t('header.createAccount')}</Link>
              <p className="acc-guest__alt">
                {t('account.haveAccount')} <Link to="/login">{t('header.login')}</Link>
              </p>
              <Consent className="consent--on-dark" />
            </div>

          </>
        )}

        {/* Only venues publish events. */}
        {role === 'venue' && (
          <div className="acc-actions">
            <button type="button" className="acc-action acc-action--event" onClick={() => navigate('/add-event')}>
              <span className="acc-action__plus">+</span>
              <span className="acc-action__text">
                <b>{t('account.addEvent')}</b>
                <small>{t('account.addEventText')}</small>
              </span>
            </button>
          </div>
        )}

        {/* Venues have accounts of their own, with a separate sign-in and
            sign-up; a user account can't become one. */}
        {!currentUser && (
          <div className="acc-venue">
            <p className="acc-venue__title">{t('account.venueTitle')}</p>
            <p className="acc-venue__text">{t('account.venueText')}</p>
            <div className="acc-venue__actions">
              <Link to="/login?as=venue" className="btn btn-outline">{t('account.venueLogin')}</Link>
              <Link to="/register" className="btn btn-dark">{t('account.venueRegister')}</Link>
            </div>
          </div>
        )}

        {currentUser && <NextBooking />}

        {currentUser && (
          <div className="acc-group">
            <Row to="/saved" icon={<RowIcon d={ICONS.saved} />} label={t('saved.title')} value={savedCount ? String(savedCount) : ''} />
            <Row to="/plans" icon={<RowIcon d={ICONS.plans} />} label={t('plans.title')} />
            {role === 'user' && <Row to="/my-bookings" icon={<RowIcon d={ICONS.bookings} />} label={t('header.myBookings')} />}
            {role === 'venue' && <Row to="/venue" icon={<RowIcon d={ICONS.venue} />} label={t('header.myVenue')} />}
            {role === 'superadmin' && <Row to="/admin" icon={<RowIcon d={ICONS.venue} />} label={t('header.admin')} />}
          </div>
        )}

        {/* Language, feedback, about / legal pages and account deletion live
            one level down, like a Settings screen in any iOS app. */}
        <div className="acc-group">
          <Row to="/settings" icon={<RowIcon d={ICONS.settings} />} label={t('settings.title')} />
        </div>

        {currentUser && (
          <div className="acc-group">
            <Row onClick={handleLogout} label={t('header.logoutAccount')} danger />
          </div>
        )}
      </div>

    </div>
  )
}
