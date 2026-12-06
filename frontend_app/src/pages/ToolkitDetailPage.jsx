import { useState, useEffect, useMemo } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  Briefcase, Bug, ShieldAlert, ShieldCheck, Activity,
  AlertTriangle, Printer, Check
} from 'lucide-react'
import axios from 'axios'
import { 
  BackButton, EmergencyCallButton, TrustSignalBar, LoadingSkeleton, EmptyState 
} from '../components/common'

import { API_BASE } from '../config'

// Clinical supply rationale generator for items
function getSupplyRationale(item = '') {
  const lower = item.toLowerCase()
  if (lower.includes('epipen') || lower.includes('epinephrine')) {
    return {
      purpose: 'Systemic Anaphylaxis Reversal',
      description: 'Intramuscular alpha/beta-agonist countering airway constriction and severe vascular collapse.',
      critical: true
    }
  }
  if (lower.includes('antihistamine') || lower.includes('cetirizine') || lower.includes('diphenhydramine')) {
    return {
      purpose: 'Histamine H1 Blockade',
      description: 'Suppresses acute mast-cell histamine release, mitigating localized hives, swelling, and pruritus.',
      critical: false
    }
  }
  if (lower.includes('prednisolone') || lower.includes('steroid')) {
    return {
      purpose: 'Delayed Inflammatory Control',
      description: 'Systemic corticosteroid preventing secondary phase biphasic inflammatory flare-ups.',
      critical: true
    }
  }
  if (lower.includes('cold') || lower.includes('ice pack') || lower.includes('gel pack')) {
    return {
      purpose: 'Vasoconstriction & Analgesia',
      description: 'Constricts superficial capillaries to slow venom migration and numb acute localized nociceptive pain.',
      critical: false
    }
  }
  if (lower.includes('crepe') || lower.includes('bandage') || lower.includes('gauze') || lower.includes('tape')) {
    return {
      purpose: 'Pressure Immobilization',
      description: 'Standardized lymphatic compression to trap venom within the extremity without arterial occlusion.',
      critical: false
    }
  }
  if (lower.includes('antiseptic') || lower.includes('dettol') || lower.includes('povidone') || lower.includes('iodine') || lower.includes('wipe')) {
    return {
      purpose: 'Topical Sterilization',
      description: 'Eliminates opportunistic dermal microbes preventing secondary bacterial cellulitis.',
      critical: false
    }
  }
  if (lower.includes('calamine') || lower.includes('hydrocortisone') || lower.includes('cream') || lower.includes('ointment')) {
    return {
      purpose: 'Dermal Soothing & Barrier',
      description: 'Cools the stratum corneum and suppresses localized cytokine-driven inflammatory cascade.',
      critical: false
    }
  }
  if (lower.includes('paracetamol') || lower.includes('calpol')) {
    return {
      purpose: 'Safe Antipyretic & Analgesic',
      description: 'Relieves fever and pain without elevating hemorrhage risks (avoid aspirin/ibuprofen in dengue suspects).',
      critical: false
    }
  }
  if (lower.includes('deet') || lower.includes('picaridin') || lower.includes('permethrin') || lower.includes('repellent')) {
    return {
      purpose: 'Olfactory Vector Deterrent',
      description: 'Blinds mosquito chemical antennal receptors, halting biting and arbovirus transmission vectors.',
      critical: false
    }
  }
  if (lower.includes('larvicide')) {
    return {
      purpose: 'Breeding Site Disruption',
      description: 'Biological insect growth regulator preventing aquatic larvae metamorphosis into adult vectors.',
      critical: false
    }
  }
  if (lower.includes('tweezers') || lower.includes('scraper') || lower.includes('sting removal')) {
    return {
      purpose: 'Aseptic Stinger Extraction',
      description: 'Allows lateral scraping to dislodge stingers without puncturing venom sacs.',
      critical: false
    }
  }
  if (lower.includes('thermometer')) {
    return {
      purpose: 'Core Pyrexia Monitoring',
      description: 'Tracks onset of acute febrile spikes indicating vector-borne viral replication.',
      critical: false
    }
  }
  if (lower.includes('ors')) {
    return {
      purpose: 'Hydration & Electrolyte Support',
      description: 'Prevents circulatory hypovolemia caused by heat, toxin-induced nausea, or acute fevers.',
      critical: false
    }
  }
  return {
    purpose: 'Clinical Response Component',
    description: 'Essential verified material supporting specialized emergency response and decontamination.',
    critical: false
  }
}

