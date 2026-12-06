import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  Bug, ShieldAlert, Clock, Sparkles, Crosshair,
  Dna, ShieldCheck, ZoomIn, Pill, Activity, AlertCircle,
  Building2, CheckCircle2, RefreshCw
} from 'lucide-react'
import { usePersistedHistory } from '../hooks/usePersistedHistory'
import MetadataTabs from '../components/MetadataTabs'
import toast from 'react-hot-toast'
import axios from 'axios'
import {
  DangerBadge, EmergencyCallButton,
  PdfDownloadButton, BackButton, TrustSignalBar, LoadingSkeleton
} from '../components/common'

import { API_BASE } from '../config'

const getFullImageUrl = (path) => {
  if (!path) return null
  if (path.startsWith('http') || path.startsWith('data:') || path.startsWith('blob:')) return path
  return `${API_BASE}${path.startsWith('/') ? '' : '/'}${path}`
}

export default function HistoryDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { history, loading: historyLoading } = usePersistedHistory()
  
  const [item, setItem] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [selectedInsectIdx, setSelectedInsectIdx] = useState(0)
  const [isGenerating, setIsGenerating] = useState(false)
  const [zoomedImage, setZoomedImage] = useState(null)

  useEffect(() => {
    let cancelled = false

    const fetchHistoryData = async () => {
      setLoading(true)
      setLoadError('')

      // Wait for the local/account history lookup before calling a record missing.
      if (historyLoading) return

      let found = history.find(h => h.id === id || h.ts?.toString() === id)
      
      // If not in local storage or missing deep result, try fetching from backend API
      if (!found || !found.result?.results) {
        try {
          const res = await axios.get(`${API_BASE}/api/identification-history/${id}/details`)
          if (res.data?.success && res.data.data) {
            found = {
              id,
              ts: Date.now(),
              result: res.data.data,
              preview: res.data.data?.image_file ? `${API_BASE}/images/${res.data.data.image_file}` : null
            }
          }
        } catch (e) {
          if (e.response?.status !== 404) {
            console.warn('Could not fetch remote history details:', e)
            if (!cancelled) setLoadError('We couldn’t connect to your saved scan. Check your connection and try again.')
          }
        }
      }

      if (cancelled) return
      if (found) {
        setItem(found)
        const primaryResult = found.result?.results?.[0] || found.result?.data?.results?.[0] || found.result?.data || found.result
        if (primaryResult?.insect_record) {
          window.dispatchEvent(new CustomEvent('update-ai-context', { detail: primaryResult }))
        }
        
      }
      setLoading(false)
    }

    fetchHistoryData()
    return () => { cancelled = true }
  }, [history, historyLoading, id, reloadKey])

  const results = item?.result?.results || item?.result?.data?.results || []
  const hasMultipleInsects = results.length > 0
  const currentInsect = hasMultipleInsects 
    ? (results[selectedInsectIdx] || results[0]) 
    : (item?.result?.data || item?.result)
  
  const record = currentInsect?.insect_record || item?.result?.insect_record || item?.result?.data?.insect_record
  const riskGroup = currentInsect?.coarse_risk_group || record?.danger_level || 'Safe'
  const venom = record?.venom_info
  const taxonomy = record?.taxonomy

  const handleSelectInsect = (idx) => {
    setSelectedInsectIdx(idx)
    const ins = results[idx]
    if (ins && ins.insect_record) {
      window.dispatchEvent(new CustomEvent('update-ai-context', { detail: ins }))
    }
  }

  const handleDownloadPDF = async () => {
    if (!currentInsect) return
    const localReportToken = item?.result?.report_token
    const savedHistoryId = item?.result?.history_id || (localReportToken ? undefined : id)
    if (!savedHistoryId && !localReportToken) {
      toast.error('This guest report has expired. Run the identification again to download a fresh report.')
      return
    }
    
    setIsGenerating(true)
    toast.loading('Preparing your report...', { id: 'pdf-toast' })
    
    try {
      const response = await axios.post(`${API_BASE}/api/reports/identification`, {
        history_id: savedHistoryId,
        report_token: savedHistoryId ? undefined : localReportToken,
        selected_index: selectedInsectIdx,
      }, { responseType: 'blob' })
      const url = URL.createObjectURL(response.data)
      const link = document.createElement('a')
      link.href = url
      link.download = `InsectID_Report_${(currentInsect.insect_name || 'Identification').replace(/[^a-z0-9_-]+/gi, '_')}.pdf`
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      toast.success('Report downloaded.', { id: 'pdf-toast' })
    } catch (error) {
      console.error("PDF Generation failed", error)
      let message = 'Could not prepare the report. Please try again.'
      if (error.response?.data instanceof Blob) {
        try {
          const body = JSON.parse(await error.response.data.text())
          if (typeof body.detail === 'string') message = body.detail
        } catch { /* Keep the user-facing fallback for non-JSON error responses. */ }
      }
      toast.error(message, { id: 'pdf-toast' })
    } finally {
      setIsGenerating(false)
    }
  }

  const annotatedUrl = item?.result?.annotated_image_url || item?.result?.data?.annotated_image_url
    ? getFullImageUrl(item.result.annotated_image_url || item.result.data.annotated_image_url) 
    : null
  const displayImage = annotatedUrl || item?.preview

  return (
    <div className="max-w-6xl mx-auto space-y-6 sm:space-y-8 pb-24 px-3 sm:px-6">
      
      {/* ── 1. Top Navigation & Action Header ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-surface-divider dark:border-divider/10 pb-4">
        <BackButton to="/history" label="Back to Scan History" />

        {!loading && item && (
          <div className="flex items-center gap-2.5 flex-wrap self-end sm:self-auto">
            <EmergencyCallButton phone="1122" label="Rescue 1122" size="md" />
            <PdfDownloadButton onGenerate={handleDownloadPDF} isGenerating={isGenerating} size="md" />
          </div>
        )}
      </div>

      {loading ? (
        <div className="space-y-6">
          <LoadingSkeleton variant="hero" />
          <LoadingSkeleton variant="tile" count={4} />
        </div>
      ) : loadError ? (
        <div className="rounded-2xl border border-amber-500/25 bg-amber-500/[0.06] p-6 sm:p-8 text-center shadow-tactile-card dark:shadow-tactile-card-dark" role="alert">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-400">
            <AlertCircle size={27} aria-hidden="true" />
          </div>
          <h2 className="mt-4 font-head text-xl font-extrabold text-main">Couldn’t load this scan</h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted">{loadError}</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <button onClick={() => setReloadKey(value => value + 1)} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary-600 px-5 text-sm font-bold text-white shadow-soft hover:bg-primary-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500">
              <RefreshCw size={15} aria-hidden="true" /> Try again
            </button>
            <button onClick={() => navigate('/history')} className="min-h-11 rounded-xl border border-surface-divider dark:border-divider/15 bg-card px-5 text-sm font-bold text-main hover:bg-surface">Back to history</button>
          </div>
        </div>
      ) : !item ? (
        <div className="p-12 text-center bg-card rounded-2xl border border-surface-divider dark:border-divider/10 text-muted space-y-3">
          <div className="w-16 h-16 rounded-2xl bg-rose-500/10 text-rose-700 dark:text-rose-500 flex items-center justify-center mx-auto">
            <AlertCircle size={32} />
          </div>
          <h2 className="font-head font-bold text-xl text-main">Scan Record Not Found</h2>
          <p className="text-xs sm:text-sm max-w-sm mx-auto">This diagnostic record may have been cleared from local browser memory or removed.</p>
          <button onClick={() => navigate('/history')} className="btn-primary text-xs px-5 py-2 mt-2">
            Return to History
          </button>
        </div>
      ) : (
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="space-y-6 sm:space-y-8">
          
          {/* ── Multi-Insect Selector Bar (if multiple detected) ── */}
          {results.length > 1 && (
            <div className="p-4 rounded-2xl bg-card border border-surface-divider dark:border-divider/10 shadow-soft">
              <div className="flex items-center gap-2 mb-2 text-xs font-bold uppercase tracking-wider text-muted">
                <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
                Detected Specimens in this Scan ({results.length}):
              </div>
              <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
                {results.map((ins, idx) => {
                  const isSelected = selectedInsectIdx === idx
                  return (
                    <button
                      key={idx}
                      onClick={() => handleSelectInsect(idx)}
                      className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-all shrink-0 cursor-pointer ${
                        isSelected 
                          ? 'bg-emerald-500 text-white border-emerald-500 shadow-glow-safe font-extrabold'
                          : 'bg-surface border-surface-divider dark:border-divider/10 text-muted hover:border-primary-400/30'
                      }`}
                    >
                      <span>#{idx + 1} {ins.insect_name}</span>
                      <span className="opacity-80">({Math.round(ins.confidence || 0)}%)</span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* ── 2. Diagnostic Hero Card (Aurora Subtle Accent) ── */}
          <div className="p-5 sm:p-8 md:p-10 rounded-3xl bg-card border border-surface-divider dark:border-divider/10 shadow-soft relative overflow-hidden flex flex-col md:flex-row gap-6 md:gap-10 items-start">
            
            {/* Subtle Aurora Ambient Glow */}
            <div className="absolute top-0 right-0 w-96 h-96 bg-primary-500/10 rounded-full blur-[100px] pointer-events-none -translate-y-1/3 translate-x-1/3" />

            {/* Specimen Photo with Lightbox */}
            {displayImage ? (
              <div 
                onClick={() => setZoomedImage(displayImage)}
                className="relative w-full md:w-80 aspect-[4/3] sm:aspect-square shrink-0 rounded-2xl overflow-hidden border border-surface-divider dark:border-divider/15 shadow-soft cursor-pointer group bg-black/20"
                title="Click to view high-resolution photo"
              >
                <img 
                  src={displayImage} 
                  alt={currentInsect?.insect_name} 
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105" 
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent pointer-events-none" />

                <div className="absolute top-3 left-3 bg-black/70 backdrop-blur-md px-2.5 py-1 rounded-lg text-[10px] font-bold text-white flex items-center gap-1.5 shadow-md border border-white/10">
                  <Clock size={11} className="text-primary-400" />
                  {item.ts ? new Date(item.ts).toLocaleDateString() : 'Recent Scan'}
                </div>

                {annotatedUrl && (
                  <span className="absolute bottom-3 left-3 px-2.5 py-1 rounded-lg text-[10px] font-bold bg-cyan-950/80 text-cyan-700 dark:text-cyan-300 backdrop-blur-sm border border-cyan-400/40">
                    🎯 Multi-Object Detection
                  </span>
                )}

                <span className="absolute top-3 right-3 p-1.5 rounded-lg bg-black/60 text-white opacity-0 group-hover:opacity-100 transition-opacity">
                  <ZoomIn size={14} />
                </span>
              </div>
            ) : (
              <div className="w-full md:w-80 aspect-square bg-surface rounded-2xl border border-surface-divider dark:border-divider/10 flex flex-col items-center justify-center text-muted shrink-0">
                <Bug size={48} className="opacity-40" />
                <span className="text-xs font-semibold mt-2">No photo available</span>
              </div>
            )}

            {/* Diagnostic Details & Monograph */}
            <div className="flex-1 min-w-0 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <DangerBadge level={riskGroup} size="md" />

                {currentInsect?.confidence && (
                  <span className="px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/10 text-emerald-700  dark:text-emerald-400 border border-emerald-500/20">
                    {Math.round(currentInsect.confidence)}% Match Confidence
                  </span>
                )}

                {venom?.antivenom_available && (
                  <span className="px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/10 text-emerald-700  dark:text-emerald-400 border border-emerald-500/20 flex items-center gap-1">
                    <ShieldCheck size={13} /> Antivenom Available in Pakistan
                  </span>
                )}
              </div>

              <div>
                <h1 className="font-head font-extrabold text-2xl sm:text-4xl text-main leading-tight">
                  {currentInsect?.insect_name}
                </h1>
                
                {currentInsect?.scientific_name && (
                  <div className="text-sm sm:text-base text-primary-400 font-semibold italic mt-0.5">
                    {currentInsect.scientific_name}
                  </div>
                )}
              </div>

              {/* Regional Urdu Vernacular Names */}
              {record?.regional_names?.length > 0 && (
                <div className="flex items-center gap-1.5 flex-wrap pt-1">
                  <span className="text-xs font-bold uppercase tracking-wider text-muted flex items-center gap-1">
                    <Sparkles size={13} className="text-amber-700 dark:text-amber-400" /> Vernacular:
                  </span>
                  {record.regional_names.map((rn, rIdx) => (
                    <span 
                      key={rIdx} 
                      className="px-2.5 py-0.5 rounded-lg bg-surface border border-surface-divider dark:border-divider/15 text-xs font-bold text-amber-700  dark:text-amber-300 font-urdu"
                    >
                      {rn}
                    </span>
                  ))}
                </div>
              )}

              {record?.description && (
                <p className="text-xs sm:text-sm text-muted leading-relaxed max-w-2xl pt-1">
                  {record.description}
                </p>
              )}
            </div>
          </div>

          {/* ── 3. Trust Signal Bar ── */}
          <TrustSignalBar />

          {/* ── 4. Clinical Triage Bento Grid (Core Medical Value) ── */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            
            {/* Tile 1: Symptoms & Clinical Reactions */}
            <div className="p-4 sm:p-5 rounded-2xl bg-card border border-surface-divider dark:border-divider/10 shadow-soft flex flex-col justify-between space-y-3">
              <div className="flex items-center justify-between border-b border-surface-divider dark:border-divider/10 pb-2">
                <span className="text-xs font-bold uppercase tracking-wider text-muted">Bite & Sting Symptoms</span>
                <Activity size={16} className="text-rose-700 dark:text-rose-500" />
              </div>
              <div className="text-xs text-main space-y-1.5">
                <p className="font-semibold text-rose-700  dark:text-rose-400">
                  {venom?.toxicity_level ? `Toxicity: ${venom.toxicity_level}` : 'Mild reaction'}
                </p>
                <p className="text-muted leading-snug">
                  {venom?.symptoms || 'Local irritation, minor redness, mild localized swelling around puncture.'}
                </p>
              </div>
              <p className="text-[10px] text-muted pt-2 border-t border-surface-divider dark:border-divider/10">
                Onset: Immediate (0-15 minutes)
              </p>
            </div>

            {/* Tile 2: Immediate First-Aid Steps */}
            <div className="p-4 sm:p-5 rounded-2xl bg-card border border-surface-divider dark:border-divider/10 shadow-soft flex flex-col justify-between space-y-3">
              <div className="flex items-center justify-between border-b border-surface-divider dark:border-divider/10 pb-2">
                <span className="text-xs font-bold uppercase tracking-wider text-muted">Immediate First Aid</span>
                <ShieldCheck size={16} className="text-emerald-700 dark:text-emerald-500" />
              </div>
              <div className="text-xs text-main space-y-1.5">
                <p className="font-semibold text-emerald-700  dark:text-emerald-400">1. Wash area thoroughly</p>
                <p className="text-muted leading-snug">
                  2. Apply cold compress (15m on/off).<br />
                  3. Elevate affected limb.<br />
                  <strong className="text-rose-700 dark:text-rose-500">Do NOT cut or apply tourniquet.</strong>
                </p>
              </div>
              <p className="text-[10px] text-muted pt-2 border-t border-surface-divider dark:border-divider/10">
                Action: Standard medical protocol
              </p>
            </div>

            {/* Tile 3: Antivenom & Nearest Hospital */}
            <div className="p-4 sm:p-5 rounded-2xl bg-card border border-surface-divider dark:border-divider/10 shadow-soft flex flex-col justify-between space-y-3">
              <div className="flex items-center justify-between border-b border-surface-divider dark:border-divider/10 pb-2">
                <span className="text-xs font-bold uppercase tracking-wider text-muted">Antivenom Protocol</span>
                <Building2 size={16} className="text-indigo-700 dark:text-indigo-400" />
              </div>
              <div className="text-xs text-main space-y-1.5">
                <p className="font-semibold text-main">
                  {venom?.antivenom_available ? 'Antivenom Stocked' : 'Symptomatic Relief'}
                </p>
                <p className="text-muted leading-snug">
                  Emergency Medical Dispatch available 24/7 across Pakistan via Rescue 1122.
                </p>
              </div>
              <p className="text-[10px] text-emerald-700 dark:text-emerald-500 font-bold pt-2 border-t border-surface-divider dark:border-divider/10 flex items-center gap-1">
                <span>🏥 Call 1122 for ambulance dispatch</span>
              </p>
            </div>

            {/* Tile 4: Verified Local Medications */}
            <div className="p-4 sm:p-5 rounded-2xl bg-card border border-surface-divider dark:border-divider/10 shadow-soft flex flex-col justify-between space-y-3">
              <div className="flex items-center justify-between border-b border-surface-divider dark:border-divider/10 pb-2">
                <span className="text-xs font-bold uppercase tracking-wider text-muted">Verified Treatments</span>
                <Pill size={16} className="text-amber-700 dark:text-amber-500" />
              </div>
              <div className="text-xs text-main space-y-1.5">
                <p className="font-semibold text-main">OTC Relief Support</p>
                <p className="text-muted leading-snug">
                  Topical Hydrocortisone 1%, Oral Antihistamine (Cetirizine), Paracetamol for pain.
                </p>
              </div>
              <p className="text-[10px] text-muted pt-2 border-t border-surface-divider dark:border-divider/10">
                Consult a physician if systemic dizziness occurs.
              </p>
            </div>
          </div>

          {/* ── 5. Visual Crop Verification Proof ── */}
          {(currentInsect?.crop_image_url || currentInsect?.ref_crop_image_url) && (
            <div className="p-5 sm:p-6 rounded-2xl bg-card border border-surface-divider dark:border-divider/10 shadow-soft">
              <div className="flex items-center justify-between mb-3 border-b border-surface-divider dark:border-divider/10 pb-2.5">
                <span className="text-xs font-bold uppercase tracking-wider text-muted flex items-center gap-1.5">
                  <Sparkles size={14} className="text-primary-400" /> Visual Verification Proof
                </span>
                <span className="text-xs text-muted font-bold">
                  Vector Match: {Math.round(currentInsect.confidence || 0)}%
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:gap-4">
                {currentInsect?.crop_image_url && (
                  <div 
                    onClick={() => setZoomedImage(getFullImageUrl(currentInsect.crop_image_url))}
                    className="p-3 rounded-xl bg-surface border border-surface-divider dark:border-divider/10 text-center shadow-soft cursor-pointer group"
                  >
                    <span className="text-[10px] sm:text-xs uppercase font-bold text-muted block mb-1.5 flex items-center justify-center gap-1">
                      <Crosshair size={12} className="text-primary-400" /> Detected Crop
                    </span>
                    <div className="w-full aspect-square max-h-48 rounded-lg overflow-hidden bg-black/20 border border-surface-divider dark:border-divider/10 relative">
                      <img 
                        src={getFullImageUrl(currentInsect.crop_image_url)} 
                        alt="Query Crop" 
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    </div>
                  </div>
                )}
                {currentInsect?.ref_crop_image_url && (
                  <div 
                    onClick={() => setZoomedImage(getFullImageUrl(currentInsect.ref_crop_image_url))}
                    className="p-3 rounded-xl bg-surface border border-surface-divider dark:border-divider/10 text-center shadow-soft cursor-pointer group"
                  >
                    <span className="text-[10px] sm:text-xs uppercase font-bold text-muted block mb-1.5 flex items-center justify-center gap-1">
                      <CheckCircle2 size={12} className="text-emerald-700 dark:text-emerald-500" /> Reference Specimen
                    </span>
                    <div className="w-full aspect-square max-h-48 rounded-lg overflow-hidden bg-black/20 border border-surface-divider dark:border-divider/10 relative">
                      <img 
                        src={getFullImageUrl(currentInsect.ref_crop_image_url)} 
                        alt="Reference Specimen" 
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ── 6. Linnaean Taxonomy Breadcrumb ── */}
          {taxonomy && (
            <div className="p-4 sm:p-5 rounded-2xl bg-card border border-surface-divider dark:border-divider/10 shadow-soft">
              <h3 className="text-xs font-bold text-muted uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
                <Dna size={15} className="text-primary-400" />
                Linnaean Biological Classification
              </h3>
              <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap text-xs font-semibold">
                {[
                  { label: 'Order', val: taxonomy.order },
                  { label: 'Family', val: taxonomy.family },
                  { label: 'Genus', val: taxonomy.genus },
                ].filter(t => t.val).map((t, idx, arr) => (
                  <div key={t.label} className="flex items-center gap-1.5">
                    <span className="px-2.5 py-1 rounded-lg bg-surface border border-surface-divider dark:border-divider/10 text-main">
                      <span className="text-[9px] uppercase text-muted block font-bold">{t.label}</span>
                      <span>{t.val}</span>
                    </span>
                    {idx < arr.length - 1 && <span className="text-muted opacity-40">›</span>}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ── 7. Deep Clinical Guidelines & Regional Distribution ── */}
          {record && (
            <div className="p-5 sm:p-8 rounded-2xl bg-card border border-surface-divider dark:border-divider/10 shadow-soft space-y-4">
              <div className="border-b border-surface-divider dark:border-divider/10 pb-3">
                <h2 className="font-head font-extrabold text-base sm:text-xl text-main flex items-center gap-2">
                  <ShieldAlert className="text-primary-400 shrink-0" size={20} /> 
                  Comprehensive Clinical Protocol & Habitat Data
                </h2>
                <p className="text-xs text-muted mt-0.5">
                  Detailed first-aid counter-indications, verified local medicine dosages, and regional hospital registry.
                </p>
              </div>
              <MetadataTabs record={record} />
            </div>
          )}

        </motion.div>
      )}

      {/* ── Lightbox Zoom Modal ── */}
      {zoomedImage && (
        <div 
          onClick={() => setZoomedImage(null)}
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 cursor-pointer animate-fade-in"
          role="dialog"
          aria-modal="true"
        >
          <div className="relative max-w-4xl max-h-[90vh] rounded-2xl overflow-hidden shadow-2xl border border-surface-divider dark:border-divider/20">
            <img src={zoomedImage} alt="Zoomed specimen" className="w-full h-full object-contain" />
          </div>
        </div>
      )}

      {/* ── Floating Sticky Mobile Emergency Bar (Visible on mobile screens) ── */}
      {!loading && item && (
        <div className="fixed bottom-0 left-0 right-0 z-40 sm:hidden bg-card/95 backdrop-blur-xl border-t border-surface-divider dark:border-divider/15 p-3 flex items-center gap-2 shadow-2xl">
          <div className="flex-1">
            <EmergencyCallButton phone="1122" label="Call 1122" size="sm" className="w-full" />
          </div>
          <div className="flex-1">
            <PdfDownloadButton onGenerate={handleDownloadPDF} isGenerating={isGenerating} size="sm" label="PDF Report" className="w-full" />
          </div>
        </div>
      )}

    </div>
  )
}
