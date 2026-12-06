import { useState, useRef, useEffect } from 'react'
import {
  Menu, ChevronDown, LogOut, User, Shield, Globe, Navigation,
  MapPin, RefreshCw, CheckCircle2, Settings
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useLocationContext } from '../contexts/LocationContext'
import { useLocation, Link } from 'react-router-dom'
import ProfileModal from './ProfileModal'
import NotificationDropdown from './NotificationDropdown'
import HelpDropdown from './HelpDropdown'
import { API_BASE } from '../config'

const PAGE_TITLES = {
  '/':               { title: 'InsectID',                 sub: 'Identification & Field Safety' },
  '/identify':       { title: 'Identify Insect',          sub: 'Photo & Camera Screening' },
  '/copilot':        { title: 'InsectID Copilot',         sub: 'Safety & First-Aid Assistant' },
  '/common-insects': { title: 'Common Insects',           sub: 'Regional Species Directory' },
  '/toolkits':       { title: 'Safety & First-Aid Kits',  sub: 'Emergency & Field Guidance' },
  '/history':        { title: 'My Scan History',          sub: 'Saved Identifications' },
  '/guide':          { title: 'Application Guide',        sub: 'Photo Tips & Safety Basics' },
  '/technology':     { title: 'How Identification Works', sub: 'Screening & Safety Overview' },
  '/verify-email':   { title: 'Verify Email',             sub: 'Account Activation' },
  '/admin':          { title: 'Admin Dashboard',          sub: 'Catalog & Safety Management' },
}

function getPageInfo(pathname) {
  if (PAGE_TITLES[pathname]) return PAGE_TITLES[pathname]
  if (pathname.startsWith('/insect/')) {
    return { title: 'Species Profile', sub: 'Identification & Safety Details' }
  }
  if (pathname.startsWith('/history/')) {
    return { title: 'Scan Details', sub: 'Saved Result & Clinical Notes' }
  }
  if (pathname.startsWith('/toolkit/')) {
    return { title: 'Safety Toolkit', sub: 'First-Aid & Preparedness Guide' }
  }
  return PAGE_TITLES['/']
}

