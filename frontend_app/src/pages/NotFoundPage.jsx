import { Link } from 'react-router-dom'
import { Compass, Home, Scan } from 'lucide-react'

export default function NotFoundPage() {
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-lg flex-col items-center justify-center px-4 text-center">
      <div className="w-full rounded-3xl border border-surface-divider dark:border-divider/15 bg-card p-6 sm:p-8 shadow-soft space-y-5">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-primary-500/10 text-primary-600 dark:text-primary-400 border border-primary-500/20">
          <Compass size={30} />
        </div>
        <div className="space-y-2">
          <p className="text-[11px] font-bold uppercase tracking-widest text-muted">404 — Page Not Found</p>
          <h1 className="font-head text-2xl font-extrabold text-main">We couldn’t find that page</h1>
          <p className="text-xs sm:text-sm leading-relaxed text-muted">
            The link may be outdated or misspelled. Head back to the home screen or start a new insect scan.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
          <Link to="/" className="btn-primary w-full sm:w-auto justify-center px-5 py-2.5 text-sm">
            <Home size={16} /> Back to Home
          </Link>
          <Link to="/identify" className="btn-outline w-full sm:w-auto justify-center px-5 py-2.5 text-sm">
            <Scan size={16} /> Identify Insect
          </Link>
        </div>
      </div>
    </div>
  )
}
