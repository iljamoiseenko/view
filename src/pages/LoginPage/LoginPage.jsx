import { useState } from 'react'
import { Link, useNavigate, useSearchParams, Navigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { useLanguage } from '../../context/LanguageContext'
import { isAppShell } from '../../native/platform'
import { getReturnTo } from '../../utils/returnTo'
import './LoginPage.css'

export default function LoginPage() {
  const { login, currentUser } = useAuth()
  const { t } = useLanguage()
  const navigate = useNavigate()
  // Users and venues have separate accounts; ?as=venue opens the venue side.
  // The choice only changes the texts and the sign-up link: where to go next
  // depends on the account that signed in.
  const [searchParams, setSearchParams] = useSearchParams()
  const kind = searchParams.get('as') === 'venue' ? 'venue' : 'user'
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const redirectFor = (role) => getReturnTo(role) || (role === 'superadmin' ? '/admin' : role === 'user' ? (isAppShell ? '/account' : '/my-bookings') : '/venue')

  if (currentUser) {
    return <Navigate to={redirectFor(currentUser.role)} replace />
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const user = await login(username, password)
      navigate(redirectFor(user.role), { replace: true })
    } catch (err) {
      setError(err.message || t('login.errorDefault'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="login-page">
      <div className="login-box">
        <div className="login-box__logo">VIEW</div>
        <h1 className="login-box__title">{t('login.title')}</h1>
        <div className="login-kind" role="tablist">
          {['user', 'venue'].map(key => (
            <button key={key} type="button" role="tab" aria-selected={kind === key} className={kind === key ? 'active' : ''}
              onClick={() => { setSearchParams(key === 'venue' ? { as: 'venue' } : {}, { replace: true }); setError('') }}>
              {t(`login.kind_${key}`)}
            </button>
          ))}
        </div>
        <p className="login-box__sub">{t(`login.sub_${kind}`)}</p>

        <form onSubmit={handleSubmit} className="login-form">
          <div className="login-field">
            <label className="login-label">{t(kind === 'venue' ? 'login.login' : 'login.emailOrLogin')}</label>
            <input
              className={`input ${error ? 'input--error' : ''}`}
              type="text"
              placeholder={kind === 'venue' ? t('login.loginPlaceholder') : 'you@example.com'}
              value={username}
              onChange={e => { setUsername(e.target.value); setError('') }}
              required
              autoComplete="username"
            />
          </div>

          <div className="login-field">
            <label className="login-label">{t('login.password')}</label>
            <input
              className={`input ${error ? 'input--error' : ''}`}
              type="password"
              placeholder="••••••••"
              value={password}
              onChange={e => { setPassword(e.target.value); setError('') }}
              required
              autoComplete="current-password"
            />
          </div>

          {error && <p className="login-error">{error}</p>}

          <button type="submit" className="btn btn-dark login-submit" disabled={loading}>
            {loading ? t('login.submitting') : t('login.submit')}
          </button>
        </form>

        <div className="login-footer-links">
          <Link to="/forgot-password" className="login-forgot">{t('login.forgot')}</Link>
          <span className="login-footer-sep">·</span>
          {kind === 'venue'
            ? <Link to="/register" className="login-forgot">{t('login.registerVenue')}</Link>
            : <Link to="/register-guest" className="login-forgot">{t('header.createAccount')}</Link>}
        </div>
      </div>
    </div>
  )
}
