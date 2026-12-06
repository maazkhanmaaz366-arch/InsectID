import { useState, useEffect, useCallback } from 'react'
import { motion } from 'framer-motion'
import {
  Shield, Users, Bug, Pill, HeartPulse,
  MapPin, Briefcase, MessageSquare, CheckCircle2, LayoutDashboard, Sparkles
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import axios from 'axios'

import AdminDashboard from '../components/admin/AdminDashboard'
import InsectsAdmin from '../components/admin/InsectsAdmin'
import MedicinesAdmin from '../components/admin/MedicinesAdmin'
import TreatmentsAdmin from '../components/admin/TreatmentsAdmin'
import ToolkitsAdmin from '../components/admin/ToolkitsAdmin'
import RegionsAdmin from '../components/admin/RegionsAdmin'
import UsersAdmin from '../components/admin/UsersAdmin'
import FeedbackAdmin from '../components/admin/FeedbackAdmin'
import DatasetIngestionAdmin from '../components/admin/DatasetIngestionAdmin'

import { API_BASE } from '../config'

export default function AdminPage() {
  const { user, token } = useAuth()
  const [activeTab, setActiveTab] = useState('dashboard')
  const [unreadFeedbackCount, setUnreadFeedbackCount] = useState(0)

  const fetchBadgeCounts = useCallback(async () => {
    try {
      const { data } = await axios.get(`${API_BASE}/api/admin/notifications`, {
        headers: { Authorization: `Bearer ${token}` }
      })
      setUnreadFeedbackCount(data.unread_feedback || 0)
    } catch {
      // Non-blocking notification count
    }
  }, [token])

  useEffect(() => {
    const t = setTimeout(() => {
      fetchBadgeCounts()
    }, 0)
    return () => clearTimeout(t)
  }, [fetchBadgeCounts])

  const adminTabs = [
    {
      id: 'dashboard',
      label: 'Dashboard & Metrics',
      icon: <LayoutDashboard size={16} />
    },
    {
      id: 'database-insects',
      label: 'Insects Species',
      icon: <Bug size={16} />
    },
    {
      id: 'dataset-ingestion',
      label: 'AI Dataset Ingestion Hub',
      icon: <Sparkles size={16} className="text-cyan-500" />
    },
    {
      id: 'database-medicines',
      label: 'Medicines',
      icon: <Pill size={16} />
    },
    {
      id: 'database-treatments',
      label: 'Treatments (DOs/DON\'Ts)',
      icon: <HeartPulse size={16} />
    },
    {
      id: 'database-regions',
      label: 'Geospatial Regions',
      icon: <MapPin size={16} />
    },
    {
      id: 'database-toolkits',
      label: 'Clinical Toolkits',
      icon: <Briefcase size={16} />
    },
    {
      id: 'database-users',
      label: 'Users & Roles',
      icon: <Users size={16} />
    },
    {
      id: 'feedback',
      label: 'Image Feedback Triage',
      icon: <MessageSquare size={16} />,
      badge: unreadFeedbackCount
    }
  ]

  return (
    <div className="admin-root max-w-7xl mx-auto space-y-6 pb-12">
      {/* Header Banner */}
      <div className="flex items-center justify-between flex-wrap gap-4 bg-gradient-to-br from-surface-card to-brand-50/40 dark:to-emerald-950/20 p-6 md:p-7 rounded-card border border-surface-divider shadow-card">
        <div>
          <div className="flex items-center gap-2 mb-1.5">
            <span className="px-2.5 py-0.5 rounded-full bg-brand-50 dark:bg-emerald-950/40 border border-brand-200 dark:border-emerald-800/40 text-brand-700 dark:text-emerald-400 text-xs font-semibold uppercase tracking-wider">
              System Operations
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-surface-soft border border-surface-divider text-ink-secondary text-xs font-medium flex items-center gap-1">
              <CheckCircle2 size={12} /> Admin access
            </span>
          </div>
          <h1 className="font-head font-bold text-2xl md:text-3xl text-ink-primary flex items-center gap-3">
            <Shield size={26} className="text-brand-700 dark:text-emerald-400" /> Admin workspace
          </h1>
          <p className="text-xs text-ink-secondary mt-1 flex items-center gap-2">
            Logged in as <strong className="text-ink-primary">{user?.email}</strong>
            <span className="text-brand-700 dark:text-emerald-400 font-medium">({user?.role || 'Admin'})</span>
          </p>
        </div>

        {/* Active Module Indicator */}
        <div className="flex items-center gap-2">
          <div className="px-3.5 py-1.5 rounded-button bg-surface-soft border border-surface-divider text-xs text-ink-secondary">
            Active Module: <strong className="text-brand-700 dark:text-emerald-400">{adminTabs.find(tab => tab.id === activeTab)?.label || 'Dashboard'}</strong>
          </div>
        </div>
      </div>

      {/* Navigation Tabs Bar */}
      <nav aria-label="Admin sections" className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2 py-1">
        {adminTabs.map(tab => {
          const isActive = activeTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              aria-current={isActive ? 'page' : undefined}
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-11 whitespace-normal text-left py-2.5 px-3.5 text-xs font-semibold rounded-button transition-all flex items-center gap-2 border focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 ${
                isActive
                  ? 'bg-brand-700 text-white border-brand-700 shadow-soft'
                  : 'bg-surface-card border-surface-divider text-ink-secondary hover:text-ink-primary hover:border-brand-600/40 hover:bg-surface-soft'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
              {tab.badge > 0 && (
                <span className="bg-amber-600 text-white font-bold text-[10px] px-2 py-0.5 rounded-full">
                  {tab.badge}
                </span>
              )}
            </button>
          )
        })}
      </nav>

      {/* Main Content Area */}
      <motion.div
        key={activeTab}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.15 }}
        className="dash-card p-6 bg-surface-card border border-surface-divider rounded-card shadow-card min-h-[500px]"
      >
        {activeTab === 'dashboard' && (
          <AdminDashboard token={token} onNavigateTab={setActiveTab} />
        )}
        {activeTab === 'database-insects' && (
          <InsectsAdmin token={token} />
        )}
        {activeTab === 'dataset-ingestion' && (
          <DatasetIngestionAdmin token={token} />
        )}
        {activeTab === 'database-medicines' && (
          <MedicinesAdmin token={token} />
        )}
        {activeTab === 'database-treatments' && (
          <TreatmentsAdmin token={token} />
        )}
        {activeTab === 'database-regions' && (
          <RegionsAdmin token={token} />
        )}
        {activeTab === 'database-toolkits' && (
          <ToolkitsAdmin token={token} />
        )}
        {activeTab === 'database-users' && (
          <UsersAdmin token={token} />
        )}
        {activeTab === 'feedback' && (
          <FeedbackAdmin token={token} onStatsRefresh={fetchBadgeCounts} />
        )}
      </motion.div>
    </div>
  )
}
