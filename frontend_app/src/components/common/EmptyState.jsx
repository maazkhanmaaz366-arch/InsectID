import { Bug, Sparkles, ArrowRight } from 'lucide-react'

export default function EmptyState({
  icon: Icon = Bug,
  title = 'No records found',
  description = 'Try adjusting your search criteria or start a fresh scan.',
  actionLabel = null,
  onAction = null,
  secondaryLink = null,
  secondaryText = null,
  className = ''
}) {
  return (
    <div className={`flex flex-col items-center justify-center py-12 sm:py-16 px-4 text-center ${className}`}>
      {/* Nature-inspired icon orb */}
      <div className="relative w-20 h-20 sm:w-24 sm:h-24 mb-4 flex items-center justify-center">
        <div className="absolute inset-0 bg-emerald-500/10 rounded-full blur-xl" />
        <div className="relative w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-card border border-surface-divider dark:border-divider/10 shadow-soft flex items-center justify-center text-primary-400">
          <Icon size={28} aria-hidden="true" />
        </div>
        <div className="absolute top-0 right-0 w-7 h-7 rounded-lg bg-emerald-500/15 border border-emerald-500/25 flex items-center justify-center text-emerald-700 dark:text-emerald-500">
          <Sparkles size={12} />
        </div>
      </div>

      <h3 className="font-head font-bold text-lg sm:text-xl text-main mb-1.5">
        {title}
      </h3>

      <p className="text-xs sm:text-sm text-muted max-w-sm leading-relaxed mb-6">
        {description}
      </p>

      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="btn-primary text-xs sm:text-sm px-6 py-2.5 shadow-glow-safe cursor-pointer"
        >
          {actionLabel}
        </button>
      )}

      {secondaryLink && secondaryText && (
        <a
          href={secondaryLink}
          className="text-xs text-primary-400 hover:text-primary-300 font-semibold mt-3 flex items-center gap-1 hover:underline"
        >
          {secondaryText} <ArrowRight size={12} />
        </a>
      )}
    </div>
  )
}
