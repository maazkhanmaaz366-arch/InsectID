import { useEffect, useState } from 'react'
import { useSearchParams, useNavigate, Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { CheckCircle, XCircle, Loader2, Mail } from 'lucide-react'
import axios from 'axios'
import toast from 'react-hot-toast'
import { useAuth } from '../contexts/AuthContext'

import { API_BASE } from '../config'

export default function VerifyEmailPage() {
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token')
  const navigate = useNavigate()
  const { resendVerification } = useAuth()
  
  const [status, setStatus] = useState('loading')
  const [message, setMessage] = useState('Verifying your email address...')
  const [resendEmail, setResendEmail] = useState('')
  const [resending, setResending] = useState(false)
  const [resendSuccess, setResendSuccess] = useState('')

  useEffect(() => {
    if (!token) return

    const verify = async () => {
      try {
        const { data } = await axios.post(`${API_BASE}/api/users/verify-email`, { token })
        setStatus('success')
        setMessage(data.message || 'Your email address has been verified successfully! You can now log in.')
      } catch (err) {
        setStatus('error')
        const detail = err.response?.data?.detail
        setMessage(detail || 'This activation link is invalid or has expired. Please request a fresh link below.')
      }
    }
    
    verify()
  }, [token])

  const effectiveStatus = token ? status : 'error'
  const effectiveMessage = token
    ? message
    : 'The verification link is missing or incomplete. Please check the full link in your email.'

  const handleResend = async (e) => {
    e.preventDefault()
    if (!resendEmail.trim()) return
    setResending(true)
    setResendSuccess('')

    const res = await resendVerification(resendEmail.trim())
    setResending(false)
    if (res.ok) {
      setResendSuccess('A fresh activation link has been sent to your email! Please check your inbox.')
    } else {
      toast.error(res.error || 'Failed to send activation email.')
    }
  }

  return (
    <div className="min-h-[70vh] flex items-center justify-center p-4">
      <motion.div 
        initial={{ opacity: 0, y: 20 }} 
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-md bg-card border border-surface-divider dark:border-divider/10 rounded-3xl p-6 sm:p-8 text-center shadow-soft relative overflow-hidden"
      >
        {effectiveStatus === 'loading' && (
          <div className="flex flex-col items-center py-6">
            <Loader2 size={44} className="text-primary-400 animate-spin mb-4" />
            <h2 className="font-head font-bold text-2xl text-main mb-2">Verifying Email</h2>
            <p className="text-muted text-xs sm:text-sm leading-relaxed">{effectiveMessage}</p>
          </div>
        )}
        
        {effectiveStatus === 'success' && (
          <div className="flex flex-col items-center py-4">
            <div className="w-16 h-16 rounded-full bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center mb-4">
              <CheckCircle size={32} className="text-emerald-700 dark:text-emerald-500" />
            </div>
            <h2 className="font-head font-bold text-2xl text-main mb-2">Email Verified!</h2>
            <p className="text-muted text-xs sm:text-sm mb-6 leading-relaxed">{effectiveMessage}</p>
            <Link 
              to="/" 
              className="btn-primary w-full py-3 shadow-glow-safe justify-center text-xs sm:text-sm"
              onClick={() => {
                navigate('/')
                setTimeout(() => {
                  const btn = document.querySelector('button[aria-label="Sign In"]')
                  if (btn) btn.click()
                }, 150)
              }}
            >
              Sign In to Your Account
            </Link>
          </div>
        )}
        
        {effectiveStatus === 'error' && (
          <div className="flex flex-col items-center py-4">
            <div className="w-16 h-16 rounded-full bg-rose-500/10 border border-rose-500/20 flex items-center justify-center mb-4">
              <XCircle size={32} className="text-rose-700 dark:text-rose-500" />
            </div>
            <h2 className="font-head font-bold text-2xl text-main mb-2">Activation Link Expired</h2>
            <p className="text-muted text-xs sm:text-sm mb-6 leading-relaxed">{effectiveMessage}</p>

            {resendSuccess ? (
              <div className="rounded-xl px-4 py-3 text-xs sm:text-sm bg-emerald-500/10 border border-emerald-500/20 text-emerald-700  dark:text-emerald-400 mb-6">
                {resendSuccess}
              </div>
            ) : (
              <form onSubmit={handleResend} className="w-full space-y-3 mb-6">
                <div className="relative">
                  <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
                  <input
                    type="email"
                    required
                    placeholder="Enter your registered email..."
                    value={resendEmail}
                    onChange={(e) => setResendEmail(e.target.value)}
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-surface border border-surface-divider dark:border-divider/10 text-xs sm:text-sm text-main placeholder-muted focus:outline-none focus:border-primary-400 transition-colors"
                  />
                </div>
                <button
                  type="submit"
                  disabled={resending || !resendEmail.trim()}
                  className="btn-primary w-full py-2.5 text-xs sm:text-sm shadow-soft justify-center"
                >
                  {resending ? 'Sending activation email...' : 'Request Fresh Activation Link'}
                </button>
              </form>
            )}

            <Link to="/" className="text-xs font-semibold text-muted hover:text-main transition-colors flex items-center gap-1">
              ← Return to Home
            </Link>
          </div>
        )}
      </motion.div>
    </div>
  )
}
