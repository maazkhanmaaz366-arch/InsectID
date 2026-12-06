import { useCallback, useState, useRef } from 'react'
import { useDropzone } from 'react-dropzone'
import { motion, AnimatePresence } from 'framer-motion'
import toast from 'react-hot-toast'
import axios from 'axios'
import {
  Upload, X, FileImage, Scan, AlertTriangle, Bug,
  CheckCircle2, Camera,
  Download, RefreshCw, Layers, Check, HeartPulse,
  ShieldAlert, Sparkles, Crosshair, ZoomIn,
  MapPin, Phone, Building2, Dna, Bot, ArrowRight,
  Mic
} from 'lucide-react'
import { usePersistedHistory } from '../hooks/usePersistedHistory'
import { useAuth } from '../contexts/AuthContext'
import { useLocationContext } from '../contexts/LocationContext'
import MetadataTabs from '../components/MetadataTabs'
import DangerBadge from '../components/common/DangerBadge'
import WebcamCaptureModal from '../components/WebcamCaptureModal'
import FeedbackCard from '../components/common/FeedbackCard'

import { API_BASE } from '../config'
import { CONFIDENCE_TIERS, getThreatMeta } from '../constants/riskLevels'

const USER_STEPS = [
  'Checking image clarity...',
  'Locating insect in photo...',
  'Comparing visual features...',
  'Loading safety & regional guidance...',
]

// Curated Instant Test Samples (User Provided Specimen Suite)
const SAMPLE_SPECIMENS = [
  {
    name: 'Yellow Fever Mosquito',
    sub: 'Aedes aegypti',
    threat: 'VECTOR',
    badge: '🔬 Disease Vector',
    pillColor: 'hover:border-pink-500/60 hover:bg-pink-500/10 text-pink-700 dark:text-pink-400',
    path: '/samples/aedes_aegypti.jpg',
  },
  {
    name: 'Sydney Funnel-Web',
    sub: 'Atrax robustus',
    threat: 'CRITICAL',
    badge: '🚨 Critical Threat',
    pillColor: 'hover:border-red-500/60 hover:bg-red-500/10 text-red-700  dark:text-red-400',
    path: '/samples/atrax_robustus.jpg',
  },
  {
    name: 'Southern Black Widow',
    sub: 'Latrodectus mactans',
    threat: 'CRITICAL',
    badge: '🚨 Critical Threat',
    pillColor: 'hover:border-red-500/60 hover:bg-red-500/10 text-red-700  dark:text-red-400',
    path: '/samples/black_widow.jpg',
  },
  {
    name: 'Red Wood Ant (Multi-Specimen)',
    sub: 'Formica rufa',
    threat: 'LOW',
    badge: '🟢 Spaced Colony',
    pillColor: 'hover:border-emerald-500/60 hover:bg-emerald-500/10 text-emerald-700  dark:text-emerald-400',
    path: '/samples/formica_rufa.jpg',
  },
]

const getFullImageUrl = (path) => {
  if (!path) return null
  if (path.startsWith('http') || path.startsWith('data:') || path.startsWith('blob:')) return path
  return `${API_BASE}${path.startsWith('/') ? '' : '/'}${path}`
}

const getBase64Thumbnail = (file, maxWidth = 640, maxHeight = 480) => {
  return new Promise((resolve) => {
    const reader = new FileReader()
    reader.onload = (e) => {
      const img = new Image()
      img.onload = () => {
        const canvas = document.createElement('canvas')
        let width = img.width
        let height = img.height
        if (width > height) {
          if (width > maxWidth) {
            height = Math.round((height * maxWidth) / width)
            width = maxWidth
          }
        } else {
          if (height > maxHeight) {
            width = Math.round((width * maxHeight) / height)
            height = maxHeight
          }
        }
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        ctx.drawImage(img, 0, 0, width, height)
        resolve(canvas.toDataURL('image/jpeg', 0.85))
      }
      img.src = e.target.result
    }
    reader.readAsDataURL(file)
  })
}

const resizeImageForUpload = (file, maxDim = 1600) => {
  return new Promise((resolve) => {
    const reader = new FileReader()
    reader.onload = (e) => {
      const img = new Image()
      img.onload = () => {
        const canvas = document.createElement('canvas')
        let width = img.width
        let height = img.height
        if (width > height) {
          if (width > maxDim) {
            height = Math.round((height * maxDim) / width)
            width = maxDim
          }
        } else {
          if (height > maxDim) {
            width = Math.round((width * maxDim) / height)
            height = maxDim
          }
        }
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        ctx.drawImage(img, 0, 0, width, height)
        canvas.toBlob((blob) => {
          const resizedFile = new File([blob], file.name || 'insect.jpg', {
            type: 'image/jpeg',
            lastModified: Date.now()
          })
          resolve(resizedFile)
        }, 'image/jpeg', 0.92)
      }
      img.src = e.target.result
    }
    reader.readAsDataURL(file)
  })
}

