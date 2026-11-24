import { useEffect, useState } from 'react'
import { Share } from '@capacitor/share'
import { Haptics, ImpactStyle } from '@capacitor/haptics'
import { useLanguage } from '../../context/LanguageContext'
import { isNative, isAppShell, publicOrigin } from '../../native/platform'

// Opens the native share sheet in the iOS app (and navigator.share on mobile web).
// Hidden where sharing isn't supported, e.g. most desktop browsers. `icon`
// renders just the share glyph (the round buttons over app detail pages).
export default function ShareButton({ title, text, path, className = 'btn btn-outline', icon = false }) {
  const { t } = useLanguage()
  // Always shown in the app shell — including the ?app=1 dev preview, where it
  // has to be visible to be designed even if the desktop browser can't share.
  const [canShare, setCanShare] = useState(isNative || isAppShell)

  useEffect(() => {
    if (isNative || isAppShell) return
    Share.canShare().then(r => setCanShare(r.value)).catch(() => setCanShare(false))
  }, [])

  if (!canShare) return null

  const handleShare = async () => {
    if (isNative) Haptics.impact({ style: ImpactStyle.Light }).catch(() => {})
    try {
      await Share.share({ title, text, url: `${publicOrigin()}${path}` })
    } catch { /* user dismissed the sheet */ }
  }

  if (icon) {
    return (
      <button type="button" className={className} onClick={handleShare} aria-label={t('common.share')}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 15V3M7.5 7.5 12 3l4.5 4.5" />
          <path d="M8 10H6.5A1.5 1.5 0 0 0 5 11.5v8A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5v-8a1.5 1.5 0 0 0-1.5-1.5H16" />
        </svg>
      </button>
    )
  }

  return (
    <button type="button" className={className} onClick={handleShare}>
      {t('common.share')}
    </button>
  )
}
