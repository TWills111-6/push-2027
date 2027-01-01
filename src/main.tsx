import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { Today, Logger, Calendar, Goal, Planner, QuickLog } from './Training.tsx'
import { dateKeys, isChallengeDate, todayKey } from './dates.ts'
import { readData, subscribeData, updateData } from './storage.ts'
import { Analytics, Achievements, SettingsScreen, Backup } from './Reports.tsx'
import type { Data } from './types.ts'
import { SyncSettings, useCloudSync } from './SyncSettings.tsx'
import { Icon } from './Presentation.tsx'
import './styles.css'
import './reference.css'

const screens = { today: Today, log: Logger, calendar: Calendar, goal: Goal, planner: Planner,
  analytics: Analytics, achievements: Achievements, settings: SettingsScreen, backup: Backup }
type Page = keyof typeof screens
const navigation: [Page, string][] = [
  ['today','Today'], ['log','Log sets'], ['calendar','Calendar'], ['goal','Annual goal'],
  ['planner','Planner'], ['analytics','Analytics'], ['achievements','Achievements'],
  ['settings','Settings'], ['backup','Backups']
]
function getPage(): Page {
  const hash = location.hash.slice(1)
  return Object.hasOwn(screens, hash) ? hash as Page : 'today'
}
function focusPage() {
  window.requestAnimationFrame(() => {
    document.getElementById('main')?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  })
}
function initialDate() {
  const dates = dateKeys()
  return dates.includes(todayKey()) ? todayKey() : todayKey() < dates[0] ? dates[0] : dates[dates.length - 1]
}

export interface ScreenProps {
  data: Data
  today: string
  selected: string
  select: (date: string) => void
  save: (change: (data: Data) => Data) => Promise<boolean>
  navigate: (page: string) => void
  openQuickLog: () => void
}

interface InstallPrompt extends Event {
  prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }>
}
function InstallControl() {
  const [install, setInstall] = useState<InstallPrompt>()
  useEffect(() => {
    const capture = (event: Event) => { event.preventDefault(); setInstall(event as InstallPrompt) }
    const installed = () => setInstall(undefined)
    window.addEventListener('beforeinstallprompt', capture)
    window.addEventListener('appinstalled', installed)
    return () => {
      window.removeEventListener('beforeinstallprompt', capture)
      window.removeEventListener('appinstalled', installed)
    }
  }, [])
  return install && <button onClick={() => { setInstall(undefined); void install.prompt().catch(() => {}) }}>Install app</button>
}

