import { AlertCircle, AlertTriangle, Bug, Home, ShieldCheck, HelpCircle } from 'lucide-react'

/**
 * Canonical 6-tier risk configuration shared across badges, scan results,
 * summary charts, and metadata views.
 *
 * Palette mapping:
 * - critical : Rose/Red   (Life-threatening / immediate hospital triage)
 * - high     : Orange     (Severe sting or venomous bite hazard)
 * - vector   : Pink       (Disease carrier risk)
 * - medium   : Amber      (Moderate bite/sting risk)
 * - property : Purple     (Structural / crop pest)
 * - low      : Emerald    (Low risk / minor nuisance)
 * - safe     : Emerald    (Safe & beneficial pollinator)
 * - unknown  : Slate      (Unassessed / uncertain specimen)
 */
export const DANGER_CONFIG = {
  critical: {
    key: 'critical',
    threatKey: 'CRITICAL',
    label: 'Critical Risk',
    longLabel: 'Critical Danger — Immediate Medical Attention Required',
    badge: 'Critical Danger',
    textColor: 'text-rose-700 dark:text-rose-400',
    borderColor: 'border-rose-500/35',
    bgColor: 'bg-rose-500/10',
    barColor: 'bg-rose-500',
    badgeClass:
      'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/35 shadow-[0_2px_6px_rgba(220,38,38,0.2),inset_0_1px_0_rgba(255,255,255,0.45)]',
    dotClass: 'bg-rose-500 shadow-[0_0_8px_#DC2626]',
    icon: AlertCircle,
  },
  high: {
    key: 'high',
    threatKey: 'HIGH',
    label: 'High Risk',
    longLabel: 'High Hazard — Painful Bite / Sting Risk',
    badge: 'High Hazard',
    textColor: 'text-orange-700 dark:text-orange-400',
    borderColor: 'border-orange-500/35',
    bgColor: 'bg-orange-500/10',
    barColor: 'bg-orange-500',
    badgeClass:
      'bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/35 shadow-[0_2px_6px_rgba(234,88,12,0.2),inset_0_1px_0_rgba(255,255,255,0.45)]',
    dotClass: 'bg-orange-500 shadow-[0_0_8px_#EA580C]',
    icon: AlertTriangle,
  },
  vector: {
    key: 'vector',
    threatKey: 'VECTOR',
    label: 'Disease Vector',
    longLabel: 'Disease Vector — Pathogen Carrier Risk',
    badge: 'Disease Vector',
    textColor: 'text-pink-700 dark:text-pink-400',
    borderColor: 'border-pink-500/35',
    bgColor: 'bg-pink-500/10',
    barColor: 'bg-pink-500',
    badgeClass:
      'bg-pink-500/15 text-pink-700 dark:text-pink-300 border-pink-500/35 shadow-[0_2px_6px_rgba(236,72,153,0.2),inset_0_1px_0_rgba(255,255,255,0.45)]',
    dotClass: 'bg-pink-500 shadow-[0_0_8px_#EC4899]',
    icon: Bug,
  },
  medium: {
    key: 'medium',
    threatKey: 'MODERATE',
    label: 'Moderate Risk',
    longLabel: 'Moderate Risk — Mild Symptoms / Avoid Handling',
    badge: 'Moderate Risk',
    textColor: 'text-amber-700 dark:text-amber-400',
    borderColor: 'border-amber-500/35',
    bgColor: 'bg-amber-500/10',
    barColor: 'bg-amber-500',
    badgeClass:
      'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35 shadow-[0_2px_6px_rgba(202,138,4,0.2),inset_0_1px_0_rgba(255,255,255,0.45)]',
    dotClass: 'bg-amber-500 shadow-[0_0_8px_#CA8A04]',
    icon: AlertTriangle,
  },
  property: {
    key: 'property',
    threatKey: 'PROPERTY',
    label: 'Structural Hazard',
    longLabel: 'Structural / Crop Pest — Property Damage Risk',
    badge: 'Structural Hazard',
    textColor: 'text-purple-700 dark:text-purple-400',
    borderColor: 'border-purple-500/35',
    bgColor: 'bg-purple-500/10',
    barColor: 'bg-purple-500',
    badgeClass:
      'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/35 shadow-[0_2px_6px_rgba(168,85,247,0.2),inset_0_1px_0_rgba(255,255,255,0.45)]',
    dotClass: 'bg-purple-500 shadow-[0_0_8px_#A855F7]',
    icon: Home,
  },
  low: {
    key: 'low',
    threatKey: 'LOW',
    label: 'Low Risk',
    longLabel: 'Low Risk — Minor Nuisance / Generally Harmless',
    badge: 'Low Risk',
    textColor: 'text-emerald-700 dark:text-emerald-400',
    borderColor: 'border-emerald-500/30',
    bgColor: 'bg-emerald-500/10',
    barColor: 'bg-emerald-500',
    badgeClass:
      'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35 shadow-[0_2px_6px_rgba(16,185,129,0.2),inset_0_1px_0_rgba(255,255,255,0.45)]',
    dotClass: 'bg-emerald-500 shadow-[0_0_8px_#10B981]',
    icon: ShieldCheck,
  },
  safe: {
    key: 'safe',
    threatKey: 'LOW',
    label: 'Safe & Beneficial',
    longLabel: 'Harmless / Safe — Beneficial Specimen',
    badge: 'Harmless / Safe',
    textColor: 'text-emerald-700 dark:text-emerald-400',
    borderColor: 'border-emerald-500/30',
    bgColor: 'bg-emerald-500/10',
    barColor: 'bg-emerald-500',
    badgeClass:
      'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35 shadow-[0_2px_6px_rgba(16,185,129,0.2),inset_0_1px_0_rgba(255,255,255,0.45)]',
    dotClass: 'bg-emerald-500 shadow-[0_0_8px_#10B981]',
    icon: ShieldCheck,
  },
  unknown: {
    key: 'unknown',
    threatKey: 'UNKNOWN',
    label: 'Risk Not Assessed',
    longLabel: 'Risk Assessment Unavailable — Treat Identification as Uncertain',
    badge: 'Risk Not Assessed',
    textColor: 'text-slate-600 dark:text-slate-400',
    borderColor: 'border-slate-500/30',
    bgColor: 'bg-slate-500/10',
    barColor: 'bg-slate-500',
    badgeClass:
      'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/35',
    dotClass: 'bg-slate-500',
    icon: HelpCircle,
  },
}

