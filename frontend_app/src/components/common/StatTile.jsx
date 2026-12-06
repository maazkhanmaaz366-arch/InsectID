
export default function StatTile({
  label,
  value,
  subtext,
  icon: Icon,
  color = 'emerald',
  className = ''
}) {
  const colorStyles = {
    emerald: 'text-emerald-700 dark:text-emerald-500 bg-emerald-500/10 border-emerald-500/20',
    red:     'text-rose-700 dark:text-rose-500 bg-rose-500/10 border-rose-500/20',
    amber:   'text-amber-700 dark:text-amber-500 bg-amber-500/10 border-amber-500/20',
    purple:  'text-purple-700 dark:text-purple-500 bg-purple-500/10 border-purple-500/20',
    cyan:    'text-cyan-700 dark:text-cyan-500 bg-cyan-500/10 border-cyan-500/20',
  }[color] || 'text-primary-400 bg-primary-400/10 border-primary-400/20'

  return (
    <div className={`p-4 sm:p-5 rounded-2xl bg-card border border-surface-divider/80 dark:border-white/10 shadow-tactile-card dark:shadow-tactile-card-dark hover:shadow-tactile-raised hover:border-primary-400/40 hover:-translate-y-1 transition-all duration-200 flex flex-col justify-between ${className}`}>
      <div className="flex items-center justify-between mb-2">
        <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-muted truncate">
          {label}
        </span>
        {Icon && (
          <div className={`w-8 h-8 rounded-xl flex items-center justify-center border shrink-0 shadow-[inset_0_1.5px_3px_rgba(0,0,0,0.06)] dark:shadow-[inset_0_1.5px_4px_rgba(0,0,0,0.4)] ${colorStyles}`}>
            <Icon size={16} aria-hidden="true" />
          </div>
        )}
      </div>

      <div className="flex items-baseline gap-2">
        <span className="font-head font-extrabold text-2xl sm:text-3xl text-main tabular-nums">
          {value}
        </span>
      </div>

      {subtext && (
        <p className="text-[11px] text-muted mt-1 truncate">
          {subtext}
        </p>
      )}
    </div>
  )
}
