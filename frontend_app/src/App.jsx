import { Component, lazy, Suspense } from 'react'
import { Routes, Route } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import { AuthProvider } from './contexts/AuthContext'
import { LocationProvider } from './contexts/LocationContext'
import Layout from './components/Layout'
import ProtectedRoute from './components/ProtectedRoute'
import ScrollToTop from './components/ScrollToTop'

const AIChatbot = lazy(() => import('./components/AIChatbot'))
const HomePage = lazy(() => import('./pages/HomePage'))
const IdentifyPage = lazy(() => import('./pages/IdentifyPage'))
const HistoryPage = lazy(() => import('./pages/HistoryPage'))
const HistoryDetailPage = lazy(() => import('./pages/HistoryDetailPage'))
const CommonInsectsPage = lazy(() => import('./pages/CommonInsectsPage'))
const AdminPage = lazy(() => import('./pages/AdminPage'))
const InsectDetailPage = lazy(() => import('./pages/InsectDetailPage'))
const ToolkitDetailPage = lazy(() => import('./pages/ToolkitDetailPage'))
const ToolkitsPage = lazy(() => import('./pages/ToolkitsPage'))
const GuidePage = lazy(() => import('./pages/GuidePage'))
const TechnologyPage = lazy(() => import('./pages/TechnologyPage'))
const VerifyEmailPage = lazy(() => import('./pages/VerifyEmailPage'))
const ResetPasswordPage = lazy(() => import('./components/ResetPasswordPage'))
const CopilotPage = lazy(() => import('./pages/CopilotPage'))
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'))

function RouteLoading() {
  return (
    <div className="flex min-h-[45vh] items-center justify-center px-4" role="status" aria-live="polite">
      <div className="flex items-center gap-3 rounded-2xl border border-primary-500/20 bg-card px-5 py-4 shadow-soft">
        <span className="h-5 w-5 shrink-0 animate-spin rounded-full border-2 border-primary-500/25 border-t-primary-500" aria-hidden="true" />
        <span>
          <span className="block text-sm font-bold text-main">Loading page</span>
          <span className="mt-0.5 block text-xs text-muted">Preparing this section…</span>
        </span>
      </div>
    </div>
  )
}

function lazyRoute(Page) {
  return (
    <Suspense fallback={<RouteLoading />}>
      <Page />
    </Suspense>
  )
}

const CHUNK_RELOAD_KEY = 'insectid:chunk-reload-at'

function isChunkLoadError(error) {
  return /chunkloaderror|loading chunk|failed to fetch dynamically imported module|importing a module script failed|failed to preload/i.test(error?.message || '')
}

class AppErrorBoundary extends Component {
  state = { error: null }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error) {
    if (!isChunkLoadError(error)) return

    try {
      const previousReload = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) || 0)
      if (Date.now() - previousReload > 30000) {
        sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()))
        window.location.reload()
      }
    } catch {
      // If browser storage is unavailable, keep the manual recovery screen.
    }
  }

  render() {
    if (!this.state.error) return this.props.children

    return (
      <div className="mx-auto flex min-h-[55vh] max-w-xl flex-col items-center justify-center px-5 text-center" role="alert">
        <div className="rounded-3xl border border-amber-500/25 bg-card p-7 shadow-soft">
          <h1 className="font-head text-xl font-extrabold text-main">This page couldn’t finish loading</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted">A temporary connection problem may have interrupted the page. Try loading it again.</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-5 inline-flex min-h-11 items-center justify-center rounded-xl bg-primary-600 px-5 text-sm font-bold text-white shadow-soft hover:bg-primary-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500"
          >
            Reload page
          </button>
        </div>
      </div>
    )
  }
}

export default function App() {
  return (
    <AuthProvider>
      <LocationProvider>
        <ScrollToTop />
        <Toaster
          position="top-right"
          toastOptions={{
            className: 'backdrop-blur-xl',
            style: {
              background: 'rgba(15, 23, 42, 0.85)',
              color: '#f8fafc',
              border: '1px solid rgba(255,255,255,0.05)',
              boxShadow: '0 8px 32px rgba(0,0,0,0.24)',
              fontFamily: "'Inter', system-ui, sans-serif",
              fontSize: '0.875rem',
              fontWeight: '600',
              borderRadius: '16px',
              padding: '12px 20px',
            },
            success: {
              iconTheme: { primary: '#10b981', secondary: '#0f172a' },
              style: { borderLeft: '3px solid #10b981' },
            },
            error: {
              iconTheme: { primary: '#f43f5e', secondary: '#0f172a' },
              style: { borderLeft: '3px solid #f43f5e' },
            },
          }}
        />
        <AppErrorBoundary>
          <Routes>
            <Route element={<Layout />}>
              <Route path="/"               element={lazyRoute(HomePage)} />
              <Route path="/identify"       element={lazyRoute(IdentifyPage)} />
              <Route path="/history"        element={lazyRoute(HistoryPage)} />
              <Route path="/history/:id"    element={lazyRoute(HistoryDetailPage)} />
              <Route path="/common-insects" element={lazyRoute(CommonInsectsPage)} />
              <Route path="/toolkits"       element={lazyRoute(ToolkitsPage)} />
              <Route path="/insect/:name"   element={lazyRoute(InsectDetailPage)} />
              <Route path="/toolkit/:name"  element={lazyRoute(ToolkitDetailPage)} />
              <Route path="/guide"          element={lazyRoute(GuidePage)} />
              <Route path="/technology"     element={lazyRoute(TechnologyPage)} />
              <Route path="/copilot"        element={lazyRoute(CopilotPage)} />
              <Route path="/verify-email"   element={lazyRoute(VerifyEmailPage)} />
              <Route
                path="/admin"
                element={
                  <ProtectedRoute requiredRole="admin">
                    {lazyRoute(AdminPage)}
                  </ProtectedRoute>
                }
              />
              <Route path="*" element={lazyRoute(NotFoundPage)} />
            </Route>
            <Route path="/reset-password" element={lazyRoute(ResetPasswordPage)} />
          </Routes>
        </AppErrorBoundary>
        <Suspense fallback={null}>
          <AIChatbot />
        </Suspense>
      </LocationProvider>
    </AuthProvider>
  )
}
