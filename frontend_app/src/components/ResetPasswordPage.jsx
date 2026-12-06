import { useState } from 'react'
import { useNavigate, useSearchParams, Link } from 'react-router-dom'
import { Lock, CheckCircle, ShieldCheck, Eye, EyeOff, AlertCircle, ArrowLeft } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import toast from 'react-hot-toast'

export default function ResetPasswordPage() {
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token')
  const navigate = useNavigate()
  const { resetPassword } = useAuth()
  
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState(false)

  if (!token) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-background">
        <div className="max-w-md w-full bg-card border border-surface-divider dark:border-divider/10 rounded-3xl p-8 text-center shadow-soft animate-scale-up">
          <div className="w-16 h-16 rounded-2xl bg-danger-bg text-danger flex items-center justify-center mx-auto mb-5 border border-danger/20">
            <AlertCircle size={32} />
          </div>
          <h2 className="text-xl font-bold text-main mb-2">Invalid or Missing Link</h2>
          <p className="text-muted text-sm mb-6 leading-relaxed">
            This password reset link is invalid or incomplete. For your account security, please request a fresh reset link from the sign-in screen.
          </p>
          <button 
            onClick={() => navigate('/')} 
            className="w-full py-3 px-5 rounded-xl font-medium text-sm bg-primary text-primary-foreground hover:bg-primary-hover shadow-soft transition-all duration-200"
          >
            Return to Homepage
          </button>
        </div>
      </div>
    )
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    
    if (password.length < 6) {
      return setError('Password must be at least 6 characters long for security.')
    }
    if (password !== confirmPassword) {
      return setError('The passwords you typed do not match. Please verify and re-type.')
    }

    setLoading(true)
    const result = await resetPassword(token, password)
    setLoading(false)

    if (result.ok) {
      setSuccess(true)
      toast.success('Your password has been successfully updated!')
    } else {
      setError(result.error)
    }
  }

  if (success) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-background">
        <div className="max-w-md w-full bg-card border border-surface-divider dark:border-divider/10 rounded-3xl p-8 text-center shadow-soft animate-scale-up">
          <div className="w-16 h-16 rounded-2xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-500 flex items-center justify-center mx-auto mb-5 border border-emerald-500/20">
            <CheckCircle size={32} />
          </div>
          <h2 className="text-xl font-bold text-main mb-2">Password Successfully Updated</h2>
          <p className="text-muted text-sm mb-6 leading-relaxed">
            Your new password has been safely saved. You can now use it to sign in to your InsectID account.
          </p>
          <button 
            onClick={() => navigate('/')} 
            className="w-full py-3.5 px-5 rounded-xl font-semibold text-sm bg-primary text-primary-foreground hover:bg-primary-hover shadow-soft transition-all duration-200"
          >
            Sign In to Account
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-background">
      <div className="max-w-md w-full bg-card border border-surface-divider dark:border-divider/10 rounded-3xl shadow-soft animate-scale-up overflow-hidden">
        
        <div className="p-8 border-b border-surface-divider dark:border-divider/10 bg-surface/50 text-center">
          <div className="w-14 h-14 rounded-2xl overflow-hidden mx-auto mb-4 shadow-soft ring-1 ring-border/20">
            <img src="/assets/app_logo.png" alt="Logo" className="w-full h-full object-cover" />
          </div>
          <h2 className="font-head font-bold text-2xl text-main">Set New Password</h2>
          <p className="text-sm text-muted mt-1.5">Create a strong, secure password for your account</p>
        </div>

        <form onSubmit={handleSubmit} className="p-8 space-y-5">
          <div>
            <label className="block text-xs font-semibold text-muted mb-2 uppercase tracking-wide">
              New Password
            </label>
            <div className="relative">
              <Lock size={16} className="absolute left-3.5 top-3.5 text-muted pointer-events-none" />
              <input
                type={showPassword ? "text" : "password"}
                required
                className="w-full pl-10 pr-10 py-3 rounded-xl bg-surface border border-surface-divider dark:border-divider/15 text-main placeholder:text-muted/60 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all duration-200"
                placeholder="At least 6 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3.5 top-3.5 text-muted hover:text-main transition-colors"
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-muted mb-2 uppercase tracking-wide">
              Confirm New Password
            </label>
            <div className="relative">
              <Lock size={16} className="absolute left-3.5 top-3.5 text-muted pointer-events-none" />
              <input
                type={showConfirmPassword ? "text" : "password"}
                required
                className="w-full pl-10 pr-10 py-3 rounded-xl bg-surface border border-surface-divider dark:border-divider/15 text-main placeholder:text-muted/60 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all duration-200"
                placeholder="Re-enter your password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                className="absolute right-3.5 top-3.5 text-muted hover:text-main transition-colors"
                aria-label={showConfirmPassword ? "Hide password" : "Show password"}
              >
                {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          {error && (
            <div className="rounded-xl px-4 py-3 text-sm bg-danger-bg border border-danger/20 text-danger flex items-start gap-2.5 animate-fade-in">
              <AlertCircle size={16} className="shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <button 
            type="submit" 
            disabled={loading}
            className="w-full py-3.5 rounded-xl font-semibold text-sm bg-primary text-primary-foreground hover:bg-primary-hover shadow-soft transition-all duration-200 flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {loading ? (
              <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            ) : (
              <>
                <ShieldCheck size={18} />
                <span>Save New Password</span>
              </>
            )}
          </button>

          <div className="text-center pt-2">
            <Link 
              to="/" 
              className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-main font-medium transition-colors"
            >
              <ArrowLeft size={13} />
              <span>Return to Home & Sign In</span>
            </Link>
          </div>
        </form>

      </div>
    </div>
  )
}
