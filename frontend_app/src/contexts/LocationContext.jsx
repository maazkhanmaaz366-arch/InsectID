import { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react'
import axios from 'axios'
import toast from 'react-hot-toast'

const LocationContext = createContext(null)
import { API_BASE } from '../config'

export function LocationProvider({ children }) {
  const [currentRegion, setCurrentRegion] = useState(() => {
    try {
      const saved = localStorage.getItem('user_detected_region')
      const region = saved ? JSON.parse(saved) : null
      return region?.region_id === 'default-rawalpindi' ? null : region
    } catch {
      return null
    }
  })
  const [userCoords, setUserCoords] = useState(() => {
    try {
      const saved = localStorage.getItem('user_gps_coords')
      return saved ? JSON.parse(saved) : null
    } catch {
      return null
    }
  })
  const [isGpsResolved, setIsGpsResolved] = useState(() => {
    try {
      const savedRegion = JSON.parse(localStorage.getItem('user_detected_region') || 'null')
      return localStorage.getItem('user_gps_resolved') === 'true' && savedRegion?.region_id !== 'default-rawalpindi'
    } catch {
      return false
    }
  })
  const [loadingLocation, setLoadingLocation] = useState(false)
  const [locationError, setLocationError] = useState(null)

  const resolveRegion = useCallback(async (lat, lng) => {
    setLoadingLocation(true)
    setLocationError(null)
    try {
      const { data } = await axios.post(`${API_BASE}/api/location/detect`, {
        latitude: lat,
        longitude: lng
      })
      setCurrentRegion(data)
      setUserCoords({ latitude: lat, longitude: lng })
      setIsGpsResolved(true)
      localStorage.setItem('user_detected_region', JSON.stringify(data))
      localStorage.setItem('user_gps_coords', JSON.stringify({ latitude: lat, longitude: lng }))
      localStorage.setItem('user_gps_resolved', 'true')

      // If user has token, also update user document on backend
      const token = localStorage.getItem('insect_token')
      if (token) {
        axios.post(`${API_BASE}/api/location/update-user-location`, {
          latitude: lat,
          longitude: lng
        }, {
          headers: { Authorization: `Bearer ${token}` }
        }).catch(() => {})
      }
      return data
    } catch (err) {
      console.warn('Geospatial resolution notice:', err.message)
      setLocationError('Could not resolve regional dispatch for current location.')
      return null
    } finally {
      setLoadingLocation(false)
    }
  }, [])

  const detectLocation = useCallback(() => {
    if (!navigator.geolocation) {
      setLocationError('Geolocation is not supported by your browser.')
      toast.error('Geolocation is not supported by your browser.', { id: 'gps-toast' })
      return
    }

    setLoadingLocation(true)
    setLocationError(null)

    const handleSuccess = (pos, modeLabel) => {
      const { latitude, longitude } = pos.coords
      resolveRegion(latitude, longitude)
      toast.success(`📍 ${modeLabel || 'Location Acquired!'}`, { id: 'gps-toast' })
    }

    // Step 2: Instant cellular / Wi-Fi fallback (works indoors and in rooms where satellite GPS fails)
    const tryLowAccuracyFallback = () => {
      navigator.geolocation.getCurrentPosition(
        (pos) => handleSuccess(pos, 'Live Location Acquired (Network/Wi-Fi)!'),
        (finalErr) => {
          console.warn('Geolocation completely unavailable:', finalErr.message)
          setLoadingLocation(false)
          setLocationError(finalErr.message)
          if (finalErr.code === 1) {
            toast.error('Location permission was denied. Please allow location in browser settings.', { id: 'gps-toast' })
          } else if (finalErr.code === 3) {
            toast.error('Location request timed out. Please check that Device Location is turned on.', { id: 'gps-toast' })
          } else {
            toast.error(`Location unavailable: ${finalErr.message}`, { id: 'gps-toast' })
          }
        },
        // Low accuracy uses cellular towers & Wi-Fi networks; resolves in <500ms even inside buildings!
        { timeout: 15000, enableHighAccuracy: false, maximumAge: 600000 }
      )
    }

    // Step 1: Attempt high accuracy with cached position allowance (up to 5 min old)
    navigator.geolocation.getCurrentPosition(
      (pos) => handleSuccess(pos, 'Live GPS Location Acquired!'),
      (err) => {
        // If user actively clicked "Block" or denied permission (code 1), do not retry
        if (err.code === 1) {
          setLoadingLocation(false)
          setLocationError(err.message)
          toast.error('Location permission denied. Please allow location in your browser settings.', { id: 'gps-toast' })
        } else {
          // If satellite GPS timed out (code 3) or unavailable (code 2), seamlessly fall back to network!
          tryLowAccuracyFallback()
        }
      },
      { timeout: 6000, enableHighAccuracy: true, maximumAge: 300000 }
    )
  }, [resolveRegion])

  // Try auto-detect on first visit if permission is granted
  useEffect(() => {
    if (navigator.permissions && navigator.permissions.query) {
      navigator.permissions.query({ name: 'geolocation' }).then((status) => {
        if (status.state === 'granted' && !localStorage.getItem('user_gps_resolved')) {
          detectLocation()
        }
        status.onchange = () => {
          if (status.state === 'granted') detectLocation()
        }
      }).catch(() => {})
    }
  }, [detectLocation])

  const setManualRegion = useCallback((reg) => {
    setCurrentRegion(reg)
    localStorage.setItem('user_detected_region', JSON.stringify(reg))
  }, [])

  const contextValue = useMemo(() => ({
    currentRegion,
    userCoords,
    isGpsResolved,
    loadingLocation,
    locationError,
    detectLocation,
    setManualRegion,
    resolveRegion
  }), [currentRegion, userCoords, isGpsResolved, loadingLocation, locationError, detectLocation, setManualRegion, resolveRegion])

  return (
    <LocationContext.Provider value={contextValue}>
      {children}
    </LocationContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useLocationContext() {
  const context = useContext(LocationContext)
  if (!context) {
    throw new Error('useLocationContext must be used within a LocationProvider')
  }
  return context
}
