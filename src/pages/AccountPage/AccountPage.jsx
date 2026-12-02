import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { useLanguage } from '../../context/LanguageContext'
import { useFavorites } from '../../context/FavoritesContext'
import { useApp } from '../../context/AppContext'
import { api } from '../../api/client'
import { isAppShell, isNative } from '../../native/platform'
import { googleSignInAvailable } from '../../native/socialLogin'
import { kyivDateString } from '../../utils/kyivDate'
import DeleteAccount from '../../components/DeleteAccount/DeleteAccount'
import FeedbackModal from '../../components/Footer/FeedbackModal'
import './AccountPage.css'

// "Account" tab of the iOS app: profile, links that live in the site's header
// menu and footer on the web, language, logout and account deletion.

const Chevron = () => (
  <svg className="acc-row__chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="m9 6 6 6-6 6" />
  </svg>
)

function Row({ to, href, onClick, label, value, danger, icon }) {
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

const AppleLogo = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M16.37 12.6c-.02-2.24 1.83-3.32 1.91-3.37-1.04-1.52-2.66-1.73-3.24-1.75-1.38-.14-2.69.81-3.39.81-.7 0-1.78-.79-2.92-.77-1.5.02-2.89.87-3.66 2.21-1.56 2.71-.4 6.72 1.12 8.92.75 1.07 1.63 2.28 2.79 2.24 1.12-.05 1.54-.72 2.89-.72 1.35 0 1.73.72 2.91.7 1.2-.02 1.96-1.09 2.7-2.17.85-1.24 1.2-2.45 1.22-2.51-.03-.01-2.33-.9-2.35-3.57zM14.15 6.02c.62-.75 1.03-1.78.92-2.82-.89.04-1.97.59-2.6 1.34-.57.66-1.07 1.72-.94 2.73.99.08 2-.5 2.62-1.25z" />
  </svg>
)

const GoogleLogo = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" />
    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
  </svg>
)

const RowIcon = ({ d }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
)
const ICONS = {
  saved: 'M12 20.5s-7.5-4.6-9.2-9.4C1.6 7.6 3.9 4 7.4 4c2 0 3.5 1.1 4.6 2.6C13.1 5.1 14.6 4 16.6 4c3.5 0 5.8 3.6 4.6 7.1-1.7 4.8-9.2 9.4-9.2 9.4z',
  bookings: 'M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v11a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5zM4 9h16M8 2.5v3M16 2.5v3M8 13h3',
  venue: 'M4 9.5V20h16V9.5M2.5 9.5 5 4h14l2.5 5.5M9.5 20v-5.5h5V20',
  events: 'M4 7.5A2.5 2.5 0 0 1 6.5 5h11A2.5 2.5 0 0 1 20 7.5v2a2 2 0 0 0 0 4v2a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 15.5v-2a2 2 0 0 0 0-4zM10 5v13',
}

