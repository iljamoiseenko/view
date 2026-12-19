import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useLanguage } from '../../context/LanguageContext'
import { api } from '../../api/client'
import './Footer.css'

// "Help us make View better" feedback form — opened from the site footer and
// from the Account tab in the iOS app. With `report` (what the complaint is about)
// it becomes a complaint form.
export default function FeedbackModal({ onClose, report }) {
  const { t } = useLanguage()
  const [feedbackText, setFeedbackText] = useState('')
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  const [failed, setFailed] = useState(false)

  const submitFeedback = async (e) => {
    e.preventDefault()
    if (!feedbackText.trim() || sending) return
    setSending(true)
    setFailed(false)
    try {
      await api.post('/feedback', report ? { message: `${report}\n\n${feedbackText.trim()}`, report: true } : { message: feedbackText.trim() })
      setSent(true)
      setFeedbackText('')
    } catch {
      setFailed(true)
    } finally {
      setSending(false)
    }
  }

  // In <body>, so that the app's header is dimmed along with the page.
  return createPortal(
    <div className="footer__feedback-overlay" onClick={onClose}>
      <div className="footer__feedback-modal" onClick={e => e.stopPropagation()}>
        <div className="footer__feedback-modal__head">
          <h3>{t(report ? 'report.title' : 'footer.feedbackBtn')}</h3>
          <button className="footer__feedback-modal__close" onClick={onClose}>✕</button>
        </div>
        {sent ? (
          <div className="footer__feedback-sent">
            <span className="footer__feedback-sent__icon">✓</span>
            <p>{t(report ? 'report.sent' : 'footer.feedbackSent')}</p>
            <button type="button" className="btn btn-dark" onClick={onClose}>{t('common.close')}</button>
          </div>
        ) : (
          <form onSubmit={submitFeedback}>
            <p className="footer__feedback-prompt">{t(report ? 'report.prompt' : 'footer.feedbackPrompt')}</p>
            <textarea
              className="input textarea footer__feedback-textarea"
              rows={5}
              value={feedbackText}
              onChange={e => setFeedbackText(e.target.value)}
              placeholder={t(report ? 'report.placeholder' : 'footer.feedbackPlaceholder')}
              autoFocus
              required
            />
            {failed && <p role="alert" style={{ color: 'var(--error)', fontSize: 14, marginTop: 8 }}>{t('report.failed')}</p>}
            <button type="submit" className="btn btn-dark footer__feedback-submit" disabled={sending || !feedbackText.trim()}>
              {sending ? t('common.sending') : t('common.send')}
            </button>
          </form>
        )}
      </div>
    </div>,
    document.body,
  )
}
