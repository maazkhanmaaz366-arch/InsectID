import { motion, AnimatePresence } from 'framer-motion'
import { X, Check } from 'lucide-react'
import { useSettings } from '../hooks/useSettings'

const THEMES = [
  { id: 'cyan', name: 'Cyan', bg: 'bg-cyan-400', border: 'border-cyan-400' },
  { id: 'emerald', name: 'Emerald', bg: 'bg-emerald-400', border: 'border-emerald-400' },
  { id: 'violet', name: 'Violet', bg: 'bg-violet-400', border: 'border-violet-400' },
  { id: 'rose', name: 'Rose', bg: 'bg-rose-400', border: 'border-rose-400' },
  { id: 'amber', name: 'Amber', bg: 'bg-amber-400', border: 'border-amber-400' },
  { id: 'pink', name: 'Pink', bg: 'bg-pink-400', border: 'border-pink-400' },
  { id: 'indigo', name: 'Indigo', bg: 'bg-indigo-400', border: 'border-indigo-400' },
]

const BG_THEMES = [
  { id: 'light', name: 'Light Mode' },
  { id: 'dark', name: 'Dark Mode' },
]

export default function SettingsModal({ open, onClose }) {
  const { settings, updateSettings } = useSettings()

  if (!open) return null

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="absolute inset-0 bg-deep/80 backdrop-blur-sm"
        />

        {/* Modal */}
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 10 }}
          className="relative w-full max-w-md bg-surface border border-surface-divider dark:border-divider/10 rounded-2xl overflow-hidden shadow-2xl"
        >
          {/* Header */}
          <div className="px-6 py-4 border-b border-surface-divider dark:border-divider/10 flex items-center justify-between">
            <div>
              <h2 className="font-head font-bold text-lg text-main">Application Settings</h2>
              <p className="text-xs text-muted">Customize your workspace experience</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close settings"
              className="p-2 rounded-lg text-muted hover:text-main hover:bg-divider/10 transition-colors"
            >
              <X size={20} />
            </button>
          </div>

          {/* Content */}
          <div className="p-6 space-y-6">
            
            {/* Theme Selector */}
            <div>
              <h3 className="text-sm font-bold text-main mb-3">Accent Color</h3>
              <div className="grid grid-cols-4 sm:grid-cols-7 gap-3">
                {THEMES.map((theme) => {
                  const isActive = settings.theme === theme.id
                  return (
                    <button
                      key={theme.id}
                      type="button"
                      aria-label={`${theme.name} accent`}
                      aria-pressed={isActive}
                      onClick={() => updateSettings({ theme: theme.id })}
                      className={`relative flex items-center justify-center w-full aspect-square rounded-full transition-all duration-200 ${isActive ? 'scale-110 shadow-lg' : 'hover:scale-105 opacity-80 hover:opacity-100'} ${theme.bg}`}
                      title={theme.name}
                    >
                      {isActive && <Check size={16} className="text-white drop-shadow-md" />}
                      {isActive && (
                        <div className={`absolute inset-0 rounded-full border-2 border-white scale-110`} />
                      )}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Background Theme Selector */}
            <div>
              <h3 className="text-sm font-bold text-main mb-3">Background Theme</h3>
              <div className="grid grid-cols-2 gap-3">
                {BG_THEMES.map((theme) => {
                  const isActive = (settings.bgTheme || 'light') === theme.id
                  return (
                    <button
                      key={theme.id}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => updateSettings({ bgTheme: theme.id })}
                      className={`relative flex items-center justify-center py-3 px-4 rounded-xl border bg-surface hover:bg-divider/5 text-main transition-all duration-200 ${isActive ? 'border-primary-400 shadow-[0_0_15px_rgba(var(--color-primary-400),0.3)]' : 'border-surface-divider dark:border-divider/20 hover:border-surface-divider dark:border-divider/50'} overflow-hidden group`}
                    >
                      <span className={`text-sm font-bold z-10`}>{theme.name}</span>
                      {isActive && (
                        <div className="absolute top-2 right-2 z-10">
                          <Check size={14} className="text-primary-400" />
                        </div>
                      )}
                      <div className={`absolute inset-0 bg-primary-400/5 opacity-0 group-hover:opacity-100 transition-opacity`} />
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="pt-4 border-t border-surface-divider dark:border-divider/10">
              <p className="text-xs text-muted italic">Settings are automatically recorded and saved to your device.</p>
            </div>

          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  )
}
