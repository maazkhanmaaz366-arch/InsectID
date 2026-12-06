import { motion, AnimatePresence } from 'framer-motion'
import { X, Database, Shield, HeartPulse, MapPin } from 'lucide-react'
import { API_BASE } from '../../config'

const isInternalField = (key) => /(^|_)(id|ids)$/.test(key.toLowerCase()) || key.toLowerCase() === '_id' || key.toLowerCase().endsWith('_structured')

const FIELD_LABELS = {
  common_name: 'Common Name',
  scientific_name: 'Scientific Name',
  slug: 'URL Slug',
  danger_level: 'Danger Level',
  danger_color: 'Danger Color',
  danger_severity_score: 'Danger Severity Score (1–10)',
  associated_medicines: 'Associated Medicines',
  associated_toolkits: 'Associated First-Aid Kits',
  common_in_regions: 'Commonly Found In',
  regional_names: 'Regional and Local Names',
  treatment_protocol: 'Treatment Protocol',
  venom_info: 'Venom and Symptom Information',
  size_cm: 'Body Size (cm)',
  lifespan: 'Typical Lifespan',
  taxonomy: 'Scientific Classification',
  seasonal_activity: 'Seasonal Activity',
  scan_count: 'Identification Count',
  avg_confidence: 'Average Identification Confidence',
  in_model_dataset: 'Included in Model Dataset',
  dos: 'First-Aid Steps (Do)',
  donts: 'Actions to Avoid (Don’t)',
  doctor_consultation_checklist: 'When to Seek Medical Care',
  has_antivenom: 'Antivenom Available',
  elevation_m: 'Elevation (meters)',
}
const fieldLabel = (key) => FIELD_LABELS[key] || key.replace(/_/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase())

// Render any JSON object into a readable list of key/values
const renderValue = (val) => {
  if (val === null || val === undefined || val === '') return <span className="text-ink-muted italic">N/A</span>
  if (typeof val === 'boolean') return <span className={val ? 'text-brand-700 dark:text-brand-600 dark:text-emerald-400 font-semibold' : 'text-ink-muted'}>{val ? 'Yes' : 'No'}</span>
  if (Array.isArray(val)) {
    if (val.length === 0) return <span className="text-ink-muted italic">None</span>
    if (typeof val[0] === 'string') {
      return (
        <div className="flex flex-wrap gap-1.5">
          {val.map((v, i) => (
            <span key={i} className="bg-surface-soft border border-surface-divider rounded-md px-2 py-0.5 text-xs text-ink-primary font-medium">{v}</span>
          ))}
        </div>
      )
    }
    return (
      <div className="space-y-2">
        {val.map((item, index) => (
          <div key={item?.id || item?.name || index} className="rounded-lg border border-surface-divider/50 bg-surface-card p-3">
            {renderValue(item)}
          </div>
        ))}
      </div>
    )
  }
  if (typeof val === 'object') {
    return (
      <div className="bg-surface-soft rounded-lg p-3 space-y-2.5 border border-surface-divider/40 mt-1.5">
        {Object.entries(val).filter(([key]) => !isInternalField(key)).map(([k, v]) => (
          <div key={k} className="flex flex-col border-b border-surface-divider/40 last:border-0 pb-2 last:pb-0">
            <span className="text-[11px] font-semibold text-ink-muted uppercase tracking-wider mb-1">{fieldLabel(k)}</span>
            <div className="text-sm text-left break-words whitespace-pre-wrap w-full">{renderValue(v)}</div>
          </div>
        ))}
      </div>
    )
  }
  return <span className="break-words whitespace-pre-wrap inline-block max-w-full leading-relaxed">{String(val)}</span>
}

export default function AdminDetailModal({ isOpen, onClose, data, title, type }) {
  if (!isOpen || !data) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 md:p-10">
        {/* Backdrop */}
        <motion.div 
          initial={{ opacity: 0 }} 
          animate={{ opacity: 1 }} 
          exit={{ opacity: 0 }}
          className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm"
          onClick={onClose}
        />
        
        {/* Modal Window (Spec: rounded-2xl, max-w-4xl, bg-surface-card) */}
        <motion.div 
          initial={{ opacity: 0, scale: 0.95, y: 12 }} 
          animate={{ opacity: 1, scale: 1, y: 0 }} 
          exit={{ opacity: 0, scale: 0.95, y: 12 }}
          transition={{ duration: 0.2, ease: "easeOut" }}
          className="relative w-full max-w-3xl bg-surface-card border border-surface-divider rounded-2xl shadow-card overflow-hidden flex flex-col max-h-[90vh] z-10"
        >
          {/* Header */}
          <div className="flex items-center justify-between p-5 border-b border-surface-divider bg-surface-card">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-brand-50 dark:bg-emerald-950/40 text-brand-700 dark:text-emerald-400 flex items-center justify-center border border-brand-200 dark:border-emerald-800/40">
                <Database size={18} />
              </div>
              <div>
                <h2 className="font-head font-bold text-lg text-ink-primary">{title}</h2>
                <p className="text-xs text-ink-muted uppercase tracking-wider">{type} Database Entry</p>
              </div>
            </div>
            <button 
              onClick={onClose} 
              className="p-1.5 rounded-md hover:bg-surface-soft text-ink-muted hover:text-ink-primary transition-colors"
              aria-label="Close modal"
            >
              <X size={18} />
            </button>
          </div>
          
          {/* Body */}
          <div className="p-6 overflow-y-auto custom-scrollbar flex-1 space-y-5">
            {/* Image Banner if available */}
            {data.images && data.images.length > 0 && (
              <div className="w-full h-44 sm:h-56 rounded-xl overflow-hidden border border-surface-divider relative bg-surface-soft">
                <img 
                  src={data.images[0].startsWith('http') ? data.images[0] : `${API_BASE}/images/${data.images[0]}`} 
                  alt={title} 
                  className="w-full h-full object-cover" 
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
                <div className="absolute bottom-3 left-3">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-white/90 bg-black/40 px-2 py-0.5 rounded backdrop-blur-sm">Primary Photo</span>
                </div>
              </div>
            )}
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {Object.entries(data).filter(([key]) => !isInternalField(key) && key !== 'images').map(([key, value]) => (
                <div key={key} className={`bg-surface-soft border border-surface-divider/40 rounded-xl p-3.5 ${typeof value === 'object' && value !== null ? 'md:col-span-2' : ''}`}>
                  <div className="text-[10px] font-semibold text-brand-700 dark:text-emerald-400 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                    {key.includes('venom') || key.includes('danger') ? <Shield size={12} /> : 
                     key.includes('treatment') || key.includes('medicine') ? <HeartPulse size={12} /> : 
                     key.includes('region') || key.includes('climate') ? <MapPin size={12} /> : <div className="w-1.5 h-1.5 rounded-full bg-brand-600" />}
                    {fieldLabel(key)}
                  </div>
                  <div className="text-sm font-normal text-ink-primary">
                    {renderValue(value)}
                  </div>
                </div>
              ))}
            </div>
          </div>
          
        </motion.div>
      </div>
    </AnimatePresence>
  )
}
