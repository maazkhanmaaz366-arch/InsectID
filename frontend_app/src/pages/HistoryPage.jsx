import { useState, useMemo, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { 
  Clock, Trash2, Bug, Scan, Search, AlertCircle, ShieldCheck, 
  MapPin, ArrowRight, RefreshCw, WifiOff, ImageOff, ChevronLeft, ChevronRight
} from 'lucide-react'
import toast from 'react-hot-toast'
import { usePersistedHistory } from '../hooks/usePersistedHistory'
import { useAuth } from '../contexts/AuthContext'
import { useNavigate } from 'react-router-dom'
import { 
  DangerBadge, StatTile, ClinicalCard, FilterChip, EmptyState, LoadingSkeleton
} from '../components/common'

export default function HistoryPage() {
  const { history, clearHistory, deleteHistoryEntry, loading, error, retry } = usePersistedHistory()
  const { isGuest } = useAuth()
  const navigate = useNavigate()

  const [activeFilter, setActiveFilter] = useState('All')
  const [searchQuery, setSearchQuery] = useState('')
  const [confirmClearOpen, setConfirmClearOpen] = useState(false)
  const [entryToDelete, setEntryToDelete] = useState(null)
  const [isClearing, setIsClearing] = useState(false)
  const [isDeletingEntry, setIsDeletingEntry] = useState(false)
  const [currentPage, setCurrentPage] = useState(1)
  const [imageStates, setImageStates] = useState({})
  const [now, setNow] = useState(null)

  useEffect(() => {
    const timer = window.setTimeout(() => setNow(Date.now()), 0)
    return () => window.clearTimeout(timer)
  }, [])

  // Relative timestamp helper
  const timeAgo = (ts) => {
    if (!ts || now === null) return 'recently'
    const m = Math.max(0, Math.floor((now - ts) / 60000))
    if (m < 1) return 'just now'
    if (m < 60) return `${m}m ago`
    const h = Math.floor(m / 60)
    if (h < 24) return `${h}h ago`
    return `${Math.floor(h / 24)}d ago`
  }

  // Aggregate clinical stats
  const totalScans = history.length
  const highRiskCount = history.filter(h => {
    const risk = (h.result?.coarse_risk_group || h.result?.threat_level || '').toLowerCase()
    return risk.includes('high') || risk.includes('critical') || risk.includes('red')
  }).length

  const vectorCount = history.filter(h => {
    const risk = (h.result?.coarse_risk_group || h.result?.threat_level || '').toLowerCase()
    return risk.includes('vector') || risk.includes('disease')
  }).length

  const safeCount = history.filter(h => {
    const risk = (h.result?.coarse_risk_group || h.result?.threat_level || '').toLowerCase()
    return risk.includes('low') || risk.includes('safe') || risk.includes('green') || !risk
  }).length

  // Filtered & searched history items
  const filteredHistory = useMemo(() => {
    return history.filter(item => {
      // Risk filter
      const risk = (item.result?.coarse_risk_group || item.result?.threat_level || '').toLowerCase()
      if (activeFilter === 'High Risk' && !(risk.includes('high') || risk.includes('critical') || risk.includes('red'))) {
        return false
      }
      if (activeFilter === 'Disease Vectors' && !(risk.includes('vector') || risk.includes('disease'))) {
        return false
      }
      if (activeFilter === 'Safe' && !(risk.includes('low') || risk.includes('safe') || risk.includes('green') || !risk)) {
        return false
      }

      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase()
        const name = (item.result?.insect_name || '').toLowerCase()
        const sci = (item.result?.insect_record?.scientific_name || '').toLowerCase()
        const loc = (item.result?.region || item.location?.name || '').toLowerCase()
        if (!name.includes(q) && !sci.includes(q) && !loc.includes(q)) {
          return false
        }
      }

      return true
    })
  }, [history, activeFilter, searchQuery])

  const pageSize = 12
  const pageCount = Math.max(1, Math.ceil(filteredHistory.length / pageSize))
  const safePage = Math.min(currentPage, pageCount)
  const pageItems = useMemo(() => {
    const start = (safePage - 1) * pageSize
    return filteredHistory.slice(start, start + pageSize)
  }, [filteredHistory, safePage])
  const firstVisibleItem = filteredHistory.length ? (safePage - 1) * pageSize + 1 : 0
  const lastVisibleItem = Math.min(safePage * pageSize, filteredHistory.length)

  const handleConfirmClear = async () => {
    setIsClearing(true)
    const cleared = await clearHistory()
    setIsClearing(false)

    if (cleared) {
      setConfirmClearOpen(false)
      toast.success('Your scan history has been cleared.')
    } else {
      toast.error('History could not be cleared. Please try again.')
    }
  }

  const handleConfirmDeleteEntry = async () => {
    if (!entryToDelete) return
    setIsDeletingEntry(true)
    const deleted = await deleteHistoryEntry(entryToDelete.id || entryToDelete.ts)
    setIsDeletingEntry(false)

    if (deleted) {
      setEntryToDelete(null)
      toast.success('Scan removed from your history.')
    } else {
      toast.error('This scan could not be deleted. Please try again.')
    }
  }

  return (
    <div className="mx-auto w-full max-w-6xl min-w-0 space-y-6 sm:space-y-8 pb-16">
      
      {/* ── 1. Top Header ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-surface-divider dark:border-divider/10 pb-5">
        <div>
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-emerald-700  dark:text-emerald-400">
              Personal Scan Registry
            </span>
          </div>
          <h1 className="font-head font-extrabold text-2xl sm:text-3xl text-main mt-1 flex items-center gap-2.5">
            <Clock size={24} className="text-primary-400" />
            Identification History
          </h1>
          <p className="text-xs sm:text-sm text-muted mt-1">
            {totalScans} saved clinical scan{totalScans !== 1 ? 's' : ''}
            {isGuest ? ' · Stored locally in your browser' : ' · Securely synced with your account'}
          </p>
        </div>

        {totalScans > 0 && (
          <div className="flex items-center gap-2.5 self-start sm:self-auto">
            <button
              onClick={() => setConfirmClearOpen(true)}
              className="px-3.5 py-2 rounded-xl text-xs font-bold text-rose-700 dark:text-rose-500 hover:bg-rose-500/10 border border-rose-500/20 hover:border-rose-500/40 transition-all flex items-center gap-1.5 cursor-pointer shadow-soft"
              id="clear-history-btn"
            >
              <Trash2 size={14} /> Clear History
            </button>
          </div>
        )}
      </div>

      {/* Guest Mode Indicator */}
      {isGuest && (
        <div className="bg-primary-500/5 border border-primary-500/20 rounded-2xl p-3.5 sm:p-4 text-xs text-muted flex items-center gap-3">
          <span className="text-lg">💡</span>
          <div>
            <strong className="text-primary-400 font-semibold">Guest Session Active:</strong> Your history is stored locally in this browser. Sign in anytime to sync your history across all devices.
          </div>
        </div>
      )}

      {loading ? (
        <section className="space-y-5" aria-label="Loading scan history" aria-live="polite" role="status">
          <div className="rounded-2xl border border-primary-500/20 bg-primary-500/[0.04] p-4 sm:p-5 flex items-center gap-3 shadow-tactile-card dark:shadow-tactile-card-dark">
            <span className="w-9 h-9 rounded-xl flex items-center justify-center bg-primary-500/10 border border-primary-500/20 text-primary-600 dark:text-primary-400 shrink-0">
              <RefreshCw size={17} className="animate-spin" aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-bold text-main">Loading your scan history</span>
              <span className="block text-xs text-muted mt-0.5">Fetching your saved identifications…</span>
            </span>
          </div>
          <LoadingSkeleton variant="tile" count={4} />
          <LoadingSkeleton variant="history" count={6} />
        </section>
      ) : error ? (
        <section className="rounded-2xl border border-amber-500/25 bg-amber-500/[0.06] p-6 sm:p-8 shadow-tactile-card dark:shadow-tactile-card-dark" role="alert">
          <div className="max-w-xl mx-auto text-center">
            <span className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-400 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]">
              <WifiOff size={22} aria-hidden="true" />
            </span>
            <h2 className="font-head text-lg font-extrabold text-main">Your history didn’t load</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">{error}</p>
            <button
              type="button"
              onClick={retry}
              className="mt-5 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary-600 px-5 py-2.5 text-sm font-bold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.25),0_2px_0_rgba(0,0,0,0.18)] transition hover:bg-primary-700 active:translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500"
            >
              <RefreshCw size={15} aria-hidden="true" /> Try again
            </button>
          </div>
        </section>
      ) : totalScans === 0 ? (
        /* ── Empty State ── */
        <EmptyState
          icon={Scan}
          title="No Scans Recorded Yet"
          description="Capture or upload a photo of an insect to access automatic identification, clinical symptoms, and verified first-aid protocols."
          actionLabel="Start First Scan"
          onAction={() => navigate('/identify')}
          secondaryText="Explore common native species"
          secondaryLink="/common-insects"
        />
      ) : (
        <>
          {/* ── 2. Bento Summary Grid ── */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
            <StatTile 
              label="Total Scans" 
              value={totalScans.toString().padStart(2, '0')} 
              subtext={isGuest ? 'Saved in this browser' : 'Synced to your account'} 
              icon={Clock} 
              color="emerald" 
            />
            <StatTile 
              label="High Risk" 
              value={highRiskCount.toString().padStart(2, '0')} 
              subtext="Caution required" 
              icon={AlertCircle} 
              color="red" 
            />
            <StatTile 
              label="Disease Vectors" 
              value={vectorCount.toString().padStart(2, '0')} 
              subtext="Pathogen carriers" 
              icon={Bug} 
              color="purple" 
            />
            <StatTile 
              label="Safe / Beneficial" 
              value={safeCount.toString().padStart(2, '0')} 
              subtext="Harmless & pollinators" 
              icon={ShieldCheck} 
              color="emerald" 
            />
          </div>

          {/* ── 3. Filters & Search Ribbon ── */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2">
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
              <FilterChip 
                label="All Scans" 
                active={activeFilter === 'All'} 
                count={totalScans}
                onClick={() => { setActiveFilter('All'); setCurrentPage(1) }} 
              />
              <FilterChip 
                label="High Risk" 
                active={activeFilter === 'High Risk'} 
                count={highRiskCount > 0 ? highRiskCount : null}
                onClick={() => { setActiveFilter('High Risk'); setCurrentPage(1) }} 
              />
              <FilterChip 
                label="Disease Vectors" 
                active={activeFilter === 'Disease Vectors'} 
                count={vectorCount > 0 ? vectorCount : null}
                onClick={() => { setActiveFilter('Disease Vectors'); setCurrentPage(1) }} 
              />
              <FilterChip 
                label="Safe" 
                active={activeFilter === 'Safe'} 
                count={safeCount > 0 ? safeCount : null}
                onClick={() => { setActiveFilter('Safe'); setCurrentPage(1) }} 
              />
            </div>

            {/* Quick search within history */}
            <div className="relative max-w-xs w-full">
              <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1) }}
                aria-label="Search scan history"
                placeholder="Search saved scans..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-card border border-surface-divider dark:border-divider/10 focus:border-primary-400/40 text-xs text-main placeholder:text-muted/70 outline-none transition-all"
              />
              {searchQuery && (
                <button
                  onClick={() => { setSearchQuery(''); setCurrentPage(1) }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted hover:text-main text-xs"
                >
                  ✕
                </button>
              )}
            </div>
          </div>

          {/* ── 4. History Cards Grid ── */}
          {filteredHistory.length === 0 ? (
            <div className="p-12 text-center bg-card rounded-2xl border border-surface-divider dark:border-divider/10 text-muted space-y-3">
              <p className="text-sm font-semibold">
                {searchQuery.trim() ? `No scans match “${searchQuery.trim()}”` : `No scans in ${activeFilter === 'All' ? 'your history' : `the ${activeFilter.toLowerCase()} category`}`}
              </p>
              <button
                onClick={() => { setActiveFilter('All'); setSearchQuery(''); }}
                className="text-xs text-primary-400 font-bold hover:underline"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <>
            <p className="text-xs text-muted" aria-live="polite">
              Showing {firstVisibleItem}–{lastVisibleItem} of {filteredHistory.length} matching scan{filteredHistory.length !== 1 ? 's' : ''}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5" id="history-grid">
              <AnimatePresence>
                {pageItems.map((item, i) => {
                  const insectName = item.result?.insect_name || 'Unidentified Specimen'
                  const sciName = item.result?.insect_record?.scientific_name || item.result?.scientific_name
                  const riskLevel = item.result?.coarse_risk_group || item.result?.threat_level || 'Safe'
                  const detectedCount = item.result?.total_insects_detected || item.result?.results?.length || 1

                  return (
                    <motion.div
                      key={item.id || item.ts}
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: i * 0.04 }}
                    >
                      <ClinicalCard
                        onClick={() => navigate(`/history/${item.id || item.ts}`)}
                        className="flex min-w-0 flex-col h-full group"
                        id={`history-card-${i}`}
                      >
                        {/* Image Preview with Badges */}
                        <div className="relative aspect-[16/10] sm:aspect-[4/3] bg-surface/80 overflow-hidden flex items-center justify-center">
                          {item.preview ? (
                            <>
                              <div className={`absolute inset-0 flex flex-col items-center justify-center gap-2 text-muted transition-opacity ${imageStates[item.id || item.ts] === 'loaded' ? 'opacity-0' : 'opacity-100'}`} aria-hidden="true">
                                {imageStates[item.id || item.ts] === 'error' ? (
                                  <>
                                    <ImageOff size={24} className="opacity-60" />
                                    <span className="text-[10px]">Photo unavailable</span>
                                  </>
                                ) : (
                                  <>
                                    <span className="w-5 h-5 rounded-full border-2 border-primary-500/25 border-t-primary-500 animate-spin" />
                                    <span className="text-[10px]">Loading scan photo…</span>
                                  </>
                                )}
                              </div>
                              <img
                                src={item.preview}
                                alt={insectName}
                                loading="lazy"
                                onLoad={() => setImageStates(prev => ({ ...prev, [item.id || item.ts]: 'loaded' }))}
                                onError={(event) => {
                                  setImageStates(prev => ({ ...prev, [item.id || item.ts]: 'error' }))
                                  event.currentTarget.style.display = 'none'
                                }}
                                className={`relative w-full h-full object-cover transform group-hover:scale-105 transition duration-500 ${imageStates[item.id || item.ts] === 'loaded' ? 'opacity-100' : 'opacity-0'}`}
                              />
                            </>
                          ) : (
                            <div className="flex flex-col items-center justify-center text-muted">
                              <Bug size={32} className="opacity-40" />
                              <span className="text-[10px] mt-1">Photo Preview</span>
                            </div>
                          )}

                          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent pointer-events-none" />

                          {/* Danger Triage Badge */}
                          <div className="absolute top-3 left-3 z-10">
                            <DangerBadge level={riskLevel} size="sm" />
                          </div>

                          {/* Multi-detection badge */}
                          {detectedCount > 1 && (
                            <div className="absolute top-14 right-3 z-10">
                              <span className="px-2 py-0.5 rounded-full text-[9px] font-extrabold bg-black/75 backdrop-blur-md text-cyan-700 dark:text-cyan-300 border border-cyan-400/30 shadow-md">
                                🎯 {detectedCount} Species
                              </span>
                            </div>
                          )}

                          <button
                            type="button"
                            onClick={(event) => { event.stopPropagation(); setEntryToDelete(item) }}
                            aria-label={`Delete ${insectName} scan from history`}
                            title="Delete this scan"
                            className="absolute top-3 right-3 z-20 flex h-9 w-9 items-center justify-center rounded-xl border border-white/25 bg-black/65 text-white shadow-lg backdrop-blur-sm transition hover:bg-rose-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                          >
                            <Trash2 size={15} aria-hidden="true" />
                          </button>

                          {/* Time Ago on Image */}
                          <div className="absolute bottom-2.5 right-3 text-[10px] font-bold text-white/90 drop-shadow-md">
                            {timeAgo(item.ts)}
                          </div>
                        </div>

                        {/* Content Body */}
                        <div className="p-3 sm:p-5 flex-1 flex flex-col justify-between">
                          <div>
                            <h3 className="font-head font-extrabold text-base sm:text-lg text-main group-hover:text-primary-400 transition-colors line-clamp-1">
                              {insectName}
                            </h3>
                            {sciName && (
                              <p className="text-xs text-muted italic mt-0.5 line-clamp-1">
                                {sciName}
                              </p>
                            )}
                          </div>

                          {/* Bottom Action Footer */}
                          <div className="border-t border-surface-divider dark:border-divider/10 pt-3 mt-3 flex items-center justify-between text-xs">
                            <span className="text-muted flex items-center gap-1 truncate text-[11px]">
                              <MapPin size={12} className="text-primary-400 shrink-0" />
                              <span className="truncate">{item.result?.region || 'Pakistan Regional'}</span>
                            </span>
                            <span className="text-primary-400 font-bold text-[11px] group-hover:translate-x-0.5 transition-transform flex items-center gap-0.5 shrink-0">
                              <span className="hidden sm:inline">Clinical Summary</span><span className="sm:hidden">Details</span> <ArrowRight size={12} />
                            </span>
                          </div>
                        </div>
                      </ClinicalCard>
                    </motion.div>
                  )
                })}
              </AnimatePresence>
            </div>
            {pageCount > 1 && (
              <nav className="flex items-center justify-between border-t border-surface-divider pt-6 dark:border-divider/10" aria-label="History pagination">
                <span className="text-xs text-muted">
                  Showing Page <strong className="text-main">{safePage}</strong> of <strong className="text-main">{pageCount}</strong>
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => { setCurrentPage(page => Math.max(1, page - 1)); window.scrollTo({ top: 180, behavior: 'smooth' }) }}
                    disabled={safePage === 1}
                    className="rounded-xl border border-surface-divider bg-card p-2 text-main shadow-soft transition-all hover:bg-surface disabled:opacity-30 dark:border-divider/10"
                    aria-label="Previous Page"
                  >
                    <ChevronLeft size={18} aria-hidden="true" />
                  </button>
                  <div className="flex items-center gap-1">
                    {Array.from({ length: pageCount }, (_, index) => index + 1).map(page => {
                      if (page === 1 || page === pageCount || (page >= currentPage - 1 && page <= currentPage + 1)) {
                        return (
                          <button
                            key={page}
                            type="button"
                            onClick={() => { setCurrentPage(page); window.scrollTo({ top: 180, behavior: 'smooth' }) }}
                            aria-current={currentPage === page ? 'page' : undefined}
                            aria-label={`Go to page ${page}`}
                            className={`h-8 w-8 rounded-lg text-xs font-bold transition-all ${currentPage === page ? 'bg-emerald-500 text-white shadow-glow-safe' : 'text-muted hover:bg-surface hover:text-main'}`}
                          >{page}</button>
                        )
                      }
                      if (page === currentPage - 2 || page === currentPage + 2) {
                        return <span key={page} className="px-1 text-xs text-muted" aria-hidden="true">…</span>
                      }
                      return null
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={() => { setCurrentPage(page => Math.min(pageCount, page + 1)); window.scrollTo({ top: 180, behavior: 'smooth' }) }}
                    disabled={currentPage === pageCount}
                    className="rounded-xl border border-surface-divider bg-card p-2 text-main shadow-soft transition-all hover:bg-surface disabled:opacity-30 dark:border-divider/10"
                    aria-label="Next Page"
                  >
                    <ChevronRight size={18} aria-hidden="true" />
                  </button>
                </div>
              </nav>
            )}
            </>
          )}
        </>
      )}

      {/* ── Confirmation Modal for Clear All ── */}
      {confirmClearOpen && (
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-card border border-rose-500/30 rounded-2xl max-w-sm w-full p-6 shadow-2xl text-center space-y-4">
            <div className="w-12 h-12 rounded-xl bg-rose-500/15 text-rose-700 dark:text-rose-500 flex items-center justify-center mx-auto">
              <Trash2 size={24} />
            </div>
            <div>
              <h3 className="font-head font-extrabold text-lg text-main">
                Clear All Scan History?
              </h3>
              <p className="text-xs text-muted mt-1 leading-relaxed">
                This will permanently delete all {totalScans} saved scan records {isGuest ? 'from this browser' : 'from your account'}. This action cannot be undone.
              </p>
            </div>
            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmClearOpen(false)}
                disabled={isClearing}
                className="flex-1 py-2.5 px-4 rounded-xl border border-surface-divider dark:border-divider/15 text-xs font-bold text-muted hover:text-main hover:bg-surface"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmClear}
                disabled={isClearing}
                className="flex-1 py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shadow-md disabled:opacity-60 disabled:cursor-wait"
              >
                {isClearing ? 'Clearing…' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {entryToDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm animate-fade-in"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-history-title"
        >
          <div className="w-full max-w-sm space-y-4 rounded-2xl border border-rose-500/30 bg-card p-6 text-center shadow-2xl">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-rose-500/15 text-rose-700 dark:text-rose-500">
              <Trash2 size={23} aria-hidden="true" />
            </div>
            <div>
              <h3 id="delete-history-title" className="font-head text-lg font-extrabold text-main">Delete this scan?</h3>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                “{entryToDelete.result?.insect_name || 'Unidentified Specimen'}” will be removed from your {isGuest ? 'browser history' : 'account history'}.
              </p>
            </div>
            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEntryToDelete(null)}
                disabled={isDeletingEntry}
                className="flex-1 rounded-xl border border-surface-divider px-4 py-2.5 text-xs font-bold text-muted transition hover:bg-surface hover:text-main disabled:opacity-60 dark:border-divider/15"
              >Cancel</button>
              <button
                type="button"
                onClick={handleConfirmDeleteEntry}
                disabled={isDeletingEntry}
                className="flex-1 rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-bold text-white shadow-md transition hover:bg-rose-500 disabled:cursor-wait disabled:opacity-60"
              >{isDeletingEntry ? 'Deleting…' : 'Delete Scan'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
