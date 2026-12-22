import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AppProvider } from './context/AppContext'
import { AuthProvider } from './context/AuthContext'
import { FavoritesProvider } from './context/FavoritesContext'
import { LanguageProvider } from './context/LanguageContext'
import ProtectedRoute from './components/ProtectedRoute'
import DataGate from './components/DataGate/DataGate'
import Header from './components/Header/Header'
import Footer from './components/Footer/Footer'
import HomePage from './pages/HomePage/HomePage'
import PlaceDetailPage from './pages/PlaceDetailPage/PlaceDetailPage'
import EventDetailPage from './pages/EventDetailPage/EventDetailPage'
import SearchPage from './pages/SearchPage/SearchPage'
import EventsPage from './pages/EventsPage/EventsPage'
import LoginPage from './pages/LoginPage/LoginPage'
import SuperAdminPage from './pages/SuperAdmin/SuperAdminPage'
import VenueAdminPage from './pages/VenueAdmin/VenueAdminPage'
import RegisterPage from './pages/RegisterPage/RegisterPage'
import AboutPage from './pages/AboutPage/AboutPage'
import PricingPage from './pages/PricingPage/PricingPage'
import CollectionsPage from './pages/CollectionsPage/CollectionsPage'
import CollectionDetailPage from './pages/CollectionDetailPage/CollectionDetailPage'
import CuratedListDetailPage from './pages/CuratedListDetailPage/CuratedListDetailPage'
import TermsPage from './pages/LegalPages/TermsPage'
import RefundPolicyPage from './pages/LegalPages/RefundPolicyPage'
import PrivacyPage from './pages/LegalPages/PrivacyPage'
import ProfilePage from './pages/ProfilePage/ProfilePage'
import RulesPage from './pages/LegalPages/RulesPage'
import ContactsPage from './pages/LegalPages/ContactsPage'
import ForgotPasswordPage from './pages/ForgotPasswordPage/ForgotPasswordPage'
import ResetPasswordPage from './pages/ResetPasswordPage/ResetPasswordPage'
import TableLayoutEditorPage from './pages/TableLayoutEditor/TableLayoutEditorPage'
import TableBookingPage from './pages/TableBookingPage/TableBookingPage'
import RegisterGuestPage from './pages/RegisterGuestPage/RegisterGuestPage'
import MyBookingsPage from './pages/MyBookingsPage/MyBookingsPage'
import ScrollToTop from './components/ScrollToTop'
import TabBar from './components/TabBar/TabBar'
import LaunchAnimation from './components/LaunchAnimation/LaunchAnimation'
import SwipeBack from './components/SwipeBack/SwipeBack'
import PullToClose from './components/PullToClose/PullToClose'
import AccountPage from './pages/AccountPage/AccountPage'
import SavedPage from './pages/SavedPage/SavedPage'
import AddEventPage from './pages/AddEventPage/AddEventPage'
import SettingsPage from './pages/SettingsPage/SettingsPage'
import TelegramAdminApp from './pages/TelegramAdminApp/TelegramAdminApp'
import InvitePage from './pages/Plans/InvitePage'
import PlanPage from './pages/Plans/PlanPage'
import PlansPage from './pages/Plans/PlansPage'
import { isAppShell } from './native/platform'

export default function App() {
  // Opened only as a Telegram Mini App (server/adminBot.js's chat menu
  // button) — a bare full-screen page, never the site chrome around it.
  const isTelegramMiniApp = window.location.pathname === '/tg-admin'

  return (
    <BrowserRouter>
      <LanguageProvider>
      <AuthProvider>
        <AppProvider>
        <FavoritesProvider>
          <div className="app">
            <ScrollToTop />
            {!isTelegramMiniApp && <Header />}
            <main className={isTelegramMiniApp ? '' : 'main-content'}>
              <DataGate><Routes>
                {/* Public */}
                <Route path="/" element={<HomePage />} />
                <Route path="/place/:id" element={<PlaceDetailPage />} />
                <Route path="/event/:id" element={<EventDetailPage />} />
                <Route path="/invite/:eventId" element={<InvitePage />} />
                <Route path="/p/:id" element={<PlanPage />} />
                <Route path="/plans" element={<PlansPage />} />
                <Route path="/events" element={<EventsPage />} />
                {/* A tab of the iOS app; the website searches on the home page. */}
                <Route path="/search" element={isAppShell ? <SearchPage /> : <Navigate to="/" replace />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/register" element={<RegisterPage />} />
                <Route path="/register-guest" element={<RegisterGuestPage />} />
                <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                <Route path="/reset-password" element={<ResetPasswordPage />} />
                <Route path="/about" element={<AboutPage />} />
                <Route path="/pricing" element={<PricingPage />} />
                <Route path="/account" element={<AccountPage />} />
                <Route path="/saved" element={<SavedPage />} />
                <Route path="/profile" element={<ProfilePage />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="/collections" element={<CollectionsPage />} />
                <Route path="/collections/:slug" element={<CollectionDetailPage />} />
                <Route path="/curated/:id" element={<CuratedListDetailPage />} />
                <Route path="/terms" element={<TermsPage />} />
                <Route path="/refund-policy" element={<RefundPolicyPage />} />
                <Route path="/rules" element={<RulesPage />} />
                <Route path="/privacy" element={<PrivacyPage />} />
                <Route path="/contacts" element={<ContactsPage />} />
                <Route path="/book/:placeId" element={<TableBookingPage />} />
                <Route path="/tg-admin" element={<TelegramAdminApp />} />

                {/* Guest account */}
                <Route path="/my-bookings" element={
                  <ProtectedRoute role="user">
                    <MyBookingsPage />
                  </ProtectedRoute>
                } />

                {/* Super admin */}
                <Route path="/admin" element={
                  <ProtectedRoute role="superadmin">
                    <SuperAdminPage />
                  </ProtectedRoute>
                } />

                {/* Venue admin */}
                <Route path="/venue" element={
                  <ProtectedRoute role="venue">
                    <VenueAdminPage />
                  </ProtectedRoute>
                } />
                <Route path="/add-event" element={
                  <ProtectedRoute role="venue">
                    <AddEventPage />
                  </ProtectedRoute>
                } />
                <Route path="/venue/tables" element={
                  <ProtectedRoute role="venue" allowSuperadmin>
                    <TableLayoutEditorPage />
                  </ProtectedRoute>
                } />

                {/* Redirects */}
                <Route path="/subscription" element={<Navigate to="/" replace />} />
                <Route path="/admin-old" element={<Navigate to="/admin" replace />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes></DataGate>
            </main>
            {/* In the iOS app the footer's links live in the Account tab instead. */}
            {!isTelegramMiniApp && (isAppShell ? <TabBar /> : <Footer />)}
            {isAppShell && <LaunchAnimation />}
            {isAppShell && <SwipeBack />}
            {isAppShell && <PullToClose />}
          </div>
        </FavoritesProvider>
        </AppProvider>
      </AuthProvider>
      </LanguageProvider>
    </BrowserRouter>
  )
}