function ProfileDropdown({ user, logout, onOpenProfile, onOpenSettings }) {
  const [open, setOpen] = useState(false)
  const [failedAvatarUrl, setFailedAvatarUrl] = useState(null)
  const avatarError = Boolean(user?.avatar && failedAvatarUrl === user.avatar)
  const ref = useRef(null)

  const getInitials = (name) => {
    if (!name) return 'U'
    const parts = name.trim().split(/\s+/)
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase()
    return name.slice(0, 2).toUpperCase()
  }

  useEffect(() => {
    const h = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [])

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="relative group rounded-full outline-none transition-all duration-300 hover:scale-105 active:scale-95"
        aria-expanded={open}
        aria-label="Account menu"
      >
        <div className="absolute inset-0 rounded-full bg-primary-400/20 group-hover:bg-primary-400/50 blur-md transition-colors duration-300" />
        <div className="relative w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-gradient-to-br from-primary-400 via-indigo-500 to-primary-600 p-[2px] shadow-lg group-hover:shadow-[0_0_20px_rgba(var(--color-primary-400),0.4)] transition-all duration-300">
          <div className="w-full h-full rounded-full bg-surface flex items-center justify-center overflow-hidden relative">
            <div className="w-full h-full bg-primary-400/10 flex items-center justify-center text-xs sm:text-sm font-black text-primary-500 uppercase tracking-wider relative group-hover:bg-primary-400/20 transition-colors duration-300">
              {user.avatar && !avatarError ? (
                <img
                  src={user.avatar.startsWith('http') ? user.avatar : `${API_BASE}${user.avatar}`}
                  alt="Avatar"
                  className="w-full h-full object-cover relative z-10"
                  onError={() => setFailedAvatarUrl(user.avatar)}
                  referrerPolicy="no-referrer"
                />
              ) : (
                getInitials(user.name)
              )}
            </div>
          </div>
        </div>
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-56 bg-card border border-surface-divider dark:border-divider/10 rounded-2xl shadow-2xl z-50 animate-slide-up overflow-hidden">
          <div className="px-4 py-3 border-b border-surface-divider dark:border-divider/10">
            <p className="text-sm font-semibold text-main truncate">{user.name}</p>
            <p className="text-xs text-muted truncate">{user.email}</p>
            <span
              className={`mt-2 inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide px-2.5 py-0.5 rounded-full border ${
                user.role === 'admin'
                  ? 'bg-violet-500/10 text-violet-700 dark:text-violet-400 border-violet-500/20'
                  : 'bg-primary-400/10 text-primary-600 dark:text-primary-400 border-primary-400/20'
              }`}
            >
              {user.role === 'admin' ? <Shield size={10} /> : <User size={10} />} {user.role}
            </span>
          </div>
          <div className="p-2 space-y-1">
            <button
              type="button"
              onClick={() => {
                setOpen(false)
                onOpenProfile()
              }}
              className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm text-muted hover:text-main hover:bg-divider/5 transition-all"
            >
              <User size={16} /> View Profile
            </button>
            {onOpenSettings && (
              <button
                type="button"
                onClick={() => {
                  setOpen(false)
                  onOpenSettings()
                }}
                className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm text-muted hover:text-main hover:bg-divider/5 transition-all"
              >
                <Settings size={16} /> Appearance &amp; Theme
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                logout()
                setOpen(false)
              }}
              className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm text-red-700 dark:text-red-400 hover:bg-red-500/10 transition-all"
            >
              <LogOut size={16} /> Sign Out
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function LanguageDropdown() {
  const [open, setOpen] = useState(false)
  const [lang, setLang] = useState('en')
  const ref = useRef(null)

  useEffect(() => {
    const h = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [])

  const changeLanguage = (e, code) => {
    e.preventDefault()
    e.stopPropagation()
    setLang(code)
    const selectField = document.querySelector('.goog-te-combo')
    if (selectField) {
      selectField.value = code
      selectField.dispatchEvent(new Event('change', { bubbles: true, cancelable: true }))
    }
    setOpen(false)
  }

  return (
    <div className="relative hidden sm:block notranslate" ref={ref}>
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault()
          setOpen((v) => !v)
        }}
        className="flex items-center gap-2 px-3 py-2 rounded-xl bg-surface hover:bg-divider/5 border border-surface-divider dark:border-divider/10 transition-colors text-muted hover:text-main font-semibold text-xs"
        aria-label="Select language"
        aria-expanded={open}
      >
        <Globe size={16} className="text-primary-500" />
        {lang === 'en' ? 'ENG' : 'URDU'}
        <ChevronDown size={14} className="text-muted" />
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-32 bg-card border border-surface-divider dark:border-divider/10 rounded-xl shadow-2xl z-50 overflow-hidden animate-slide-up py-1">
          <button
            type="button"
            onClick={(e) => changeLanguage(e, 'en')}
            className={`w-full text-left px-4 py-2 text-xs font-bold transition-colors ${
              lang === 'en' ? 'bg-primary-400/10 text-primary-500' : 'text-muted hover:text-main hover:bg-divider/5'
            }`}
          >
            English
          </button>
          <button
            type="button"
            onClick={(e) => changeLanguage(e, 'ur')}
            className={`w-full text-left px-4 py-2 text-xs font-bold transition-colors ${
              lang === 'ur' ? 'bg-primary-400/10 text-primary-500' : 'text-muted hover:text-main hover:bg-divider/5'
            }`}
          >
            Urdu
          </button>
        </div>
      )}
    </div>
  )
}