// Category classification
function getToolkitCategory(name = '', description = '') {
  const text = (name + ' ' + description).toLowerCase()
  if (text.includes('anaphylaxis') || text.includes('spider') || text.includes('sting') || text.includes('allergic')) {
    return {
      label: 'Emergency Venom Protocol',
      style: 'bg-rose-500/10 text-rose-700  dark:text-rose-400 border-rose-500/25',
      gradient: 'from-rose-500/15 via-surface to-amber-500/10',
      icon: ShieldAlert,
      isCritical: true
    }
  }
  if (text.includes('mosquito') || text.includes('dengue') || text.includes('malaria')) {
    return {
      label: 'Vector Disease Defense',
      style: 'bg-pink-500/10 text-pink-700  dark:text-pink-400 border-pink-500/25',
      gradient: 'from-pink-500/15 via-surface to-purple-500/10',
      icon: Bug,
      isCritical: false
    }
  }
  if (text.includes('hiker') || text.includes('wilderness') || text.includes('beekeeper')) {
    return {
      label: 'Wilderness & Field Safety',
      style: 'bg-sky-500/10 text-sky-700  dark:text-sky-400 border-sky-500/25',
      gradient: 'from-sky-500/15 via-surface to-indigo-500/10',
      icon: Briefcase,
      isCritical: false
    }
  }
  return {
    label: 'Standard First-Aid Kit',
    style: 'bg-emerald-500/10 text-emerald-700  dark:text-emerald-400 border-emerald-500/25',
    gradient: 'from-emerald-500/15 via-surface to-teal-500/10',
    icon: Activity,
    isCritical: false
  }
}

