import { createContext, useContext, useState, useCallback, useEffect, useMemo } from 'react'
import axios from 'axios'

const AuthContext = createContext(null)
import { API_BASE } from '../config'

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [token, setToken] = useState(() => localStorage.getItem('insect_token') || null)
  const [isReady, setIsReady] = useState(false)

  useEffect(() => {
    if (token) {
      axios.defaults.headers.common['Authorization'] = `Bearer ${token}`
    } else {
      delete axios.defaults.headers.common['Authorization']
    }
  }, [token])

  const logout = useCallback(() => {
    setUser(null)
    setToken(null)
    localStorage.removeItem('insect_token')
  }, [])

  useEffect(() => {
    const fetchProfile = async () => {
      if (!token) {
        setIsReady(true)
        return
      }
      try {
        const { data } = await axios.get(`${API_BASE}/api/users/me`, {
          headers: { Authorization: `Bearer ${token}` }
        })
        if (!data.name && data.full_name) {
            data.name = data.full_name
        } else if (!data.name && data.email) {
            data.name = data.email.split('@')[0]
        }
        if (data.role) {
            data.role = data.role.toLowerCase()
        }
        setUser(data)
      } catch (err) {
        console.error("Session expired or invalid token:", err)
        logout()
      } finally {
        setIsReady(true)
      }
    }
    fetchProfile()
  }, [token, logout])

  // Converts raw axios, network, or server exceptions into clear non-technical messages
  const formatFriendlyError = (err, fallback = 'An unexpected error occurred. Please try again.') => {
    if (!err) return fallback
    if (err.code === 'ERR_NETWORK' || err.message?.toLowerCase().includes('network') || err.message?.toLowerCase().includes('failed to fetch')) {
      return 'Unable to reach the server right now. Please check your internet connection and try again.'
    }
    const status = err.response?.status
    if (status >= 500) {
      return 'The service is temporarily unavailable. Please try again in a few moments.'
    }
    if (status === 422) {
      return 'Please check the information you entered and try again.'
    }
    if (status === 429) {
      return 'Too many requests. Please wait a moment before trying again.'
    }
    const detail = err.response?.data?.detail
    if (typeof detail === 'string') return detail
    if (Array.isArray(detail) && detail.length > 0) {
      return detail.map(d => d.msg || d.detail || '').filter(Boolean).join('. ') || fallback
    }
    return err.response?.data?.message || fallback
  }

  const login = useCallback(async (email, password) => {
    if (!email || !password) return { ok: false, error: 'Email and password are required.' }
    try {
      const form = new URLSearchParams()
      form.append('username', email.trim().toLowerCase())
      form.append('password', password)
      
      const { data } = await axios.post(`${API_BASE}/api/users/login`, form.toString(), {
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded'
        }
      })
      
      const accessToken = data.access_token
      setToken(accessToken)
      localStorage.setItem('insect_token', accessToken)
      
      return { ok: true }
    } catch (err) {
      return { ok: false, error: formatFriendlyError(err, 'Unable to sign in. Please verify your credentials.') }
    }
  }, [])

  const googleLogin = useCallback(async (token) => {
    try {
      const { data } = await axios.post(`${API_BASE}/api/users/auth/google`, { token })
      const accessToken = data.access_token
      setToken(accessToken)
      localStorage.setItem('insect_token', accessToken)
      return { ok: true }
    } catch (err) {
      return { ok: false, error: formatFriendlyError(err, 'Google Sign-in failed. Please try standard sign-in.') }
    }
  }, [])

  const register = useCallback(async (name, email, password) => {
    if (!name || !email || !password) return { ok: false, error: 'Please fill in all required fields.' }
    if (password.length < 6) return { ok: false, error: 'Password must be at least 6 characters.' }

    try {
      await axios.post(`${API_BASE}/api/users/register`, {
        full_name: name.trim(),
        email: email.trim().toLowerCase(),
        password: password
      })
      return { 
        ok: true, 
        message: 'Account created successfully! We sent an activation link to your email. Please check your inbox to activate your account.' 
      }
    } catch (err) {
      return { ok: false, error: formatFriendlyError(err, 'Registration could not be completed. Please try again.') }
    }
  }, [])

  const uploadAvatar = useCallback(async (file) => {
    if (!file) return { ok: false, error: 'Please choose an image file to upload.' }
    const formData = new FormData()
    formData.append('file', file)
    
    try {
      const { data } = await axios.put(`${API_BASE}/api/users/me/avatar`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      })
      if (!data.name && data.full_name) data.name = data.full_name
      if (!data.name && data.email) data.name = data.email.split('@')[0]
      if (data.role) data.role = data.role.toLowerCase()
      setUser(data)
      return { ok: true }
    } catch (err) {
      return { ok: false, error: formatFriendlyError(err, 'Failed to update profile picture. Please try another image.') }
    }
  }, [])

  const updateProfile = useCallback(async ({ full_name, username }) => {
    try {
      const { data } = await axios.put(`${API_BASE}/api/users/me`, {
        ...(full_name !== undefined ? { full_name: full_name.trim() } : {}),
        ...(username !== undefined ? { username: username.trim() } : {}),
      })
      if (!data.name && data.full_name) data.name = data.full_name
      if (!data.name && data.email) data.name = data.email.split('@')[0]
      if (data.role) data.role = data.role.toLowerCase()
      setUser(data)
      return { ok: true }
    } catch (err) {
      return { ok: false, error: formatFriendlyError(err, 'Failed to update profile details. Please try again.') }
    }
  }, [])

  const changePassword = useCallback(async (currentPassword, newPassword) => {
    try {
      await axios.put(`${API_BASE}/api/users/me/password`, {
        current_password: currentPassword,
        new_password: newPassword
      })
      return { ok: true }
    } catch (err) {
      return { ok: false, error: formatFriendlyError(err, 'Failed to change password. Please check your current password.') }
    }
  }, [])

  const forgotPassword = useCallback(async (email) => {
    try {
      const { data } = await axios.post(`${API_BASE}/api/users/forgot-password`, { email: email.trim().toLowerCase() })
      return { ok: true, message: data.message }
    } catch (err) {
      return { ok: false, error: formatFriendlyError(err, 'Failed to send password reset email. Please try again.') }
    }
  }, [])

  const resetPassword = useCallback(async (token, newPassword) => {
    try {
      const { data } = await axios.post(`${API_BASE}/api/users/reset-password`, {
        token,
        new_password: newPassword
      })
      return { ok: true, message: data.message }
    } catch (err) {
      return { ok: false, error: formatFriendlyError(err, 'Failed to reset password. The link may have expired.') }
    }
  }, [])

  const resendVerification = useCallback(async (email) => {
    try {
      const { data } = await axios.post(`${API_BASE}/api/users/resend-verification`, { email: email.trim().toLowerCase() })
      return { ok: true, message: data.message }
    } catch (err) {
      return { ok: false, error: formatFriendlyError(err, 'Failed to resend activation link. Please try again.') }
    }
  }, [])

  const isAdmin  = user?.role?.toLowerCase() === 'admin'
  const isGuest  = !user
  const isLogged = !!user

  const contextValue = useMemo(() => ({
    user, token, login, register, logout, isAdmin, isGuest, isLogged,
    uploadAvatar, updateProfile, changePassword, forgotPassword, resetPassword, resendVerification, googleLogin
  }), [user, token, login, register, logout, isAdmin, isGuest, isLogged,
      uploadAvatar, updateProfile, changePassword, forgotPassword, resetPassword, resendVerification, googleLogin])

  if (!isReady) return null

  return (
    <AuthContext.Provider value={contextValue}>
      {children}
    </AuthContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
