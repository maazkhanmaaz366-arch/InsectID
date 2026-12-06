import { useState, useEffect, useCallback } from 'react'
import axios from 'axios'
import { Database, Search, X, Bug, RefreshCw, ShieldCheck } from 'lucide-react'
import { API_BASE } from '../../config'
import DangerBadge from '../common/DangerBadge'

export default function QdrantSpeciesModal({ isOpen, onClose, token }) {
  const [speciesList, setSpeciesList] = useState([])
  const [loading, setLoading] = useState(false)
  const [search, setSearch] = useState('')
  const [collectionInfo, setCollectionInfo] = useState({ name: 'insects_bioclip2', total: 0 })

  const fetchQdrantSpecies = useCallback(async () => {
    setLoading(true)
    try {
      const { data } = await axios.get(`${API_BASE}/api/admin/qdrant/species`, {
        headers: { Authorization: `Bearer ${token}` }
      })
      setSpeciesList(data.species || [])
      setCollectionInfo({
        name: data.collection_name || 'insects_bioclip2',
        total: data.total_indexed_species || 0,
      })
    } catch (err) {
      console.error('Failed to load Qdrant species:', err)
    } finally {
      setLoading(false)
    }
  }, [token])

  useEffect(() => {
    if (!isOpen) return
    const t = setTimeout(() => { fetchQdrantSpecies() }, 0)
    return () => clearTimeout(t)
  }, [isOpen, fetchQdrantSpecies])

  if (!isOpen) return null

  const filtered = speciesList.filter(s =>
    (s.common_name || '').toLowerCase().includes(search.toLowerCase()) ||
    (s.scientific_name || '').toLowerCase().includes(search.toLowerCase()) ||
    (s.slug || '').toLowerCase().includes(search.toLowerCase())
  )

  const totalVectors = speciesList.reduce((acc, curr) => acc + (curr.vector_count || 0), 0)

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200">
      <div className="bg-surface-card border border-surface-divider rounded-2xl w-full max-w-3xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        
        {/* Header */}
        <div className="p-5 border-b border-surface-divider flex items-center justify-between bg-surface-soft/60">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-brand-500/10 border border-brand-500/20 flex items-center justify-center text-brand-600 dark:text-brand-400">
              <Database size={20} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-ink-primary">Qdrant Vector Catalog</h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                  {collectionInfo.name}
                </span>
              </div>
              <p className="text-xs text-ink-muted">
                Species indexed with BioCLIP-2 ViT-L/14 embeddings (768-dim) in local Qdrant engine
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-ink-muted hover:text-ink-primary hover:bg-surface-soft transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Telemetry Bar & Search */}
        <div className="p-4 border-b border-surface-divider bg-surface-soft/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" />
            <input
              type="text"
              placeholder="Search indexed species by common or scientific name..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 bg-surface-card border border-surface-divider rounded-xl text-xs text-ink-primary placeholder:text-ink-muted focus:outline-none focus:border-brand-500 transition-colors"
            />
          </div>

          <div className="flex items-center gap-3 text-xs">
            <div className="px-3 py-1 rounded-lg bg-surface-card border border-surface-divider font-semibold text-ink-primary">
              <span className="text-ink-muted font-normal mr-1">Indexed Species:</span>
              <span className="text-brand-600 dark:text-brand-400">{speciesList.length}</span>
            </div>
            <div className="px-3 py-1 rounded-lg bg-surface-card border border-surface-divider font-semibold text-ink-primary">
              <span className="text-ink-muted font-normal mr-1">Total Points:</span>
              <span className="text-emerald-600 dark:text-emerald-400">{totalVectors}</span>
            </div>
            <button
              onClick={fetchQdrantSpecies}
              disabled={loading}
              className="p-1.5 rounded-lg border border-surface-divider bg-surface-card text-ink-muted hover:text-ink-primary transition-colors disabled:opacity-50"
              title="Refresh Qdrant Database list"
            >
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>

        {/* Species Table */}
        <div className="flex-1 overflow-y-auto divide-y divide-surface-divider">
          {loading && speciesList.length === 0 ? (
            <div className="p-10 text-center text-xs text-ink-muted">
              Loading vectors from Qdrant engine...
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-10 text-center text-xs text-ink-muted">
              {speciesList.length === 0
                ? 'No species vectors indexed in Qdrant yet. Ingest a dataset to populate Qdrant.'
                : 'No species match your search query.'}
            </div>
          ) : (
            filtered.map((item) => (
              <div key={item.id} className="p-4 flex items-center justify-between hover:bg-surface-soft/40 transition-colors">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-surface-soft flex-shrink-0 flex items-center justify-center overflow-hidden border border-surface-divider">
                    {item.sample_crop_image ? (
                      <img
                        src={`${API_BASE}/${item.sample_crop_image}`}
                        alt={item.common_name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Bug size={18} className="text-ink-muted" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold text-ink-primary truncate">{item.common_name}</span>
                      <DangerBadge level={item.danger_level} size="sm" />
                    </div>
                    <div className="flex items-center gap-2 text-xs text-ink-muted mt-0.5">
                      <span className="italic">{item.scientific_name}</span>
                      <span className="font-mono text-[10px] text-ink-secondary bg-surface-soft px-1.5 py-0.2 rounded">
                        slug: {item.slug}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-4 flex-shrink-0">
                  <div className="text-right">
                    <div className="text-xs font-bold text-emerald-600 dark:text-emerald-400 flex items-center justify-end gap-1">
                      <Database size={11} />
                      <span>{item.vector_count} points</span>
                    </div>
                    <div className="text-[10px] text-ink-muted font-mono">
                      768-dim normalized
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="p-3.5 border-t border-surface-divider bg-surface-soft/40 flex items-center justify-between text-xs text-ink-muted">
          <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
            <ShieldCheck size={14} /> Safe RLock synchronized with MongoDB catalog
          </span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl btn-secondary text-xs"
          >
            Close
          </button>
        </div>

      </div>
    </div>
  )
}
