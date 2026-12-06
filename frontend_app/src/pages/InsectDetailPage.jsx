import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { 
  Bug, ShieldAlert, Activity, HeartPulse, Navigation, 
  Clock, Dna, Sparkles, Calendar, Flame, ShieldCheck, Tag, ZoomIn, Eye,
  AlertTriangle, X
} from 'lucide-react'
import axios from 'axios'
import MetadataTabs from '../components/MetadataTabs'
import { 
  DangerBadge, EmergencyCallButton, BackButton, TrustSignalBar 
} from '../components/common'

import { API_BASE } from '../config'

export default function InsectDetailPage() {
  const { name } = useParams()
  const navigate = useNavigate()
  
  const [result, setResult] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [errorType, setErrorType] = useState('missing')
  const [retryKey, setRetryKey] = useState(0)
  const [preview, setPreview] = useState(null)
  const [previewLoaded, setPreviewLoaded] = useState(false)
  const [previewFailed, setPreviewFailed] = useState(false)
  const [activeImageIdx, setActiveImageIdx] = useState(0)
  const [zoomedImage, setZoomedImage] = useState(null)
  const [recommendations, setRecommendations] = useState([])

  useEffect(() => {
    let cancelled = false

    const fetchInsectAndRecommendations = async () => {
      setLoading(true)
      setError(null)
      setResult(null)
      setPreview(null)
      setPreviewLoaded(false)
      setPreviewFailed(false)
      setRecommendations([])
      try {
        const detailRes = await axios.get(`${API_BASE}/api/insects/detail/${encodeURIComponent(name)}`)
        if (cancelled) return
        
        const data = detailRes.data.data
        setResult(data)
        
        const record = data.insect_record
        if (record) {
          window.dispatchEvent(new CustomEvent('update-ai-context', { detail: data }))
        }

        if (record?.images?.length > 0) {
          const imgStr = record.images[0]
          setPreview(imgStr.startsWith('http') ? imgStr : `${API_BASE}/images/${imgStr}`)
          setActiveImageIdx(0)
        }

        if (record) {
          axios.get(`${API_BASE}/api/insects/`).then(({ data: all }) => {
            if (cancelled) return
            const currentName = data.insect_name
            const currentRisk = data.coarse_risk_group
            const scored = (Array.isArray(all) ? all : []).filter(ins => ins.common_name !== currentName).map(ins => {
              let score = 0
              if (ins.danger_level === record.danger_level) score += 2
              if (ins.danger_level === currentRisk) score += 1
              if (ins.venom_info?.toxicity_level && ins.venom_info.toxicity_level === record.venom_info?.toxicity_level) score += 2
              const curReg = record.common_in_regions || []
              const insReg = ins.common_in_regions || []
              const sharedReg = curReg.filter(r => insReg.some(ir => (ir?.name || ir) === (r?.name || r)))
              score += sharedReg.length
              const curMed = record.associated_medicines || []
              const insMed = ins.associated_medicines || []
              const sharedMed = curMed.filter(m => insMed.some(im => (im?.name || im) === (m?.name || m)))
              score += sharedMed.length * 1.5
              return { ...ins, _score: score }
            })
            scored.sort((a, b) => b._score - a._score)
            setRecommendations(scored.slice(0, 3))
          }).catch(recommendationError => {
            // Recommendations are optional; keep the requested species profile available.
            console.warn('Could not load related species:', recommendationError)
          })
        }

      } catch (err) {
        if (cancelled) return
        console.error("Failed to load insect details:", err)
        if (err.response?.status === 404) {
          setErrorType('missing')
          setError('This species profile is not available in the directory.')
        } else {
          setErrorType('network')
          setError('We couldn’t reach the species service. Check your connection and try again.')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    fetchInsectAndRecommendations()
    return () => { cancelled = true }
  }, [name, retryKey])

  const record = result?.insect_record
  const riskGroup = result?.coarse_risk_group || record?.danger_level || 'Safe'
  const isHighRisk = ['high', 'critical'].some(k => riskGroup.toLowerCase().includes(k))
  const severityScore = record?.danger_severity_score ?? 5
  const venom = record?.venom_info
  const taxonomy = record?.taxonomy

  return (
    <div className={`mx-auto w-full max-w-6xl min-w-0 space-y-5 sm:space-y-8 ${isHighRisk ? 'pb-36 sm:pb-4' : 'pb-8 sm:pb-4'}`}>
      {/* Top Nav Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1 sm:pt-2">
        <BackButton to="/common-insects" label="Back to Directory" />
        
        <div className="flex items-center gap-2 sm:gap-3">
          {isHighRisk && (
            <EmergencyCallButton 
              phone="1122" 
              label="Rescue 1122" 
              sublabel="Immediate First Response"
              size="sm"
            />
          )}

          {record && (
            <span className="text-[11px] sm:text-xs text-muted font-mono hidden md:inline px-3 py-1 rounded-lg bg-surface border border-surface-divider dark:border-divider/10">
              Taxon ID: <span className="text-primary font-semibold">{record.id?.slice(0, 8)}</span>
            </span>
          )}
        </div>
      </div>

      {loading ? (
        <motion.div 
          initial={{ opacity: 0 }} 
          animate={{ opacity: 1 }}
          className="bg-card border border-surface-divider dark:border-divider/10 rounded-3xl p-16 flex flex-col items-center justify-center gap-4 text-primary min-h-[50vh] shadow-soft"
        >
          <div className="w-12 h-12 border-3 border-primary/20 border-t-primary rounded-full animate-spin" />
          <span className="font-medium tracking-wide text-sm sm:text-base text-muted animate-pulse">
            Loading clinical specimen record for "{name}"...
          </span>
        </motion.div>
      ) : error ? (
        <motion.div 
          initial={{ opacity: 0 }} 
          animate={{ opacity: 1 }}
          className="bg-card border border-danger/20 rounded-3xl p-12 flex flex-col items-center justify-center gap-4 text-center shadow-soft"
        >
          <div className="w-16 h-16 rounded-2xl bg-danger-bg text-danger flex items-center justify-center border border-danger/20">
            <Bug size={32} />
          </div>
          <h2 className="font-head font-bold text-xl text-main">{errorType === 'network' ? 'Species profile unavailable' : 'Record Not Found'}</h2>
          <p className="text-muted text-sm max-w-md">{error}</p>
          <div className="flex items-center gap-3 mt-2">
            <button 
              onClick={() => setRetryKey(value => value + 1)} 
              className="py-2.5 px-5 rounded-xl text-xs font-semibold bg-surface hover:bg-surface-hover border border-surface-divider dark:border-divider/15 text-main transition-colors"
            >
              {errorType === 'network' ? 'Try again' : 'Reload profile'}
            </button>
            <button 
              onClick={() => navigate('/common-insects')} 
              className="py-2.5 px-5 rounded-xl text-xs font-semibold bg-primary text-primary-foreground hover:bg-primary-hover shadow-soft transition-colors"
            >
              Explore Directory
            </button>
          </div>
        </motion.div>
      ) : result ? (
        <motion.div 
          initial={{ opacity: 0, y: 12 }} 
          animate={{ opacity: 1, y: 0 }} 
          transition={{ duration: 0.3 }}
          className="space-y-6 sm:space-y-8"
        >
          
          {/* HERO CARD — Organic Medical Profile Card */}
          <div className="bg-card border border-surface-divider dark:border-divider/10 rounded-2xl sm:rounded-3xl p-4 sm:p-7 md:p-10 shadow-soft relative overflow-hidden">
            {/* Ambient medical glow */}
            <div className={`absolute top-0 right-0 w-96 h-96 rounded-full blur-3xl pointer-events-none -translate-y-1/2 translate-x-1/3 opacity-30 ${
              isHighRisk ? 'bg-danger/20' : 'bg-primary/20'
            }`} />
            
            <div className="flex flex-col md:flex-row gap-6 sm:gap-10 items-start relative z-10">
              {/* Photo Showcase Tile */}
              <div className="w-full md:w-80 md:max-w-[36%] shrink-0 flex flex-col gap-3">
                <div 
                  onClick={() => preview && setZoomedImage(preview)}
                  className="w-full h-56 sm:h-72 md:h-80 rounded-2xl overflow-hidden bg-surface border border-surface-divider dark:border-divider/10 shadow-soft relative group cursor-pointer flex items-center justify-center"
                >
                  {preview && !previewFailed ? (
                    <>
                      {!previewLoaded && (
                        <div aria-hidden="true" className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-surface text-muted">
                          <span className="h-7 w-7 rounded-full border-2 border-primary/25 border-t-primary animate-spin" />
                          <span className="text-xs">Loading specimen photo…</span>
                        </div>
                      )}
                      <img 
                      src={preview} 
                      alt={result.insect_name} 
                      onLoad={() => setPreviewLoaded(true)}
                      onError={() => setPreviewFailed(true)}
                      className={`w-full h-full object-cover transition-all duration-500 group-hover:scale-105 ${previewLoaded ? 'opacity-100' : 'opacity-0'}`} 
                      />
                    </>
                  ) : (
                    <div className="flex flex-col items-center gap-2 text-muted">
                      <Bug size={36} className="opacity-50" />
                      <span className="text-xs">{previewFailed ? 'Photo unavailable' : 'No specimen photo'}</span>
                    </div>
                  )}
                  <span className="absolute bottom-3 left-3 bg-black/70 backdrop-blur-md px-3 py-1.5 rounded-xl text-[11px] font-medium text-white flex items-center gap-1.5 border border-white/10 shadow-sm">
                    <Eye size={13} className="text-primary-foreground" /> High-Res Specimen
                  </span>
                  <span className="absolute top-3 right-3 p-2 rounded-xl bg-black/60 text-white opacity-0 group-hover:opacity-100 transition-opacity backdrop-blur-xs">
                    <ZoomIn size={15} />
                  </span>
                </div>

                {/* Multiple Images Reel */}
                {record?.images?.length > 1 && (
                  <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
                    {record.images.map((img, idx) => {
                      const fullUrl = img.startsWith('http') ? img : `${API_BASE}/images/${img}`
                      const isActive = activeImageIdx === idx
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => { setPreview(fullUrl); setActiveImageIdx(idx); }}
                          className={`w-16 h-16 rounded-xl overflow-hidden border-2 shrink-0 transition-all ${
                            isActive 
                              ? 'border-primary shadow-soft scale-95' 
                              : 'border-surface-divider dark:border-divider/20 opacity-70 hover:opacity-100'
                          }`}
                        >
                          <img src={fullUrl} alt={`Thumbnail ${idx + 1}`} className="w-full h-full object-cover" />
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>

              {/* Title, Badges & Ecological Description */}
              <div className="flex-1 min-w-0">
                {/* Clinical Badges Row */}
                <div className="flex items-center gap-2.5 flex-wrap mb-3.5">
                  <DangerBadge level={record?.danger_level || riskGroup} size="md" />

                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-surface border border-surface-divider dark:border-divider/15 text-main">
                    <Activity size={13} className="text-primary" />
                    <span>Severity {severityScore}/10</span>
                  </span>

                  {venom?.antivenom_available && (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-700  dark:text-emerald-400 border border-emerald-500/25">
                      <ShieldCheck size={13} />
                      <span>Antivenom Stocked</span>
                    </span>
                  )}
                </div>

                {/* Specimen Common Name */}
                <h1 className="font-head font-extrabold text-[clamp(1.5rem,6vw,3rem)] md:text-5xl text-main leading-tight tracking-tight mb-1.5 [overflow-wrap:anywhere]">
                  {result.insect_name}
                </h1>

                {/* Scientific Name */}
                {record?.scientific_name && (
                  <div className="text-sm sm:text-lg text-primary italic font-serif font-medium mb-3 [overflow-wrap:anywhere]">
                    {record.scientific_name}
                  </div>
                )}

                {/* Regional & Vernacular Urdu Names */}
                {record?.regional_names?.length > 0 && (
                  <div className="flex items-center gap-2 flex-wrap mb-4">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-muted flex items-center gap-1">
                      <Sparkles size={12} className="text-amber-700 dark:text-amber-500" /> Vernacular Names:
                    </span>
                    {record.regional_names.map((rn, rIdx) => (
                      <span key={rIdx} className="px-3 py-0.5 rounded-full bg-surface border border-surface-divider dark:border-divider/10 text-xs font-medium text-main">
                        {rn}
                      </span>
                    ))}
                  </div>
                )}

                {/* Clinical / Bio Summary */}
                {record?.description && (
                  <p className="text-sm sm:text-base text-main/90 leading-relaxed max-w-3xl mb-5">
                    {record.description}
                  </p>
                )}

                {/* Keywords Cloud */}
                {record?.keywords?.length > 0 && (
                  <div className="flex items-center gap-1.5 flex-wrap pt-4 border-t border-surface-divider dark:border-divider/10">
                    <Tag size={12} className="text-muted shrink-0" />
                    {record.keywords.slice(0, 8).map((kw, kwIdx) => (
                      <span key={kwIdx} className="text-xs px-2.5 py-0.5 rounded-lg bg-surface text-muted border border-surface-divider dark:border-divider/10 font-medium">
                        #{kw}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 8-TILE QUICK METRICS BENTO GRID */}
          {record && (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
              {/* Tile 1: Habitat */}
              <div className="p-4 sm:p-5 rounded-2xl bg-card border border-surface-divider dark:border-divider/10 shadow-xs hover:border-primary/30 transition-all flex flex-col justify-between">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-muted">Habitat</span>
                  <Navigation size={15} className="text-primary" />
                </div>
                <div className="text-xs sm:text-sm font-semibold text-main leading-snug line-clamp-2">
                  {record.habitat || 'Urban, domestic or rural foliage'}
                </div>
              </div>

              {/* Tile 2: Diet */}
              <div className="p-4 sm:p-5 rounded-2xl bg-card border border-surface-divider dark:border-divider/10 shadow-xs hover:border-primary/30 transition-all flex flex-col justify-between">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-muted">Diet & Food Source</span>
                  <Bug size={15} className="text-teal-700 dark:text-teal-500" />
                </div>
                <div className="text-xs sm:text-sm font-semibold text-main leading-snug line-clamp-2">
                  {record.diet || 'Floral nectar, organic material'}
                </div>
              </div>

              {/* Tile 3: Size */}
              <div className="p-4 sm:p-5 rounded-2xl bg-card border border-surface-divider dark:border-divider/10 shadow-xs hover:border-primary/30 transition-all flex flex-col justify-between">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-muted">Average Size</span>
                  <Activity size={15} className="text-emerald-700 dark:text-emerald-500" />
                </div>
                <div className="text-xs sm:text-sm font-semibold text-main">
                  {record.size_cm ? `${record.size_cm} cm` : 'Variable dimensions'}
                </div>
              </div>

              {/* Tile 4: Lifespan */}
              <div className="p-4 sm:p-5 rounded-2xl bg-card border border-surface-divider dark:border-divider/10 shadow-xs hover:border-primary/30 transition-all flex flex-col justify-between">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-muted">Adult Lifespan</span>
                  <HeartPulse size={15} className="text-rose-700 dark:text-rose-500" />
                </div>
                <div className="text-xs sm:text-sm font-semibold text-main">
                  {record.lifespan || 'Several weeks to months'}
                </div>
              </div>

              {/* Tile 5: Seasonal Activity */}
              <div className="p-4 sm:p-5 rounded-2xl bg-card border border-surface-divider dark:border-divider/10 shadow-xs hover:border-primary/30 transition-all flex flex-col justify-between">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-muted">Peak Season</span>
                  <Calendar size={15} className="text-amber-700 dark:text-amber-500" />
                </div>
                <div className="text-xs sm:text-sm font-semibold text-main leading-snug">
                  {record.seasonal_activity || 'Summer & monsoon seasons'}
                </div>
              </div>

              {/* Tile 6: Toxicity Level */}
              <div className="p-4 sm:p-5 rounded-2xl bg-card border border-surface-divider dark:border-divider/10 shadow-xs hover:border-primary/30 transition-all flex flex-col justify-between">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-muted">Venom Toxicity</span>
                  <Flame size={15} className="text-orange-700 dark:text-orange-500" />
                </div>
                <div className="text-xs sm:text-sm font-semibold text-main">
                  {venom?.toxicity_level || 'Non-venomous / Mild'}
                </div>
              </div>

              {/* Tile 7: Antivenom Readiness */}
              <div className="p-4 sm:p-5 rounded-2xl bg-card border border-surface-divider dark:border-divider/10 shadow-xs hover:border-primary/30 transition-all flex flex-col justify-between">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-muted">Antivenom Protocol</span>
                  <ShieldAlert size={15} className="text-indigo-700 dark:text-indigo-500" />
                </div>
                <div className={`text-xs sm:text-sm font-semibold ${venom?.antivenom_available ? 'text-emerald-700 dark:text-emerald-500' : 'text-muted'}`}>
                  {venom?.antivenom_available ? 'Available in Regional Centers' : 'Symptomatic Care Only'}
                </div>
              </div>

              {/* Tile 8: System Popularity / Scans */}
              <div className="p-4 sm:p-5 rounded-2xl bg-card border border-surface-divider dark:border-divider/10 shadow-xs hover:border-primary/30 transition-all flex flex-col justify-between">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-muted">Documented Scans</span>
                  <Clock size={15} className="text-cyan-700 dark:text-cyan-500" />
                </div>
                <div className="text-xs sm:text-sm font-semibold text-main">
                  {record.scan_count || 1} Field Observations
                </div>
              </div>
            </div>
          )}

          {/* LINNAEAN TAXONOMY STRIP */}
          {taxonomy && (
            <div className="bg-card border border-surface-divider dark:border-divider/10 rounded-2xl p-5 sm:p-6 shadow-soft">
              <h3 className="text-xs font-bold text-muted uppercase tracking-wider mb-3.5 flex items-center gap-2">
                <Dna size={15} className="text-primary" />
                <span>Linnaean Biological Classification</span>
              </h3>
              <div className="flex items-center gap-2 flex-wrap text-xs">
                {[
                  { label: 'Kingdom', val: taxonomy.kingdom },
                  { label: 'Phylum', val: taxonomy.phylum },
                  { label: 'Class', val: taxonomy.class },
                  { label: 'Order', val: taxonomy.order },
                  { label: 'Family', val: taxonomy.family },
                  { label: 'Genus', val: taxonomy.genus },
                ].filter(t => t.val).map((t, idx, arr) => (
                  <div key={t.label} className="flex items-center gap-2">
                    <span className="px-3 py-1.5 rounded-xl bg-surface border border-surface-divider dark:border-divider/10 shadow-2xs">
                      <span className="text-[9px] uppercase font-bold text-muted block leading-none mb-0.5">{t.label}</span>
                      <span className="font-semibold text-main">{t.val}</span>
                    </span>
                    {idx < arr.length - 1 && <span className="text-muted/40 font-bold">›</span>}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* MEDICAL & CLINICAL METADATA TABS */}
          {record && (
            <div className="bg-card border border-surface-divider dark:border-divider/10 rounded-3xl p-5 sm:p-8 shadow-soft space-y-5">
              <div className="border-b border-surface-divider dark:border-divider/10 pb-4">
                <h2 className="font-head font-bold text-xl sm:text-2xl text-main flex items-center gap-2.5">
                  <ShieldAlert className="text-primary shrink-0" size={22} />
                  <span>Clinical Protocols & Ecological Guidance</span>
                </h2>
                <p className="text-xs sm:text-sm text-muted mt-1">
                  Validated emergency contacts, hospital first-aid guidelines, and recommended treatment protocols for {result.insect_name}.
                </p>
              </div>

              <MetadataTabs record={record} />
            </div>
          )}

          {/* TRUST SIGNAL BAR */}
          <TrustSignalBar 
            source="WHO Guidelines & National Institute of Health (NIH) Pakistan" 
            lastUpdated="Clinical Review"
          />

          {/* SIMILAR INSECTS RECOMMENDATIONS */}
          {recommendations.length > 0 && (
            <div className="space-y-4 pt-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-head font-bold text-lg sm:text-2xl text-main flex items-center gap-2.5">
                  <Bug className="text-primary shrink-0" size={20} /> 
                  <span>Related & Similar Arthropods</span>
                </h2>
                <button 
                  onClick={() => navigate('/common-insects')}
                  className="text-xs font-semibold text-primary hover:underline"
                >
                  View All Directory →
                </button>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5 sm:gap-4 lg:gap-5">
                {recommendations.map((ins, i) => {
                  const rawImg = ins.images?.[0]
                  const originalImgSrc = rawImg
                    ? (rawImg.startsWith('http')
                        ? rawImg
                        : rawImg.startsWith('/images/')
                          ? `${API_BASE}${rawImg}`
                          : rawImg.startsWith('images/')
                            ? `${API_BASE}/${rawImg}`
                            : `${API_BASE}/images/${rawImg}`)
                    : null
                  const imgSrc = originalImgSrc && rawImg && !rawImg.startsWith('http')
                    ? `${originalImgSrc}${originalImgSrc.includes('?') ? '&' : '?'}variant=card`
                    : originalImgSrc

                  return (
                    <motion.div
                      key={ins.id || i}
                      onClick={() => {
                        window.scrollTo({ top: 0, behavior: 'smooth' })
                        navigate(`/insect/${encodeURIComponent(ins.common_name)}`)
                      }}
                      whileHover={{ y: -3 }}
                      whileTap={{ scale: 0.98 }}
                      className="tactile-card min-w-0 overflow-hidden rounded-2xl bg-card hover:border-primary/40 transition-all duration-200 group flex flex-col cursor-pointer"
                    >
                      <div className="aspect-[16/10] sm:aspect-[4/3] bg-surface relative overflow-hidden flex items-center justify-center">
                        {imgSrc ? (
                          <img
                            src={imgSrc}
                            alt={ins.common_name}
                            loading="lazy"
                            className="w-full h-full object-cover transform group-hover:scale-105 transition-transform duration-500"
                            onError={(event) => {
                              event.currentTarget.style.display = 'none'
                              if (event.currentTarget.nextSibling) event.currentTarget.nextSibling.style.display = 'flex'
                            }}
                          />
                        ) : null}
                        <div className={`${imgSrc ? 'hidden' : 'flex'} w-full h-full bg-gradient-to-br from-primary/5 via-surface to-emerald-500/10 flex-col items-center justify-center gap-1 p-3 text-muted`}>
                          <Bug size={25} className="text-primary/70" aria-hidden="true" />
                          <span className="text-[9px] sm:text-[10px] font-semibold">Specimen photo unavailable</span>
                        </div>
                        <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-transparent pointer-events-none" />
                        <div className="absolute top-2 left-2 z-10">
                          <DangerBadge level={ins.danger_level} size="sm" />
                        </div>
                      </div>

                      <div className="p-2.5 sm:p-4 flex-1 flex flex-col min-w-0">
                        <h3 className="font-head font-bold text-xs sm:text-base text-main group-hover:text-primary transition-colors line-clamp-1">
                          {ins.common_name}
                        </h3>
                        <p className="mt-0.5 text-[10px] sm:text-xs text-muted italic line-clamp-1 font-serif">
                          {ins.scientific_name}
                        </p>

                        <div className="mt-auto pt-2.5 sm:pt-3 mt-2.5 sm:mt-3 border-t border-surface-divider dark:border-divider/10 space-y-1.5">
                          {ins.venom_info?.toxicity_level && (
                            <div className="flex items-center justify-between gap-2 text-[10px] sm:text-[11px]">
                              <span className="text-muted">Toxicity</span>
                              <span className="font-semibold text-main truncate">{ins.venom_info.toxicity_level}</span>
                            </div>
                          )}
                          <div className="flex items-start justify-between gap-2 text-[10px] sm:text-[11px]">
                            <span className="text-muted">Clinical Match</span>
                            <span className="text-right text-emerald-700 dark:text-emerald-500 font-bold">{ins._score.toFixed(1)} affinity pts</span>
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  )
                })}
              </div>
            </div>
          )}

        </motion.div>
      ) : null}

      {/* Sticky Mobile Emergency Action Bar for High Risk Species */}
      {isHighRisk && (
        <div className="sm:hidden fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] left-0 right-0 p-3 bg-card/95 backdrop-blur-md border-t border-surface-divider dark:border-divider/10 z-30 flex items-center justify-between gap-3 shadow-lifted">
          <div className="flex items-center gap-2 text-danger text-xs font-bold">
            <AlertTriangle size={16} />
            <span>High Risk Specimen</span>
          </div>
          <EmergencyCallButton 
            phone="1122" 
            label="Call 1122" 
            sublabel=""
            size="sm"
          />
        </div>
      )}

      {/* Fullscreen Image Zoom Modal */}
      <AnimatePresence>
        {zoomedImage && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setZoomedImage(null)}
            className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 cursor-pointer"
          >
            <div className="relative max-w-4xl max-h-[90vh] rounded-3xl overflow-hidden shadow-lifted border border-white/10">
              <img src={zoomedImage} alt="High resolution specimen" className="w-full h-full object-contain" />
              <button 
                onClick={() => setZoomedImage(null)}
                className="absolute top-4 right-4 p-2 rounded-full bg-black/60 text-white hover:bg-black/90 transition-colors"
                aria-label="Close image zoom"
              >
                <X size={18} />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
