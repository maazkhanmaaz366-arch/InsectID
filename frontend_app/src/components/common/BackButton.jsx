import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'

export default function BackButton({
  to = null,
  label = 'Back',
  className = '',
  enableKeyboard = true
}) {
  const navigate = useNavigate()

  useEffect(() => {
    if (!enableKeyboard) return

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (to) navigate(to)
        else navigate(-1)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [to, enableKeyboard, navigate])

  const handleClick = () => {
    if (to) navigate(to)
    else navigate(-1)
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      className={`inline-flex items-center gap-1.5 py-1.5 px-3 rounded-xl text-xs sm:text-sm font-semibold text-muted hover:text-main hover:bg-surface/80 border border-transparent hover:border-surface-divider dark:border-divider/10 transition-all duration-200 active:scale-95 cursor-pointer min-h-[38px] ${className}`}
      aria-label={`Go back: ${label}`}
    >
      <ArrowLeft size={16} aria-hidden="true" />
      <span>{label}</span>
    </button>
  )
}
