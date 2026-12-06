export default function LoadingSkeleton({ variant = 'card', count = 1, className = '' }) {
  const items = Array.from({ length: count })

  if (variant === 'card') {
    return (
      <div className={`grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4 lg:gap-5 ${className}`}>
        {items.map((_, i) => (
          <div key={i} className="rounded-2xl bg-card border border-surface-divider dark:border-divider/10 overflow-hidden shadow-soft animate-pulse">
            <div className="aspect-[4/3] bg-surface/70 w-full" />
            <div className="p-4 sm:p-5 space-y-3">
              <div className="h-4 bg-surface/80 rounded-md w-3/4" />
              <div className="h-3 bg-surface/60 rounded-md w-1/2" />
              <div className="pt-2 border-t border-surface-divider dark:border-divider/10 flex justify-between">
                <div className="h-3 bg-surface/50 rounded w-1/3" />
                <div className="h-3 bg-surface/50 rounded w-1/4" />
              </div>
            </div>
          </div>
        ))}
      </div>
    )
  }

  if (variant === 'tile') {
    return (
      <div className={`grid grid-cols-2 sm:grid-cols-4 gap-3 ${className}`}>
        {items.map((_, i) => (
          <div key={i} className="p-4 rounded-2xl bg-card border border-surface-divider dark:border-divider/10 animate-pulse space-y-2">
            <div className="h-3 bg-surface/70 rounded w-1/2" />
            <div className="h-7 bg-surface/90 rounded w-2/3" />
            <div className="h-2 bg-surface/50 rounded w-1/3" />
          </div>
        ))}
      </div>
    )
  }

  if (variant === 'hero') {
    return (
      <div className={`rounded-3xl bg-card border border-surface-divider dark:border-divider/10 p-6 sm:p-10 animate-pulse space-y-4 ${className}`}>
        <div className="flex gap-2">
          <div className="h-6 w-24 bg-surface/80 rounded-full" />
          <div className="h-6 w-32 bg-surface/80 rounded-full" />
        </div>
        <div className="h-10 bg-surface/90 rounded-xl w-3/5" />
        <div className="h-4 bg-surface/60 rounded-md w-4/5" />
        <div className="h-4 bg-surface/60 rounded-md w-2/3" />
      </div>
    )
  }

  if (variant === 'history') {
    return (
      <div className={`grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-5 ${className}`} aria-hidden="true">
        {items.map((_, i) => (
          <div key={i} className="rounded-2xl bg-card border border-surface-divider/80 dark:border-white/10 shadow-tactile-card dark:shadow-tactile-card-dark overflow-hidden animate-pulse">
            <div className="aspect-[16/10] sm:aspect-[4/3] bg-surface/80" />
            <div className="p-3.5 sm:p-4 space-y-3">
              <div className="h-3 bg-surface/80 rounded-full w-1/3" />
              <div className="h-5 bg-surface/90 rounded-md w-4/5" />
              <div className="h-3 bg-surface/60 rounded-md w-3/5" />
              <div className="pt-2 border-t border-surface-divider dark:border-divider/10 flex justify-between">
                <div className="h-3 bg-surface/60 rounded w-1/3" />
                <div className="h-3 bg-surface/60 rounded w-1/4" />
              </div>
            </div>
          </div>
        ))}
      </div>
    )
  }

  // Default: row
  return (
    <div className={`space-y-2.5 ${className}`}>
      {items.map((_, i) => (
        <div key={i} className="h-12 bg-card border border-surface-divider dark:border-divider/10 rounded-xl animate-pulse flex items-center px-4 justify-between">
          <div className="h-4 bg-surface/80 rounded w-1/3" />
          <div className="h-3 bg-surface/50 rounded w-1/6" />
        </div>
      ))}
    </div>
  )
}
