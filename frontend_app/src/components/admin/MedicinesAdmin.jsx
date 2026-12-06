import { useState, useEffect, useCallback } from 'react'
import axios from 'axios'
import { Plus, Edit, Trash2, Search, Pill, Eye } from 'lucide-react'
import toast from 'react-hot-toast'
import AdminDetailModal from './AdminDetailModal'
import ConfirmDialog from './ConfirmDialog'

import { API_BASE } from '../../config'

export default function MedicinesAdmin({ token }) {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [prescriptionFilter, setPrescriptionFilter] = useState('all')
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [viewingItem, setViewingItem] = useState(null)
  
  const [confirmDialog, setConfirmDialog] = useState({ isOpen: false, name: null })

  const initialForm = {
    name: '', generic_name: '', brand_names_pk: [''], 
    administration_route: 'Oral', 
    prescription_status: 'OTC',
    dosage_guidelines: { adults: '', children: '', pregnant_women: '' },
    regional_availability_notes: ''
  }
  const [formData, setFormData] = useState(initialForm)

  const fetchItems = useCallback(async () => {
    try {
      const { data } = await axios.get(`${API_BASE}/api/medicines/?limit=1000`)
      setItems(data.reverse())
    } catch {
      toast.error('Failed to load medicines')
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
      name: item.name, 
      generic_name: item.generic_name || '', 
      brand_names_pk: item.brand_names_pk?.length ? item.brand_names_pk : [''],
      administration_route: item.administration_route || 'Oral',
      prescription_status: item.prescription_status || 'OTC', 
      dosage_guidelines: {
        adults: item.dosage_guidelines?.adults || '',
        children: item.dosage_guidelines?.children || '',
        pregnant_women: item.dosage_guidelines?.pregnant_women || ''
      },
      regional_availability_notes: item.regional_availability_notes || ''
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
      await axios.delete(`${API_BASE}/api/medicines/name/${encodeURIComponent(name)}`, {
        headers: { Authorization: `Bearer ${token}` }
      })
      toast.success('Medicine deleted successfully')
      setConfirmDialog({ isOpen: false, name: null })
      fetchItems()
    } catch {
      toast.error('Failed to delete medicine')
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    try {
      const cleanedData = {
        ...formData,
        brand_names_pk: formData.brand_names_pk.filter(x => x.trim() !== '')
      }
      const headers = { Authorization: `Bearer ${token}` }
      if (editingId) {
        await axios.put(`${API_BASE}/api/medicines/name/${encodeURIComponent(editingId)}`, cleanedData, { headers })
        toast.success('Medicine updated successfully')
      } else {
        await axios.post(`${API_BASE}/api/medicines/`, cleanedData, { headers })
        toast.success('Medicine created successfully')
      }
      setIsFormOpen(false)
      fetchItems()
    } catch (err) { 
      toast.error(err.response?.data?.detail || 'Operation failed') 
    }
  }

  const handleBrandChange = (index, val) => {
    const newArr = [...formData.brand_names_pk]
    newArr[index] = val
    setFormData({ ...formData, brand_names_pk: newArr })
  }
  const addBrand = () => setFormData({ ...formData, brand_names_pk: [...formData.brand_names_pk, ''] })
  const removeBrand = (index) => {
    const newArr = formData.brand_names_pk.filter((_, i) => i !== index)
    if (newArr.length === 0) newArr.push('')
    setFormData({ ...formData, brand_names_pk: newArr })
  }

  const filtered = items.filter(i => {
    const matchesSearch = (i.name || '').toLowerCase().includes(search.toLowerCase()) || (i.generic_name || '').toLowerCase().includes(search.toLowerCase()) || (i.brand_names_pk || []).some(brand => String(brand || '').toLowerCase().includes(search.toLowerCase()))
    const requiresPrescription = (i.prescription_status || '').toLowerCase().includes('prescription')
    return matchesSearch && (prescriptionFilter === 'all' || (prescriptionFilter === 'prescription' ? requiresPrescription : !requiresPrescription))
  })

  if (isFormOpen) {
    return (
      <div className="p-6 bg-surface/50 border-b border-surface-divider dark:border-divider/10">
        <h3 className="text-lg font-bold text-ink-primary mb-5 flex items-center gap-2">
          <Pill size={20} className="text-cyan-700 dark:text-cyan-400" /> 
          {editingId ? 'Edit Medicine' : 'Add New Medicine'}
        </h3>

        <form onSubmit={handleSubmit} className="admin-form space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="text-xs text-muted mb-1 block">Brand / Product Name *</label>
              <input 
                required 
                placeholder="e.g. Paracetamol / Panadol" 
                value={formData.name} 
                onChange={e=>setFormData({...formData, name: e.target.value})} 
                className="w-full bg-surface border border-surface-divider dark:border-divider/10 rounded-xl p-3 text-sm text-white focus:border-cyan-400/50 outline-none" 
              />
            </div>
            <div>
              <label className="text-xs text-muted mb-1 block">Generic (INN) Chemical Name *</label>
              <input 
                required 
                placeholder="e.g. Acetaminophen" 
                value={formData.generic_name} 
                onChange={e=>setFormData({...formData, generic_name: e.target.value})} 
                className="w-full bg-surface border border-surface-divider dark:border-divider/10 rounded-xl p-3 text-sm text-white focus:border-cyan-400/50 outline-none" 
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="text-xs text-muted mb-1 block">Administration Route</label>
              <select 
                value={formData.administration_route} 
                onChange={e=>setFormData({...formData, administration_route: e.target.value})} 
                className="w-full bg-surface border border-surface-divider dark:border-divider/10 rounded-xl p-3 text-sm text-white focus:border-cyan-400/50 outline-none"
              >
                <option value="Oral">Oral</option>
                <option value="Topical">Topical</option>
                <option value="IM">Intramuscular (IM)</option>
                <option value="IV">Intravenous (IV)</option>
                <option value="Subcutaneous">Subcutaneous</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-muted mb-1 block">Prescription Requirement</label>
              <select 
                value={formData.prescription_status} 
                onChange={e=>setFormData({...formData, prescription_status: e.target.value})} 
                className="w-full bg-surface border border-surface-divider dark:border-divider/10 rounded-xl p-3 text-sm text-white focus:border-cyan-400/50 outline-none"
              >
                <option value="OTC">OTC (Over The Counter)</option>
                <option value="Prescription Required">Prescription Required</option>
              </select>
            </div>
          </div>

          {/* Pakistani Brand Names */}
          <div className="p-4 rounded-2xl bg-surface/40 border border-surface-divider dark:border-divider/10 space-y-3">
            <div className="text-xs font-bold text-muted uppercase tracking-wider flex justify-between items-center">
              <span>Pakistani Commercial Brand Names</span>
              <button type="button" onClick={addBrand} className="text-cyan-700 dark:text-cyan-400 hover:text-ink-primary dark:hover:text-white font-semibold text-xs">
                + Add Brand
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {formData.brand_names_pk.map((val, idx) => (
                <div key={idx} className="flex gap-2">
                  <input 
                    placeholder={`Brand #${idx+1} in Pakistan`} 
                    value={val} 
                    onChange={e => handleBrandChange(idx, e.target.value)} 
                    className="flex-1 bg-surface border border-surface-divider dark:border-divider/10 rounded-xl p-2.5 text-sm text-white" 
                  />
                  <button 
                    type="button" 
                    onClick={() => removeBrand(idx)} 
                    className="p-2.5 text-muted hover:text-rose-700  dark:text-rose-400 transition-colors"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Clinical Dosages */}
          <div className="p-4 rounded-2xl bg-surface/40 border border-surface-divider dark:border-divider/10 space-y-3">
            <div className="text-xs font-bold text-muted uppercase tracking-wider">Clinical Dosage Guidelines</div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="text-[11px] text-muted mb-1 block">Adults</label>
                <input 
                  placeholder="e.g. 500mg-1000mg q4-6h" 
                  value={formData.dosage_guidelines.adults || ''} 
                  onChange={e=>setFormData({...formData, dosage_guidelines: {...formData.dosage_guidelines, adults: e.target.value}})} 
                  className="w-full bg-surface border border-surface-divider dark:border-divider/10 rounded-xl p-2.5 text-sm text-white" 
                />
              </div>
              <div>
                <label className="text-[11px] text-muted mb-1 block">Children / Pediatric</label>
                <input 
                  placeholder="e.g. 10-15mg/kg per dose" 
                  value={formData.dosage_guidelines.children || ''} 
                  onChange={e=>setFormData({...formData, dosage_guidelines: {...formData.dosage_guidelines, children: e.target.value}})} 
                  className="w-full bg-surface border border-surface-divider dark:border-divider/10 rounded-xl p-2.5 text-sm text-white" 
                />
              </div>
              <div>
                <label className="text-[11px] text-muted mb-1 block">Pregnant / Nursing Women</label>
                <input 
                  placeholder="Safety instructions" 
                  value={formData.dosage_guidelines.pregnant_women || ''} 
                  onChange={e=>setFormData({...formData, dosage_guidelines: {...formData.dosage_guidelines, pregnant_women: e.target.value}})} 
                  className="w-full bg-surface border border-surface-divider dark:border-divider/10 rounded-xl p-2.5 text-sm text-white" 
                />
              </div>
            </div>
          </div>

          <div>
            <label className="text-xs text-muted mb-1 block">Regional Availability across Pakistan</label>
            <textarea 
              placeholder="e.g. Widely available at community pharmacies nationwide without prescription." 
              value={formData.regional_availability_notes} 
              onChange={e=>setFormData({...formData, regional_availability_notes: e.target.value})} 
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
              {editingId ? 'Save Changes' : 'Create Medicine'}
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
            placeholder="Search medicine, generic name, or brand..."
            value={search} 
            onChange={e=>setSearch(e.target.value)} 
            className="w-full bg-surface-card border border-surface-divider rounded-xl pl-9 pr-4 py-2 text-sm text-ink-primary focus:border-brand-600 outline-none"
          />
        </div>
        <select aria-label="Filter medicines by prescription requirement" value={prescriptionFilter} onChange={e => setPrescriptionFilter(e.target.value)} className="w-full sm:w-52 bg-surface-card border border-surface-divider rounded-xl px-3 py-2 text-sm text-ink-primary">
          <option value="all">All medicines</option>
          <option value="otc">Available without prescription</option>
          <option value="prescription">Prescription required</option>
        </select>
        </div>
        <button onClick={openCreate} className="btn-primary py-1.5 px-3.5 text-xs flex items-center gap-1.5">
          <Plus size={15} /> Add Medicine
        </button>
      </div>

      {loading ? (
        <div className="p-8 text-center text-muted">Loading medicines...</div>
      ) : filtered.length === 0 ? (
        <div className="p-8 text-center text-muted">No medicines found.</div>
      ) : (
        filtered.map((item) => (
          <div key={item.id} className="flex items-center justify-between px-5 py-4 hover:bg-surface-soft/70 transition-colors">
            <div className="flex items-center gap-4">
              <div className="w-10 h-10 rounded-xl bg-cyan-400/10 text-cyan-700 dark:text-cyan-400 flex items-center justify-center flex-shrink-0 border border-cyan-400/20">
                <Pill size={18} />
              </div>
              <div>
                <div className="text-sm font-bold text-ink-primary flex items-center gap-2">
                  {item.name}
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-surface border border-surface-divider dark:border-divider/10 text-muted font-medium">
                    {item.prescription_status || 'OTC'}
                  </span>
                </div>
                <div className="text-xs text-muted">
                  {item.generic_name} • Route: <strong className="text-white/80">{item.administration_route || 'Oral'}</strong>
                  {item.brand_names_pk?.length > 0 && ` • Brands: ${item.brand_names_pk.join(', ')}`}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button onClick={() => setViewingItem(item)} className="p-2 text-muted hover:text-emerald-700  dark:text-emerald-400 transition-colors" title="View Medicine Details"><Eye size={16} /></button>
              <button onClick={() => openEdit(item)} className="p-2 text-muted hover:text-cyan-700 dark:text-cyan-400 transition-colors" title="Edit Medicine"><Edit size={16} /></button>
              <button onClick={() => promptDelete(item.name)} className="p-2 text-muted hover:text-rose-700  dark:text-rose-400 transition-colors" title="Delete Medicine"><Trash2 size={16} /></button>
            </div>
          </div>
        ))
      )}

      <AdminDetailModal 
        isOpen={!!viewingItem} 
        onClose={() => setViewingItem(null)} 
        data={viewingItem} 
        title={viewingItem?.name} 
        type="Medicine" 
      />

      <ConfirmDialog
        isOpen={confirmDialog.isOpen}
        onClose={() => setConfirmDialog({ isOpen: false, name: null })}
        onConfirm={executeDelete}
        title={`Delete Medicine "${confirmDialog.name}"?`}
        message={`Are you sure you want to permanently delete '${confirmDialog.name}'? This pharmaceutical entry will no longer be recommended in identification reports.`}
        confirmText="Delete Medicine"
        danger={true}
      />
    </div>
  )
}
