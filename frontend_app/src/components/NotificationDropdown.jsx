import { useState, useRef, useEffect, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { 
  Bell, Check, Info, AlertTriangle, ShieldAlert, CheckCircle2, 
  X, Trash2, ExternalLink, RefreshCw, AlertCircle, WifiOff 
} from 'lucide-react'
import { useNotifications } from '../hooks/useNotifications'
import { useNavigate } from 'react-router-dom'

function formatRelativeTime(dateString) {
  try {
    const date = new Date(dateString)
    const now = new Date()
    const diffSecs = Math.floor((now - date) / 1000)

    if (isNaN(diffSecs) || diffSecs < 0) return 'Just now'
    if (diffSecs < 60) return `${diffSecs}s ago`
    const diffMins = Math.floor(diffSecs / 60)
    if (diffMins < 60) return `${diffMins}m ago`
    const diffHours = Math.floor(diffMins / 60)
    if (diffHours < 24) return `${diffHours}h ago`
    const diffDays = Math.floor(diffHours / 24)
    if (diffDays === 1) return 'Yesterday'
    if (diffDays < 7) return `${diffDays}d ago`
    return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  } catch {
    return 'Recent'
  }
}

export default function NotificationDropdown() {
  const [open, setOpen] = useState(false)
  const [activeFilter, setActiveFilter] = useState('all') // 'all' | 'unread' | 'alerts'
  const [isMobile, setIsMobile] = useState(() => typeof window !== 'undefined' && window.innerWidth < 640)
  const ref = useRef(null)
  const { 
    notifications, 
    unreadCount, 
    loading, 
    error, 
    fetchNotifications, 
    markAsRead, 
    markAllAsRead, 
    deleteNotification, 
    clearAllNotifications 
  } = useNotifications()
  const navigate = useNavigate()

  // Track viewport width for mobile portal
  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 640)
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  // Close dropdown on click outside (desktop)
  useEffect(() => {
    if (isMobile) return
    const handleClickOutside = (e) => {
      if (ref.current && !ref.current.contains(e.target)) {
        setOpen(false)
      }
    }
    if (open) {
      document.addEventListener('mousedown', handleClickOutside)
    }
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [open, isMobile])

  // Prevent background scrolling when mobile sheet is open
  useEffect(() => {
    if (open && isMobile) {
      document.body.style.overflow = 'hidden'
    } else {
      document.body.style.overflow = ''
    }
    return () => { document.body.style.overflow = '' }
  }, [open, isMobile])

  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && open) {
        setOpen(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open])

  const handleNotificationClick = (notif, e) => {
    if (e.target.closest('button')) return

    if (!notif.is_read) {
      markAsRead(notif.id)
    }
    if (notif.link) {
      navigate(notif.link)
      setOpen(false)
    }
  }

  const getIcon = (type) => {
    switch (type) {
      case 'success': 
        return <CheckCircle2 size={16} className="text-emerald-700 dark:text-emerald-400 shrink-0" />
      case 'warning': 
        return <AlertTriangle size={16} className="text-amber-700 dark:text-amber-400 shrink-0" />
      case 'alert': 
        return <ShieldAlert size={16} className="text-rose-700 dark:text-rose-400 shrink-0" />
      default: 
        return <Info size={16} className="text-emerald-800 dark:text-emerald-300 shrink-0" />
    }
  }

  const getBgColor = (type) => {
    switch (type) {
      case 'success': return 'bg-emerald-500/15 border-emerald-500/25 text-emerald-800 dark:text-emerald-300'
      case 'warning': return 'bg-amber-500/15 border-amber-500/25 text-amber-800 dark:text-amber-300'
      case 'alert': return 'bg-rose-500/15 border-rose-500/25 text-rose-800 dark:text-rose-300'
      default: return 'bg-emerald-500/15 border-emerald-500/25 text-emerald-800 dark:text-emerald-300'
    }
  }

  const filteredNotifications = useMemo(() => {
    if (activeFilter === 'unread') {
      return notifications.filter(n => !n.is_read)
    }
    if (activeFilter === 'alerts') {
      return notifications.filter(n => n.type === 'alert' || n.type === 'warning')
    }
    return notifications
  }, [notifications, activeFilter])

  const alertsCount = useMemo(() => {
    return notifications.filter(n => n.type === 'alert' || n.type === 'warning').length
  }, [notifications])

  const renderPanelContent = (
    <div className={`flex flex-col bg-card/95 backdrop-blur-2xl border border-surface-divider dark:border-white/15 overflow-hidden ${
      isMobile 
        ? 'w-full max-h-[84vh] rounded-t-3xl shadow-[0_-12px_40px_rgba(0,0,0,0.5)] border-t border-x-0 border-b-0 animate-slide-up pb-[max(1rem,env(safe-area-inset-bottom))]' 
        : 'w-[390px] md:w-[420px] max-h-[580px] rounded-2xl shadow-[0_16px_45px_rgba(0,0,0,0.25),inset_0_1px_0_rgba(255,255,255,0.8)] dark:shadow-[0_20px_50px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.1)]'
    }`}>
      {/* Mobile Drag Handle */}
      {isMobile && (
        <div className="flex justify-center pt-2.5 pb-1">
          <div className="w-12 h-1.5 rounded-full bg-divider/30" />
        </div>
      )}

      {/* Header Bar */}
      <div className="flex items-center justify-between px-4 sm:px-5 py-3 border-b border-surface-divider dark:border-white/10 bg-surface/60 shrink-0">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
            <Bell size={16} />
          </div>
          <div>
            <h3 className="font-head font-extrabold text-sm sm:text-base text-main leading-none">
              Clinical & Scan Alerts
            </h3>
            <p className="text-[10px] text-muted font-medium mt-0.5">
              {unreadCount > 0 ? `${unreadCount} unread notification${unreadCount > 1 ? 's' : ''}` : 'System notices up to date'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1">
          {unreadCount > 0 && (
            <button 
              onClick={markAllAsRead}
              title="Mark all as read"
              className="px-2 py-1 rounded-lg text-[11px] font-bold text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 transition-colors flex items-center gap-1 active:scale-95"
            >
              <Check size={13} className="stroke-[2.5]" />
              <span className="hidden xs:inline">Mark read</span>
            </button>
          )}

          {notifications.length > 0 && (
            <button
              onClick={clearAllNotifications}
              title="Clear all notifications"
              className="p-1.5 rounded-lg text-muted hover:text-rose-500 hover:bg-rose-500/10 transition-colors active:scale-95"
              aria-label="Clear all notifications"
            >
              <Trash2 size={15} />
            </button>
          )}

          <button
            onClick={() => setOpen(false)}
            className="p-1.5 rounded-lg text-muted hover:text-main hover:bg-divider/10 transition-colors"
            aria-label="Close notifications"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-1.5 px-4 sm:px-5 py-2 border-b border-surface-divider/80 dark:border-white/5 bg-surface/30 text-xs shrink-0">
        <button
          onClick={() => setActiveFilter('all')}
          className={`px-3 py-1 rounded-lg font-bold text-[11px] transition-all ${
            activeFilter === 'all'
              ? 'bg-emerald-600 text-white shadow-sm'
              : 'text-muted hover:text-main hover:bg-divider/5'
          }`}
        >
          All ({notifications.length})
        </button>
        <button
          onClick={() => setActiveFilter('unread')}
          className={`px-3 py-1 rounded-lg font-bold text-[11px] transition-all flex items-center gap-1 ${
            activeFilter === 'unread'
              ? 'bg-emerald-600 text-white shadow-sm'
              : 'text-muted hover:text-main hover:bg-divider/5'
          }`}
        >
          Unread {unreadCount > 0 && <span className="w-1.5 h-1.5 rounded-full bg-rose-400 animate-ping inline-block" />} ({unreadCount})
        </button>
        <button
          onClick={() => setActiveFilter('alerts')}
          className={`px-3 py-1 rounded-lg font-bold text-[11px] transition-all ${
            activeFilter === 'alerts'
              ? 'bg-rose-600 text-white shadow-sm'
              : 'text-muted hover:text-main hover:bg-divider/5'
          }`}
        >
          Advisories ({alertsCount})
        </button>
      </div>

      {/* Notifications Scroll Area */}
      <div className="flex-1 overflow-y-auto overscroll-contain divide-y divide-surface-divider/60 dark:divide-white/5">
        
        {/* Production-Grade Error State */}
        {error && (
          <div className="m-3 p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/25 flex items-start gap-3 text-left">
            {error.type === 'offline' ? (
              <WifiOff size={18} className="text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
            ) : (
              <AlertCircle size={18} className="text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
            )}
            <div className="flex-1 min-w-0">
              <p className="text-xs font-bold text-amber-800 dark:text-amber-200">
                {error.message}
              </p>
              <p className="text-[11px] text-amber-700/80 dark:text-amber-300/80 mt-0.5 leading-relaxed">
                {error.detail}
              </p>
              {error.canRetry && (
                <button
                  onClick={() => fetchNotifications(false)}
                  disabled={loading}
                  className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-800 dark:text-amber-200 text-[10px] font-extrabold transition-all"
                >
                  <RefreshCw size={11} className={loading ? 'animate-spin' : ''} />
                  Retry Sync
                </button>
              )}
            </div>
          </div>
        )}

        {/* Empty State */}
        {filteredNotifications.length === 0 ? (
          <div className="px-6 py-12 text-center flex flex-col items-center justify-center">
            <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 flex items-center justify-center text-emerald-600 dark:text-emerald-400 mb-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.4)]">
              <CheckCircle2 size={28} className="stroke-[1.8]" />
            </div>
            <h4 className="font-head font-bold text-sm text-main">All Caught Up!</h4>
            <p className="text-xs text-muted max-w-[240px] mt-1 leading-relaxed">
              {activeFilter === 'unread' 
                ? 'No unread notifications at the moment.' 
                : activeFilter === 'alerts'
                ? 'No critical regional advisories active.'
                : 'Your scan history and health alerts will appear here.'}
            </p>
          </div>
        ) : (
          filteredNotifications.map((notif) => (
            <div
              key={notif.id}
              onClick={(e) => handleNotificationClick(notif, e)}
              className={`group px-4 sm:px-5 py-3.5 hover:bg-surface/60 transition-all cursor-pointer flex gap-3 relative select-none ${
                !notif.is_read ? 'bg-emerald-500/[0.04]' : 'opacity-85 hover:opacity-100'
              }`}
            >
              {/* Unread Accent Left Bar */}
              {!notif.is_read && (
                <div className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.8)]" />
              )}

              {/* Icon Box */}
              <div className={`w-9 h-9 rounded-xl flex-shrink-0 flex items-center justify-center border shadow-sm ${getBgColor(notif.type)}`}>
                {getIcon(notif.type)}
              </div>

              {/* Text Content */}
              <div className="flex-1 min-w-0 pr-1">
                <div className="flex items-baseline justify-between gap-1">
                  <p className={`text-xs sm:text-sm truncate leading-snug ${
                    !notif.is_read ? 'font-extrabold text-main' : 'font-semibold text-muted'
                  }`}>
                    {notif.title}
                  </p>
                  <span className="text-[10px] text-muted font-medium whitespace-nowrap shrink-0 ml-1">
                    {formatRelativeTime(notif.created_at)}
                  </span>
                </div>

                <p className="text-[11px] sm:text-xs text-muted mt-1 leading-relaxed line-clamp-2">
                  {notif.message}
                </p>

                {/* Navigation Link Indicator */}
                {notif.link && (
                  <div className="mt-1.5 flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400 group-hover:underline">
                    <span>Open details</span>
                    <ExternalLink size={10} />
                  </div>
                )}
              </div>

              {/* Actions Column */}
              <div className="flex flex-col items-center justify-between gap-1 shrink-0 self-stretch opacity-60 group-hover:opacity-100 transition-opacity">
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    deleteNotification(notif.id)
                  }}
                  className="p-1 rounded-md text-muted hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                  title="Dismiss notification"
                  aria-label="Dismiss notification"
                >
                  <X size={13} />
                </button>

                {!notif.is_read && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation()
                      markAsRead(notif.id)
                    }}
                    className="p-1 rounded-md text-muted hover:text-emerald-600 hover:bg-emerald-500/10 transition-colors"
                    title="Mark as read"
                    aria-label="Mark as read"
                  >
                    <Check size={13} className="stroke-[2.5]" />
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Footer Bar */}
      <div className="px-4 py-2.5 bg-surface/50 border-t border-surface-divider dark:border-white/10 flex items-center justify-between text-[11px] text-muted shrink-0">
        <span className="flex items-center gap-1.5">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
          Live Health Gateway
        </span>
        <button
          onClick={() => fetchNotifications(false)}
          disabled={loading}
          className="hover:text-main transition-colors flex items-center gap-1 font-semibold"
        >
          <RefreshCw size={11} className={loading ? 'animate-spin' : ''} />
          <span>Refresh</span>
        </button>
      </div>
    </div>
  )

  return (
    <div className="relative" ref={ref}>
      {/* Trigger Bell Button (Accessible on both Mobile & Desktop) */}
      <button
        onClick={() => setOpen(!open)}
        aria-label="View notifications and clinical alerts"
        title="Notifications & Clinical Alerts"
        className={`relative flex items-center justify-center w-8 h-8 sm:w-10 sm:h-10 rounded-xl transition-all duration-200 select-none ${
          open 
            ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 shadow-[inset_0_2px_4px_rgba(0,0,0,0.15)]' 
            : 'bg-card/80 text-muted hover:text-main hover:bg-card border border-surface-divider dark:border-white/10 shadow-[0_2px_8px_rgba(0,0,0,0.06),inset_0_1px_0_rgba(255,255,255,0.7)] dark:shadow-[0_2px_8px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,0.08)] active:translate-y-0.5'
        }`}
      >
        <Bell size={17} className="stroke-[2.1]" />
        
        {/* Pulsing Unread Badge */}
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-rose-600 text-[9px] sm:text-[10px] font-black text-white flex items-center justify-center shadow-[0_2px_6px_rgba(225,29,72,0.5)] border-2 border-surface dark:border-deep animate-pulse">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {/* Render Dropdown on Desktop OR Portal Bottom Sheet on Mobile */}
      {open && (
        isMobile ? (
          createPortal(
            <>
              <div 
                onClick={() => setOpen(false)}
                className="fixed inset-0 z-[9998] bg-black/65 backdrop-blur-sm transition-opacity duration-300"
                aria-hidden="true"
              />
              <div className="fixed inset-x-0 bottom-0 z-[9999] flex flex-col justify-end pointer-events-auto">
                {renderPanelContent}
              </div>
            </>,
            document.body
          )
        ) : (
          <div className="absolute right-0 mt-2 z-50 animate-slide-up">
            {renderPanelContent}
          </div>
        )
      )}
    </div>
  )
}
