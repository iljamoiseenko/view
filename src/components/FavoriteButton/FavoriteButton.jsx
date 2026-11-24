import { useNavigate } from 'react-router-dom'
import { Haptics, ImpactStyle } from '@capacitor/haptics'
import { useFavorites } from '../../context/FavoritesContext'
import { useLanguage } from '../../context/LanguageContext'
import { pressTab } from '../../native/tabNav'
import './FavoriteButton.css'

// Heart that saves a place/event (app only). Not signed in → Account tab,
// where the sign-in options are.
export default function FavoriteButton({ type, id, className = '' }) {
  const { isSaved, toggleSaved } = useFavorites()
  const { t } = useLanguage()
  const navigate = useNavigate()
  const saved = isSaved(type, id)

  const handleClick = async (e) => {
    // Cards are links — don't open the card underneath.
    e.preventDefault()
    e.stopPropagation()
    Haptics.impact({ style: saved ? ImpactStyle.Light : ImpactStyle.Medium }).catch(() => {})
    const ok = await toggleSaved(type, id)
    if (!ok) pressTab('account', navigate)
  }

  return (
    <button
      type="button"
      className={`fav-btn ${saved ? 'fav-btn--on' : ''} ${className}`}
      onClick={handleClick}
      aria-pressed={saved}
      aria-label={saved ? t('saved.remove') : t('saved.add')}
    >
      <svg viewBox="0 0 24 24" fill={saved ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
        <path d="M12 20.5s-7.5-4.6-9.2-9.4C1.6 7.6 3.9 4 7.4 4c2 0 3.5 1.1 4.6 2.6C13.1 5.1 14.6 4 16.6 4c3.5 0 5.8 3.6 4.6 7.1-1.7 4.8-9.2 9.4-9.2 9.4z" />
      </svg>
    </button>
  )
}
