import { useState, useEffect } from 'react'
import { Phone, X, Check } from 'lucide-react'

export default function EmergencyCallButton({
  phone = '1122',
  label = 'Rescue 1122',
  sublabel = '24/7 Rapid Response',
  className = '',
  size = 'md'
}) {
  const [modalOpen, setModalOpen] = useState(false)
  const [countdown, setCountdown] = useState(3)

  useEffect(() => {
    let timer
    if (modalOpen) {
      timer = setInterval(() => {
        setCountdown((prev) => {
          if (prev <= 1) {
            clearInterval(timer)
            // Auto dial upon countdown expiry
            window.location.href = `tel:${phone}`
            setModalOpen(false)
            return 0
          }
          return prev - 1
        })
      }, 1000)
    }
    return () => clearInterval(timer)
  }, [modalOpen, phone])

  const handleImmediateCall = () => {
    window.location.href = `tel:${phone}`
    setModalOpen(false)
  }

  const handleClick = () => {
    if (typeof window !== 'undefined' && navigator.vibrate) {
      try { navigator.vibrate([15, 30, 15]) } catch { /* ignore */ }
    }
    setCountdown(3)
    setModalOpen(true)
  }

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`bg-rose-600 hover:bg-rose-700 active:translate-y-[2px] shadow-[0_3px_0_#991B1B,0_4px_12px_rgba(220,38,38,0.35),inset_0_1px_0_rgba(255,255,255,0.35)] active:shadow-[inset_0_2px_4px_rgba(0,0,0,0.35)] inline-flex items-center justify-center gap-2.5 rounded-xl font-extrabold text-white cursor-pointer min-h-[44px] transition-all duration-150 select-none ${
          size === 'lg' ? 'px-6 py-3 text-sm sm:text-base' : 'px-4 py-2.5 text-xs sm:text-sm'
        } ${className}`}
        aria-label={`Call Emergency ${label} at ${phone}`}
      >
        <Phone size={size === 'lg' ? 18 : 15} className="animate-pulse shrink-0" aria-hidden="true" />
        <div className="flex flex-col text-left">
          <span>Call {label}</span>
          {sublabel && <span className="text-[10px] font-normal text-rose-100 hidden sm:inline">{sublabel}</span>}
        </div>
      </button>

      {/* Confirmation & Panic-Cancel Modal */}
      {modalOpen && (
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in"
          role="dialog"
          aria-modal="true"
          aria-labelledby="emergency-modal-title"
        >
          <div className="bg-card border border-rose-500/30 rounded-2xl max-w-sm w-full p-6 shadow-2xl space-y-4 text-center">
            <div className="w-14 h-14 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-700 dark:text-rose-500 flex items-center justify-center mx-auto shadow-glow-danger">
              <Phone size={28} className="animate-bounce" />
            </div>

            <div>
              <h3 id="emergency-modal-title" className="font-head font-extrabold text-lg text-main">
                Dial {label} ({phone})?
              </h3>
              <p className="text-xs text-muted mt-1 leading-relaxed">
                Auto-dialing in <strong className="text-rose-700 dark:text-rose-500 font-bold text-sm">{countdown}s</strong>. Cancel if tapped by mistake.
              </p>
            </div>

            {/* Progress bar */}
            <div className="w-full h-1.5 rounded-full bg-surface overflow-hidden">
              <div 
                className="h-full bg-rose-600 transition-all duration-1000 ease-linear"
                style={{ width: `${(countdown / 3) * 100}%` }}
              />
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="flex-1 py-2.5 px-4 rounded-xl border border-surface-divider dark:border-divider/15 bg-surface text-muted hover:text-main text-xs font-bold transition-colors flex items-center justify-center gap-1.5"
              >
                <X size={14} /> Cancel
              </button>
              <button
                type="button"
                onClick={handleImmediateCall}
                className="flex-1 py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shadow-md transition-all flex items-center justify-center gap-1.5"
              >
                <Check size={14} /> Call Now
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
