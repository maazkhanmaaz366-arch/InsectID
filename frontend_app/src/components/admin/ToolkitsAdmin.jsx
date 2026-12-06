import { useState, useEffect, useCallback } from 'react'
import axios from 'axios'
import { Plus, Edit, Trash2, Search, Briefcase, Eye, Upload, PackageCheck } from 'lucide-react'
import toast from 'react-hot-toast'
import AdminDetailModal from './AdminDetailModal'
import ConfirmDialog from './ConfirmDialog'

import { API_BASE } from '../../config'

export default function ToolkitsAdmin({ token }) {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [viewingItem, setViewingItem] = useState(null)
  
  const [confirmDialog, setConfirmDialog] = useState({ isOpen: false, name: null })

  const initialForm = { name: '', description: '', items: [''], image: null }
  const [formData, setFormData] = useState(initialForm)
  const [imageFile, setImageFile] = useState(null)

  const fetchItems = useCallback(async () => {
    try {
      const { data } = await axios.get(`${API_BASE}/api/toolkits/?limit=1000`)
      setItems(data.reverse())
    } catch {
      toast.error('Failed to load toolkits')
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
    setImageFile(null)
    setEditingId(null)
    setIsFormOpen(true)
  }

  const openEdit = (item) => {
    setFormData({
      name: item.name, 
      description: item.description || '', 
      items: item.items?.length ? item.items : [''],
      image: item.image || null
    })
    setImageFile(null)
    setEditingId(item.id || item._id)
    setIsFormOpen(true)
  }

  const promptDelete = (item) => {
    setConfirmDialog({ 
      isOpen: true, 
      id: typeof item === 'object' ? (item.id || item._id) : null,
      name: typeof item === 'object' ? item.name : item 
    })
  }

  const executeDelete = async () => {
    const target = confirmDialog.id ? `id/${confirmDialog.id}` : `name/${encodeURIComponent(confirmDialog.name)}`
    if (!confirmDialog.id && !confirmDialog.name) return
    try {
      await axios.delete(`${API_BASE}/api/toolkits/${target}`, {
        headers: { Authorization: `Bearer ${token}` }
      })
      toast.success('Toolkit deleted successfully')
      setConfirmDialog({ isOpen: false, id: null, name: null })
      fetchItems()
    } catch (err) { 
      toast.error(err.response?.data?.detail || 'Failed to delete toolkit') 
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    try {
      const cleanedData = {
        ...formData,
        items: formData.items.filter(x => x.trim() !== '')
      }
      const headers = { Authorization: `Bearer ${token}` }
      let savedId = editingId
      
      if (editingId) {
        const { data: updated } = await axios.put(`${API_BASE}/api/toolkits/id/${editingId}`, cleanedData, { headers })
        savedId = updated.id || editingId
        toast.success('Toolkit updated successfully')
      } else {
        const { data: created } = await axios.post(`${API_BASE}/api/toolkits/`, cleanedData, { headers })
        savedId = created.id
        toast.success('Toolkit created successfully')
      }
      
      if (imageFile && savedId) {
        const formDataObj = new FormData()
        formDataObj.append('file', imageFile)
        await axios.post(`${API_BASE}/api/toolkits/id/${savedId}/image`, formDataObj, { headers })
        toast.success('Image uploaded successfully')
      }
      
      setIsFormOpen(false)
      fetchItems()
    } catch (err) { 
      toast.error(err.response?.data?.detail || 'Operation failed') 
    }
  }

  const handleArrayChange = (index, value) => {
    const newArr = [...formData.items]
    newArr[index] = value
    setFormData({ ...formData, items: newArr })
  }
  const addArrayItem = () => {
    setFormData({ ...formData, items: [...formData.items, ''] })
  }
  const removeArrayItem = (index) => {
    const newArr = formData.items.filter((_, i) => i !== index)
    if (newArr.length === 0) newArr.push('')
    setFormData({ ...formData, items: newArr })
  }

  const filtered = items.filter(i => 
    i.name.toLowerCase().includes(search.toLowerCase()) || 
    (i.description && i.description.toLowerCase().includes(search.toLowerCase()))
  )

  if (isFormOpen) {
    return (
      <div className="p-6 bg-surface/50 border-b border-surface-divider dark:border-divider/10">
        <h3 className="text-lg font-bold text-ink-primary mb-5 flex items-center gap-2">
          <Briefcase size={20} className="text-amber-700 dark:text-amber-400" /> 
          {editingId ? 'Edit First-Aid Toolkit' : 'Assemble New First-Aid Toolkit'}
        </h3>

        <form onSubmit={handleSubmit} className="admin-form space-y-5">
          <div>
            <label className="text-xs text-muted mb-1 block">Toolkit Name *</label>
            <input 
              required 
              placeholder="e.g. Anaphylaxis Emergency Response Kit" 
              value={formData.name} 
              onChange={e=>setFormData({...formData, name: e.target.value})} 
              className="w-full bg-surface border border-surface-divider dark:border-divider/10 rounded-xl p-3 text-sm text-white focus:border-amber-400/50 outline-none" 
            />
          </div>

          <div>
            <label className="text-xs text-muted mb-1 block">Purpose & Clinical Description *</label>
            <textarea 
              required 
              placeholder="e.g. Rapid deployment pack containing epinephrine and antihistamines for acute systemic envenomation." 
              value={formData.description} 
              onChange={e=>setFormData({...formData, description: e.target.value})} 
              className="w-full bg-surface border border-surface-divider dark:border-divider/10 rounded-xl p-3 text-sm text-white focus:border-amber-400/50 outline-none" 
              rows={3} 
            />
          </div>
          
          {/* Items Included */}
          <div className="p-4 rounded-2xl bg-surface/40 border border-surface-divider dark:border-divider/10 space-y-3">
            <div className="text-xs font-bold text-muted uppercase tracking-wider flex justify-between items-center">
              <span className="flex items-center gap-1.5"><PackageCheck size={13} className="text-amber-700 dark:text-amber-400" /> Equipment & Drugs Contained</span>
              <button type="button" onClick={addArrayItem} className="text-amber-700 dark:text-amber-400 hover:text-ink-primary dark:hover:text-white font-semibold text-xs">
                + Add Item
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {formData.items.map((val, idx) => (
                <div key={idx} className="flex gap-2">
                  <input 
                    placeholder={`Item #${idx+1} (e.g. EpiPen 0.3mg, Cold compress)`} 
                    value={val} 
                    onChange={e => handleArrayChange(idx, e.target.value)} 
                    className="flex-1 bg-surface border border-surface-divider dark:border-divider/10 rounded-xl p-2.5 text-sm text-white" 
                  />
                  <button 
                    type="button" 
                    onClick={() => removeArrayItem(idx)} 
                    className="p-2.5 text-muted hover:text-rose-700  dark:text-rose-400 transition-colors"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Image Upload */}
          <div className="p-5 border border-dashed border-amber-400/30 rounded-2xl bg-amber-400/5 flex flex-col items-center justify-center gap-2">
            <Upload className="text-amber-700 dark:text-amber-400 mb-1" size={24} />
            <div className="text-sm text-main font-semibold">Attach Toolkit Display Image</div>
            <input 
              type="file" 
              accept="image/*" 
              onChange={e => setImageFile(e.target.files[0])} 
              className="text-xs text-muted file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-amber-400/10 file:text-amber-700 dark:text-amber-400 hover:file:bg-amber-400/20 cursor-pointer" 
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
              {editingId ? 'Save Changes' : 'Create Toolkit'}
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
            placeholder="Search toolkits..." 
            value={search} 
            onChange={e=>setSearch(e.target.value)} 
            className="w-full bg-surface border border-surface-divider dark:border-divider/10 rounded-xl pl-9 pr-4 py-2 text-sm text-white focus:border-amber-400/50 outline-none" 
          />
        </div>
        <button onClick={openCreate} className="btn-primary py-1.5 px-3.5 text-xs flex items-center gap-1.5">
          <Plus size={15} /> Add Toolkit
        </button>
      </div>

      {loading ? (
        <div className="p-8 text-center text-muted">Loading toolkits...</div>
      ) : filtered.length === 0 ? (
        <div className="p-8 text-center text-muted">No toolkits found.</div>
      ) : (
        filtered.map((item) => (
          <div key={item.id} className="flex items-center justify-between px-5 py-4 hover:bg-white/[0.02] transition-colors">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-surface border border-surface-divider dark:border-divider/10 overflow-hidden flex items-center justify-center flex-shrink-0">
                {item.image ? (
                  <img 
                    src={item.image.startsWith('http') ? item.image : `${API_BASE}/images/${item.image}`} 
                    alt={item.name} 
                    className="w-full h-full object-cover" 
                  />
                ) : (
                  <Briefcase size={20} className="text-amber-700 dark:text-amber-400" />
                )}
              </div>
              <div>
                <div className="text-sm font-bold text-ink-primary">{item.name}</div>
                <div className="text-xs text-muted flex items-center gap-2 mt-0.5">
                  <span className="text-amber-700 dark:text-amber-400 font-semibold">{item.items?.length || 0} items included</span>
                  <span>•</span>
                  <span className="truncate max-w-md">{item.description}</span>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button onClick={() => setViewingItem(item)} className="p-2 text-muted hover:text-emerald-700  dark:text-emerald-400 transition-colors" title="View Toolkit Details"><Eye size={16} /></button>
              <button onClick={() => openEdit(item)} className="p-2 text-muted hover:text-amber-700 dark:text-amber-400 transition-colors" title="Edit Toolkit"><Edit size={16} /></button>
              <button onClick={() => promptDelete(item)} className="p-2 text-muted hover:text-rose-700  dark:text-rose-400 transition-colors" title="Delete Toolkit"><Trash2 size={16} /></button>
            </div>
          </div>
        ))
      )}

      <AdminDetailModal 
        isOpen={!!viewingItem} 
        onClose={() => setViewingItem(null)} 
        data={viewingItem} 
        title={viewingItem?.name} 
        type="Toolkit" 
      />

      <ConfirmDialog
        isOpen={confirmDialog.isOpen}
        onClose={() => setConfirmDialog({ isOpen: false, name: null })}
        onConfirm={executeDelete}
        title={`Delete Toolkit "${confirmDialog.name}"?`}
        message={`Are you sure you want to permanently delete '${confirmDialog.name}'? Users will no longer be guided to this kit.`}
        confirmText="Delete Toolkit"
        danger={true}
      />
    </div>
  )
}
