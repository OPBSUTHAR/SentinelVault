import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Compass, Home } from 'lucide-react'
import Layout from './components/Layout'
import Footer from './components/Footer'
import { Card, ToastProvider } from './components/ui'
import { useAuth } from './store'
import LoginPage from './pages/LoginPage'
import DashboardPage from './pages/DashboardPage'
import VaultPage from './pages/VaultPage'
import GeneratorPage from './pages/GeneratorPage'
import BreachPage from './pages/BreachPage'
import SecurityPage from './pages/SecurityPage'
import SharingPage from './pages/SharingPage'
import EmergencyPage from './pages/EmergencyPage'
import SettingsPage from './pages/SettingsPage'
import AboutPage from './pages/AboutPage'
import PublicSharePage from './pages/PublicSharePage'
import PublicEmergencyPage from './pages/PublicEmergencyPage'

function Protected({ children }: { children: JSX.Element }) {
  const token = useAuth((s) => s.token)
  const location = useLocation()
  if (!token) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  return children
}

function NotFound() {
  const token = useAuth((s) => s.token)
  return (
    <div className="auth-wrap">
      <Card style={{ maxWidth: 480, width: '100%' }}>
        <div className="auth-logo">
          <img src="/shield.svg" alt="" />
          <div>
            <div style={{ fontWeight: 800, fontSize: 20 }}>Page not found</div>
            <div className="muted small">This route does not exist in SentinelVault</div>
          </div>
        </div>
        <div className="row" style={{ justifyContent: 'center', margin: '10px 0 14px', color: 'var(--accent)' }}>
          <Compass size={42} />
        </div>
        <p className="muted small" style={{ lineHeight: 1.7, marginTop: 0 }}>
          The link may be old, mistyped, or the page may have moved. Nothing was lost — your encrypted vault is safe.
          Use the button below to get back to the app.
        </p>
        <div className="row" style={{ justifyContent: 'center', gap: 10 }}>
          <Link className="btn" to={token ? '/' : '/login'}><Home size={14} /> {token ? 'Back to dashboard' : 'Go to sign in'}</Link>
          <Link className="btn ghost" to="/about">About the project</Link>
        </div>
      </Card>
      <Footer variant="auth" />
    </div>
  )
}

export default function App() {
  return (
    <ToastProvider>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/share/:token" element={<PublicSharePage />} />
        <Route path="/emergency/status/:token" element={<PublicEmergencyPage />} />
        <Route path="/emergency-request" element={<PublicEmergencyPage />} />
        <Route
          path="/"
          element={
            <Protected>
              <Layout />
            </Protected>
          }
        >
          <Route index element={<DashboardPage />} />
          <Route path="vault" element={<VaultPage />} />
          <Route path="generator" element={<GeneratorPage />} />
          <Route path="breach" element={<BreachPage />} />
          <Route path="security" element={<SecurityPage />} />
          <Route path="sharing" element={<SharingPage />} />
          <Route path="emergency" element={<EmergencyPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="about" element={<AboutPage />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Routes>
    </ToastProvider>
  )
}