export function normalizeDangerLevel(level) {
  if (!level) return 'safe'
  const l = level.toString().toLowerCase()
  if (l.includes('unknown') || l.includes('unassessed')) return 'unknown'
  if (l.includes('critical') || l.includes('red')) return 'critical'
  if (l.includes('high')) return 'high'
  if (l.includes('vector') || l.includes('disease')) return 'vector'
  if (l.includes('medium') || l.includes('moderate') || l.includes('yellow')) return 'medium'
  if (l.includes('property') || l.includes('damage') || l.includes('structural')) return 'property'
  if (l.includes('low')) return 'low'
  return 'safe'
}

export function getDangerConfig(level) {
  return DANGER_CONFIG[normalizeDangerLevel(level)] || DANGER_CONFIG.safe
}

export function getThreatMeta(threatKey) {
  const normalized = (threatKey || '').toString().trim().toUpperCase()
  if (normalized.includes('CRITICAL')) return DANGER_CONFIG.critical
  if (normalized.includes('HIGH')) return DANGER_CONFIG.high
  if (normalized.includes('VECTOR') || normalized.includes('DISEASE')) return DANGER_CONFIG.vector
  if (normalized.includes('MEDIUM') || normalized.includes('MODERATE')) return DANGER_CONFIG.medium
  if (normalized.includes('PROPERTY') || normalized.includes('STRUCTURAL')) return DANGER_CONFIG.property
  if (normalized.includes('LOW') || normalized.includes('SAFE')) return DANGER_CONFIG.low
  return DANGER_CONFIG.unknown
}

export const CONFIDENCE_TIERS = {
  High: {
    label: 'Strong Match',
    badge: 'High Confidence Match',
    textColor: 'text-emerald-700 dark:text-emerald-400',
    bgColor: 'bg-emerald-500/10',
    borderColor: 'border-emerald-500/30',
  },
  Medium: {
    label: 'Likely Match',
    badge: 'Visual Verification Advised',
    textColor: 'text-cyan-700 dark:text-cyan-400',
    bgColor: 'bg-cyan-500/10',
    borderColor: 'border-cyan-500/30',
  },
  Ambiguous: {
    label: 'Similar Species Tie',
    badge: 'Close Candidates Found',
    textColor: 'text-amber-700 dark:text-amber-400',
    bgColor: 'bg-amber-500/15',
    borderColor: 'border-amber-500/40',
  },
  Low: {
    label: 'Uncertain Match',
    badge: 'Needs Closer Review',
    textColor: 'text-orange-700 dark:text-orange-400',
    bgColor: 'bg-orange-500/10',
    borderColor: 'border-orange-500/30',
  },
  Reject: {
    label: 'Unrecognized Photo',
    badge: 'No Confident Match',
    textColor: 'text-slate-600 dark:text-slate-400',
    bgColor: 'bg-slate-500/10',
    borderColor: 'border-slate-500/30',
  },
}
