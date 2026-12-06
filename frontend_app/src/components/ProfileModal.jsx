import { useState, useRef } from 'react'
import { X, Upload, Lock, Shield, User } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { API_BASE } from '../config'

export default function ProfileModal({ open, onClose }) {
  const { user, uploadAvatar, updateProfile, changePassword } = useAuth()
  if (!open || !user) return null
  return (
    <ProfileModalInner
      key={user.id || user.email || 'user'}
      user={user}
      onClose={onClose}
      uploadAvatar={uploadAvatar}
      updateProfile={updateProfile}
      changePassword={changePassword}
    />
  )
}

function ProfileModalInner({ user, onClose, uploadAvatar, updateProfile, changePassword }) {
  const [activeTab, setActiveTab] = useState('general')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [failedAvatarUrl, setFailedAvatarUrl] = useState(null)
  const avatarError = Boolean(user?.avatar && failedAvatarUrl === user.avatar)
  const [loading, setLoading] = useState(false)
  const fileInputRef = useRef(null)

  const [fullName, setFullName] = useState(user.full_name || user.name || '')
  const [username, setUsername] = useState(user.username || '')

  // Security Tab State
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')

  const handleAvatarClick = () => {
    fileInputRef.current?.click()
  }

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return

    setError('')
    setSuccess('')

    if (file.size > 5 * 1024 * 1024) {
      setError('Profile picture must be 5 MB or smaller.')
      return
    }

    setLoading(true)
    const res = await uploadAvatar(file)
    if (!res.ok) {
      setError(res.error)
    } else {
      setSuccess('Profile picture updated!')
    }
    setLoading(false)
  }

  const handleProfileSave = async (e) => {
    e.preventDefault()
    setError('')
    setSuccess('')

    if (!fullName.trim()) {
      setError('Full name cannot be empty.')
      return
    }

    setLoading(true)
    const res = await updateProfile({
      full_name: fullName,
      username: username || undefined,
    })
    if (!res.ok) {
      setError(res.error)
    } else {
      setSuccess('Profile details updated!')
    }
    setLoading(false)
  }

  const handlePasswordChange = async (e) => {
    e.preventDefault()
    setError('')
    setSuccess('')

    if (newPassword !== confirmPassword) {
      return setError('New passwords do not match.')
    }
    if (newPassword.length < 6) {
      return setError('Password must be at least 6 characters.')
    }

    setLoading(true)
    const res = await changePassword(currentPassword, newPassword)
    if (!res.ok) {
      setError(res.error)
    } else {
      setSuccess('Password changed successfully.')
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
    }
    setLoading(false)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4" role="dialog" aria-modal="true" aria-labelledby="profile-modal-title">
      <button
        type="button"
        aria-label="Close profile dialog"
        className="absolute inset-0 bg-black/60 backdrop-blur-sm cursor-default"
        onClick={onClose}
      />

      <div className="relative w-full max-w-lg bg-card border border-surface-divider dark:border-divider/10 rounded-2xl shadow-2xl animate-slide-up flex flex-col overflow-hidden max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-surface-divider dark:border-divider/10 bg-surface">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-primary-400/10 text-primary-500">
              <User size={20} />
            </div>
            <h2 id="profile-modal-title" className="font-head font-bold text-lg sm:text-xl text-main">
              My Profile
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-2 rounded-xl text-muted hover:text-main hover:bg-divider/5 transition-all"
          >
            <X size={20} />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex px-5 sm:px-6 pt-3 border-b border-surface-divider dark:border-divider/10 bg-surface/50 gap-6">
          <button
            type="button"
            onClick={() => {
              setActiveTab('general')
              setError('')
              setSuccess('')
            }}
            className={`pb-3 text-sm font-semibold transition-all border-b-2 ${
              activeTab === 'general' ? 'border-primary-500 text-primary-600 dark:text-primary-400' : 'border-transparent text-muted hover:text-main'
            }`}
          >
            General Profile
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('security')
              setError('')
              setSuccess('')
            }}
            className={`pb-3 text-sm font-semibold transition-all border-b-2 flex items-center gap-1.5 ${
              activeTab === 'security' ? 'border-primary-500 text-primary-600 dark:text-primary-400' : 'border-transparent text-muted hover:text-main'
            }`}
          >
            <Shield size={14} /> Security
          </button>
        </div>

        {/* Content */}
        <div className="p-5 sm:p-6 overflow-y-auto">
          {error && <div className="mb-4 p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-700 dark:text-red-400 text-sm">{error}</div>}
          {success && <div className="mb-4 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-400 text-sm">{success}</div>}

          {activeTab === 'general' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-6">
                <div className="relative group w-fit">
                  <button
                    type="button"
                    onClick={handleAvatarClick}
                    aria-label="Change profile picture"
                    className="relative block w-20 h-20 rounded-full bg-gradient-to-br from-primary-400 to-indigo-500 overflow-hidden shadow-lg border-2 border-surface-divider dark:border-divider/10 focus:outline-none focus:ring-2 focus:ring-primary-500"
                  >
                    {user.avatar && !avatarError ? (
                      <img
                        src={user.avatar.startsWith('http') ? user.avatar : `${API_BASE}${user.avatar}`}
                        alt="Avatar"
                        className="w-full h-full object-cover"
                        onError={() => setFailedAvatarUrl(user.avatar)}
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <span className="flex h-full w-full items-center justify-center text-2xl font-black text-white uppercase tracking-wider">
                        {user.name ? user.name.slice(0, 2).toUpperCase() : 'U'}
                      </span>
                    )}
                    <span className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-all">
                      <Upload size={22} className="text-white" />
                    </span>
                  </button>
                  <input
                    type="file"
                    ref={fileInputRef}
                    className="hidden"
                    accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                    onChange={handleFileChange}
                  />
                </div>
                <div className="min-w-0">
                  <h3 className="font-bold text-lg text-main truncate">{user.name}</h3>
                  <p className="text-sm text-muted truncate">{user.email}</p>
                  <p className="text-xs font-semibold text-primary-600 dark:text-primary-400 uppercase tracking-widest mt-1">{user.role}</p>
                  <div className="flex items-center gap-3 mt-3 flex-wrap">
                    <button type="button" onClick={handleAvatarClick} disabled={loading} className="btn-outline text-xs px-3 py-1.5">
                      <Upload size={14} /> Upload Photo
                    </button>
                    <span className="text-[11px] text-muted">JPG, PNG, or WebP · max 5 MB</span>
                  </div>
                </div>
              </div>

              <form onSubmit={handleProfileSave} className="space-y-4">
                <div>
                  <label htmlFor="profile-full-name" className="block text-xs font-semibold text-muted uppercase tracking-wider mb-1.5">
                    Full Name
                  </label>
                  <input
                    id="profile-full-name"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="form-input"
                    placeholder="Your display name"
                  />
                </div>

                <div>
                  <label htmlFor="profile-username" className="block text-xs font-semibold text-muted uppercase tracking-wider mb-1.5">
                    Username
                  </label>
                  <input
                    id="profile-username"
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="form-input"
                    placeholder="Optional handle"
                  />
                </div>

                <button type="submit" disabled={loading} className="btn-primary w-full">
                  {loading ? 'Saving...' : 'Save Profile Changes'}
                </button>
              </form>
            </div>
          )}

          {activeTab === 'security' && (
            <form onSubmit={handlePasswordChange} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-muted uppercase tracking-wider mb-1.5">Current Password</label>
                <div className="relative">
                  <Lock size={16} className="absolute left-3.5 top-3 text-muted" />
                  <input
                    type="password"
                    required
                    className="form-input pl-10"
                    placeholder="Enter current password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted uppercase tracking-wider mb-1.5">New Password</label>
                <div className="relative">
                  <Lock size={16} className="absolute left-3.5 top-3 text-muted" />
                  <input
                    type="password"
                    required
                    className="form-input pl-10"
                    placeholder="Minimum 6 characters"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted uppercase tracking-wider mb-1.5">Confirm New Password</label>
                <div className="relative">
                  <Lock size={16} className="absolute left-3.5 top-3 text-muted" />
                  <input
                    type="password"
                    required
                    className="form-input pl-10"
                    placeholder="Re-type new password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                  />
                </div>
              </div>
              <button type="submit" disabled={loading} className="btn-primary w-full mt-4">
                {loading ? 'Updating...' : 'Update Password'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
