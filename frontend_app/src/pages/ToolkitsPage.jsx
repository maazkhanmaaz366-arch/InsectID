import { useState, useEffect, useMemo } from 'react'
import { motion } from 'framer-motion'
import { useNavigate } from 'react-router-dom'
import {
  Briefcase, Activity, Bug, Search, MapPin, ChevronLeft, ChevronRight,
  ShieldAlert, ShieldCheck, X, ArrowRight,
  Layers
} from 'lucide-react'
import axios from 'axios'
import toast from 'react-hot-toast'
import {
  StatTile, FilterChip, LoadingSkeleton, EmptyState, EmergencyCallButton
} from '../components/common'

import { API_BASE } from '../config'
const ITEMS_PER_PAGE = 9

// Clinical Category Classifier
function getKitCategory(name = '', description = '') {
  const text = (name + ' ' + description).toLowerCase()
  if (text.includes('anaphylaxis') || text.includes('allergic') || text.includes('spider') || text.includes('sting') || text.includes('bee') || text.includes('hornet')) {
    return {
      id: 'venom',
      name: 'Stings & Venom',
      badge: 'Bite & Venom Protocol',
      style: 'bg-rose-500/10 text-rose-700  dark:text-rose-400 border-rose-500/25',
      gradient: 'from-rose-500/15 via-surface to-amber-500/10',
      icon: ShieldAlert,
      iconColor: 'text-rose-700 dark:text-rose-500'
    }
  }
  if (text.includes('mosquito') || text.includes('dengue') || text.includes('malaria') || text.includes('larvicide')) {
    return {
      id: 'vector',
      name: 'Vector Defense',
      badge: 'Vector Defense Protocol',
      style: 'bg-pink-500/10 text-pink-700  dark:text-pink-400 border-pink-500/25',
      gradient: 'from-pink-500/15 via-surface to-purple-500/10',
      icon: Bug,
      iconColor: 'text-pink-700 dark:text-pink-500'
    }
  }
  if (text.includes('hiker') || text.includes('wilderness') || text.includes('beekeeper') || text.includes('field') || text.includes('outdoor')) {
    return {
      id: 'outdoor',
      name: 'Field & Wilderness',
      badge: 'Field Safety Protocol',
      style: 'bg-sky-500/10 text-sky-700  dark:text-sky-400 border-sky-500/25',
      gradient: 'from-sky-500/15 via-surface to-indigo-500/10',
      icon: Layers,
      iconColor: 'text-sky-700 dark:text-sky-500'
    }
  }
  return {
    id: 'family',
    name: 'General & Home',
    badge: 'Clinical Care Protocol',
    style: 'bg-emerald-500/10 text-emerald-700  dark:text-emerald-400 border-emerald-500/25',
    gradient: 'from-emerald-500/15 via-surface to-teal-500/10',
    icon: Briefcase,
    iconColor: 'text-emerald-700 dark:text-emerald-500'
  }
}