export default function IdentifyPage() {
  const { addEntry } = usePersistedHistory()
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState(null)
  const [loading, setLoading] = useState(false)
  const [step, setStep] = useState(0)
  const [pipelineData, setPipelineData] = useState(null)
  const [isDemoSample, setIsDemoSample] = useState(false)
  const [selectedInsectIdx, setSelectedInsectIdx] = useState(0)
  const [viewTab, setViewTab] = useState('proof') // 'proof' | 'detected' | 'original'
  const [error, setError] = useState(null)
  const [zoomedImage, setZoomedImage] = useState(null) // Zoom modal
  
  const { token } = useAuth()
  const { userCoords, currentRegion } = useLocationContext()
  const [isWebcamOpen, setIsWebcamOpen] = useState(false)
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false)

  // Voice Symptom Dictation (Pillar 1.4)
  const [symptomNote, setSymptomNote] = useState('')
  const [isListeningVoice, setIsListeningVoice] = useState(false)
  const recognitionRef = useRef(null)

  const toggleVoiceRecording = () => {
    const SpeechRec = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null
    if (!SpeechRec) {
      toast.error('Voice dictation is not supported on this browser. You can type notes directly.')
      return
    }

    if (isListeningVoice) {
      if (recognitionRef.current) {
        try { recognitionRef.current.stop() } catch { /* ignore */ }
      }
      setIsListeningVoice(false)
      return
    }

    try {
      const recognition = new SpeechRec()
      recognition.continuous = true
      recognition.interimResults = true
      recognition.lang = 'en-US'

      recognition.onstart = () => {
        setIsListeningVoice(true)
        toast('Listening for symptom memo...', { icon: '🎙️' })
      }

      recognition.onresult = (event) => {
        let transcript = ''
        for (let i = event.resultIndex; i < event.results.length; i++) {
          transcript += event.results[i][0].transcript
        }
        if (transcript.trim()) {
          setSymptomNote(prev => (prev ? prev + ' ' : '') + transcript.trim())
        }
      }

      recognition.onerror = (e) => {
        console.warn('Speech recognition error:', e.error)
        setIsListeningVoice(false)
      }

      recognition.onend = () => {
        setIsListeningVoice(false)
      }

      recognitionRef.current = recognition
      recognition.start()
    } catch (err) {
      console.error(err)
      setIsListeningVoice(false)
      toast.error('Could not access microphone for voice dictation.')
    }
  }

  const onDrop = useCallback((accepted) => {
    if (!accepted.length) return
    setIsDemoSample(false)
    const f = accepted[0]
    setFile(f)
    setPreview(URL.createObjectURL(f))
    setPipelineData(null)
    setError(null)
    setSelectedInsectIdx(0)
  }, [])

  const handleLoadSample = async (sample) => {
    try {
      const response = await fetch(sample.path)
      if (!response.ok) throw new Error('Sample file not found')
      const blob = await response.blob()
      const sampleFile = new File([blob], `${sample.name.toLowerCase().replace(/\s+/g, '_')}.jpg`, {
        type: 'image/jpeg',
      })
      onDrop([sampleFile])
      setIsDemoSample(true)
      toast.success(`Loaded demo specimen: ${sample.name}`)
    } catch (err) {
      console.error('Failed to load sample', err)
      toast.error('Could not load sample image.')
    }
  }

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: { 'image/jpeg': ['.jpg', '.jpeg'], 'image/png': ['.png'], 'image/webp': ['.webp'] },
    maxSize: 15 * 1024 * 1024,
    multiple: false,
    onDropRejected: () => toast.error('Invalid file. Use JPG/PNG/WebP under 15 MB.'),
  })

  const clear = () => { 
    setIsDemoSample(false)
    setFile(null)
    setPreview(null)
    setPipelineData(null)
    setError(null)
    setSelectedInsectIdx(0)
    setSymptomNote('')
    if (recognitionRef.current) {
      try { recognitionRef.current.stop() } catch { /* ignore */ }
    }
    setIsListeningVoice(false)
  }

  const analyze = async () => {
    if (!file) return
    setLoading(true)
    setPipelineData(null)
    setError(null)
    setStep(0)
    setSelectedInsectIdx(0)

    let s = 0
    const iv = setInterval(() => { 
      s = Math.min(s + 1, USER_STEPS.length - 1)
      setStep(s) 
    }, 750)

    try {
      let fileToUpload = file
      try {
        fileToUpload = await resizeImageForUpload(file)
      } catch (resizeErr) {
        console.error('Resize error:', resizeErr)
      }

      const form = new FormData()
      form.append('file', fileToUpload)
      if (isDemoSample) form.append('is_demo', 'true')
      if (userCoords?.latitude != null && userCoords?.longitude != null) {
        form.append('user_lat', userCoords.latitude)
        form.append('user_lng', userCoords.longitude)
      }

      const headers = { 'Content-Type': 'multipart/form-data' }
      if (token) {
        headers['Authorization'] = `Bearer ${token}`
      }

      const { data } = await axios.post(`${API_BASE}/api/insects/identify`, form, {
        headers,
        timeout: 120000,
      })
      clearInterval(iv)

      if (data.success && data.data) {
        const fullData = {
          ...data.data,
          history_id: data.history_id,
          image_file: data.image_file,
          report_token: data.report_token,
        }
        setPipelineData(fullData)
        setSelectedInsectIdx(0)

        const firstInsect = fullData.results?.[0]
        if (firstInsect && firstInsect.insect_record) {
          window.dispatchEvent(new CustomEvent('update-ai-context', { 
            detail: { ...firstInsect, symptomNote: symptomNote || '' } 
          }))
        }

        toast.success(isDemoSample ? 'Demo identification complete. This scan won’t be saved to history.' : 'Insect identification complete!')

        let storedPreview = preview
        try {
          storedPreview = await getBase64Thumbnail(file)
        } catch (e) {
          console.error('Thumbnail generation failed', e)
        }

        if (!isDemoSample) {
          addEntry({
            id: data.history_id || Date.now().toString(),
            preview: fullData.annotated_image_url ? getFullImageUrl(fullData.annotated_image_url) : storedPreview,
            result: fullData,
            symptomNote: symptomNote || undefined,
            ts: Date.now()
          })
        }
      } else {
        setError(data)
        toast.error(data.message || 'Identification inconclusive.')
      }
    } catch (err) {
      clearInterval(iv)
      const status = err.response?.status
      const detail = err.response?.data?.detail
      const msg = status >= 500
        ? 'The identification service is temporarily unavailable. Please try again shortly.'
        : typeof detail === 'string'
          ? detail
          : status === 422
            ? 'Please check the selected image and try again.'
            : 'We couldn’t reach the identification service. Please check your connection and try again.'
      setError({ status: 'error', message: msg })
      toast.error('Identification failed: ' + msg)
    } finally { 
      setLoading(false)
      setStep(0) 
    }
  }

  const results = pipelineData?.results || []
  const currentInsect = results[selectedInsectIdx] || results[0] || null

  const handleSelectInsect = (idx) => {
    setSelectedInsectIdx(idx)
    const ins = results[idx]
    if (ins && ins.insect_record) {
      window.dispatchEvent(new CustomEvent('update-ai-context', { detail: ins }))
    }
  }

  const handleDownloadPDF = async () => {
    if (!currentInsect || (!pipelineData?.history_id && !pipelineData?.report_token)) return
    setIsGeneratingPdf(true)
    toast.loading('Preparing your report...', { id: 'pdf-toast' })
    try {
      const response = await axios.post(`${API_BASE}/api/reports/identification`, {
        history_id: pipelineData.history_id || undefined,
        report_token: pipelineData.history_id ? undefined : pipelineData.report_token,
        selected_index: selectedInsectIdx,
      }, { responseType: 'blob', headers: token ? { Authorization: `Bearer ${token}` } : {} })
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
      console.error('PDF error', error)
      let message = 'Could not prepare the report. Please try again.'
      if (error.response?.data instanceof Blob) {
        try {
          const body = JSON.parse(await error.response.data.text())
          if (typeof body.detail === 'string') message = body.detail
        } catch { /* Keep the user-facing fallback for non-JSON error responses. */ }
      }
      toast.error(message, { id: 'pdf-toast' })
    } finally {
      setIsGeneratingPdf(false)
    }
  }

  const insectDangerRaw = currentInsect?.insect_record?.danger_level || currentInsect?.danger_level || currentInsect?.threat_level || 'LOW'
  const normalizedThreatKey = (() => {
    const raw = String(insectDangerRaw).toUpperCase()
    if (raw.includes('CRITICAL')) return 'CRITICAL'
    if (raw.includes('HIGH')) return 'HIGH'
    if (raw.includes('MEDIUM') || raw.includes('MODERATE')) return 'MODERATE'
    if (raw.includes('VECTOR') || raw.includes('DISEASE')) return 'VECTOR'
    if (raw.includes('LOW') || raw.includes('SAFE')) return 'LOW'
    return 'UNKNOWN'
  })()
  const threatMeta = getThreatMeta(normalizedThreatKey)
  const tierMeta = CONFIDENCE_TIERS[currentInsect?.confidence_tier || 'Low'] || CONFIDENCE_TIERS.Low
  const record = currentInsect?.insect_record
  const isHighHazard = normalizedThreatKey === 'CRITICAL' || normalizedThreatKey === 'HIGH' || normalizedThreatKey === 'VECTOR'

  const emergencyNumber = (currentRegion?.emergency_contacts && currentRegion.emergency_contacts.length > 0)
    ? currentRegion.emergency_contacts[0].number
    : '1122'
  const hospitalPhone = (currentRegion?.nearest_hospitals && currentRegion.nearest_hospitals.length > 0)
    ? currentRegion.nearest_hospitals[0].phone
    : null

  return (
    <div className="max-w-7xl mx-auto space-y-4 sm:space-y-6 md:space-y-8 pb-12 sm:pb-16 px-3 sm:px-6">
      
      {/* Mobile-Adaptive Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-surface-divider dark:border-divider/10 pb-3 sm:pb-4">
        <div>
          <h1 className="font-head font-extrabold text-xl sm:text-2xl md:text-3xl text-main tracking-tight leading-snug">
            Insect Identification
          </h1>
          <p className="text-xs sm:text-sm text-muted mt-0.5">
            Identify insects, verify database matches, and review clinical safety steps.
          </p>
        </div>

        {pipelineData && (
          <div className="flex items-center gap-2 self-start sm:self-auto">
            <button
              onClick={clear}
              className="btn-outline text-[11px] sm:text-xs px-3 sm:px-4 py-1.5 sm:py-2"
            >
              <RefreshCw size={13} /> New Scan
            </button>
            <button
              onClick={handleDownloadPDF}
              disabled={isGeneratingPdf}
              className="btn-primary text-[11px] sm:text-xs px-3 sm:px-4 py-1.5 sm:py-2"
            >
              {isGeneratingPdf ? <span className="spinner w-3.5 h-3.5 border-2" /> : <Download size={13} />}
              Report (PDF)
            </button>
          </div>
        )}
      </div>

      {/* Upload Box — Compact Mobile-First Tile Design */}
      {!preview && (
        <div className="max-w-xl mx-auto">
          <div className="rounded-2xl sm:rounded-3xl border border-surface-divider dark:border-divider/15 bg-grad-card p-5 sm:p-7 text-center shadow-lg relative overflow-hidden">
            <div className="absolute top-0 left-0 right-0 h-[3px] bg-gradient-to-r from-primary-400 via-indigo-500 to-emerald-400" />
            
            <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl flex items-center justify-center mx-auto mb-2.5 text-primary-400 bg-primary-400/10 border border-primary-400/20 shadow-sm">
              <Bug size={24} className="sm:hidden" />
              <Bug size={28} className="hidden sm:block" />
            </div>
            
            <h3 className="font-head font-bold text-lg sm:text-xl text-main mb-1">Select or Capture Insects</h3>
            <p className="text-[11px] sm:text-xs text-muted max-w-md mx-auto mb-3.5">
              Take a photo or upload from gallery. Supports single or multiple insects in a single frame when separated with visible distance.
            </p>

            {/* Quality Guidance Checklist */}
            <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-4 text-[10px] sm:text-[11px] text-muted mb-4 py-1.5 px-3 rounded-xl bg-deep/50 border border-surface-divider dark:border-divider/10 max-w-lg mx-auto">
              <span className="flex items-center gap-1 font-medium"><CheckCircle2 size={12} className="text-emerald-700  dark:text-emerald-400 shrink-0" /> Well-lit shot</span>
              <span className="flex items-center gap-1 font-medium"><CheckCircle2 size={12} className="text-emerald-700  dark:text-emerald-400 shrink-0" /> Macro / clear focus</span>
              <span className="flex items-center gap-1 font-medium"><CheckCircle2 size={12} className="text-emerald-700  dark:text-emerald-400 shrink-0" /> Multi-insect capable (separated with distance)</span>
            </div>
            
            {/* Dropzone Tile (Tactile Specimen Tray) */}
            <div
              {...getRootProps()}
              id="dropzone"
              className={`rounded-xl sm:rounded-2xl p-4 sm:p-5 text-center cursor-pointer transition-all border-2 border-dashed flex flex-col justify-center items-center ${
                isDragActive 
                  ? 'border-emerald-500 bg-emerald-500/10 shadow-[inset_0_2px_8px_rgba(16,185,129,0.15)]' 
                  : 'border-surface-divider/80 dark:border-white/10 bg-surface-soft/60 hover:bg-surface-soft shadow-[inset_0_2px_6px_rgba(0,0,0,0.05),0_1px_0_rgba(255,255,255,0.8)] dark:shadow-[inset_0_2px_8px_rgba(0,0,0,0.35),0_1px_0_rgba(255,255,255,0.05)]'
              }`}
            >
              <input {...getInputProps()} id="file-input" />
              <div className="w-10 h-10 rounded-xl bg-primary-400/10 flex items-center justify-center text-primary-400 mb-1.5 shadow-[inset_0_1px_2px_rgba(0,0,0,0.08)]">
                <Upload size={18} />
              </div>
              <p className="text-xs sm:text-sm font-bold text-main">{isDragActive ? 'Drop photo here' : 'Tap or drop photo here'}</p>
              <p className="text-[10px] text-muted mt-0.5 mb-2.5">JPG, PNG, WebP up to 15 MB</p>
              <span className="btn-primary text-[11px] sm:text-xs px-3.5 py-1.5">
                <Upload size={13} /> Browse Gallery
              </span>
            </div>
            
            <div className="flex items-center my-3">
              <div className="flex-1 h-[1px] bg-divider/10" />
              <span className="px-2.5 text-[10px] text-muted font-bold uppercase tracking-wider">or</span>
              <div className="flex-1 h-[1px] bg-divider/10" />
            </div>
            
            {/* Camera Options: Pro BioLens (Torch, Zoom, 3s Burst) & System Camera */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full">
              <button 
                type="button"
                onClick={() => setIsWebcamOpen(true)}
                className="inline-flex items-center justify-center gap-2 font-bold px-3.5 sm:px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-500 hover:to-teal-600 text-white shadow-[0_3px_0_#064E3B,0_4px_12px_rgba(16,185,129,0.25),inset_0_1px_0_rgba(255,255,255,0.35)] active:translate-y-[2px] active:shadow-[inset_0_2px_4px_rgba(0,0,0,0.3)] transition-all duration-150 text-xs sm:text-sm cursor-pointer select-none min-w-0"
              >
                <Camera size={16} className="shrink-0" />
                <span className="truncate">BioMacro Lens & Burst</span>
              </button>

              <label className="inline-flex items-center justify-center gap-2 font-bold px-3.5 sm:px-4 py-2.5 rounded-xl bg-card hover:bg-surface-soft text-main border border-surface-divider/80 dark:border-white/10 shadow-[0_1px_2px_rgba(0,0,0,0.05),inset_0_1px_0_rgba(255,255,255,0.9)] dark:shadow-[0_1px_3px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,0.08)] active:translate-y-[1px] transition-all duration-150 cursor-pointer text-xs sm:text-sm select-none min-w-0">
                <input 
                  type="file" 
                  accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" 
                  capture="environment" 
                  className="hidden" 
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      onDrop([e.target.files[0]])
                    }
                  }} 
                />
                <Upload size={15} className="shrink-0" />
                <span className="truncate">System Camera / Gallery</span>
              </label>
            </div>

            {/* Instant Demo Specimens Bar */}
            <div className="mt-4 pt-3.5 border-t border-surface-divider dark:border-divider/10 text-center">
              <div className="flex items-center justify-center gap-1.5 text-[11px] font-bold text-muted mb-2">
                <Sparkles size={13} className="text-amber-700 dark:text-amber-400" />
                <span>No insect photo handy? Try an instant demo specimen:</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {SAMPLE_SPECIMENS.map((sample, sIdx) => (
                  <button
                    key={sIdx}
                    type="button"
                    onClick={() => handleLoadSample(sample)}
                    className={`p-2 sm:p-2.5 rounded-xl bg-surface/70 border border-surface-divider dark:border-divider/10 transition-all text-left group cursor-pointer ${sample.pillColor}`}
                  >
                    <div className="text-[9px] font-bold text-muted uppercase tracking-wider mb-0.5">{sample.badge}</div>
                    <div className="text-xs font-bold text-main truncate group-hover:text-primary-400">{sample.name}</div>
                    <div className="text-[10px] text-muted italic truncate">{sample.sub}</div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Selected photo and real request state */}
      {preview && !pipelineData && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="grid grid-cols-1 lg:grid-cols-5 gap-4 sm:gap-6">
          <div className="lg:col-span-3 relative isolate aspect-[4/3] sm:aspect-[16/10] lg:aspect-[5/4] max-h-[65vh] min-h-56 overflow-hidden rounded-2xl border border-surface-divider bg-slate-100 shadow-card dark:border-divider/10 dark:bg-slate-950">
            <img
              src={preview}
              alt={file?.name ? `Selected insect photo: ${file.name}` : 'Selected insect photo'}
              className="h-full w-full select-none object-contain"
              id="preview-img"
              draggable="false"
            />
            
            <AnimatePresence>
              {loading && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="absolute inset-0 z-10 bg-slate-950/45 backdrop-blur-[1px]"
                  role="status"
                  aria-live="polite"
                  aria-label="Insect image analysis in progress"
                >
                  <motion.div 
                    initial={{ top: '0%' }}
                    animate={{ top: '100%' }}
                    transition={{ repeat: Infinity, duration: 1.4, ease: "linear", repeatType: "mirror" }}
                    className="absolute left-0 right-0 h-1 bg-emerald-300 shadow-[0_0_16px_rgba(52,211,153,0.9)]"
                  />
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none gap-2">
                    <span className="flex h-16 w-16 items-center justify-center rounded-2xl border border-emerald-300/50 bg-slate-950/55 text-emerald-300 shadow-lg">
                      <Scan size={36} className="animate-pulse" />
                    </span>
                    <span className="rounded-full border border-white/15 bg-slate-950/75 px-3 py-1 text-xs font-bold tracking-wide text-white shadow-lg">Analyzing image</span>
                    <span className="text-[11px] font-medium text-white/80">This may take a moment.</span>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {!loading && (
              <button 
                onClick={clear} 
                type="button"
                aria-label="Remove selected photo"
                title="Remove photo"
                className="absolute top-3 right-3 w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center text-white bg-black/60 hover:bg-red-500/80 transition-colors z-20 shadow-md"
              >
                <X size={15} />
              </button>
            )}
          </div>

          <div className="lg:col-span-2 flex flex-col gap-3 sm:gap-4">
            <div className="rounded-xl sm:rounded-2xl p-3 sm:p-4 flex items-center gap-3 bg-surface border border-surface-divider dark:border-divider/10">
              <div className="w-10 h-10 rounded-lg sm:rounded-xl flex items-center justify-center text-primary-400 bg-primary-400/10 shrink-0">
                <FileImage size={20} />
              </div>
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-semibold text-main truncate">{file?.name}</div>
                <div className="text-[10px] sm:text-xs text-muted">{file ? (file.size / 1024).toFixed(1) + ' KB' : ''}</div>
              </div>
            </div>

            {/* Voice Symptom Notes Micro-Recorder (Pillar 1.4) */}
            <div className="rounded-xl sm:rounded-2xl p-3 sm:p-4 bg-surface border border-surface-divider dark:border-divider/10 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold text-muted uppercase tracking-wider flex items-center gap-1.5">
                  <Mic size={13} className={isListeningVoice ? "text-red-500 animate-pulse" : "text-emerald-500"} />
                  Voice Symptom Memo
                </span>
                <button
                  type="button"
                  onClick={toggleVoiceRecording}
                  className={`px-2.5 py-1 rounded-full text-[10px] font-bold flex items-center gap-1 transition-all cursor-pointer ${
                    isListeningVoice 
                      ? 'bg-red-500/20 text-red-500 border border-red-500/40 animate-pulse'
                      : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 border border-emerald-500/20'
                  }`}
                >
                  {isListeningVoice ? (
                    <>
                      <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-ping" />
                      Listening... Stop
                    </>
                  ) : (
                    <>
                      <Mic size={11} /> Speak Symptoms
                    </>
                  )}
                </button>
              </div>
              <textarea
                rows={2}
                value={symptomNote}
                onChange={(e) => setSymptomNote(e.target.value)}
                placeholder="Spoken or typed symptoms (e.g., Stung on hand, burning pain, rapid swelling)..."
                className="w-full text-xs p-2.5 rounded-xl bg-deep/60 border border-surface-divider dark:border-divider/10 text-main placeholder-muted/60 resize-none focus:outline-none focus:border-emerald-500/50"
              />
            </div>

            <button 
              className="btn-primary w-full justify-center py-3 sm:py-3.5 rounded-xl text-xs sm:text-sm shadow-md shadow-primary-400/20" 
              onClick={analyze} 
              disabled={loading}
            >
              {loading ? (
                <><span className="spinner w-4 h-4 border-2" /> Identifying…</>
              ) : (
                <><Scan size={18} /> Identify Insect</>
              )}
            </button>

            {!loading && (
              <button className="btn-ghost w-full justify-center py-2 sm:py-2.5 rounded-xl text-xs sm:text-sm" onClick={clear}>
                Change Photo
              </button>
            )}
            
            <AnimatePresence>
              {loading && (
                <motion.div 
                  initial={{ opacity: 0, height: 0 }} 
                  animate={{ opacity: 1, height: 'auto' }} 
                  exit={{ opacity: 0, height: 0 }} 
                  className="mt-1 space-y-2 bg-surface rounded-xl sm:rounded-2xl p-3.5 sm:p-4 border border-surface-divider dark:border-divider/10 overflow-hidden"
                >
                  <p className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-cyan-700 dark:text-cyan-400 mb-1">
                    Progress
                  </p>
                  {USER_STEPS.map((s, i) => (
                    <div key={s} className={`flex items-center gap-2 text-[11px] sm:text-xs transition-colors ${i === step ? 'text-cyan-700 dark:text-cyan-400 font-bold' : i < step ? 'text-emerald-700  dark:text-emerald-400' : 'text-muted'}`}>
                      <span className={`w-4 h-4 rounded-full flex items-center justify-center text-[9px] font-bold shrink-0 ${i === step ? 'bg-cyan-500/20 text-cyan-700 dark:text-cyan-400 border border-cyan-500/30' : i < step ? 'bg-emerald-500/20 text-emerald-700  dark:text-emerald-400' : 'bg-black/5 dark:bg-white/5 text-muted'}`}>
                        {i < step ? <Check size={10} /> : i === step ? <div className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" /> : i + 1}
                      </span>
                      <span>{s}</span>
                    </div>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.div>
      )}

      {/* RESULTS DISPLAY — Ergonomic Dual-Column Architecture */}
      <AnimatePresence>
        {pipelineData && !loading && currentInsect && (
          <motion.div 
            key="results-view" 
            initial={{ opacity: 0, y: 12 }} 
            animate={{ opacity: 1, y: 0 }} 
            exit={{ opacity: 0 }} 
            className="space-y-4 sm:space-y-6"
          >
            {/* Multi-Agent Specimen Intelligence RAG Banner */}
            <div className="rounded-2xl p-3.5 sm:p-4 bg-gradient-to-r from-emerald-500/10 via-teal-500/10 to-indigo-500/10 border border-emerald-500/30 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-md">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500 via-teal-600 to-indigo-600 text-white flex items-center justify-center shadow-sm shrink-0">
                  <Bot size={20} />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-head font-bold text-xs sm:text-sm text-main">Multi-Agent Intelligence Active</span>
                    <span className="px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase bg-emerald-500/20 text-emerald-600 dark:text-emerald-400">Specimen RAG Linked</span>
                  </div>
                  <p className="text-xs text-muted mt-0.5">
                    Clinical first-aid, taxonomy, and hospital routing available for <strong>{currentInsect.insect_name}</strong>.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('open-ai-chat', { detail: { question: `Tell me about ${currentInsect.insect_name} and any safety precautions.` } }))}
                className="w-full sm:w-auto px-4 py-2 rounded-xl bg-primary-500 hover:bg-primary-600 text-white text-xs font-bold transition-all shadow-sm hover:shadow-md shrink-0 flex items-center justify-center gap-1.5 active:scale-95 cursor-pointer"
              >
                <Sparkles size={13} />
                <span>Consult Copilot</span>
              </button>
            </div>
            {/* If more than 1 insect found in image, show compact swipeable selector row */}
            {results.length > 1 && (
              <div className="dash-card p-3 sm:p-4 border border-surface-divider dark:border-divider/10 bg-grad-card shadow-sm">
                <div className="flex items-center gap-1.5 mb-2 text-[10px] sm:text-xs font-bold text-muted uppercase tracking-wider">
                  <Layers size={13} className="text-primary-400" />
                  Insects Found in Photo ({results.length}):
                </div>
                <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
                  {results.map((ins, idx) => {
                    const isSelected = selectedInsectIdx === idx
                    const insDanger = ins.insect_record?.danger_level || ins.danger_level || ins.threat_level || 'LOW'
                    const cropUrl = ins.crop_image_url ? getFullImageUrl(ins.crop_image_url) : null

                    return (
                      <button
                        key={idx}
                        onClick={() => handleSelectInsect(idx)}
                        className={`flex items-center gap-2 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl text-left border transition-all shrink-0 cursor-pointer ${
                          isSelected 
                            ? 'bg-brand-50 dark:bg-emerald-950/40 text-ink-primary border-brand-500 shadow-sm font-bold' 
                            : 'bg-surface-elevated border-surface-divider text-ink-secondary hover:border-brand-400/30'
                        }`}
                      >
                        {cropUrl && (
                          <img 
                            src={cropUrl} 
                            alt={`Insect ${idx + 1}`} 
                            className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg object-cover border border-surface-divider shrink-0" 
                          />
                        )}
                        <div>
                          <div className="text-[11px] sm:text-xs font-bold leading-tight truncate max-w-[140px] sm:max-w-none text-ink-primary">
                            {ins.insect_name}
                          </div>
                          <div className="mt-0.5">
                            <DangerBadge level={insDanger} size="sm" />
                          </div>
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            {/* DUAL-COLUMN DESKTOP COCKPIT (Left: Visual Inspector; Right: Clinical Intelligence) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
              
              {/* LEFT COLUMN: Visual Inspection Cockpit (5 cols on lg) */}
              <div className="lg:col-span-5 space-y-4 lg:sticky lg:top-20">
                {/* Visual Verification Proof Card */}
                <div className="dash-card p-4 sm:p-5 border border-surface-divider dark:border-divider/10 shadow-lg space-y-3.5">
                  <div className="flex items-center justify-between gap-2 border-b border-surface-divider dark:border-divider/10 pb-2.5">
                    <div>
                      <h3 className="font-head font-bold text-sm sm:text-base text-main flex items-center gap-1.5">
                        <Sparkles size={15} className="text-primary-400" />
                        Visual Verification Proof
                      </h3>
                      <p className="text-[10px] sm:text-[11px] text-muted">
                        Compare photo crop with database specimen
                      </p>
                    </div>

                    {/* View Switcher Tabs */}
                    <div className="flex items-center p-0.5 rounded-lg bg-deep border border-surface-divider dark:border-divider/10 text-[10px] sm:text-xs">
                      <button
                        onClick={() => setViewTab('proof')}
                        className={`px-2 py-1 rounded font-semibold transition-all ${
                          viewTab === 'proof' ? 'bg-primary-400 text-black font-bold shadow-sm' : 'text-muted hover:text-main'
                        }`}
                      >
                        Proof
                      </button>
                      <button
                        onClick={() => setViewTab('detected')}
                        className={`px-2 py-1 rounded font-semibold transition-all ${
                          viewTab === 'detected' ? 'bg-primary-400 text-black font-bold shadow-sm' : 'text-muted hover:text-main'
                        }`}
                      >
                        Box
                      </button>
                      <button
                        onClick={() => setViewTab('original')}
                        className={`px-2 py-1 rounded font-semibold transition-all ${
                          viewTab === 'original' ? 'bg-primary-400 text-black font-bold shadow-sm' : 'text-muted hover:text-main'
                        }`}
                      >
                        Original
                      </button>
                    </div>
                  </div>

                  {/* View 1: Side-by-Side Proof */}
                  {viewTab === 'proof' && (
                    <div className="grid grid-cols-2 gap-2 sm:gap-3 items-stretch">
                      <div 
                        onClick={() => setZoomedImage(currentInsect.crop_image_url ? getFullImageUrl(currentInsect.crop_image_url) : preview)}
                        className="rounded-xl p-2 bg-surface border border-surface-divider dark:border-divider/10 flex flex-col items-center text-center shadow-sm hover:border-cyan-400/30 transition-all cursor-pointer group"
                      >
                        <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-700 dark:text-cyan-400 mb-1.5 flex items-center gap-1">
                          <Crosshair size={11} /> Photo Crop
                        </span>
                        <div className="w-full aspect-square rounded-lg overflow-hidden bg-black/20 relative flex items-center justify-center">
                          <img 
                            src={currentInsect.crop_image_url ? getFullImageUrl(currentInsect.crop_image_url) : preview} 
                            alt="Detected crop" 
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                          <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded text-[8px] font-bold bg-black/75 text-cyan-700 dark:text-cyan-300 backdrop-blur-sm">
                            Detected
                          </span>
                          <span className="absolute top-1 right-1 p-1 rounded bg-black/60 text-white/80 opacity-0 group-hover:opacity-100 transition-opacity">
                            <ZoomIn size={11} />
                          </span>
                        </div>
                      </div>

                      <div 
                        onClick={() => currentInsect.ref_crop_image_url && setZoomedImage(getFullImageUrl(currentInsect.ref_crop_image_url))}
                        className="rounded-xl p-2 bg-surface border border-surface-divider dark:border-divider/10 flex flex-col items-center text-center shadow-sm hover:border-emerald-400/30 transition-all cursor-pointer group"
                      >
                        <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700  dark:text-emerald-400 mb-1.5 flex items-center gap-1">
                          <CheckCircle2 size={11} /> Database Ref
                        </span>
                        <div className="w-full aspect-square rounded-lg overflow-hidden bg-black/20 relative flex items-center justify-center">
                          {currentInsect.ref_crop_image_url ? (
                            <img 
                              src={getFullImageUrl(currentInsect.ref_crop_image_url)} 
                              alt="Verified ref" 
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                          ) : (
                            <div className="p-3 text-center text-muted">
                              <Bug size={20} className="mx-auto mb-1 opacity-40" />
                              <span className="text-[8px]">Reference specimen</span>
                            </div>
                          )}
                          <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded text-[8px] font-bold bg-black/75 text-emerald-700  dark:text-emerald-400 backdrop-blur-sm">
                            {Math.round(currentInsect.confidence)}% Match
                          </span>
                          <span className="absolute top-1 right-1 p-1 rounded bg-black/60 text-white/80 opacity-0 group-hover:opacity-100 transition-opacity">
                            <ZoomIn size={11} />
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* View 2: Full Detection Box */}
                  {viewTab === 'detected' && (
                    <div 
                      onClick={() => setZoomedImage(pipelineData.annotated_image_url ? getFullImageUrl(pipelineData.annotated_image_url) : preview)}
                      className="relative rounded-xl overflow-hidden h-52 sm:h-64 bg-black/30 border border-surface-divider dark:border-divider/10 shadow-inner flex items-center justify-center cursor-pointer group"
                    >
                      <img 
                        src={pipelineData.annotated_image_url ? getFullImageUrl(pipelineData.annotated_image_url) : preview} 
                        alt="Detection box" 
                        className="w-full h-full object-contain" 
                      />
                      <span className="absolute bottom-2 right-2 bg-black/60 px-2 py-0.5 rounded text-[10px] text-white flex items-center gap-1">
                        <ZoomIn size={11} /> Tap to zoom
                      </span>
                    </div>
                  )}

                  {/* View 3: Original Upload Photo */}
                  {viewTab === 'original' && (
                    <div 
                      onClick={() => setZoomedImage(preview)}
                      className="relative rounded-xl overflow-hidden h-52 sm:h-64 bg-black/30 border border-surface-divider dark:border-divider/10 shadow-inner flex items-center justify-center cursor-pointer group"
                    >
                      <img src={preview} alt="Original upload" className="w-full h-full object-contain" />
                      <span className="absolute bottom-2 right-2 bg-black/60 px-2 py-0.5 rounded text-[10px] text-white flex items-center gap-1">
                        <ZoomIn size={11} /> Tap to zoom
                      </span>
                    </div>
                  )}
                </div>

                {/* Quick Specimen Metrics Bento Grid */}
                {currentInsect?.insect_record && (
                  <div className="dash-card p-3.5 sm:p-4 border border-surface-divider dark:border-divider/10 shadow-sm space-y-2">
                    <span className="text-[10px] font-bold text-muted uppercase tracking-wider block">Specimen Profile</span>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="p-2 rounded-lg bg-surface/70 border border-surface-divider dark:border-divider/10">
                        <span className="text-[9px] uppercase font-bold text-muted block">Habitat</span>
                        <span className="font-bold text-main truncate block">{currentInsect.insect_record.habitat || 'Not available'}</span>
                      </div>
                      <div className="p-2 rounded-lg bg-surface/70 border border-surface-divider dark:border-divider/10">
                        <span className="text-[9px] uppercase font-bold text-muted block">Average Size</span>
                        <span className="font-bold text-main truncate block">{currentInsect.insect_record.catalog_status === 'unverified' ? 'Not available' : currentInsect.insect_record.size_cm ? `${currentInsect.insect_record.size_cm} cm` : 'Variable'}</span>
                      </div>
                      <div className="p-2 rounded-lg bg-surface/70 border border-surface-divider dark:border-divider/10">
                        <span className="text-[9px] uppercase font-bold text-muted block">Peak Season</span>
                        <span className="font-bold text-main truncate block">{currentInsect.insect_record.seasonal_activity || 'Not available'}</span>
                      </div>
                      <div className="p-2 rounded-lg bg-surface/70 border border-surface-divider dark:border-divider/10">
                        <span className="text-[9px] uppercase font-bold text-muted block">Antivenom</span>
                        <span className={`font-bold truncate block ${currentInsect.insect_record.venom_info?.antivenom_available ? 'text-emerald-700  dark:text-emerald-400' : 'text-muted'}`}>
                          {currentInsect.insect_record.catalog_status === 'unverified'
                            ? 'Not available'
                            : currentInsect.insect_record.venom_info?.antivenom_available ? 'Available' : 'Not Required'}
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Taxonomy Cloud */}
                {currentInsect?.taxonomy && (
                  <div className="dash-card p-3 sm:p-3.5 border border-surface-divider dark:border-divider/10 shadow-sm">
                    <div className="flex items-center gap-1.5 flex-wrap text-xs">
                      <span className="text-[10px] uppercase text-muted font-bold tracking-wider mr-1 flex items-center gap-1">
                        <Dna size={12} className="text-primary-400" /> Taxonomy:
                      </span>
                      {[
                        { label: 'O', val: currentInsect.taxonomy.order },
                        { label: 'F', val: currentInsect.taxonomy.family },
                        { label: 'G', val: currentInsect.taxonomy.genus },
                      ].filter(t => t.val).map((t, idx, arr) => (
                        <div key={t.val} className="flex items-center gap-1">
                          <span className="px-2 py-0.5 rounded-md bg-surface border border-surface-divider dark:border-divider/10 text-[11px] font-semibold text-primary-300">
                            {t.val}
                          </span>
                          {idx < arr.length - 1 && <span className="text-muted opacity-40">›</span>}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* RIGHT COLUMN: Clinical Intelligence & Action Center (7 cols on lg) */}
              <div className="lg:col-span-7 space-y-4 sm:space-y-5">
                
                {/* Main Identification Header Card */}
                <div className="dash-card p-4 sm:p-6 border border-surface-divider dark:border-divider/10 shadow-lg relative overflow-hidden bg-grad-card">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap mb-2">
                        {/* Threat Level Badge */}
                        <DangerBadge level={insectDangerRaw} size="md" />
                        {/* Confidence Tier Pill */}
                        <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 sm:px-3 sm:py-1 rounded-full text-[10px] sm:text-xs font-bold border ${tierMeta.borderColor} ${tierMeta.bgColor} ${tierMeta.textColor}`}>
                          {tierMeta.badge} · {Math.round(currentInsect.confidence)}%
                        </span>
                      </div>

                      <h2 className="font-head font-extrabold text-2xl sm:text-3xl text-main leading-tight">
                        {currentInsect.insect_name}
                      </h2>
                      <p className="text-xs sm:text-sm text-muted italic font-medium mt-0.5">
                        {currentInsect.scientific_name}
                      </p>

                      {/* Vernacular Names */}
                      {currentInsect?.insect_record?.regional_names?.length > 0 && (
                        <div className="flex items-center gap-1.5 flex-wrap mt-2.5">
                          <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-muted flex items-center gap-1">
                            <Sparkles size={11} className="text-amber-700 dark:text-amber-400" /> Vernacular:
                          </span>
                          {currentInsect.insect_record.regional_names.map((rn, rIdx) => {
                            const cleaned = rn?.replace(/\bShehad Ki Makhi\b/gi, 'Shehad Ki Makkhi')
                            return (
                              <span key={rIdx} className="px-2 py-0.5 rounded-md bg-surface-soft border border-surface-divider text-[11px] font-bold text-ink-primary">
                                {cleaned}
                              </span>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Medical Warning Callout */}
                  <div className={`rounded-xl p-3 sm:p-3.5 border mt-3.5 ${threatMeta.borderColor} ${threatMeta.bgColor}`}>
                    <div className="flex items-center gap-1.5 mb-1">
                      <ShieldAlert size={15} className={threatMeta.textColor} />
                      <h4 className={`font-bold text-[11px] sm:text-xs uppercase tracking-wider ${threatMeta.textColor}`}>
                        Medical & Clinical Advisory
                      </h4>
                    </div>
                    <p className="text-xs text-main leading-relaxed">
                      {currentInsect?.insect_record?.catalog_status === 'unverified'
                        ? 'The model returned a possible threat classification, but no verified catalog record is linked. Treat this result as provisional and seek professional medical advice if symptoms occur.'
                        : currentInsect?.threat_info?.medical || currentInsect?.insect_record?.description || 'No critical venom warnings documented. Keep area clean and monitor for unusual reactions.'}
                    </p>
                  </div>
                </div>

                {/* AMBIGUITY COMPARISON CARD (Visible if top-2 near tie) */}
                {currentInsect.ambiguous && (
                  <div className="rounded-2xl p-4 bg-amber-500/10 border border-amber-500/30 shadow-sm space-y-2.5">
                    <div className="flex items-center gap-1.5 text-amber-700 dark:text-amber-400 font-bold text-xs sm:text-sm">
                      <AlertTriangle size={16} />
                      <span>Ambiguous Near-Tie: Close Candidate Detected</span>
                    </div>
                    <p className="text-xs text-muted leading-relaxed">
                      Two similar-looking species scored very closely in this photo. Compare visual traits carefully before taking handling risks.
                    </p>
                    <div className="grid grid-cols-2 gap-2.5 pt-1">
                      <div className="p-2.5 rounded-xl bg-surface/90 border border-surface-divider dark:border-divider/10 text-center">
                        <span className="text-[9px] uppercase font-bold text-primary-500 block mb-0.5">Top-1 Match</span>
                        <span className="text-xs font-bold text-main block truncate">{currentInsect.insect_name}</span>
                        <span className="text-[10px] text-muted">{currentInsect.confidence}% Match</span>
                      </div>
                      <div className="p-2.5 rounded-xl bg-surface/90 border border-surface-divider dark:border-divider/10 text-center">
                        <span className="text-[9px] uppercase font-bold text-amber-700 dark:text-amber-400 block mb-0.5">Alternative Candidate</span>
                        <span className="text-xs font-bold text-main block truncate">{currentInsect.possible_alternate?.insect_name || 'Alternate Species'}</span>
                        <span className="text-[10px] text-muted">{currentInsect.possible_alternate?.confidence}% Match</span>
                      </div>
                    </div>
                  </div>
                )}

                {/* REQUIRES VERIFICATION WARNING */}
                {currentInsect.requires_verification && !currentInsect.ambiguous && (
                  <div className="rounded-xl p-3 bg-red-500/10 border border-red-500/30 flex items-start gap-2.5 text-xs text-red-700  dark:text-red-300">
                    <ShieldAlert size={16} className="text-red-700  dark:text-red-400 shrink-0 mt-0.5" />
                    <div>
                      <strong className="text-red-700  dark:text-red-400 font-bold block">Physical Verification Recommended</strong>
                      <span>Because this species is classified as high medical significance, confirm physical identification before administering clinical remedies.</span>
                    </div>
                  </div>
                )}

                {/* STICKY FAST EMERGENCY CALL BAR */}
                {((pipelineData?.user_region) || currentRegion) && (
                  <div className="dash-card p-3 sm:p-4 border border-surface-divider dark:border-divider/10 shadow-md bg-surface/80">
                    <div className="flex items-center justify-between gap-2 flex-wrap mb-2.5 pb-2 border-b border-surface-divider dark:border-divider/10">
                      <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-muted flex items-center gap-1.5">
                        <MapPin size={13} className="text-primary-400" />
                        Regional Emergency Hotline ({pipelineData?.user_region?.name || currentRegion?.name})
                      </span>
                      {pipelineData?.user_region?.distance_km > 0 && (
                        <span className="text-[10px] text-primary-400 font-bold bg-primary-400/10 px-2 py-0.5 rounded-full">
                          ~{pipelineData.user_region.distance_km} km away
                        </span>
                      )}
                    </div>
                    
                    <div className="flex items-center gap-2 flex-wrap">
                      {(pipelineData?.user_region?.emergency_contacts || currentRegion?.emergency_contacts || []).map((c, i) => (
                        <a
                          key={i}
                          href={`tel:${c.number}`}
                          className="px-2.5 py-1.5 rounded-lg bg-red-500/10 border border-red-500/20 hover:bg-red-500/25 text-red-700  dark:text-red-400 text-xs font-bold flex items-center gap-1.5 transition-colors"
                        >
                          <Phone size={11} /> {c.service} {c.number}
                        </a>
                      ))}
                      {((pipelineData?.user_region?.nearest_major_hospitals?.[0]) || currentRegion?.nearest_hospitals?.[0]) && (
                        <a
                          href={`tel:${pipelineData?.user_region?.nearest_major_hospitals?.[0]?.phone || currentRegion?.nearest_hospitals?.[0]?.phone}`}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 hover:bg-emerald-500/25 text-emerald-700  dark:text-emerald-400 text-xs font-bold flex items-center gap-1.5 transition-colors truncate max-w-[200px]"
                        >
                          <Building2 size={11} /> Hospital Hotline
                        </a>
                      )}
                    </div>
                  </div>
                )}

                {/* INLINE AI ASSISTANT CARD (With 1-Tap Prompt Chips) */}
                <div className="rounded-2xl p-4 bg-gradient-to-r from-primary-950/40 via-surface to-indigo-950/30 border border-primary-500/20 shadow-md space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-primary-400/20 text-primary-400 flex items-center justify-center border border-primary-400/30">
                        <Bot size={16} />
                      </div>
                      <div>
                        <h4 className="font-bold text-xs sm:text-sm text-main">AI Safety Assistant</h4>
                        <p className="text-[10px] text-muted">Tap a question below to start instant consultation</p>
                      </div>
                    </div>
                    <button 
                      onClick={() => window.dispatchEvent(new CustomEvent('open-ai-chat', { detail: { question: '' } }))} 
                      className="btn-outline text-[11px] px-2.5 py-1 flex items-center gap-1 cursor-pointer"
                    >
                      Open Chat <ArrowRight size={12} />
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap">
                    {[
                      { label: '🚨 Immediate First Aid', q: `What is the immediate first aid protocol if bitten or stung by ${currentInsect.insect_name}?` },
                      { label: '🏥 Antivenom Need', q: `Does ${currentInsect.insect_name} envenomation require antivenom or emergency hospitalization?` },
                      { label: '⏱️ Symptoms in 24h', q: `What symptoms appear in the first 24 hours after a ${currentInsect.insect_name} bite/sting?` },
                      { label: '🔍 Identification Tips', q: `How can I visually distinguish ${currentInsect.insect_name} from other similar insects?` },
                    ].map((chip, cIdx) => (
                      <button
                        key={cIdx}
                        type="button"
                        onClick={() => window.dispatchEvent(new CustomEvent('open-ai-chat', { detail: { question: chip.q } }))}
                        className="px-2.5 py-1 rounded-full text-[10px] sm:text-[11px] font-semibold bg-deep hover:bg-primary-400/15 hover:border-primary-400/40 border border-surface-divider dark:border-divider/10 text-muted hover:text-primary-400 transition-colors cursor-pointer"
                      >
                        {chip.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* FULL-WIDTH ROW: Care, First Aid & Treatment Guide (MetadataTabs) */}
            {record ? (
              <div className="space-y-4 w-full pt-2">
                <div className="flex items-center justify-between flex-wrap gap-2 pb-1 border-b border-surface-divider/40">
                  <div>
                    <h3 className="font-head font-bold text-base sm:text-xl text-ink-primary flex items-center gap-2">
                      <HeartPulse size={20} className="text-brand-700 dark:text-brand-600" />
                      Care, First Aid & Treatment Guide
                    </h3>
                    <p className="text-[11px] sm:text-xs text-ink-secondary mt-0.5">
                      Verified clinical protocols, immediate actions, and pharmacology for {currentInsect.insect_name}
                    </p>
                  </div>
                </div>
                <div className="min-w-0 w-full">
                  <MetadataTabs record={record} />
                </div>
              </div>
            ) : (
              <div className="dash-card p-4 sm:p-6 border border-surface-divider dark:border-divider/10 text-center text-muted w-full">
                <Bug size={24} className="mx-auto mb-1 opacity-50" />
                <p className="text-xs font-semibold text-main">Standard Catalog Record</p>
                <p className="text-[10px] text-muted mt-0.5">Extended local medicine protocols are pending ingestion.</p>
              </div>
            )}

            {/* Specimen Feedback & Correction Card */}
            <FeedbackCard
              key={`${pipelineData?.history_id || pipelineData?.image_file || currentInsect?.insect_name || 'feedback'}`}
              isIdentification={true}
              predictedInsect={currentInsect?.insect_name || currentInsect?.common_name || 'Unknown Species'}
              historyId={pipelineData?.history_id || null}
              imageFile={pipelineData?.image_file || null}
              isDemoSample={isDemoSample}
              className="max-w-xl mx-auto w-full"
            />

            {/* Medical Emergency Disclaimer (Full Width) */}
            <div className="bg-amber-500/5 border border-amber-500/20 rounded-2xl p-4 text-[11px] sm:text-xs text-amber-700 dark:text-amber-500/90 leading-relaxed shadow-sm w-full">
              <div className="flex items-center gap-1.5 mb-1 font-bold text-amber-700 dark:text-amber-500 uppercase text-[10px] sm:text-[11px]">
                <AlertTriangle size={13} /> Emergency Medical Notice
              </div>
              This identification is for informational and educational guidance only. If someone was stung or bitten and exhibits severe swelling, breathing difficulty, or systemic symptoms, seek emergency medical care immediately (Dial 1122).
            </div>
          </motion.div>
        )}

        {/* Error / Inconclusive Display */}
        {error && !loading && (
          <motion.div 
            key="error-box" 
            initial={{ opacity: 0, y: 12 }} 
            animate={{ opacity: 1, y: 0 }} 
            exit={{ opacity: 0 }}
            className="rounded-2xl sm:rounded-3xl p-6 sm:p-8 text-center bg-amber-500/5 border border-amber-500/20 max-w-lg mx-auto shadow-md space-y-3"
          >
            <div className="w-12 h-12 rounded-xl flex items-center justify-center mx-auto text-amber-700 dark:text-amber-500 bg-amber-500/10">
              <AlertTriangle size={24} />
            </div>
            <h3 className="font-head font-bold text-base sm:text-lg text-main">Could Not Confidently Identify Insect</h3>
            <p className="text-xs text-muted leading-relaxed">
              {error.data?.results?.[0]?.rejection_reason || error.message || 'The uploaded image did not meet the required confidence threshold for a verified classification.'}
            </p>

            <div className="flex items-center justify-center gap-2 pt-2">
              <button onClick={clear} className="btn-primary text-xs px-4 py-2 cursor-pointer">
                Try Another Photo
              </button>
            </div>

            {/* Specimen Feedback for Inconclusive Scans */}
            <div className="pt-2 text-left">
              <FeedbackCard
                key="inconclusive-feedback"
                isIdentification={true}
                predictedInsect="Inconclusive / Unidentified"
                imageFile={error.data?.image_file || null}
                isDemoSample={isDemoSample}
                className="w-full text-left"
              />
            </div>

            {/* Quick Demo Samples */}
            <div className="pt-3 border-t border-surface-divider dark:border-divider/10 text-center">
              <span className="text-[11px] text-muted block mb-2 font-medium">Or test the AI pipeline with a known reference specimen:</span>
              <div className="flex items-center justify-center gap-1.5 flex-wrap">
                {SAMPLE_SPECIMENS.slice(0, 3).map((sample, sIdx) => (
                  <button
                    key={sIdx}
                    type="button"
                    onClick={() => handleLoadSample(sample)}
                    className="px-2.5 py-1 rounded-lg bg-surface border border-surface-divider dark:border-divider/10 text-[11px] font-semibold text-muted hover:text-primary-400 hover:border-primary-400/30 transition-colors cursor-pointer"
                  >
                    {sample.name}
                  </button>
                ))}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Tap-to-Zoom Lightbox Modal for Mobile and Desktop Inspection */}
      {zoomedImage && (
        <div 
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-6"
          onClick={() => setZoomedImage(null)}
        >
          <div className="relative max-w-3xl max-h-[85vh] w-full flex flex-col items-center" onClick={(e) => e.stopPropagation()}>
            <button 
              onClick={() => setZoomedImage(null)}
              className="absolute -top-10 right-0 text-white/80 hover:text-white p-1 rounded-full bg-white/10"
              aria-label="Close zoom modal"
            >
              <X size={20} />
            </button>
            <img 
              src={zoomedImage} 
              alt="Enlarged insect preview" 
              className="max-h-[80vh] w-auto max-w-full rounded-2xl object-contain shadow-2xl border border-white/10" 
            />
            <span className="text-white/60 text-xs mt-2">Tap anywhere outside to close</span>
          </div>
        </div>
      )}

      {/* STICKY EMERGENCY ACTION STRIP (Pillar 4.2: Mobile <640px) */}
      {pipelineData && !loading && currentInsect && isHighHazard && (
        <aside 
          aria-label="Emergency actions"
          className="fixed bottom-[calc(4.35rem+env(safe-area-inset-bottom))] lg:hidden left-3 right-[4.25rem] sm:inset-x-3 z-30 p-2.5 rounded-2xl bg-red-950/95 backdrop-blur-xl border border-red-500/50 shadow-2xl flex items-center justify-between gap-2"
        >
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-red-500/20 text-red-400 flex items-center justify-center shrink-0 border border-red-500/30">
              <ShieldAlert size={18} className="animate-pulse" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-black text-red-300 uppercase tracking-wider truncate">
                High Venom Threat
              </div>
              <div className="text-[10px] text-white/80 font-medium truncate">
                Emergency dispatch ready
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <a
              href={`tel:${emergencyNumber}`}
              className="px-3 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white font-extrabold text-xs flex items-center gap-1.5 shadow-lg shadow-red-600/40 active:scale-95 transition-all"
            >
              <Phone size={13} />
              <span>{emergencyNumber}</span>
            </a>
            {hospitalPhone && (
              <a
                href={`tel:${hospitalPhone}`}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white active:scale-95 transition-all"
                title="Call Hospital Hotline"
              >
                <Building2 size={16} />
              </a>
            )}
          </div>
        </aside>
      )}

      {/* Webcam Modal */}
      <WebcamCaptureModal 
        isOpen={isWebcamOpen} 
        onClose={() => setIsWebcamOpen(false)} 
        onCapture={(f) => onDrop([f])} 
      />
    </div>
  )
}
