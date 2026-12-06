import { motion } from 'framer-motion'
import { Link } from 'react-router-dom'
import {
  ArrowRight, Bug, Camera, Check, CheckCircle2, ChevronRight, CircleAlert,
  Clock3, Eye, FileQuestion, ImagePlus, Info, LockKeyhole, MapPin,
  ScanLine, Search, ShieldCheck, Sparkles, Upload, UserRound,
} from 'lucide-react'

const fadeIn = (delay = 0) => ({
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.35, delay },
})

const sections = [
  ['getting-started', 'Quick start'],
  ['photo-tips', 'Photo tips'],
  ['understanding-results', 'Your results'],
  ['history-privacy', 'History & privacy'],
  ['troubleshooting', 'Troubleshooting'],
]

const photoTips = [
  { icon: Sparkles, title: 'Use bright, even light', text: 'Move into natural light when possible. Avoid strong shadows, glare, and flash reflections.' },
  { icon: Eye, title: 'Keep the insect in focus', text: 'Tap the insect on your screen to focus. Hold still and take another photo if it looks blurry.' },
  { icon: ScanLine, title: 'Show the whole insect', text: 'Include the body, legs, wings, and antennae where possible. Leave a little space around it.' },
  { icon: ShieldCheck, title: 'Keep a safe distance', text: 'Never handle or approach an insect to get a closer picture, especially if you think it may be dangerous.' },
]

const resultCards = [
  { icon: Search, title: 'Identification', text: 'The name is the app’s best match for the photo. Similar species, poor focus, or an unusual angle can affect the result.' },
  { icon: CircleAlert, title: 'Risk information', text: 'Risk labels are general reference information. They cannot assess a bite, sting, allergic reaction, or your personal health.' },
  { icon: Info, title: 'What to do next', text: 'Open the result details to review available species and regional information. If you are unsure, ask a qualified professional.' },
]

