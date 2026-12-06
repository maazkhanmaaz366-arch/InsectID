import { Download, Loader2 } from 'lucide-react'

export default function PdfDownloadButton({
  onGenerate,
  isGenerating = false,
  label = 'Download Hospital PDF',
  className = '',
  size = 'md'
}) {
  return (
    <button
      type="button"
      onClick={onGenerate}
      disabled={isGenerating}
      className={`inline-flex items-center justify-center gap-2 rounded-xl font-bold bg-card hover:bg-surface-soft border border-surface-divider/80 dark:border-white/10 text-main transition-all duration-150 active:translate-y-[1px] disabled:opacity-50 disabled:cursor-not-allowed shadow-[0_1px_2px_rgba(0,0,0,0.05),inset_0_1px_0_rgba(255,255,255,0.9)] dark:shadow-[0_1px_3px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,0.08)] min-h-[44px] cursor-pointer select-none ${
        size === 'lg' ? 'px-5 py-3 text-sm' : 'px-4 py-2 text-xs sm:text-sm'
      } ${className}`}
      aria-label={label}
    >
      {isGenerating ? (
        <>
          <Loader2 size={15} className="animate-spin text-primary-400 shrink-0" aria-hidden="true" />
          <span>Generating PDF...</span>
        </>
      ) : (
        <>
          <Download size={15} className="text-primary-400 shrink-0" aria-hidden="true" />
          <span>{label}</span>
        </>
      )}
    </button>
  )
}
