import { useState, useRef, useEffect } from 'react'
import { HelpCircle, Book, Phone, ShieldAlert } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useNavigate } from 'react-router-dom'

export default function HelpDropdown() {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const { isAdmin } = useAuth()
  const navigate = useNavigate()

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (ref.current && !ref.current.contains(e.target)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const handleNavigate = (path) => {
    navigate(path)
    setOpen(false)
  }

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`flex items-center justify-center p-2 rounded-lg transition-colors min-h-[40px] min-w-[40px] ${
          open ? 'text-main bg-divider/10' : 'text-muted hover:text-main hover:bg-divider/5'
        }`}
        title="Help & Field Guide"
        aria-label="Help and field guide"
        aria-expanded={open}
      >
        <HelpCircle size={20} />
      </button>

      {open && (
        <div className="fixed inset-x-3 top-16 sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-64 bg-card border border-surface-divider dark:border-divider/10 rounded-2xl shadow-2xl z-50 animate-slide-up overflow-hidden">
          <div className="px-4 py-3 border-b border-surface-divider dark:border-divider/10 bg-surface/50">
            <h3 className="font-head font-bold text-sm text-main">Help &amp; Field Guide</h3>
          </div>

          <div className="p-2 space-y-1">
            <button
              type="button"
              onClick={() => handleNavigate('/guide')}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-muted hover:text-main hover:bg-divider/5 transition-all"
            >
              <Book size={16} className="text-primary-500 shrink-0" />
              <div className="text-left">
                <p className="font-semibold text-main">Application Guide</p>
                <p className="text-[10px] uppercase tracking-wider text-muted mt-0.5">Photo tips &amp; how results work</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => handleNavigate('/toolkits')}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-muted hover:text-main hover:bg-divider/5 transition-all"
            >
              <ShieldAlert size={16} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
              <div className="text-left">
                <p className="font-semibold text-main">First-Aid Toolkits</p>
                <p className="text-[10px] uppercase tracking-wider text-muted mt-0.5">Bite, sting &amp; prevention care</p>
              </div>
            </button>

            <a
              href="tel:1122"
              onClick={() => setOpen(false)}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-muted hover:text-main hover:bg-rose-500/10 transition-all group"
            >
              <Phone size={16} className="text-rose-600 dark:text-rose-400 shrink-0" />
              <div className="text-left">
                <p className="font-semibold text-rose-700 dark:text-rose-400">Emergency Hotline</p>
                <p className="text-[10px] font-bold uppercase tracking-wider text-rose-600/80 dark:text-rose-400/80 mt-0.5">Call Rescue 1122</p>
              </div>
            </a>
          </div>

          {isAdmin && (
            <div className="border-t border-surface-divider dark:border-divider/10 p-2 bg-surface/30 space-y-1">
              <p className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-muted">Administration</p>
              <button
                type="button"
                onClick={() => handleNavigate('/admin')}
                className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm text-muted hover:text-main hover:bg-violet-500/10 transition-all"
              >
                <ShieldAlert size={14} className="text-violet-600 dark:text-violet-400 shrink-0" />
                <span>Admin Panel</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
