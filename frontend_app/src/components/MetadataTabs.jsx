import { useState, useMemo } from 'react'
import {
  AlertCircle, CheckCircle2, XCircle, Info, MapPin, ShieldAlert, Phone,
  Navigation, Pill, Activity, Clock, ShieldCheck, Tag, Dna,
  Calendar, Flame, Sparkles
} from 'lucide-react'
import { useLocationContext } from '../contexts/LocationContext'
import { normalizeDangerLevel } from '../constants/riskLevels'

function getDistanceKm(lat1, lon1, lat2, lon2) {
  if (!lat1 || !lon1 || !lat2 || !lon2) return null
  const R = 6371
  const dLat = (lat2 - lat1) * Math.PI / 180
  const dLon = (lon2 - lon1) * Math.PI / 180
  const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLon/2) * Math.sin(dLon/2)
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a))
  return Math.round(R * c)
}

const REGION_GEO_MAP = {
  'rawalpindi': { lat: 33.5651, lng: 73.0479, province: 'Punjab' },
  'islamabad': { lat: 33.6844, lng: 73.0479, province: 'ICT' },
  'islamabad capital territory': { lat: 33.6844, lng: 73.0479, province: 'ICT' },
  'lahore': { lat: 31.5204, lng: 74.3587, province: 'Punjab' },
  'karachi': { lat: 24.8607, lng: 67.0011, province: 'Sindh' },
  'peshawar': { lat: 34.0151, lng: 71.5249, province: 'Khyber Pakhtunkhwa' },
  'quetta': { lat: 30.1798, lng: 66.9750, province: 'Balochistan' },
  'multan': { lat: 30.1575, lng: 71.4753, province: 'Punjab' },
  'faisalabad': { lat: 31.4504, lng: 73.0845, province: 'Punjab' },
  'abbottabad': { lat: 34.1688, lng: 73.2215, province: 'Khyber Pakhtunkhwa' },
  'mansehra': { lat: 34.3333, lng: 73.2000, province: 'Khyber Pakhtunkhwa' },
  'mardan': { lat: 34.1958, lng: 72.0447, province: 'Khyber Pakhtunkhwa' },
  'kech': { lat: 25.9964, lng: 63.0722, province: 'Balochistan' },
  'lower dir': { lat: 34.8466, lng: 71.8540, province: 'Khyber Pakhtunkhwa' },
  'nowshera': { lat: 34.0153, lng: 71.9747, province: 'Khyber Pakhtunkhwa' },
  'bannu': { lat: 32.9861, lng: 70.6042, province: 'Khyber Pakhtunkhwa' },
  'shangla': { lat: 34.8872, lng: 72.7570, province: 'Khyber Pakhtunkhwa' },
  'swat': { lat: 35.2227, lng: 72.3600, province: 'Khyber Pakhtunkhwa' },
  'muzaffarabad': { lat: 34.3700, lng: 73.4708, province: 'Azad Kashmir' },
  'murree': { lat: 33.9070, lng: 73.3903, province: 'Punjab' },
  'punjab': { lat: 31.1704, lng: 72.7097, province: 'Punjab' },
  'sindh': { lat: 25.3960, lng: 68.3578, province: 'Sindh' },
  'khyber pakhtunkhwa': { lat: 34.0151, lng: 71.5249, province: 'Khyber Pakhtunkhwa' },
  'balochistan': { lat: 28.4907, lng: 65.6449, province: 'Balochistan' },
  'azad kashmir': { lat: 33.9259, lng: 73.7441, province: 'Azad Kashmir' },
  'gilgit': { lat: 35.9221, lng: 74.3587, province: 'Gilgit-Baltistan' },
}

const severityColor = {
  critical: 'text-danger-critical',
  high: 'text-danger-high',
  medium: 'text-danger-medium',
  vector: 'text-danger-vector',
  property: 'text-danger-property',
  safe: 'text-brand-700 dark:text-brand-600',
}

