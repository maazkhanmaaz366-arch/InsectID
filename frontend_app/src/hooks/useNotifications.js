import { useState, useEffect, useCallback, useRef } from 'react'
import axios from 'axios'
import toast from 'react-hot-toast'
import { useAuth } from '../contexts/AuthContext'
import { API_BASE } from '../config'

const GUEST_READ_KEY = 'insectid_guest_read_notifs'
const GUEST_DISMISSED_KEY = 'insectid_guest_dismissed_notifs'

function getLocalList(key) {
  try {
    const val = localStorage.getItem(key)
    return val ? JSON.parse(val) : []
  } catch {
    return []
  }
}

function addToLocalList(key, id) {
  try {
    const list = getLocalList(key)
    if (!list.includes(id)) {
      list.push(id)
      localStorage.setItem(key, JSON.stringify(list))
    }
  } catch { /* ignore storage quota errors */ }
}

export function useNotifications() {
  const { token, isLogged } = useAuth()
  const [notifications, setNotifications] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const isFetchingRef = useRef(false)

  const fetchNotifications = useCallback(async (silent = false) => {
    if (isFetchingRef.current) return
    isFetchingRef.current = true

    if (!silent) setLoading(true)
    
    try {
      const headers = token && isLogged ? { Authorization: `Bearer ${token}` } : {}
      const res = await axios.get(`${API_BASE}/api/notifications/`, {
        headers,
        timeout: 8000,
      })
      
      const rawData = Array.isArray(res.data) ? res.data : []
      
      // If guest, reconcile with local storage read and dismissed states
      if (!isLogged) {
        const readIds = new Set(getLocalList(GUEST_READ_KEY))
        const dismissedIds = new Set(getLocalList(GUEST_DISMISSED_KEY))
        
        const filtered = rawData
          .filter(n => !dismissedIds.has(n.id))
          .map(n => ({
            ...n,
            is_read: n.is_read || readIds.has(n.id)
          }))
        setNotifications(filtered)
      } else {
        setNotifications(rawData)
      }
      
      setError(null)
    } catch (err) {
      console.warn('[useNotifications] fetch error:', err.message)
      if (!navigator.onLine) {
        setError({
          type: 'offline',
          message: 'Offline mode: Clinical sync paused.',
          detail: 'Showing cached notifications. Real-time alerts will resume when connection returns.',
          canRetry: true
        })
      } else {
        setError({
          type: 'server',
          message: 'Unable to synchronize latest alerts.',
          detail: 'The alert gateway is temporarily unreachable. You can continue browsing.',
          canRetry: true
        })
      }
    } finally {
      if (!silent) setLoading(false)
      isFetchingRef.current = false
    }
  }, [token, isLogged])

  // Initial load and periodic background poll every 45s
  useEffect(() => {
    const initTimer = setTimeout(() => {
      fetchNotifications(false)
    }, 0)

    const interval = setInterval(() => {
      fetchNotifications(true)
    }, 45000)

    const handleOnline = () => {
      fetchNotifications(true)
    }
    window.addEventListener('online', handleOnline)

    return () => {
      clearTimeout(initTimer)
      clearInterval(interval)
      window.removeEventListener('online', handleOnline)
    }
  }, [fetchNotifications])

  const markAsRead = async (id) => {
    // Optimistic UI update
    setNotifications(prev => prev.map(n => n.id === id ? { ...n, is_read: true } : n))
    
    if (!isLogged) {
      addToLocalList(GUEST_READ_KEY, id)
      try {
        await axios.put(`${API_BASE}/api/notifications/${id}/read`, {}, { timeout: 4000 })
      } catch { /* ignore guest sync failure */ }
      return
    }

    try {
      await axios.put(`${API_BASE}/api/notifications/${id}/read`, {}, {
        headers: { Authorization: `Bearer ${token}` },
        timeout: 5000
      })
    } catch (err) {
      console.warn('[useNotifications] markAsRead server error:', err.message)
      setNotifications(prev => prev.map(n => n.id === id ? { ...n, is_read: false } : n))
      toast.error('Could not sync this notification. Please try again.')
    }
  }

  const markAllAsRead = async () => {
    // Optimistic UI update
    setNotifications(prev => prev.map(n => ({ ...n, is_read: true })))

    if (!isLogged) {
      notifications.forEach(n => addToLocalList(GUEST_READ_KEY, n.id))
      return
    }

    try {
      await axios.put(`${API_BASE}/api/notifications/read-all`, {}, {
        headers: { Authorization: `Bearer ${token}` },
        timeout: 5000
      })
    } catch (err) {
      console.warn('[useNotifications] markAllAsRead server error:', err.message)
      setNotifications(notifications)
      toast.error('Could not sync notification updates. Please try again.')
    }
  }

  const deleteNotification = async (id) => {
    const dismissed = notifications.find(n => n.id === id)
    // Optimistic UI update
    setNotifications(prev => prev.filter(n => n.id !== id))

    if (!isLogged) {
      addToLocalList(GUEST_DISMISSED_KEY, id)
      return
    }

    try {
      await axios.delete(`${API_BASE}/api/notifications/${id}`, {
        headers: { Authorization: `Bearer ${token}` },
        timeout: 5000
      })
    } catch (err) {
      console.warn('[useNotifications] deleteNotification server error:', err.message)
      if (dismissed) {
        setNotifications(prev => [...prev, dismissed].sort((a, b) => new Date(b.created_at) - new Date(a.created_at)))
      }
      toast.error('Could not dismiss this notification. Please try again.')
    }
  }

  const clearAllNotifications = async () => {
    const ids = notifications.map(n => n.id)
    setNotifications([])

    if (!isLogged) {
      ids.forEach(id => addToLocalList(GUEST_DISMISSED_KEY, id))
      return
    }

    try {
      await axios.delete(`${API_BASE}/api/notifications/clear-all`, {
        headers: { Authorization: `Bearer ${token}` },
        timeout: 5000
      })
    } catch (err) {
      console.warn('[useNotifications] clearAllNotifications server error:', err.message)
      setNotifications(notifications)
      toast.error('Could not clear notifications. Please try again.')
    }
  }

  const addLocalNotification = (item) => {
    const newItem = {
      id: `local-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
      user_email: isLogged ? (token ? 'me' : 'all') : 'guest',
      title: item.title || 'System Notification',
      message: item.message || '',
      type: item.type || 'info',
      link: item.link || null,
      is_read: false,
      created_at: new Date().toISOString()
    }
    setNotifications(prev => [newItem, ...prev])
  }

  const unreadCount = notifications.filter(n => !n.is_read).length

  return {
    notifications,
    loading,
    error,
    unreadCount,
    fetchNotifications,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    clearAllNotifications,
    addLocalNotification
  }
}
