import { useLanguage } from '../../context/LanguageContext'
import './LegalPages.css'

// A plain legal text page; `doc` is its section in translations.js.
export default function LegalDoc({ doc }) {
  const { t } = useLanguage()
  return (
    <div className="legal">
      <div className="legal__hero">
        <div className="container">
          <p className="legal__eyebrow">{t(`${doc}.eyebrow`)}</p>
          <h1 className="legal__title">{t(`${doc}.title`)}</h1>
          <p className="legal__updated">{t(`${doc}.updated`)}</p>
        </div>
      </div>

      <div className="container">
        <div className="legal__body">
          {t(`${doc}.sections`).map((s, i) => (
            <div className="legal__section" key={i}>
              <h2>{s.title}</h2>
              <p dangerouslySetInnerHTML={{ __html: s.text }} />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
