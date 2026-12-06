import { useState, useEffect, useCallback, useMemo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useNavigate } from 'react-router-dom'
import {
  Search, Bug, MapPin, ChevronLeft, ChevronRight,
  ShieldAlert, SlidersHorizontal, RefreshCw,
  X, ArrowRight, AlertCircle
} from 'lucide-react'
import axios from 'axios'
import toast from 'react-hot-toast'
import AutocompleteSearch from '../components/AutocompleteSearch'
import { 
  DangerBadge, FilterChip, StatTile, LoadingSkeleton, EmptyState 
} from '../components/common'
import { useLocationContext } from '../contexts/LocationContext'

import { API_BASE } from '../config'
const LIMIT = 12

const DANGER_CATEGORIES = [
  { id: 'all', label: 'All Species' },
  { id: 'High Risk', label: '🚨 Critical & High' },
  { id: 'Disease Vector', label: '🔬 Disease Vectors' },
  { id: 'Safe', label: '🟢 Safe & Pollinators' },
  { id: 'Medium Risk', label: '🟡 Moderate' },
  { id: 'Property Damage', label: '🏚️ Property Pests' },
]

const TAXONOMY_ORDERS = [
  { id: '', label: 'All Insect Orders' },
  { id: 'Diptera', label: 'Diptera (Flies & Mosquitoes)' },
  { id: 'Hymenoptera', label: 'Hymenoptera (Bees, Wasps & Ants)' },
  { id: 'Coleoptera', label: 'Coleoptera (Beetles)' },
  { id: 'Lepidoptera', label: 'Lepidoptera (Butterflies & Moths)' },
  { id: 'Hemiptera', label: 'Hemiptera (True Bugs)' },
  { id: 'Arachnida', label: 'Arachnida (Spiders & Scorpions)' }
]

const SORT_OPTIONS = [
  { id: 'popular', label: 'Most Frequently Scanned' },
  { id: 'severity', label: 'Medical Risk (Highest First)' },
  { id: 'recent', label: 'Recently Documented' },
  { id: 'relevance', label: 'Search Relevance' }
]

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

