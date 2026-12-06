import { useState, useEffect } from 'react'
import { X, Eye, EyeOff } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import toast from 'react-hot-toast'
import { motion, AnimatePresence } from 'framer-motion'
import { GoogleLogin } from '@react-oauth/google'

const HAS_GOOGLE_CLIENT_ID = Boolean(
  import.meta.env.VITE_GOOGLE_CLIENT_ID &&
  import.meta.env.VITE_GOOGLE_CLIENT_ID !== 'your_google_client_id_here'
)

function Field({ label, id, type = 'text', value, onChange, placeholder, autoComplete }) {
  const [show, setShow] = useState(false)
  const isPassword = type === 'password'
  return (
    <div className="relative group">
      <label htmlFor={id} className="block text-xs font-semibold text-muted mb-1.5 uppercase tracking-wide group-focus-within:text-primary-400 transition-colors">{label}</label>
      <div className="relative">
        <input
          id={id} type={isPassword && show ? 'text' : type}
          value={value} onChange={onChange} placeholder={placeholder} autoComplete={autoComplete}
          className="w-full bg-card border border-surface-divider/80 dark:border-white/10 rounded-xl px-4 py-3 text-base outline-none transition-all duration-200 shadow-[inset_0_1.5px_3px_rgba(0,0,0,0.06)] dark:shadow-[inset_0_1.5px_4px_rgba(0,0,0,0.4)] focus:border-brand-600 dark:focus:border-brand-400 focus:ring-2 focus:ring-brand-500/20 pr-10"
        />
        {isPassword && (
          <button type="button" onClick={() => setShow(s => !s)}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-main transition-colors"
            aria-label={show ? 'Hide' : 'Show'}>
            {show ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        )}
      </div>
    </div>
  )
}

export default function AuthModal({ mode, onClose, onSwitch }) {
  const { login, register, forgotPassword, resendVerification, googleLogin } = useAuth()
  const isLogin = mode === 'login'
  const isForgot = mode === 'forgot-password'
  const [form, setForm] = useState({ name: '', email: '', password: '' })
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [loading, setLoading] = useState(false)
  const [isLogoHovered, setIsLogoHovered] = useState(false)
  const [resendCooldown, setResendCooldown] = useState(0)

  useEffect(() => {
    if (resendCooldown <= 0) return
    const timer = setInterval(() => setResendCooldown(c => c - 1), 1000)
    return () => clearInterval(timer)
  }, [resendCooldown])

  const update = (f) => (e) => setForm(p => ({ ...p, [f]: e.target.value }))

  const submit = async (e) => {
    e.preventDefault(); setError(''); setSuccess(''); setLoading(true)
    
    if (isForgot) {
      const result = await forgotPassword(form.email)
      setLoading(false)
      if (result.ok) {
        setSuccess('Reset link sent! Please check your email.')
      } else {
        setError(result.error)
      }
      return
    }

    const result = await (isLogin ? login(form.email, form.password) : register(form.name, form.email, form.password))
    setLoading(false)
    if (result.ok) {
      if (isLogin) {
        toast.success(`Welcome back, ${form.email.split('@')[0]}!`)
        onClose()
      } else {
        setSuccess(result.message || 'Account created! Please verify your email.')
      }
    } else { setError(result.error) }
  }

  const animationVariants = {
    initial: { opacity: 0, x: 20 },
    animate: { opacity: 1, x: 0 },
    exit: { opacity: 0, x: -20 }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-md"
      id="auth-modal-overlay"
      onClick={(e) => e.target === e.currentTarget && onClose()}
      role="dialog" aria-modal="true" aria-labelledby="auth-modal-title"
    >
      <motion.div 
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
        className="w-full max-w-4xl bg-card/95 backdrop-blur-2xl border border-surface-divider/80 dark:border-white/15 rounded-[2rem] shadow-[0_20px_60px_-15px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.9)] dark:shadow-[0_25px_70px_-15px_rgba(0,0,0,0.7),inset_0_1px_0_rgba(255,255,255,0.12)] overflow-hidden flex flex-col md:flex-row relative"
      >
        {/* Left Side: Brand/Image Area (Hidden on mobile) */}
        <div className="hidden md:flex w-1/2 relative bg-slate-950 items-center justify-center overflow-hidden">
          {/* Stunning AI Background */}
          <div 
            className="absolute inset-0 bg-cover bg-center opacity-65 hover:scale-105 transition-transform duration-[10s]"
            style={{ backgroundImage: "url('/assets/auth_bg.png')" }}
          />
          {/* Gradient Overlay */}
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/30 to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-r from-slate-950/50 to-transparent" />
          
          <div className="relative z-10 p-12 flex flex-col items-center text-center">
            {/* New Graphical Logo with Scanning Effect */}
            <motion.div 
              initial={{ y: 20, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ delay: 0.2, duration: 0.8, ease: "easeOut" }}
              className="w-24 h-24 mb-6 rounded-2xl overflow-hidden shadow-[0_0_30px_rgba(var(--color-primary-400),0.3)] ring-1 ring-white/10 relative group cursor-pointer"
              onMouseEnter={() => setIsLogoHovered(true)}
              onMouseLeave={() => setIsLogoHovered(false)}
            >
              <AnimatePresence>
                {isLogoHovered && (
                  <motion.div 
                    initial={{ y: -100 }}
                    animate={{ y: 100 }}
                    transition={{ repeat: Infinity, duration: 1.5, ease: "linear" }}
                    className="absolute left-0 right-0 h-16 bg-gradient-to-b from-transparent to-primary-400/60 border-b-2 border-primary-300 z-20 shadow-[0_4px_12px_rgba(var(--color-primary-400),0.6)] mix-blend-overlay pointer-events-none"
                  />
                )}
              </AnimatePresence>
              <img src="/assets/app_logo.png" alt="InsectID Logo" className="w-full h-full object-cover relative z-10 transition-transform duration-500 group-hover:scale-105" />
            </motion.div>
            
            <motion.h1 
              initial={{ y: 20, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ delay: 0.3, duration: 0.8 }}
              className="text-4xl font-head font-extrabold text-transparent bg-clip-text bg-gradient-to-br from-white to-primary-300 mb-4 tracking-tight"
            >
              InsectID
            </motion.h1>
            
            <motion.p 
              initial={{ y: 20, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ delay: 0.4, duration: 0.8 }}
              className="text-slate-200/90 text-lg max-w-[280px]"
            >
              The intelligent educational insect identification system.
            </motion.p>
          </div>
        </div>

        {/* Right Side: Form Area */}
        <div className="w-full md:w-1/2 p-8 sm:p-12 relative flex flex-col justify-center bg-card">
          <button onClick={onClose} className="absolute top-6 right-6 p-2 rounded-xl text-muted hover:text-main hover:bg-divider/10 transition-all active:scale-95" aria-label="Close">
            <X size={20} />
          </button>

          <div className="mb-8">
            <h2 id="auth-modal-title" className="font-head font-bold text-3xl text-white tracking-tight mb-2">
              {isForgot ? 'Reset Password' : (isLogin ? 'Welcome Back' : 'Create Account')}
            </h2>
            <p className="text-muted text-sm">
              {isForgot ? 'Enter your email to receive a reset link' : (isLogin ? 'Sign in to access your dashboard' : 'Join us to start identifying insects')}
            </p>
          </div>

          <AnimatePresence mode="wait">
            <motion.form 
              key={mode}
              variants={animationVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              transition={{ duration: 0.3 }}
              onSubmit={submit} 
              className="space-y-5"
            >
              {!isLogin && !isForgot && (
                <Field label="Full Name" id="auth-name" value={form.name} onChange={update('name')} placeholder="Enter your full name" autoComplete="name" />
              )}
              
              <Field label="Email Address" id="auth-email" type="email" value={form.email} onChange={update('email')} placeholder="Enter your email address" autoComplete="email" />
              
              {!isForgot && HAS_GOOGLE_CLIENT_ID && (
                <div>
                  <Field label="Password" id="auth-password" type="password" value={form.password} onChange={update('password')} placeholder="Enter your password" autoComplete={isLogin ? 'current-password' : 'new-password'} />
                  {isLogin && (
                    <div className="flex justify-end mt-3">
                      <button type="button" onClick={() => { onSwitch('forgot-password'); setError(''); setSuccess(''); }} className="text-sm font-semibold text-primary-400 hover:text-primary-300 transition-colors">
                        Forgot Password?
                      </button>
                    </div>
                  )}
                </div>
              )}

              {error && (
                <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="rounded-xl px-4 py-3 text-sm bg-red-500/10 border border-red-500/20 text-red-700  dark:text-red-400 space-y-2">
                  <div>{error}</div>
                  {error.toLowerCase().includes('verify') && form.email && (
                    <div className="pt-1">
                      {resendCooldown > 0 ? (
                        <span className="text-xs text-muted font-medium bg-surface/50 px-2 py-1 rounded-md border border-surface-divider dark:border-divider/10 inline-block">
                          Resend available in {resendCooldown}s
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={loading}
                          onClick={async () => {
                            setLoading(true)
                            const res = await resendVerification(form.email)
                            setLoading(false)
                            if (res.ok) {
                              setSuccess('A fresh activation link has been sent to your email! Please check your inbox.')
                              setError('')
                              setResendCooldown(60)
                            } else {
                              setError(res.error)
                            }
                          }}
                          className="text-xs font-bold text-primary-400 hover:text-primary-300 underline block cursor-pointer transition-colors"
                        >
                          Resend Activation Link →
                        </button>
                      )}
                    </div>
                  )}
                </motion.div>
              )}
              {success && (
                <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="rounded-xl px-4 py-3 text-sm bg-emerald-500/10 border border-emerald-500/20 text-emerald-700  dark:text-emerald-400">
                  {success}
                </motion.div>
              )}

              <button type="submit" disabled={loading}
                className="w-full relative group overflow-hidden py-3.5 rounded-xl text-base font-bold text-white shadow-[0_3px_0_#065F46,0_4px_14px_rgba(4,120,87,0.3),inset_0_1px_0_rgba(255,255,255,0.35)] active:translate-y-[2px] active:shadow-[inset_0_2px_4px_rgba(0,0,0,0.35)] transition-all duration-150 mt-4 select-none cursor-pointer">
                <div className="absolute inset-0 bg-gradient-to-r from-emerald-600 to-teal-700 group-hover:from-emerald-500 group-hover:to-teal-600 transition-colors duration-200" />
                <span className="relative flex items-center justify-center">
                  {loading ? <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : (isForgot ? 'Send Reset Link' : (isLogin ? 'Sign In' : 'Create Account'))}
                </span>
              </button>
            </motion.form>
          </AnimatePresence>

          {!isForgot && HAS_GOOGLE_CLIENT_ID && (
            <>
              <div className="relative mt-6 mb-6">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-surface-divider dark:border-divider/20"></div>
                </div>
                <div className="relative flex justify-center text-sm">
                  <span className="px-2 bg-card text-muted">Or continue with</span>
                </div>
              </div>
              <div className="flex flex-col items-center gap-2">
                <GoogleLogin
                  onSuccess={async (credentialResponse) => {
                    const res = await googleLogin(credentialResponse.credential)
                    if (res.ok) {
                      toast.success('Successfully logged in with Google!')
                      onClose()
                    } else {
                      setError(res.error)
                    }
                  }}
                  onError={() => {
                    const isTunnel = window.location.hostname.includes('loca.lt') || 
                                     window.location.hostname.includes('ngrok') || 
                                     window.location.hostname.includes('trycloudflare') ||
                                     !['localhost', '127.0.0.1'].includes(window.location.hostname)
                    if (isTunnel) {
                      setError(`Google Sign-In requires "${window.location.origin}" to be added to Authorized JavaScript Origins in Google Cloud Console. You can sign in using standard Email & Password above.`)
                    } else {
                      setError('Google Sign-in was cancelled or failed. Please try standard sign-in.')
                    }
                  }}
                  theme="filled_black"
                  shape="pill"
                />
              </div>
            </>
          )}

          <div className="mt-8 text-center text-sm text-muted">
            {isForgot ? (
              <button onClick={() => { onSwitch('login'); setError(''); setSuccess(''); }} className="text-primary-400 font-semibold hover:text-primary-300 transition-colors">
                &larr; Back to Sign In
              </button>
            ) : (
              <>
                {isLogin ? "Don't have an account?" : 'Already have an account?'}{' '}
                <button onClick={() => onSwitch(isLogin ? 'register' : 'login')}
                  className="text-primary-400 font-bold hover:text-primary-300 transition-colors hover:underline underline-offset-4">
                  {isLogin ? 'Sign Up' : 'Sign In'}
                </button>
              </>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  )
}
