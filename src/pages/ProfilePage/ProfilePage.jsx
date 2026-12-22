import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { useLanguage } from '../../context/LanguageContext'
import { api } from '../../api/client'
import { uploadAvatar } from '../../utils/uploadAvatar'
import '../AccountPage/AccountPage.css'
import '../SettingsPage/SettingsPage.css'
import './ProfilePage.css'

const NAME_MAX = 40

// Account tab → the profile card: one's own photo and name, as friends see
// them in plans.
export default function ProfilePage() {
  const { currentUser, loading, updateCurrentUser } = useAuth()
  if (loading) return null
  if (!currentUser) return <Navigate to="/account" replace />
  return <Profile key={currentUser.id} user={currentUser} onChange={updateCurrentUser} />
}

function Profile({ user, onChange }) {
  const { t } = useLanguage()
  const [name, setName] = useState(user.name || '')
  const [busy, setBusy] = useState('')       // '' | 'photo' | 'name'
  const [saved, setSaved] = useState(false)
  const [photoError, setPhotoError] = useState('')
  const [nameError, setNameError] = useState('')

  const clean = name.trim()
  const changed = clean !== (user.name || '')
  const email = user.email && user.email.includes('@') && !user.email.endsWith('@users.viewtoday.site') ? user.email : ''

  const changePhoto = async (save) => {
    setBusy('photo'); setPhotoError('')
    try {
      onChange({ avatarUrl: await save() })
    } catch {
      setPhotoError(t('profile.photoError'))
    } finally {
      setBusy('')
    }
  }

  const pickPhoto = (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (file) changePhoto(() => uploadAvatar(user.id, file))
  }

  const removePhoto = () => changePhoto(async () => (await api.put(`/users/${user.id}`, { avatarUrl: null })).avatarUrl)

  const saveName = async (e) => {
    e.preventDefault()
    if (!clean || !changed || busy) return
    setBusy('name'); setNameError('')
    try {
      const updated = await api.put(`/users/${user.id}`, { name: clean })
      onChange({ name: updated.name })
      setName(updated.name)
      setSaved(true)
      document.activeElement?.blur()
    } catch (err) {
      setNameError(err.message === 'Failed to fetch' || err.message === 'Load failed' ? t('profile.nameError') : err.message)
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="acc-page">
      <div className="container acc-inner">
        <h1 className="acc-title">{t('profile.title')}</h1>

        <div className="prof-photo">
          <label className={`prof-photo__pick ${busy === 'photo' ? 'is-busy' : ''}`}>
            <span className="prof-photo__circle">
              {user.avatarUrl ? <img src={user.avatarUrl} alt="" /> : (user.name || '?').trim().charAt(0).toUpperCase()}
            </span>
            <span className="prof-photo__label">{busy === 'photo' ? t('profile.photoSaving') : t(user.avatarUrl ? 'profile.changePhoto' : 'profile.addPhoto')}</span>
            <input type="file" accept="image/*" className="sr-only" onChange={pickPhoto} disabled={!!busy} />
          </label>
          {user.avatarUrl && busy !== 'photo' && <button type="button" className="prof-photo__remove" onClick={removePhoto} disabled={!!busy}>{t('profile.removePhoto')}</button>}
          {photoError && <p className="prof-error" role="alert">{photoError}</p>}
        </div>

        <form onSubmit={saveName}>
          <label className="set-caption" htmlFor="profile-name">{t('profile.name')}</label>
          <input
            id="profile-name"
            className="prof-input"
            value={name}
            maxLength={NAME_MAX}
            autoComplete="name"
            enterKeyHint="done"
            onChange={e => { setName(e.target.value); setSaved(false); setNameError('') }}
          />
          {nameError
            ? <p className="prof-error" role="alert">{nameError}</p>
            : <p className="prof-hint">{t('profile.hint')}</p>}
          <button type="submit" className="prof-save" disabled={!clean || !changed || !!busy}>
            {busy === 'name' ? t('profile.saving') : saved && !changed ? t('profile.saved') : t('common.save')}
          </button>
          <span className="sr-only" role="status">{saved && !changed ? t('profile.saved') : ''}</span>
        </form>

        {email && (
          <>
            <p className="set-caption prof-email">Email</p>
            <div className="acc-group"><div className="acc-row prof-row">{email}</div></div>
          </>
        )}
      </div>
    </div>
  )
}
