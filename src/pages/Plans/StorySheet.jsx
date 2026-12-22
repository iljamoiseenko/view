import { useEffect, useState } from 'react'
import { useLanguage } from '../../context/LanguageContext'
import { storyLines } from './planText'
import { copyText, drawStory, planLink, shareStory, STICKER_SPOT } from './shareInvite'

// Shown before sharing to stories: the picture, and what to do in Instagram.
// It can't put the link on a story for us, so the person adds a link sticker.
export default function StorySheet({ plan, onClose }) {
  const { t } = useLanguage()
  const [picture, setPicture] = useState(null) // { canvas, src }
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let gone = false
    drawStory(plan, storyLines(plan, t))
      .then(canvas => { if (!gone) setPicture({ canvas, src: canvas.toDataURL('image/jpeg', 0.85) }) })
      .catch(() => { if (!gone) setFailed(true) })
    return () => { gone = true }
  }, [plan])

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = '' }
  }, [])

  const copy = async () => setCopied(await copyText(planLink(plan)))
  const share = async () => {
    setBusy(true)
    setFailed(false)
    try {
      await copy()
      await shareStory(plan, picture.canvas)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="story-sheet" role="dialog" aria-modal="true" aria-label={t('plans.story.title')}>
      <div className="story-sheet__head">
        <h2>{t('plans.story.title')}</h2>
        <button type="button" onClick={onClose}>{t('plans.story.done')}</button>
      </div>
      <div className="story-sheet__body">
        <div className="story-sheet__picture" aria-busy={!picture}>
          {picture && <img src={picture.src} alt={t('plans.story.alt')} />}
          {picture && <span style={{ top: `${STICKER_SPOT.top * 100}%`, height: `${STICKER_SPOT.height * 100}%` }}>{t('plans.story.spot')}</span>}
        </div>
        <ol className="story-sheet__steps">
          {t('plans.story.steps').map(step => <li key={step}>{step}</li>)}
        </ol>
        <p className="plan-hint">{t('plans.story.privacy')}</p>
      </div>
      <div className="story-sheet__foot">
        {failed && <p className="plan-error" role="alert">{t('plans.story.failed')}</p>}
        <button type="button" className="plan-btn plan-btn--main" disabled={!picture || busy} onClick={share}>{t(picture || failed ? 'plans.story.share' : 'plans.drawing')}</button>
        <button type="button" className="plan-textbtn" onClick={copy}>{t(copied ? 'plans.toast.copied' : 'plans.copyLink')}</button>
      </div>
    </div>
  )
}
