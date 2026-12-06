import { useState } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { Home, Scan, BookOpen, Briefcase, Clock, ShieldAlert, Settings, LogOut, X, HelpCircle, Bot } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useLocationContext } from '../contexts/LocationContext'

const NAV = [
  { to: '/',               label: 'Home',              Icon: Home,       end: true,  color: 'indigo' },
  { to: '/identify',       label: 'Identify Insect',   Icon: Scan,       end: false, color: 'cyan' },
  { to: '/copilot',        label: 'AI Copilot',        Icon: Bot,        end: false, color: 'emerald', id: 'nav-copilot' },
  { to: '/common-insects', label: 'Common Insects',    Icon: BookOpen,   end: false, color: 'emerald' },
  { to: '/toolkits',       label: 'Safety & First-Aid Kits', Icon: Briefcase,  end: false, color: 'amber', id: 'nav-toolkit' },
  { to: '/history',        label: 'My History',        Icon: Clock,      end: false, color: 'violet' },
  { to: '/guide',          label: 'Application Guide', Icon: HelpCircle, end: false, color: 'pink' },
]

const COLOR_MAP = {
  indigo:  { text: 'text-indigo-700 dark:text-indigo-400', bg: 'bg-indigo-500/10', active: 'border-indigo-400 shadow-[0_0_20px_rgba(129,140,248,0.1)]' },
  cyan:    { text: 'text-cyan-700 dark:text-cyan-400', bg: 'bg-cyan-500/10', active: 'border-cyan-400 shadow-[0_0_20px_rgba(34,211,238,0.1)]' },
  emerald: { text: 'text-emerald-700 dark:text-emerald-400', bg: 'bg-emerald-500/10', active: 'border-emerald-400 shadow-[0_0_20px_rgba(52,211,153,0.1)]' },
  amber:   { text: 'text-amber-700 dark:text-amber-400', bg: 'bg-amber-500/10', active: 'border-amber-400 shadow-[0_0_20px_rgba(251,191,36,0.1)]' },
  violet:  { text: 'text-violet-700 dark:text-violet-400', bg: 'bg-violet-500/10', active: 'border-violet-400 shadow-[0_0_20px_rgba(167,139,250,0.1)]' },
  pink:    { text: 'text-pink-700 dark:text-pink-400', bg: 'bg-pink-500/10', active: 'border-pink-400 shadow-[0_0_20px_rgba(244,114,182,0.1)]' },
  rose:    { text: 'text-rose-700 dark:text-rose-400', bg: 'bg-rose-500/10', active: 'border-rose-400 shadow-[0_0_20px_rgba(244,63,94,0.1)]' },
}