// Next upcoming table booking, shown as a card at the top of a guest's account.
function NextBooking() {
  const { t } = useLanguage()
  const [booking, setBooking] = useState(undefined)

  useEffect(() => {
    api.get('/table-booking/my/bookings')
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
  const { currentUser, logout, loginWithProvider, becomeVenue } = useAuth()
  const { reload } = useApp()
  const { lang, setLang, t } = useLanguage()
  const { saved } = useFavorites()
  const navigate = useNavigate()
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  const [signingIn, setSigningIn] = useState(null)
  const [signInError, setSignInError] = useState('')

  const role = currentUser?.role
  const handleLogout = () => {
    logout()
    navigate('/account', { replace: true })
  }

  const handleProviderSignIn = async (provider) => {
    setSignInError('')
    setSigningIn(provider)
    try {
      await loginWithProvider(provider)
    } catch (err) {
      setSignInError(err.message || t('account.signInError'))
    } finally {
      setSigningIn(null)
    }
  }

  const [addingVenue, setAddingVenue] = useState(false)

  // "+ Додати заклад": signed out → the standard venue sign-up (which ends in
  // onboarding); a guest account is turned into a venue account in place.
  const handleAddVenue = async () => {
    if (!currentUser) { navigate('/register'); return }
    if (!window.confirm(t('account.becomeVenueConfirm'))) return
    setAddingVenue(true)
    try {
      await becomeVenue()
      await reload?.()
      navigate('/venue?onboarding=1')
    } catch (err) {
      setSignInError(err.message)
    } finally {
      setAddingVenue(false)
    }
  }

  const canAddEvent = role !== 'superadmin'
  const canAddVenue = !currentUser || role === 'user'

  const savedCount = saved.places.length + saved.events.length
  // Google needs OAuth client IDs (native/socialLogin.js); the ?app=1 dev preview
  // shows the tile anyway so the layout can be designed.
  const showGoogle = googleSignInAvailable || (isAppShell && !isNative)

  return (
    <div className="acc-page">
      <div className="container acc-inner">
        <h1 className="acc-title">{t('tabs.account')}</h1>

        {currentUser ? (
          <div className="acc-profile">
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
          </div>
        ) : (
          <>
            {/* Guests: Google / Apple tiles, or create an account with email */}
            <div className="acc-guest">
              <p className="acc-guest__title">{t('account.guestTitle')}</p>
              <p className="acc-guest__text">{t('account.guestText')}</p>
              <div className="acc-social-row">
                {showGoogle && (
                  <button type="button" className="acc-social" disabled={!!signingIn} onClick={() => handleProviderSignIn('google')} aria-label={t('account.withGoogle')}>
                    <GoogleLogo />
                  </button>
                )}
                {isAppShell && (
                  <button type="button" className="acc-social acc-social--apple" disabled={!!signingIn} onClick={() => handleProviderSignIn('apple')} aria-label={t('account.withApple')}>
                    <AppleLogo />
                  </button>
                )}
              </div>
              {signInError && <p className="acc-guest__error">{signInError}</p>}
              <div className="acc-guest__or"><span>{t('account.or')}</span></div>
              <Link to="/register-guest" className="acc-guest__create">{t('header.createAccount')}</Link>
              <p className="acc-guest__alt">
                {t('account.haveAccount')} <Link to="/login">{t('header.login')}</Link>
              </p>
            </div>

          </>
        )}

        {(canAddEvent || canAddVenue) && (
          <div className="acc-actions">
            {canAddEvent && (
              <button type="button" className="acc-action acc-action--event" onClick={() => navigate('/add-event')}>
                <span className="acc-action__plus">+</span>
                <span className="acc-action__text">
                  <b>{t('account.addEvent')}</b>
                  <small>{t('account.addEventText')}</small>
                </span>
              </button>
            )}
            {canAddVenue && (
              <button type="button" className="acc-action acc-action--venue" disabled={addingVenue} onClick={handleAddVenue}>
                <span className="acc-action__plus">+</span>
                <span className="acc-action__text">
                  <b>{t('account.addVenue')}</b>
                  <small>{t('account.addVenueText')}</small>
                </span>
              </button>
            )}
          </div>
        )}
        {!currentUser && (
          <p className="acc-venue-login">{t('account.venueHasAccount')} <Link to="/login">{t('header.login')}</Link></p>
        )}

        {currentUser && <NextBooking />}

        {currentUser && (
          <div className="acc-group">
            <Row to="/saved" icon={<RowIcon d={ICONS.saved} />} label={t('saved.title')} value={savedCount ? String(savedCount) : ''} />
            {role === 'user' && <Row to="/my-bookings" icon={<RowIcon d={ICONS.bookings} />} label={t('header.myBookings')} />}
            {role === 'user' && <Row to="/my-events" icon={<RowIcon d={ICONS.events} />} label={t('myEvents.title')} />}
            {role === 'venue' && <Row to="/venue" icon={<RowIcon d={ICONS.venue} />} label={t('header.myVenue')} />}
            {role === 'superadmin' && <Row to="/admin" icon={<RowIcon d={ICONS.venue} />} label={t('header.admin')} />}
          </div>
        )}

        <div className="acc-group">
          <Row
            onClick={() => setLang(lang === 'uk' ? 'en' : 'uk')}
            label={t('account.language')}
            value={lang === 'uk' ? 'Українська' : 'English'}
          />
        </div>

        <div className="acc-group">
          <Row to="/about" label={t('header.about')} />
          <Row onClick={() => setFeedbackOpen(true)} label={t('footer.feedbackBtn')} />
          <Row href="https://www.instagram.com/theview_events/" label="Instagram" />
        </div>

        <div className="acc-group">
          {/* The public offer and refund policy describe website (WayForPay) payments;
              in the app purchases go through Apple and its terms. */}
          {!isAppShell && <Row to="/terms" label={t('footer.terms')} />}
          {!isAppShell && <Row to="/refund-policy" label={t('footer.refundPolicy')} />}
          <Row to="/privacy" label={t('footer.privacy')} />
          <Row to="/contacts" label={t('footer.contacts')} />
        </div>

        {currentUser && (
          <div className="acc-group">
            <Row onClick={handleLogout} label={t('header.logoutAccount')} danger />
          </div>
        )}

        {currentUser && role !== 'superadmin' && <DeleteAccount />}

        <p className="acc-copy">© 2026 View</p>
      </div>

      {feedbackOpen && <FeedbackModal onClose={() => setFeedbackOpen(false)} />}
    </div>
  )
}
