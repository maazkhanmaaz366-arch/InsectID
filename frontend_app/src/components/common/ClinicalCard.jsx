
export default function ClinicalCard({
  children,
  hover = true,
  className = '',
  onClick,
  ...props
}) {
  const isClickable = typeof onClick === 'function'

  return (
    <div
      onClick={onClick}
      className={`rounded-2xl bg-card border border-surface-divider/80 dark:border-white/10 shadow-tactile-card dark:shadow-tactile-card-dark overflow-hidden transition-all duration-200 ${
        hover ? 'hover:-translate-y-1 hover:shadow-tactile-raised hover:border-primary-400/40' : ''
      } ${isClickable ? 'cursor-pointer active:translate-y-[1px] active:shadow-tactile-card' : ''} ${className}`}
      {...props}
    >
      {children}
    </div>
  )
}
