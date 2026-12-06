import { useState, useEffect, useCallback } from 'react'
import axios from 'axios'
import { Plus, Edit, Trash2, Search, MapPin, Eye, Compass, Navigation, Phone, ExternalLink, Building2 } from 'lucide-react'
import toast from 'react-hot-toast'
import AdminDetailModal from './AdminDetailModal'
import ConfirmDialog from './ConfirmDialog'

import { API_BASE } from '../../config'

// Quick preset coordinates for major Pakistani cities
const PK_CITY_PRESETS = [
  { name: 'Rawalpindi / Islamabad', province: 'Punjab', lat: 33.6007, lng: 73.0679 },
  { name: 'Lahore', province: 'Punjab', lat: 31.5204, lng: 74.3587 },
  { name: 'Karachi', province: 'Sindh', lat: 24.8607, lng: 67.0011 },
  { name: 'Peshawar', province: 'Khyber Pakhtunkhwa', lat: 34.0151, lng: 71.5249 },
  { name: 'Quetta', province: 'Balochistan', lat: 30.1798, lng: 66.9750 },
  { name: 'Swat Valley', province: 'Khyber Pakhtunkhwa', lat: 35.2227, lng: 72.4258 },
  { name: 'Gilgit', province: 'Gilgit-Baltistan', lat: 35.9221, lng: 74.3087 },
  { name: 'Multan', province: 'Punjab', lat: 30.1575, lng: 71.5249 }
]

