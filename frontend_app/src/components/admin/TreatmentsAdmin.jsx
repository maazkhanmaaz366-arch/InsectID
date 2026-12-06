import { useState, useEffect, useCallback } from 'react'
import axios from 'axios'
import { Plus, Edit, Trash2, Search, HeartPulse, Eye, CheckCircle2, AlertOctagon, Stethoscope } from 'lucide-react'
import toast from 'react-hot-toast'
import AdminDetailModal from './AdminDetailModal'
import ConfirmDialog from './ConfirmDialog'

import { API_BASE } from '../../config'

export default function TreatmentsAdmin({ token }) {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [viewingItem, setViewingItem] = useState(null)
  
  const [confirmDialog, setConfirmDialog] = useState({ isOpen: false, name: null })

  const initialForm = {
    name: '', 
    title: '', 
    dos: [''], 
    donts: [''], 
    doctor_consultation_checklist: [''],
    associated_insects: ['']
  }
  const [formData, setFormData] = useState(initialForm)

  const fetchItems = useCallback(async () => {
    try {
      const { data } = await axios.get(`${API_BASE}/api/treatments/?limit=1000`)
      setItems(data.reverse())
    } catch {
      toast.error('Failed to load treatment protocols')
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
    setFormData({
      name: item.name || '', 
      title: item.title || '', 
      dos: item.dos?.length ? item.dos : [''], 
      donts: item.donts?.length ? item.donts : [''], 
      doctor_consultation_checklist: item.doctor_consultation_checklist?.length ? item.doctor_consultation_checklist : [''],
      associated_insects: item.associated_insects?.length ? item.associated_insects.map(value => typeof value === 'string' ? value : value.common_name || value.name || value.insect_id || '') : ['']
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
      await axios.delete(`${API_BASE}/api/treatments/name/${encodeURIComponent(name)}`, {
        headers: { Authorization: `Bearer ${token}` }
      })
      toast.success('Treatment protocol deleted successfully')
      setConfirmDialog({ isOpen: false, name: null })
      fetchItems()
    } catch {
      toast.error('Failed to delete treatment protocol')
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    try {
      const cleanedData = {
        ...formData,
        dos: formData.dos.filter(x => x.trim() !== ''),
        donts: formData.donts.filter(x => x.trim() !== ''),
        doctor_consultation_checklist: formData.doctor_consultation_checklist.filter(x => x.trim() !== ''),
        associated_insects: formData.associated_insects.filter(x => x.trim() !== '')
      }
      const headers = { Authorization: `Bearer ${token}` }
      if (editingId) {
        await axios.put(`${API_BASE}/api/treatments/name/${encodeURIComponent(editingId)}`, cleanedData, { headers })
        toast.success('Treatment updated successfully')
      } else {
        await axios.post(`${API_BASE}/api/treatments/`, cleanedData, { headers })
        toast.success('Treatment protocol created successfully')
      }
      setIsFormOpen(false)
      fetchItems()
    } catch (err) { 
      toast.error(err.response?.data?.detail || 'Operation failed') 
    }
  }

  const handleArrayChange = (field, index, value) => {
    const newArr = [...formData[field]]
    newArr[index] = value
    setFormData({ ...formData, [field]: newArr })
  }
  const addArrayItem = (field) => {
    setFormData({ ...formData, [field]: [...formData[field], ''] })
  }
  const removeArrayItem = (field, index) => {
    const newArr = formData[field].filter((_, i) => i !== index)
    if (newArr.length === 0) newArr.push('')
    setFormData({ ...formData, [field]: newArr })
  }

  const filtered = items.filter(i => 
    (i.name && i.name.toLowerCase().includes(search.toLowerCase())) || 
    (i.title && i.title.toLowerCase().includes(search.toLowerCase()))
  )

  if (isFormOpen) {
    return (
      <div className="p-6 bg-surface/50 border-b border-surface-divider dark:border-divider/10">
        <h3 className="text-lg font-bold text-ink-primary mb-5 flex items-center gap-2">
          <HeartPulse size={20} className="text-pink-700  dark:text-pink-400" /> 
          {editingId ? 'Edit Treatment Protocol' : 'Create Clinical Treatment Protocol'}
        </h3>

        <form onSubmit={handleSubmit} className="admin-form space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="text-xs text-muted mb-1 block">Protocol Key / Slug *</label>
              <input 
                required 
                placeholder="e.g. wasp_sting_emergency" 
                value={formData.name} 
                onChange={e=>setFormData({...formData, name: e.target.value})} 
                className="w-full bg-surface border border-surface-divider dark:border-divider/10 rounded-xl p-3 text-sm text-white focus:border-pink-400/50 outline-none font-mono text-xs" 
              />
            </div>
            <div>
              <label className="text-xs text-muted mb-1 block">Display Headline Title *</label>
              <input 
                required 
                placeholder="e.g. Emergency First-Aid for Wasp Stings" 
                value={formData.title} 
                onChange={e=>setFormData({...formData, title: e.target.value})} 
                className="w-full bg-surface border border-surface-divider dark:border-divider/10 rounded-xl p-3 text-sm text-white focus:border-pink-400/50 outline-none" 
              />
            </div>
          </div>

          {/* DOs Section */}
          <div className="p-5 rounded-2xl bg-emerald-500/[0.04] border border-emerald-500/20 space-y-3">
            <div className="text-xs font-bold text-emerald-700  dark:text-emerald-400 uppercase tracking-wider flex justify-between items-center">
              <span className="flex items-center gap-1.5"><CheckCircle2 size={14} /> Mandatory DOs (First-Aid Steps)</span>
              <button type="button" onClick={() => addArrayItem('dos')} className="text-emerald-700  dark:text-emerald-400 hover:text-ink-primary dark:hover:text-white font-semibold text-xs">
                + Add Step
              </button>
            </div>
            {formData.dos.map((val, idx) => (
              <div key={idx} className="flex gap-2">
                <input 
                  placeholder={`DO Step #${idx+1} (e.g. Wash area thoroughly with soap)`} 
                  value={val} 
                  onChange={e => handleArrayChange('dos', idx, e.target.value)} 
                  className="flex-1 bg-surface border border-surface-divider dark:border-divider/10 rounded-xl p-2.5 text-sm text-white" 
                />
                <button type="button" onClick={() => removeArrayItem('dos', idx)} className="p-2.5 text-muted hover:text-rose-700  dark:text-rose-400 transition-colors">
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </div>

          {/* DON'Ts Section */}
          <div className="p-5 rounded-2xl bg-rose-500/[0.04] border border-rose-500/20 space-y-3">
            <div className="text-xs font-bold text-rose-700  dark:text-rose-400 uppercase tracking-wider flex justify-between items-center">
              <span className="flex items-center gap-1.5"><AlertOctagon size={14} /> Harmful DON'Ts (Dangerous Actions)</span>
              <button type="button" onClick={() => addArrayItem('donts')} className="text-rose-700  dark:text-rose-400 hover:text-ink-primary dark:hover:text-white font-semibold text-xs">
                + Add Restriction
              </button>
            </div>
            {formData.donts.map((val, idx) => (
              <div key={idx} className="flex gap-2">
                <input 
                  placeholder={`DON'T #${idx+1} (e.g. Do not squeeze the venom sac with tweezers)`} 
                  value={val} 
                  onChange={e => handleArrayChange('donts', idx, e.target.value)} 
                  className="flex-1 bg-surface border border-surface-divider dark:border-divider/10 rounded-xl p-2.5 text-sm text-white" 
                />
                <button type="button" onClick={() => removeArrayItem('donts', idx)} className="p-2.5 text-muted hover:text-rose-700  dark:text-rose-400 transition-colors">
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </div>

          {/* Doctor Consultation Checklist */}
          <div className="p-5 rounded-2xl bg-surface/40 border border-surface-divider dark:border-divider/10 space-y-3">
            <div className="text-xs font-bold text-muted uppercase tracking-wider flex justify-between items-center">
              <span className="flex items-center gap-1.5"><Stethoscope size={14} className="text-pink-700  dark:text-pink-400" /> Emergency Doctor Consultation Checklist</span>
              <button type="button" onClick={() => addArrayItem('doctor_consultation_checklist')} className="text-pink-700  dark:text-pink-400 hover:text-ink-primary dark:hover:text-white font-semibold text-xs">
                + Add Trigger
              </button>
            </div>
            {formData.doctor_consultation_checklist.map((val, idx) => (
              <div key={idx} className="flex gap-2">
                <input 
                  placeholder={`Warning Sign #${idx+1} (e.g. Difficulty swallowing or shortness of breath)`} 
                  value={val} 
                  onChange={e => handleArrayChange('doctor_consultation_checklist', idx, e.target.value)} 
                  className="flex-1 bg-surface border border-surface-divider dark:border-divider/10 rounded-xl p-2.5 text-sm text-white" 
                />
                <button type="button" onClick={() => removeArrayItem('doctor_consultation_checklist', idx)} className="p-2.5 text-muted hover:text-rose-700  dark:text-rose-400 transition-colors">
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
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
              {editingId ? 'Save Changes' : 'Create Protocol'}
            </button>
          </div>
        </form>
      </div>
    )
  }

  return (
    <div className="divide-y divide-divider/10">
      <div className="p-4 flex items-center justify-between bg-surface/30">
        <div className="relative w-72">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input 
            type="text" 
            placeholder="Search treatments or titles..." 
            value={search} 
            onChange={e=>setSearch(e.target.value)} 
            className="w-full bg-surface border border-surface-divider dark:border-divider/10 rounded-xl pl-9 pr-4 py-2 text-sm text-white focus:border-pink-400/50 outline-none" 
          />
        </div>
        <button onClick={openCreate} className="btn-primary py-1.5 px-3.5 text-xs flex items-center gap-1.5">
          <Plus size={15} /> Add Treatment Protocol
        </button>
      </div>

      {loading ? (
        <div className="p-8 text-center text-muted">Loading treatments...</div>
      ) : filtered.length === 0 ? (
        <div className="p-8 text-center text-muted">No treatments found.</div>
      ) : (
        filtered.map((item) => (
          <div key={item.id} className="flex items-center justify-between px-5 py-4 hover:bg-white/[0.02] transition-colors">
            <div className="flex items-center gap-4">
              <div className="w-10 h-10 rounded-xl bg-pink-500/10 text-pink-700  dark:text-pink-400 flex items-center justify-center flex-shrink-0 border border-pink-500/20">
                <HeartPulse size={18} />
              </div>
              <div>
                <div className="text-sm font-bold text-ink-primary flex items-center gap-2">
                  {item.title || item.name}
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-surface font-mono text-muted">
                    {item.name}
                  </span>
                </div>
                <div className="text-xs text-muted flex items-center gap-3 mt-0.5">
                  <span className="text-emerald-700  dark:text-emerald-400 font-semibold">{item.dos?.length || 0} DOs</span>
                  <span>•</span>
                  <span className="text-rose-700  dark:text-rose-400 font-semibold">{item.donts?.length || 0} DON'Ts</span>
                  <span>•</span>
                  <span>{item.doctor_consultation_checklist?.length || 0} Clinical Triggers</span>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button onClick={() => setViewingItem(item)} className="p-2 text-muted hover:text-emerald-700  dark:text-emerald-400 transition-colors" title="View Protocol Details"><Eye size={16} /></button>
              <button onClick={() => openEdit(item)} className="p-2 text-muted hover:text-pink-700  dark:text-pink-400 transition-colors" title="Edit Protocol"><Edit size={16} /></button>
              <button onClick={() => promptDelete(item.name)} className="p-2 text-muted hover:text-rose-700  dark:text-rose-400 transition-colors" title="Delete Protocol"><Trash2 size={16} /></button>
            </div>
          </div>
        ))
      )}

      <AdminDetailModal 
        isOpen={!!viewingItem} 
        onClose={() => setViewingItem(null)} 
        data={viewingItem} 
        title={viewingItem?.title || viewingItem?.name} 
        type="Treatment" 
      />

      <ConfirmDialog
        isOpen={confirmDialog.isOpen}
        onClose={() => setConfirmDialog({ isOpen: false, name: null })}
        onConfirm={executeDelete}
        title={`Delete Protocol "${confirmDialog.name}"?`}
        message={`Are you sure you want to permanently delete '${confirmDialog.name}'? This first-aid procedure will be unlinked from all species.`}
        confirmText="Delete Protocol"
        danger={true}
      />
    </div>
  )
}
