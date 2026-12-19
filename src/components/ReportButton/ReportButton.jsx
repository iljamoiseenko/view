import { useState } from 'react'
import { useLanguage } from '../../context/LanguageContext'
import { publicOrigin } from '../../native/platform'
import FeedbackModal from '../Footer/FeedbackModal'
import './ReportButton.css'

// "Report" at the bottom of a venue or event page. The complaint reaches the
// team by email, with a link to the page it's about.
export default function ReportButton({ name, path }) {
  const { t } = useLanguage()
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="report-btn" onClick={() => setOpen(true)}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 21V4M5 4h11l-2 4 2 4H5" /></svg>
        {t('report.btn')}
      </button>
      {open && <FeedbackModal report={`${name}\n${publicOrigin()}${path}`} onClose={() => setOpen(false)} />}
    </>
  )
}
