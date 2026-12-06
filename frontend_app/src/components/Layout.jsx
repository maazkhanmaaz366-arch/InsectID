import { useState, useEffect, lazy, Suspense } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import Sidebar from './Sidebar'
import Header from './Header'
import MobileBottomNav from './MobileBottomNav'
import { useSettings } from '../hooks/useSettings'
import { useAuth } from '../contexts/AuthContext'

const AuthModal = lazy(() => import('./AuthModal'))
const SettingsModal = lazy(() => import('./SettingsModal'))
const BackgroundIngestionTracker = lazy(() => import('./admin/BackgroundIngestionTracker'))

export default function Layout() {
  const { pathname } = useLocation()
  const { isAdmin } = useAuth()
  const isAdminRoute = pathname.startsWith('/admin')
  const isCopilotRoute = pathname === '/copilot'
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [authModal, setAuthModal] = useState(null) // 'login' | 'register' | null
  const [settingsOpen, setSettingsOpen] = useState(false)

  useSettings()

  useEffect(() => {
    const handleAuthModal = (e) => setAuthModal(e.detail?.mode || 'login')
    window.addEventListener('open-auth-modal', handleAuthModal)
    return () => window.removeEventListener('open-auth-modal', handleAuthModal)
  }, [])

  return (
    <div className="flex min-h-screen bg-deep text-main">
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/70 z-[60] lg:hidden backdrop-blur-sm transition-opacity"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      <Sidebar
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <div className="flex-1 flex flex-col min-h-screen lg:pl-64 w-full min-w-0">
        <Header
          onMenuClick={() => setSidebarOpen(true)}
          onLogin={() => setAuthModal('login')}
          onRegister={() => setAuthModal('register')}
          onOpenSettings={() => setSettingsOpen(true)}
        />

        <main
          className={`flex-1 relative z-0 w-full max-w-full overflow-x-hidden ${
            isCopilotRoute
              ? 'p-2 sm:p-4 pb-[calc(4.75rem+env(safe-area-inset-bottom))] lg:pb-4 flex flex-col'
              : 'p-2.5 sm:p-4 md:p-6 lg:p-8 pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:pb-24 lg:pb-8'
          } ${isAdminRoute ? '' : 'user-content'}`}
        >
          <Outlet />
        </main>

        {!isCopilotRoute && (
          <footer className="border-t border-surface-divider dark:border-divider/10 px-4 sm:px-6 py-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] lg:pb-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-[11px] sm:text-xs text-muted text-center sm:text-left">
            <span>© 2026 InsectID · Insect Identification &amp; Field Safety Information System.</span>
            <a href="tel:1122" className="font-semibold text-rose-600 dark:text-rose-400 hover:underline">
              Emergency Rescue 1122
            </a>
          </footer>
        )}

        <MobileBottomNav />
      </div>

      {authModal && (
        <Suspense fallback={null}>
          <AuthModal
            mode={authModal}
            onClose={() => setAuthModal(null)}
            onSwitch={(m) => setAuthModal(m)}
          />
        </Suspense>
      )}

      {settingsOpen && (
        <Suspense fallback={null}>
          <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
        </Suspense>
      )}

      {isAdmin && (
        <Suspense fallback={null}>
          <BackgroundIngestionTracker />
        </Suspense>
      )}
    </div>
  )
}
