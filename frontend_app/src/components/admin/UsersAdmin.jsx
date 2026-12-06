import { useState, useEffect, useCallback } from 'react'
import axios from 'axios'
import { 
  Trash2, Search, User, Shield, Ban, 
  Calendar, Mail, UserCheck
} from 'lucide-react'
import toast from 'react-hot-toast'
import ConfirmDialog from './ConfirmDialog'
import { useAuth } from '../../contexts/AuthContext'

import { API_BASE } from '../../config'

export default function UsersAdmin({ token }) {
  const { user: currentUser } = useAuth()
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [activeFilter, setActiveFilter] = useState('all') // all, active, banned, admin

  // Confirm dialog state
  const [confirmDialog, setConfirmDialog] = useState({
    isOpen: false,
    title: '',
    message: '',
    confirmText: '',
    danger: true,
    action: null
  })

  const fetchUsers = useCallback(async () => {
    try {
      const { data } = await axios.get(`${API_BASE}/api/admin/users?limit=1000`, {
        headers: { Authorization: `Bearer ${token}` }
      })
      setUsers(data)
    } catch {
      toast.error('Failed to load users list')
    } finally {
      setLoading(false)
    }
  }, [token])

  useEffect(() => {
    const t = setTimeout(() => { fetchUsers() }, 0)
    return () => clearTimeout(t)
  }, [fetchUsers])

  const promptDelete = (targetUser) => {
    if (currentUser?.username === targetUser.username) {
      toast.error("You cannot delete your own active administrator account.")
      return
    }

    setConfirmDialog({
      isOpen: true,
      title: `Delete User @${targetUser.username}?`,
      message: `Are you sure you want to permanently delete ${targetUser.full_name || targetUser.username}'s account? This action cannot be undone.`,
      confirmText: "Delete Account",
      danger: true,
      action: () => executeDelete(targetUser.username)
    })
  }

  const executeDelete = async (username) => {
    try {
      await axios.delete(`${API_BASE}/api/admin/users/${username}`, {
        headers: { Authorization: `Bearer ${token}` }
      })
      toast.success(`User @${username} was deleted`)
      setConfirmDialog(prev => ({ ...prev, isOpen: false }))
      fetchUsers()
    } catch (err) { 
      toast.error(err.response?.data?.detail || 'Failed to delete user') 
    }
  }

  const promptToggleBan = (targetUser) => {
    if (currentUser?.username === targetUser.username) {
      toast.error("You cannot ban or suspend your own administrator account.")
      return
    }

    const willBan = targetUser.is_active !== false // If currently active, we want to ban
    setConfirmDialog({
      isOpen: true,
      title: willBan ? `Suspend @${targetUser.username}?` : `Reactivate @${targetUser.username}?`,
      message: willBan 
        ? `Suspending this account will immediately revoke all access and prevent @${targetUser.username} from signing in or scanning.` 
        : `Reactivating will restore account access and privileges for @${targetUser.username}.`,
      confirmText: willBan ? "Suspend Account" : "Reactivate Account",
      danger: willBan,
      action: () => executeToggleBan(targetUser.username, !willBan)
    })
  }

  const executeToggleBan = async (username, newActiveState) => {
    try {
      await axios.put(`${API_BASE}/api/admin/users/${username}/ban`, { is_active: newActiveState }, {
        headers: { Authorization: `Bearer ${token}` }
      })
      toast.success(newActiveState ? `Account @${username} reactivated` : `Account @${username} suspended`)
      setConfirmDialog(prev => ({ ...prev, isOpen: false }))
      fetchUsers()
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to update account status')
    }
  }

  const handleRoleChange = async (username, newRole) => {
    if (currentUser?.username === username && newRole !== 'Admin') {
      toast.error("You cannot remove your own administrator role.")
      return
    }

    try {
      await axios.put(`${API_BASE}/api/admin/users/${username}/role`, { role: newRole }, {
        headers: { Authorization: `Bearer ${token}` }
      })
      toast.success(`Role updated to ${newRole} for @${username}`)
      fetchUsers()
    } catch (err) { 
      toast.error(err.response?.data?.detail || 'Failed to update role') 
    }
  }

  // Filter users
  const filtered = users.filter(u => {
    const matchesSearch = 
      (u.username && u.username.toLowerCase().includes(search.toLowerCase())) || 
      (u.email && u.email.toLowerCase().includes(search.toLowerCase())) ||
      (u.full_name && u.full_name.toLowerCase().includes(search.toLowerCase()))

    if (!matchesSearch) return false

    if (activeFilter === 'active') return u.is_active !== false
    if (activeFilter === 'banned') return u.is_active === false
    if (activeFilter === 'admin') return (u.role || '').toLowerCase() === 'admin'
    return true
  })

  return (
    <div className="space-y-4">
      {/* Top Filter and Search Bar */}
      <div className="p-4 bg-surface-card rounded-card border border-surface-divider flex flex-col md:flex-row md:items-center justify-between gap-4">
        {/* Search */}
        <div className="relative w-full md:w-80">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted" />
          <input 
            type="text" 
            placeholder="Search by username, name, or email..." 
            value={search} 
            onChange={e => setSearch(e.target.value)} 
            className="w-full bg-surface-soft border border-surface-divider rounded-button pl-9 pr-4 py-2 text-sm text-ink-primary focus:border-brand-600 outline-none transition-colors" 
          />
        </div>

        {/* Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
          {[
            { id: 'all', label: `All (${users.length})` },
            { id: 'active', label: `Active (${users.filter(u => u.is_active !== false).length})` },
            { id: 'banned', label: `Suspended (${users.filter(u => u.is_active === false).length})` },
            { id: 'admin', label: `Admins (${users.filter(u => (u.role || '').toLowerCase() === 'admin').length})` },
          ].map(f => (
            <button
              key={f.id}
              onClick={() => setActiveFilter(f.id)}
              className={`px-3 py-1.5 rounded-button text-xs font-semibold whitespace-nowrap transition-colors ${
                activeFilter === f.id
                  ? 'bg-brand-50 dark:bg-emerald-950/40 text-brand-700 dark:text-emerald-400 border border-brand-200 dark:border-emerald-800/40'
                  : 'bg-surface-soft hover:bg-surface-card text-ink-secondary border border-transparent'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Users List */}
      <div className="divide-y divide-surface-divider border border-surface-divider rounded-card bg-surface-card overflow-hidden shadow-soft">
        {loading ? (
          <div className="p-12 text-center text-ink-muted flex flex-col items-center gap-2">
            <div className="w-6 h-6 border-2 border-brand-600 border-t-transparent rounded-full animate-spin" />
            <span>Loading user directory...</span>
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center text-ink-muted">No users match your criteria.</div>
        ) : (
          filtered.map((user) => {
            const isSelf = currentUser?.username === user.username
            const isSuspended = user.is_active === false

            return (
              <div 
                key={user.id || user.username} 
                className={`flex flex-col sm:flex-row sm:items-center justify-between p-4 sm:p-5 hover:bg-surface-soft/60 transition-colors gap-4 ${
                  isSuspended ? 'opacity-70 bg-red-500/[0.02]' : ''
                }`}
              >
                {/* User Identity */}
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="relative flex-shrink-0">
                    <div className="w-11 h-11 rounded-xl bg-surface-soft flex items-center justify-center overflow-hidden border border-surface-divider">
                      {user.avatar ? (
                        <img 
                          src={user.avatar.startsWith('http') ? user.avatar : `${API_BASE}${user.avatar}`} 
                          alt={user.username} 
                          className="w-full h-full object-cover" 
                          referrerPolicy="no-referrer" 
                        />
                      ) : (
                        <User size={18} className="text-ink-muted" />
                      )}
                    </div>
                    {/* Status Dot */}
                    <span 
                      className={`absolute -bottom-1 -right-1 w-3 h-3 rounded-full border-2 border-surface-card ${
                        isSuspended ? 'bg-danger-critical' : 'bg-danger-safe'
                      }`} 
                      title={isSuspended ? 'Suspended Account' : 'Active Account'}
                    />
                  </div>

                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-ink-primary flex items-center gap-2 flex-wrap">
                      <span className="truncate">{user.full_name || 'Anonymous User'}</span>
                      {isSelf && (
                        <span className="text-[10px] bg-brand-50 dark:bg-emerald-950/40 text-brand-700 dark:text-emerald-400 border border-brand-200 dark:border-emerald-800/40 px-2 py-0.5 rounded-full font-bold">
                          Current Account
                        </span>
                      )}
                      {user.role === 'Admin' && (
                        <span className="text-[10px] bg-surface-soft text-ink-primary border border-surface-divider px-2 py-0.5 rounded-full font-semibold flex items-center gap-1">
                          <Shield size={10} className="text-brand-700 dark:text-brand-600 dark:text-emerald-400" /> Admin
                        </span>
                      )}
                      {isSuspended && (
                        <span className="text-[10px] bg-red-500/10 text-danger-critical border border-red-500/20 px-2 py-0.5 rounded-full font-semibold flex items-center gap-1">
                          <Ban size={10} /> Suspended
                        </span>
                      )}
                    </div>

                    <div className="text-xs text-ink-secondary flex items-center gap-2.5 mt-0.5 flex-wrap">
                      <span className="font-mono text-ink-muted">@{user.username}</span>
                      <span>•</span>
                      <span className="flex items-center gap-1">
                        <Mail size={12} className="text-ink-muted" /> {user.email}
                      </span>
                      {user.created_at && (
                        <>
                          <span>•</span>
                          <span className="flex items-center gap-1 text-[11px] text-ink-muted">
                            <Calendar size={11} /> Joined {new Date(user.created_at).toLocaleDateString()}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Actions & Role Selector */}
                <div className="flex items-center gap-2.5 ml-auto sm:ml-0 flex-shrink-0">
                  {/* Role Selector */}
                  <select 
                    value={user.role || 'RegisteredUser'} 
                    onChange={(e) => handleRoleChange(user.username, e.target.value)}
                    disabled={isSelf}
                    className="bg-surface-soft border border-surface-divider rounded-button py-1.5 px-3 text-xs text-ink-primary outline-none cursor-pointer hover:border-brand-600/40 focus:border-brand-600 disabled:opacity-40"
                  >
                    <option value="RegisteredUser">User</option>
                    <option value="Admin">Admin</option>
                  </select>

                  {/* Ban / Unban Toggle Button */}
                  <button
                    onClick={() => promptToggleBan(user)}
                    disabled={isSelf}
                    className={`p-2 rounded-button border transition-colors ${
                      isSuspended
                        ? 'bg-emerald-500/10 text-danger-safe border-emerald-500/20 hover:bg-emerald-500/20'
                        : 'bg-amber-500/10 text-danger-medium border-amber-500/20 hover:bg-amber-500/20'
                    } disabled:opacity-30 disabled:cursor-not-allowed`}
                    title={isSuspended ? "Reactivate User" : "Suspend (Ban) User"}
                  >
                    {isSuspended ? <UserCheck size={15} /> : <Ban size={15} />}
                  </button>

                  {/* Delete Button */}
                  <button 
                    onClick={() => promptDelete(user)} 
                    disabled={isSelf}
                    className="p-2 rounded-button bg-surface-soft border border-surface-divider text-ink-muted hover:text-danger-critical hover:border-red-500/20 hover:bg-red-500/10 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                    title={isSelf ? "Cannot delete own account" : "Delete User"}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            )
          })
        )}
      </div>

      {/* Confirm Action Dialog */}
      <ConfirmDialog
        isOpen={confirmDialog.isOpen}
        onClose={() => setConfirmDialog(prev => ({ ...prev, isOpen: false }))}
        onConfirm={confirmDialog.action}
        title={confirmDialog.title}
        message={confirmDialog.message}
        confirmText={confirmDialog.confirmText}
        danger={confirmDialog.danger}
      />
    </div>
  )
}
