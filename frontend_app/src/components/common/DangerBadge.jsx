import { getDangerConfig } from '../../constants/riskLevels'

export default function DangerBadge({
  level = 'safe',
  customLabel = null,
  size = 'md',
  showIcon = true,
  className = '',
}) {
  const config = getDangerConfig(level)
  const Icon = config.icon

  const sizeMap = {
    sm: 'text-[10px] px-2 py-0.5 gap-1',
    md: 'text-xs px-2.5 py-1 gap-1.5',
    lg: 'text-sm px-3.5 py-1.5 gap-2',
  }
  const sizeClasses = sizeMap[size] || sizeMap.md
  const iconSizes = { sm: 11, md: 13, lg: 16 }[size] || 13

  return (
    <span
      className={`inline-flex items-center font-bold uppercase tracking-wider rounded-full border backdrop-blur-md transition-all select-none ${config.badgeClass} ${sizeClasses} ${className}`}
      role="status"
      aria-label={`Risk Level: ${customLabel || config.label}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 animate-pulse ${config.dotClass}`} aria-hidden="true" />
      {showIcon && <Icon size={iconSizes} className="shrink-0" aria-hidden="true" />}
      <span>{customLabel || config.label}</span>
    </span>
  )
}
