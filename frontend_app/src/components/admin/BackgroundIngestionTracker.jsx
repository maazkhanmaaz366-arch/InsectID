import { useState, useEffect, useRef } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import axios from 'axios'
import {
  Loader2,
  CheckCircle2,
  ArrowRight,
  X,
  Cpu
} from 'lucide-react'
import { API_BASE } from '../../config'
import { useAuth } from '../../contexts/AuthContext'

export default function BackgroundIngestionTracker() {
  const { user, token } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  const [activeData, setActiveData] = useState(null)
  const [dismissed, setDismissed] = useState(false)
  const pollTimerRef = useRef(null)

  const isAdmin = user && (user.role === 'admin' || user.role === 'Admin')
  const isOnIngestionPage = location.pathname === '/admin'

  useEffect(() => {
    if (!token || !isAdmin || isOnIngestionPage) {
      return
    }

    const checkActiveJob = async () => {
      try {
        const { data } = await axios.get(`${API_BASE}/api/admin/species/ingest/active`, {
          headers: { Authorization: `Bearer ${token}` }
        })

        if (data.has_active_job) {
          setActiveData(data)
          setDismissed(false)
        } else if (data.recently_completed && !dismissed) {
          setActiveData(data)
        } else {
          setActiveData(null)
        }
      } catch {
        // Silently catch 401 or network errors during poll
      }
    }

    // Initial check
    checkActiveJob()

    // Poll every 3.5 seconds
    pollTimerRef.current = setInterval(checkActiveJob, 3500)

    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current)
    }
  }, [token, isAdmin, isOnIngestionPage, dismissed])

  if (!isAdmin || !activeData || dismissed) return null

  // If user is already on the admin page, don't overlap with the main UI
  if (isOnIngestionPage) return null

  const isBatch = activeData.type === 'batch' || Boolean(activeData.batch)
  const batch = activeData.batch
  const job = activeData.job
  const isCompleted = activeData.recently_completed || batch?.status === 'completed'
  const balancer = activeData.balancer_stats

  const currentSpecies = batch?.current_species || job?.common_name || 'Processing Dataset'
  const progressPercent = Math.round(batch?.progress_percent || job?.progress_percent || 0)
  const currentIndex = batch?.current_label_index || 1
  const totalClasses = batch?.total_labels || 1

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 right-4 sm:bottom-6 sm:right-6 z-50 animate-in fade-in slide-in-from-bottom-4 duration-300"
    >
      <div className={`p-3.5 sm:p-4 rounded-2xl shadow-xl border backdrop-blur-xl max-w-sm sm:max-w-md w-full transition-all ${
        isCompleted
          ? 'bg-emerald-950/90 border-emerald-500/40 text-emerald-100 shadow-emerald-900/30'
          : 'bg-slate-900/90 border-brand-500/40 text-slate-100 shadow-brand-900/30'
      }`}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="p-2 rounded-xl bg-white/10 shrink-0 mt-0.5">
              {isCompleted ? (
                <CheckCircle2 size={18} className="text-emerald-400" />
              ) : (
                <Loader2 size={18} className="animate-spin text-brand-400" />
              )}
            </div>

            <div className="space-y-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-xs font-bold tracking-tight">
                  {isCompleted ? 'AI Ingestion Completed!' : 'Dataset Ingesting in Background'}
                </span>
                {balancer?.is_throttled && (
                  <span className="text-[10px] font-semibold px-1.5 py-0.2 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">
                    Yielding for live user
                  </span>
                )}
              </div>

              <p className="text-[11px] text-slate-300 line-clamp-1">
                {isCompleted ? (
                  `All ${batch?.completed_species || totalClasses} classes indexed into Qdrant.`
                ) : (
                  <>
                    Species: <strong className="text-white">{currentSpecies}</strong>
                    {isBatch && ` (Class ${currentIndex}/${totalClasses})`}
                  </>
                )}
              </p>

              {!isCompleted && (
                <div className="w-full bg-white/10 h-1.5 rounded-full overflow-hidden mt-1.5">
                  <div
                    className="h-full bg-gradient-to-r from-brand-400 to-cyan-400 transition-all duration-300"
                    style={{ width: `${Math.max(5, progressPercent)}%` }}
                  />
                </div>
              )}
            </div>
          </div>

          <button
            onClick={() => setDismissed(true)}
            className="text-slate-400 hover:text-white p-1 rounded-lg transition-colors shrink-0"
            aria-label="Dismiss tracking banner"
          >
            <X size={14} />
          </button>
        </div>

        {/* Action button */}
        <div className="mt-3 pt-2.5 border-t border-white/10 flex items-center justify-between text-xs">
          <span className="text-[10px] text-slate-400 flex items-center gap-1">
            <Cpu size={11} className="text-indigo-400" /> Balancer active • 0 lag guarantee
          </span>

          <button
            onClick={() => {
              navigate('/admin?tab=ingestion')
            }}
            className="font-bold flex items-center gap-1 text-brand-300 hover:text-white hover:underline transition-colors"
          >
            <span>Open Ingestion Hub</span>
            <ArrowRight size={12} />
          </button>
        </div>
      </div>
    </div>
  )
}