export default function Sidebar({ open, onClose, onOpenSettings }) {
  const { isAdmin, logout, isLogged } = useAuth()
  const { currentRegion } = useLocationContext()
  const [isHovered, setIsHovered] = useState(false)

  return (
    <aside
      id="sidebar"
      className={`fixed top-0 left-0 h-full w-64 bg-card/95 backdrop-blur-2xl border-r border-surface-divider/80 dark:border-white/10 z-[65] lg:z-40 flex flex-col shadow-[4px_0_24px_rgba(0,0,0,0.06)] dark:shadow-[6px_0_36px_rgba(0,0,0,0.5)] transition-transform duration-300 ease-in-out lg:translate-x-0 ${open ? 'translate-x-0' : '-translate-x-full'}`}
      aria-label="Main navigation"
    >
      {/* Brand */}
      <div className="flex items-center justify-between px-6 py-6 border-b border-surface-divider/80 dark:border-white/10 shadow-[0_1px_0_rgba(255,255,255,0.7)] dark:shadow-[0_1px_0_rgba(255,255,255,0.05)]">
        <Link
          to="/"
          onClick={onClose}
          onMouseEnter={() => setIsHovered(true)}
          onMouseLeave={() => setIsHovered(false)}
          className="flex items-center gap-3 group min-w-0"
        >
          <div className="w-10 h-10 rounded-xl overflow-hidden flex-shrink-0 relative group-hover:scale-105 group-hover:shadow-[0_0_20px_rgba(var(--color-primary-400),0.5)] transition-all duration-300 ring-1 ring-divider/10">
            <AnimatePresence>
              {isHovered && (
                <motion.div
                  initial={{ y: -40 }}
                  animate={{ y: 40 }}
                  transition={{ repeat: Infinity, duration: 1.2, ease: 'linear' }}
                  className="absolute left-0 right-0 h-8 bg-gradient-to-b from-transparent to-primary-400/60 border-b-2 border-primary-300 z-20 shadow-[0_4px_12px_rgba(var(--color-primary-400),0.6)] mix-blend-overlay pointer-events-none"
                />
              )}
            </AnimatePresence>
            <img src="/assets/app_logo.png" alt="InsectID Logo" className="relative z-10 w-full h-full object-cover" />
          </div>
          <div>
            <div className="font-head font-extrabold text-base bg-gradient-to-r from-primary-500 to-indigo-500 bg-clip-text text-transparent leading-tight tracking-wide">
              InsectID
            </div>
            <div className="text-[10px] text-muted font-medium tracking-wide uppercase mt-0.5">Safety &amp; Field Guide</div>
          </div>
        </Link>
        <button
          type="button"
          onClick={onClose}
          className="lg:hidden p-1.5 text-muted hover:text-main hover:bg-divider/5 transition-colors rounded-lg"
          aria-label="Close sidebar"
        >
          <X size={18} />
        </button>
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto no-scrollbar px-3 sm:px-4 py-4 space-y-1.5">
        <p className="text-[10px] font-bold uppercase tracking-widest text-muted px-3 pb-2">Navigation</p>
        {NAV.map((item) => {
          const colors = COLOR_MAP[item.color]
          return (
            <NavLink
              key={item.id ?? item.label}
              to={item.to}
              end={item.end}
              id={item.id ?? `nav-${item.label.toLowerCase().replace(/\s+/g, '-')}`}
              onClick={onClose}
              className={({ isActive }) =>
                `sidebar-link relative group transition-all duration-200 ${
                  isActive
                    ? `active ${colors.text} ${colors.bg} ${colors.active} font-bold font-head`
                    : 'hover:bg-divider/5 text-muted hover:text-main'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <span className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r-full bg-gradient-to-b from-primary-400 to-indigo-500 shadow-[0_0_8px_rgba(56,189,248,0.8)]" />
                  )}
                  <item.Icon size={18} className={`transition-transform duration-200 group-hover:scale-110 shrink-0 ${isActive ? colors.text : 'text-muted'}`} />
                  <span className="truncate">{item.label}</span>
                </>
              )}
            </NavLink>
          )
        })}

        {isAdmin && (
          <>
            <p className="text-[10px] font-bold uppercase tracking-widest text-muted px-3 pt-4 pb-2">Administration</p>
            <NavLink
              to="/admin"
              id="nav-admin"
              onClick={onClose}
              className={({ isActive }) =>
                `sidebar-link relative group ${
                  isActive ? `active ${COLOR_MAP.rose.text} ${COLOR_MAP.rose.bg} ${COLOR_MAP.rose.active}` : ''
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <span className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r-full bg-rose-500" />
                  )}
                  <ShieldAlert size={18} className={isActive ? COLOR_MAP.rose.text : 'text-muted'} />
                  <span>Admin Panel</span>
                </>
              )}
            </NavLink>
          </>
        )}

        {/* Regional Advisory Card */}
        <div className="pt-4 pb-2">
          <div className="mx-1 p-3 rounded-xl bg-brand-50 border border-brand-200 dark:bg-brand-900/20 dark:border-brand-800">
            <div className="flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-brand-600 animate-pulse" />
              <span className="text-[10px] font-bold text-brand-700 dark:text-brand-400 uppercase tracking-wider">
                Regional Advisory
              </span>
            </div>
            <div className="text-xs font-semibold text-main mt-1 leading-relaxed">
              {currentRegion?.climate_considerations || 'Select a region in the top bar for local insect advisories.'}
            </div>
          </div>
        </div>

        <div className="px-2 pt-1 text-right">
          <NavLink
            to="/guide"
            onClick={onClose}
            className="text-[11px] font-semibold text-primary-600 dark:text-primary-400 hover:underline inline-flex items-center gap-1"
          >
            Photo &amp; Safety Tips →
          </NavLink>
        </div>
      </nav>

      {/* Bottom */}
      <div className="p-3 sm:p-4 border-t border-surface-divider dark:border-divider/5 space-y-1">
        <button
          type="button"
          className="sidebar-link"
          id="nav-settings"
          onClick={() => {
            onClose()
            if (onOpenSettings) onOpenSettings()
          }}
        >
          <Settings size={17} className="text-muted" /> Settings
        </button>
        {isLogged && (
          <button
            type="button"
            className="sidebar-link text-red-700 hover:text-red-700 dark:text-red-300 hover:bg-red-500/10"
            onClick={logout}
            id="nav-logout"
          >
            <LogOut size={17} className="text-red-700 dark:text-red-400" /> Logout
          </button>
        )}
      </div>
    </aside>
  )
}