export default function GuidePage() {
  return (
    <div className="mx-auto w-full max-w-6xl space-y-8 pb-16">
      <motion.header {...fadeIn()} className="relative overflow-hidden rounded-3xl border border-emerald-500/20 bg-card shadow-tactile-card dark:shadow-tactile-card-dark">
        <div className="absolute -right-20 -top-24 h-64 w-64 rounded-full bg-emerald-500/10 blur-3xl" aria-hidden="true" />
        <div className="relative grid gap-7 p-5 sm:p-8 lg:grid-cols-[1fr_auto] lg:items-center lg:p-10">
          <div className="max-w-2xl">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              <Sparkles size={13} aria-hidden="true" /> InsectID field guide
            </div>
            <h1 className="font-head text-3xl font-extrabold tracking-tight text-main sm:text-4xl">
              A clearer photo. <span className="text-emerald-700 dark:text-emerald-400">A better next step.</span>
            </h1>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted sm:text-base">
              Learn how to capture an insect, read an identification, and manage your saved scans. Keep this guide nearby whenever you use InsectID.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link to="/identify" className="btn-primary inline-flex items-center gap-2 px-5 py-3 text-sm font-bold shadow-glow-safe">
                <Camera size={16} aria-hidden="true" /> Identify an insect <ArrowRight size={15} aria-hidden="true" />
              </Link>
              <Link to="/common-insects" className="inline-flex items-center gap-2 rounded-xl border border-surface-divider bg-surface px-4 py-3 text-sm font-bold text-main transition hover:border-emerald-500/30 hover:text-emerald-700 dark:border-divider/15 dark:hover:text-emerald-400">
                <MapPin size={15} aria-hidden="true" /> Browse species
              </Link>
            </div>
          </div>

          <div className="hidden w-full max-w-xs lg:block" aria-label="InsectID process: photo, identification, and useful information">
            <div className="rounded-2xl border border-surface-divider bg-surface/80 p-4 dark:border-divider/10">
              <div className="mb-4 flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted">Your scan, step by step</span>
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"><Bug size={14} aria-hidden="true" /></span>
              </div>
              {[
                { icon: ImagePlus, label: 'Add a clear photo' },
                { icon: ScanLine, label: 'Review the match' },
                { icon: CheckCircle2, label: 'Explore next steps' },
              ].map((step, index) => (
                <div key={step.label} className="flex items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-500/15 bg-card text-emerald-700 shadow-soft dark:text-emerald-400">
                    <step.icon size={16} aria-hidden="true" />
                  </span>
                  <span className="flex-1 py-3 text-xs font-semibold text-main">{step.label}</span>
                  {index < 2 && <ChevronRight size={14} className="text-muted" aria-hidden="true" />}
                </div>
              ))}
              <div className="mt-2 rounded-xl border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-[10px] leading-relaxed text-muted">
                Identification is a helpful reference, not a medical diagnosis.
              </div>
            </div>
          </div>
        </div>
      </motion.header>

      <nav aria-label="Guide sections" className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
        {sections.map(([id, label], index) => (
          <a key={id} href={`#${id}`} className="inline-flex shrink-0 items-center gap-2 rounded-full border border-surface-divider bg-card px-3.5 py-2 text-xs font-bold text-muted shadow-soft transition hover:border-emerald-500/30 hover:text-emerald-700 dark:border-divider/10 dark:hover:text-emerald-400">
            <span className="text-[10px] text-emerald-700 dark:text-emerald-400">0{index + 1}</span>{label}
          </a>
        ))}
      </nav>

      <motion.section {...fadeIn(0.04)} id="getting-started" className="scroll-mt-24 space-y-4">
        <SectionHeading eyebrow="Start here" title="Three steps to use InsectID" icon={ScanLine} />
        <div className="grid gap-4 md:grid-cols-3">
          {[
            { number: '01', icon: Camera, title: 'Take or choose a photo', text: 'Use your camera or upload a photo already on your device. Follow the tips below for a clearer image.' },
            { number: '02', icon: ScanLine, title: 'Review the identification', text: 'Check the suggested insect name and any confidence or risk information shown with your result.' },
            { number: '03', icon: Search, title: 'Explore the details', text: 'Open the result for more available information, or browse common insects to compare species.' },
          ].map((step, index) => (
            <motion.article key={step.number} {...fadeIn(0.06 * index)} className="group rounded-2xl border border-surface-divider bg-card p-5 shadow-tactile-card transition hover:-translate-y-0.5 hover:border-emerald-500/25 dark:border-divider/10 dark:shadow-tactile-card-dark">
              <div className="mb-4 flex items-center justify-between">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-emerald-500/15 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"><step.icon size={20} aria-hidden="true" /></span>
                <span className="font-head text-sm font-extrabold tracking-widest text-muted/60">{step.number}</span>
              </div>
              <h3 className="font-head text-base font-bold text-main">{step.title}</h3>
              <p className="mt-2 text-xs leading-relaxed text-muted">{step.text}</p>
            </motion.article>
          ))}
        </div>
      </motion.section>

      <motion.section {...fadeIn(0.08)} id="photo-tips" className="scroll-mt-24 space-y-4">
        <SectionHeading eyebrow="Before you scan" title="Help the camera see the details" icon={Camera} />
        <div className="grid gap-3 sm:grid-cols-2">
          {photoTips.map((tip, index) => (
            <article key={tip.title} className="flex gap-3.5 rounded-2xl border border-surface-divider bg-card p-4 sm:p-5 dark:border-divider/10">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-500/10 text-primary-400"><tip.icon size={18} aria-hidden="true" /></span>
              <div>
                <h3 className="text-sm font-bold text-main"><span className="mr-1.5 text-[10px] font-black text-emerald-700 dark:text-emerald-400">0{index + 1}</span>{tip.title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-muted">{tip.text}</p>
              </div>
            </article>
          ))}
        </div>
        <div className="flex flex-col gap-3 rounded-2xl border border-amber-500/20 bg-amber-500/[0.06] p-4 sm:flex-row sm:items-center">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/10 text-amber-700 dark:text-amber-400"><ShieldCheck size={18} aria-hidden="true" /></span>
          <p className="text-xs leading-relaxed text-muted"><strong className="text-main">Safety comes first.</strong> Do not touch, trap, or move an insect to improve a photo. If it is not safe to take a picture, skip the scan.</p>
        </div>
      </motion.section>

      <motion.section {...fadeIn(0.12)} id="understanding-results" className="scroll-mt-24 space-y-4">
        <SectionHeading eyebrow="Read your result" title="Useful information, with limits" icon={Info} />
        <div className="grid gap-3 md:grid-cols-3">
          {resultCards.map(card => (
            <article key={card.title} className="rounded-2xl border border-surface-divider bg-card p-5 shadow-soft dark:border-divider/10">
              <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-primary-500/10 text-primary-400"><card.icon size={19} aria-hidden="true" /></span>
              <h3 className="font-head text-sm font-bold text-main">{card.title}</h3>
              <p className="mt-2 text-xs leading-relaxed text-muted">{card.text}</p>
            </article>
          ))}
        </div>
        <div className="rounded-2xl border border-rose-500/20 bg-rose-500/[0.05] p-4 sm:p-5">
          <div className="flex gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-500/10 text-rose-700 dark:text-rose-400"><ShieldCheck size={18} aria-hidden="true" /></span>
            <div>
              <h3 className="text-sm font-bold text-main">A safety note</h3>
              <p className="mt-1 text-xs leading-relaxed text-muted">InsectID provides general identification information; it does not diagnose or treat injuries. For a bite or sting, concerning symptoms, or uncertainty about what to do, contact a qualified healthcare professional or your local emergency service.</p>
            </div>
          </div>
        </div>
        <Link to="/technology" className="inline-flex items-center gap-1.5 text-xs font-bold text-primary-400 transition hover:text-primary-300">How identification works <ArrowRight size={13} aria-hidden="true" /></Link>
      </motion.section>

      <motion.section {...fadeIn(0.16)} id="history-privacy" className="scroll-mt-24 space-y-4">
        <SectionHeading eyebrow="Your saved scans" title="History and account basics" icon={Clock3} />
        <div className="grid gap-3 md:grid-cols-2">
          <article className="rounded-2xl border border-surface-divider bg-card p-5 dark:border-divider/10">
            <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"><UserRound size={19} aria-hidden="true" /></span>
            <h3 className="font-head text-sm font-bold text-main">Guest or signed in?</h3>
            <p className="mt-2 text-xs leading-relaxed text-muted">As a guest, history is saved in this browser. When signed in, scans are associated with your account. Guest scans can sync when you sign in.</p>
          </article>
          <article className="rounded-2xl border border-surface-divider bg-card p-5 dark:border-divider/10">
            <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-primary-500/10 text-primary-400"><LockKeyhole size={19} aria-hidden="true" /></span>
            <h3 className="font-head text-sm font-bold text-main">Manage saved history</h3>
            <p className="mt-2 text-xs leading-relaxed text-muted">Open Identification History to search or filter scans, view a saved result, delete one scan, or clear your history.</p>
            <Link to="/history" className="mt-4 inline-flex items-center gap-1 text-xs font-bold text-primary-400 hover:text-primary-300">Open history <ArrowRight size={13} aria-hidden="true" /></Link>
          </article>
        </div>
        <div className="flex items-start gap-3 rounded-2xl border border-surface-divider bg-surface/70 p-4 dark:border-divider/10">
          <Info size={16} className="mt-0.5 shrink-0 text-muted" aria-hidden="true" />
          <p className="text-[11px] leading-relaxed text-muted">Avoid uploading photos that contain private information or people. Only upload images you have permission to use.</p>
        </div>
      </motion.section>

      <motion.section {...fadeIn(0.2)} id="troubleshooting" className="scroll-mt-24 space-y-4">
        <SectionHeading eyebrow="Need a hand?" title="Quick troubleshooting" icon={FileQuestion} />
        <div className="divide-y divide-surface-divider overflow-hidden rounded-2xl border border-surface-divider bg-card dark:divide-divider/10 dark:border-divider/10">
          <GuideQuestion question="The photo is blurry or the insect is tiny. What can I do?">
            Retake it in brighter light, tap to focus, and move closer only if it is safe. You can also try a different photo that shows the insect’s full shape.
          </GuideQuestion>
          <GuideQuestion question="The result does not look right.">
            Treat it as uncertain. Try another clear angle, compare the result with the Common Insects directory, and avoid acting on a guess for health or safety decisions.
          </GuideQuestion>
          <GuideQuestion question="I cannot find a saved scan.">
            Check that you are using the same browser if you scanned as a guest, or the same account if you were signed in. Then use the search and filters on Identification History.
          </GuideQuestion>
        </div>
        <div className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-emerald-500/20 bg-emerald-500/[0.06] p-5 sm:flex-row sm:items-center">
          <div>
            <h3 className="font-head text-base font-bold text-main">Ready to explore?</h3>
            <p className="mt-1 text-xs text-muted">Start a scan or look through the regional species directory.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/identify" className="btn-primary inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold"><Upload size={14} aria-hidden="true" /> Start a scan</Link>
            <Link to="/common-insects" className="inline-flex items-center gap-1.5 rounded-xl border border-surface-divider bg-card px-4 py-2.5 text-xs font-bold text-main transition hover:border-emerald-500/30 dark:border-divider/15"><MapPin size={14} aria-hidden="true" /> Browse insects</Link>
          </div>
        </div>
      </motion.section>
    </div>
  )
}

function SectionHeading({ eyebrow, title, icon: Icon }) {
  return (
    <div className="flex items-end justify-between gap-3 border-b border-surface-divider pb-3 dark:border-divider/10">
      <div>
        <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-emerald-700 dark:text-emerald-400">{eyebrow}</p>
        <h2 className="mt-1 font-head text-xl font-extrabold text-main sm:text-2xl">{title}</h2>
      </div>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary-500/15 bg-primary-500/10 text-primary-400"><Icon size={19} aria-hidden="true" /></span>
    </div>
  )
}

function GuideQuestion({ question, children }) {
  return (
    <details className="group p-4 sm:p-5">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-bold text-main marker:hidden">
        <span className="flex items-start gap-2.5"><span className="mt-0.5 text-emerald-700 dark:text-emerald-400"><Check size={15} aria-hidden="true" /></span>{question}</span>
        <ChevronRight size={16} className="shrink-0 text-muted transition-transform group-open:rotate-90" aria-hidden="true" />
      </summary>
      <p className="ml-6 mt-3 max-w-3xl text-xs leading-relaxed text-muted">{children}</p>
    </details>
  )
}
