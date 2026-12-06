import { useState, useEffect } from 'react'
import axios from 'axios'
import { Plus, Edit, Trash2, Search, Bug, Upload, X, Eye, Database } from 'lucide-react'
import toast from 'react-hot-toast'
import AdminDetailModal from './AdminDetailModal'
import ConfirmDialog from './ConfirmDialog'
import DangerBadge from '../common/DangerBadge'

import { API_BASE } from '../../config'

// Simple multi-select dropdown component
const referenceId = (value, keys = []) => {
  if (typeof value === 'string') return value
  if (!value || typeof value !== 'object') return ''
  return value.id || keys.map(key => value[key]).find(Boolean) || value.name || value.common_name || ''
}

const optionIdFor = (value, options, keys = []) => {
  const raw = referenceId(value, keys)
  const byId = options.find(option => String(option.id) === String(raw))
  if (byId) return String(byId.id)
  const name = typeof value === 'string' ? value : value?.name || value?.common_name || raw
  const byName = options.find(option => [option.name, option.common_name].some(candidate => candidate?.toLowerCase() === name?.toLowerCase()))
  return byName ? String(byName.id) : String(raw || '')
}

const optionIdsFor = (values, options, keys) => [...new Set(values
  .map(value => optionIdFor(value, options, keys))
  .filter(Boolean))]

const optionNamesFor = (selectedIds, options) => selectedIds
  .map(id => {
    const option = options.find(item => String(item.id) === String(id))
    return option?.name || option?.common_name || (typeof id === 'string' ? id : '')
  })
  .filter(Boolean)