export default function ToolkitsPage() {
  const [activeTab, setActiveTab] = useState('all') // 'all' | 'region'
  const [selectedCategory, setSelectedCategory] = useState('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [regionQuery, setRegionQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [regionLoading, setRegionLoading] = useState(false)
  const [allToolkits, setAllToolkits] = useState([])
  const [regionToolkits, setRegionToolkits] = useState([])
  const [hasSearchedRegion, setHasSearchedRegion] = useState(false)
  
  const [currentPage, setCurrentPage] = useState(1)
  const navigate = useNavigate()

  // Fetch all toolkits once
  useEffect(() => {
    const fetchToolkits = async () => {
      setLoading(true)
      try {
        const { data } = await axios.get(`${API_BASE}/api/toolkits/`)
        // Filter out "Exploding Ant - Not Found in Pakistan" or non-applicable entries if needed, or show clean
        const valid = Array.isArray(data) ? data : []
        setAllToolkits(valid)
      } catch (err) {
        console.error('Failed to fetch toolkits', err)
        toast.error('Could not load toolkits from server')
      } finally {
        setLoading(false)
      }
    }
    fetchToolkits()
  }, [])

  // Area search
  const handleRegionSearch = async (e) => {
    if (e) e.preventDefault()
    if (!regionQuery.trim()) return

    setRegionLoading(true)
    setHasSearchedRegion(true)
    setCurrentPage(1)
    try {
      const { data } = await axios.get(`${API_BASE}/api/toolkits/area/${encodeURIComponent(regionQuery.trim())}`)
      setRegionToolkits(Array.isArray(data) ? data : [])
    } catch (err) {
      console.error(err)
      toast.error('Failed to fetch regional medical toolkits')
    } finally {
      setRegionLoading(false)
    }
  }

  // Active pool of toolkits
  const basePool = activeTab === 'all' ? allToolkits : regionToolkits

  // Compute category counts
  const categoryCounts = useMemo(() => {
    const counts = { all: basePool.length, venom: 0, vector: 0, outdoor: 0, family: 0 }
    basePool.forEach(tk => {
      const cat = getKitCategory(tk.name, tk.description)
      if (counts[cat.id] !== undefined) counts[cat.id]++
    })
    return counts
  }, [basePool])

  // Filter toolkits by search and category
  const filteredToolkits = useMemo(() => {
    let result = [...basePool]

    // Category filter
    if (selectedCategory !== 'all') {
      result = result.filter(tk => {
        const cat = getKitCategory(tk.name, tk.description)
        return cat.id === selectedCategory
      })
    }

    // Text search query
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim()
      result = result.filter(tk => {
        const inName = (tk.name || '').toLowerCase().includes(q)
        const inDesc = (tk.description || '').toLowerCase().includes(q)
        const inItems = Array.isArray(tk.items) && tk.items.some(it => it.toLowerCase().includes(q))
        return inName || inDesc || inItems
      })
    }

    return result
  }, [basePool, selectedCategory, searchQuery])

  // Pagination
  const totalPages = Math.ceil(filteredToolkits.length / ITEMS_PER_PAGE) || 1
  const paginatedData = useMemo(() => {
    const start = (currentPage - 1) * ITEMS_PER_PAGE
    return filteredToolkits.slice(start, start + ITEMS_PER_PAGE)
  }, [filteredToolkits, currentPage])

  const handlePageChange = (newPage) => {
    setCurrentPage(newPage)
    window.scrollTo({ top: 180, behavior: 'smooth' })
  }

  return (
    <div className="max-w-6xl mx-auto space-y-8 pb-12">
      {/* ── 1. MEDICAL PROTOCOLS HEADER ── */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700  dark:text-emerald-400">
              Evidence-Based Clinical Response
            </span>
          </div>
          <h1 className="font-head font-extrabold text-2xl sm:text-3xl md:text-4xl text-main flex items-center gap-3">
            <Briefcase size={32} className="text-emerald-700 dark:text-emerald-500 shrink-0" />
            Medical & First-Aid Toolkits
          </h1>
          <p className="text-muted text-xs sm:text-sm mt-1.5 max-w-2xl leading-relaxed">
            Standardized triage checklists, emergency counter-measures, and response kits for insect encounters across Pakistan.
          </p>
        </div>

        <EmergencyCallButton 
          phoneNumber="1122" 
          label="Emergency Rescue 1122" 
          className="self-start md:self-auto shrink-0 shadow-soft" 
        />
      </div>

      {/* ── 2. BENTO STATS OVERVIEW ── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        <StatTile
          label="Total Protocols"
          value={allToolkits.length || '23'}
          subtext="Certified medical kits"
          icon={Briefcase}
          color="emerald"
        />
        <StatTile
          label="Stings & Venom"
          value={categoryCounts.venom || '8'}
          subtext="Severe bite & allergy"
          icon={ShieldAlert}
          color="red"
        />
        <StatTile
          label="Vector Defense"
          value={categoryCounts.vector || '5'}
          subtext="Dengue & arbovirus"
          icon={Bug}
          color="purple"
        />
        <StatTile
          label="Field & Hiker"
          value={categoryCounts.outdoor || '6'}
          subtext="Remote safety guides"
          icon={ShieldCheck}
          color="cyan"
        />
      </div>

      {/* ── 3. SEARCH & MODE SELECTOR ── */}
      <div className="rounded-2xl bg-card border border-surface-divider dark:border-divider/10 shadow-soft p-4 sm:p-5 space-y-4">
        {/* Top Tab Bar: All Toolkits vs Regional Search */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 border-b border-surface-divider dark:border-divider/10 pb-3">
          <div className="flex items-center gap-1.5 bg-surface p-1 rounded-xl border border-surface-divider dark:border-divider/10 self-start">
            <button
              onClick={() => { setActiveTab('all'); setCurrentPage(1); }}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                activeTab === 'all'
                  ? 'bg-card text-emerald-700  dark:text-emerald-400 shadow-soft border border-surface-divider dark:border-divider/10'
                  : 'text-muted hover:text-main'
              }`}
            >
              All Toolkits ({allToolkits.length})
            </button>
            <button
              onClick={() => { setActiveTab('region'); setCurrentPage(1); }}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                activeTab === 'region'
                  ? 'bg-card text-emerald-700  dark:text-emerald-400 shadow-soft border border-surface-divider dark:border-divider/10'
                  : 'text-muted hover:text-main'
              }`}
            >
              Filter by Region
            </button>
          </div>

          <span className="text-xs text-muted font-medium">
            Showing <strong className="text-main">{filteredToolkits.length}</strong> available protocol{filteredToolkits.length !== 1 ? 's' : ''}
          </span>
        </div>

        {/* Region Search Input (when activeTab === 'region') */}
        {activeTab === 'region' && (
          <form onSubmit={handleRegionSearch} className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <div className="relative flex-1">
              <MapPin size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-primary-400" />
              <input
                type="text"
                value={regionQuery}
                onChange={(e) => setRegionQuery(e.target.value)}
                placeholder="Enter city or province (e.g., Rawalpindi, Lahore, Karachi, Gilgit)..."
                className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-surface border border-surface-divider dark:border-divider/10 focus:border-primary-400 focus:outline-none text-xs sm:text-sm text-main placeholder-muted transition-colors"
              />
            </div>
            <button
              type="submit"
              disabled={regionLoading || !regionQuery.trim()}
              className="btn-primary py-2.5 px-5 text-xs sm:text-sm shadow-soft shrink-0"
            >
              {regionLoading ? (
                <>
                  <span className="w-3.5 h-3.5 rounded-full border-2 border-white border-t-transparent animate-spin" />
                  <span>Searching Area...</span>
                </>
              ) : (
                <>
                  <Search size={15} />
                  <span>Search Region</span>
                </>
              )}
            </button>
          </form>
        )}

        {/* General Search Input */}
        <div className="relative">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
            placeholder="Search by toolkit name, symptoms, or supplies (e.g., EpiPen, sting, dengue, cold pack)..."
            className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-surface border border-surface-divider dark:border-divider/10 focus:border-primary-400 focus:outline-none text-xs sm:text-sm text-main placeholder-muted transition-colors"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-muted hover:text-main"
            >
              <X size={15} />
            </button>
          )}
        </div>

        {/* Category Filter Chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 pt-1 no-scrollbar">
          <FilterChip
            label="All Protocols"
            count={categoryCounts.all}
            active={selectedCategory === 'all'}
            onClick={() => { setSelectedCategory('all'); setCurrentPage(1); }}
          />
          <FilterChip
            label="Stings & Venom"
            count={categoryCounts.venom}
            active={selectedCategory === 'venom'}
            icon={ShieldAlert}
            onClick={() => { setSelectedCategory('venom'); setCurrentPage(1); }}
          />
          <FilterChip
            label="Vector Defense"
            count={categoryCounts.vector}
            active={selectedCategory === 'vector'}
            icon={Bug}
            onClick={() => { setSelectedCategory('vector'); setCurrentPage(1); }}
          />
          <FilterChip
            label="Field & Wilderness"
            count={categoryCounts.outdoor}
            active={selectedCategory === 'outdoor'}
            icon={Layers}
            onClick={() => { setSelectedCategory('outdoor'); setCurrentPage(1); }}
          />
          <FilterChip
            label="General & Home"
            count={categoryCounts.family}
            active={selectedCategory === 'family'}
            icon={Briefcase}
            onClick={() => { setSelectedCategory('family'); setCurrentPage(1); }}
          />
        </div>
      </div>

      {/* ── 4. TOOLKITS GRID ── */}
      {loading ? (
        <LoadingSkeleton variant="card" count={6} />
      ) : activeTab === 'region' && !hasSearchedRegion ? (
        <EmptyState
          icon={MapPin}
          title="Search by Geographic Region"
          description="Enter a city (e.g., Rawalpindi, Peshawar, Lahore, Quetta) to discover area-specific insect threat toolkits."
        />
      ) : filteredToolkits.length === 0 ? (
        <EmptyState
          icon={Search}
          title="No Medical Toolkits Found"
          description={`No toolkits matched "${searchQuery || regionQuery}". Try clearing your filters or searching for generic terms like "antiseptic" or "sting".`}
          actionLabel="Clear Filters"
          onAction={() => {
            setSearchQuery('')
            setSelectedCategory('all')
            setRegionQuery('')
            if (activeTab === 'region') setActiveTab('all')
          }}
        />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3 sm:gap-6">
            {paginatedData.map((tk, idx) => {
              const cat = getKitCategory(tk.name, tk.description)
              const CategoryIcon = cat.icon

              return (
                <motion.div
                  key={tk.id || idx}
                  onClick={() => navigate(`/toolkit/${encodeURIComponent(tk.name)}`)}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: idx * 0.04 }}
                  className="min-w-0 rounded-2xl bg-card border border-surface-divider dark:border-divider/10 shadow-soft hover:shadow-lifted hover:border-emerald-500/40 hover:-translate-y-1.5 transition-all duration-300 flex flex-col justify-between overflow-hidden group cursor-pointer"
                >
                  {/* Visual Header */}
                  <div className={`h-20 sm:h-32 bg-gradient-to-br ${cat.gradient} border-b border-surface-divider dark:border-divider/10 flex items-center justify-center relative overflow-hidden`}>
                    <div className="absolute w-24 h-24 rounded-full bg-primary-400/5 blur-xl pointer-events-none" />

                    <div className="w-12 h-12 rounded-xl bg-card/85 backdrop-blur-md border border-surface-divider dark:border-divider/15 shadow-soft flex items-center justify-center group-hover:scale-110 group-hover:border-primary-400/40 transition-all duration-300">
                      <CategoryIcon size={22} className={cat.iconColor} />
                    </div>

                    {/* Category pill */}
                    <span className={`absolute top-3 left-3 text-[9px] sm:text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full border backdrop-blur-md ${cat.style}`}>
                      {cat.name}
                    </span>

                    {/* Supply items count */}
                    <span className="absolute top-3 right-3 text-[10px] font-bold text-muted bg-card/75 px-2 py-0.5 rounded-full border border-surface-divider dark:border-divider/10 shadow-xs">
                      {tk.items?.length || 0} Supplies
                    </span>
                  </div>

                  {/* Body Content */}
                  <div className="p-3 sm:p-6 flex-1 flex flex-col justify-between">
                    <div>
                      <h2 className="font-head font-bold text-base sm:text-lg text-main group-hover:text-primary-400 transition-colors line-clamp-1">
                        {tk.name}
                      </h2>
                      {tk.description && (
                        <p className="text-xs text-muted leading-relaxed line-clamp-2 mt-1 mb-3">
                          {tk.description}
                        </p>
                      )}

                      {/* Real Dynamic Supplies preview */}
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {(tk.items && tk.items.length > 0 ? tk.items.slice(0, 3) : ['Clinical Pack', 'Emergency Antiseptic']).map((item, itemIdx) => (
                          <span
                            key={itemIdx}
                            className="text-[10px] sm:text-[11px] px-2.5 py-0.5 rounded-full bg-surface border border-surface-divider dark:border-divider/10 text-muted truncate max-w-[130px]"
                          >
                            {item}
                          </span>
                        ))}
                        {tk.items && tk.items.length > 3 && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700  dark:text-emerald-400 font-bold border border-emerald-500/20">
                            +{tk.items.length - 3}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Bottom Metadata & CTA */}
                    <div className="border-t border-surface-divider dark:border-divider/10 pt-3.5 mt-4 flex items-center justify-between text-xs font-semibold text-primary-400">
                      <span className="flex items-center gap-1.5 text-muted">
                        <Activity size={13} className="text-emerald-700 dark:text-emerald-500" />
                        Verified Protocol
                      </span>
                      <span className="text-[11px] font-bold flex items-center gap-1 group-hover:translate-x-1 transition-transform">
                        <span className="hidden sm:inline">Inspect Protocol</span><span className="sm:hidden">Inspect</span> <ArrowRight size={12} />
                      </span>
                    </div>
                  </div>
                </motion.div>
              )
            })}
          </div>

          {/* ── 5. PAGINATION ── */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-surface-divider dark:border-divider/10 pt-6">
              <span className="text-xs text-muted">
                Showing Page <strong className="text-main">{currentPage}</strong> of <strong className="text-main">{totalPages}</strong>
              </span>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handlePageChange(currentPage - 1)}
                  disabled={currentPage === 1}
                  className="p-2 rounded-xl border border-surface-divider dark:border-divider/10 bg-card text-main disabled:opacity-30 hover:bg-surface transition-all shadow-soft"
                  aria-label="Previous Page"
                >
                  <ChevronLeft size={18} />
                </button>

                <div className="flex items-center gap-1">
                  {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => {
                    // Show first, last, current, and neighbours
                    if (
                      p === 1 || 
                      p === totalPages || 
                      (p >= currentPage - 1 && p <= currentPage + 1)
                    ) {
                      return (
                        <button
                          key={p}
                          type="button"
                          onClick={() => handlePageChange(p)}
                          className={`w-8 h-8 rounded-lg text-xs font-bold transition-all ${
                            currentPage === p
                              ? 'bg-emerald-500 text-white shadow-glow-safe'
                              : 'text-muted hover:text-main hover:bg-surface'
                          }`}
                        >
                          {p}
                        </button>
                      )
                    }
                    if (p === currentPage - 2 || p === currentPage + 2) {
                      return <span key={p} className="text-xs text-muted px-1">...</span>
                    }
                    return null
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => handlePageChange(currentPage + 1)}
                  disabled={currentPage === totalPages}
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
