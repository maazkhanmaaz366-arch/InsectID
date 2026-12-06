import { ShieldCheck } from 'lucide-react'

export default function TrustSignalBar({
  source = 'WHO Guidelines & National Institute of Health (NIH) Pakistan',
  lastUpdated = '2024 Clinical Revision',
  className = ''
}) {
  return (
    <div className={`flex flex-col sm:flex-row items-center justify-between gap-2.5 p-3 sm:p-3.5 rounded-xl bg-emerald-500/5 border border-emerald-500/15 text-xs text-muted ${className}`}>
      <div className="flex items-center gap-2 text-center sm:text-left">
        <ShieldCheck size={16} className="text-emerald-700 dark:text-emerald-500 shrink-0" aria-hidden="true" />
        <span>
          <strong className="text-emerald-700 dark:text-emerald-300 font-semibold">Clinical Verification:</strong> Protocols reviewed against {source}.
        </span>
      </div>

      <div className="flex items-center gap-2 shrink-0 text-[11px]">
        <span className="text-emerald-700  dark:text-emerald-400 font-medium">
          ✓ {lastUpdated}
        </span>
      </div>
    </div>
  )
}