function MultiSelect({ options, selectedIds, onChange, placeholder }) {
  const [open, setOpen] = useState(false)
  
  const toggle = (id) => {
    const normalizedId = String(id)
    if (selectedIds.some(value => String(value) === normalizedId)) {
      onChange(selectedIds.filter(value => String(value) !== normalizedId))
    } else {
      onChange([...selectedIds.map(String), normalizedId])
    }
  }

  return (
    <div className="relative">
      <div 
        className="min-h-[46px] w-full bg-surface-card text-ink-primary border border-surface-divider rounded-lg p-2 flex flex-wrap gap-2 cursor-pointer"
        onClick={() => setOpen(!open)}
      >
        {selectedIds.length === 0 && <span className="text-ink-muted text-sm p-1">{placeholder}</span>}
        {selectedIds.map(id => {
          const opt = options.find(o => String(o.id) === String(id)) || { name: id }
          return (
            <span key={id} className="bg-brand-100 text-brand-800 dark:bg-brand-400/20 dark:text-brand-300 text-xs px-2 py-1 rounded flex items-center gap-1">
              {opt.name}
              <X size={12} className="cursor-pointer hover:text-brand-900 dark:hover:text-white" onClick={(e) => { e.stopPropagation(); toggle(id) }} />
            </span>
          )
        })}
      </div>
      {open && (
        <div className="admin-reference-menu absolute z-50 top-full left-0 right-0 mt-1 max-h-48 overflow-y-auto bg-surface-card text-ink-primary border border-surface-divider rounded-lg shadow-xl p-2 flex flex-col gap-1">
          {options.length === 0 ? <div className="text-ink-muted text-xs p-2">No options available</div> : null}
          {options.map(opt => (
            <div 
              key={opt.id} 
              className={`admin-reference-option p-2 text-sm rounded cursor-pointer ${selectedIds.some(id => String(id) === String(opt.id)) ? 'is-selected font-semibold' : ''}`}
              onClick={() => toggle(opt.id)}
            >
              {opt.name || opt.common_name}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export default function InsectsAdmin({ token }) {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [dangerFilter, setDangerFilter] = useState('all')
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [viewingItem, setViewingItem] = useState(null)
  const [imageFile, setImageFile] = useState(null)
  
  // Dependency Data
  const [medicines, setMedicines] = useState([])
  const [toolkits, setToolkits] = useState([])
  const [treatments, setTreatments] = useState([])
  const [regions, setRegions] = useState([])
  
  const initialForm = {
    common_name: '', scientific_name: '', slug: '', danger_level: 'Low Risk', danger_color: '', danger_severity_score: 5,
    description: '', habitat: '', diet: '', size_cm: '', lifespan: '',
    images: [], keywords: [], scan_count: 0, avg_confidence: 0, seasonal_activity: '',
    taxonomy: { kingdom: '', phylum: '', class: '', order: '', family: '', genus: '' },
    common_in_regions_structured: [], associated_medicines_structured: [], associated_toolkits_structured: [], treatment_protocol_structured: null,
    regional_names: [''], common_in_regions: [], associated_medicines: [], associated_toolkits: [], treatment_protocol: null,
    venom_info: { venom_type: '', toxicity_level: 'None', symptoms: [''], duration_hours: 0, antivenom_available: false, symptom_timeline: [] }
  }
  const [formData, setFormData] = useState(initialForm)

  const [confirmDialog, setConfirmDialog] = useState({ isOpen: false, name: null })

  const fetchItems = async () => {
    try {
      const { data } = await axios.get(`${API_BASE}/api/insects/?limit=1000`)
      setItems(data.reverse())
    } catch { toast.error('Failed to load insects') }
    finally { setLoading(false) }
  }

  const fetchDependencies = async () => {
    try {
      const [medRes, toolRes, treatRes, regRes] = await Promise.all([
        axios.get(`${API_BASE}/api/medicines/?limit=1000`),
        axios.get(`${API_BASE}/api/toolkits/?limit=1000`),
        axios.get(`${API_BASE}/api/treatments/?limit=1000`),
        axios.get(`${API_BASE}/api/regions/?limit=1000`)
      ])
      setMedicines(medRes.data)
      setToolkits(toolRes.data)
      setTreatments(treatRes.data)
      setRegions(regRes.data)
    } catch (err) { console.error('Failed to load dependencies', err) }
  }

  useEffect(() => {
    const t = setTimeout(() => {
      fetchItems()
      fetchDependencies()
    }, 0)
    return () => clearTimeout(t)
  }, [])

  const openCreate = () => {
    setFormData(initialForm)
    setImageFile(null)
    setEditingId(null)
    setIsFormOpen(true)
  }

  const openEdit = (item) => {
    setFormData({
      common_name: item.common_name, scientific_name: item.scientific_name, slug: item.slug || '', danger_level: item.danger_level,
      danger_color: item.danger_color || '', danger_severity_score: item.danger_severity_score ?? 5,
      description: item.description || '', habitat: item.habitat || '', diet: item.diet || '', size_cm: item.size_cm || '', lifespan: item.lifespan || '',
      images: item.images || [], keywords: item.keywords || [], scan_count: item.scan_count || 0, avg_confidence: item.avg_confidence || 0,
      seasonal_activity: item.seasonal_activity || '',
      taxonomy: { kingdom: '', phylum: '', class: '', order: '', family: '', genus: '', ...(item.taxonomy || {}) },
      common_in_regions_structured: item.common_in_regions_structured || [], associated_medicines_structured: item.associated_medicines_structured || [], associated_toolkits_structured: item.associated_toolkits_structured || [], treatment_protocol_structured: item.treatment_protocol_structured || null,
      regional_names: item.regional_names?.length ? item.regional_names : [''],
      common_in_regions: optionIdsFor([...(item.common_in_regions || []), ...(item.common_in_regions_structured || [])], regions, ['region_id']),
      associated_medicines: optionIdsFor([...(item.associated_medicines || []), ...(item.associated_medicines_structured || [])], medicines, ['medicine_id']),
      associated_toolkits: optionIdsFor([...(item.associated_toolkits || []), ...(item.associated_toolkits_structured || [])], toolkits, ['toolkit_id']),
      treatment_protocol: optionIdFor(item.treatment_protocol || item.treatment_protocol_structured, treatments, ['treatment_id']) || null,
      venom_info: {
        venom_type: item.venom_info?.venom_type || '',
        toxicity_level: item.venom_info?.toxicity_level || 'None',
        symptoms: item.venom_info?.symptoms?.length ? item.venom_info.symptoms : [''],
        duration_hours: item.venom_info?.duration_hours ?? 0,
        antivenom_available: item.venom_info?.antivenom_available || false,
        symptom_timeline: item.venom_info?.symptom_timeline || []
      }
    })
    setImageFile(null)
    setEditingId(item.common_name)
    setIsFormOpen(true)
  }

  const promptDelete = (name) => {
    setConfirmDialog({ isOpen: true, name })
  }

  const executeDelete = async () => {
    const name = confirmDialog.name
    if (!name) return
    try {
      await axios.delete(`${API_BASE}/api/insects/name/${encodeURIComponent(name)}`, {
        headers: { Authorization: `Bearer ${token}` }
      })
      toast.success('Insect deleted successfully')
      setConfirmDialog({ isOpen: false, name: null })
      fetchItems()
    } catch {
      toast.error('Failed to delete insect')
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    try {
      const cleanedData = {
        ...formData,
        slug: formData.slug.trim() || null,
        seasonal_activity: formData.seasonal_activity.trim() || null,
        taxonomy: Object.values(formData.taxonomy).some(value => String(value || '').trim()) ? formData.taxonomy : null,
        danger_severity_score: Number(formData.danger_severity_score),
        keywords: formData.keywords.filter(x => x.trim()),
        regional_names: formData.regional_names.filter(x => x.trim() !== ''),
        common_in_regions: optionNamesFor(formData.common_in_regions, regions),
        associated_medicines: optionNamesFor(formData.associated_medicines, medicines),
        associated_toolkits: optionNamesFor(formData.associated_toolkits, toolkits),
        treatment_protocol: treatments.find(item => String(item.id) === String(formData.treatment_protocol))?.name || formData.treatment_protocol || null
      }
      // Keep the picker as the source of truth; stale duplicate refs otherwise
      // keep deleted links visible in the enriched detail and identification data.
      cleanedData.common_in_regions_structured = []
      cleanedData.associated_medicines_structured = []
      cleanedData.associated_toolkits_structured = []
      cleanedData.treatment_protocol_structured = null
      cleanedData.venom_info.symptoms = cleanedData.venom_info.symptoms.filter(x => x.trim() !== '')
      if (cleanedData.size_cm === '') cleanedData.size_cm = null
      
      const headers = { Authorization: `Bearer ${token}` }
      let targetName = editingId
      
      if (editingId) {
        await axios.put(`${API_BASE}/api/insects/name/${encodeURIComponent(editingId)}`, cleanedData, { headers })
        targetName = cleanedData.common_name
        toast.success('Updated successfully')
      } else {
        await axios.post(`${API_BASE}/api/insects/`, cleanedData, { headers })
        targetName = cleanedData.common_name
        toast.success('Created successfully')
      }
      
      if (imageFile && targetName) {
        const formDataObj = new FormData()
        formDataObj.append('file', imageFile)
        await axios.post(`${API_BASE}/api/insects/name/${encodeURIComponent(targetName)}/image`, formDataObj, { headers })
        toast.success('Image uploaded successfully')
      }
      
      setIsFormOpen(false)
      fetchItems()
    } catch (err) { 
      let errorMsg = 'Operation failed'
      if (err.response?.data?.detail) {
        if (typeof err.response.data.detail === 'string') errorMsg = err.response.data.detail
        else if (Array.isArray(err.response.data.detail)) errorMsg = err.response.data.detail[0].msg
      }
      toast.error(errorMsg) 
    }
  }

  const handleArrayChange = (field, index, value) => {
    const newArr = [...formData[field]]; newArr[index] = value; setFormData({ ...formData, [field]: newArr })
  }
  const addArrayItem = (field) => setFormData({ ...formData, [field]: [...formData[field], ''] })
  const removeArrayItem = (field, index) => {
    const newArr = formData[field].filter((_, i) => i !== index); if(newArr.length===0) newArr.push(''); setFormData({ ...formData, [field]: newArr })
  }

  const handleVenomSymptomChange = (index, value) => {
    const newArr = [...formData.venom_info.symptoms]; newArr[index] = value; setFormData({ ...formData, venom_info: {...formData.venom_info, symptoms: newArr} })
  }
  const addVenomSymptom = () => setFormData({ ...formData, venom_info: {...formData.venom_info, symptoms: [...formData.venom_info.symptoms, '']} })
  const removeVenomSymptom = (index) => {
    const newArr = formData.venom_info.symptoms.filter((_, i) => i !== index); if(newArr.length===0) newArr.push(''); setFormData({ ...formData, venom_info: {...formData.venom_info, symptoms: newArr} })
  }

  const filtered = items.filter(i => {
    const matchesSearch = (i.common_name || '').toLowerCase().includes(search.toLowerCase()) || (i.scientific_name || '').toLowerCase().includes(search.toLowerCase())
    return matchesSearch && (dangerFilter === 'all' || i.danger_level === dangerFilter)
  })

  if (isFormOpen) {
    return (
      <div className="p-6 bg-surface/50 border-b border-white/[0.05]">
        <h3 className="text-lg font-bold text-ink-primary mb-6 flex items-center gap-2"><Bug size={18} className="text-cyan" /> {editingId ? 'Edit Insect' : 'Add New Insect'}</h3>
        <form onSubmit={handleSubmit} className="admin-form space-y-6">
          
          {/* Basic Info */}
          <div className="space-y-4">
            <h4 className="text-sm font-bold text-muted border-b border-surface-divider dark:border-divider/10 pb-2">Basic Information</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="admin-field-label">Common name *
                <input required aria-label="Common name" placeholder="e.g. Asian Hornet" value={formData.common_name} onChange={e=>setFormData({...formData, common_name: e.target.value})} className="form-input mt-1" />
              </label>
              <label className="admin-field-label">Scientific name *
                <input required aria-label="Scientific name" placeholder="e.g. Vespa velutina" value={formData.scientific_name} onChange={e=>setFormData({...formData, scientific_name: e.target.value})} className="form-input mt-1" />
              </label>
              <label className="admin-field-label">URL slug <span className="font-normal text-ink-muted">(optional)</span>
                <input aria-label="URL slug" placeholder="Created from the common name if left blank" value={formData.slug} onChange={e=>setFormData({...formData, slug: e.target.value})} className="form-input mt-1" />
              </label>
              <label className="admin-field-label">Search keywords <span className="font-normal text-ink-muted">(one per line)</span>
                <textarea aria-label="Search keywords, one per line" rows={2} placeholder="e.g. wasp\nAsian hornet" value={formData.keywords.join('\n')} onChange={e=>setFormData({...formData, keywords: e.target.value.split('\n')})} className="form-input mt-1" />
              </label>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
              <label className="text-xs text-muted mb-1 block">Danger Level</label>
              <select value={formData.danger_level} onChange={e=>setFormData({...formData, danger_level: e.target.value})} className="w-full bg-surface border border-surface-divider dark:border-divider/10 rounded-lg p-3 text-sm text-white">
                <option>Low Risk</option><option>Medium Risk</option><option>High Risk</option><option>Disease Vector</option><option>Property Damage</option><option>Safe</option><option>Red</option><option>Yellow</option><option>Green</option><option>White</option>
              </select>
              </div>
              <label className="text-xs text-muted">Danger severity score (1–10)<input type="number" min="1" max="10" value={formData.danger_severity_score} onChange={e=>setFormData({...formData, danger_severity_score: e.target.value})} className="mt-1 w-full bg-surface border border-surface-divider dark:border-divider/10 rounded-lg p-3 text-sm text-white" /></label>
              <label className="text-xs text-muted">Danger color<input placeholder="e.g. Red" value={formData.danger_color} onChange={e=>setFormData({...formData, danger_color: e.target.value})} className="mt-1 w-full bg-surface border border-surface-divider dark:border-divider/10 rounded-lg p-3 text-sm text-white" /></label>
            </div>
            <label className="admin-field-label">Description
              <textarea placeholder="Describe identification features and relevant risks" value={formData.description} onChange={e=>setFormData({...formData, description: e.target.value})} className="form-input mt-1" rows={3} />
            </label>
          </div>

          {/* Biological Data */}
          <div className="space-y-4 pt-4">
            <h4 className="text-sm font-bold text-muted border-b border-surface-divider dark:border-divider/10 pb-2">Biological Profile</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="admin-field-label">Habitat
                <input placeholder="e.g. Forests, urban areas" value={formData.habitat} onChange={e=>setFormData({...formData, habitat: e.target.value})} className="form-input mt-1" />
              </label>
              <label className="admin-field-label">Diet
                <input placeholder="e.g. Nectar, other insects" value={formData.diet} onChange={e=>setFormData({...formData, diet: e.target.value})} className="form-input mt-1" />
              </label>
              <label className="admin-field-label">Body size (cm)
                <input placeholder="e.g. 2.5" type="number" step="0.1" value={formData.size_cm} onChange={e=>setFormData({...formData, size_cm: e.target.value ? parseFloat(e.target.value) : ''})} className="form-input mt-1" />
              </label>
              <label className="admin-field-label">Typical lifespan
                <input placeholder="e.g. 6–8 weeks" value={formData.lifespan} onChange={e=>setFormData({...formData, lifespan: e.target.value})} className="form-input mt-1" />
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="text-xs text-muted">Peak seasonal activity
                <input value={formData.seasonal_activity} onChange={e => setFormData({ ...formData, seasonal_activity: e.target.value })} placeholder="e.g. Monsoon and late summer" className="form-input mt-1" />
              </label>
            </div>

            <div className="rounded-xl border border-surface-divider bg-surface-card p-4 space-y-3">
              <h5 className="text-xs font-bold uppercase tracking-wider text-ink-secondary">Taxonomic classification</h5>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {['kingdom', 'phylum', 'class', 'order', 'family', 'genus'].map(rank => (
                  <label key={rank} className="text-xs text-ink-secondary capitalize">{rank}
                    <input value={formData.taxonomy[rank] || ''} onChange={e => setFormData({ ...formData, taxonomy: { ...formData.taxonomy, [rank]: e.target.value } })} placeholder={`${rank[0].toUpperCase()}${rank.slice(1)}`} className="form-input mt-1" />
                  </label>
                ))}
              </div>
            </div>
            
            <div className="p-4 rounded-xl bg-surface border border-surface-divider dark:border-divider/10 space-y-3">
              <div className="text-xs font-bold text-muted uppercase tracking-wider flex justify-between items-center">
                Regional Names
                <button type="button" onClick={() => addArrayItem('regional_names')} className="text-primary-600 dark:text-primary-400 hover:text-ink-primary dark:hover:text-white">+ Add Name</button>
              </div>
              {formData.regional_names.map((val, idx) => (
                <div key={idx} className="flex gap-2">
                  <input placeholder={`Name ${idx+1}`} value={val} onChange={e => handleArrayChange('regional_names', idx, e.target.value)} className="flex-1 bg-card border border-surface-divider dark:border-divider/10 rounded-lg p-3 text-sm text-white" />
                  <button type="button" onClick={() => removeArrayItem('regional_names', idx)} className="p-3 text-muted hover:text-red-700  dark:text-red-400"><Trash2 size={16} /></button>
                </div>
              ))}
            </div>
          </div>

          {/* Relationships */}
          <div className="space-y-4 pt-4">
            <h4 className="text-sm font-bold text-muted border-b border-surface-divider dark:border-divider/10 pb-2">Database Relationships</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="text-xs text-muted mb-1 block">Associated Medicines</label>
                <MultiSelect options={medicines} selectedIds={formData.associated_medicines} onChange={(ids) => setFormData({...formData, associated_medicines: ids})} placeholder="Select Medicines..." />
              </div>
              <div>
                <label className="text-xs text-muted mb-1 block">Associated Toolkits</label>
                <MultiSelect options={toolkits} selectedIds={formData.associated_toolkits} onChange={(ids) => setFormData({...formData, associated_toolkits: ids})} placeholder="Select Toolkits..." />
              </div>
              <div>
                <label className="text-xs text-muted mb-1 block">Common In Regions</label>
                <MultiSelect options={regions} selectedIds={formData.common_in_regions} onChange={(ids) => setFormData({...formData, common_in_regions: ids})} placeholder="Select Regions..." />
              </div>
              <div>
                <label className="text-xs text-muted mb-1 block">Treatment Protocol</label>
                <select value={formData.treatment_protocol || ''} onChange={e=>setFormData({...formData, treatment_protocol: e.target.value || null})} className="w-full bg-surface border border-surface-divider dark:border-divider/10 rounded-lg p-3 text-sm text-white">
                  <option value="">None Selected</option>
                  {treatments.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </div>
            </div>
          </div>

          {/* Venom Info */}
          <div className="space-y-4 pt-4">
            <h4 className="text-sm font-bold text-muted border-b border-surface-divider dark:border-divider/10 pb-2">Venom Information</h4>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="text-xs text-muted mb-1 block">Venom / toxin type</label>
                <input value={formData.venom_info.venom_type || ''} onChange={e=>setFormData({...formData, venom_info: {...formData.venom_info, venom_type: e.target.value}})} placeholder="Optional" className="w-full bg-surface border border-surface-divider dark:border-divider/10 rounded-lg p-3 text-sm text-white" />
              </div>
              <div>
                <label className="text-xs text-muted mb-1 block">Toxicity Level</label>
                <select value={formData.venom_info.toxicity_level} onChange={e=>setFormData({...formData, venom_info: {...formData.venom_info, toxicity_level: e.target.value}})} className="w-full bg-surface border border-surface-divider dark:border-divider/10 rounded-lg p-3 text-sm text-white">
                  <option>None</option><option>Mild</option><option>Moderate</option><option>Severe</option><option>Lethal</option>
                </select>
              </div>
              <div>
                <label className="text-xs text-muted mb-1 block">Duration (Hours)</label>
                <input type="number" value={formData.venom_info.duration_hours} onChange={e=>setFormData({...formData, venom_info: {...formData.venom_info, duration_hours: parseInt(e.target.value)||0}})} className="w-full bg-surface border border-surface-divider dark:border-divider/10 rounded-lg p-3 text-sm text-white" />
              </div>
              <div className="flex items-center gap-2 mt-6">
                <input type="checkbox" id="antivenom" checked={formData.venom_info.antivenom_available} onChange={e=>setFormData({...formData, venom_info: {...formData.venom_info, antivenom_available: e.target.checked}})} className="w-4 h-4 rounded bg-surface border-surface-divider dark:border-divider/10" />
                <label htmlFor="antivenom" className="text-sm text-white">Antivenom Available</label>
              </div>
            </div>
            <label className="block text-xs text-muted">Symptom timeline (one step per line: time frame — symptoms)
              <textarea rows={3} value={(formData.venom_info.symptom_timeline || []).map(step => `${step.time_frame} — ${step.symptoms}`).join('\n')} onChange={e=>setFormData({...formData, venom_info: {...formData.venom_info, symptom_timeline: e.target.value.split('\n').filter(Boolean).map(line => { const [time_frame, ...symptoms] = line.split('—'); return { time_frame: time_frame.trim(), symptoms: symptoms.join('—').trim() } }).filter(step => step.time_frame && step.symptoms)}})} placeholder="0–15 min — Local swelling\n1–4 hours — Itching" className="mt-1 w-full bg-surface border border-surface-divider dark:border-divider/10 rounded-lg p-3 text-sm text-white" />
            </label>
            <div className="p-4 rounded-xl bg-surface border border-surface-divider dark:border-divider/10 space-y-3">
              <div className="text-xs font-bold text-muted uppercase tracking-wider flex justify-between items-center">
                Symptoms
                <button type="button" onClick={addVenomSymptom} className="text-primary-600 dark:text-primary-400 hover:text-ink-primary dark:hover:text-white">+ Add Symptom</button>
              </div>
              {formData.venom_info.symptoms.map((val, idx) => (
                <div key={idx} className="flex gap-2">
                  <input placeholder={`Symptom ${idx+1}`} value={val} onChange={e => handleVenomSymptomChange(idx, e.target.value)} className="flex-1 bg-card border border-surface-divider dark:border-divider/10 rounded-lg p-3 text-sm text-white" />
                  <button type="button" onClick={() => removeVenomSymptom(idx)} className="p-3 text-muted hover:text-red-700  dark:text-red-400"><Trash2 size={16} /></button>
                </div>
              ))}
            </div>
          </div>

          {/* Image */}
          <div className="p-4 border border-dashed border-cyan-400/30 rounded-lg bg-cyan-400/5 flex flex-col items-center justify-center gap-2 mt-4">
            <Upload className="text-cyan-700 dark:text-cyan-400 mb-1" size={24} />
            <div className="text-sm text-main font-medium">Attach an Image for this Insect</div>
            <input type="file" accept="image/*" onChange={e => setImageFile(e.target.files[0])} className="text-sm text-muted file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-xs file:font-semibold file:bg-cyan-400/10 file:text-cyan-700 dark:text-cyan-400 hover:file:bg-cyan-400/20" />
          </div>
          
          <div className="flex justify-end gap-3 pt-6 border-t border-surface-divider dark:border-divider/10">
            <button type="button" onClick={() => setIsFormOpen(false)} className="px-4 py-2 text-sm text-muted hover:text-ink-primary dark:hover:text-white">Cancel</button>
            <button type="submit" className="btn-primary">{editingId ? 'Save Changes' : 'Create Insect'}</button>
          </div>
        </form>
      </div>
    )
  }

  return (
    <div className="divide-y divide-surface-divider">
      <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-surface-soft/60">
        <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
        <div className="relative w-full sm:w-64">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input type="search" aria-label="Search insects" placeholder="Search name or scientific name" value={search} onChange={e=>setSearch(e.target.value)} className="w-full bg-surface-card border border-surface-divider rounded-lg pl-9 pr-4 py-2 text-sm text-ink-primary focus:border-brand-600 outline-none" />
        </div>
        <select aria-label="Filter insects by danger level" value={dangerFilter} onChange={e => setDangerFilter(e.target.value)} className="w-full sm:w-48 bg-surface-card border border-surface-divider rounded-lg px-3 py-2 text-sm text-ink-primary">
          <option value="all">All danger levels</option>
          {[...new Set(items.map(item => item.danger_level).filter(Boolean))].sort().map(level => <option key={level} value={level}>{level}</option>)}
        </select>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={openCreate} className="btn-primary py-1.5 px-3 text-xs flex items-center gap-1"><Plus size={14} /> Add Insect</button>
        </div>
      </div>
      {/* Catalog & Ingestion Overview Sub-bar */}
      <div className="px-5 py-2.5 bg-surface-soft/40 flex items-center justify-between text-xs text-ink-muted border-b border-surface-divider">
        <span>Showing <strong className="text-ink-primary">{filtered.length}</strong> of {items.length} species</span>
        <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-semibold text-[11px]">
          <Database size={13} /> {items.filter(i => i.is_indexed).length} indexed in Qdrant DB
        </span>
      </div>

      {loading ? (
        <div className="p-8 text-center text-muted">Loading insects...</div>
      ) : filtered.map((item) => (
        <div key={item.id} className="flex items-center justify-between px-5 py-3.5 hover:bg-surface-soft/70 transition-colors">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-xl bg-surface flex-shrink-0 flex items-center justify-center overflow-hidden border border-surface-divider shadow-sm">
              {item.images && item.images.length > 0 ? (
                <img src={item.images[0].startsWith('http') ? item.images[0] : `${API_BASE}/images/${item.images[0]}`} alt={item.common_name} className="w-full h-full object-cover" />
              ) : item.sample_crop_image ? (
                <img src={`${API_BASE}/${item.sample_crop_image}`} alt={item.common_name} className="w-full h-full object-cover" />
              ) : (
                <Bug size={20} className="text-muted" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-bold text-ink-primary truncate">{item.common_name}</span>
                <DangerBadge level={item.danger_level} size="sm" />
                {item.is_indexed ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                    <Database size={10} /> {item.indexed_vector_count ? `${item.indexed_vector_count} vectors` : 'Indexed'}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] text-ink-muted bg-surface-soft border border-surface-divider">
                    Unindexed
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 text-xs text-ink-muted mt-0.5">
                <span className="italic">{item.scientific_name}</span>
                {item.taxonomy?.order && (
                  <span className="text-[11px] text-ink-secondary">· {item.taxonomy.order}</span>
                )}
                {item.taxonomy?.family && (
                  <span className="text-[11px] text-ink-muted">({item.taxonomy.family})</span>
                )}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 flex-shrink-0">
            <button onClick={() => setViewingItem(item)} className="p-2 text-ink-muted hover:text-emerald-600 dark:hover:text-emerald-400 rounded-lg hover:bg-surface-soft transition-colors" title="View Details"><Eye size={16} /></button>
            <button onClick={() => openEdit(item)} className="p-2 text-ink-muted hover:text-indigo-600 dark:hover:text-indigo-400 rounded-lg hover:bg-surface-soft transition-colors" title="Edit Species"><Edit size={16} /></button>
            <button onClick={() => promptDelete(item.common_name)} className="p-2 text-ink-muted hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-surface-soft transition-colors" title="Delete Species"><Trash2 size={16} /></button>
          </div>
        </div>
      ))}
      {filtered.length === 0 && !loading && <div className="p-8 text-center text-muted">No insects found.</div>}
      <AdminDetailModal isOpen={!!viewingItem} onClose={() => setViewingItem(null)} data={viewingItem} title={viewingItem?.common_name} type="Insect" />
      <ConfirmDialog
        isOpen={confirmDialog.isOpen}
        onClose={() => setConfirmDialog({ isOpen: false, name: null })}
        onConfirm={executeDelete}
        title={`Delete Insect "${confirmDialog.name}"?`}
        message={`Are you sure you want to permanently delete '${confirmDialog.name}'? This will remove its biological profile and disconnect any associated treatment protocols.`}
        confirmText="Delete Species"
        danger={true}
      />
    </div>
  )
}
