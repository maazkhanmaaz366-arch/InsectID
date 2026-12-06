import { useState, useEffect, useRef } from 'react'
import { Search, MapPin, Briefcase, Bug, X } from 'lucide-react'
import axios from 'axios'
import { API_BASE } from '../config'

const EMPTY_ARRAY = []

export default function AutocompleteSearch({
  data = EMPTY_ARRAY,
  searchKey = 'common_name',
  placeholder = 'Search...',
  onSelect,
  icon: Icon = Search,
  type = 'item',
  remoteApiUrl = null,
  value = '',
  onChange = null,
}) {
  const [internalQuery, setInternalQuery] = useState(value)
  const [isOpen, setIsOpen] = useState(false)
  const [recommendations, setRecommendations] = useState([])
  const [isLoading, setIsLoading] = useState(false)
  const [remoteError, setRemoteError] = useState(false)
  const wrapperRef = useRef(null)

  const currentQuery = onChange ? value : internalQuery
  const visibleRecommendations = currentQuery.trim() === '' ? EMPTY_ARRAY : recommendations

  useEffect(() => {
    const trimmed = currentQuery.trim()
    if (!trimmed) return

    if (remoteApiUrl) {
      const timer = setTimeout(async () => {
        setIsLoading(true)
        setRemoteError(false)
        try {
          const { data: res } = await axios.get(`${remoteApiUrl}?q=${encodeURIComponent(trimmed)}&limit=6`)
          setRecommendations(Array.isArray(res) ? res : (res?.results || []))
        } catch {
          setRecommendations([])
          setRemoteError(true)
        } finally {
          setIsLoading(false)
        }
      }, 150)
      return () => clearTimeout(timer)
    }

    if (data && data.length > 0) {
      const timer = setTimeout(() => {
        const lowerQuery = trimmed.toLowerCase()
        const matches = data
          .filter(item => (item[searchKey] || '').toLowerCase().includes(lowerQuery))
          .slice(0, 5)
        setRecommendations(matches)
      }, 0)
      return () => clearTimeout(timer)
    }
  }, [currentQuery, data, searchKey, remoteApiUrl])

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target)) {
        setIsOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const handleSubmit = (e) => {
    e.preventDefault()
    if (currentQuery.trim()) {
      onSelect(currentQuery.trim(), null)
      setIsOpen(false)
    }
  }

  const handleSelect = (item) => {
    const chosenVal = item[searchKey] || item.common_name
    if (!onChange) setInternalQuery(chosenVal)
    if (onChange) onChange(chosenVal)
    setIsOpen(false)
    onSelect(chosenVal, item)
  }

  const handleChange = (e) => {
    const val = e.target.value
    if (!onChange) setInternalQuery(val)
    if (onChange) onChange(val)
    setIsOpen(true)
  }

  const handleClear = () => {
    if (!onChange) setInternalQuery('')
    if (onChange) onChange('')
    setIsOpen(false)
  }

  return (
    <div className="relative flex-1" ref={wrapperRef}>
      <form onSubmit={handleSubmit} className="relative">
        <Icon className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted pointer-events-none" size={16} />
        <input
          type="text"
          placeholder={placeholder}
          className="w-full bg-surface border border-surface-divider dark:border-divider/10 rounded-xl py-2.5 pl-10 pr-10 text-xs sm:text-sm text-main placeholder-muted focus:outline-none focus:border-emerald-500 transition-colors"
          value={currentQuery}
          onChange={handleChange}
          onFocus={() => setIsOpen(true)}
        />
        {isLoading ? (
          <div className="absolute right-3.5 top-1/2 -translate-y-1/2">
            <span className="w-3 h-3 rounded-full border-2 border-primary-400 border-t-transparent animate-spin block" />
          </div>
        ) : currentQuery ? (
          <button
            type="button"
            onClick={handleClear}
            className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-muted hover:text-main"
            aria-label="Clear search query"
          >
            <X size={14} />
          </button>
        ) : null}
      </form>

      {isOpen && currentQuery.trim() && !isLoading && (remoteError || visibleRecommendations.length > 0) && (
        <div className="absolute top-full left-0 right-0 mt-2 bg-card border border-surface-divider dark:border-divider/10 rounded-xl shadow-2xl z-50 overflow-hidden animate-slide-up">
          {visibleRecommendations.length > 0 ? (
            <>
              <div className="text-[10px] font-bold text-muted uppercase tracking-widest px-4 py-2 border-b border-surface-divider dark:border-divider/5 bg-surface/50 flex justify-between items-center">
                <span>Suggested {type}s</span>
                <span className="text-[9px] text-primary-400 font-semibold">Suggestions</span>
              </div>
              {visibleRecommendations.map((item, i) => (
                <div
                  key={item.id || item._id || i}
                  onClick={() => handleSelect(item)}
                  className="px-4 py-3 hover:bg-white/5 cursor-pointer flex items-center gap-3 transition-colors border-b border-surface-divider dark:border-divider/5 last:border-0"
                >
                  <div className="w-9 h-9 rounded-lg bg-primary-400/10 text-primary-400 flex items-center justify-center flex-shrink-0 overflow-hidden">
                    {item.images && item.images.length > 0 ? (
                      <img
                        src={item.images[0].startsWith('http') ? item.images[0] : `${API_BASE}/images/${item.images[0]}`}
                        alt={item.common_name}
                        className="w-full h-full object-cover"
                      />
                    ) : type === 'Toolkit' ? (
                      <Briefcase size={14} />
                    ) : type === 'Region' ? (
                      <MapPin size={14} />
                    ) : (
                      <Bug size={14} />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-main truncate">{item[searchKey] || item.common_name}</span>
                      {item.danger_level && (
                        <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-surface border border-surface-divider dark:border-divider/10 text-muted">
                          {item.danger_level}
                        </span>
                      )}
                    </div>
                    {item.scientific_name && <div className="text-[10px] text-muted italic truncate">{item.scientific_name}</div>}
                    {item.province && <div className="text-[10px] text-muted truncate">{item.province}, Pakistan</div>}
                  </div>
                </div>
              ))}
            </>
          ) : (
            <div className="px-4 py-3 text-xs text-muted" role={remoteError ? 'alert' : 'status'}>
              {remoteError
                ? 'Suggestions are unavailable right now.'
                : `No matching ${type.toLowerCase()} suggestions.`}
              <span className="block mt-1 text-[10px] text-primary-600 dark:text-primary-400">
                Press Enter to search for “{currentQuery.trim()}” anyway.
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