function RegionBadgeDropdown() {
  const { currentRegion, detectLocation, loadingLocation, userCoords, isGpsResolved } = useLocationContext()
  const [open, setOpen] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    const h = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [])

  const regName = currentRegion?.name || 'Location'
  const provName = currentRegion?.province || ''

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl border text-[11px] sm:text-xs font-bold transition-all cursor-pointer shadow-sm min-h-[38px] ${
          loadingLocation
            ? 'bg-primary-400/10 border-primary-400/40 text-primary-500 animate-pulse'
            : isGpsResolved
            ? 'bg-surface/90 border-surface-divider dark:border-divider/15 text-main hover:border-primary-400/40'
            : 'bg-primary-500/10 border-primary-500/30 text-primary-600 dark:text-primary-400 hover:bg-primary-500/20'
        }`}
        title={isGpsResolved ? `GPS Active: ${regName}` : 'Detect your regional location'}
        aria-expanded={open}
      >
        {loadingLocation ? (
          <span className="w-2 h-2 rounded-full border-2 border-primary-400 border-t-transparent animate-spin shrink-0" />
        ) : isGpsResolved ? (
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
        ) : (
          <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping shrink-0" />
        )}

        <span className="truncate max-w-[80px] sm:max-w-[140px] flex items-center gap-1">
          <MapPin size={12} className={isGpsResolved ? 'text-emerald-600 dark:text-emerald-400 shrink-0' : 'text-primary-500 shrink-0'} />
          <span className="truncate">{isGpsResolved ? regName : 'Set Region'}</span>
        </span>

        {isGpsResolved && (
          <span className="hidden md:inline text-[8px] font-extrabold px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 uppercase">
            Live
          </span>
        )}

        <ChevronDown size={12} className="text-muted shrink-0" />
      </button>

      {open && (
        <>
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-xs z-40 sm:hidden"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
          <div className="fixed inset-x-3 top-16 max-w-sm mx-auto sm:max-w-none sm:mx-0 sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-80 bg-card border border-surface-divider dark:border-divider/15 rounded-2xl shadow-2xl z-50 p-4 animate-slide-up space-y-3.5 backdrop-blur-xl">
            {!isGpsResolved ? (
              <div className="p-3.5 rounded-xl bg-gradient-to-br from-primary-500/10 via-indigo-500/10 to-primary-600/5 border border-primary-400/30 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-primary-600 dark:text-primary-400 flex items-center gap-1.5">
                    <Navigation size={13} className="animate-pulse" />
                    Location Permission
                  </span>
                  <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/30">
                    Optional
                  </span>
                </div>
                <p className="text-[11px] text-muted leading-relaxed">
                  Allow GPS access to see local emergency contacts, nearby hospitals, and insect species common in your region.
                </p>
                <button
                  type="button"
                  onClick={detectLocation}
                  disabled={loadingLocation}
                  className="w-full btn-primary text-xs py-2 font-bold flex items-center justify-center gap-1.5 shadow-md"
                >
                  {loadingLocation ? (
                    <>
                      <span className="w-3.5 h-3.5 rounded-full border-2 border-white border-t-transparent animate-spin" />
                      <span>Detecting Location...</span>
                    </>
                  ) : (
                    <>
                      <Navigation size={13} />
                      <span>Allow &amp; Detect Location</span>
                    </>
                  )}
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-between border-b border-surface-divider dark:border-divider/10 pb-2.5">
                <div className="min-w-0 pr-2">
                  <div className="text-xs font-bold text-main flex items-center gap-1.5 truncate">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                    <span className="truncate">
                      {regName}
                      {provName ? `, ${provName}` : ''}
                    </span>
                  </div>
                  <p className="text-[10px] text-emerald-700 dark:text-emerald-400 font-semibold mt-0.5 flex items-center gap-1">
                    <CheckCircle2 size={11} />
                    <span>
                      GPS Active ({userCoords ? `${userCoords.latitude.toFixed(2)}°, ${userCoords.longitude.toFixed(2)}°` : 'Active'})
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={detectLocation}
                  disabled={loadingLocation}
                  className="text-[10px] font-bold text-primary-600 dark:text-primary-400 hover:underline disabled:opacity-50 px-2.5 py-1.5 rounded-lg bg-primary-400/10 border border-primary-400/20 flex items-center gap-1 transition-colors shrink-0"
                  title="Refresh GPS Coordinates"
                >
                  <RefreshCw size={11} className={loadingLocation ? 'animate-spin' : ''} />
                  <span>{loadingLocation ? 'Updating' : 'Refresh'}</span>
                </button>
              </div>
            )}

            <div>
              <div className="text-[10px] font-bold text-muted uppercase tracking-wider mb-1.5 flex items-center justify-between">
                <span>Emergency Contacts</span>
                <span className="text-red-700 dark:text-red-400 text-[9px] font-bold">24/7 Hotlines</span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(currentRegion?.emergency_contacts || []).map((c, i) => (
                  <a
                    key={i}
                    href={`tel:${c.number}`}
                    className="p-2 rounded-xl bg-surface border border-surface-divider dark:border-divider/10 text-center hover:border-red-500/40 hover:bg-red-500/10 transition-colors shadow-sm"
                  >
                    <div className="text-[9px] text-muted truncate">{c.service}</div>
                    <div className="text-xs font-extrabold text-red-700 dark:text-red-300 mt-0.5">{c.number}</div>
                  </a>
                ))}
              </div>
              {!(currentRegion?.emergency_contacts || []).length && (
                <p className="text-[10px] text-muted">Detect your region to load local emergency numbers.</p>
              )}
            </div>

            {currentRegion?.nearest_hospitals && currentRegion.nearest_hospitals.length > 0 && (
              <div className="rounded-xl p-2.5 bg-surface/60 border border-surface-divider dark:border-divider/10 text-[11px] space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-emerald-700 dark:text-emerald-400 text-[10px] uppercase tracking-wider">
                    Nearest Hospital
                  </span>
                  {currentRegion.nearest_hospitals[0].has_antivenom && (
                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 font-bold border border-emerald-500/25">
                      Antivenom Ready
                    </span>
                  )}
                </div>
                <div className="font-semibold text-main truncate text-xs">{currentRegion.nearest_hospitals[0].name}</div>
                {currentRegion.nearest_hospitals[0].phone && (
                  <a href={`tel:${currentRegion.nearest_hospitals[0].phone}`} className="text-primary-500 text-[10px] hover:underline block font-medium">
                    Call {currentRegion.nearest_hospitals[0].phone}
                  </a>
                )}
              </div>
            )}

            {currentRegion?.climate_considerations && (
              <p className="text-[10px] text-muted bg-surface-soft dark:bg-black/20 p-2 rounded-lg border border-surface-divider dark:border-divider/5">
                {currentRegion.climate_considerations}
              </p>
            )}
          </div>
        </>
      )}
    </div>
  )
}

export default function Header({ onMenuClick, onLogin, onRegister, onOpenSettings }) {
  const { user, isLogged, logout } = useAuth()
  const location = useLocation()
  const [profileOpen, setProfileOpen] = useState(false)
  const info = getPageInfo(location.pathname)

  useEffect(() => {
    const observer = new MutationObserver(() => {
      if (document.body.style.top || document.body.style.position) {
        document.body.style.setProperty('top', '0px', 'important')
        document.body.style.setProperty('position', 'static', 'important')
      }
      if (document.documentElement.style.top) {
        document.documentElement.style.setProperty('top', '0px', 'important')
      }
    })
    observer.observe(document.body, { attributes: true, attributeFilter: ['style'] })
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] })
    return () => observer.disconnect()
  }, [])

  return (
    <>
      <header className="sticky top-0 z-40 flex items-center justify-between gap-1.5 sm:gap-4 px-2.5 sm:px-6 md:px-8 lg:px-10 h-14 sm:h-16 md:h-20 bg-deep/90 backdrop-blur-2xl border-b border-surface-divider dark:border-divider/15 shadow-[0_4px_30px_rgba(0,0,0,0.04)] transition-all duration-300">
        {/* Left: Mobile Menu Toggle, Brand Logo & Truncated Title */}
        <div className="flex items-center gap-1.5 sm:gap-3 flex-shrink min-w-0">
          <button
            type="button"
            onClick={onMenuClick}
            className="lg:hidden p-2 text-muted hover:text-main hover:bg-divider/5 rounded-lg transition-colors shrink-0 min-h-[40px] min-w-[40px] flex items-center justify-center"
            aria-label="Open navigation menu"
          >
            <Menu size={20} />
          </button>

          <Link to="/" className="lg:hidden shrink-0">
            <img src="/assets/app_logo.png" alt="InsectID" className="w-7 h-7 rounded-lg object-cover ring-1 ring-white/10" />
          </Link>

          <div className="min-w-0">
            <h1 className="font-head font-bold leading-tight text-sm sm:text-base md:text-lg text-main truncate max-w-[125px] xs:max-w-[180px] sm:max-w-none">
              {info.title}
            </h1>
            <div className="hidden sm:flex items-center gap-1.5 text-[11px] sm:text-xs text-muted font-medium truncate">
              <span className="truncate">{info.sub}</span>
            </div>
          </div>
        </div>

        {/* Right: Location, Help, Language, Notifications & Account */}
        <div className="flex items-center gap-1 sm:gap-2 flex-shrink-0">
          <RegionBadgeDropdown />

          <LanguageDropdown />

          <HelpDropdown />

          <NotificationDropdown />

          {isLogged ? (
            <ProfileDropdown
              user={user}
              logout={logout}
              onOpenProfile={() => setProfileOpen(true)}
              onOpenSettings={onOpenSettings}
            />
          ) : (
            <div className="flex items-center gap-1 sm:gap-2">
              <button type="button" onClick={onLogin} className="btn-primary text-xs px-3 py-2 sm:hidden font-bold min-h-[38px]">
                Sign In
              </button>
              <button type="button" onClick={onLogin} className="hidden sm:inline-flex btn-ghost text-xs sm:px-4 sm:py-2">
                Sign In
              </button>
              <button type="button" onClick={onRegister} className="hidden sm:inline-flex btn-primary text-xs sm:px-4 sm:py-2">
                Sign Up
              </button>
            </div>
          )}
        </div>
      </header>

      <ProfileModal open={profileOpen} onClose={() => setProfileOpen(false)} />
    </>
  )
}
