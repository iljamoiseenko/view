import { useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { useLanguage } from '../../context/LanguageContext'
import { isAppShell, isNative } from '../../native/platform'
import { googleSignInAvailable } from '../../native/socialLogin'
import './SignInPanel.css'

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

// Google / Apple tiles (iOS app only). On the website there is nothing to show.
export function SocialTiles({ onError }) {
  const { loginWithProvider } = useAuth()
  const { t } = useLanguage()
  const [busy, setBusy] = useState(false)
  if (!isAppShell) return null

  // Google needs OAuth client IDs (native/socialLogin.js); the ?app=1 dev
  // preview shows the tile anyway so the layout can be designed.
  const showGoogle = googleSignInAvailable || !isNative

  const signIn = async (provider) => {
    onError('')
    setBusy(true)
    try {
      await loginWithProvider(provider)
    } catch (err) {
      onError(err.message || t('account.signInError'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="acc-social-row">
      {showGoogle && (
        <button type="button" className="acc-social" disabled={busy} onClick={() => signIn('google')} aria-label={t('account.withGoogle')}>
          <GoogleLogo />
        </button>
      )}
      <button type="button" className="acc-social acc-social--apple" disabled={busy} onClick={() => signIn('apple')} aria-label={t('account.withApple')}>
        <AppleLogo />
      </button>
    </div>
  )
}

// Sign in or create a user account without leaving the page that needs it
// (e.g. the last step of "add event"). Once signed in, currentUser changes and
// that page carries on by itself.
export default function SignInPanel({ title, text }) {
  const { login, registerGuest } = useAuth()
  const { t } = useLanguage()
  const [mode, setMode] = useState('create')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const creating = mode === 'create'

  const submit = async (e) => {
    e.preventDefault()
    setError('')
    if (creating && password.length < 6) return setError(t('registerGuest.errPasswordLen'))
    setBusy(true)
    try {
      if (creating) await registerGuest({ email: email.trim(), password, name: name.trim() })
      else await login(email.trim(), password)
    } catch (err) {
      setError(err.message || t(creating ? 'registerGuest.errDefault' : 'login.errorDefault'))
      setBusy(false)
    }
  }

  return (
    <div className="sip">
      <h2 className="sip__title">{title}</h2>
      {text && <p className="sip__text">{text}</p>}
      <SocialTiles onError={setError} />
      {isAppShell && <div className="sip__or"><span>{t('account.or')}</span></div>}
      <div className="sip__modes" role="tablist">
        {['create', 'login'].map(key => (
          <button key={key} type="button" role="tab" aria-selected={mode === key} className={mode === key ? 'active' : ''}
            onClick={() => { setMode(key); setError('') }}>
            {t(key === 'create' ? 'signInPanel.create' : 'signInPanel.login')}
          </button>
        ))}
      </div>
      <form className="sip__form" onSubmit={submit}>
        {creating && (
          <input className="input" type="text" value={name} onChange={e => setName(e.target.value)}
            placeholder={t('registerGuest.name')} aria-label={t('registerGuest.name')} autoComplete="name" />
        )}
        <input className="input" type={creating ? 'email' : 'text'} required value={email} onChange={e => setEmail(e.target.value)}
          placeholder={t(creating ? 'registerGuest.email' : 'signInPanel.emailOrLogin')} aria-label={t(creating ? 'registerGuest.email' : 'signInPanel.emailOrLogin')}
          autoComplete={creating ? 'email' : 'username'} autoCapitalize="none" autoCorrect="off" />
        <input className="input" type="password" required value={password} onChange={e => setPassword(e.target.value)}
          placeholder={t(creating ? 'signInPanel.newPassword' : 'login.password')} aria-label={t('login.password')}
          autoComplete={creating ? 'new-password' : 'current-password'} />
        {error && <p className="sip__error" role="alert">{error}</p>}
        <button type="submit" className="btn btn-dark sip__submit" disabled={busy}>
          {creating ? t(busy ? 'registerGuest.submitting' : 'signInPanel.createBtn') : t(busy ? 'login.submitting' : 'signInPanel.loginBtn')}
        </button>
      </form>
    </div>
  )
}
