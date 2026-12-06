import { useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { AlertTriangle, AlertCircle, Trash2, X, Check } from 'lucide-react'

export default function ConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  title = "Confirm Action",
  message = "Are you sure you want to proceed with this destructive action? This cannot be undone.",
  confirmText = "Confirm Delete",
  cancelText = "Cancel",
  danger = true,
  loading = false,
  icon: CustomIcon
}) {
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (!isOpen) return
      if (e.key === 'Escape') {
        onClose()
      } else if (e.key === 'Enter' && !loading) {
        onConfirm()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, loading, onClose, onConfirm])

  if (!isOpen) return null

  const IconComponent = CustomIcon || (danger ? AlertTriangle : AlertCircle)

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 overflow-y-auto">
        {/* Backdrop (Glassmorphism for modals) */}
        <motion.div 
          initial={{ opacity: 0 }} 
          animate={{ opacity: 1 }} 
          exit={{ opacity: 0 }}
          className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm transition-opacity"
          onClick={loading ? undefined : onClose}
        />

        {/* Dialog Window (Modal Spec: rounded-2xl, max-w-md, bg-surface-card) */}
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 10 }}
          transition={{ duration: 0.2, ease: "easeOut" }}
          className="relative w-full max-w-md bg-surface-card border border-surface-divider rounded-2xl shadow-card p-6 overflow-hidden z-10"
        >
          <div className="flex items-start gap-4">
            <div className={`w-11 h-11 rounded-xl flex-shrink-0 flex items-center justify-center ${
              danger 
                ? 'bg-red-500/10 text-danger-critical border border-red-500/20' 
                : 'bg-amber-500/10 text-danger-medium border border-amber-500/20'
            }`}>
              <IconComponent size={22} />
            </div>

            <div className="flex-1 min-w-0">
              <h3 className="text-lg font-head font-semibold text-ink-primary leading-tight mb-1.5">
                {title}
              </h3>
              <p className="text-sm text-ink-secondary leading-relaxed">
                {message}
              </p>
            </div>

            <button 
              onClick={onClose} 
              disabled={loading}
              className="p-1 rounded-md text-ink-muted hover:text-ink-primary hover:bg-surface-soft transition-colors"
              aria-label="Close dialog"
            >
              <X size={18} />
            </button>
          </div>

          <div className="mt-6 flex items-center justify-end gap-3 pt-4 border-t border-surface-divider">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="px-4 py-2 rounded-button text-sm font-medium text-ink-secondary hover:text-ink-primary hover:bg-surface-soft transition-colors disabled:opacity-40"
            >
              {cancelText}
            </button>

            <button
              type="button"
              onClick={onConfirm}
              disabled={loading}
              className={`px-4 py-2 rounded-button text-sm font-semibold transition-all shadow-sm flex items-center gap-2 active:scale-[0.98] ${
                danger 
                  ? 'bg-danger-critical hover:bg-red-700 text-white' 
                  : 'bg-brand-600 hover:bg-brand-700 text-white'
              }`}
            >
              {loading ? (
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              ) : (
                danger ? <Trash2 size={15} /> : <Check size={15} />
              )}
              {confirmText}
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  )
}
