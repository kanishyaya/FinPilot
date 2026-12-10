/**
 * App — root component with routing.
 *
 * Public:    /login  /register
 * Protected: /dashboard  /payments  /notifications  /chat
 *            /forecast  /analytics  /health-score  /simulator
 *            /debt  /goals  /net-worth  /gmail  /budget
 *
 * All protected pages are lazy-loaded for optimal bundle splitting.
 */
import { lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import { ThemeProvider } from './context/ThemeContext'
import ProtectedRoute from './components/ProtectedRoute'

// Eagerly load auth pages (small, needed immediately)
import LoginPage from './pages/LoginPage'
import RegisterPage from './pages/RegisterPage'

// Lazy-load all protected pages for code splitting
const DashboardPage     = lazy(() => import('./pages/DashboardPage'))
const PaymentsPage      = lazy(() => import('./pages/PaymentsPage'))
const NotificationsPage = lazy(() => import('./pages/NotificationsPage'))
const ChatPage          = lazy(() => import('./pages/ChatPage'))
const ForecastPage      = lazy(() => import('./pages/ForecastPage'))
const AnalyticsPage     = lazy(() => import('./pages/AnalyticsPage'))
const HealthScorePage   = lazy(() => import('./pages/HealthScorePage'))
const SimulatorPage     = lazy(() => import('./pages/SimulatorPage'))
const DebtPage          = lazy(() => import('./pages/DebtPage'))
const GoalsPage         = lazy(() => import('./pages/GoalsPage'))
const NetWorthPage      = lazy(() => import('./pages/NetWorthPage'))
const BudgetPage        = lazy(() => import('./pages/BudgetPage'))

/** Minimal full-screen spinner shown while a lazy chunk loads */
function PageLoader() {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      height: '100vh', backgroundColor: 'var(--fp-bg)',
    }}>
      <div className="fp-spinner" />
    </div>
  )
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <Suspense fallback={<PageLoader />}>
            <Routes>
              <Route path="/login"    element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />

              <Route element={<ProtectedRoute />}>
                <Route path="/dashboard"     element={<DashboardPage />} />
                <Route path="/payments"      element={<PaymentsPage />} />
                <Route path="/notifications" element={<NotificationsPage />} />
                <Route path="/chat"          element={<ChatPage />} />
                <Route path="/forecast"      element={<ForecastPage />} />
                <Route path="/analytics"     element={<AnalyticsPage />} />
                <Route path="/health-score"  element={<HealthScorePage />} />
                <Route path="/simulator"     element={<SimulatorPage />} />
                <Route path="/debt"          element={<DebtPage />} />
                <Route path="/goals"         element={<GoalsPage />} />
                <Route path="/net-worth"     element={<NetWorthPage />} />
                <Route path="/budget"        element={<BudgetPage />} />
              </Route>

              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  )
}
