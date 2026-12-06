import { useState, useEffect, useCallback } from 'react'
import { useAuth } from '../contexts/AuthContext'
import axios from 'axios'

import { API_BASE } from '../config'

/**
 * usePersistedHistory
 * Abstracts all localStorage JSON logic.
 * When logged in, uses a user-scoped key so history follows the account.
 */
export function usePersistedHistory() {
  const { user } = useAuth()
  const storageKey = user ? `insect_history_${user.email}` : 'insect_history'

  const [history, setHistory] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadToken, setReloadToken] = useState(0)

  useEffect(() => {
    let cancelled = false

    const loadHistory = async () => {
      setLoading(true)
      setError('')

      try {
        if (user) {
          const guestHistoryKey = 'insect_history'
          const guestSaved = localStorage.getItem(guestHistoryKey)
          if (guestSaved) {
            try {
              const parsed = JSON.parse(guestSaved)
              if (Array.isArray(parsed) && parsed.length > 0) {
                await axios.post(`${API_BASE}/api/identification-history/sync`, parsed, {
                  headers: { Authorization: `Bearer ${localStorage.getItem('insect_token')}` }
                })
              }
              localStorage.removeItem(guestHistoryKey)
            } catch (syncErr) {
              // Keep the guest copy if syncing fails; the account history can still load.
              console.error('Failed to sync guest history on login:', syncErr)
            }
          }

          const { data } = await axios.get(`${API_BASE}/api/identification-history/`, {
            headers: { Authorization: `Bearer ${localStorage.getItem('insect_token')}` }
          })
          if (!Array.isArray(data)) throw new Error('Unexpected history response')

          const formatted = data.map(record => {
            let normalizedResult = record.result;
            if (record.result && record.result.success !== undefined && record.result.data) {
                const resData = record.result.data;
                const firstResult = Array.isArray(resData.results) && resData.results.length > 0 ? resData.results[0] : {};
                normalizedResult = {
                    ...resData,
                    insect_name: resData.primary_match || firstResult.insect_name || resData.insect_name || 'Unidentified Specimen',
                    confidence: resData.confidence ?? firstResult.confidence ?? 0,
                    coarse_risk_group: firstResult.coarse_risk_group || resData.coarse_risk_group || 'Safe',
                    insect_record: firstResult.insect_record || resData.insect_record,
                    annotated_image_url: resData.annotated_image_url || firstResult.annotated_image_url,
                };
            } else if (record.result && record.result.class_name) {
                normalizedResult = {
                    insect_name: record.result.class_name,
                    confidence: record.result.confidence,
                    coarse_risk_group: record.result.coarse_label ? record.result.coarse_label.replace(" ", "_") : "Unknown",
                    search_execution_mode: record.result.mode,
                    insect_record: record.result.record,
                    results: [{
                        insect_name: record.result.class_name,
                        confidence: record.result.confidence,
                        coarse_risk_group: record.result.coarse_label ? record.result.coarse_label.replace(" ", "_") : "Unknown",
                        insect_record: record.result.record,
                    }]
                };
            }
            return {
              id: record.id,
              ts: new Date(record.created_at).getTime(),
              preview: record.image_file ? `${API_BASE}/images/${record.image_file}` : null,
              result: normalizedResult
            }
          })
          if (!cancelled) setHistory(formatted)
        } else {
          const saved = JSON.parse(localStorage.getItem(storageKey) || '[]')
          if (!Array.isArray(saved)) throw new Error('Saved history is not a list')
          if (!cancelled) setHistory(saved)
        }
      } catch (loadErr) {
        console.error('Failed to load identification history:', loadErr)
        if (!cancelled) {
          setHistory([])
          setError(user
            ? 'We couldn’t reach your account history. Check your connection and try again.'
            : 'We couldn’t read saved history from this browser. Try loading it again.')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    loadHistory()

    return () => { cancelled = true }
  }, [user, storageKey, reloadToken])

  const retry = useCallback(() => setReloadToken(token => token + 1), [])

  const addEntry = useCallback((entry) => {
    if (user) {
      setHistory(prev => [entry, ...prev])
    } else {
      setHistory((prev) => {
        const next = [{...entry, id: entry.ts.toString()}, ...prev].slice(0, 50)
        localStorage.setItem(storageKey, JSON.stringify(next))
        return next
      })
    }
  }, [user, storageKey])

  const clearHistory = useCallback(async () => {
    if (user) {
      try {
        await axios.delete(`${API_BASE}/api/identification-history/clear`, {
          headers: { Authorization: `Bearer ${localStorage.getItem('insect_token')}` }
        })
        setHistory([])
        return true
      } catch (err) {
        console.error("Failed to clear backend history", err)
        return false
      }
    } else {
      try {
        localStorage.removeItem(storageKey)
        setHistory([])
        return true
      } catch (err) {
        console.error('Failed to clear local history:', err)
        return false
      }
    }
  }, [user, storageKey])

  const deleteHistoryEntry = useCallback(async (entryId) => {
    if (user) {
      try {
        await axios.delete(`${API_BASE}/api/identification-history/${encodeURIComponent(entryId)}`, {
          headers: { Authorization: `Bearer ${localStorage.getItem('insect_token')}` }
        })
        setHistory(prev => prev.filter(entry => String(entry.id) !== String(entryId)))
        return true
      } catch (err) {
        console.error('Failed to delete history entry', err)
        return false
      }
    }

    try {
      const next = history.filter(entry => String(entry.id || entry.ts) !== String(entryId))
      localStorage.setItem(storageKey, JSON.stringify(next))
      setHistory(next)
      return true
    } catch (err) {
      console.error('Failed to delete local history entry:', err)
      return false
    }
  }, [user, storageKey, history])

  return { history, addEntry, clearHistory, deleteHistoryEntry, loading, error, retry }
}
