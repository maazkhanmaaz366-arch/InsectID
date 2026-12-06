import { Link, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  Scan, Activity, AlertCircle, Shield, Briefcase,
  ChevronRight, AlertTriangle, Info, CheckCircle, MapPin, Phone,
  CloudLightning, Bug, Layers, ArrowRight, ShieldAlert, HeartPulse,
  RefreshCw, ShieldCheck
} from 'lucide-react'
import { useState, useEffect, useMemo } from 'react'
import axios from 'axios'

import { usePersistedHistory } from '../hooks/usePersistedHistory'
import { useLocationContext } from '../contexts/LocationContext'
import { DangerBadge, EmergencyCallButton, FilterChip, LoadingSkeleton } from '../components/common'

const fade = (delay = 0) => ({
  initial: { opacity: 0, y: 16 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.4, delay },
})

import { API_BASE } from '../config'

function checkIsInsectLocal(ins, region) {
  if (!region?.name || !ins) return false
  const rawRegions = ins.common_in_regions || []
  const regNames = rawRegions.map(r => typeof r === 'string' ? r.toLowerCase() : (r?.name || '').toLowerCase())
  const curName = (region.name || '').toLowerCase().trim()
  const curProv = (region.province || '').toLowerCase().trim()

  const isDirectCity = curName && regNames.some(r => r.includes(curName) || curName.includes(r))
  const isProvinceMatch = curProv && regNames.some(r => r.includes(curProv) || curProv.includes(r))
  const isTwinMatch = (curName.includes('rawalpindi') && regNames.some(r => r.includes('islamabad'))) ||
                      (curName.includes('islamabad') && regNames.some(r => r.includes('rawalpindi')))

  return Boolean(isDirectCity || isTwinMatch || isProvinceMatch)
}

const matchesSpeciesCategory = (insect, category) => {
  const level = (insect.danger_level || '').toLowerCase()
  if (category === 'Caution') return level.includes('high') || level.includes('red') || level.includes('critical')
  if (category === 'Monitor') return level.includes('medium') || level.includes('yellow') || level.includes('moderate')
  if (category === 'Health Vector') return level.includes('vector') || level.includes('disease')
  if (category === 'Structural') return level.includes('property') || level.includes('damage') || level.includes('structural')
  if (category === 'Beneficial') return level.includes('beneficial') || level.includes('pollinator')
  if (category === 'Harmless') return level.includes('low') || level.includes('safe') || level.includes('green')
  return true
}

