import { motion } from 'framer-motion'
import { Link } from 'react-router-dom'
import {
  Camera, CheckCircle2, ShieldAlert, Search, MapPin,
  AlertTriangle, Sparkles, ArrowRight, HeartPulse, Eye
} from 'lucide-react'

const fade = (delay = 0) => ({
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.35, delay },
})

const STEPS = [
  {
    step: 'Step 01',
    icon: Camera,
    title: 'Photo Clarity Check',
    description:
      'Before matching, InsectID checks that your uploaded image is sharp enough and clearly frames the insect so blurry photos do not produce misleading names.',
    tip: 'Use bright, steady lighting and keep the whole insect in frame.',
    accent: 'text-cyan-700 dark:text-cyan-400 bg-cyan-500/10 border-cyan-500/20',
  },
  {
    step: 'Step 02',
    icon: Search,
    title: 'Visual Species Comparison',
    description:
      'The insect crop is compared against curated visual reference specimens covering local and medically important insects, spiders, and pollinators.',
    tip: 'If two closely related species look alike, InsectID alerts you so you can compare traits.',
    accent: 'text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
  },
  {
    step: 'Step 03',
    icon: HeartPulse,
    title: 'Safety & Regional Guidance',
    description:
      'Matched species load verified risk ratings, first-aid steps, prevention toolkits, and emergency contact details tailored to your selected region.',
    tip: 'Always seek medical care promptly for bites, stings, or allergic reactions.',
    accent: 'text-amber-700 dark:text-amber-400 bg-amber-500/10 border-amber-500/20',
  },
]

const CONFIDENCE_GUIDE = [
  {
    tier: 'Strong Match',
    badgeClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/25',
    meaning: 'Clear visual agreement with reference photos of this species.',
    action: 'Review the safety profile and compare distinguishing markings.',
  },
  {
    tier: 'Likely Match',
    badgeClass: 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-400 border-cyan-500/25',
    meaning: 'Reasonable match, though lighting or angle may obscure fine details.',
    action: 'Inspect visual traits carefully or upload a clearer photo to confirm.',
  },
  {
    tier: 'Close Candidates Found',
    badgeClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/25',
    meaning: 'Two similar-looking species scored very closely in this photo.',
    action: 'Compare both candidates side by side before taking action.',
  },
  {
    tier: 'No Confident Match',
    badgeClass: 'bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-500/25',
    meaning: 'Photo quality or unfamiliar features prevented a reliable match.',
    action: 'Avoid guessing. Retake in better light or ask a professional.',
  },
]

export default function TechnologyPage() {
  return (
    <div className="max-w-5xl mx-auto space-y-8 pb-16 px-1 sm:px-2">
      {/* Header */}
      <motion.div {...fade(0)} className="border-b border-surface-divider dark:border-divider/10 pb-6">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary-400/10 border border-primary-400/20 text-primary-600 dark:text-primary-400 text-[10px] font-bold uppercase tracking-wider mb-3">
          <Sparkles size={13} /> Safety-First Identification
        </div>
        <h1 className="font-head font-extrabold text-2xl sm:text-3xl md:text-4xl text-main">
          How InsectID Works
        </h1>
        <p className="text-muted text-sm mt-2 max-w-2xl leading-relaxed">
          Learn how photo screening turns a field picture into species information, confidence warnings, and regional safety guidance.
        </p>
      </motion.div>

      {/* 3-Step Screening Flow */}
      <motion.section {...fade(0.05)} className="space-y-4">
        <h2 className="font-head font-bold text-lg sm:text-xl text-main flex items-center gap-2">
          <Eye size={20} className="text-primary-500" /> Three-Step Screening Process
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {STEPS.map((item) => {
            const Icon = item.icon
            return (
              <div
                key={item.step}
                className="dash-card p-5 border border-surface-divider dark:border-divider/15 rounded-2xl flex flex-col justify-between space-y-4"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-muted">
                      {item.step}
                    </span>
                    <span className={`w-9 h-9 rounded-xl border flex items-center justify-center ${item.accent}`}>
                      <Icon size={18} />
                    </span>
                  </div>
                  <h3 className="font-head font-bold text-base text-main">{item.title}</h3>
                  <p className="text-xs text-muted leading-relaxed">{item.description}</p>
                </div>
                <div className="pt-3 border-t border-surface-divider dark:border-divider/10 text-[11px] font-medium text-main flex items-start gap-1.5">
                  <CheckCircle2 size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span>{item.tip}</span>
                </div>
              </div>
            )
          })}
        </div>
      </motion.section>

      {/* Reading Confidence & Safety Alerts */}
      <motion.section {...fade(0.1)} className="dash-card p-5 sm:p-6 border border-surface-divider dark:border-divider/15 rounded-2xl space-y-4">
        <div>
          <h2 className="font-head font-bold text-lg text-main flex items-center gap-2">
            <ShieldAlert size={20} className="text-amber-600 dark:text-amber-400" /> Understanding Result Confidence
          </h2>
          <p className="text-xs text-muted mt-1">
            High-risk species require stronger visual certainty before display, helping reduce false alarms or misidentifications.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {CONFIDENCE_GUIDE.map((row) => (
            <div
              key={row.tier}
              className="p-4 rounded-xl bg-surface/60 border border-surface-divider dark:border-divider/10 space-y-2"
            >
              <span className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${row.badgeClass}`}>
                {row.tier}
              </span>
              <p className="text-xs font-semibold text-main leading-relaxed">{row.meaning}</p>
              <p className="text-[11px] text-muted leading-relaxed">{row.action}</p>
            </div>
          ))}
        </div>
      </motion.section>

      {/* Regional Context & Disclaimer */}
      <motion.section {...fade(0.15)} className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="dash-card p-5 border border-surface-divider dark:border-divider/15 rounded-2xl space-y-2">
          <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-bold text-sm">
            <MapPin size={18} /> Why Location Matters
          </div>
          <p className="text-xs text-muted leading-relaxed">
            Enabling your location highlights insects native to your area, surfaces seasonal advisories, and displays nearby emergency services and hospital contacts.
          </p>
        </div>

        <div className="dash-card p-5 border border-amber-500/25 bg-amber-500/5 rounded-2xl space-y-2">
          <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400 font-bold text-sm">
            <AlertTriangle size={18} /> Important Medical Notice
          </div>
          <p className="text-xs text-muted leading-relaxed">
            InsectID is an educational identification and preparedness tool—it does not replace a doctor or emergency triage. For serious bites, stings, or breathing trouble, call emergency services immediately.
          </p>
        </div>
      </motion.section>

      {/* CTA */}
      <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
        <Link to="/identify" className="btn-primary text-xs sm:text-sm px-6 py-2.5 inline-flex items-center gap-2">
          Scan a Specimen Photo <ArrowRight size={14} />
        </Link>
        <Link to="/guide" className="btn-outline text-xs sm:text-sm px-5 py-2.5 inline-flex items-center gap-2">
          Read Photo Tips
        </Link>
      </div>
    </div>
  )
}
