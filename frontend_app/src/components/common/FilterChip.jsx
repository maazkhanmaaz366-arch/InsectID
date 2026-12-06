
export default function FilterChip({
  label,
  active = false,
  count = null,
  onClick,
  icon: Icon,
  className = ''
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold transition-all duration-150 border cursor-pointer select-none whitespace-nowrap active:translate-y-[1px] ${
        active
          ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300 shadow-[0_2px_0_rgba(5,150,105,0.4),0_3px_8px_rgba(16,185,129,0.2),inset_0_1px_0_rgba(255,255,255,0.4)]'
          : 'bg-card/90 hover:bg-card border-surface-divider/80 dark:border-white/10 text-muted hover:text-main shadow-[0_1px_2px_rgba(0,0,0,0.05),inset_0_1px_0_rgba(255,255,255,0.8)] dark:shadow-[0_1px_3px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,0.08)]'
      } ${className}`}
      aria-pressed={active}
    >
      {Icon && <Icon size={12} className="shrink-0" aria-hidden="true" />}
      <span>{label}</span>
      {count !== null && (
        <span
          className={`ml-1 px-1.5 py-0.2 rounded-full text-[10px] font-extrabold ${
            active
              ? 'bg-emerald-500 text-white'
              : 'bg-divider/15 text-muted'
          }`}
        >
          {count}
        </span>
      )}
    </button>
  )
}
