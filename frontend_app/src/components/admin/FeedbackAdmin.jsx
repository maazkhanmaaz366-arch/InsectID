import { useState, useEffect, useCallback } from 'react'
import axios from 'axios'
import {
  CheckCircle2, XCircle, User, MessageSquare,
  Star, Calendar, Sparkles, AlertCircle
} from 'lucide-react'
import toast from 'react-hot-toast'
import ConfirmDialog from './ConfirmDialog'

import { API_BASE } from '../../config'

export default function FeedbackAdmin({ token, onStatsRefresh }) {
  const [feedback, setFeedback] = useState([])
  const [loading, setLoading] = useState(true)
  const [activeFilter, setActiveFilter] = useState('pending') // pending, resolved, rejected, all

  // Confirm dialog state
  const [confirmDialog, setConfirmDialog] = useState({
    isOpen: false,
    title: '',
    message: '',
    confirmText: '',
    danger: true,
    action: null
  })

  const fetchFeedback = useCallback(async () => {
    setLoading(true)
    try {
      const { data } = await axios.get(`${API_BASE}/api/feedback/admin/list?status_filter=${activeFilter}`, {
        headers: { Authorization: `Bearer ${token}` }
      })
      setFeedback(data)
    } catch (err) {
      console.error(err)
      toast.error('Failed to load feedback records')
    } finally {
      setLoading(false)
    }
  }, [activeFilter, token])

  useEffect(() => {
    const t = setTimeout(() => { fetchFeedback() }, 0)
    return () => clearTimeout(t)
  }, [fetchFeedback])

  const promptApprove = (item) => {
    setConfirmDialog({
      isOpen: true,
      title: `Approve Species Correction?`,
      message: `Confirm that the scanned specimen is verified as "${item.user_correction}" instead of "${item.predicted_insect}". This marks the prediction as corrected in the knowledge base.`,
      confirmText: "Approve Correction",
      danger: false,
      action: () => executeApprove(item.id)
    })
  }

  const executeApprove = async (id) => {
    try {
      await axios.put(`${API_BASE}/api/feedback/admin/${id}/correct`, {}, {
        headers: { Authorization: `Bearer ${token}` }
      })
      toast.success('Feedback approved & marked as corrected')
      setConfirmDialog(prev => ({ ...prev, isOpen: false }))
      fetchFeedback()
      if (onStatsRefresh) onStatsRefresh()
    } catch {
      toast.error('Failed to approve correction')
    }
  }

  const promptReject = (item) => {
    setConfirmDialog({
      isOpen: true,
      title: `Reject Suggested Correction?`,
      message: `Are you sure you want to dismiss the correction to "${item.user_correction}"? The AI's prediction of "${item.predicted_insect}" will be maintained.`,
      confirmText: "Reject Correction",
      danger: true,
      action: () => executeReject(item.id)
    })
  }

  const executeReject = async (id) => {
    try {
      await axios.put(`${API_BASE}/api/feedback/admin/${id}/reject`, {}, {
        headers: { Authorization: `Bearer ${token}` }
      })
      toast.success('Feedback marked as rejected')
      setConfirmDialog(prev => ({ ...prev, isOpen: false }))
      fetchFeedback()
      if (onStatsRefresh) onStatsRefresh()
    } catch {
      toast.error('Failed to reject feedback')
    }
  }

  return (
    <div className="space-y-6">
      {/* Top Controls */}
      <div className="p-4 bg-surface-card rounded-card border border-surface-divider flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-head font-semibold text-ink-primary flex items-center gap-2">
            <MessageSquare size={18} className="text-brand-700 dark:text-brand-600 dark:text-emerald-400" /> Active Learning Feedback & Correction Triage
          </h2>
          <p className="text-xs text-ink-secondary mt-0.5">Compare user uploads against model predictions with ground-truth reference photos</p>
        </div>

        {/* Filter Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
          {[
            { id: 'pending', label: 'Pending Review' },
            { id: 'resolved', label: 'Approved (Corrected)' },
            { id: 'rejected', label: 'Rejected' },
            { id: 'all', label: 'All Submissions' }
          ].map(f => (
            <button
              key={f.id}
              onClick={() => setActiveFilter(f.id)}
              className={`px-3 py-1.5 rounded-button text-xs font-semibold whitespace-nowrap transition-colors ${
                activeFilter === f.id
                  ? 'bg-brand-50 dark:bg-emerald-950/40 text-brand-700 dark:text-emerald-400 border border-brand-200 dark:border-emerald-800/40'
                  : 'bg-surface-soft hover:bg-surface-card text-ink-secondary border border-transparent'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main List */}
      {loading ? (
        <div className="p-12 text-center text-ink-muted flex flex-col items-center gap-2">
          <div className="w-6 h-6 border-2 border-brand-600 border-t-transparent rounded-full animate-spin" />
          <span>Loading feedback data...</span>
        </div>
      ) : feedback.length === 0 ? (
        <div className="dash-card p-12 text-center flex flex-col items-center">
          <CheckCircle2 size={44} className="text-brand-700 dark:text-brand-600 dark:text-emerald-400 mb-3" />
          <h3 className="font-head font-semibold text-lg text-ink-primary mb-1">Queue Clear</h3>
          <p className="text-xs text-ink-secondary">No feedback records found matching this status filter.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {feedback.map(f => {
            const isPending = f.status === 'unread' && !f.is_corrected
            const isResolved = f.status === 'resolved' || f.is_corrected
            const isRejected = f.status === 'rejected'

            return (
              <div 
                key={f.id} 
                className="dash-card p-6 bg-surface-card border border-surface-divider rounded-card flex flex-col gap-5 hover:border-brand-600/30 transition-all"
              >
                {/* Header: User info + Status badge */}
                <div className="flex items-center justify-between pb-3.5 border-b border-surface-divider flex-wrap gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-button bg-surface-soft border border-surface-divider overflow-hidden flex items-center justify-center text-brand-700 dark:text-brand-600">
                      {f.user_avatar ? (
                        <img 
                          src={f.user_avatar.startsWith('http') ? f.user_avatar : `${API_BASE}${f.user_avatar}`} 
                          alt={f.user_name} 
                          className="w-full h-full object-cover" 
                          referrerPolicy="no-referrer" 
                        />
                      ) : (
                        <User size={18} />
                      )}
                    </div>
                    <div>
                      <div className="text-sm font-semibold text-ink-primary leading-tight">{f.user_name || "Anonymous Guest"}</div>
                      <div className="text-xs text-ink-muted">{f.user_email || "Unregistered user"}</div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5">
                    {isPending && (
                      <span className="text-[10px] uppercase font-semibold tracking-wider text-danger-medium bg-amber-500/10 border border-amber-500/20 px-2.5 py-1 rounded-full">
                        Pending Review
                      </span>
                    )}
                    {isResolved && (
                      <span className="text-[10px] uppercase font-semibold tracking-wider text-danger-safe bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-1 rounded-full flex items-center gap-1">
                        <CheckCircle2 size={11} /> Correction Approved
                      </span>
                    )}
                    {isRejected && (
                      <span className="text-[10px] uppercase font-semibold tracking-wider text-danger-critical bg-red-500/10 border border-red-500/20 px-2.5 py-1 rounded-full flex items-center gap-1">
                        <XCircle size={11} /> Correction Rejected
                      </span>
                    )}
                    <span className="text-[11px] text-ink-muted flex items-center gap-1">
                      <Calendar size={12} /> {new Date(f.created_at).toLocaleDateString()}
                    </span>
                  </div>
                </div>

                {/* 3-Way Side-by-Side Image & Biological Comparison */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-surface-soft p-4 rounded-xl border border-surface-divider">
                  
                  {/* Panel 1: User's Uploaded Capture */}
                  <div className="space-y-2">
                    <div className="text-[11px] font-semibold text-ink-primary uppercase tracking-wider flex items-center justify-between">
                      <span>1. Scanned Capture</span>
                      <span className="text-[10px] text-ink-muted">User Upload</span>
                    </div>
                    <div className="h-44 w-full rounded-lg overflow-hidden bg-surface-card border border-surface-divider relative group">
                      {f.image_file ? (
                        <img 
                          src={`${API_BASE}/images/${f.image_file}`} 
                          alt="Scanned specimen" 
                          className="w-full h-full object-contain p-1 group-hover:scale-105 transition-transform" 
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-xs text-ink-muted">
                          No capture attached
                        </div>
                      )}
                    </div>
                    <div className="text-xs text-ink-secondary text-center pt-1 font-mono truncate">
                      {f.image_file || 'Capture'}
                    </div>
                  </div>

                  {/* Panel 2: AI Predicted Specimen */}
                  <div className="space-y-2">
                    <div className="text-[11px] font-semibold text-danger-critical uppercase tracking-wider flex items-center justify-between">
                      <span>2. AI Prediction</span>
                      <span className="text-[10px] text-danger-critical/80">Questioned</span>
                    </div>
                    <div className="h-44 w-full rounded-lg overflow-hidden bg-surface-card border border-red-500/20 relative group">
                      {f.predicted_image ? (
                        <img 
                          src={f.predicted_image.startsWith('http') ? f.predicted_image : `${API_BASE}/images/${f.predicted_image}`} 
                          alt={f.predicted_insect} 
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform" 
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center p-3 text-center">
                          <AlertCircle size={22} className="text-danger-critical/50 mb-1" />
                          <span className="text-xs text-ink-muted">Reference image not linked</span>
                        </div>
                      )}
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-2">
                        <div className="text-xs font-bold text-white truncate">{f.predicted_insect}</div>
                        {f.predicted_scientific_name && (
                          <div className="text-[10px] text-white/70 italic truncate">{f.predicted_scientific_name}</div>
                        )}
                      </div>
                    </div>
                    <div className="text-center text-xs text-danger-critical font-medium line-through decoration-danger-critical/50">
                      {f.predicted_insect}
                    </div>
                  </div>

                  {/* Panel 3: User Suggested Correction */}
                  <div className="space-y-2">
                    <div className="text-[11px] font-semibold text-danger-safe uppercase tracking-wider flex items-center justify-between">
                      <span>3. User Proposed</span>
                      <span className="text-[10px] text-danger-safe/80">Candidate</span>
                    </div>
                    <div className="h-44 w-full rounded-lg overflow-hidden bg-surface-card border border-emerald-500/20 relative group">
                      {f.correction_image ? (
                        <img 
                          src={f.correction_image.startsWith('http') ? f.correction_image : `${API_BASE}/images/${f.correction_image}`} 
                          alt={f.user_correction} 
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform" 
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center p-3 text-center">
                          <Sparkles size={22} className="text-danger-safe/50 mb-1" />
                          <span className="text-xs text-ink-muted">Reference image not linked</span>
                        </div>
                      )}
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-2">
                        <div className="text-xs font-bold text-white truncate">{f.user_correction}</div>
                        {f.correction_scientific_name && (
                          <div className="text-[10px] text-white/70 italic truncate">{f.correction_scientific_name}</div>
                        )}
                      </div>
                    </div>
                    <div className="text-center text-xs text-danger-safe font-semibold flex items-center justify-center gap-1">
                      <CheckCircle2 size={12} /> {f.user_correction}
                    </div>
                  </div>

                </div>

                {/* User Comment & Star Rating */}
                {f.content && (
                  <div className="bg-surface-soft p-4 rounded-xl border border-surface-divider">
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                        User Diagnostic Notes & Rationale
                      </span>
                      {f.rating && (
                        <span className="flex items-center gap-1 text-xs text-danger-medium font-semibold bg-amber-500/10 px-2 py-0.5 rounded-full">
                          <Star size={11} fill="currentColor" /> {f.rating}/5
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-ink-primary italic">"{f.content}"</p>
                  </div>
                )}

                {/* Actions: Approve / Reject */}
                {isPending && (
                  <div className="flex items-center justify-end gap-3 pt-1">
                    <button
                      onClick={() => promptReject(f)}
                      className="btn-danger text-xs px-4 py-2 flex items-center gap-1.5"
                    >
                      <XCircle size={14} /> Reject Correction
                    </button>
                    <button
                      onClick={() => promptApprove(f)}
                      className="btn-primary text-xs px-5 py-2 flex items-center gap-1.5"
                    >
                      <CheckCircle2 size={14} /> Approve Correction
                    </button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* Confirmation Dialog */}
      <ConfirmDialog
        isOpen={confirmDialog.isOpen}
        onClose={() => setConfirmDialog(prev => ({ ...prev, isOpen: false }))}
        onConfirm={confirmDialog.action}
        title={confirmDialog.title}
        message={confirmDialog.message}
        confirmText={confirmDialog.confirmText}
        danger={confirmDialog.danger}
      />
    </div>
  )
}
