import { useState, useEffect, useRef } from 'react'
import { Link, NavLink, useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { useLanguage } from '../../context/LanguageContext'
import { uploadAvatar } from '../../utils/uploadAvatar'
import HeaderBack from '../HeaderBack/HeaderBack'
import CityPicker from '../CityPicker/CityPicker'
import HeaderSnow, { isSnowSeason } from '../HeaderSnow/HeaderSnow'
import { isAppShell } from '../../native/platform'
import './Header.css'

const DEFAULT_AVATAR = (
  <svg viewBox="0 0 24 24" fill="currentColor">
    <path d="M12 12c2.76 0 5-2.24 5-5s-2.24-5-5-5-5 2.24-5 5 2.24 5 5 5zm0 2c-3.33 0-10 1.67-10 5v3h20v-3c0-3.33-6.67-5-10-5z"/>
  </svg>
)

export default function Header() {
  const { currentUser, logout, updateCurrentUser } = useAuth()
  const { lang, setLang, t } = useLanguage()
  const [menuOpen, setMenuOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [avatarUploading, setAvatarUploading] = useState(false)
  const navigate = useNavigate()
  const profileRef = useRef(null)
  const close = () => setMenuOpen(false)
  const closeProfile = () => setProfileOpen(false)
  const { pathname } = useLocation()

  // Close the menu on any navigation, including ones that don't go through its
  // own links (e.g. the iOS app's bottom tab bar).
  useEffect(() => { setMenuOpen(false) }, [pathname])

  const profilePath = currentUser?.role === 'superadmin' ? '/admin' : currentUser?.role === 'user' ? '/my-bookings' : '/venue'
  const profileLabel = currentUser?.role === 'user' ? t('header.myBookings') : t('header.profile')

  useEffect(() => {
    if (!profileOpen) return
    const onDocClick = (e) => {
      if (profileRef.current && !profileRef.current.contains(e.target)) closeProfile()
    }
    const onKeyDown = (e) => { if (e.key === 'Escape') closeProfile() }
    document.addEventListener('mousedown', onDocClick)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onDocClick)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [profileOpen])

  const handleLogout = () => {
    logout()
    navigate('/')
    close()
    closeProfile()
  }

  const handleAvatarChange = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setAvatarUploading(true)
    try {
      updateCurrentUser({ avatarUrl: await uploadAvatar(currentUser.id, file) })
    } catch {
      // silently fail
    } finally {
      setAvatarUploading(false)
      e.target.value = ''
    }
  }

  const avatar = (className) => (
    <label className={className} title={t('header.changeAvatar')}>
      {avatarUploading ? (
        <span className="header__avatar-spinner" />
      ) : currentUser.avatarUrl ? (
        <img src={currentUser.avatarUrl} alt="" />
      ) : DEFAULT_AVATAR}
      <input type="file" accept="image/*" onChange={handleAvatarChange} disabled={avatarUploading} />
    </label>
  )

  return (
    <header className="header">
      {isAppShell && isSnowSeason() && <HeaderSnow />}
      <div className="container header__inner">

        <Link to="/" className="header__logo" onClick={close}>VIEW</Link>
        {isAppShell && <HeaderBack />}
        <CityPicker />

        {/* Desktop nav */}
        <nav className="header__nav">
          <NavLink to="/" end className={({ isActive }) => `header__link ${isActive ? 'active' : ''}`}>{t('header.venues')}</NavLink>
          <NavLink to="/events" className={({ isActive }) => `header__link ${isActive ? 'active' : ''}`}>{t('header.events')}</NavLink>
          <NavLink to="/collections" className={({ isActive }) => `header__link ${isActive ? 'active' : ''}`}>{t('header.collections')}</NavLink>
          <NavLink to="/pricing" className={({ isActive }) => `header__link ${isActive ? 'active' : ''}`}>{t('header.pricing')}</NavLink>
          <NavLink to="/about" className={({ isActive }) => `header__link ${isActive ? 'active' : ''}`}>{t('header.about')}</NavLink>
          {currentUser?.role === 'superadmin' && (
            <NavLink to="/admin" className={({ isActive }) => `header__link ${isActive ? 'active' : ''}`}>{t('header.admin')}</NavLink>
          )}
          {currentUser?.role === 'venue' && (
            <NavLink to="/venue" className={({ isActive }) => `header__link ${isActive ? 'active' : ''}`}>{t('header.myVenue')}</NavLink>
          )}
        </nav>

        {/* Desktop right */}
        <div className="header__right">
          <button
            className="header__lang"
            onClick={() => setLang(lang === 'uk' ? 'en' : 'uk')}
            aria-label="Switch language"
          >
            {lang === 'uk' ? 'EN' : 'UK'}
          </button>
          <div className="header__profile" ref={profileRef}>
            {currentUser ? (
              <button
                className="header__avatar-btn"
                onClick={() => setProfileOpen(v => !v)}
                aria-haspopup="menu"
                aria-expanded={profileOpen}
                aria-label={t('header.profile')}
              >
                {currentUser.avatarUrl ? <img src={currentUser.avatarUrl} alt="" /> : DEFAULT_AVATAR}
              </button>
            ) : (
              <button
                className="header__login-text"
                onClick={() => setProfileOpen(v => !v)}
                aria-haspopup="menu"
                aria-expanded={profileOpen}
              >
                {t('header.login')}
              </button>
            )}

            {profileOpen && (
              <div className="header__profile-menu" role="menu">
                {currentUser ? (
                  <>
                    <div className="header__profile-menu-head">
                      {avatar('header__avatar header__avatar--menu')}
                      <Link to="/profile" className="header__profile-menu-name" onClick={closeProfile}>{currentUser.name}</Link>
                    </div>
                    <Link to={profilePath} className="header__profile-menu-item" onClick={closeProfile}>
                      {profileLabel}
                    </Link>
                    <Link to="/settings" className="header__profile-menu-item" onClick={closeProfile}>
                      {t('settings.title')}
                    </Link>
                    <button className="header__profile-menu-item header__profile-menu-item--danger" onClick={handleLogout}>
                      {t('header.logoutAccount')}
                    </button>
                  </>
                ) : (
                  <div className="header__profile-guest">
                    <span className="header__profile-guest-label">{t('header.yourAccount')}</span>
                    <span className="header__profile-guest-icon">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M4 9.5V20a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V9.5" />
                        <path d="M2 7l2-4h16l2 4a3 3 0 0 1-5.5 1.7A3 3 0 0 1 12 10a3 3 0 0 1-4.5-1.3A3 3 0 0 1 2 7z" />
                        <path d="M9.5 21v-6h5v6" />
                      </svg>
                    </span>
                    <span className="header__profile-guest-title">{t('header.manageVenuePage')}</span>
                    <p className="header__profile-guest-desc">{t('header.manageVenueDesc')}</p>
                    <Link to="/login?as=venue" className="header__profile-guest-cta" onClick={closeProfile}>
                      {t('header.login')}
                    </Link>
                    <span className="header__profile-guest-signup-q">{t('header.firstTime')}</span>
                    <Link to="/register" className="header__profile-guest-register" onClick={closeProfile}>
                      {t('header.createAccount')}
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M5 12h14M13 6l6 6-6 6" />
                      </svg>
                    </Link>
                    <p className="header__profile-guest-hint">{t('header.addVenueHint')}</p>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Burger */}
        <button
          className={`header__burger ${menuOpen ? 'open' : ''}`}
          onClick={() => setMenuOpen(v => !v)}
          aria-label={t('header.menu')}
        >
          <span /><span /><span />
        </button>
      </div>

      {/* Mobile menu overlay */}
      {menuOpen && (
        <div className="header__mobile-menu">
          <nav className="header__mobile-nav">
            <NavLink to="/" end className={({ isActive }) => `header__mobile-link ${isActive ? 'active' : ''}`} onClick={close}>{t('header.venues')}</NavLink>
            <NavLink to="/events" className={({ isActive }) => `header__mobile-link ${isActive ? 'active' : ''}`} onClick={close}>{t('header.events')}</NavLink>
            <NavLink to="/collections" className={({ isActive }) => `header__mobile-link ${isActive ? 'active' : ''}`} onClick={close}>{t('header.collections')}</NavLink>
            <NavLink to="/pricing" className={({ isActive }) => `header__mobile-link ${isActive ? 'active' : ''}`} onClick={close}>{t('header.pricing')}</NavLink>
            <NavLink to="/about" className={({ isActive }) => `header__mobile-link ${isActive ? 'active' : ''}`} onClick={close}>{t('header.about')}</NavLink>
            {currentUser?.role === 'superadmin' && (
              <NavLink to="/admin" className={({ isActive }) => `header__mobile-link ${isActive ? 'active' : ''}`} onClick={close}>{t('header.admin')}</NavLink>
            )}
            {currentUser?.role === 'venue' && (
              <NavLink to="/venue" className={({ isActive }) => `header__mobile-link ${isActive ? 'active' : ''}`} onClick={close}>{t('header.myVenue')}</NavLink>
            )}
          </nav>

          <div className="header__mobile-footer">
            <button
              className="header__lang header__lang--mobile"
              onClick={() => setLang(lang === 'uk' ? 'en' : 'uk')}
            >
              {lang === 'uk' ? 'English' : 'Українська'}
            </button>
            {currentUser ? (
              <>
                <div className="header__mobile-user">
                  {avatar('header__avatar header__avatar--mobile')}
                  <Link to="/profile" onClick={close}>{currentUser.name}</Link>
                </div>
                <Link to="/settings" className="header__mobile-settings" onClick={close}>{t('settings.title')}</Link>
                <button className="header__mobile-logout" onClick={handleLogout}>{t('header.logoutAccount')}</button>
              </>
            ) : (
              <>
                <Link to="/login" className="btn btn-dark" style={{width:'100%', textAlign:'center'}} onClick={close}>
                  {t('header.login')}
                </Link>
                <Link to="/register" className="btn btn-outline" style={{width:'100%', textAlign:'center'}} onClick={close}>
                  {t('login.registerVenue')}
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  )
}
