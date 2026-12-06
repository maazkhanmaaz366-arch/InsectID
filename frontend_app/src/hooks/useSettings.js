import { useEffect, useSyncExternalStore } from 'react'

const SETTINGS_KEY = 'insectid_settings'

const getInitialBgTheme = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches
  ? 'dark'
  : 'light'

const defaultSettings = { theme: 'emerald', bgTheme: getInitialBgTheme() }
const readSettings = () => {
  try {
    const saved = localStorage.getItem(SETTINGS_KEY)
    return saved ? { ...defaultSettings, ...JSON.parse(saved) } : defaultSettings
  } catch {
    return defaultSettings
  }
}

let currentSettings = readSettings()
const listeners = new Set()

const subscribe = (listener) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

const applySettings = (settings) => {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.classList.remove('theme-cyan', 'theme-emerald', 'theme-violet', 'theme-rose', 'theme-amber', 'theme-pink', 'theme-indigo')
  root.classList.add(`theme-${settings.theme}`)
  root.classList.remove('bg-theme-dark', 'dark')
  if (settings.bgTheme === 'dark') root.classList.add('bg-theme-dark', 'dark')
}

export function useSettings() {
  const settings = useSyncExternalStore(subscribe, () => currentSettings, () => defaultSettings)
  useEffect(() => {
    applySettings(settings)
  }, [settings])

  const updateSettings = (newSettings) => {
    currentSettings = { ...currentSettings, ...newSettings }
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(currentSettings))
    } catch {
      // The in-memory settings still apply when storage is unavailable.
    }
    applySettings(currentSettings)
    listeners.forEach(listener => listener())
  }

  return { settings, updateSettings }
}
