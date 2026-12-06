import { NavLink } from 'react-router-dom'
import { Home, Scan, BookOpen, HeartPulse, Clock } from 'lucide-react'
import { motion } from 'framer-motion'

const NAV_ITEMS = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/common-insects', label: 'Species', icon: BookOpen, end: false },
  { to: '/identify', label: 'Scan', icon: Scan, end: false, isPrimary: true },
  { to: '/toolkits', label: 'First-Aid', icon: HeartPulse, end: false },
  { to: '/history', label: 'History', icon: Clock, end: false },
]

export default function MobileBottomNav() {
  const triggerHaptic = () => {
    if (typeof window !== 'undefined' && navigator.vibrate) {
      try {
        navigator.vibrate(12)
      } catch {
        // Ignore haptic errors on unsupported browsers
      }
    }
  }

  return (
    <nav
      aria-label="Mobile Bottom Navigation"
      className="fixed bottom-0 left-0 right-0 z-40 lg:hidden bg-card/95 backdrop-blur-xl border-t border-surface-divider/80 dark:border-white/10 shadow-[0_-4px_24px_rgba(0,0,0,0.08),inset_0_1px_0_rgba(255,255,255,0.7)] dark:shadow-[0_-6px_28px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.08)] px-2 pt-1 pb-[max(0.4rem,env(safe-area-inset-bottom))]"
    >
      <div className="flex items-center justify-around max-w-md mx-auto relative">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon

          if (item.isPrimary) {
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={triggerHaptic}
                className="relative -top-3.5 flex min-h-[48px] min-w-[56px] flex-col items-center justify-center group focus:outline-none select-none"
              >
                {({ isActive }) => (
                  <>
                    <motion.div
                      whileTap={{ scale: 0.9, y: 2 }}
                      className={`relative w-12 h-12 rounded-2xl flex items-center justify-center transition-all duration-200 ${
                        isActive
                          ? 'bg-gradient-to-tr from-emerald-600 via-emerald-500 to-teal-500 text-white shadow-[0_3px_0_#064E3B,0_6px_16px_rgba(16,185,129,0.4),inset_0_1px_0_rgba(255,255,255,0.5)] ring-2 ring-emerald-400/60'
                          : 'bg-gradient-to-tr from-emerald-700 to-teal-800 text-white shadow-[0_3px_0_#064E3B,0_4px_12px_rgba(4,120,87,0.35),inset_0_1px_0_rgba(255,255,255,0.35)] hover:shadow-emerald-600/50'
                      }`}
                    >
                      <span className="absolute -inset-1 rounded-2xl bg-emerald-400/25 animate-ping opacity-30 pointer-events-none" />
                      <Icon size={24} className="stroke-[2.6] relative z-10" />
                    </motion.div>
                    <span
                      className={`text-[10px] font-extrabold mt-1 tracking-tight ${
                        isActive ? 'text-emerald-700 dark:text-emerald-400 font-black' : 'text-muted'
                      }`}
                    >
                      {item.label}
                    </span>
                  </>
                )}
              </NavLink>
            )
          }

          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={triggerHaptic}
              className={({ isActive }) =>
                `flex min-h-[48px] min-w-[48px] flex-1 flex-col items-center justify-center py-1 rounded-xl transition-all duration-200 active:scale-95 ${
                  isActive ? 'text-emerald-600 dark:text-emerald-400 font-bold' : 'text-muted hover:text-main'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <div className="relative">
                    <Icon size={20} className={isActive ? 'text-emerald-600 dark:text-emerald-400 stroke-[2.3]' : 'text-muted stroke-[1.8]'} />
                    {isActive && (
                      <motion.span
                        layoutId="nav-dot"
                        className="absolute -top-1 -right-1 w-1.5 h-1.5 rounded-full bg-emerald-500 shadow-sm"
                        transition={{ type: 'spring', stiffness: 350, damping: 25 }}
                      />
                    )}
                  </div>
                  <span className="text-[10px] mt-0.5 tracking-tight font-medium">{item.label}</span>
                </>
              )}
            </NavLink>
          )
        })}
      </div>
    </nav>
  )
}
