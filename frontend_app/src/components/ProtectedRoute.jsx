import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { ShieldAlert, ArrowLeft, LogOut, Home, Lock, LogIn } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'

export default function ProtectedRoute({ children, requiredRole }) {
  const { user, isLogged, logout } = useAuth()

  if (!isLogged) {
    return (
      <div className="min-h-[75vh] flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="dash-card max-w-md w-full p-6 sm:p-8 text-center bg-surface-card border border-surface-divider shadow-card rounded-2xl"
        >
          <div className="w-14 h-14 rounded-xl bg-amber-500/10 text-danger-medium flex items-center justify-center mx-auto mb-4 border border-amber-500/20">
            <Lock size={28} />
          </div>
          <h2 className="font-head font-bold text-xl text-main mb-2">Authentication Required</h2>
          <p className="text-sm text-muted mb-6 leading-relaxed">
            Please sign in with your account to access this section.
          </p>
          <div className="flex flex-col sm:flex-row gap-3">
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent('open-auth-modal', { detail: { mode: 'login' } }))}
              className="btn-primary flex-1 py-2.5 inline-flex items-center justify-center gap-2"
            >
              <LogIn size={16} /> Sign In
            </button>
            <Link to="/" className="btn-outline flex-1 py-2.5 inline-flex items-center justify-center gap-2">
              <Home size={16} /> Home
            </Link>
          </div>
        </motion.div>
      </div>
    )
  }

  const userRole = (user?.role || '').toLowerCase()
  const targetRole = (requiredRole || '').toLowerCase()

  if (requiredRole && userRole !== targetRole) {
    return (
      <div className="min-h-[80vh] flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
          className="dash-card max-w-lg w-full p-6 sm:p-8 md:p-10 bg-surface-card border border-red-500/20 shadow-lifted rounded-2xl text-center relative overflow-hidden"
        >
          <div className="w-16 h-16 rounded-2xl bg-red-500/10 border border-red-500/20 text-danger-critical flex items-center justify-center mx-auto mb-5">
            <ShieldAlert size={32} />
          </div>

          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-red-500/10 border border-red-500/20 text-danger-critical text-xs font-semibold uppercase tracking-wider mb-2">
            HTTP 403 Forbidden
          </div>

          <h1 className="font-head font-bold text-2xl text-main mb-2">
            Administrator Access Restricted
          </h1>

          <p className="text-sm text-muted leading-relaxed mb-6">
            You do not have permission to access the administrative console. Your authenticated account is currently assigned the role of:
          </p>

          <div className="bg-surface-soft border border-surface-divider rounded-xl p-4 mb-6 text-left flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-semibold text-main truncate">{user?.full_name || user?.username || 'User'}</div>
              <div className="text-xs text-muted truncate">{user?.email}</div>
            </div>
            <span className="px-3 py-1 rounded-md text-xs font-semibold bg-surface-card border border-surface-divider text-main capitalize shrink-0">
              {user?.role || 'User'}
            </span>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <Link
              to="/"
              className="btn-outline flex-1 py-2.5 px-4 rounded-button font-medium text-sm flex items-center justify-center gap-2"
            >
              <ArrowLeft size={16} /> Return Home
            </Link>
            <button
              type="button"
              onClick={logout}
              className="flex-1 py-2.5 px-4 rounded-button bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 text-danger-critical font-medium text-sm transition-colors flex items-center justify-center gap-2"
            >
              <LogOut size={16} /> Switch Account
            </button>
          </div>
        </motion.div>
      </div>
    )
  }

  return children
}