function HomeCardImage({ src, alt, icon: Icon, emptyLabel, children }) {
  const [imageState, setImageState] = useState({ src: null, failed: false, loaded: false })
  const imageFailed = imageState.src === src && imageState.failed
  const imageLoaded = imageState.src === src && imageState.loaded

  const imageUrl = src 
    ? (src.startsWith('http') 
        ? src 
        : src.startsWith('/images/') 
          ? `${API_BASE}${src}` 
          : src.startsWith('images/') 
            ? `${API_BASE}/${src}` 
            : `${API_BASE}/images/${src}`) 
    : null
  const requestedImageUrl = imageUrl && src && !src.startsWith('http')
    ? `${imageUrl}${imageUrl.includes('?') ? '&' : '?'}variant=card`
    : imageUrl

  return (
    <div className="relative isolate aspect-[16/10] w-full overflow-hidden bg-surface">
      {requestedImageUrl && !imageFailed ? (
        <img
          src={requestedImageUrl}
          alt={alt}
          loading="lazy"
          decoding="async"
          onLoad={() => setImageState({ src, loaded: true, failed: false })}
          onError={() => setImageState({ src, loaded: false, failed: true })}
          className={`h-full w-full object-cover transition-all duration-500 group-hover:scale-[1.035] ${imageLoaded ? 'opacity-100' : 'opacity-0'}`}
        />
      ) : (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-emerald-500/10 via-surface to-teal-500/15 text-emerald-800 dark:text-emerald-300">
          <span className="flex h-11 w-11 sm:h-12 sm:w-12 items-center justify-center rounded-2xl border border-surface-divider dark:border-divider/15 bg-card/85 shadow-soft">
            <Icon size={22} strokeWidth={1.8} className="text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          </span>
          <span className="text-[9.5px] sm:text-[10.5px] font-semibold text-muted tracking-tight">{emptyLabel || 'Photo unavailable'}</span>
        </div>
      )}
      {requestedImageUrl && !imageFailed && !imageLoaded && (
        <div aria-hidden="true" className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-emerald-500/10 via-surface to-teal-500/10">
          <span className="h-6 w-6 rounded-full border-2 border-emerald-600/25 border-t-emerald-600 dark:border-emerald-300/25 dark:border-t-emerald-300 animate-spin" />
        </div>
      )}
      {imageUrl && !imageFailed && <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-slate-950/55 via-transparent to-slate-950/10" />}
      <div className="absolute inset-0 pointer-events-none">{children}</div>
    </div>
  )
}

export default function HomePage() {
  const [insects, setInsects] = useState([])
  const [toolkits, setToolkits] = useState([])
  const [speciesLoading, setSpeciesLoading] = useState(true)
  const [toolkitsLoading, setToolkitsLoading] = useState(true)
  const [speciesError, setSpeciesError] = useState(false)
  const [toolkitsError, setToolkitsError] = useState(false)
  const [homeRefresh, setHomeRefresh] = useState(0)
  const [selectedCategory, setSelectedCategory] = useState(null)
  const navigate = useNavigate()
  const { history, loading: historyLoading, error: historyError } = usePersistedHistory()
  const { currentRegion, userCoords, detectLocation, loadingLocation } = useLocationContext()

  const totalIdentifications = history.length
  const highRisk = history.filter(h => h.result?.coarse_risk_group === 'High_Risk' || h.result?.threat_level === 'CRITICAL' || h.result?.threat_level === 'HIGH').length
  const lowRisk = history.filter(h => h.result?.coarse_risk_group === 'Low_Risk' || h.result?.threat_level === 'LOW').length
  const diseaseVector = history.filter(h => h.result?.coarse_risk_group === 'Disease_Vector' || h.result?.threat_level === 'VECTOR').length
  const safe = history.filter(h => h.result?.coarse_risk_group === 'Safe' || (!h.result?.threat_level && !h.result?.coarse_risk_group)).length

  const days = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
  const today = new Date()
  const activityRaw = Array.from({ length: 7 }).map((_, i) => {
    const d = new Date(today)
    d.setDate(d.getDate() - (6 - i))

    const count = history.filter(h => {
      const hDate = new Date(h.ts)
      return hDate.getDate() === d.getDate() && hDate.getMonth() === d.getMonth() && hDate.getFullYear() === d.getFullYear()
    }).length

    return { d: days[d.getDay()], count, active: i === 6 }
  })

  const maxActivity = Math.max(...activityRaw.map(a => a.count), 1)
  const normalizedActivity = activityRaw.map(a => ({
    ...a,
    h: (a.count / maxActivity) * 100
  }))

  useEffect(() => {
    let cancelled = false

    const fetchSpecies = async () => {
      setSpeciesLoading(true)
      setSpeciesError(false)
      try {
        const userLat = userCoords?.latitude ?? currentRegion?.latitude
        const userLng = userCoords?.longitude ?? currentRegion?.longitude
        const regionQuery = currentRegion?.name
          ? `&region_name=${encodeURIComponent(currentRegion.name)}${userLat != null && userLng != null ? `&user_lat=${userLat}&user_lng=${userLng}` : ''}`
          : ''
        let insRes
        try {
          insRes = await axios.get(`${API_BASE}/api/search/insects?limit=12${regionQuery}`)
        } catch {
          insRes = await axios.get(`${API_BASE}/api/insects/?skip=0&limit=12`)
        }
        let insList = insRes.data?.results || insRes.data || []
        if (!Array.isArray(insList)) insList = []

        if (insList.length === 0 && currentRegion?.name) {
          insRes = await axios.get(`${API_BASE}/api/search/insects?limit=12&sort_by=popular`)
          insList = insRes.data?.results || insRes.data || []
        }

        if (!cancelled) setInsects(Array.isArray(insList) ? insList.slice(0, 12) : [])
      } catch (err) {
        console.error('Failed to load homepage species:', err)
        if (!cancelled) {
          setInsects([])
          setSpeciesError(true)
        }
      } finally {
        if (!cancelled) setSpeciesLoading(false)
      }
    }

    const fetchToolkits = async () => {
      setToolkitsLoading(true)
      setToolkitsError(false)
      try {
        const { data } = await axios.get(`${API_BASE}/api/toolkits/`)
        if (!cancelled) setToolkits(Array.isArray(data) ? data.slice(0, 4) : [])
      } catch (err) {
        console.error('Failed to load homepage toolkits:', err)
        if (!cancelled) {
          setToolkits([])
          setToolkitsError(true)
        }
      } finally {
        if (!cancelled) setToolkitsLoading(false)
      }
    }

    fetchSpecies()
    fetchToolkits()
    return () => { cancelled = true }
  }, [currentRegion?.name, currentRegion?.latitude, currentRegion?.longitude, userCoords?.latitude, userCoords?.longitude, homeRefresh])

  const retryHomepageData = () => setHomeRefresh(value => value + 1)

  // Category filter + Local species priority sort (Local insects come FIRST)
  const sortedInsects = useMemo(() => {
    let list = selectedCategory
      ? (selectedCategory === 'Local' 
          ? insects.filter(ins => checkIsInsectLocal(ins, currentRegion))
          : insects.filter(ins => matchesSpeciesCategory(ins, selectedCategory)))
      : [...insects]

    if (currentRegion?.name) {
      list.sort((a, b) => {
        const aLocal = checkIsInsectLocal(a, currentRegion) ? 1 : 0
        const bLocal = checkIsInsectLocal(b, currentRegion) ? 1 : 0
        return bLocal - aLocal
      })
    }
    return list
  }, [insects, selectedCategory, currentRegion])

  return (
    <div className="mx-auto w-full max-w-7xl min-w-0 space-y-6 sm:space-y-10 md:space-y-12 relative pb-10 sm:pb-16">

      {/* ── 1. Identification-first welcome ── */}
      <motion.section
        {...fade(0)}
        className="relative isolate overflow-hidden rounded-3xl sm:rounded-[2rem] border border-emerald-900/10 dark:border-emerald-100/10 bg-card shadow-card"
      >
        <div aria-hidden="true" className="absolute -right-20 -top-24 h-72 w-72 rounded-full bg-emerald-400/10 blur-3xl" />
        <div className="relative grid items-center gap-8 p-6 sm:p-9 lg:grid-cols-[1.1fr_0.9fr] lg:gap-12 lg:p-12">
          <div className="relative z-10 space-y-5 text-center lg:text-left">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-700/15 bg-emerald-500/5 px-3 py-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
              <Bug size={15} /> Insect identification &amp; safety information
            </div>
            <h1 className="font-head text-3xl font-extrabold leading-tight tracking-tight text-main sm:text-4xl lg:text-5xl [text-wrap:balance]">
              Identify what you found.{' '}
              <span className="text-emerald-700 dark:text-emerald-300">Know what to do next.</span>
            </h1>
            <p className="mx-auto max-w-xl text-sm leading-6 text-muted sm:text-base lg:mx-0">
              Upload a clear photo to explore likely species matches, understand their risk, and find practical safety guidance.
            </p>
            <div className="flex flex-col justify-center gap-3 pt-1 sm:flex-row lg:justify-start">
              <Link to="/identify" className="btn-primary px-6 py-3 text-sm sm:text-base">
                <Scan size={18} /> Identify an insect
              </Link>
              <Link to="/common-insects" className="btn-outline px-6 py-3 text-sm sm:text-base">
                <Layers size={18} /> Browse species
              </Link>
            </div>
            <div className="flex flex-wrap justify-center gap-x-5 gap-y-2 pt-2 text-xs font-medium text-muted lg:justify-start">
              <span className="inline-flex items-center gap-1.5"><CheckCircle size={14} className="text-emerald-700 dark:text-emerald-300" /> Photo-based matching</span>
              <span className="inline-flex items-center gap-1.5"><Shield size={14} className="text-emerald-700 dark:text-emerald-300" /> Risk and safety details</span>
              <span className="inline-flex items-center gap-1.5"><MapPin size={14} className="text-emerald-700 dark:text-emerald-300" /> Regional information</span>
            </div>
          </div>

          <motion.div
            className="relative mx-auto w-full max-w-md"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.08 }}
          >
            <div className="absolute inset-5 rounded-[2rem] bg-emerald-700/10 blur-2xl" />
            <div className="relative aspect-[5/4] overflow-hidden rounded-3xl border border-emerald-900/10 bg-emerald-50 p-2 shadow-soft dark:border-emerald-100/10 dark:bg-slate-900">
              <img
                src="/hero_insect.png"
                alt="Colorful insect resting on a green leaf"
                className="h-full w-full rounded-[1.25rem] object-cover"
              />
              <div className="absolute inset-x-5 bottom-5 flex items-center gap-3 rounded-2xl border border-white/70 bg-white/90 p-3 shadow-card backdrop-blur dark:border-slate-600/70 dark:bg-slate-900/90">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-700/10 text-emerald-700 dark:text-emerald-300"><Scan size={19} /></span>
                <span className="min-w-0"><span className="block text-sm font-semibold text-main">Start with a photo</span><span className="block text-xs text-muted">JPG, PNG, or WebP</span></span>
              </div>
            </div>
          </motion.div>
        </div>
      </motion.section>

      {/* ── 2. REGIONAL EMERGENCY & BIO-DISPATCH RIBBON ── */}
      <motion.div {...fade(0.04)} className="dash-card p-4 sm:p-5 bg-surface/90 border border-primary-500/20 hover:border-primary-500/35 shadow-md relative overflow-hidden rounded-2xl">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
              <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-muted">Regional insect &amp; safety information</span>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] sm:text-xs font-extrabold bg-primary-400/10 text-primary-400 border border-primary-400/25">
                📍 {currentRegion?.name ? `${currentRegion.name}${currentRegion?.province ? `, ${currentRegion.province}` : ''}` : 'Location not set'}
              </span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/20">
                {currentRegion?.climate_considerations ? 'Regional guidance' : 'No local advisory'}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-main font-medium flex items-center gap-2 pt-0.5">
              <CloudLightning size={16} className="text-amber-700 dark:text-amber-400 shrink-0" />
              <span>{currentRegion?.climate_considerations || 'Select a region to view available local climate information.'}</span>
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap shrink-0">
            <span className="text-[10px] font-bold text-muted uppercase hidden sm:inline">Emergency Hotlines:</span>
            <a
              href="tel:1122"
              className="px-3 py-1.5 rounded-xl bg-red-500/10 border border-red-500/20 hover:bg-red-500/20 text-red-700  dark:text-red-400 text-xs font-bold flex items-center gap-1.5 transition-colors shadow-sm"
            >
              <Phone size={12} /> Rescue 1122
            </a>
            <a
              href="tel:115"
              className="px-3 py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/20 hover:bg-amber-500/20 text-amber-700 dark:text-amber-400 text-xs font-bold flex items-center gap-1.5 transition-colors shadow-sm"
            >
              <Phone size={12} /> Edhi 115
            </a>
            <a
              href="tel:15"
              className="px-3 py-1.5 rounded-xl bg-blue-500/10 border border-blue-500/20 hover:bg-blue-500/20 text-blue-700 dark:text-blue-400 text-xs font-bold flex items-center gap-1.5 transition-colors shadow-sm"
            >
              <Phone size={12} /> Police 15
            </a>
            <button
              onClick={detectLocation}
              disabled={loadingLocation}
              className="px-2.5 py-1.5 rounded-xl bg-surface border border-surface-divider dark:border-divider/15 hover:border-primary-400/40 text-[11px] font-semibold text-muted hover:text-main transition-colors"
              title="Update your GPS location"
            >
              {loadingLocation ? 'Locating...' : '🔄 GPS'}
            </button>
          </div>
        </div>
      </motion.div>

      {/* ── 3. Personal activity and safety overview ── */}
      <motion.div {...fade(0.08)} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4 lg:gap-5">

        {/* Bento 1: Scanning Activity & Volume */}
        <div className="dash-card min-w-0 p-4 sm:p-5 border border-surface-divider/80 dark:border-white/10 hover:border-primary-400/40 flex flex-col justify-between rounded-2xl shadow-tactile-card dark:shadow-tactile-card-dark transition-all duration-200">
          <div className="flex items-center justify-between border-b border-surface-divider/80 dark:border-white/10 pb-2.5 mb-3 gap-2">
            <div className="min-w-0">
              <span className="text-[10px] uppercase font-bold text-muted tracking-wider block">Your activity</span>
              <h3 className="font-head font-bold text-sm text-main truncate">Scans · last 7 days</h3>
            </div>
            <span className="text-[10px] font-extrabold px-2.5 py-0.5 rounded-full bg-primary-400/10 text-primary-600 dark:text-primary-300 border border-primary-400/25 whitespace-nowrap shrink-0">
              {historyLoading ? 'Syncing…' : historyError ? 'Unavailable' : `${totalIdentifications} saved`}
            </span>
          </div>

          {historyLoading ? (
            <div className="flex min-h-24 items-center justify-center gap-2 text-xs text-muted" role="status" aria-live="polite">
              <span className="w-4 h-4 rounded-full border-2 border-primary-500/25 border-t-primary-500 animate-spin" />
              Loading saved scans…
            </div>
          ) : historyError ? (
            <div className="flex min-h-24 flex-col items-center justify-center gap-1.5 py-3 text-center">
              <p className="text-xs leading-relaxed text-amber-700 dark:text-amber-400">Scan history could not be loaded.</p>
              <Link to="/history" className="text-xs font-bold text-primary-600 hover:text-primary-700 dark:text-primary-400">Open history to retry →</Link>
            </div>
          ) : history.length === 0 ? (
            <div className="flex min-h-24 flex-col items-center justify-center gap-1.5 py-3 text-center">
              <p className="text-xs leading-relaxed text-muted">Your saved identifications will appear here.</p>
              <Link to="/identify" className="text-xs font-bold text-primary-600 hover:text-primary-700 dark:text-primary-400">Start an identification →</Link>
            </div>
          ) : (
            <div className="flex h-24 items-end gap-1.5 sm:gap-2 my-2 px-1" aria-label="Saved identifications over the last seven days">
              {normalizedActivity.map((a, i) => (
                <div key={i} className="group relative flex h-full flex-1 flex-col items-center justify-end gap-1">
                  <span className="pointer-events-none absolute bottom-full mb-1 rounded bg-slate-900 px-1.5 py-0.5 text-[9px] font-bold text-white opacity-0 transition-opacity group-hover:opacity-100 shadow-md z-10 whitespace-nowrap">
                    {a.count} scan{a.count !== 1 ? 's' : ''}
                  </span>
                  <div
                    className={`w-full rounded-t-md transition-all duration-300 ${
                      a.active 
                        ? 'bg-gradient-to-t from-primary-600 to-primary-400 shadow-[0_0_8px_rgba(16,185,129,0.3)]' 
                        : 'bg-primary-500/25 hover:bg-primary-500/40'
                    }`}
                    style={{ height: `${a.count === 0 ? 6 : Math.max(a.h, 15)}%` }}
                  />
                  <span className={`text-[10px] font-bold mt-0.5 ${a.active ? 'text-primary-600 dark:text-primary-300' : 'text-muted'}`}>{a.d}</span>
                </div>
              ))}
            </div>
          )}

          <p className="text-[11px] text-muted flex items-center justify-between pt-2 border-t border-surface-divider/80 dark:border-white/10 gap-2">
            <span className="truncate">Stored on this device</span>
            <Link to="/history" className="font-bold text-primary-600 hover:text-primary-700 dark:text-primary-300 whitespace-nowrap shrink-0">View history →</Link>
          </p>
        </div>

        {/* Bento 2: Threat Distribution Breakdown */}
        <div className="dash-card min-w-0 p-4 sm:p-5 border border-surface-divider/80 dark:border-white/10 hover:border-primary-400/40 flex flex-col justify-between rounded-2xl shadow-tactile-card dark:shadow-tactile-card-dark transition-all duration-200">
          <div className="flex items-center justify-between border-b border-surface-divider/80 dark:border-white/10 pb-2.5 mb-2 gap-2">
            <div className="min-w-0">
              <span className="text-[10px] uppercase font-bold text-muted tracking-wider block">Risk summary</span>
              <h3 className="font-head font-bold text-sm text-main truncate">Saved results</h3>
            </div>
            <div className="w-7 h-7 rounded-lg bg-rose-500/10 border border-rose-500/25 flex items-center justify-center shrink-0">
              <ShieldAlert size={15} className="text-red-600 dark:text-red-400" />
            </div>
          </div>

          <div className="space-y-2.5 py-1">
            <div>
              <div className="flex justify-between text-[11px] font-bold mb-1">
                <span className="text-red-700 dark:text-red-400">Critical / High Threat</span>
                <span className="text-main font-extrabold">{highRisk}</span>
              </div>
              <div className="w-full h-2 rounded-full bg-surface-soft dark:bg-black/30 overflow-hidden shadow-inner">
                <div
                  className="h-full bg-red-500 rounded-full transition-all duration-500"
                  style={{ width: `${totalIdentifications > 0 ? (highRisk / totalIdentifications) * 100 : 0}%` }}
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between text-[11px] font-bold mb-1">
                <span className="text-pink-700 dark:text-pink-400">Disease Vectors</span>
                <span className="text-main font-extrabold">{diseaseVector}</span>
              </div>
              <div className="w-full h-2 rounded-full bg-surface-soft dark:bg-black/30 overflow-hidden shadow-inner">
                <div
                  className="h-full bg-pink-500 rounded-full transition-all duration-500"
                  style={{ width: `${totalIdentifications > 0 ? (diseaseVector / totalIdentifications) * 100 : 0}%` }}
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between text-[11px] font-bold mb-1">
                <span className="text-emerald-700 dark:text-emerald-400">Harmless & Safe</span>
                <span className="text-main font-extrabold">{safe + lowRisk}</span>
              </div>
              <div className="w-full h-2 rounded-full bg-surface-soft dark:bg-black/30 overflow-hidden shadow-inner">
                <div
                  className="h-full bg-emerald-500 rounded-full transition-all duration-500"
                  style={{ width: `${totalIdentifications > 0 ? ((safe + lowRisk) / totalIdentifications) * 100 : 0}%` }}
                />
              </div>
            </div>
          </div>

          <p className="text-[11px] text-muted flex items-center justify-between pt-2 border-t border-surface-divider/80 dark:border-white/10 gap-2">
            <span className="truncate">Safety Status:</span>
            <span className="font-bold text-main truncate">{historyLoading ? 'Updating…' : historyError ? 'History unavailable' : history.length === 0 ? 'No scans yet' : highRisk > 0 ? 'Review guidance' : 'Low risk profile'}</span>
          </p>
        </div>

        {/* Bento 3: Regional Climate & Vector Alert */}
        <div className="dash-card min-w-0 p-4 sm:p-5 border border-surface-divider/80 dark:border-white/10 hover:border-primary-400/40 flex flex-col justify-between rounded-2xl shadow-tactile-card dark:shadow-tactile-card-dark transition-all duration-200">
          <div className="flex items-center justify-between border-b border-surface-divider/80 dark:border-white/10 pb-2.5 mb-2 gap-2">
            <div className="min-w-0">
              <span className="text-[10px] uppercase font-bold text-muted tracking-wider block">Prevention</span>
              <h3 className="font-head font-bold text-sm text-main truncate">Everyday safety</h3>
            </div>
            <div className="w-7 h-7 rounded-lg bg-amber-500/10 border border-amber-500/25 flex items-center justify-center shrink-0">
              <CloudLightning size={15} className="text-amber-700 dark:text-amber-400" />
            </div>
          </div>

          <div className="rounded-xl p-3 bg-surface-soft/80 border border-surface-divider/70 dark:border-white/10 space-y-1.5">
            <div className="text-[10px] font-bold uppercase text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
              <Info size={13} />
              <span>Public Health Note</span>
            </div>
            <p className="text-xs font-medium text-main leading-relaxed">
              Follow local advisory notices and avoid direct contact with unfamiliar venomous or biting species.
            </p>
          </div>

          <p className="text-[11px] text-muted flex items-center justify-between pt-2 border-t border-surface-divider/80 dark:border-white/10 gap-2">
            <span className="truncate">Local conditions:</span>
            <span className="font-bold text-muted truncate">{currentRegion?.climate_considerations ? 'Advisory active' : 'Select region'}</span>
          </p>
        </div>

        {/* Bento 4: Clinical Safety Coverage */}
        <div className="dash-card min-w-0 p-4 sm:p-5 border border-surface-divider/80 dark:border-white/10 hover:border-primary-400/40 flex flex-col justify-between rounded-2xl shadow-tactile-card dark:shadow-tactile-card-dark transition-all duration-200">
          <div className="flex items-center justify-between border-b border-surface-divider/80 dark:border-white/10 pb-2.5 mb-2 gap-2">
            <div className="min-w-0">
              <span className="text-[10px] uppercase font-bold text-muted tracking-wider block">Resources</span>
              <h3 className="font-head font-bold text-sm text-main truncate">Safety toolkits</h3>
            </div>
            <div className="w-7 h-7 rounded-lg bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-center shrink-0">
              <HeartPulse size={15} className="text-emerald-700 dark:text-emerald-400" />
            </div>
          </div>

          <div className="space-y-1.5 py-1 text-xs">
            <Link to="/toolkits" className="flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-main transition-colors hover:bg-emerald-500/10 active:translate-y-[1px]">
              <span>First-aid toolkits</span>
              <ArrowRight size={14} className="text-primary-500 shrink-0" />
            </Link>
            <Link to="/guide" className="flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-main transition-colors hover:bg-emerald-500/10 active:translate-y-[1px]">
              <span>Photo &amp; safety guide</span>
              <ArrowRight size={14} className="text-primary-500 shrink-0" />
            </Link>
            <Link to="/common-insects" className="flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-main transition-colors hover:bg-emerald-500/10 active:translate-y-[1px]">
              <span>Species catalog</span>
              <ArrowRight size={14} className="text-primary-500 shrink-0" />
            </Link>
          </div>

          <p className="text-[11px] text-muted flex items-center justify-between pt-2 border-t border-surface-divider/80 dark:border-white/10 gap-2">
            <span className="truncate">Information:</span>
            <Link to="/guide" className="font-bold text-primary-600 hover:text-primary-700 dark:text-primary-300 whitespace-nowrap shrink-0">Guide →</Link>
          </p>
        </div>
      </motion.div>

      {/* ── 4. CLINICAL ACTION & REGIONAL SAFETY HUB ── */}
      <motion.section {...fade(0.12)} className="space-y-3 sm:space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                Actionable Field Guidance
              </span>
            </div>
            <h2 className="section-title text-base sm:text-xl font-bold text-main">
              Emergency & Clinical Action Hub
            </h2>
            <p className="section-sub text-xs sm:text-sm text-muted">
              Rapid life-safety countermeasures, localized dispatch services, and clinical protocols for Pakistan.
            </p>
          </div>
        </div>

        {/* 4 Modern Tactile Bento Action Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          
          {/* Card 1: Emergency Rescue 1122 Dispatch */}
          <div className="tactile-card rounded-2xl p-4 sm:p-5 bg-card flex flex-col justify-between border-rose-500/25 relative overflow-hidden group">
            <div className="absolute top-0 right-0 w-24 h-24 bg-rose-500/10 rounded-full blur-xl pointer-events-none" />
            <div>
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <span className="text-[9.5px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-400 border border-rose-500/25">
                  24/7 Rapid Dispatch
                </span>
                <Phone size={16} className="text-rose-600 animate-pulse" />
              </div>
              <h3 className="font-head font-extrabold text-base text-main mb-1">
                Emergency Rescue 1122
              </h3>
              <p className="text-[11px] sm:text-xs text-muted leading-relaxed mb-3">
                Immediate clinical ambulance and paramedical transport for acute envenomation, severe stings, and anaphylactic shock.
              </p>
            </div>
            <div className="pt-2 border-t border-surface-divider dark:border-divider/10">
              <EmergencyCallButton 
                phone="1122" 
                label="Rescue 1122" 
                size="sm" 
                className="w-full justify-center shadow-sm"
              />
            </div>
          </div>

          {/* Card 2: Antivenom Hospital Network */}
          <div className="tactile-card rounded-2xl p-4 sm:p-5 bg-card flex flex-col justify-between border-emerald-500/25 relative overflow-hidden group">
            <div className="absolute top-0 right-0 w-24 h-24 bg-emerald-500/10 rounded-full blur-xl pointer-events-none" />
            <div>
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <span className="text-[9.5px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/25">
                  🏥 Antivenom Facility
                </span>
                <ShieldCheck size={16} className="text-emerald-600" />
              </div>
              <h3 className="font-head font-extrabold text-base text-main mb-1 truncate">
                {currentRegion?.nearest_hospitals?.[0]?.name || 'Regional Teaching Hospital'}
              </h3>
              <p className="text-[11px] sm:text-xs text-muted leading-relaxed mb-3">
                {currentRegion?.name 
                  ? `Designated regional trauma facility with antivenom stocks serving ${currentRegion.name} & surroundings.`
                  : 'Certified public hospital network maintaining emergency antivenom stocks and trauma care.'
                }
              </p>
            </div>
            <div className="pt-2 border-t border-surface-divider dark:border-divider/10 flex items-center justify-between text-xs">
              {currentRegion?.nearest_hospitals?.[0]?.phone ? (
                <a
                  href={`tel:${currentRegion.nearest_hospitals[0].phone}`}
                  className="font-bold text-emerald-700 dark:text-emerald-400 hover:underline flex items-center gap-1 text-[11px]"
                >
                  <Phone size={12} /> Call Hospital
                </a>
              ) : (
                <span className="text-muted text-[11px] font-medium">Verified Antivenom</span>
              )}
              <Link 
                to="/toolkits" 
                className="text-[11px] font-bold text-primary-400 hover:text-primary-300 flex items-center gap-0.5 group-hover:translate-x-0.5 transition-transform"
              >
                View Network <ArrowRight size={11} />
              </Link>
            </div>
          </div>

          {/* Card 3: First-Aid Clinical Toolkits */}
          <div className="tactile-card rounded-2xl p-4 sm:p-5 bg-card flex flex-col justify-between border-amber-500/25 relative overflow-hidden group">
            <div className="absolute top-0 right-0 w-24 h-24 bg-amber-500/10 rounded-full blur-xl pointer-events-none" />
            <div>
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <span className="text-[9.5px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/25">
                  ✚ Medical Protocols
                </span>
                <HeartPulse size={16} className="text-amber-600" />
              </div>
              <h3 className="font-head font-extrabold text-base text-main mb-1">
                Bite & Sting First-Aid
              </h3>
              <p className="text-[11px] sm:text-xs text-muted leading-relaxed mb-3">
                Evidence-based countermeasures: stinger removal, venom neutralization, topical antiseptics, and field wilderness packs.
              </p>
            </div>
            <div className="pt-2 border-t border-surface-divider dark:border-divider/10 flex items-center justify-between">
              <span className="text-[10px] text-muted font-semibold">23 Certified Kits</span>
              <Link
                to="/toolkits"
                className="btn-outline py-1.5 px-3 text-[11px] font-bold flex items-center gap-1 group-hover:translate-x-0.5 transition-transform"
              >
                Open First-Aid <ArrowRight size={11} />
              </Link>
            </div>
          </div>

          {/* Card 4: Local Seasonal Ecological Risk */}
          <div className="tactile-card rounded-2xl p-4 sm:p-5 bg-card flex flex-col justify-between border-indigo-500/25 relative overflow-hidden group">
            <div className="absolute top-0 right-0 w-24 h-24 bg-indigo-500/10 rounded-full blur-xl pointer-events-none" />
            <div>
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <span className="text-[9.5px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-700 dark:text-indigo-400 border border-indigo-500/25">
                  📍 {currentRegion?.name || 'Pakistan'} Eco-Zone
                </span>
                <MapPin size={16} className="text-indigo-600" />
              </div>
              <h3 className="font-head font-extrabold text-base text-main mb-1">
                Regional Threat Watch
              </h3>
              <p className="text-[11px] sm:text-xs text-muted leading-relaxed mb-3 line-clamp-2">
                {currentRegion?.climate_considerations || 'Pine forests host wood ants and solitary hornets during summer months.'}
              </p>
            </div>
            <div className="pt-2 border-t border-surface-divider dark:border-divider/10 flex items-center justify-between">
              <span className="text-[10px] text-emerald-700 dark:text-emerald-400 font-bold flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> Active Habitat
              </span>
              <Link
                to="/common-insects"
                className="text-[11px] font-bold text-primary-400 hover:text-primary-300 flex items-center gap-0.5 group-hover:translate-x-0.5 transition-transform"
              >
                Local Species <ArrowRight size={11} />
              </Link>
            </div>
          </div>

        </div>
      </motion.section>

      {/* ── 5. COMMON INSECTS SHOWCASE (Local species first) ── */}
      <motion.section {...fade(0.14)}>
        <div className="flex items-center justify-between mb-2 sm:mb-4">
          <div>
            <h2 className="section-title text-base sm:text-xl font-bold flex items-center gap-2 flex-wrap">
              <span>Common Insects Near You</span>
              {currentRegion?.name && (
                <span className="text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/25">
                  📍 {currentRegion.name}
                </span>
              )}
            </h2>
            <p className="section-sub text-xs sm:text-sm text-muted">
              {currentRegion?.name
                ? `Prioritizing native species commonly documented in ${currentRegion.name} and surrounding ecological zones`
                : 'Frequently encountered species across Pakistan'
              }
            </p>
          </div>
          <Link to="/common-insects" className="flex items-center gap-1 text-xs sm:text-sm font-semibold text-primary-400 hover:text-primary-300 transition-colors">
            View All <ChevronRight size={14} />
          </Link>
        </div>

        {/* Quick Filter Chip Bar */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-2 mb-3 no-scrollbar">
          <FilterChip
            label="All Species"
            active={!selectedCategory}
            onClick={() => setSelectedCategory(null)}
          />
          {currentRegion?.name && (
            <FilterChip
              label={`📍 ${currentRegion.name} Local`}
              active={selectedCategory === 'Local'}
              onClick={() => setSelectedCategory(selectedCategory === 'Local' ? null : 'Local')}
            />
          )}
          <FilterChip
            label="🚨 High Risk"
            active={selectedCategory === 'Caution'}
            onClick={() => setSelectedCategory(selectedCategory === 'Caution' ? null : 'Caution')}
          />
          <FilterChip
            label="🟡 Moderate"
            active={selectedCategory === 'Monitor'}
            onClick={() => setSelectedCategory(selectedCategory === 'Monitor' ? null : 'Monitor')}
          />
          <FilterChip
            label="🔬 Disease Vector"
            active={selectedCategory === 'Health Vector'}
            onClick={() => setSelectedCategory(selectedCategory === 'Health Vector' ? null : 'Health Vector')}
          />
          <FilterChip
            label="🟢 Safe & Beneficial"
            active={selectedCategory === 'Harmless'}
            onClick={() => setSelectedCategory(selectedCategory === 'Harmless' ? null : 'Harmless')}
          />
        </div>

        {speciesLoading ? (
          <div role="status" aria-label="Loading species">
            <LoadingSkeleton variant="card" count={4} />
          </div>
        ) : speciesError ? (
          <div className="rounded-2xl border border-amber-500/25 bg-amber-500/[0.06] p-6 text-center shadow-tactile-card dark:shadow-tactile-card-dark" role="alert">
            <AlertCircle size={22} className="mx-auto text-amber-700 dark:text-amber-400" aria-hidden="true" />
            <p className="mt-2 text-sm font-bold text-main">Species could not be loaded</p>
            <p className="mt-1 text-xs text-muted">Your other homepage information is still available. Try loading species again.</p>
            <button type="button" onClick={retryHomepageData} className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-xl border border-amber-500/25 bg-card px-4 text-xs font-bold text-main shadow-soft hover:bg-amber-500/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500">
              <RefreshCw size={13} aria-hidden="true" /> Retry species
            </button>
          </div>
        ) : sortedInsects.length === 0 ? (
          <div className="text-center py-10 text-muted bg-surface/50 rounded-2xl border border-surface-divider dark:border-divider/10 text-xs sm:text-sm">
            {selectedCategory ? `No species found matching "${selectedCategory}". Click "All Species" to reset.` : 'No species are available for this view yet.'}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2.5 sm:gap-4 md:grid-cols-3 lg:grid-cols-4 lg:gap-5">
            {sortedInsects.map((ins, i) => {
              const isCommonLocally = checkIsInsectLocal(ins, currentRegion)
              const rawRegions = ins.common_in_regions || []
              const localBadgeText = isCommonLocally
                ? `Common in ${currentRegion.name}`
                : `${rawRegions.length || 1} Region${(rawRegions.length || 1) > 1 ? 's' : ''}`

              return (
                <motion.div
                  key={ins.id}
                  className="tactile-card min-w-0 bg-card rounded-2xl hover:border-emerald-500/40 hover:-translate-y-1 transition-all duration-200 group cursor-pointer flex flex-col overflow-hidden focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary-500"
                  onClick={() => navigate(`/insect/${encodeURIComponent(ins.common_name)}`)}
                  role="link"
                  tabIndex={0}
                  aria-label={`View ${ins.common_name} species profile`}
                  onKeyDown={event => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      navigate(`/insect/${encodeURIComponent(ins.common_name)}`)
                    }
                  }}
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  whileTap={{ scale: 0.98 }}
                  transition={{ delay: 0.15 + i * 0.05 }}
                >
                  <HomeCardImage src={ins.images?.[0]} alt={`${ins.common_name} species`} icon={Bug} emptyLabel="Species photo unavailable">
                    <div className="absolute left-2 sm:left-3 top-2 sm:top-3 z-10"><DangerBadge level={ins.danger_level} size="sm" /></div>
                    {isCommonLocally && (
                      <span className="absolute right-2 sm:right-3 top-2 sm:top-3 z-10 inline-flex items-center gap-1 rounded-full border border-surface-divider dark:border-divider/20 bg-card/90 px-1.5 sm:px-2 py-0.5 text-[8.5px] sm:text-[9px] font-bold text-main shadow-soft backdrop-blur">
                        <MapPin size={10} className="text-emerald-500" /> Local
                      </span>
                    )}
                  </HomeCardImage>

                  {/* Card Content */}
                  <div className="flex flex-1 flex-col justify-between p-2.5 sm:p-4">
                    <div>
                      <div className="flex items-start justify-between gap-1">
                        <h3 className="font-head font-bold text-xs sm:text-base text-main line-clamp-1 group-hover:text-primary-400 transition-colors">
                          {ins.common_name}
                        </h3>
                        {ins.vernacular_names && ins.vernacular_names.length > 0 && (
                          <span className="text-[9.5px] font-urdu font-medium text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-1.5 py-0.2 rounded shrink-0">
                            {ins.vernacular_names[0]}
                          </span>
                        )}
                      </div>
                      <p className="text-muted text-[10.5px] sm:text-xs italic font-normal mt-0.5 line-clamp-1">
                        {ins.scientific_name}
                      </p>
                    </div>

                    {/* Bottom Metadata */}
                    <div className="border-t border-surface-divider dark:border-divider/10 pt-2 sm:pt-2.5 mt-2.5 sm:mt-3 flex items-center justify-between">
                      <div className="flex items-center gap-1 text-[10px] sm:text-xs text-muted min-w-0 pr-1 truncate">
                        <MapPin size={11} className="text-primary-400 shrink-0" />
                        <span className="font-semibold text-main truncate">
                          {localBadgeText}
                        </span>
                      </div>
                      <span className="text-[10px] sm:text-[11px] font-bold text-primary-400 group-hover:translate-x-1 transition-transform shrink-0 flex items-center gap-0.5">
                        <span className="hidden sm:inline">Inspect Profile</span><span className="sm:hidden">Inspect</span> <ArrowRight size={11} />
                      </span>
                    </div>
                  </div>
                </motion.div>
              )
            })}
          </div>
        )}
      </motion.section>

      {/* ── 6. SAFETY & MEDICAL TOOLKITS ── */}
      <motion.section {...fade(0.22)}>
        <div className="flex items-center justify-between mb-3 sm:mb-6">
          <div>
            <h2 className="section-title text-base sm:text-xl font-bold">Safety & Medical Toolkits</h2>
            <p className="section-sub text-xs sm:text-sm text-muted">First-aid protocols and verified clinical supply kits</p>
          </div>
          <Link to="/toolkits" className="flex items-center gap-1 text-xs sm:text-sm font-semibold text-primary-400 hover:text-primary-300 transition-colors">
            View All <ChevronRight size={14} />
          </Link>
        </div>

        {toolkitsLoading ? (
          <div role="status" aria-label="Loading medical toolkits">
            <LoadingSkeleton variant="card" count={4} />
          </div>
        ) : toolkitsError ? (
          <div className="rounded-2xl border border-amber-500/25 bg-amber-500/[0.06] p-5 sm:p-6 text-center shadow-tactile-card dark:shadow-tactile-card-dark" role="alert">
            <AlertCircle size={21} className="mx-auto text-amber-700 dark:text-amber-400" aria-hidden="true" />
            <p className="mt-2 text-sm font-bold text-main">Toolkits could not be loaded</p>
            <p className="mt-1 text-xs text-muted">You can retry here or browse all toolkits.</p>
            <div className="mt-4 flex justify-center gap-2">
              <button type="button" onClick={retryHomepageData} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-amber-500/25 bg-card px-4 text-xs font-bold text-main shadow-soft hover:bg-amber-500/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500">
                <RefreshCw size={13} aria-hidden="true" /> Retry
              </button>
              <Link to="/toolkits" className="inline-flex min-h-10 items-center rounded-xl bg-primary-600 px-4 text-xs font-bold text-white shadow-soft hover:bg-primary-700">Browse toolkits</Link>
            </div>
          </div>
        ) : toolkits.length === 0 ? (
          <div className="text-center py-10 text-muted bg-surface/50 rounded-2xl border border-surface-divider dark:border-divider/10 text-xs sm:text-sm">
            No medical toolkits are available yet.
          </div>
        ) : (
          <div className="home-toolkit-grid grid grid-cols-2 gap-2.5 sm:gap-4 md:grid-cols-3 lg:grid-cols-4 lg:gap-5">
            {toolkits.map((tk, i) => {
              const nameLower = (tk.name || '').toLowerCase()
              const isUrgent = nameLower.includes('anaphylaxis') || nameLower.includes('spider') || nameLower.includes('sting')
              const isVector = nameLower.includes('mosquito') || nameLower.includes('dengue')

              const categoryBadge = isUrgent
                ? { label: 'Bite & Venom', style: 'bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/20' }
                : isVector
                  ? { label: 'Vector Defense', style: 'bg-pink-500/10 text-pink-700 dark:text-pink-400 border-pink-500/20' }
                  : { label: 'Clinical Care', style: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20' }

              return (
                <motion.div
                  key={tk.id}
                  onClick={() => navigate(`/toolkit/${encodeURIComponent(tk.name)}`)}
                  className="tactile-card min-w-0 bg-card rounded-2xl hover:border-emerald-500/40 hover:-translate-y-1 transition-all duration-200 cursor-pointer group flex flex-col overflow-hidden focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary-500"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  whileTap={{ scale: 0.98 }}
                  transition={{ delay: 0.28 + i * 0.07 }}
                  role="link"
                  tabIndex={0}
                  aria-label={`Open ${tk.name} toolkit`}
                  onKeyDown={event => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      navigate(`/toolkit/${encodeURIComponent(tk.name)}`)
                    }
                  }}
                >
                  <HomeCardImage src={tk.image} alt={`${tk.name} toolkit`} icon={Briefcase} emptyLabel="Cover image unavailable">
                    <div className="absolute top-2 sm:top-2.5 inset-x-2 sm:inset-x-2.5 flex items-center justify-between gap-1 z-10 pointer-events-none">
                      <span className={`inline-flex items-center gap-1 text-[8.5px] sm:text-[9.5px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full border backdrop-blur-md truncate max-w-[62%] ${categoryBadge.style}`}>
                        <span className="text-[9px] font-black">✚</span> {categoryBadge.label}
                      </span>
                      <span className="rounded-full border border-surface-divider dark:border-divider/20 bg-card/90 px-1.5 sm:px-2 py-0.5 text-[8.5px] sm:text-[9px] font-bold text-main shadow-soft backdrop-blur shrink-0 whitespace-nowrap">
                        {tk.items?.length || 0} items
                      </span>
                    </div>
                  </HomeCardImage>

                  <div className="flex flex-1 flex-col justify-between p-2.5 sm:p-4">
                    <div>
                      <h3 className="font-head font-bold text-xs sm:text-base text-main mb-1 truncate group-hover:text-primary-400 transition-colors">
                        {tk.name}
                      </h3>
                      {tk.description && (
                        <p className="text-[10.5px] sm:text-xs text-muted leading-relaxed line-clamp-2">
                          {tk.description}
                        </p>
                      )}
                    </div>

                    {/* Supply item preview - dynamic from tk.items */}
                    <div className="mt-2 flex items-center gap-1 flex-wrap">
                      {tk.items?.length > 0 ? tk.items.slice(0, 2).map((sup, sIdx) => (
                        <span key={sIdx} className="text-[9px] sm:text-[10.5px] px-2 py-0.5 rounded-full bg-surface border border-surface-divider dark:border-divider/10 text-muted truncate max-w-[90px] sm:max-w-[120px]">
                          {sup}
                        </span>
                      )) : <span className="text-[9px] sm:text-[10px] text-muted">No supplies listed</span>}
                      {tk.items && tk.items.length > 2 && (
                        <span className="text-[9px] sm:text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 font-bold border border-emerald-500/20">
                          +{tk.items.length - 2}
                        </span>
                      )}
                    </div>

                    <div className="border-t border-surface-divider dark:border-divider/10 pt-2 sm:pt-2.5 mt-2.5 sm:mt-3 flex items-center justify-between text-xs font-semibold text-primary-400">
                      <span className="flex items-center gap-1 text-[10.5px] sm:text-xs text-muted truncate pr-1">
                        <Activity size={12} className="text-emerald-700 dark:text-emerald-500 shrink-0" />
                        <span className="truncate">Verified</span>
                      </span>
                      <span className="text-[10px] sm:text-[11px] font-bold flex items-center gap-0.5 group-hover:translate-x-1 transition-transform shrink-0">
                        <span className="hidden sm:inline">Open Protocol</span><span className="sm:hidden">Open</span> <ArrowRight size={11} />
                      </span>
                    </div>
                  </div>
                </motion.div>
              )
            })}
          </div>
        )}
      </motion.section>

      {/* ── 7. ACCURACY & CLINICAL DISCLAIMER ── */}
      <motion.div {...fade(0.3)} className="flex items-start gap-3 sm:gap-5 rounded-2xl p-4 sm:p-6 bg-amber-500/5 border border-amber-500/15 shadow-sm">
        <AlertTriangle size={22} className="text-amber-700 dark:text-amber-500 flex-shrink-0 mt-0.5 sm:mt-0" />
        <div>
          <p className="text-xs sm:text-sm font-bold uppercase tracking-widest text-amber-700 dark:text-amber-500 mb-1">Accuracy & Medical Notice</p>
          <p className="text-[11px] sm:text-xs text-muted leading-relaxed">
            This AI-powered application is designed as an educational and diagnostic support tool for insect species identification.{' '}
            <strong className="text-main font-semibold">AI classifications should not replace certified medical diagnosis.</strong>{' '}
            If bitten or stung and experiencing respiratory difficulty, rapid swelling, or systemic dizziness, contact emergency services immediately (Rescue 1122).
          </p>
        </div>
      </motion.div>

      {/* ── 8. USER HELP & EMERGENCY ASSISTANCE FOOTER ── */}
      <motion.div {...fade(0.35)} className="flex flex-col sm:flex-row items-center justify-between gap-4 p-4 sm:p-5 rounded-2xl bg-surface/80 border border-primary-500/20 text-xs shadow-sm">
        <div className="flex items-center gap-3 text-center sm:text-left">
          <div className="w-9 h-9 rounded-xl bg-primary-400/10 border border-primary-400/20 flex items-center justify-center text-primary-400 shrink-0 hidden sm:flex">
            <Info size={18} />
          </div>
          <div>
            <h4 className="font-head font-bold text-sm text-main">Need Help or First-Aid Guidance?</h4>
            <p className="text-muted text-[11px] sm:text-xs">Learn how to take clear insect photos, review first-aid kits, or connect with emergency services.</p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
          <Link
            to="/guide"
            className="px-3.5 py-2 rounded-xl bg-primary-400/10 border border-primary-400/25 text-primary-400 hover:bg-primary-400/20 font-bold transition-all text-xs flex items-center gap-1.5"
          >
            How-To Guide <ArrowRight size={13} />
          </Link>
          <a
            href="tel:1122"
            className="px-3.5 py-2 rounded-xl bg-red-500/10 border border-red-500/25 text-red-700  dark:text-red-400 hover:bg-red-500/20 font-bold transition-all text-xs flex items-center gap-1.5"
          >
            <Phone size={13} /> Call 1122
          </a>
        </div>
      </motion.div>
    </div>
  )
}