export default function MetadataTabs({ record }) {
  const { currentRegion, userCoords } = useLocationContext()
  const [regionFilter, setRegionFilter] = useState('all') // 'all' | 'near'

  const effectiveLat = userCoords?.latitude ?? currentRegion?.latitude ?? currentRegion?.coordinates?.[1]
  const effectiveLng = userCoords?.longitude ?? currentRegion?.longitude ?? currentRegion?.coordinates?.[0]
  const hasLocation = effectiveLat != null && effectiveLng != null

  // Calculate distances and sort regions by proximity to user
  const sortedRegions = useMemo(() => {
    const raw = record?.embedded_regions?.length > 0
      ? record.embedded_regions
      : (record?.common_in_regions || record?.common_in_regions_structured || []).map(r =>
          typeof r === 'string' ? { name: r, province: 'Pakistan' } : r
        )

    return [...raw].map(reg => {
      let dist = null
      let isLocal = false
      const curName = currentRegion?.name?.toLowerCase() || ''
      const regName = (reg?.name || '').toLowerCase()
      const regProvince = (reg?.province || '').toLowerCase()

      if (curName && regName && (curName === regName || curName.includes(regName) || regName.includes(curName))) {
        isLocal = true
        dist = 0
      }

      let lat = null
      let lng = null
      const coords = reg.location?.coordinates || reg.coordinates
      if (coords && coords.length === 2) {
        lng = coords[0]
        lat = coords[1]
      } else {
        for (const [key, val] of Object.entries(REGION_GEO_MAP)) {
          if (regName.includes(key) || key.includes(regName) || (regProvince && regProvince.includes(key))) {
            lat = val.lat
            lng = val.lng
            break
          }
        }
      }

      if (lat !== null && lng !== null) {
        const computedDist = getDistanceKm(effectiveLat, effectiveLng, lat, lng)
        if (dist === null) dist = computedDist
        if (computedDist <= 50) isLocal = true
      }

      const isNearby = isLocal || (dist !== null && dist <= 150)

      return {
        ...reg,
        distance_km: dist,
        isLocal,
        isNearby
      }
    }).sort((a, b) => {
      if (a.isLocal && !b.isLocal) return -1
      if (!a.isLocal && b.isLocal) return 1
      if (a.distance_km !== null && b.distance_km !== null) return a.distance_km - b.distance_km
      if (a.distance_km !== null) return -1
      if (b.distance_km !== null) return 1
      return 0
    })
  }, [record, currentRegion, effectiveLat, effectiveLng])

  const nearestRegion = sortedRegions.find(r => r.distance_km !== null) || sortedRegions[0]
  const nearbyRegions = sortedRegions.filter(r => r.isNearby)
  const isCommonInUserLocation = nearbyRegions.length > 0 || sortedRegions.some(r => r.isLocal)

  const displayedRegions = regionFilter === 'near'
    ? (nearbyRegions.length > 0 ? nearbyRegions : sortedRegions)
    : sortedRegions

  // Prepare normalized data arrays
  const medicines = record?.embedded_medicines?.length > 0
    ? record.embedded_medicines
    : (record?.associated_medicines || record?.associated_medicines_structured || []).map(m =>
        typeof m === 'string' ? { name: m, prescription_status: 'OTC' } : m
      )

  const toolkits = record?.embedded_toolkits?.length > 0
    ? record.embedded_toolkits
    : (record?.associated_toolkits || record?.associated_toolkits_structured || []).map(t =>
        typeof t === 'string' ? { name: t } : t
      )

  const treatments = record?.embedded_treatments?.length > 0
    ? record.embedded_treatments
    : (record?.treatment_protocol ? [record.treatment_protocol] : (record?.treatment_protocol_structured ? [record.treatment_protocol_structured] : []))

  const venomInfo = record?.venom_info || null
  const taxonomy = record?.taxonomy || null

  const tabs = [
    { id: 'symptoms', label: 'Symptoms & Venom', icon: '☠️', count: venomInfo?.symptoms?.length || (venomInfo ? 1 : 0) },
    { id: 'medicines', label: 'Medicines', icon: '💊', count: medicines.length },
    { id: 'treatments', label: 'First Aid Protocol', icon: '🩺', count: treatments.length },
    { id: 'toolkits', label: 'Toolkits', icon: '🎒', count: toolkits.length },
    { id: 'regions', label: 'Common Regions', icon: '🌍', count: displayedRegions.length },
    { id: 'taxonomy', label: 'Taxonomy & Profile', icon: '🧬', count: taxonomy ? 6 : 0 },
  ]

  const [activeTab, setActiveTab] = useState(tabs[0].id)

  // 1. RENDER SYMPTOMS & VENOM
  const renderSymptoms = () => {
    if (!venomInfo) {
      return (
        <div className="flex items-center gap-2 text-muted text-sm italic py-6">
          <Info size={16} /> No specific venom information recorded for this specimen.
        </div>
      )
    }

    const hasAntivenom = venomInfo.antivenom_available
    const toxicity = venomInfo.toxicity_level || 'None'
    const duration = venomInfo.duration_hours
    const normDanger = normalizeDangerLevel(record?.danger_level || record?.threat_level)
    const severityScore = record?.danger_severity_score ?? 5

    return (
      <div className="space-y-4">
        {/* Top Metric Tiles */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {/* Toxicity Tile */}
          <div className="p-3.5 sm:p-4 rounded-xl bg-surface-elevated border border-surface-divider shadow-card flex flex-col justify-between">
            <span className="text-[10px] sm:text-xs uppercase font-bold text-ink-muted tracking-wider block mb-1">
              Toxicity Level
            </span>
            <div className="flex items-center gap-1.5 mt-auto">
              <Flame size={16} className={toxicity.toLowerCase().includes('high') || toxicity.toLowerCase().includes('severe') ? 'text-danger-high' : 'text-danger-medium'} />
              <span className="text-xs sm:text-sm font-extrabold text-ink-primary truncate">{toxicity}</span>
            </div>
          </div>

          {/* Antivenom Tile */}
          <div className="p-3.5 sm:p-4 rounded-xl bg-surface-elevated border border-surface-divider shadow-card flex flex-col justify-between">
            <span className="text-[10px] sm:text-xs uppercase font-bold text-ink-muted tracking-wider block mb-1">
              Antivenom
            </span>
            <div className="flex items-center gap-1.5 mt-auto">
              {hasAntivenom ? (
                <>
                  <ShieldCheck size={16} className="text-brand-700 dark:text-brand-500 shrink-0" />
                  <span className="text-xs sm:text-sm font-extrabold text-brand-700 dark:text-brand-600 truncate">Available</span>
                </>
              ) : (
                <>
                  <ShieldAlert size={16} className="text-ink-muted shrink-0" />
                  <span className="text-xs sm:text-sm font-semibold text-ink-muted truncate">Not Required / None</span>
                </>
              )}
            </div>
          </div>

          {/* Venom Duration Tile */}
          <div className="p-3.5 sm:p-4 rounded-xl bg-surface-elevated border border-surface-divider shadow-card flex flex-col justify-between">
            <span className="text-[10px] sm:text-xs uppercase font-bold text-ink-muted tracking-wider block mb-1">
              Venom Duration
            </span>
            <div className="flex items-center gap-1.5 mt-auto">
              <Clock size={16} className="text-brand-700 dark:text-brand-600 shrink-0" />
              <span className="text-xs sm:text-sm font-extrabold text-ink-primary">
                {duration ? `${duration} Hours` : 'Variable'}
              </span>
            </div>
          </div>

          {/* Severity Score Tile */}
          <div className="p-3.5 sm:p-4 rounded-xl bg-surface-elevated border border-surface-divider shadow-card flex flex-col justify-between">
            <span className="text-[10px] sm:text-xs uppercase font-bold text-ink-muted tracking-wider block mb-1">
              Severity Score
            </span>
            <div className="flex items-center gap-1.5 mt-auto">
              <Activity size={16} className={`shrink-0 ${severityColor[normDanger] || 'text-brand-700 dark:text-brand-600'}`} />
              <span className={`text-xs sm:text-sm font-bold tabular ${severityColor[normDanger] || 'text-brand-700 dark:text-brand-600'}`}>
                {severityScore} / 10
              </span>
            </div>
          </div>
        </div>

        {/* Venom Type / Biological Mechanism */}
        {venomInfo.venom_type && (
          <div className="p-4 rounded-xl bg-surface-elevated border border-surface-divider shadow-card">
            <h5 className="text-[10px] sm:text-xs uppercase tracking-wider font-bold text-ink-muted mb-1 flex items-center gap-1.5">
              <Dna size={14} className="text-brand-700 dark:text-brand-600" /> Venom Classification & Composition
            </h5>
            <p className="text-xs sm:text-sm font-semibold text-ink-primary leading-relaxed">
              {venomInfo.venom_type}
            </p>
          </div>
        )}

        {/* Symptoms Grid */}
        {venomInfo.symptoms?.length > 0 && (
          <div className="p-4 sm:p-5 rounded-xl bg-surface-elevated border border-surface-divider shadow-card">
            <h5 className="text-xs sm:text-sm font-bold text-ink-primary mb-3 flex items-center gap-2">
              <AlertCircle size={16} className="text-brand-700 dark:text-brand-600" />
              Key Clinical Symptoms
            </h5>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              {venomInfo.symptoms.map(s => (
                <div
                  key={s}
                  className="bg-surface-elevated border border-surface-divider
                             rounded-lg px-4 py-2.5 text-sm text-ink-primary
                             flex items-center gap-2"
                >
                  <span className="w-1 h-4 rounded-full bg-brand-500 shrink-0" />
                  <span>{s}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Symptom Progression Timeline */}
        {venomInfo.symptom_timeline?.length > 0 && (
          <div className="p-4 sm:p-5 rounded-xl bg-surface-elevated border border-surface-divider shadow-card">
            <h5 className="text-xs sm:text-sm font-bold text-ink-primary mb-4 flex items-center gap-2">
              <Clock size={16} className="text-brand-700 dark:text-brand-600" />
              Symptom Evolution Timeline
            </h5>
            <div className="space-y-3">
              {venomInfo.symptom_timeline.map(item => (
                <div key={item.time_frame} className="flex gap-3 items-start">
                  <div className="shrink-0 w-20 py-2 px-3 rounded-lg
                                  bg-brand-50 dark:bg-brand-900/30 text-brand-700 dark:text-brand-400
                                  text-xs font-bold text-center tabular">
                    {item.time_frame}
                  </div>
                  <div className="flex-1 py-2.5 px-4 rounded-lg
                                  bg-surface-soft border border-surface-divider/50
                                  text-sm text-ink-primary">
                    {item.symptoms}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    )
  }

  // 2. RENDER MEDICINES
  const renderMedicines = () => {
    if (!medicines || medicines.length === 0) {
      return (
        <div className="flex items-center gap-2 text-muted text-sm italic py-6">
          <Info size={16} /> No specific pharmaceutical interventions recorded for this species.
        </div>
      )
    }

    return (
      <div className="space-y-3.5">
        {medicines.map((med, i) => (
          <div key={med.id || i} className="p-4 sm:p-5 rounded-xl sm:rounded-2xl bg-surface-elevated border border-surface-divider shadow-card hover:border-brand-400/50 transition-all flex flex-col gap-3">
            {/* Header: Name, Generic, Badges */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-surface-divider dark:border-divider/5 pb-2.5">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h4 className="text-sm sm:text-base font-bold text-brand-700 dark:text-brand-400 flex items-center gap-1.5">
                    <Pill size={16} className="text-brand-700  dark:text-brand-400" />
                    {med.name}
                  </h4>
                  {med.administration_route && (
                    <span className="text-[10px] uppercase font-bold px-2.5 py-0.5 rounded-full bg-cyan-50 text-cyan-700 border border-cyan-200 dark:bg-cyan-500/15 dark:text-cyan-300 dark:border-cyan-500/25">
                      {med.administration_route}
                    </span>
                  )}
                  <span className={`text-[10px] uppercase font-bold px-2.5 py-0.5 rounded-full border ${
                    med.prescription_status?.toLowerCase().includes('prescription')
                      ? 'bg-red-50 text-red-700 border-red-200 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/30'
                      : 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30'
                  }`}>
                    {med.prescription_status || 'OTC'}
                  </span>
                </div>
                {med.generic_name && (
                  <p className="text-xs text-muted mt-0.5 font-medium">{med.generic_name}</p>
                )}
              </div>
            </div>

            {/* Local Pakistani Brands */}
            {med.brand_names_pk?.length > 0 && (
              <div className="flex items-center gap-2 flex-wrap text-xs">
                <span className="font-bold text-muted text-[11px] uppercase tracking-wider">Local Brands (PK):</span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {med.brand_names_pk.map((brand, bIdx) => (
                    <span key={bIdx} className="px-2 py-0.5 rounded-md bg-surface-soft border border-surface-divider text-xs font-semibold text-ink-primary">
                      {brand}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Dosage Guidelines 3-Tile Grid */}
            {med.dosage_guidelines && (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 pt-1">
                {med.dosage_guidelines.adults && (
                  <div className="p-2.5 rounded-lg bg-surface-soft border border-surface-divider">
                    <span className="text-[10px] text-ink-secondary uppercase font-bold tracking-wider block mb-1">
                      Adults Dosage
                    </span>
                    <span className="text-xs text-ink-primary font-medium leading-relaxed block">
                      {med.dosage_guidelines.adults}
                    </span>
                  </div>
                )}
                {med.dosage_guidelines.children && (
                  <div className="p-2.5 rounded-lg bg-surface-soft border border-surface-divider">
                    <span className="text-[10px] text-ink-secondary uppercase font-bold tracking-wider block mb-1">
                      Pediatric Dosage
                    </span>
                    <span className="text-xs text-ink-primary font-medium leading-relaxed block">
                      {med.dosage_guidelines.children}
                    </span>
                  </div>
                )}
                {med.dosage_guidelines.pregnant_women && (
                  <div className="p-2.5 rounded-lg bg-surface-soft border border-surface-divider sm:col-span-2 md:col-span-1">
                    <span className="text-[10px] text-ink-secondary uppercase font-bold tracking-wider block mb-1">
                      Pregnancy Precaution
                    </span>
                    <span className="text-xs text-ink-primary font-medium leading-relaxed block">
                      {med.dosage_guidelines.pregnant_women}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Regional Pharmacy Notes */}
            {med.regional_availability_notes && (
              <div className="text-[11px] text-ink-secondary bg-brand-50 dark:bg-brand-400/5 p-2 rounded-lg border-l-2 border-brand-600/40 pl-2.5">
                <span className="font-semibold text-brand-700 dark:text-brand-400">Availability Note:</span> {med.regional_availability_notes}
              </div>
            )}
          </div>
        ))}
      </div>
    )
  }

  // 3. RENDER TREATMENTS & FIRST AID
  const renderTreatments = () => {
    if (!treatments || treatments.length === 0) {
      return (
        <div className="flex items-center gap-2 text-muted text-sm italic py-6">
          <Info size={16} /> No customized first aid protocol recorded. Clean with soap and water and monitor for symptoms.
        </div>
      )
    }

    return (
      <div className="space-y-4">
        {treatments.map((treatment, i) => (
          <div key={treatment.id || i} className="p-4 sm:p-6 rounded-xl sm:rounded-2xl bg-surface border border-surface-divider dark:border-divider/10 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-surface-divider dark:border-divider/10 pb-3 flex-wrap gap-2">
              <h4 className="text-sm sm:text-base font-bold text-emerald-700  dark:text-emerald-400 flex items-center gap-2">
                <ShieldCheck size={18} className="text-emerald-700  dark:text-emerald-400 shrink-0" />
                {treatment.title || treatment.name}
              </h4>
              {treatment.urgency && (
                <span className="text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-red-500/15 text-red-700  dark:text-red-300 border border-red-500/25">
                  Urgency: {treatment.urgency}
                </span>
              )}
            </div>

            {/* Do's and Don'ts Bento Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-4">
              {/* Do's */}
              {treatment.dos?.length > 0 && (
                <div className="p-3.5 sm:p-4 rounded-xl bg-emerald-500/5 border border-emerald-500/20">
                  <h5 className="text-xs sm:text-sm font-bold text-emerald-700  dark:text-emerald-400 mb-2.5 flex items-center gap-1.5">
                    <CheckCircle2 size={16} className="text-emerald-700  dark:text-emerald-400 shrink-0" />
                    Immediate Actions (Do's)
                  </h5>
                  <ul className="space-y-2">
                    {treatment.dos.map((item, idx) => (
                      <li key={idx} className="text-xs text-main flex items-start gap-2 leading-relaxed">
                        <span className="text-emerald-700  dark:text-emerald-400 font-bold shrink-0 mt-0.5">✓</span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Don'ts */}
              {treatment.donts?.length > 0 && (
                <div className="p-3.5 sm:p-4 rounded-xl bg-rose-500/5 border border-rose-500/20">
                  <h5 className="text-xs sm:text-sm font-bold text-rose-700  dark:text-rose-400 mb-2.5 flex items-center gap-1.5">
                    <XCircle size={16} className="text-rose-700  dark:text-rose-400 shrink-0" />
                    Avoid Actions (Don'ts)
                  </h5>
                  <ul className="space-y-2">
                    {treatment.donts.map((item, idx) => (
                      <li key={idx} className="text-xs text-main flex items-start gap-2 leading-relaxed">
                        <span className="text-rose-700  dark:text-rose-400 font-bold shrink-0 mt-0.5">✕</span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {/* Doctor Consultation Warning Checklist */}
            {treatment.doctor_consultation_checklist?.length > 0 && (
              <div className="p-3.5 sm:p-4 rounded-xl bg-rose-500/10 border border-rose-500/25">
                <h5 className="text-xs sm:text-sm font-bold text-rose-700  dark:text-rose-400 mb-2 flex items-center gap-1.5">
                  <AlertCircle size={16} className="text-rose-700  dark:text-rose-400 shrink-0" />
                  Seek Urgent Medical Attention If:
                </h5>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2">
                  {treatment.doctor_consultation_checklist.map((item, idx) => (
                    <div key={idx} className="flex items-start gap-2 text-xs text-main bg-surface-soft dark:bg-black/20 p-2 rounded-lg border border-rose-500/10">
                      <span className="text-rose-700  dark:text-rose-400 font-bold shrink-0">!</span>
                      <span>{item}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    )
  }

  // 4. RENDER TOOLKITS
  const renderToolkits = () => {
    if (!toolkits || toolkits.length === 0) {
      return (
        <div className="flex items-center gap-2 text-muted text-sm italic py-6">
          <Info size={16} /> No specialized medical response toolkits linked to this insect.
        </div>
      )
    }

    return (
      <div className="space-y-4">
        {toolkits.map((toolkit, i) => (
          <div key={toolkit.id || i} className="p-4 sm:p-6 rounded-xl sm:rounded-2xl bg-surface border border-surface-divider dark:border-divider/10 shadow-sm flex flex-col gap-3">
            <div className="flex items-start justify-between gap-2 border-b border-surface-divider dark:border-divider/5 pb-2">
              <div>
                <h4 className="text-sm sm:text-base font-bold text-amber-700 dark:text-amber-400 flex items-center gap-2">
                  <span>🎒</span> {toolkit.name}
                </h4>
                {toolkit.description && (
                  <p className="text-xs text-muted mt-1 leading-relaxed">{toolkit.description}</p>
                )}
              </div>
            </div>

            {toolkit.items?.length > 0 && (
              <div className="mt-1">
                <span className="text-[10px] uppercase font-bold text-muted tracking-wider block mb-2">
                  Mandatory Kit Supplies ({toolkit.items.length} Items):
                </span>
                <div className="flex flex-wrap gap-2">
                  {toolkit.items.map((item, idx) => (
                    <span key={idx} className="bg-surface-soft dark:bg-black/30 border border-surface-divider dark:border-divider/10 text-main text-xs px-2.5 py-1.5 rounded-lg flex items-center gap-1.5 shadow-xs">
                      <CheckCircle2 size={12} className="text-primary-400" />
                      {item}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    )
  }

  // 5. RENDER COMMON REGIONS
  const renderRegions = () => {
    if (!sortedRegions || sortedRegions.length === 0) {
      return (
        <div className="flex items-center gap-2 text-muted text-sm italic py-6">
          <Info size={16} /> No specific geographic distribution recorded in database.
        </div>
      )
    }

    return (
      <div className="space-y-4">
        {/* Proximity Location Banner */}
        <div className={`p-4 rounded-xl sm:rounded-2xl border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-md ${
          isCommonInUserLocation
            ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
            : 'bg-primary-500/10 border-primary-500/25 text-primary-200'
        }`}>
          <div className="flex items-start gap-2.5">
            <Navigation size={18} className={`shrink-0 mt-0.5 ${isCommonInUserLocation ? 'text-emerald-700  dark:text-emerald-400 animate-pulse' : 'text-primary-400'}`} />
            <div>
              <div className="text-xs sm:text-sm font-bold flex items-center gap-2 flex-wrap">
                <span>
                  {!hasLocation
                    ? 'Set your location to view regional prevalence'
                    : isCommonInUserLocation
                    ? `⚠️ High Local Prevalence Near ${currentRegion?.name || 'Your Location'}`
                    : `ℹ️ Low Local Prevalence In ${currentRegion?.name || 'Your Location'}`
                  }
                </span>
                <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-black/40 border border-white/10">
                  📍 {currentRegion?.name || 'Location not set'}
                </span>
              </div>
              <p className="text-[11px] sm:text-xs text-muted mt-1 leading-relaxed">
                {!hasLocation
                  ? 'Regional prevalence and distance estimates are unavailable until a location is selected.'
                  : isCommonInUserLocation
                  ? `This insect is documented in/around ${currentRegion?.name || 'your area'}. Proximity distance: ~${nearestRegion?.distance_km ?? 0} km.`
                  : `No dense endemic records within 100 km of ${currentRegion?.name || 'your location'}. Nearest confirmed habitat is ${nearestRegion?.name || 'not available'}${nearestRegion?.distance_km != null ? ` (~${nearestRegion.distance_km} km away)` : ''}.`
                }
              </p>
            </div>
          </div>

          {/* Filter Pills */}
          <div className="flex items-center gap-1.5 self-end sm:self-center shrink-0 bg-surface-soft dark:bg-black/30 p-1 rounded-xl border border-surface-divider dark:border-divider/10">
            <button
              onClick={() => setRegionFilter('all')}
              className={`text-[10px] font-bold px-2.5 py-1 rounded-lg transition-all ${
                regionFilter === 'all'
                  ? 'bg-primary-400 text-black shadow-sm'
                  : 'text-muted hover:text-main'
              }`}
            >
              All ({sortedRegions.length})
            </button>
            <button
              onClick={() => setRegionFilter('near')}
              className={`text-[10px] font-bold px-2.5 py-1 rounded-lg transition-all flex items-center gap-1 ${
                regionFilter === 'near'
                  ? 'bg-emerald-400 text-black shadow-sm font-extrabold'
                  : 'text-emerald-700  /80 hover:text-emerald-700  dark:text-emerald-300'
              }`}
            >
              📍 Near Me ({nearbyRegions.length})
            </button>
          </div>
        </div>

        {/* Region Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
          {displayedRegions.map((region, idx) => {
            const isLocalMatch = region.isLocal || (region.distance_km !== null && region.distance_km <= 60)
            const isNearbyMatch = region.isNearby || (region.distance_km !== null && region.distance_km <= 150)

            return (
              <div
                key={region.id || idx}
                className={`p-4 rounded-xl sm:rounded-2xl flex flex-col justify-between gap-3 transition-all ${
                  isLocalMatch
                    ? 'bg-emerald-500/10 border-2 border-emerald-500/40 shadow-md'
                    : isNearbyMatch
                      ? 'bg-emerald-500/5 border border-emerald-500/20'
                      : 'bg-surface border border-surface-divider dark:border-divider/10'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <h4 className="text-sm sm:text-base font-bold text-main flex items-center gap-1">
                          <MapPin size={15} className={isLocalMatch ? 'text-emerald-700  dark:text-emerald-400' : isNearbyMatch ? 'text-teal-700 dark:text-teal-400' : 'text-primary-400'} />
                          {region.name}
                        </h4>
                        {isLocalMatch && (
                          <span className="text-[9px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-700  dark:text-emerald-400 border border-emerald-500/30">
                            Local Area
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-muted mt-0.5">{region.province}, {region.country || 'Pakistan'}</p>
                    </div>

                    {region.distance_km !== null && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-surface-soft dark:bg-black/30 border border-surface-divider dark:border-divider/10 text-muted">
                        ~{region.distance_km} km
                      </span>
                    )}
                  </div>

                  {region.climate_type && (
                    <span className="text-[10px] uppercase font-bold text-cyan-700 dark:text-cyan-400 bg-cyan-500/10 px-2 py-0.5 rounded-md mt-2 inline-block border border-cyan-500/20">
                      Climate: {region.climate_type}
                    </span>
                  )}

                  {region.climate_considerations && (
                    <p className="text-[11px] text-muted mt-2 leading-relaxed">
                      {region.climate_considerations}
                    </p>
                  )}
                </div>

                {/* Emergency Hospital Contacts */}
                {region.emergency_contacts?.length > 0 && (
                  <div className="pt-2 border-t border-surface-divider dark:border-divider/10 flex items-center gap-1.5 flex-wrap">
                    <span className="text-[10px] font-bold text-muted uppercase">Dispatch:</span>
                    {region.emergency_contacts.map((c, cIdx) => (
                      <a
                        key={cIdx}
                        href={`tel:${c.number}`}
                        className="px-2 py-0.5 rounded-md bg-red-500/10 border border-red-500/20 hover:bg-red-500/25 text-red-700  dark:text-red-400 text-[11px] font-bold flex items-center gap-1 transition-colors"
                      >
                        <Phone size={10} /> {c.service}: {c.number}
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>
    )
  }

  // 6. RENDER TAXONOMY & SPECIES PROFILE
  const renderTaxonomy = () => {
    return (
      <div className="space-y-4">
        {/* Scientific Classification Bento Grid */}
        {taxonomy && (
          <div className="p-4 sm:p-6 rounded-xl sm:rounded-2xl bg-surface border border-surface-divider dark:border-divider/10 shadow-sm space-y-3">
            <h5 className="text-xs sm:text-sm font-bold text-main flex items-center gap-2">
              <Dna size={16} className="text-primary-400" />
              Linnaean Taxonomy & Hierarchy
            </h5>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 sm:gap-3">
              {[
                { rank: 'Kingdom', val: taxonomy.kingdom || 'Animalia', color: 'text-indigo-700 dark:text-indigo-400 border-indigo-500/20 bg-indigo-500/10' },
                { rank: 'Phylum', val: taxonomy.phylum || 'Arthropoda', color: 'text-cyan-700 dark:text-cyan-400 border-cyan-500/20 bg-cyan-500/10' },
                { rank: 'Class', val: taxonomy.class || 'Insecta', color: 'text-emerald-700  dark:text-emerald-400 border-emerald-500/20 bg-emerald-500/10' },
                { rank: 'Order', val: taxonomy.order || '—', color: 'text-amber-700 dark:text-amber-400 border-amber-500/20 bg-amber-500/10' },
                { rank: 'Family', val: taxonomy.family || '—', color: 'text-rose-700  dark:text-rose-400 border-rose-500/20 bg-rose-500/10' },
                { rank: 'Genus', val: taxonomy.genus || '—', color: 'text-purple-700 dark:text-purple-400 border-purple-500/20 bg-purple-500/10' },
              ].map(item => (
                <div key={item.rank} className={`p-2.5 sm:p-3 rounded-xl border flex flex-col justify-between ${item.color}`}>
                  <span className="text-[9px] sm:text-[10px] uppercase font-bold tracking-widest opacity-75">{item.rank}</span>
                  <span className="text-xs sm:text-sm font-extrabold truncate mt-1">{item.val}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Biological Overview Profile Tiles */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3.5">
          <div className="p-3 sm:p-4 rounded-xl bg-surface border border-surface-divider dark:border-divider/10 shadow-sm">
            <span className="text-[10px] uppercase font-bold text-muted block mb-1">Habitat</span>
            <span className="text-xs sm:text-sm font-semibold text-main leading-tight block">
              {record?.habitat || 'Urban, forest, open terrain'}
            </span>
          </div>

          <div className="p-3 sm:p-4 rounded-xl bg-surface border border-surface-divider dark:border-divider/10 shadow-sm">
            <span className="text-[10px] uppercase font-bold text-muted block mb-1">Diet</span>
            <span className="text-xs sm:text-sm font-semibold text-main leading-tight block">
              {record?.diet || 'Floral nectar, organic matter'}
            </span>
          </div>

          <div className="p-3 sm:p-4 rounded-xl bg-surface border border-surface-divider dark:border-divider/10 shadow-sm">
            <span className="text-[10px] uppercase font-bold text-muted block mb-1">Average Size</span>
            <span className="text-xs sm:text-sm font-semibold text-main leading-tight block">
              {record?.size_cm ? `${record.size_cm} cm` : 'Variable'}
            </span>
          </div>

          <div className="p-3 sm:p-4 rounded-xl bg-surface border border-surface-divider dark:border-divider/10 shadow-sm">
            <span className="text-[10px] uppercase font-bold text-muted block mb-1">Lifespan</span>
            <span className="text-xs sm:text-sm font-semibold text-main leading-tight block">
              {record?.lifespan || 'Weeks to months'}
            </span>
          </div>
        </div>

        {/* Seasonal Activity & Regional Names */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {/* Seasonal Activity */}
          <div className="p-4 rounded-xl sm:rounded-2xl bg-surface border border-surface-divider dark:border-divider/10 shadow-sm flex flex-col justify-between">
            <div>
              <span className="text-[10px] uppercase font-bold text-primary-400 tracking-wider flex items-center gap-1.5 mb-1.5">
                <Calendar size={14} /> Peak Seasonal Activity
              </span>
              <p className="text-xs sm:text-sm font-semibold text-main leading-relaxed">
                {record?.seasonal_activity || 'Summer & monsoon season (May – October)'}
              </p>
            </div>
          </div>

          {/* Regional Urdu & Vernacular Names */}
          <div className="p-4 rounded-xl bg-surface-elevated border border-surface-divider shadow-card flex flex-col justify-between">
            <div>
              <span className="text-[10px] uppercase font-bold text-brand-700 dark:text-brand-400 tracking-wider flex items-center gap-1.5 mb-1.5">
                <Sparkles size={14} /> Vernacular & Regional Names (Pakistan)
              </span>
              <div className="flex items-center gap-1.5 flex-wrap mt-1">
                {(record?.regional_names?.length > 0 ? record.regional_names : [record?.common_name]).map((rName, rIdx) => {
                  const cleaned = rName?.replace(/\bShehad Ki Makhi\b/gi, 'Shehad Ki Makkhi')
                  return (
                    <span key={rIdx} className="px-2.5 py-1 rounded-lg bg-surface-soft border border-surface-divider text-xs font-bold text-ink-primary">
                      {cleaned}
                    </span>
                  )
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Keywords Cloud */}
        {record?.keywords?.length > 0 && (
          <div className="p-4 rounded-xl sm:rounded-2xl bg-surface border border-surface-divider dark:border-divider/10 shadow-sm">
            <span className="text-[10px] uppercase font-bold text-muted tracking-wider flex items-center gap-1.5 mb-2">
              <Tag size={13} className="text-muted" /> Search & Identification Tags
            </span>
            <div className="flex items-center gap-1.5 flex-wrap">
              {record.keywords.map((kw, kwIdx) => (
                <span key={kwIdx} className="px-2 py-0.5 rounded-md bg-surface-soft dark:bg-black/20 border border-surface-divider dark:border-divider/10 text-[11px] text-muted">
                  #{kw}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    )
  }

  const renderContent = () => {
    switch (activeTab) {
      case 'symptoms': return renderSymptoms()
      case 'medicines': return renderMedicines()
      case 'treatments': return renderTreatments()
      case 'toolkits': return renderToolkits()
      case 'regions': return renderRegions()
      case 'taxonomy': return renderTaxonomy()
      default: return renderSymptoms()
    }
  }

  return (
    <div className="w-full space-y-4">
      {/* Modern Responsive Tab Navigation Bar */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 border-b border-surface-divider">
        {tabs.map(tab => {
          const isActive = activeTab === tab.id
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-2 rounded-full text-sm font-medium transition-all flex items-center gap-2 shrink-0 cursor-pointer ${
                isActive
                  ? 'bg-brand-600 text-white shadow-glow-brand'
                  : 'bg-brand-50 dark:bg-brand-900/30 border border-brand-200 dark:border-brand-800 text-brand-700 dark:text-brand-400 hover:bg-brand-100 dark:hover:bg-brand-900/50 hover:border-brand-400/50'
              }`}
            >
              <span>{tab.icon}</span>
              <span>{tab.label}</span>
              {tab.count > 0 && (
                <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${
                  isActive ? 'bg-white/20 text-white' : 'bg-brand-100 dark:bg-brand-800/60 text-brand-700 dark:text-brand-300'
                }`}>
                  {tab.count}
                </span>
              )}
            </button>
          )
        })}
      </div>

      {/* Active Tab Panel — Sits directly on page background */}
      <div className="w-full">
        {renderContent()}
      </div>
    </div>
  )
}