export default function CommonInsectsPage() {
  const { currentRegion, userCoords } = useLocationContext()
  const [searchQuery, setSearchQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [selectedDanger, setSelectedDanger] = useState('all')
  const [selectedRegion, setSelectedRegion] = useState('')
  const [filterNearMe, setFilterNearMe] = useState(false)
  const [selectedTaxonomy, setSelectedTaxonomy] = useState('')
  const [sortBy, setSortBy] = useState('popular')
  const [page, setPage] = useState(1)
  const [isFilterDrawerOpen, setIsFilterDrawerOpen] = useState(false)

  const [insects, setInsects] = useState([])
  const [totalCount, setTotalCount] = useState(0)
  const [totalPages, setTotalPages] = useState(1)
  const [loading, setLoading] = useState(false)
  const [regionsList, setRegionsList] = useState([])

  const navigate = useNavigate()

  // Sort local species first so Abbottabad / native species always appear at top of catalog
  const sortedInsects = useMemo(() => {
    if (!currentRegion?.name || !Array.isArray(insects)) return insects
    return [...insects].sort((a, b) => {
      const aLocal = checkIsInsectLocal(a, currentRegion) ? 1 : 0
      const bLocal = checkIsInsectLocal(b, currentRegion) ? 1 : 0
      return bLocal - aLocal
    })
  }, [insects, currentRegion])

  // Debounce search keystrokes to prevent request storms
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchQuery)
    }, 250)
    return () => clearTimeout(timer)
  }, [searchQuery])

  // Fetch available regions for filter dropdown
  useEffect(() => {
    const fetchRegions = async () => {
      try {
        const { data } = await axios.get(`${API_BASE}/api/location/regions`)
        setRegionsList(Array.isArray(data) ? data : [])
      } catch (err) {
        console.warn('Could not load regional catalog:', err.message)
      }
    }
    fetchRegions()
  }, [])

  const regionName = currentRegion?.name
  const regionLat = userCoords?.latitude ?? currentRegion?.latitude
  const regionLng = userCoords?.longitude ?? currentRegion?.longitude

  // Main Search & Retrieval Engine
  const fetchSearchResults = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      if (debouncedQuery.trim()) params.append('q', debouncedQuery.trim())
      if (selectedDanger !== 'all') params.append('danger_level', selectedDanger)
      if (selectedTaxonomy) params.append('taxonomy', selectedTaxonomy)

      if (filterNearMe && regionName) {
        params.append('region_name', regionName)
        if (regionLat != null && regionLng != null) {
          params.append('user_lat', regionLat.toString())
          params.append('user_lng', regionLng.toString())
        }
      } else if (selectedRegion) {
        params.append('region_id', selectedRegion)
      }

      params.append('sort_by', sortBy)
      params.append('page', page.toString())
      params.append('limit', LIMIT.toString())

      const { data } = await axios.get(`${API_BASE}/api/search/insects?${params.toString()}`)
      setInsects(data.results || [])
      setTotalCount(data.total || 0)
      setTotalPages(data.total_pages || 1)
    } catch (err) {
      if (axios.isCancel(err) || err?.name === 'CanceledError') return
      console.warn('Search lookup error:', err.message)
      if (debouncedQuery.trim()) {
        toast.error('Search service momentarily unavailable. Showing available catalog.', { id: 'search-error' })
      }
    } finally {
      setLoading(false)
    }
  }, [debouncedQuery, selectedDanger, selectedRegion, filterNearMe, regionName, regionLat, regionLng, selectedTaxonomy, sortBy, page])

  useEffect(() => {
    const t = setTimeout(() => { fetchSearchResults() }, 0)
    return () => clearTimeout(t)
  }, [fetchSearchResults])

  const handleDangerChange = (danger) => {
    setSelectedDanger(danger)
    setPage(1)
  }

  const handleRegionChange = (e) => {
    setSelectedRegion(e.target.value)
    if (filterNearMe) setFilterNearMe(false)
    setPage(1)
  }

  const handleTaxonomyChange = (e) => {
    setSelectedTaxonomy(e.target.value)
    setPage(1)
  }

  const handleSortChange = (e) => {
    setSortBy(e.target.value)
    setPage(1)
  }

  const handleResetFilters = () => {
    setSearchQuery('')
    setSelectedDanger('all')
    setSelectedRegion('')
    setSelectedTaxonomy('')
    setFilterNearMe(false)
    setSortBy('popular')
    setPage(1)
  }

  return (
    <div className="max-w-6xl mx-auto space-y-8 pb-14">
      {/* ── 1. PAGE HEADER & INTRO ── */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700  dark:text-emerald-400">
              Species Catalog
            </span>
          </div>
          <h1 className="font-head font-extrabold text-2xl sm:text-3xl md:text-4xl text-main flex items-center gap-3">
            <Bug size={32} className="text-emerald-700 dark:text-emerald-500 shrink-0" />
            Common Insects Directory
          </h1>
          <p className="text-xs sm:text-sm text-muted mt-1.5 max-w-2xl leading-relaxed">
            Search verified species across Pakistan's ecological zones. Review medical threat classifications, vernacular names, and first-aid protocols.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start md:self-auto">
          <span className="text-xs font-bold px-3 py-1.5 rounded-xl bg-card border border-surface-divider dark:border-divider/10 text-muted shadow-soft">
            {totalCount} Species Documented
          </span>
          <button
            onClick={handleResetFilters}
            className="p-2 rounded-xl bg-card border border-surface-divider dark:border-divider/10 hover:border-emerald-500/30 text-muted hover:text-main transition-colors shadow-soft"
            title="Reset Filters"
          >
            <RefreshCw size={15} />
          </button>
        </div>
      </div>

      {/* ── 2. STATS OVERVIEW: Desktop Bento vs Mobile Micro-Ribbon ── */}
      {/* Mobile Compact Stats Ribbon (<640px) */}
      <div className="sm:hidden flex items-center justify-between px-3 py-2 rounded-xl bg-card border border-surface-divider dark:border-divider/10 text-xs shadow-soft">
        <span className="font-bold text-main flex items-center gap-1">
          <Bug size={14} className="text-emerald-500" />
          <span>{totalCount || '35+'} Species</span>
        </span>
        <span className="text-muted">·</span>
        <span className="font-semibold text-red-500 flex items-center gap-1">
          <ShieldAlert size={13} />
          <span>8 High-Risk</span>
        </span>
        <span className="text-muted">·</span>
        <span className="font-semibold text-emerald-500 flex items-center gap-1 truncate max-w-[120px]">
          <MapPin size={13} />
          <span className="truncate">{currentRegion?.name || 'Local'}</span>
        </span>
      </div>

      {/* Desktop 4-Bento Grid (sm and up) */}
      <div className="hidden sm:grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        <StatTile
          label="Total Catalog"
          value={totalCount || '35+'}
          subtext="Documented species"
          icon={Bug}
          color="emerald"
        />
        <StatTile
          label="High Risk Species"
          value="8"
          subtext="Potentially venomous"
          icon={ShieldAlert}
          color="red"
        />
        <StatTile
          label="Disease Vectors"
          value="5"
          subtext="Mosquitoes & arbovirus"
          icon={AlertCircle}
          color="purple"
        />
        <StatTile
          label="Local To Area"
          value={currentRegion?.name || 'Not set'}
          subtext={currentRegion?.province ? `${currentRegion.province} habitat` : 'Choose a region for local data'}
          icon={MapPin}
          color="cyan"
        />
      </div>

      {/* ── 3. SEARCH & ADVANCED FILTER SUITE ── */}
      <div className="rounded-2xl bg-card border border-surface-divider dark:border-divider/10 shadow-soft p-3.5 sm:p-5 space-y-3 sm:space-y-4">
        {/* Live Search Input with Instant Autocomplete + Mobile Filters Button */}
        <div className="flex items-center gap-2">
          <AutocompleteSearch
            remoteApiUrl={`${API_BASE}/api/search/autocomplete`}
            value={searchQuery}
            onChange={(val) => { setSearchQuery(val); setPage(1); }}
            onSelect={(val, item) => {
              if (item?.common_name) {
                navigate(`/insect/${encodeURIComponent(item.common_name)}`)
              } else {
                setSearchQuery(val)
                setPage(1)
              }
            }}
            placeholder="Search common name, Urdu, or species..."
            icon={Search}
            type="Insect"
          />

          {/* Dedicated Slide-Up Filter Drawer Trigger on Mobile */}
          <button
            type="button"
            onClick={() => setIsFilterDrawerOpen(true)}
            className="sm:hidden px-3.5 py-2.5 rounded-xl bg-surface hover:bg-surface-elevated border border-surface-divider dark:border-divider/10 text-xs font-bold text-main flex items-center gap-1.5 shrink-0 transition-colors shadow-soft"
          >
            <SlidersHorizontal size={14} className="text-emerald-500" />
            <span>Filters</span>
            {((selectedTaxonomy ? 1 : 0) + (selectedRegion ? 1 : 0) + (sortBy !== 'popular' ? 1 : 0)) > 0 && (
              <span className="w-4 h-4 rounded-full bg-emerald-500 text-white text-[10px] flex items-center justify-center font-bold">
                {(selectedTaxonomy ? 1 : 0) + (selectedRegion ? 1 : 0) + (sortBy !== 'popular' ? 1 : 0)}
              </span>
            )}
          </button>
        </div>

        {/* Secondary Filter Controls (Desktop Only; on mobile these live in the Slide-Up Drawer) */}
        <div className="hidden sm:grid sm:grid-cols-3 gap-2.5 pt-1">
          {/* Taxonomy selector */}
          <div className="relative">
            <select
              value={selectedTaxonomy}
              onChange={handleTaxonomyChange}
              className="w-full py-2 px-3 rounded-xl bg-surface border border-surface-divider dark:border-divider/10 text-xs text-main focus:outline-none focus:border-emerald-500 cursor-pointer"
            >
              {TAXONOMY_ORDERS.map(tax => (
                <option key={tax.id} value={tax.id} className="bg-card text-main">
                  {tax.label}
                </option>
              ))}
            </select>
          </div>

          {/* Regional Habitat Selector */}
          <div className="relative">
            <select
              value={selectedRegion}
              onChange={handleRegionChange}
              disabled={filterNearMe}
              className="w-full py-2 px-3 rounded-xl bg-surface border border-surface-divider dark:border-divider/10 text-xs text-main focus:outline-none focus:border-emerald-500 cursor-pointer disabled:opacity-50"
            >
              <option value="" className="bg-card text-main">All Regional Habitats</option>
              {regionsList.map(reg => (
                <option key={reg.id || reg.name} value={reg.id} className="bg-card text-main">
                  {reg.name} ({reg.province || 'Pakistan'})
                </option>
              ))}
            </select>
          </div>

          {/* Sorting Option */}
          <div className="relative">
            <select
              value={sortBy}
              onChange={handleSortChange}
              className="w-full py-2 px-3 rounded-xl bg-surface border border-surface-divider dark:border-divider/10 text-xs text-main focus:outline-none focus:border-emerald-500 cursor-pointer"
            >
              {SORT_OPTIONS.map(opt => (
                <option key={opt.id} value={opt.id} className="bg-card text-main">
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Horizontal Scrollable Filter Chips (Threat Level + Proximity) */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 pt-1 no-scrollbar">
          {/* Near Me Quick Pill */}
          {currentRegion?.name && (
            <button
              onClick={() => {
                setFilterNearMe(!filterNearMe)
                if (!filterNearMe) setSelectedRegion('')
                setPage(1)
              }}
              className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all flex items-center gap-1.5 shrink-0 border cursor-pointer ${
                filterNearMe
                  ? 'bg-emerald-500 text-white border-emerald-400 shadow-md shadow-emerald-500/30'
                  : 'bg-surface border-surface-divider dark:border-divider/10 text-muted hover:text-main'
              }`}
            >
              <MapPin size={12} className={filterNearMe ? 'text-white' : 'text-emerald-500'} />
              <span>Near Me: {currentRegion.name}</span>
            </button>
          )}

          {DANGER_CATEGORIES.map(cat => (
            <FilterChip
              key={cat.id}
              label={cat.label}
              active={selectedDanger === cat.id}
              onClick={() => handleDangerChange(cat.id)}
            />
          ))}
        </div>
      </div>

      {/* Slide-Up Mobile Filter Drawer (<640px) */}
      <AnimatePresence>
        {isFilterDrawerOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 sm:hidden"
              onClick={() => setIsFilterDrawerOpen(false)}
            />
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 280 }}
              className="fixed inset-x-0 bottom-0 z-50 rounded-t-3xl bg-surface border-t border-surface-divider dark:border-divider/10 p-5 space-y-4 max-h-[85vh] overflow-y-auto sm:hidden shadow-2xl"
            >
              <div className="w-12 h-1 rounded-full bg-muted/40 mx-auto -mt-1 mb-2" />
              <div className="flex items-center justify-between pb-2 border-b border-surface-divider dark:border-divider/10">
                <h3 className="font-bold text-base text-main flex items-center gap-2">
                  <SlidersHorizontal size={18} className="text-emerald-500" />
                  Filter Catalog
                </h3>
                <button 
                  onClick={() => setIsFilterDrawerOpen(false)} 
                  className="p-1.5 rounded-full text-muted hover:text-main"
                  aria-label="Close filters"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Taxonomy Order */}
              <div>
                <label className="text-xs font-bold text-muted uppercase tracking-wider block mb-1.5">Taxonomy Order</label>
                <select
                  value={selectedTaxonomy}
                  onChange={handleTaxonomyChange}
                  className="w-full py-2.5 px-3 rounded-xl bg-deep border border-surface-divider dark:border-divider/10 text-xs text-main"
                >
                  {TAXONOMY_ORDERS.map(tax => (
                    <option key={tax.id} value={tax.id}>{tax.label}</option>
                  ))}
                </select>
              </div>

              {/* Regional Habitat */}
              <div>
                <label className="text-xs font-bold text-muted uppercase tracking-wider block mb-1.5">Regional Habitat</label>
                <select
                  value={selectedRegion}
                  onChange={handleRegionChange}
                  disabled={filterNearMe}
                  className="w-full py-2.5 px-3 rounded-xl bg-deep border border-surface-divider dark:border-divider/10 text-xs text-main disabled:opacity-50"
                >
                  <option value="">All Regional Habitats</option>
                  {regionsList.map(reg => (
                    <option key={reg.id || reg.name} value={reg.id}>{reg.name} ({reg.province || 'Pakistan'})</option>
                  ))}
                </select>
              </div>

              {/* Sort Order */}
              <div>
                <label className="text-xs font-bold text-muted uppercase tracking-wider block mb-1.5">Sort Order</label>
                <select
                  value={sortBy}
                  onChange={handleSortChange}
                  className="w-full py-2.5 px-3 rounded-xl bg-deep border border-surface-divider dark:border-divider/10 text-xs text-main"
                >
                  {SORT_OPTIONS.map(opt => (
                    <option key={opt.id} value={opt.id}>{opt.label}</option>
                  ))}
                </select>
              </div>

              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => { handleResetFilters(); setIsFilterDrawerOpen(false); }}
                  className="flex-1 py-3 rounded-xl bg-surface border border-surface-divider dark:border-divider/10 text-xs font-semibold text-muted"
                >
                  Reset
                </button>
                <button
                  type="button"
                  onClick={() => setIsFilterDrawerOpen(false)}
                  className="flex-1 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-white text-xs font-bold shadow-md shadow-emerald-500/30"
                >
                  Apply Filters
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* ── 4. SPECIES CARDS GRID ── */}
      {loading ? (
        <LoadingSkeleton variant="card" count={8} />
      ) : insects.length === 0 ? (
        <EmptyState
          icon={Bug}
          title="No Matching Species Found"
          description={`No recorded insects match your filter criteria ("${searchQuery || selectedDanger}"). Try searching for broader terms or clearing your filters.`}
          actionLabel="Reset All Filters"
          onAction={handleResetFilters}
        />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4 lg:gap-5">
            {sortedInsects.map((ins, i) => {
              const isLocal = checkIsInsectLocal(ins, currentRegion)
              const rawRegions = ins.common_in_regions || []
              const localBadgeText = isLocal 
                ? `Common in ${currentRegion.name}` 
                : `${rawRegions.length || 1} Region${(rawRegions.length || 1) > 1 ? 's' : ''}`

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
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  whileTap={{ scale: 0.98 }}
                  transition={{ delay: i * 0.03 }}
                  onClick={() => navigate(`/insect/${encodeURIComponent(ins.common_name)}`)}
                  className="tactile-card min-w-0 rounded-2xl bg-card hover:border-emerald-500/40 hover:-translate-y-1 transition-all duration-200 group cursor-pointer flex flex-col justify-between overflow-hidden"
                >
                  {/* Photo area with clinical threat badge */}
                  <div className="aspect-[16/10] sm:aspect-[4/3] bg-surface relative overflow-hidden flex items-center justify-center">
                    {imgSrc ? (
                      <img
                        src={imgSrc}
                        alt={ins.common_name}
                        loading="lazy"
                        className="w-full h-full object-cover transform group-hover:scale-105 transition-transform duration-500"
                        onError={(e) => {
                          e.target.style.display = 'none'
                          if (e.target.nextSibling) e.target.nextSibling.style.display = 'flex'
                        }}
                      />
                    ) : null}
                    
                    <div 
                      className={`w-full h-full bg-gradient-to-br from-emerald-500/5 via-surface to-teal-500/10 flex flex-col items-center justify-center p-3 text-emerald-800 dark:text-emerald-300 ${imgSrc ? 'hidden' : 'flex'}`}
                    >
                      <span className="flex h-10 w-10 sm:h-12 sm:w-12 items-center justify-center rounded-2xl border border-surface-divider dark:border-divider/15 bg-card/85 shadow-soft mb-1">
                        <Bug size={22} className="text-emerald-600 dark:text-emerald-400" />
                      </span>
                      <span className="text-[9.5px] sm:text-[10.5px] font-semibold text-muted tracking-tight">Specimen Profile</span>
                    </div>

                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent pointer-events-none z-[5]" />

                    {/* Threat Badge */}
                    <div className="absolute top-2 sm:top-2.5 left-2 sm:left-2.5 z-10">
                      <DangerBadge level={ins.danger_level} size="sm" />
                    </div>

                    {/* Local Proximity Badge */}
                    {isLocal && (
                      <div className="absolute top-2 sm:top-2.5 right-2 sm:right-2.5 z-10">
                        <span className="backdrop-blur-md bg-card/90 text-main border border-surface-divider dark:border-divider/20 shadow-soft text-[8.5px] sm:text-[9px] font-bold px-1.5 sm:px-2 py-0.5 rounded-full flex items-center gap-1">
                          📍 Local
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Body Content */}
                  <div className="p-2.5 sm:p-4 flex-1 flex flex-col justify-between">
                    <div>
                      <div className="flex items-start justify-between gap-1">
                        <h3 className="font-head font-bold text-xs sm:text-base text-main group-hover:text-primary-400 transition-colors line-clamp-1">
                          {ins.common_name}
                        </h3>
                        {ins.vernacular_names && ins.vernacular_names.length > 0 && (
                          <span className="text-[9.5px] font-urdu font-medium text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-1.5 py-0.2 rounded shrink-0">
                            {ins.vernacular_names[0]}
                          </span>
                        )}
                      </div>

                      <p className="text-[10.5px] sm:text-xs text-muted italic line-clamp-1 mt-0.5">
                        {ins.scientific_name}
                      </p>

                      {/* Taxonomy Order tag */}
                      {ins.taxonomy?.order && (
                        <div className="mt-2 flex items-center gap-1">
                          <span className="text-[9px] sm:text-[10px] font-semibold text-muted bg-surface px-1.5 sm:px-2 py-0.5 rounded-full border border-surface-divider dark:border-divider/10 truncate">
                            {ins.taxonomy.order}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Bottom Metadata & CTA */}
                    <div className="pt-2 sm:pt-2.5 mt-2.5 sm:mt-3 border-t border-surface-divider dark:border-divider/10 flex items-center justify-between text-xs">
                      <div className="flex items-center gap-1 text-muted text-[10px] sm:text-[11px] min-w-0 pr-1 truncate">
                        <MapPin size={11} className="text-primary-400 shrink-0" />
                        <span className="truncate">{localBadgeText}</span>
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

          {/* ── 5. PAGINATION CONTROLS ── */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-surface-divider dark:border-divider/10 pt-6">
              <span className="text-xs text-muted">
                Showing Page <strong className="text-main">{page}</strong> of <strong className="text-main">{totalPages}</strong>
              </span>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => { setPage(p => Math.max(1, p - 1)); window.scrollTo({ top: 180, behavior: 'smooth' }); }}
                  disabled={page === 1}
                  className="p-2 rounded-xl border border-surface-divider dark:border-divider/10 bg-card text-main disabled:opacity-30 hover:bg-surface transition-all shadow-soft"
                  aria-label="Previous Page"
                >
                  <ChevronLeft size={18} />
                </button>

                <div className="flex items-center gap-1">
                  {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => {
                    if (
                      p === 1 || 
                      p === totalPages || 
                      (p >= page - 1 && p <= page + 1)
                    ) {
                      return (
                        <button
                          key={p}
                          type="button"
                          onClick={() => { setPage(p); window.scrollTo({ top: 180, behavior: 'smooth' }); }}
                          className={`w-8 h-8 rounded-lg text-xs font-bold transition-all ${
                            page === p
                              ? 'bg-emerald-500 text-white shadow-glow-safe'
                              : 'text-muted hover:text-main hover:bg-surface'
                          }`}
                        >
                          {p}
                        </button>
                      )
                    }
                    if (p === page - 2 || p === page + 2) {
                      return <span key={p} className="text-xs text-muted px-1">...</span>
                    }
                    return null
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => { setPage(p => Math.min(totalPages, p + 1)); window.scrollTo({ top: 180, behavior: 'smooth' }); }}
                  disabled={page === totalPages}
                  className="p-2 rounded-xl border border-surface-divider dark:border-divider/10 bg-card text-main disabled:opacity-30 hover:bg-surface transition-all shadow-soft"
                  aria-label="Next Page"
                >
                  <ChevronRight size={18} />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
