/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        ui: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        head: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        urdu: ['"Noto Nastaliq Urdu"', 'serif'],
        mono: ['"JetBrains Mono"', 'monospace'],
      },
      fontSize: {
        'xs':   ['12px', { lineHeight: '16px', fontWeight: '500' }],
        'sm':   ['14px', { lineHeight: '20px', fontWeight: '400' }],
        'base': ['16px', { lineHeight: '24px', fontWeight: '400' }],
        'lg':   ['18px', { lineHeight: '28px', fontWeight: '500' }],
        'xl':   ['20px', { lineHeight: '28px', fontWeight: '600' }],
        '2xl':  ['24px', { lineHeight: '32px', fontWeight: '700' }],
        '3xl':  ['30px', { lineHeight: '36px', fontWeight: '700' }],
        '4xl':  ['36px', { lineHeight: '40px', fontWeight: '800' }],
      },
      colors: {
        // Master Design System — Brand Colors
        brand: {
          50:     'rgb(var(--color-brand-50) / <alpha-value>)',
          100:    'rgb(var(--color-brand-100) / <alpha-value>)',
          200:    'rgb(var(--color-brand-200) / <alpha-value>)',
          300:    'rgb(var(--color-brand-300) / <alpha-value>)',
          400:    'rgb(var(--color-brand-400) / <alpha-value>)',
          500:    'rgb(var(--color-brand-500) / <alpha-value>)',
          600:    'rgb(var(--color-brand-600) / <alpha-value>)',
          700:    'rgb(var(--color-brand-700) / <alpha-value>)',
          800:    'rgb(var(--color-brand-800) / <alpha-value>)',
          900:    'rgb(var(--color-brand-900) / <alpha-value>)',
          forest: '#1B4332', // Deep forest headers & sidebar
        },

        // Master Design System — Surfaces (nested and flat keys for @apply support)
        surface: {
          DEFAULT:  'rgb(var(--color-bg-surface) / <alpha-value>)',
          page:     'rgb(var(--color-bg-page) / <alpha-value>)',
          card:     'rgb(var(--color-bg-card) / <alpha-value>)',
          soft:     'rgb(var(--color-bg-soft) / <alpha-value>)',
          elevated: 'rgb(var(--color-bg-card) / <alpha-value>)',
          divider:  'rgb(var(--color-border-divider) / <alpha-value>)',
        },
        'surface-page':     'rgb(var(--color-bg-page) / <alpha-value>)',
        'surface-card':     'rgb(var(--color-bg-card) / <alpha-value>)',
        'surface-soft':     'rgb(var(--color-bg-soft) / <alpha-value>)',
        'surface-elevated': 'rgb(var(--color-bg-card) / <alpha-value>)',
        'surface-divider':  'rgb(var(--color-border-divider) / <alpha-value>)',

        // Master Design System — Typography (Ink)
        ink: {
          primary:   'rgb(var(--color-text-primary) / <alpha-value>)',
          secondary: 'rgb(var(--color-text-secondary) / <alpha-value>)',
          muted:     'rgb(var(--color-text-muted) / <alpha-value>)',
        },
        'ink-primary':   'rgb(var(--color-text-primary) / <alpha-value>)',
        'ink-secondary': 'rgb(var(--color-text-secondary) / <alpha-value>)',
        'ink-muted':     'rgb(var(--color-text-muted) / <alpha-value>)',

        // Master Design System — Medical Danger Scale (Fixed & Semantic)
        danger: {
          critical: '#DC2626', // red-600: life-threatening
          high:     '#EA580C', // orange-600: serious clinical risk
          medium:   '#CA8A04', // amber-600: caution / moderate
          vector:   '#EC4899', // pink-500: disease vector
          property: '#A855F7', // purple-500: structural damage
          safe:     '#10B981', // emerald-500: harmless / pollinator
        },
        'danger-critical': '#DC2626',
        'danger-high':     '#EA580C',
        'danger-medium':   '#CA8A04',
        'danger-vector':   '#EC4899',
        'danger-property': '#A855F7',
        'danger-safe':     '#10B981',

        // Backward-Compatibility Aliases
        deep:    'rgb(var(--color-bg-page) / <alpha-value>)',
        card:    'rgb(var(--color-bg-card) / <alpha-value>)',
        main:    'rgb(var(--color-text-primary) / <alpha-value>)',
        muted:   'rgb(var(--color-text-muted) / <alpha-value>)',
        divider: 'rgb(var(--color-border-divider) / <alpha-value>)',
        primary: {
          50:     '#ECFDF5',
          300:    'rgb(var(--color-primary-300) / <alpha-value>)',
          400:    'rgb(var(--color-primary-400) / <alpha-value>)',
          500:    'rgb(var(--color-primary-500) / <alpha-value>)',
          600:    'rgb(var(--color-primary-600) / <alpha-value>)',
          700:    'rgb(var(--color-primary-700) / <alpha-value>)',
          forest: '#1B4332',
        },
      },
      borderRadius: {
        'button': '8px',
        'input':  '8px',
        'card':   '16px',
        'modal':  '20px',
        'chip':   '9999px',
        'pill':   '9999px',
      },
      boxShadow: {
        'soft':          '0 1px 2px rgba(0,0,0,0.04)',
        'card':          '0 4px 12px rgba(0,0,0,0.05)',
        'lifted':        '0 12px 24px rgba(0,0,0,0.08)',
        'glow-safe':     '0 8px 24px rgba(16,185,129,0.20)',
        'glow-critical': '0 8px 24px rgba(220,38,38,0.20)',
        'glow-brand':    '0 4px 14px rgba(5,150,105,0.25)',
        // Tactile Neo-Skeuomorphic Master Shadows
        'tactile-card':         '0 1px 2px rgba(0,0,0,0.04), 0 4px 12px -2px rgba(0,0,0,0.07), inset 0 1px 0 rgba(255,255,255,0.85)',
        'tactile-card-dark':    '0 1px 2px rgba(0,0,0,0.4), 0 6px 18px -2px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.09)',
        'tactile-raised':       '0 2px 4px rgba(0,0,0,0.04), 0 10px 24px -3px rgba(0,0,0,0.09), inset 0 1px 0 rgba(255,255,255,0.9)',
        'tactile-btn':          '0 2px 0 rgba(0,0,0,0.18), 0 3px 6px rgba(0,0,0,0.08), inset 0 1px 0 rgba(255,255,255,0.3)',
        'tactile-btn-pressed':  'inset 0 2px 4px rgba(0,0,0,0.22), 0 1px 0 rgba(255,255,255,0.1)',
        'tactile-inset':        'inset 0 2px 4px rgba(0,0,0,0.07), inset 0 0 0 1px rgba(0,0,0,0.03)',
        'tactile-inset-dark':   'inset 0 2px 5px rgba(0,0,0,0.5), inset 0 0 0 1px rgba(255,255,255,0.05)',
        'tactile-dock':         '0 10px 30px -5px rgba(0,0,0,0.15), 0 2px 6px rgba(0,0,0,0.06), inset 0 1px 0 rgba(255,255,255,0.7)',
        'tactile-dock-dark':    '0 12px 36px -4px rgba(0,0,0,0.6), 0 2px 8px rgba(0,0,0,0.4), inset 0 1px 0 rgba(255,255,255,0.12)',
        'tactile-badge':        '0 1px 3px rgba(0,0,0,0.08), inset 0 1px 0 rgba(255,255,255,0.5)',
      },
      keyframes: {
        dotPulse: {
          '0%, 100%': { opacity: '1', transform: 'scale(1)' },
          '50%':      { opacity: '0.5', transform: 'scale(1.5)' },
        },
        emergencyPulse: {
          '0%, 100%': { boxShadow: '0 0 0 0 rgba(220,38,38,0)' },
          '50%':      { boxShadow: '0 0 16px 4px rgba(220,38,38,0.35)' },
        },
        slideUp: {
          from: { opacity: '0', transform: 'translateY(14px)' },
          to:   { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        'dot':       'dotPulse 2s infinite',
        'emergency': 'emergencyPulse 2s infinite',
        'slide-up':  'slideUp 0.3s ease',
      },
    },
  },
  plugins: [],
}
