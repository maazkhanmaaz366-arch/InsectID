import { useState, useEffect } from 'react'
import axios from 'axios'
import {
  ThumbsDown, Send, CheckCircle2, Star,
  AlertCircle, MessageSquare, X
} from 'lucide-react'
import toast from 'react-hot-toast'
import { useAuth } from '../../contexts/AuthContext'
import { useNotifications } from '../../hooks/useNotifications'
import { API_BASE } from '../../config'

export default function FeedbackCard({
  isIdentification = true,
  predictedInsect = '',
  historyId = null,
  imageFile = null,
  isDemoSample = false,
  onClose = null,
  className = ''
}) {
  const { token } = useAuth()
  const { addLocalNotification } = useNotifications()

  const [isOpen, setIsOpen] = useState(!isIdentification)
  const [knownInsects, setKnownInsects] = useState([])
  const [userCorrection, setUserCorrection] = useState('')
  const [content, setContent] = useState('')
  const [rating, setRating] = useState(isIdentification ? 1 : 5)
  const [hoverRating, setHoverRating] = useState(0)

  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [error, setError] = useState(null)

  // Fetch known species list for autocomplete suggestions
  useEffect(() => {
    let isMounted = true
    async function fetchSpecies() {
      try {
        const { data } = await axios.get(`${API_BASE}/api/insects/`)
        if (isMounted && Array.isArray(data)) {
          setKnownInsects(data.map(i => i.common_name).filter(Boolean))
        }
      } catch (err) {
        console.warn('Could not prefetch species list:', err.message)
      }
    }
    fetchSpecies()
    return () => { isMounted = false }
  }, [])

  const handleSubmit = async (e) => {
    e.preventDefault()
    
    if (isIdentification && !userCorrection.trim()) {
      setError('Please specify the candidate insect name or species.')
      return
    }
    if (!isIdentification && !content.trim()) {
      setError('Please provide your feedback or comments.')
      return
    }

    setSubmitting(true)
    setError(null)

    try {
      const payload = {
        is_identification_feedback: isIdentification,
        predicted_insect: predictedInsect || 'Unknown',
        user_correction: isIdentification ? userCorrection.trim() : null,
        content: content.trim() || (isIdentification ? `User suggests '${userCorrection.trim()}'` : ''),
        rating: rating,
        history_id: historyId || null,
        image_file: imageFile || null,
      }

      const headers = token ? { Authorization: `Bearer ${token}` } : {}
      await axios.post(`${API_BASE}/api/feedback/`, payload, { 
        headers,
        timeout: 10000 
      })

      setSubmitted(true)
      toast.success('Feedback submitted! Thank you for contributing to clinical accuracy.')

      // Add instant local feedback notification
      addLocalNotification({
        title: isIdentification ? 'Correction Submitted' : 'Feedback Received',
        message: isIdentification 
          ? `Your correction for '${predictedInsect}' to '${userCorrection.trim()}' is queued for specialist verification.`
          : 'Thank you for your feedback! Our engineering & entomology teams have logged your report.',
        type: 'info'
      })
    } catch (err) {
      console.error('Feedback submit error:', err)
      setError('Failed to transmit feedback. Please verify connection and retry.')
      toast.error('Failed to submit feedback')
    } finally {
      setSubmitting(false)
    }
  }

  const handleReset = () => {
    setSubmitted(false)
    setUserCorrection('')
    setContent('')
    setError(null)
    setRating(isIdentification ? 1 : 5)
  }

  return (
    <div className={`bg-card/95 backdrop-blur-xl border border-surface-divider dark:border-white/10 rounded-2xl p-4 sm:p-5 shadow-[0_4px_20px_rgba(0,0,0,0.06),inset_0_1px_0_rgba(255,255,255,0.7)] dark:shadow-[0_8px_30px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,255,255,0.08)] transition-all ${className}`}>
      
      {!isOpen ? (
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 shrink-0">
              <ThumbsDown size={15} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <p className="text-xs font-bold text-ink-primary">Did the AI misclassify this specimen?</p>
                {isDemoSample && (
                  <span className="text-[9px] uppercase px-1.5 py-0.5 rounded bg-muted/15 text-ink-muted font-bold">
                    Demo Mode
                  </span>
                )}
              </div>
              <p className="text-[11px] text-ink-muted">Submit an entomology correction to retrain our vision pipeline.</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsOpen(true)}
            className="btn-outline text-xs px-3 py-1.5 font-bold flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <span>Suggest Correction</span>
          </button>
        </div>
      ) : submitted ? (
        <div className="py-4 text-center flex flex-col items-center justify-center animate-fade-in">
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400 mb-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.4)]">
            <CheckCircle2 size={24} className="stroke-[2.2]" />
          </div>
          <h4 className="font-head font-extrabold text-sm sm:text-base text-ink-primary">
            Correction Queued for Triage!
          </h4>
          <p className="text-xs text-ink-muted max-w-sm mt-1 leading-relaxed">
            {isIdentification 
              ? `Our entomology verification board reviews all proposed corrections for ${predictedInsect}. Verified updates will synchronize into your history.`
              : 'Thank you for your valuable feedback! We read every submission to improve species classification.'}
          </p>

          <div className="mt-3 flex items-center gap-2">
            <button
              onClick={handleReset}
              className="text-xs text-emerald-700 dark:text-emerald-400 hover:underline font-bold cursor-pointer"
            >
              Submit another note
            </button>
            {onClose && (
              <button
                onClick={onClose}
                className="btn-ghost text-xs px-3 py-1 cursor-pointer"
              >
                Close
              </button>
            )}
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-3.5 animate-slide-up">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-surface-divider dark:border-white/10 pb-2.5">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                <MessageSquare size={16} />
              </div>
              <div>
                <h4 className="font-head font-extrabold text-sm text-ink-primary">
                  {isIdentification ? 'Suggest Species Correction' : 'Provide Application Feedback'}
                </h4>
                {predictedInsect && (
                  <p className="text-[10px] text-ink-muted">
                    Model Prediction: <span className="font-bold text-ink-primary">{predictedInsect}</span>
                  </p>
                )}
              </div>
            </div>

            {onClose ? (
              <button
                type="button"
                onClick={onClose}
                className="p-1 rounded-lg text-ink-muted hover:text-ink-primary hover:bg-divider/10 transition-colors cursor-pointer"
                aria-label="Close"
              >
                <X size={15} />
              </button>
            ) : isIdentification ? (
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="text-[11px] text-ink-muted hover:text-ink-primary cursor-pointer"
              >
                Cancel
              </button>
            ) : null}
          </div>

          {/* Error Banner */}
          {error && (
            <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/25 flex items-center gap-2 text-rose-700 dark:text-rose-300 text-xs">
              <AlertCircle size={14} className="shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Identification Correction Input */}
          {isIdentification && (
            <div>
              <label className="block text-[11px] font-bold text-muted uppercase tracking-wider mb-1">
                Candidate Species Name <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <input
                  type="text"
                  required
                  list="known-insects-list"
                  value={userCorrection}
                  onChange={(e) => setUserCorrection(e.target.value)}
                  placeholder="e.g. Asian Tiger Mosquito or Carpenter Ant"
                  className="w-full form-input text-xs py-2 px-3 rounded-xl bg-surface text-ink-primary border border-surface-divider dark:border-white/10 focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 placeholder:text-ink-muted/50"
                />
                <datalist id="known-insects-list">
                  {knownInsects.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              </div>
            </div>
          )}

          {/* Rating Stars */}
          <div>
            <label className="block text-[11px] font-bold text-ink-muted uppercase tracking-wider mb-1">
              {isIdentification ? 'Classification Accuracy Score' : 'Your Rating'}
            </label>
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  type="button"
                  key={star}
                  onClick={() => setRating(star)}
                  onMouseEnter={() => setHoverRating(star)}
                  onMouseLeave={() => setHoverRating(0)}
                  className="p-1 text-ink-muted hover:scale-110 transition-transform focus:outline-none cursor-pointer"
                  aria-label={`${star} star`}
                >
                  <Star
                    size={18}
                    className={`${
                      (hoverRating || rating) >= star
                        ? 'text-amber-400 fill-amber-400'
                        : 'text-divider/60'
                    } transition-colors`}
                  />
                </button>
              ))}
              <span className="text-xs text-ink-muted font-bold ml-2">
                {rating === 1 ? '1/5 (Inaccurate)' : rating === 5 ? '5/5 (High Quality)' : `${rating}/5`}
              </span>
            </div>
          </div>

          {/* Morphological Observations / Comments */}
          <div>
            <label className="block text-[11px] font-bold text-ink-muted uppercase tracking-wider mb-1">
              {isIdentification ? 'Morphology & Field Notes (Optional)' : 'Your Comments & Suggestions'}
            </label>
            <textarea
              rows={2}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder={
                isIdentification
                  ? 'e.g. Distinct white leg banding, larger abdomen, observed near standing water...'
                  : 'Tell us how we can improve InsectID or report any unexpected behavior...'
              }
              className="w-full form-input text-xs py-2 px-3 rounded-xl bg-surface text-ink-primary border border-surface-divider dark:border-white/10 focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 resize-none leading-relaxed placeholder:text-ink-muted/50"
            />
          </div>

          {/* Submit Action */}
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="submit"
              disabled={submitting || (isIdentification && !userCorrection.trim())}
              className="btn-primary text-xs py-2 px-4 font-bold flex items-center gap-1.5 shadow-md active:scale-95 disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <span className="w-3.5 h-3.5 rounded-full border-2 border-white border-t-transparent animate-spin" />
                  <span>Transmitting...</span>
                </>
              ) : (
                <>
                  <Send size={13} />
                  <span>Submit Correction</span>
                </>
              )}
            </button>
          </div>
        </form>
      )}
    </div>
  )
}