export default function ToolkitDetailPage() {
  const { name } = useParams()
  const navigate = useNavigate()

  const [toolkit, setToolkit] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [errorType, setErrorType] = useState('missing')
  const [retryKey, setRetryKey] = useState(0)
  const [checkedItems, setCheckedItems] = useState({})

  useEffect(() => {
    const fetchToolkit = async () => {
      setLoading(true)
      setError(null)
      try {
        const { data } = await axios.get(`${API_BASE}/api/toolkits/name/${encodeURIComponent(name)}`)
        setToolkit(data)
        // Reset checklist state
        setCheckedItems({})
      } catch (err) {
        console.error(err)
        if (err.response?.status === 404) {
          setErrorType('missing')
          setError('This medical toolkit does not exist or has been removed.')
        } else {
          setErrorType('network')
          setError('We couldn’t reach the toolkit service. Check your connection and try again.')
        }
      } finally {
        setLoading(false)
      }
    }
    fetchToolkit()
  }, [name, retryKey])

  const toggleCheck = (idx) => {
    setCheckedItems(prev => ({
      ...prev,
      [idx]: !prev[idx]
    }))
  }

  const itemsList = useMemo(() => {
    return Array.isArray(toolkit?.items) ? toolkit.items : []
  }, [toolkit])

  const checkedCount = useMemo(() => {
    return Object.values(checkedItems).filter(Boolean).length
  }, [checkedItems])

  const progressPercent = useMemo(() => {
    if (!itemsList.length) return 0
    return Math.round((checkedCount / itemsList.length) * 100)
  }, [checkedCount, itemsList])

  const handleSelectAll = () => {
    const next = {}
    itemsList.forEach((_, i) => { next[i] = true })
    setCheckedItems(next)
  }

  const handleResetChecklist = () => {
    setCheckedItems({})
  }

  const handlePrint = () => {
    window.print()
  }

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto space-y-6 pb-12">
        <BackButton to="/toolkits" label="Back to Toolkits" />
        <LoadingSkeleton variant="hero" count={1} />
        <LoadingSkeleton variant="card" count={4} />
      </div>
    )
  }

  if (error || !toolkit) {
    return (
      <div className="max-w-4xl mx-auto space-y-6 pb-12">
        <BackButton to="/toolkits" label="Back to Toolkits" />
        <EmptyState
          icon={AlertTriangle}
          title={errorType === 'network' ? 'Toolkit unavailable' : 'Toolkit not found'}
          description={error || "The requested medical response kit doesn't exist or has been relocated."}
          actionLabel={errorType === 'network' ? 'Try again' : 'View All Toolkits'}
          onAction={errorType === 'network' ? () => setRetryKey(value => value + 1) : () => navigate('/toolkits')}
        />
      </div>
    )
  }

  const cat = getToolkitCategory(toolkit.name, toolkit.description)

  return (
    <div className="max-w-5xl mx-auto space-y-8 pb-16">
      {/* ── 1. TOP NAV & EMERGENCY CLUSTER ── */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <BackButton to="/toolkits" label="Back to All Toolkits" />

        <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
          <button
            type="button"
            onClick={handlePrint}
            className="p-2.5 rounded-xl border border-surface-divider dark:border-divider/10 bg-card hover:bg-surface text-muted hover:text-main transition-colors shadow-soft flex items-center gap-1.5 text-xs font-semibold"
            title="Print or Save Checklist"
          >
            <Printer size={15} />
            <span className="hidden sm:inline">Print Protocol</span>
          </button>

          <EmergencyCallButton 
            phoneNumber="1122" 
            label="Call Rescue 1122" 
            className="shadow-soft"
          />
        </div>
      </div>

      {/* ── 2. HERO CLINICAL COCKPIT ── */}
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        className="rounded-3xl bg-card border border-surface-divider dark:border-divider/10 shadow-soft p-6 sm:p-8 md:p-10 relative overflow-hidden"
      >
        {/* Decorative Aurora gradient */}
        <div className={`absolute top-0 right-0 w-80 h-80 bg-gradient-to-bl ${cat.gradient} rounded-full blur-3xl opacity-50 pointer-events-none`} />

        <div className="relative z-10 flex flex-col md:flex-row items-start justify-between gap-6">
          <div className="flex flex-col sm:flex-row items-start gap-5 max-w-2xl flex-1">
            {toolkit.image && (
              <div className="w-28 h-28 sm:w-36 sm:h-36 rounded-2xl overflow-hidden border border-surface-divider dark:border-divider/10 shrink-0 bg-surface shadow-md">
                <img 
                  src={toolkit.image.startsWith('http') ? toolkit.image : `${API_BASE}/images/${toolkit.image}`}
                  alt={toolkit.name}
                  className="w-full h-full object-cover"
                />
              </div>
            )}
            <div className="space-y-3 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`px-3 py-1 rounded-full text-xs font-extrabold uppercase tracking-wider border backdrop-blur-md ${cat.style}`}>
                  {cat.label}
                </span>
                <span className="px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/10 text-emerald-700  dark:text-emerald-400 border border-emerald-500/20 flex items-center gap-1">
                  <ShieldCheck size={13} />
                  WHO & NIH Standard
                </span>
              </div>

              <h1 className="font-head font-extrabold text-2xl sm:text-3xl md:text-4xl text-main tracking-tight">
                {toolkit.name}
              </h1>

              <p className="text-muted text-xs sm:text-sm md:text-base leading-relaxed">
                {toolkit.description}
              </p>
            </div>
          </div>

          {/* Quick Status Box */}
          <div className="w-full md:w-64 rounded-2xl bg-surface/80 border border-surface-divider dark:border-divider/10 p-4 space-y-3 shrink-0">
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted font-medium">Protocol Scope</span>
              <span className="font-bold text-main">{itemsList.length} Items</span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted font-medium">Preparation</span>
              <span className="font-bold text-emerald-700 dark:text-emerald-500">{progressPercent}% Ready</span>
            </div>

            {/* Checklist Progress Bar */}
            <div className="w-full bg-divider/10 h-2 rounded-full overflow-hidden">
              <div 
                className="bg-emerald-500 h-full rounded-full transition-all duration-300"
                style={{ width: `${progressPercent}%` }}
              />
            </div>

            <p className="text-[11px] text-muted text-center pt-1">
              {checkedCount === itemsList.length && itemsList.length > 0
                ? '✅ All supplies verified and packed'
                : `${itemsList.length - checkedCount} items remaining to prepare`
              }
            </p>
          </div>
        </div>
      </motion.div>

      {/* ── 3. BENTO GRID: INTERACTIVE CHECKLIST & SOP PROTOCOL ── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8">
        {/* Left Column: Interactive Supply Checklist (7 Cols on LG) */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-head font-bold text-lg sm:text-xl text-main flex items-center gap-2">
                <Briefcase size={20} className="text-emerald-700 dark:text-emerald-500" />
                Required Clinical Supplies
              </h2>
              <p className="text-xs text-muted mt-0.5">
                Check off items as you verify or pack your field medical kit.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSelectAll}
                className="text-[11px] font-semibold text-primary-400 hover:underline cursor-pointer"
              >
                Select All
              </button>
              <span className="text-divider/30 text-xs">|</span>
              <button
                type="button"
                onClick={handleResetChecklist}
                className="text-[11px] font-semibold text-muted hover:text-main cursor-pointer"
              >
                Reset
              </button>
            </div>
          </div>

          {itemsList.length === 0 ? (
            <div className="rounded-2xl bg-card border border-surface-divider dark:border-divider/10 p-8 text-center text-muted text-xs sm:text-sm">
              No specific itemized supplies recorded for this clinical protocol.
            </div>
          ) : (
            <div className="space-y-3">
              {itemsList.map((item, idx) => {
                const isChecked = !!checkedItems[idx]
                const rationale = getSupplyRationale(item)

                return (
                  <motion.div
                    key={idx}
                    onClick={() => toggleCheck(idx)}
                    className={`rounded-2xl border p-4 sm:p-5 transition-all duration-200 cursor-pointer select-none flex items-start gap-4 ${
                      isChecked
                        ? 'bg-emerald-500/5 border-emerald-500/30 shadow-soft'
                        : 'bg-card border-surface-divider dark:border-divider/10 hover:border-surface-divider dark:border-divider/20 hover:shadow-soft'
                    }`}
                  >
                    {/* Checkbox circle */}
                    <div 
                      className={`w-6 h-6 rounded-lg flex items-center justify-center border mt-0.5 shrink-0 transition-colors ${
                        isChecked
                          ? 'bg-emerald-500 border-emerald-500 text-white'
                          : 'border-surface-divider dark:border-divider/30 bg-surface'
                      }`}
                    >
                      {isChecked && <Check size={14} strokeWidth={3} />}
                    </div>

                    {/* Supply description & rationale */}
                    <div className="flex-1 space-y-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className={`text-sm sm:text-base font-bold text-main transition-colors ${
                          isChecked ? 'line-through text-muted' : ''
                        }`}>
                          {item}
                        </span>

                        <span className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full shrink-0 ${
                          rationale.critical
                            ? 'bg-rose-500/10 text-rose-700 dark:text-rose-500 border border-rose-500/20'
                            : 'bg-surface text-muted border border-surface-divider dark:border-divider/10'
                        }`}>
                          {rationale.purpose}
                        </span>
                      </div>

                      <p className="text-xs text-muted leading-relaxed">
                        {rationale.description}
                      </p>
                    </div>
                  </motion.div>
                )
              })}
            </div>
          )}
        </div>

        {/* Right Column: Step-by-Step SOP & Warning Alerts (5 Cols on LG) */}
        <div className="lg:col-span-5 space-y-6">
          {/* Clinical Protocol SOP Card */}
          <div className="rounded-2xl bg-card border border-surface-divider dark:border-divider/10 shadow-soft p-5 sm:p-6 space-y-5">
            <div className="flex items-center gap-2 border-b border-surface-divider dark:border-divider/10 pb-3">
              <Activity size={18} className="text-primary-400" />
              <h3 className="font-head font-bold text-base sm:text-lg text-main">
                Emergency Response SOP
              </h3>
            </div>

            <ol className="relative border-l border-surface-divider dark:border-divider/15 ml-3 space-y-5">
              <li className="ml-5">
                <span className="absolute -left-3.5 flex items-center justify-center w-7 h-7 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-700  dark:text-emerald-400 text-xs font-extrabold">
                  1
                </span>
                <h4 className="font-bold text-xs sm:text-sm text-main">Patient Rest & Immobilization</h4>
                <p className="text-[11px] sm:text-xs text-muted leading-relaxed mt-0.5">
                  Keep victim calm and seated. Muscular exertion accelerates lymphatic dispersal of insect venom.
                </p>
              </li>

              <li className="ml-5">
                <span className="absolute -left-3.5 flex items-center justify-center w-7 h-7 rounded-full bg-primary-400/15 border border-primary-400/30 text-primary-400 text-xs font-extrabold">
                  2
                </span>
                <h4 className="font-bold text-xs sm:text-sm text-main">Wound Site Decontamination</h4>
                <p className="text-[11px] sm:text-xs text-muted leading-relaxed mt-0.5">
                  Flush gently with clean potable water or antiseptic wipes. Do NOT incise or suck the puncture site.
                </p>
              </li>

              <li className="ml-5">
                <span className="absolute -left-3.5 flex items-center justify-center w-7 h-7 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-500 text-xs font-extrabold">
                  3
                </span>
                <h4 className="font-bold text-xs sm:text-sm text-main">Apply Specific Countermeasure</h4>
                <p className="text-[11px] sm:text-xs text-muted leading-relaxed mt-0.5">
                  Deploy cold pack or topical soothing cream. If anaphylactic symptoms appear, inject Epinephrine immediately.
                </p>
              </li>

              <li className="ml-5">
                <span className="absolute -left-3.5 flex items-center justify-center w-7 h-7 rounded-full bg-rose-500/15 border border-rose-500/30 text-rose-700 dark:text-rose-500 text-xs font-extrabold">
                  4
                </span>
                <h4 className="font-bold text-xs sm:text-sm text-main">Continuous Triage Monitoring</h4>
                <p className="text-[11px] sm:text-xs text-muted leading-relaxed mt-0.5">
                  Observe airway patency and pulse for 4 hours. Dial 1122 for immediate ambulance evacuation if red flags occur.
                </p>
              </li>
            </ol>
          </div>

          {/* Red Flag Warning Box */}
          <div className="rounded-2xl bg-rose-500/5 border border-rose-500/20 p-5 space-y-3">
            <div className="flex items-center gap-2 text-rose-700 dark:text-rose-500">
              <AlertTriangle size={18} />
              <span className="text-xs font-bold uppercase tracking-wider">
                Clinical Red Flags — Dial 1122
              </span>
            </div>
            <p className="text-xs text-muted leading-relaxed">
              If the patient experiences any of the following symptoms, initiate emergency medical transport immediately:
            </p>
            <ul className="text-xs text-main space-y-1.5 list-disc list-inside">
              <li>Difficulty breathing, wheezing, or throat tightness</li>
              <li>Swelling of the lips, tongue, face, or airway</li>
              <li>Dizziness, acute confusion, or circulatory syncope</li>
              <li>Widespread hives or cyanosis distant from bite</li>
            </ul>
          </div>
        </div>
      </div>

      {/* ── 4. TRUST SIGNAL BAR ── */}
      <TrustSignalBar />

      {/* ── 5. MOBILE STICKY EMERGENCY ACTION BAR ── */}
      <div className="sm:hidden fixed bottom-0 left-0 right-0 z-40 bg-card/95 backdrop-blur-md border-t border-surface-divider dark:border-divider/10 p-3 flex items-center justify-between shadow-lifted">
        <div className="flex flex-col">
          <span className="text-[10px] text-muted uppercase font-bold">Checklist Status</span>
          <span className="text-xs font-extrabold text-main">
            {checkedCount} / {itemsList.length} Ready ({progressPercent}%)
          </span>
        </div>

        <EmergencyCallButton 
          phoneNumber="1122" 
          label="Rescue 1122" 
          size="sm"
          className="shadow-glow-danger"
        />
      </div>
    </div>
  )
}
