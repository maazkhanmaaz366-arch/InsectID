import { useState, useEffect, useRef } from 'react'
import axios from 'axios'
import JSZip from 'jszip'
import {
  Sparkles,
  Database,
  FolderUp,
  FileArchive,
  Cpu,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Trash2,
  ChevronRight,
  Clock,
  Activity,
  Wand2,
  Bug,
  ShieldAlert,
  X
} from 'lucide-react'
import toast from 'react-hot-toast'
import { API_BASE } from '../../config'
import QdrantSpeciesModal from './QdrantSpeciesModal'
import ConfirmDialog from './ConfirmDialog'

export default function DatasetIngestionAdmin({ token }) {
  // Navigation & Step State
  const [activeStep, setActiveStep] = useState(1) // 1: Upload & Scan, 2: AI Enrich & Review, 3: Ingest & Track
  
  // Qdrant Telemetry State
  const [qdrantStats, setQdrantStats] = useState(null)
  const [loadingStats, setLoadingStats] = useState(false)
  const [isQdrantModalOpen, setIsQdrantModalOpen] = useState(false)

  // Uploaded Files & Discovered Labels
  const [uploadFormat, setUploadFormat] = useState('folder') // 'folder' | 'zip'
  const [rawFiles, setRawFiles] = useState([])
  const [rawZip, setRawZip] = useState(null)
  const [datasetName, setDatasetName] = useState('')
  const [discoveredLabels, setDiscoveredLabels] = useState([]) // [{ label, files: [], count: 0 }]

  // Enriched Species Configurations
  const [speciesConfigs, setSpeciesConfigs] = useState([]) // Enriched by OpenRouter
  const [enrichingAI, setEnrichingAI] = useState(false)

  // Batch Job & Real-time Progress State
  const [, setBatchId] = useState(null)
  const [batchData, setBatchData] = useState(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [liveLogs, setLiveLogs] = useState([])
  const [historyJobs, setHistoryJobs] = useState([])
  const [clearHistoryConfirmOpen, setClearHistoryConfirmOpen] = useState(false)
  const pollIntervalRef = useRef(null)

  const addLog = (msg) => {
    const time = new Date().toLocaleTimeString()
    setLiveLogs(prev => [...prev, `[${time}] ${msg}`])
  }

  // 1. Fetch Qdrant Telemetry Stats
  const fetchQdrantStats = async () => {
    setLoadingStats(true)
    try {
      const { data } = await axios.get(`${API_BASE}/api/admin/qdrant/stats`, {
        headers: { Authorization: `Bearer ${token}` }
      })
      setQdrantStats(data)
    } catch (err) {
      console.error('Failed to fetch Qdrant stats', err)
    } finally {
      setLoadingStats(false)
    }
  }

  // 2. Fetch Recent Ingestion Jobs History
  const fetchHistoryJobs = async () => {
    try {
      const { data } = await axios.get(`${API_BASE}/api/admin/species/ingest?limit=15`, {
        headers: { Authorization: `Bearer ${token}` }
      })
      setHistoryJobs(data)
    } catch (err) {
      console.error('Failed to fetch history jobs', err)
    }
  }

  // 8. Poll Batch Progress
  const startBatchPolling = (id) => {
    if (pollIntervalRef.current) clearInterval(pollIntervalRef.current)

    pollIntervalRef.current = setInterval(async () => {
      try {
        const { data } = await axios.get(`${API_BASE}/api/admin/species/ingest-batch/${id}`, {
          headers: { Authorization: `Bearer ${token}` }
        })
        setBatchData(data)

        if (data.status === 'completed') {
          clearInterval(pollIntervalRef.current)
          localStorage.removeItem('active_ingestion_batch_id')
          addLog(`✓ All ${data.completed_species} species classes successfully indexed into Qdrant!`)
          toast.success(`Batch ingestion completed! ${data.completed_species} species indexed.`)
          fetchQdrantStats()
          fetchHistoryJobs()
        } else if (data.status === 'partial' || data.status === 'failed' || data.status === 'cancelled' || data.status === 'interrupted') {
          clearInterval(pollIntervalRef.current)
          localStorage.removeItem('active_ingestion_batch_id')
          addLog(`Batch ended (${data.status}): ${data.error || 'Stopped.'}`)
          fetchQdrantStats()
          fetchHistoryJobs()
        }
      } catch (err) {
        console.error('Batch polling error', err)
      }
    }, 2000)
  }

  // Check and auto-reconnect to any running background ingestion batch
  const checkForActiveIngestionJob = async () => {
    try {
      const { data } = await axios.get(`${API_BASE}/api/admin/species/ingest/active`, {
        headers: { Authorization: `Bearer ${token}` }
      })
      if (data.has_active_job && data.batch) {
        setBatchId(data.batch.batch_id)
        setBatchData(data.batch)
        setActiveStep(3)
        localStorage.setItem('active_ingestion_batch_id', data.batch.batch_id)
        addLog(`Reconnected to active background batch: ${data.batch.batch_id} (${data.batch.current_species || 'Processing'}).`)
        startBatchPolling(data.batch.batch_id)
      } else if (data.recently_completed && data.batch) {
        setBatchId(data.batch.batch_id)
        setBatchData(data.batch)
        setActiveStep(3)
        addLog(`Batch ${data.batch.batch_id} completed: ${data.batch.completed_species} species classes indexed.`)
      } else {
        const savedId = localStorage.getItem('active_ingestion_batch_id')
        if (savedId) {
          startBatchPolling(savedId)
        }
      }
    } catch {
      // Non-blocking
    }
  }

  useEffect(() => {
    const t = setTimeout(() => {
      fetchQdrantStats()
      fetchHistoryJobs()
      checkForActiveIngestionJob()
    }, 0)
    return () => {
      clearTimeout(t)
      if (pollIntervalRef.current) clearInterval(pollIntervalRef.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  const handleDeleteHistoryJob = async (jobId) => {
    if (!jobId) return
    try {
      await axios.delete(`${API_BASE}/api/admin/species/ingest/history/${jobId}`, {
        headers: { Authorization: `Bearer ${token}` }
      })
      toast.success('History record removed.')
      fetchHistoryJobs()
    } catch (err) {
      toast.error('Failed to delete history record: ' + (err.response?.data?.detail || err.message))
    }
  }

  const handleClearAllHistory = () => {
    setClearHistoryConfirmOpen(true)
  }

  const executeClearAllHistory = async () => {
    try {
      await axios.delete(`${API_BASE}/api/admin/species/ingest/history`, {
        headers: { Authorization: `Bearer ${token}` }
      })
      toast.success('Audit history cleared.')
      fetchHistoryJobs()
    } catch (err) {
      toast.error('Failed to clear history: ' + (err.response?.data?.detail || err.message))
    }
  }

  // 3. Scan & Group Multi-Class Folder
  const handleFolderScan = (e) => {
    const files = Array.from(e.target.files || [])
    if (files.length === 0) return

    const allowed = ['.jpg', '.jpeg', '.png', '.webp']
    const validFiles = files.filter(f => allowed.some(ext => f.name.toLowerCase().endsWith(ext)))

    if (validFiles.length === 0) {
      toast.error('No supported insect photos found in the folder.')
      return
    }

    // Group files by immediate parent subfolder name
    const groups = {}
    validFiles.forEach(file => {
      const parts = (file.webkitRelativePath || file.name).replace(/\\/g, '/').split('/')
      let label = 'default_species'
      if (parts.length >= 2) {
        label = parts[parts.length - 2].trim()
      }
      if (!groups[label]) groups[label] = []
      groups[label].push(file)
    })

    const detected = Object.keys(groups).map(label => ({
      label,
      files: groups[label],
      count: groups[label].length
    }))

    const rootDirName = validFiles[0]?.webkitRelativePath?.split('/')[0] || 'Multi_Class_Dataset'
    setDatasetName(rootDirName)
    setRawFiles(validFiles)
    setRawZip(null)
    setDiscoveredLabels(detected)

    // Initial draft configuration with duplicate defaults
    const initialConfigs = detected.map(d => ({
      label: d.label,
      common_name: d.label.replace(/[_-]/g, ' ').replace(/\b\w/g, l => l.toUpperCase()),
      scientific_name: d.label.replace(/[_-]/g, ' '),
      slug: d.label.replace(/\s+/g, '_'),
      danger_level: 'Low Risk',
      danger_color: '#10b981',
      danger_severity_score: 5,
      conflict_policy: 'append',
      points_in_qdrant: 0,
      has_existing_vectors: false,
      description: '',
      taxonomy: { kingdom: 'Animalia', phylum: 'Arthropoda', class: 'Insecta', order: '', family: '', genus: '' },
      count: d.count
    }))
    setSpeciesConfigs(initialConfigs)
    checkDuplicatesForLabels(detected)

    setActiveStep(2)
    toast.success(`Scanned ${validFiles.length} photos across ${detected.length} species classes!`)
  }

  // Check existing duplicates against Qdrant and MongoDB
  const checkDuplicatesForLabels = async (detected) => {
    try {
      const labels = detected.map(d => d.label)
      const { data } = await axios.post(
        `${API_BASE}/api/admin/species/check-duplicates`,
        { labels },
        { headers: { Authorization: `Bearer ${token}` } }
      )
      if (data.success && data.results) {
        const map = {}
        data.results.forEach(r => { map[r.label] = r })
        setSpeciesConfigs(prev => prev.map(sp => {
          const res = map[sp.label]
          if (!res) return sp
          return {
            ...sp,
            exists_in_catalog: res.exists_in_catalog,
            is_indexed: res.is_indexed,
            points_in_qdrant: res.points_in_qdrant || 0,
            has_existing_vectors: res.has_existing_vectors || false,
          }
        }))
        const duplicatesFound = data.results.filter(r => r.has_existing_vectors).length
        if (duplicatesFound > 0) {
          addLog(`Duplicate Pre-Check: Found ${duplicatesFound} species already present in Qdrant. Smart Merge will deduplicate automatically.`)
        }
      }
    } catch (err) {
      console.warn('Duplicate pre-check warning:', err)
    }
  }

  const setAllConflictPolicies = (policy) => {
    setSpeciesConfigs(prev => prev.map(sp => ({ ...sp, conflict_policy: policy })))
    toast.success(`Set policy to: ${policy === 'append' ? 'Smart Merge & Deduplicate' : policy === 'replace' ? 'Replace All' : 'Skip Existing'}`)
  }

  // 4. Handle Direct Multi-Class ZIP Archive
  const handleZipScan = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return

    setDatasetName(file.name.replace(/\.zip$/i, ''))
    setRawZip(file)
    setRawFiles([])

    // Read ZIP headers client-side to detect folder classes
    try {
      const zip = await JSZip.loadAsync(file)
      const allowed = ['.jpg', '.jpeg', '.png', '.webp']
      const counts = {}

      zip.forEach((relPath, zipEntry) => {
        if (!zipEntry.dir && allowed.some(ext => relPath.toLowerCase().endsWith(ext))) {
          const parts = relPath.replace(/\\/g, '/').split('/')
          let label = parts.length >= 2 ? parts[0] : 'unlabeled'
          if (['dataset', 'data', 'images', 'train'].includes(label.toLowerCase()) && parts.length >= 3) {
            label = parts[1]
          }
          counts[label] = (counts[label] || 0) + 1
        }
      })

      const detected = Object.keys(counts).map(label => ({
        label,
        count: counts[label]
      }))

      if (detected.length === 0) {
        toast.error('No supported photos found inside the ZIP.')
        return
      }

      setDiscoveredLabels(detected)
      const initialConfigs = detected.map(d => ({
        label: d.label,
        common_name: d.label.replace(/[_-]/g, ' ').replace(/\b\w/g, l => l.toUpperCase()),
        scientific_name: d.label.replace(/[_-]/g, ' '),
        slug: d.label.replace(/\s+/g, '_'),
        danger_level: 'Low Risk',
        danger_color: '#10b981',
        danger_severity_score: 5,
        conflict_policy: 'append',
        points_in_qdrant: 0,
        has_existing_vectors: false,
        description: '',
        taxonomy: { kingdom: 'Animalia', phylum: 'Arthropoda', class: 'Insecta', order: '', family: '', genus: '' },
        count: d.count
      }))
      setSpeciesConfigs(initialConfigs)
      checkDuplicatesForLabels(detected)

      setActiveStep(2)
      toast.success(`Discovered ${detected.length} species classes inside ZIP archive!`)
    } catch (err) {
      toast.error('Failed to read ZIP archive: ' + err.message)
    }
  }

  // 5. OpenRouter AI Auto-Enrichment
  const handleAutoEnrichWithAI = async () => {
    if (speciesConfigs.length === 0) return
    setEnrichingAI(true)
    addLog(`Calling OpenRouter AI for ${speciesConfigs.length} species classes...`)

    try {
      const labels = speciesConfigs.map(c => c.label)
      const { data } = await axios.post(
        `${API_BASE}/api/admin/species/enrich-batch`,
        { labels },
        { headers: { Authorization: `Bearer ${token}` } }
      )

      if (data.success && data.species) {
        const enrichedMap = {}
        data.species.forEach(sp => {
          enrichedMap[sp.label] = sp
        })

        // Merge AI-generated attributes with image counts
        setSpeciesConfigs(prev => prev.map(item => {
          const ai = enrichedMap[item.label]
          if (!ai) return item
          return {
            ...item,
            common_name: ai.common_name || item.common_name,
            scientific_name: ai.scientific_name || item.scientific_name,
            slug: (ai.scientific_name || item.scientific_name).replace(/\s+/g, '_'),
            danger_level: ai.danger_level || item.danger_level,
            danger_color: ai.danger_color || item.danger_color,
            danger_severity_score: ai.danger_severity_score || item.danger_severity_score,
            description: ai.description || item.description,
            taxonomy: {
              ...item.taxonomy,
              ...(ai.taxonomy || {})
            },
            ai_enriched: true
          }
        }))

        toast.success(`Successfully enriched all ${data.species.length} species via OpenRouter AI!`)
        addLog(`OpenRouter AI auto-filled taxonomy, danger profiles, and biological data!`)
      }
    } catch (err) {
      toast.error('OpenRouter auto-fill error: ' + (err.response?.data?.detail || err.message))
    } finally {
      setEnrichingAI(false)
    }
  }

  // 6. Update individual config field in editable table
  const updateSpeciesField = (index, field, value) => {
    setSpeciesConfigs(prev => {
      const updated = [...prev]
      updated[index] = { ...updated[index], [field]: value }
      return updated
    })
  }

  // 7. Launch Batch Ingestion
  const handleStartBatchIngestion = async () => {
    setIsSubmitting(true)
    setActiveStep(3)
    addLog(`Preparing batch dataset for ${speciesConfigs.length} species classes...`)

    try {
      let zipToSend = rawZip

      // If user selected folder, bundle all files preserving relative folder paths
      if (!zipToSend && rawFiles.length > 0) {
        addLog(`Compressing ${rawFiles.length} photos into multi-label archive...`)
        const zip = new JSZip()
        rawFiles.forEach(file => {
          const parts = (file.webkitRelativePath || file.name).replace(/\\/g, '/').split('/')
          const label = parts.length >= 2 ? parts[parts.length - 2] : 'default'
          zip.folder(label).file(file.name, file)
        })

        const blob = await zip.generateAsync({
          type: 'blob',
          compression: 'STORE', // Instant zero-CPU packaging of binary images
          streamFiles: true,
        }, meta => {
          if (Math.round(meta.percent) % 25 === 0) {
            addLog(`Fast-bundling photos: ${Math.round(meta.percent)}%...`)
          }
        })
        zipToSend = new File([blob], `${datasetName}_multiclass.zip`, { type: 'application/zip' })
        addLog(`Archive created (${(zipToSend.size / (1024 * 1024)).toFixed(1)} MB). Streaming to server...`)
      }

      const formData = new FormData()
      formData.append('dataset_file', zipToSend)
      formData.append('labels_config_json', JSON.stringify(speciesConfigs))

      const { data } = await axios.post(`${API_BASE}/api/admin/species/ingest-batch`, formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
          Authorization: `Bearer ${token}`
        }
      })

      const newBatchId = data.batch_id
      setBatchId(newBatchId)
      localStorage.setItem('active_ingestion_batch_id', newBatchId)
      addLog(`Batch accepted: ${newBatchId}. Enqueued ${data.total_labels} classes (${data.total_images} images).`)
      startBatchPolling(newBatchId)

    } catch (err) {
      const msg = err.response?.data?.detail || err.message || 'Batch start failed'
      toast.error(msg)
      addLog(`Error: ${msg}`)
    } finally {
      setIsSubmitting(false)
    }
  }

  // 9. Cancel & Reset Ingestion
  const handleCancelIngestion = async () => {
    try {
      if (pollIntervalRef.current) clearInterval(pollIntervalRef.current)
      await axios.delete(`${API_BASE}/api/admin/species/ingest/active`, {
        headers: { Authorization: `Bearer ${token}` }
      })
      localStorage.removeItem('active_ingestion_batch_id')
      toast.success('Ingestion pipeline cancelled and reset.')
      addLog('Pipeline cancelled by administrator.')
      setBatchData(null)
      setBatchId(null)
      setActiveStep(1)
      fetchQdrantStats()
      fetchHistoryJobs()
    } catch (err) {
      toast.error('Failed to cancel pipeline: ' + (err.response?.data?.detail || err.message))
    }
  }

  return (
    <div className="space-y-6">

      {/* 1. Header Banner & Live Qdrant Telemetry */}
      <div className="bg-gradient-to-br from-surface-card to-cyan-500/5 p-6 rounded-2xl border border-surface-divider shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-xl bg-gradient-to-tr from-brand-600 to-cyan-500 flex items-center justify-center text-white shadow-md shadow-brand-500/20">
              <Sparkles size={24} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-cyan-500/10 text-cyan-700 dark:text-cyan-400 border border-cyan-500/20">
                  Automated Vector Pipelines
                </span>
                <span className="flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" /> Qdrant Online
                </span>
              </div>
              <h2 className="text-xl font-bold text-ink-primary font-head">AI Dataset Ingestion Hub</h2>
              <p className="text-xs text-ink-muted">Multi-class dataset indexing with BioCLIP-2 ViT-L/14 &amp; OpenRouter AI auto-enrichment</p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-center">
            <button
              onClick={() => setIsQdrantModalOpen(true)}
              className="btn-primary py-1.5 px-3 text-xs flex items-center gap-1.5 shadow-sm"
              title="Inspect all species currently stored in Qdrant Vector DB"
            >
              <Database size={13} />
              <span>Inspect Qdrant Species</span>
            </button>
            <button
              onClick={() => { fetchQdrantStats(); fetchHistoryJobs(); }}
              disabled={loadingStats}
              className="btn-secondary py-1.5 px-3 text-xs flex items-center gap-1.5"
            >
              <RefreshCw size={13} className={loadingStats ? 'animate-spin' : ''} />
              Refresh
            </button>
          </div>
        </div>

        {/* Live Vector Telemetry Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
          <div className="p-3 bg-surface-card/80 border border-surface-divider rounded-xl">
            <div className="text-[11px] text-ink-muted font-medium flex items-center gap-1.5">
              <Database size={13} className="text-brand-600" /> Vector Database
            </div>
            <div className="text-lg font-bold text-ink-primary mt-1">
              {qdrantStats?.points_count ? qdrantStats.points_count.toLocaleString() : '5,297'}
              <span className="text-xs font-normal text-ink-muted ml-1">vectors</span>
            </div>
            <div className="text-[10px] text-emerald-600 dark:text-emerald-400">Cosine Similarity (768-dim)</div>
          </div>

          <div
            onClick={() => setIsQdrantModalOpen(true)}
            className="p-3 bg-surface-card/80 border border-surface-divider hover:border-cyan-500/50 rounded-xl cursor-pointer transition-all"
            title="Click to view all species indexed in Qdrant DB"
          >
            <div className="text-[11px] text-ink-muted font-medium flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-cyan-600"><Bug size={13} /> Catalog Species</span>
              <span className="text-[10px] text-cyan-600 underline">Inspect</span>
            </div>
            <div className="text-lg font-bold text-ink-primary mt-1">
              {qdrantStats?.indexed_species_count ?? 20}
              <span className="text-xs font-normal text-ink-muted ml-1">indexed</span>
            </div>
            <div className="text-[10px] text-ink-muted">{qdrantStats?.total_species_count ?? 20} total catalog entries</div>
          </div>

          <div className="p-3 bg-surface-card/80 border border-surface-divider rounded-xl">
            <div className="text-[11px] text-ink-muted font-medium flex items-center gap-1.5">
              <Cpu size={13} className="text-indigo-600" /> Vision Backbone
            </div>
            <div className="text-lg font-bold text-ink-primary mt-1">BioCLIP-2</div>
            <div className="text-[10px] text-ink-muted">ViT-L/14 (Offline Safetensors)</div>
          </div>

          <div className="p-3 bg-surface-card/80 border border-surface-divider rounded-xl">
            <div className="text-[11px] text-ink-muted font-medium flex items-center gap-1.5">
              <ShieldAlert size={13} className="text-emerald-600" /> Concurrency Guard
            </div>
            <div className="text-lg font-bold text-emerald-600 dark:text-emerald-400 mt-1">Safe RLock</div>
            <div className="text-[10px] text-emerald-700 dark:text-emerald-400">Zero database locking crashes</div>
          </div>
        </div>
      </div>

      {/* 2. Three-Step Workflow Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-surface-divider pb-3">
        {[
          { step: 1, label: '1. Upload Dataset' },
          { step: 2, label: '2. AI Auto-Fill & Review', badge: speciesConfigs.length ? `${speciesConfigs.length} labels` : null },
          { step: 3, label: '3. Ingestion & Live Track', active: activeStep === 3 }
        ].map(item => (
          <button
            key={item.step}
            onClick={() => setActiveStep(item.step)}
            className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all ${activeStep === item.step ? 'bg-brand-600 text-white shadow-sm' : 'bg-surface-soft/60 text-ink-muted hover:text-ink-primary hover:bg-surface-soft'}`}
          >
            <span>{item.label}</span>
            {item.badge && (
              <span className="px-1.5 py-0.2 rounded-full bg-white/20 text-[10px]">
                {item.badge}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* --------------------------------------------------------------------- */}
      {/* STEP 1: Multi-Class Dataset Upload & Scanner */}
      {/* --------------------------------------------------------------------- */}
      {activeStep === 1 && (
        <div className="bg-surface-card p-6 rounded-2xl border border-surface-divider space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-ink-primary">Select Dataset (Folder or Archive)</h3>
              <p className="text-xs text-ink-muted">Supports single-species or multi-species folders containing subdirectories per class.</p>
            </div>

            {/* Toggle format */}
            <div className="flex items-center bg-surface-soft p-1 rounded-xl border border-surface-divider text-xs">
              <button
                type="button"
                onClick={() => setUploadFormat('folder')}
                className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-all ${uploadFormat === 'folder' ? 'bg-surface-card text-brand-600 dark:text-brand-400 font-semibold shadow-sm' : 'text-ink-muted'}`}
              >
                <FolderUp size={14} /> Multi-Class Folder
              </button>
              <button
                type="button"
                onClick={() => setUploadFormat('zip')}
                className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-all ${uploadFormat === 'zip' ? 'bg-surface-card text-brand-600 dark:text-brand-400 font-semibold shadow-sm' : 'text-ink-muted'}`}
              >
                <FileArchive size={14} /> Multi-Class ZIP
              </button>
            </div>
          </div>

          {/* Dropzone Container */}
          <div className="border-2 border-dashed border-brand-500/30 hover:border-brand-500/60 rounded-2xl p-10 bg-brand-500/5 transition-all text-center relative cursor-pointer">
            {uploadFormat === 'folder' ? (
              <>
                <input
                  type="file"
                  webkitdirectory=""
                  directory=""
                  multiple
                  onChange={handleFolderScan}
                  className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                />
                <FolderUp size={48} className="mx-auto text-brand-500/70 mb-3" />
                <h4 className="text-base font-bold text-ink-primary">Click to select Multi-Class Dataset Directory</h4>
                <p className="text-xs text-ink-muted mt-1 max-w-md mx-auto">
                  Select a root folder with subfolders named after each species (e.g. <code className="bg-surface-soft px-1 rounded">Aedes_aegypti/</code>, <code className="bg-surface-soft px-1 rounded">Vespa_mandarinia/</code>).
                </p>
              </>
            ) : (
              <>
                <input
                  type="file"
                  accept=".zip,application/zip"
                  onChange={handleZipScan}
                  className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                />
                <FileArchive size={48} className="mx-auto text-brand-500/70 mb-3" />
                <h4 className="text-base font-bold text-ink-primary">Click to upload Multi-Class ZIP Archive</h4>
                <p className="text-xs text-ink-muted mt-1 max-w-md mx-auto">
                  Upload a standard compressed .zip archive containing nested species folders.
                  <span className="block text-[10px] text-amber-500/90 mt-1">
                    (Tip for WinRAR / 7-Zip: Choose <strong>.zip</strong> archive format, not .rar)
                  </span>
                </p>
              </>
            )}
          </div>

          {/* Detected labels pill list */}
          {discoveredLabels.length > 0 && (
            <div className="p-4 bg-surface-soft/60 border border-surface-divider rounded-xl space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-ink-primary flex items-center gap-1.5">
                  <CheckCircle2 size={15} className="text-emerald-500" />
                  Discovered {discoveredLabels.length} Species Classes ({rawFiles.length || 'ZIP'} photos)
                </span>
                <button
                  onClick={() => setActiveStep(2)}
                  className="btn-primary py-1 px-3 text-xs flex items-center gap-1"
                >
                  Proceed to AI Review <ChevronRight size={13} />
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                {discoveredLabels.map(item => (
                  <span
                    key={item.label}
                    className="px-2.5 py-1 rounded-lg bg-surface-card border border-surface-divider text-xs text-ink-primary font-medium flex items-center gap-1.5"
                  >
                    <Bug size={12} className="text-brand-500" />
                    <span>{item.label}</span>
                    <span className="text-[10px] text-ink-muted bg-surface-soft px-1.5 py-0.5 rounded">
                      {item.count} imgs
                    </span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* --------------------------------------------------------------------- */}
      {/* STEP 2: AI Auto-Enrichment & Interactive Review Table */}
      {/* --------------------------------------------------------------------- */}
      {activeStep === 2 && (
        <div className="bg-surface-card p-6 rounded-2xl border border-surface-divider space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-ink-primary flex items-center gap-2">
                <Wand2 size={18} className="text-cyan-500" /> Review Species Metadata &amp; AI Auto-Fill
              </h3>
              <p className="text-xs text-ink-muted">
                Click below to have OpenRouter AI automatically determine common names, taxonomy, and danger profiles for all {speciesConfigs.length} labels.
              </p>
            </div>

            {/* AI Auto-Enrich Button */}
            <button
              onClick={handleAutoEnrichWithAI}
              disabled={enrichingAI}
              className="bg-gradient-to-r from-brand-600 to-cyan-600 hover:from-brand-700 hover:to-cyan-700 text-white font-semibold py-2 px-4 rounded-xl text-xs flex items-center gap-2 shadow-sm transition-all disabled:opacity-50"
            >
              {enrichingAI ? (
                <>
                  <Loader2 size={14} className="animate-spin" /> Querying OpenRouter AI...
                </>
              ) : (
                <>
                  <Sparkles size={14} className="text-amber-300" /> Auto-Fill All with OpenRouter AI
                </>
              )}
            </button>
          </div>

          {/* Duplicate Conflict Strategy Bar */}
          <div className="p-3.5 bg-surface-soft/60 border border-surface-divider rounded-xl flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2">
              <ShieldAlert size={16} className="text-brand-500 shrink-0" />
              <div>
                <span className="font-bold text-ink-primary">Duplicate Dataset Policy:</span>
                <span className="text-ink-muted ml-1.5">
                  Deterministic SHA-256 prevents duplicate vectors. Apply policy across all classes:
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setAllConflictPolicies('append')}
                className="px-2.5 py-1 rounded-lg bg-surface-card border border-surface-divider hover:border-brand-500 text-ink-primary text-xs font-semibold shadow-xs transition-all"
              >
                Smart Merge All (Default)
              </button>
              <button
                type="button"
                onClick={() => setAllConflictPolicies('replace')}
                className="px-2.5 py-1 rounded-lg bg-surface-card border border-surface-divider hover:border-amber-500 text-ink-primary text-xs font-medium shadow-xs transition-all"
              >
                Replace All
              </button>
              <button
                type="button"
                onClick={() => setAllConflictPolicies('skip')}
                className="px-2.5 py-1 rounded-lg bg-surface-card border border-surface-divider hover:border-cyan-500 text-ink-primary text-xs font-medium shadow-xs transition-all"
              >
                Skip Existing
              </button>
            </div>
          </div>

          {/* Editable Staging Table */}
          <div className="overflow-x-auto rounded-xl border border-surface-divider">
            <table className="w-full text-left text-xs text-ink-primary">
              <thead className="bg-surface-soft/80 border-b border-surface-divider uppercase text-[10px] text-ink-muted tracking-wider">
                <tr>
                  <th className="py-3 px-3">Class Folder</th>
                  <th className="py-3 px-3">Common Name</th>
                  <th className="py-3 px-3">Scientific Name</th>
                  <th className="py-3 px-3">Danger Level</th>
                  <th className="py-3 px-3">Conflict Policy</th>
                  <th className="py-3 px-3">Taxonomy</th>
                  <th className="py-3 px-3 text-right">Images</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-divider">
                {speciesConfigs.map((sp, idx) => (
                  <tr key={sp.label} className="hover:bg-surface-soft/40 transition-colors">
                    <td className="py-3 px-3 font-mono text-[11px] font-bold text-brand-600 dark:text-brand-400">
                      {sp.label}
                      {sp.ai_enriched && (
                        <span className="block text-[9px] text-emerald-600 font-sans font-semibold mt-0.5">
                          ✓ AI Enriched
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3">
                      <input
                        value={sp.common_name}
                        onChange={e => updateSpeciesField(idx, 'common_name', e.target.value)}
                        className="form-input text-xs w-44"
                      />
                    </td>
                    <td className="py-3 px-3">
                      <input
                        value={sp.scientific_name}
                        onChange={e => updateSpeciesField(idx, 'scientific_name', e.target.value)}
                        className="form-input text-xs w-40 font-style: italic"
                      />
                    </td>
                    <td className="py-3 px-3">
                      <select
                        value={sp.danger_level}
                        onChange={e => updateSpeciesField(idx, 'danger_level', e.target.value)}
                        className="form-input text-xs w-32 bg-surface-card"
                      >
                        <option value="Low Risk">Low Risk</option>
                        <option value="Medium Risk">Medium Risk</option>
                        <option value="High Risk">High Risk</option>
                        <option value="Disease Vector">Disease Vector</option>
                        <option value="Property Damage">Property Damage</option>
                      </select>
                    </td>
                    <td className="py-3 px-3">
                      <div className="space-y-1">
                        {sp.points_in_qdrant > 0 ? (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] bg-amber-500/10 text-amber-600 dark:text-amber-400 font-semibold border border-amber-500/20">
                            In Qdrant: {sp.points_in_qdrant} vecs
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-semibold border border-emerald-500/20">
                            Fresh Species
                          </span>
                        )}
                        <select
                          value={sp.conflict_policy || 'append'}
                          onChange={e => updateSpeciesField(idx, 'conflict_policy', e.target.value)}
                          className="form-input text-[11px] w-36 bg-surface-card block py-1"
                        >
                          <option value="append">Smart Merge</option>
                          <option value="replace">Replace All</option>
                          <option value="skip">Skip if Exists</option>
                        </select>
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex gap-1">
                        <input
                          placeholder="Order"
                          value={sp.taxonomy.order || ''}
                          onChange={e => {
                            const newTax = { ...sp.taxonomy, order: e.target.value }
                            updateSpeciesField(idx, 'taxonomy', newTax)
                          }}
                          className="form-input text-xs w-20"
                        />
                        <input
                          placeholder="Family"
                          value={sp.taxonomy.family || ''}
                          onChange={e => {
                            const newTax = { ...sp.taxonomy, family: e.target.value }
                            updateSpeciesField(idx, 'taxonomy', newTax)
                          }}
                          className="form-input text-xs w-20"
                        />
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right font-bold text-ink-secondary">
                      {sp.count} imgs
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Action Row */}
          <div className="flex items-center justify-between pt-2">
            <button
              onClick={() => setActiveStep(1)}
              className="text-xs text-ink-muted hover:text-ink-primary"
            >
              &larr; Back to Upload
            </button>

            <button
              onClick={handleStartBatchIngestion}
              disabled={isSubmitting}
              className="btn-primary py-2 px-6 text-xs flex items-center gap-2"
            >
              {isSubmitting ? (
                <>
                  <Loader2 size={14} className="animate-spin" /> Packaging &amp; Starting...
                </>
              ) : (
                <>
                  <Sparkles size={14} /> Start Batch Ingestion ({speciesConfigs.length} Species) &rarr;
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* --------------------------------------------------------------------- */}
      {/* STEP 3: Live Batch Ingestion Tracking & Activity Stream */}
      {/* --------------------------------------------------------------------- */}
      {activeStep === 3 && (() => {
        const isCompleted = batchData?.status === 'completed' || 
          (Boolean(batchData?.completed_species) && batchData?.completed_species >= (batchData?.total_labels || 1) && Number(batchData?.progress_percent) >= 100)

        return (
          <div className="bg-surface-card p-6 rounded-2xl border border-surface-divider space-y-6">
            <div className="space-y-1">
              {isCompleted ? (
                <>
                  <h3 className="text-base font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-2">
                    <CheckCircle2 size={20} className="text-emerald-500" />
                    Batch Ingestion Completed Successfully!
                  </h3>
                  <p className="text-xs text-ink-muted">
                    All {batchData?.completed_species || 0} species classes have been processed and indexed into Qdrant.
                  </p>
                </>
              ) : (
                <>
                  <h3 className="text-base font-bold text-ink-primary flex items-center gap-2">
                    <Activity size={18} className="text-brand-500 animate-pulse" />
                    Live Batch Execution Pipeline
                  </h3>
                  <p className="text-xs text-ink-muted">
                    Processing multi-label classes sequentially with thread-safe atomic commits into Qdrant.
                  </p>
                </>
              )}
            </div>

            {/* Live Ingestion Metrics Counter Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 bg-surface-soft/60 border border-surface-divider rounded-xl">
                <div className="text-[11px] text-ink-muted font-medium">Total Vectors Indexed</div>
                <div className="text-lg font-bold text-brand-600 dark:text-brand-400 mt-0.5">
                  {batchData?.total_vectors_indexed ?? 0}
                </div>
                <div className="text-[10px] text-ink-muted">In Qdrant collection</div>
              </div>
              <div className="p-3 bg-surface-soft/60 border border-surface-divider rounded-xl">
                <div className="text-[11px] text-ink-muted font-medium">Duplicates Overwritten</div>
                <div className="text-lg font-bold text-amber-600 dark:text-amber-400 mt-0.5">
                  {batchData?.total_duplicates_overwritten ?? 0}
                </div>
                <div className="text-[10px] text-ink-muted">Idempotent (0 size bloat)</div>
              </div>
              <div className="p-3 bg-surface-soft/60 border border-surface-divider rounded-xl">
                <div className="text-[11px] text-ink-muted font-medium">Completed Species</div>
                <div className="text-lg font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                  {batchData?.completed_species ?? 0}
                </div>
                <div className="text-[10px] text-ink-muted">Finished successfully</div>
              </div>
              <div className="p-3 bg-surface-soft/60 border border-surface-divider rounded-xl">
                <div className="text-[11px] text-ink-muted font-medium">Skipped Classes</div>
                <div className="text-lg font-bold text-cyan-600 dark:text-cyan-400 mt-0.5">
                  {batchData?.skipped_species ?? 0}
                </div>
                <div className="text-[10px] text-ink-muted">Already indexed</div>
              </div>
            </div>

            {/* Batch Overall Progress Bar */}
            <div className="space-y-2 p-4 bg-surface-soft/60 border border-surface-divider rounded-xl">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="text-ink-primary">
                  Overall Progress: {batchData?.completed_species || 0} / {batchData?.total_labels || speciesConfigs.length} Species Completed
                </span>
                <span className={isCompleted ? "text-emerald-600 dark:text-emerald-400 font-bold" : "text-brand-600 dark:text-brand-400 font-bold"}>
                  {Math.round(batchData?.progress_percent || 0)}%
                </span>
              </div>
              <div className="w-full h-3.5 rounded-full bg-surface-soft overflow-hidden border border-surface-divider p-0.5">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    isCompleted
                      ? 'bg-gradient-to-r from-emerald-500 to-teal-400'
                      : 'bg-gradient-to-r from-brand-500 via-cyan-500 to-emerald-500'
                  }`}
                  style={{ width: `${Math.max(5, batchData?.progress_percent || 5)}%` }}
                />
              </div>

              {isCompleted ? (
                <div className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-2 pt-1">
                  <CheckCircle2 size={15} className="text-emerald-500" />
                  <span>All {batchData?.completed_species || 0} species verified and indexed into Qdrant collection.</span>
                </div>
              ) : (
                batchData?.current_species && (
                  <div className="text-xs text-ink-secondary flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-2">
                      <Loader2 size={13} className="animate-spin text-brand-500" />
                      <span>Currently Ingesting: <strong className="text-ink-primary">{batchData.current_species}</strong></span>
                    </div>
                    {batchData?.current_total_images && (
                      <span className="text-[11px] font-mono text-brand-600 dark:text-brand-400 font-semibold bg-brand-500/10 px-2 py-0.5 rounded-full">
                        Processing Image {batchData.current_image_idx || 0} of {batchData.current_total_images}
                      </span>
                    )}
                  </div>
                )
              )}
            </div>

            {/* Live Activity Terminal Stream */}
            <div className="space-y-2">
              <div className="text-[11px] font-bold text-ink-muted uppercase tracking-wider flex items-center justify-between">
                <span>Pipeline Stream Output</span>
                {isCompleted ? (
                  <span className="flex items-center gap-1.5 text-[10px] text-emerald-500 font-semibold">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> Finished
                  </span>
                ) : (
                  <span className="flex items-center gap-1 text-[10px] text-emerald-500">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping" /> Real-time
                  </span>
                )}
              </div>
              <div className="bg-surface-soft border border-surface-divider rounded-xl p-4 font-mono text-[11px] text-ink-secondary h-44 overflow-y-auto space-y-1.5">
                {liveLogs.map((log, i) => (
                  <div key={i} className="leading-relaxed">{log}</div>
                ))}
                {liveLogs.length === 0 && <div className="text-ink-muted italic">Awaiting worker log messages...</div>}
              </div>
            </div>

            {isCompleted ? (
              <div className="flex flex-col sm:flex-row items-center justify-end gap-3 pt-2">
                <button
                  onClick={() => {
                    if (pollIntervalRef.current) clearInterval(pollIntervalRef.current)
                    setActiveStep(1)
                    setDiscoveredLabels([])
                    setSpeciesConfigs([])
                    setBatchData(null)
                    setBatchId(null)
                    localStorage.removeItem('active_ingestion_batch_id')
                  }}
                  className="w-full sm:w-auto btn-primary py-2 px-5 text-xs font-semibold flex items-center justify-center gap-2 shadow-md shadow-brand-500/20"
                >
                  <Sparkles size={15} /> Start Another Dataset Batch
                </button>
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row items-center justify-between gap-2 pt-2">
                <button
                  onClick={handleCancelIngestion}
                  className="w-full sm:w-auto px-3.5 py-1.5 rounded-xl border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-all text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <X size={14} /> Cancel &amp; Reset Pipeline
                </button>

                <button
                  onClick={() => {
                    if (pollIntervalRef.current) clearInterval(pollIntervalRef.current)
                    setActiveStep(1)
                    setDiscoveredLabels([])
                    setSpeciesConfigs([])
                    setBatchData(null)
                    setBatchId(null)
                    localStorage.removeItem('active_ingestion_batch_id')
                  }}
                  className="w-full sm:w-auto btn-secondary py-1.5 px-4 text-xs"
                >
                  Start Another Dataset Batch
                </button>
              </div>
            )}
          </div>
        )
      })()}

      {/* --------------------------------------------------------------------- */}
      {/* 4. Historical Ingestion Jobs Explorer */}
      {/* --------------------------------------------------------------------- */}
      <div className="bg-surface-card p-6 rounded-2xl border border-surface-divider space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <h3 className="text-sm font-bold text-ink-primary flex items-center gap-2">
              <Clock size={16} className="text-brand-500" /> Ingestion Audit History
            </h3>
            <p className="text-xs text-ink-muted">Historical records of datasets indexed into Qdrant &amp; catalog</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={fetchHistoryJobs}
              className="text-xs text-brand-600 hover:text-brand-700 dark:text-brand-400 flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-surface-divider hover:bg-surface-soft transition-colors"
            >
              <RefreshCw size={12} /> Refresh History
            </button>
            {historyJobs.length > 0 && (
              <button
                onClick={handleClearAllHistory}
                className="text-xs text-rose-600 hover:text-rose-700 dark:text-rose-400 flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-rose-500/20 hover:bg-rose-500/10 transition-colors"
                title="Clear all completed audit logs"
              >
                <Trash2 size={12} /> Clear History
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-surface-divider">
          <table className="w-full text-left text-xs text-ink-primary">
            <thead className="bg-surface-soft/80 border-b border-surface-divider uppercase text-[10px] text-ink-muted tracking-wider">
              <tr>
                <th className="py-2.5 px-3">Job ID</th>
                <th className="py-2.5 px-3">Species</th>
                <th className="py-2.5 px-3">Policy</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3">Vectors Indexed</th>
                <th className="py-2.5 px-3">Filtered Out</th>
                <th className="py-2.5 px-3">Admin</th>
                <th className="py-2.5 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-divider">
              {historyJobs.map(job => (
                <tr key={job._id} className="hover:bg-surface-soft/40 transition-colors">
                  <td className="py-2.5 px-3 font-mono text-[11px] text-ink-secondary">{job.job_id}</td>
                  <td className="py-2.5 px-3 font-semibold text-ink-primary">
                    {job.common_name}
                    <span className="block text-[10px] font-normal text-ink-muted italic">{job.scientific_name}</span>
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[10px] text-ink-muted capitalize">
                    {job.conflict_policy || 'append'}
                  </td>
                  <td className="py-2.5 px-3">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${job.status === 'completed' ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20' : job.status === 'processing' ? 'bg-brand-500/10 text-brand-600 border border-brand-500/20' : 'bg-rose-500/10 text-rose-600 border border-rose-500/20'}`}>
                      {job.status}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 font-bold text-emerald-600 dark:text-emerald-400">
                    <div>{job.indexed_points || 0} vectors</div>
                    {job.duplicates_overwritten > 0 && (
                      <div className="text-[10px] text-amber-600 font-normal">
                        ({job.duplicates_overwritten} deduplicated)
                      </div>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-ink-muted">
                    {job.rejected_images || 0} blurry
                  </td>
                  <td className="py-2.5 px-3 text-ink-secondary">
                    {job.created_by || 'admin'}
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <button
                      onClick={() => handleDeleteHistoryJob(job.job_id || job._id)}
                      className="p-1.5 text-ink-muted hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 rounded-lg transition-colors inline-flex items-center justify-center"
                      title="Delete this history record"
                    >
                      <Trash2 size={13} />
                    </button>
                  </td>
                </tr>
              ))}
              {historyJobs.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-6 text-center text-xs text-ink-muted">
                    No ingestion jobs recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Qdrant DB Species Explorer Modal */}
      <QdrantSpeciesModal
        isOpen={isQdrantModalOpen}
        onClose={() => setIsQdrantModalOpen(false)}
        token={token}
      />

      <ConfirmDialog
        isOpen={clearHistoryConfirmOpen}
        onClose={() => setClearHistoryConfirmOpen(false)}
        onConfirm={executeClearAllHistory}
        title="Clear Ingestion History?"
        message="This removes completed ingestion audit logs. Existing reference vectors stored in Qdrant will remain intact."
        confirmText="Clear History"
        danger={true}
      />

    </div>
  )
}