function App() {
  const cloudSync = useCloudSync()
  const [page, setPage] = useState(getPage)
  const [today, setToday] = useState(todayKey)
  const observedToday = useRef(today)
  const [selected, select] = useState(initialDate)
  const [data, setData] = useState<Data>()
  const [error, setError] = useState('')
  const [offlineReady, setOfflineReady] = useState(false)
  const [showQuickLog, setShowQuickLog] = useState(false)
  const quickLog = useRef<HTMLDialogElement>(null)
  const [moreOpen, setMoreOpen] = useState(false)
  const navigationRef = useRef<HTMLElement>(null)
  const moreButton = useRef<HTMLButtonElement>(null)
  function openQuickLog() {
    setShowQuickLog(true)
    quickLog.current?.showModal()
  }
  function accept(next: Data) {
    setData(previous => !previous || next.revision >= previous.revision ? next : previous)
  }
  function refresh() {
    void readData().then(accept).catch(reason => setError(String(reason)))
  }
  useEffect(() => {
    refresh()
    const unsubscribe = subscribeData(refresh)
    const updateDay = () => {
      const yesterday = observedToday.current
      const next = todayKey()
      if (next === yesterday) return
      observedToday.current = next
      setToday(next)
      if (isChallengeDate(next)) select(date => date === yesterday ? next : date)
    }
    const route = () => { setPage(getPage()); setMoreOpen(false); focusPage() }
    const interval = window.setInterval(updateDay, 30_000)
    window.addEventListener('hashchange', route)
    window.addEventListener('focus', updateDay)
    if (import.meta.env.PROD && 'serviceWorker' in navigator) {
      const base = new URL(import.meta.env.BASE_URL, document.baseURI)
      void navigator.serviceWorker.register(new URL('sw.js', base))
        .then(() => navigator.serviceWorker.ready)
        .then(() => setOfflineReady(true))
        .catch(reason => console.warn('Offline setup failed', reason))
    }
    return () => {
      unsubscribe()
      window.clearInterval(interval)
      window.removeEventListener('hashchange', route)
      window.removeEventListener('focus', updateDay)
    }
  }, [])
  useEffect(() => {
    document.documentElement.dataset.theme = data?.settings.theme ?? 'system'
  }, [data?.settings.theme])
  useEffect(() => {
    if (!moreOpen) return
    const outside = (event: Event) => { if (!navigationRef.current?.contains(event.target as Node)) setMoreOpen(false) }
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setMoreOpen(false)
      moreButton.current?.focus()
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [moreOpen])
  async function save(change: (previous: Data) => Data) {
    setError('')
    try {
      accept(await updateData(change))
      return true
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
      return false
    }
  }
  const lastBackupTime = data?.lastBackup ? Date.parse(data.lastBackup) : 0
  const backupDue = data && data.sets.length > 0 && data.settings.backupDays > 0 &&
    Date.now() - lastBackupTime >= data.settings.backupDays * 86_400_000
  const Screen = screens[page]
  const primary = ['today', 'calendar', 'planner', 'analytics']
  const shortLabels: Partial<Record<Page, string>> = { calendar: 'History', planner: 'Plan', analytics: 'Stats' }
  const navLink = ([route, label]: [Page, string]) => <a key={route} href={'#' + route}
    aria-label={label} aria-current={page === route ? 'page' : undefined}><Icon name={route} /><span>{shortLabels[route] ?? label}</span></a>
  function followRoute(event: MouseEvent<HTMLElement>) {
    const link = (event.target as Element).closest('a')
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    setMoreOpen(false)
    if (link.hash === location.hash) focusPage()
  }
  return <>
    <a className="skip" href="#main" onClick={event => { event.preventDefault(); document.getElementById('main')?.focus() }}>Skip to content</a>
    <header className="site-header"><div className="header-inner">
      <a className="brand" href="#today" onClick={followRoute} aria-label="PUSH 2027">
        <span>PUSH <small>2027</small></span>
      </a><InstallControl />
    </div></header>
    <nav className="app-navigation" ref={navigationRef} aria-label="Main navigation" onClick={followRoute}>
      <div className="nav-primary">
        {navigation.filter(([route]) => primary.includes(route)).map(navLink)}
        <button type="button" className="dock-add" aria-label="Open quick log" onClick={openQuickLog} disabled={!data}><Icon name="plus" /><span>Quick log</span></button>
      </div>
      <button type="button" className="nav-more" ref={moreButton} data-current={!primary.includes(page)} aria-expanded={moreOpen} aria-controls="other-tools" onClick={() => setMoreOpen(open => !open)}><Icon name="more" /><span>More</span></button>
      <div className="nav-secondary" id="other-tools" hidden={!moreOpen}>
        {navigation.filter(([route]) => !primary.includes(route)).map(navLink)}
      </div>
    </nav>
    <main id="main" tabIndex={-1}>
      <div className="interface-ribbon" aria-hidden="true" />
      {error && <div className="notice" role="alert">{error} <button onClick={() => { setError(''); refresh() }}>Retry reading data</button></div>}
      {data ? <Screen data={data} today={today} selected={selected} select={select} save={save} openQuickLog={openQuickLog}
        navigate={route => { if (Object.hasOwn(screens, route)) location.hash = route }} /> :
        !error && <p role="status">Opening local data…</p>}
      {page === 'settings' && <SyncSettings state={cloudSync} />}
      {backupDue && page === 'today' && <p className="notice"><a href="#backup">Download a JSON backup</a> to keep a recovery copy of your progress.</p>}
    </main>
    <dialog className="quick-log-sheet" ref={quickLog} onCancel={event => { if (quickLog.current?.querySelector('button[type="submit"]:disabled')) event.preventDefault() }} aria-labelledby="quick-log-title" onClose={() => setShowQuickLog(false)}>
      {showQuickLog && data && <QuickLog data={data} day={selected} today={today} save={save}
        close={() => quickLog.current?.close()} openFull={() => { quickLog.current?.close(); location.hash = (isChallengeDate(selected) && selected <= today) ? 'log' : 'planner' }} />}
    </dialog>
    <footer><span className="local-dot" aria-hidden="true" />{offlineReady ? 'Available offline on this device' : 'Data stays in this browser'}</footer>
  </>
}

const root = document.getElementById('root')
if (root) createRoot(root).render(<App />)