export default function RegionsAdmin({ token }) {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [provinceFilter, setProvinceFilter] = useState('all')
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [viewingItem, setViewingItem] = useState(null)

  const [confirmDialog, setConfirmDialog] = useState({ isOpen: false, name: null })

  const initialForm = {
    name: '',
    province: 'Punjab',
    country: 'Pakistan',
    climate_type: 'Humid Subtropical',
    timezone: 'Asia/Karachi',
    elevation_m: '',
    latitude: '33.6007',
    longitude: '73.0679',
    emergency_contacts: [{ service: 'Rescue 1122', number: '1122' }],
    nearest_major_hospitals: [{ name: 'Holy Family Hospital', has_antivenom: false, phone: '', location: null }],
    traditional_remedies_notes: '',
    climate_considerations: ''
  }
  const [formData, setFormData] = useState(initialForm)

  const fetchItems = useCallback(async () => {
    try {
      const { data } = await axios.get(`${API_BASE}/api/regions/?limit=1000`)
      setItems(data.reverse())
    } catch {
      toast.error('Failed to load geographic regions')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    const t = setTimeout(() => { fetchItems() }, 0)
    return () => clearTimeout(t)
  }, [fetchItems])

  const openCreate = () => {
    setFormData(initialForm)
    setEditingId(null)
    setIsFormOpen(true)
  }

  const openEdit = (item) => {
    const lat = item.location?.coordinates?.[1] ?? ''
    const lng = item.location?.coordinates?.[0] ?? ''

    setFormData({
      name: item.name,
      province: item.province || 'Punjab',
      country: item.country || 'Pakistan',
      climate_type: item.climate_type || '',
      timezone: item.timezone || 'Asia/Karachi',
      elevation_m: item.elevation_m == null ? '' : String(item.elevation_m),
      latitude: lat ? String(lat) : '',
      longitude: lng ? String(lng) : '',
      emergency_contacts: item.emergency_contacts?.length ? item.emergency_contacts : [{ service: '', number: '' }],
      nearest_major_hospitals: item.nearest_major_hospitals?.length ? item.nearest_major_hospitals.map(h => typeof h === 'string' ? { name: h, has_antivenom: false, phone: '', location: null } : { ...h, name: h.name || '', phone: h.phone || '', has_antivenom: Boolean(h.has_antivenom) }) : [{ name: '', has_antivenom: false, phone: '', location: null }],
      traditional_remedies_notes: item.traditional_remedies_notes || '',
      climate_considerations: item.climate_considerations || ''
    })
    setEditingId(item.name)
    setIsFormOpen(true)
  }

  const promptDelete = (name) => {
    setConfirmDialog({ isOpen: true, name })
  }

  const executeDelete = async () => {
    const name = confirmDialog.name
    if (!name) return
    try {
      await axios.delete(`${API_BASE}/api/regions/name/${encodeURIComponent(name)}`, {
        headers: { Authorization: `Bearer ${token}` }
      })
      toast.success('Region deleted successfully')
      setConfirmDialog({ isOpen: false, name: null })
      fetchItems()
    } catch {
      toast.error('Failed to delete region')
    }
  }

  const applyPreset = (preset) => {
    setFormData(prev => ({
      ...prev,
      name: prev.name || preset.name,
      province: preset.province,
      latitude: String(preset.lat),
      longitude: String(preset.lng)
    }))
    toast.success(`Coordinates loaded for ${preset.name}`)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    try {
      const lat = parseFloat(formData.latitude)
      const lng = parseFloat(formData.longitude)

      const payload = {
        name: formData.name.trim(),
        province: formData.province.trim(),
        country: formData.country.trim() || 'Pakistan',
        climate_type: formData.climate_type.trim(),
        timezone: formData.timezone.trim() || 'Asia/Karachi',
        elevation_m: formData.elevation_m === '' ? null : Number(formData.elevation_m),
        location: (!isNaN(lat) && !isNaN(lng)) ? {
          type: "Point",
          coordinates: [lng, lat] // GeoJSON is [longitude, latitude]
        } : null,
        nearest_major_hospitals: formData.nearest_major_hospitals.filter(h => h.name?.trim()).map(h => ({ ...h, name: h.name.trim(), phone: h.phone?.trim() || null })),
        emergency_contacts: formData.emergency_contacts.filter(c => c.service?.trim() && c.number?.trim()),
        traditional_remedies_notes: formData.traditional_remedies_notes,
        climate_considerations: formData.climate_considerations
      }

      const headers = { Authorization: `Bearer ${token}` }
      if (editingId) {
        await axios.put(`${API_BASE}/api/regions/name/${encodeURIComponent(editingId)}`, payload, { headers })
        toast.success('Region updated successfully')
      } else {
        await axios.post(`${API_BASE}/api/regions/`, payload, { headers })
        toast.success('Geospatial region registered successfully')
      }
      setIsFormOpen(false)
      fetchItems()
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Operation failed')
    }
  }

  // Hospital Handlers
  const handleHospitalChange = (index, field, value) => {
    const newArr = [...formData.nearest_major_hospitals]
    newArr[index] = { ...newArr[index], [field]: value }
    setFormData({ ...formData, nearest_major_hospitals: newArr })
  }
  const addHospital = () => setFormData({ ...formData, nearest_major_hospitals: [...formData.nearest_major_hospitals, { name: '', has_antivenom: false, phone: '', location: null }] })
  const removeHospital = (index) => {
    const newArr = formData.nearest_major_hospitals.filter((_, i) => i !== index)
    if (newArr.length === 0) newArr.push({ name: '', has_antivenom: false, phone: '', location: null })
    setFormData({ ...formData, nearest_major_hospitals: newArr })
  }

  // Emergency Contacts Handlers
  const handleContactChange = (index, field, value) => {
    const newArr = [...formData.emergency_contacts]
    newArr[index][field] = value
    setFormData({ ...formData, emergency_contacts: newArr })
  }
  const addContact = () => setFormData({ ...formData, emergency_contacts: [...formData.emergency_contacts, { service: '', number: '' }] })
  const removeContact = (index) => setFormData({ ...formData, emergency_contacts: formData.emergency_contacts.filter((_, i) => i !== index) })

  const filtered = items.filter(i => {
    const matchesSearch = (i.name || '').toLowerCase().includes(search.toLowerCase()) || (i.province || '').toLowerCase().includes(search.toLowerCase())
    return matchesSearch && (provinceFilter === 'all' || i.province === provinceFilter)
  })

  if (isFormOpen) {
    return (
      <div className="p-6 bg-surface/50 border-b border-surface-divider dark:border-divider/10">
        <h3 className="text-lg font-bold text-ink-primary mb-5 flex items-center gap-2">
          <Compass size={20} className="text-indigo-700 dark:text-indigo-400" />
          {editingId ? 'Edit Region' : 'Register New Geospatial Region'}
        </h3>

        <form onSubmit={handleSubmit} className="admin-form space-y-6">

          {/* Preset Quick Picks */}
          <div className="p-4 rounded-2xl bg-indigo-500/[0.04] border border-indigo-500/20">
            <div className="text-xs font-bold text-indigo-700 dark:text-indigo-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
              <Navigation size={13} /> Quick Pakistani Region Presets (Click to autofill GPS)
            </div>
            <div className="flex flex-wrap gap-1.5">
              {PK_CITY_PRESETS.map(p => (
                <button
                  key={p.name}
                  type="button"
                  onClick={() => applyPreset(p)}
                  className="px-2.5 py-1 rounded-lg text-xs bg-surface border border-surface-divider dark:border-divider/10 text-muted hover:text-ink-primary dark:hover:text-white hover:border-indigo-400/50 transition-colors"
                >
                  {p.name}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="text-xs text-muted mb-1 block">Region / City Name *</label>
              <input
                required
                placeholder="e.g. Rawalpindi"
                value={formData.name}
                onChange={e=>setFormData({...formData, name: e.target.value})}
                className="w-full bg-surface border border-surface-divider dark:border-divider/10 rounded-xl p-3 text-sm text-white focus:border-indigo-400/50 outline-none"
              />
            </div>
            <div>
              <label className="text-xs text-muted mb-1 block">Province / Administrative Division *</label>
              <select
                value={formData.province}
                onChange={e=>setFormData({...formData, province: e.target.value})}
                className="w-full bg-surface border border-surface-divider dark:border-divider/10 rounded-xl p-3 text-sm text-white focus:border-indigo-400/50 outline-none"
              >
                <option value="Punjab">Punjab</option>
                <option value="Sindh">Sindh</option>
                <option value="Khyber Pakhtunkhwa">Khyber Pakhtunkhwa</option>
                <option value="Balochistan">Balochistan</option>
                <option value="Gilgit-Baltistan">Gilgit-Baltistan</option>
                <option value="Azad Jammu & Kashmir">Azad Jammu & Kashmir</option>
                <option value="Islamabad Capital Territory">Islamabad Capital Territory</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="text-xs text-muted mb-1 block">Timezone</label>
              <input value={formData.timezone} onChange={e => setFormData({ ...formData, timezone: e.target.value })} placeholder="Asia/Karachi" className="w-full bg-surface border border-surface-divider dark:border-divider/10 rounded-xl p-3 text-sm text-white" />
            </div>
            <div>
              <label className="text-xs text-muted mb-1 block">Elevation (meters)</label>
              <input type="number" value={formData.elevation_m} onChange={e => setFormData({ ...formData, elevation_m: e.target.value })} placeholder="Optional" className="w-full bg-surface border border-surface-divider dark:border-divider/10 rounded-xl p-3 text-sm text-white" />
            </div>
          </div>

          {/* Geospatial GPS Coordinates */}
          <div className="p-4 rounded-2xl bg-surface/40 border border-surface-divider dark:border-divider/10 space-y-3">
            <div className="text-xs font-bold text-muted uppercase tracking-wider flex items-center justify-between">
              <span className="flex items-center gap-1.5"><MapPin size={13} className="text-indigo-700 dark:text-indigo-400" /> Geospatial Coordinates (GeoPoint)</span>
              {formData.latitude && formData.longitude && (
                <a
                  href={`https://www.google.com/maps?q=${formData.latitude},${formData.longitude}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-indigo-700 dark:text-indigo-400 hover:text-ink-primary dark:hover:text-white text-xs flex items-center gap-1 font-semibold"
                >
                  <ExternalLink size={12} /> Test on Google Maps
                </a>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="text-[11px] text-muted mb-1 block">Latitude (°N)</label>
                <input
                  type="number"
                  step="0.0001"
                  placeholder="e.g. 33.6007"
                  value={formData.latitude}
                  onChange={e=>setFormData({...formData, latitude: e.target.value})}
                  className="w-full bg-surface border border-surface-divider dark:border-divider/10 rounded-xl p-2.5 text-sm text-white"
                />
              </div>
              <div>
                <label className="text-[11px] text-muted mb-1 block">Longitude (°E)</label>
                <input
                  type="number"
                  step="0.0001"
                  placeholder="e.g. 73.0679"
                  value={formData.longitude}
                  onChange={e=>setFormData({...formData, longitude: e.target.value})}
                  className="w-full bg-surface border border-surface-divider dark:border-divider/10 rounded-xl p-2.5 text-sm text-white"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="text-xs text-muted mb-1 block">Country</label>
              <input
                required
                placeholder="Pakistan"
                value={formData.country}
                onChange={e=>setFormData({...formData, country: e.target.value})}
                className="w-full bg-surface border border-surface-divider dark:border-divider/10 rounded-xl p-3 text-sm text-white"
              />
            </div>
            <div>
              <label className="text-xs text-muted mb-1 block">Climate Classification</label>
              <input
                required
                placeholder="e.g. Humid Subtropical, Alpine, Semi-arid"
                value={formData.climate_type}
                onChange={e=>setFormData({...formData, climate_type: e.target.value})}
                className="w-full bg-surface border border-surface-divider dark:border-divider/10 rounded-xl p-3 text-sm text-white"
              />
            </div>
          </div>

          {/* Hospitals */}
          <div className="p-4 rounded-2xl bg-surface/40 border border-surface-divider dark:border-divider/10 space-y-3">
            <div className="text-xs font-bold text-muted uppercase tracking-wider flex justify-between items-center">
              <span className="flex items-center gap-1.5"><Building2 size={13} className="text-indigo-700 dark:text-indigo-400" /> Nearest Hospitals (Antivenom Centers)</span>
              <button type="button" onClick={addHospital} className="text-indigo-700 dark:text-indigo-400 hover:text-ink-primary dark:hover:text-white font-semibold text-xs">
                + Add Hospital
              </button>
            </div>
            {formData.nearest_major_hospitals.map((hospital, idx) => (
              <div key={idx} className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto_auto] gap-2 items-center">
                <input
                  placeholder={`Hospital Name #${idx+1}`}
                  value={hospital.name}
                  onChange={e => handleHospitalChange(idx, 'name', e.target.value)}
                  className="w-full bg-surface border border-surface-divider dark:border-divider/10 rounded-xl p-2.5 text-sm text-white"
                />
                <input type="tel" placeholder="Phone (optional)" value={hospital.phone || ''} onChange={e => handleHospitalChange(idx, 'phone', e.target.value)} className="w-full bg-surface border border-surface-divider dark:border-divider/10 rounded-xl p-2.5 text-sm text-white" />
                <label className="flex items-center gap-2 text-xs text-muted whitespace-nowrap"><input type="checkbox" checked={Boolean(hospital.has_antivenom)} onChange={e => handleHospitalChange(idx, 'has_antivenom', e.target.checked)} /> Antivenom</label>
                <button type="button" onClick={() => removeHospital(idx)} className="p-2.5 text-muted hover:text-rose-700  dark:text-rose-400 transition-colors">
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </div>

          {/* Emergency Contacts */}
          <div className="p-4 rounded-2xl bg-surface/40 border border-surface-divider dark:border-divider/10 space-y-3">
            <div className="text-xs font-bold text-muted uppercase tracking-wider flex justify-between items-center">
              <span className="flex items-center gap-1.5"><Phone size={13} className="text-indigo-700 dark:text-indigo-400" /> Emergency Hotline Services</span>
              <button type="button" onClick={addContact} className="text-indigo-700 dark:text-indigo-400 hover:text-ink-primary dark:hover:text-white font-semibold text-xs">
                + Add Contact
              </button>
            </div>
            {formData.emergency_contacts.map((contact, idx) => (
              <div key={idx} className="flex flex-col sm:flex-row gap-2">
                <input
                  placeholder="Service (e.g. Rescue 1122, Edhi Foundation)"
                  value={contact.service || ''}
                  onChange={e => handleContactChange(idx, 'service', e.target.value)}
                  className="flex-1 bg-surface border border-surface-divider dark:border-divider/10 rounded-xl p-2.5 text-sm text-white"
                />
                <input
                  placeholder="Emergency Phone Number (e.g. 1122)"
                  value={contact.number || ''}
                  onChange={e => handleContactChange(idx, 'number', e.target.value)}
                  className="w-full sm:w-1/3 bg-surface border border-surface-divider dark:border-divider/10 rounded-xl p-2.5 text-sm text-white font-mono"
                />
                <button type="button" onClick={() => removeContact(idx)} className="p-2.5 text-muted hover:text-rose-700  dark:text-rose-400 transition-colors">
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </div>

          <div>
            <label className="text-xs text-muted mb-1 block">Traditional Local Remedies & Folklore Knowledge</label>
            <textarea
              placeholder="e.g. Local application of crushed neem leaf paste or calamine for itching."
              value={formData.traditional_remedies_notes}
              onChange={e=>setFormData({...formData, traditional_remedies_notes: e.target.value})}
              className="w-full bg-surface border border-surface-divider dark:border-divider/10 rounded-xl p-3 text-sm text-white"
              rows={2}
            />
          </div>

          <div>
            <label className="text-xs text-muted mb-1 block">Seasonal & Climate Risk Considerations</label>
            <textarea
              placeholder="e.g. Monsoon humidity spikes mosquito breeding; Post-harvest wasp density increases."
              value={formData.climate_considerations}
              onChange={e=>setFormData({...formData, climate_considerations: e.target.value})}
              className="w-full bg-surface border border-surface-divider dark:border-divider/10 rounded-xl p-3 text-sm text-white"
              rows={2}
            />
          </div>

          <div className="flex justify-end gap-3 pt-3 border-t border-surface-divider dark:border-divider/10">
            <button
              type="button"
              onClick={() => setIsFormOpen(false)}
              className="px-4 py-2 text-sm text-muted hover:text-ink-primary dark:hover:text-white"
            >
              Cancel
            </button>
            <button type="submit" className="btn-primary">
              {editingId ? 'Save Changes' : 'Register Region'}
            </button>
          </div>
        </form>
      </div>
    )
  }

  return (
    <div className="divide-y divide-surface-divider">
      <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-surface-soft/60">
        <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
        <div className="relative w-full sm:w-72">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input
            type="text"
            placeholder="Search regions or provinces..."
            value={search}
            onChange={e=>setSearch(e.target.value)}
            className="w-full bg-surface-card border border-surface-divider rounded-xl pl-9 pr-4 py-2 text-sm text-ink-primary focus:border-brand-600 outline-none"
          />
        </div>
        <select aria-label="Filter regions by province" value={provinceFilter} onChange={e => setProvinceFilter(e.target.value)} className="w-full sm:w-56 bg-surface-card border border-surface-divider rounded-xl px-3 py-2 text-sm text-ink-primary">
          <option value="all">All provinces and territories</option>
          {[...new Set(items.map(item => item.province).filter(Boolean))].sort().map(province => <option key={province} value={province}>{province}</option>)}
        </select>
        </div>
        <button onClick={openCreate} className="btn-primary py-1.5 px-3.5 text-xs flex items-center gap-1.5">
          <Plus size={15} /> Add Geospatial Region
        </button>
      </div>

      {loading ? (
        <div className="p-8 text-center text-muted">Loading regions...</div>
      ) : filtered.length === 0 ? (
        <div className="p-8 text-center text-muted">No regions found.</div>
      ) : (
        filtered.map((item) => {
          const coords = item.location?.coordinates
          const hasCoords = coords && coords.length >= 2

          return (
            <div key={item.id} className="flex items-center justify-between px-5 py-4 hover:bg-surface-soft/70 transition-colors">
              <div className="flex items-center gap-4">
                <div className="w-10 h-10 rounded-xl bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 flex items-center justify-center flex-shrink-0 border border-indigo-500/20">
                  <MapPin size={18} />
                </div>
                <div>
                  <div className="text-sm font-bold text-ink-primary flex items-center gap-2">
                    {item.name}
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-surface border border-surface-divider dark:border-divider/10 text-indigo-700 dark:text-indigo-300 font-semibold">
                      {item.province}
                    </span>
                  </div>
                  <div className="text-xs text-muted flex items-center gap-3 mt-0.5">
                    <span>{item.climate_type}</span>
                    {hasCoords && (
                      <>
                        <span>•</span>
                        <span className="font-mono text-xs text-muted/80 flex items-center gap-1">
                          <Navigation size={10} className="text-indigo-700 dark:text-indigo-400" /> {coords[1].toFixed(3)}°N, {coords[0].toFixed(3)}°E
                        </span>
                      </>
                    )}
                    <span>•</span>
                    <span>{item.emergency_contacts?.length || 0} Contacts</span>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button onClick={() => setViewingItem(item)} className="p-2 text-muted hover:text-emerald-700  dark:text-emerald-400 transition-colors" title="View Region Details"><Eye size={16} /></button>
                <button onClick={() => openEdit(item)} className="p-2 text-muted hover:text-indigo-700 dark:text-indigo-400 transition-colors" title="Edit Region"><Edit size={16} /></button>
                <button onClick={() => promptDelete(item.name)} className="p-2 text-muted hover:text-rose-700  dark:text-rose-400 transition-colors" title="Delete Region"><Trash2 size={16} /></button>
              </div>
            </div>
          )
        })
      )}

      <AdminDetailModal
        isOpen={!!viewingItem}
        onClose={() => setViewingItem(null)}
        data={viewingItem}
        title={viewingItem?.name}
        type="Region"
      />

      <ConfirmDialog
        isOpen={confirmDialog.isOpen}
        onClose={() => setConfirmDialog({ isOpen: false, name: null })}
        onConfirm={executeDelete}
        title={`Delete Region "${confirmDialog.name}"?`}
        message={`Are you sure you want to permanently delete '${confirmDialog.name}'? Species mapped to this region will lose geographical links.`}
        confirmText="Delete Region"
        danger={true}
      />
    </div>
  )
}
