import LegalDoc from './LegalDoc'

// Rules of use for everyone with an account: what may not be published and how
// complaints are handled. Unlike /terms it says nothing about website payments,
// so the iOS app shows it too.
export default function RulesPage() {
  return <LegalDoc doc="rules" />
}
