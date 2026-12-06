import { useState, useEffect, useCallback } from 'react'
import { motion } from 'framer-motion'
import { 
  Users, Bug, Activity, MessageSquare, 
  Shield, CheckCircle2, ArrowUpRight, 
  TrendingUp, Layers, HeartPulse, RefreshCw, Cpu
} from 'lucide-react'
import axios from 'axios'
import toast from 'react-hot-toast'

import { API_BASE } from '../../config'

export default function AdminDashboard({ token, onNavigateTab }) {
  const [stats, setStats] = useState(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)

  const fetchStats = useCallback(async () => {
    try {
      const { data } = await axios.get(`${API_BASE}/api/admin/stats`, {
        headers: { Authorization: `Bearer ${token}` }
      })
      setStats(data)
    } catch (err) {
      console.error('Failed to load admin stats', err)
      toast.error('Failed to fetch dashboard statistics')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [token])

  useEffect(() => {
    const t = setTimeout(() => { fetchStats() }, 0)
    return () => clearTimeout(t)
  }, [fetchStats])

  const handleRefresh = () => {
    setRefreshing(true)
    fetchStats()
  }

  if (loading) {
    return (
      <div className="p-12 text-center flex flex-col items-center justify-center gap-3">
        <div className="w-7 h-7 border-2 border-brand-600/30 border-t-brand-600 rounded-full animate-spin" />
        <p className="text-sm text-ink-muted">Loading telemetry & clinical metrics...</p>
      </div>
    )
  }

  // Exact Medical Danger Scale Colors
  const getDangerColor = (level) => {
    const l = (level || '').toLowerCase()
    if (l.includes('critical') || l.includes('high risk') || l.includes('red')) {
      return { bar: 'bg-[#DC2626]', text: 'text-[#DC2626]', border: 'border-red-500/20' }
    }
    if (l.includes('high')) {
      return { bar: 'bg-[#EA580C]', text: 'text-[#EA580C]', border: 'border-orange-500/20' }
    }
    if (l.includes('medium') || l.includes('yellow')) {
      return { bar: 'bg-[#CA8A04]', text: 'text-[#CA8A04]', border: 'border-amber-500/20' }
    }
    if (l.includes('vector') || l.includes('disease')) {
      return { bar: 'bg-[#EC4899]', text: 'text-[#EC4899]', border: 'border-pink-500/20' }
    }
    if (l.includes('property') || l.includes('damage')) {
      return { bar: 'bg-[#A855F7]', text: 'text-[#A855F7]', border: 'border-purple-500/20' }
    }
    return { bar: 'bg-[#10B981]', text: 'text-[#10B981]', border: 'border-emerald-500/20' }
  }

  const insectsByDanger = stats?.insects_by_danger || {}
  const totalInsects = stats?.total_insects || 1
  const dangerEntries = Object.entries(insectsByDanger)

  const recentTrend = stats?.recent_scans_trend || []
  const maxScansInTrend = Math.max(...recentTrend.map(t => t.count), 5)

  const usersByRole = stats?.users_by_role || {}
  const activeUsers = stats?.users_status?.active || 0
  const bannedUsers = stats?.users_status?.banned || 0

  return (
    <div className="space-y-8">
      {/* Top Header Controls */}
      <div className="flex items-center justify-between flex-wrap gap-4 border-b border-surface-divider pb-4">
        <div>
          <h2 className="text-xl font-head font-bold text-ink-primary flex items-center gap-2">
            <Activity className="text-brand-700 dark:text-brand-600 dark:text-emerald-400" size={20} /> System Telemetry & Clinical Overview
          </h2>
          <p className="text-xs text-ink-secondary mt-0.5">Current database totals and review indicators</p>
        </div>
        <button
          onClick={handleRefresh}
          disabled={refreshing}
          className="px-3.5 py-1.5 rounded-button bg-surface-soft hover:bg-surface-card border border-surface-divider text-xs font-semibold text-ink-primary flex items-center gap-1.5 transition-colors"
        >
          <RefreshCw size={13} className={refreshing ? 'animate-spin text-brand-700 dark:text-brand-600' : ''} />
          {refreshing ? 'Refreshing...' : 'Refresh Metrics'}
        </button>
      </div>

      {/* KPI Stats Grid (Bento Grid 8pt spacing) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { 
            label: 'Identified Species', 
            value: stats?.total_insects || 0, 
            sub: 'Catalog entries',
            icon: Bug, 
            tab: 'database-insects'
          },
          { 
            label: 'Registered Users', 
            value: stats?.total_users || 0, 
            sub: `${activeUsers} active • ${bannedUsers} suspended`,
            icon: Users, 
            tab: 'database-users'
          },
          { 
            label: 'Diagnostic Scans', 
            value: stats?.total_scans || 0, 
            sub: 'AI identification queries',
            icon: Cpu, 
            tab: null
          },
          { 
            label: 'Pending Feedback', 
            value: stats?.unread_feedback || 0, 
            sub: `${stats?.total_feedback || 0} total submissions`,
            icon: MessageSquare, 
            tab: 'feedback'
          }
        ].map((kpi, idx) => {
          const KpiCard = kpi.tab ? motion.button : motion.div
          return (
            <KpiCard
            key={kpi.label}
            {...(kpi.tab ? { type: 'button', 'aria-label': `Open ${kpi.label}` } : {})}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: idx * 0.04 }}
            {...(kpi.tab ? { onClick: () => onNavigateTab?.(kpi.tab) } : {})}
            className={`dash-card w-full text-left p-5 bg-surface-card border border-surface-divider rounded-card transition-all group relative focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 ${kpi.tab ? 'hover:border-brand-600/30 cursor-pointer' : 'cursor-default'}`}
          >
            <div className="flex items-center justify-between mb-3">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center bg-brand-50 dark:bg-emerald-950/40 text-brand-700 dark:text-emerald-400">
                <kpi.icon size={20} />
              </div>
              {kpi.tab && <ArrowUpRight size={16} className="text-ink-muted group-hover:text-brand-700 dark:text-emerald-400 transition-colors" />}
            </div>
            <div className="font-head font-extrabold text-3xl text-ink-primary tabular-nums tracking-tight">
              {kpi.value}
            </div>
            <div className="text-xs font-semibold text-ink-primary mt-1">{kpi.label}</div>
            <div className="text-[11px] text-ink-muted mt-0.5">{kpi.sub}</div>
            </KpiCard>
          )
        })}
      </div>

      {/* Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        
        {/* Chart 1: 7-Day Scans Trend */}
        <div className="dash-card p-6 bg-surface-card border border-surface-divider rounded-card flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-1">
              <h3 className="text-sm font-semibold text-ink-primary flex items-center gap-2">
                <TrendingUp size={16} className="text-brand-700 dark:text-brand-600 dark:text-emerald-400" /> 7-Day AI Scan Volume
              </h3>
              <span className="text-[11px] font-semibold text-brand-700 dark:text-emerald-400 bg-brand-50 dark:bg-emerald-950/40 px-2.5 py-0.5 rounded-full border border-brand-200 dark:border-emerald-800/40">
                Inference Activity
              </span>
            </div>
            <p className="text-xs text-ink-secondary mb-6">Daily identification queries processed by YOLO detector and BioCLIP-2</p>
          </div>

          {/* Clean Solid Bars (Organic Medical Style) */}
          <div className="h-44 w-full flex items-end justify-between gap-3 pt-4 border-b border-surface-divider px-2">
            {recentTrend.length === 0 ? (
              <div className="w-full text-center text-xs text-ink-muted py-8">No scan activity logged in the past 7 days</div>
            ) : (
              recentTrend.map((t, i) => {
                const heightPct = Math.max(Math.round((t.count / maxScansInTrend) * 100), 8)
                return (
                  <div key={i} className="flex-1 flex flex-col items-center gap-2 h-full justify-end group">
                    <span className="text-[10px] font-semibold text-ink-primary opacity-0 group-hover:opacity-100 transition-opacity bg-surface-soft border border-surface-divider px-1.5 py-0.5 rounded">
                      {t.count}
                    </span>
                    <div className="w-full max-w-[36px] bg-surface-soft rounded-t-md overflow-hidden flex flex-col justify-end h-full">
                      <div 
                        style={{ height: `${heightPct}%` }}
                        className="w-full bg-brand-600 dark:bg-emerald-500 rounded-t-md transition-all duration-300 group-hover:bg-brand-700"
                      />
                    </div>
                    <span className="text-[10px] text-ink-muted font-medium mt-1">{t.day}</span>
                  </div>
                )
              })
            )}
          </div>
          <div className="flex items-center justify-between text-[11px] text-ink-secondary mt-3">
            <span>Identification log trend</span>
            <span className="font-semibold text-ink-primary">Peak: {maxScansInTrend} queries</span>
          </div>
        </div>

        {/* Chart 2: Threat Level Breakdown */}
        <div className="dash-card p-6 bg-surface-card border border-surface-divider rounded-card flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-1">
              <h3 className="text-sm font-semibold text-ink-primary flex items-center gap-2">
                <Shield size={16} className="text-brand-700 dark:text-brand-600 dark:text-emerald-400" /> Species Danger Scale Distribution
              </h3>
              <span className="text-[11px] font-semibold text-ink-primary bg-surface-soft px-2.5 py-0.5 rounded-full border border-surface-divider">
                Triage Tiers
              </span>
            </div>
            <p className="text-xs text-ink-secondary mb-5">Proportion of medical risk categories across verified specimens</p>
          </div>

          <div className="space-y-3.5">
            {dangerEntries.length === 0 ? (
              <div className="text-center text-xs text-ink-muted py-6">No danger levels recorded</div>
            ) : (
              dangerEntries.map(([level, count]) => {
                const colors = getDangerColor(level)
                const percentage = Math.round((count / totalInsects) * 100) || 0
                return (
                  <div key={level} className="space-y-1">
                    <div className="flex items-center justify-between text-xs font-medium">
                      <span className="text-ink-primary flex items-center gap-1.5 font-medium">
                        <span className={`w-2 h-2 rounded-full ${colors.bar}`} />
                        {level}
                      </span>
                      <span className="text-ink-secondary">
                        <strong className="text-ink-primary">{count}</strong> species ({percentage}%)
                      </span>
                    </div>
                    <div className="w-full h-2 bg-surface-soft rounded-full overflow-hidden">
                      <div 
                        style={{ width: `${Math.max(percentage, 3)}%` }} 
                        className={`h-full ${colors.bar} rounded-full transition-all duration-300`}
                      />
                    </div>
                  </div>
                )
              })
            )}
          </div>

          <div className="mt-4 pt-3 border-t border-surface-divider flex items-center justify-between text-[11px] text-ink-secondary">
            <span>Total Cataloged: {stats?.total_insects || 0} species</span>
            <span className="text-brand-700 dark:text-brand-600 dark:text-emerald-400 font-medium flex items-center gap-1">
              <CheckCircle2 size={12} /> Standardized Medical Triage
            </span>
          </div>
        </div>

      </div>

      {/* Row 3: Clinical Knowledge & System Status */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        
        {/* Medical Knowledge Base Card */}
        <div className="dash-card p-5 bg-surface-card border border-surface-divider rounded-card">
          <div className="flex items-center gap-2 text-sm font-semibold text-ink-primary mb-3">
            <HeartPulse size={16} className="text-brand-700 dark:text-brand-600 dark:text-emerald-400" /> Clinical Arsenal
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            <button type="button" onClick={() => onNavigateTab?.('database-medicines')} aria-label="Open medicines" className="p-3 rounded-xl bg-surface-soft border border-surface-divider hover:border-brand-600/40 hover:bg-surface-card focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-600">
              <div className="text-lg font-bold text-ink-primary tabular-nums">{stats?.total_medicines || 0}</div>
              <div className="text-[10px] text-ink-secondary">Medicines</div>
            </button>
            <button type="button" onClick={() => onNavigateTab?.('database-treatments')} aria-label="Open treatment protocols" className="p-3 rounded-xl bg-surface-soft border border-surface-divider hover:border-brand-600/40 hover:bg-surface-card focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-600">
              <div className="text-lg font-bold text-ink-primary tabular-nums">{stats?.total_treatments || 0}</div>
              <div className="text-[10px] text-ink-secondary">Protocols</div>
            </button>
            <button type="button" onClick={() => onNavigateTab?.('database-toolkits')} aria-label="Open first-aid toolkits" className="p-3 rounded-xl bg-surface-soft border border-surface-divider hover:border-brand-600/40 hover:bg-surface-card focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-600">
              <div className="text-lg font-bold text-ink-primary tabular-nums">{stats?.total_toolkits || 0}</div>
              <div className="text-[10px] text-ink-secondary">Toolkits</div>
            </button>
          </div>
          <p className="text-[11px] text-ink-secondary mt-3 leading-relaxed">
            First-aid dos and don'ts and regional drug availability mapped across Pakistani provinces.
          </p>
        </div>

        {/* User Roles & Access */}
        <div className="dash-card p-5 bg-surface-card border border-surface-divider rounded-card">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink-primary">
              <Users size={16} className="text-brand-700 dark:text-brand-600 dark:text-emerald-400" /> User Accounts & Roles
            </div>
            <span className="text-[10px] font-semibold text-brand-700 dark:text-emerald-400 bg-brand-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded-full border border-brand-200 dark:border-emerald-800/40">
              RBAC
            </span>
          </div>
          <div className="space-y-2">
            {[
              { role: 'Administrator', count: usersByRole['Admin'] || usersByRole['admin'] || 0 },
              { role: 'Registered User', count: usersByRole['RegisteredUser'] || usersByRole['registereduser'] || 0 },
            ].map(r => (
              <div key={r.role} className="flex items-center justify-between text-xs py-1 border-b border-surface-divider/40">
                <span className="text-ink-secondary font-medium">{r.role}</span>
                <span className="font-semibold text-ink-primary tabular-nums">{r.count}</span>
              </div>
            ))}
          </div>
          <div className="mt-2.5 flex items-center justify-between text-[11px] text-ink-secondary">
            <span>Status:</span>
            <span className="text-brand-700 dark:text-brand-600 dark:text-emerald-400 font-medium">{activeUsers} Active</span>
            {bannedUsers > 0 && <span className="text-danger-critical font-medium">{bannedUsers} Suspended</span>}
          </div>
        </div>

        {/* Vision & Vector Core Pipeline */}
        <div className="dash-card p-5 bg-surface-card border border-surface-divider rounded-card">
          <div className="flex items-center gap-2 text-sm font-semibold text-ink-primary mb-3">
            <Layers size={16} className="text-brand-700 dark:text-brand-600 dark:text-emerald-400" /> Vision Engine & Vector DB
          </div>
          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between p-2.5 rounded-button bg-surface-soft border border-surface-divider">
              <span className="text-ink-secondary">BioCLIP-2 Foundation</span>
              <span className="font-semibold text-brand-700 dark:text-brand-600 dark:text-emerald-400 flex items-center gap-1">
                <CheckCircle2 size={12} /> 768-dim ViT-L
              </span>
            </div>
            <div className="flex items-center justify-between p-2.5 rounded-button bg-surface-soft border border-surface-divider">
              <span className="text-ink-secondary">YOLO Object Detector</span>
              <span className="font-semibold text-brand-700 dark:text-brand-600 dark:text-emerald-400 flex items-center gap-1">
                YOLO model configured
              </span>
            </div>
            <div className="flex items-center justify-between p-2.5 rounded-button bg-surface-soft border border-surface-divider">
              <span className="text-ink-secondary">Qdrant Vector Engine</span>
              <span className="font-semibold text-brand-700 dark:text-brand-600 dark:text-emerald-400 flex items-center gap-1">
                Qdrant vector search
              </span>
            </div>
          </div>
        </div>

      </div>

    </div>
  )
}
