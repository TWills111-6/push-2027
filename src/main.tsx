import { Component, lazy, Suspense, useEffect, useRef, useState, type ComponentType, type CSSProperties, type MouseEvent, type PointerEvent, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { dateKeys, isChallengeDate, todayKey } from './dates.ts'
import { workload } from './energy.ts'
import { Confetti } from './Motion.tsx'
import { Icon } from './Presentation.tsx'
import { repsFor, type ScreenProps } from './shared.tsx'
import { SignInGate } from './SignIn.tsx'
import { readData, subscribeData, updateData } from './storage.ts'
import { QuickLog, Today } from './Today.tsx'
import { MILESTONES, type Data, type SetRecord } from './types.ts'
import { useCloudSync, type SyncStatus } from './useCloudSync.ts'
import './app.css'

// Today opens first. The other screens arrive in their own files once it is showing.
const loaders = { calendar: () => import('./History.tsx'), planner: () => import('./Plan.tsx'),
  analytics: () => import('./Stats.tsx'), settings: () => import('./Settings.tsx') }
const Calendar = lazy(() => loaders.calendar().then(module => ({ default: module.Calendar })))
const Planner = lazy(() => loaders.planner().then(module => ({ default: module.Planner })))
const Analytics = lazy(() => loaders.analytics().then(module => ({ default: module.Analytics })))
const Settings = lazy(() => loaders.settings().then(module => ({ default: module.SettingsScreen })))
const plainScreens: Partial<Record<Page, ComponentType<ScreenProps>>> = { calendar: Calendar, planner: Planner, analytics: Analytics }

type Page = 'today' | 'calendar' | 'planner' | 'analytics' | 'settings'
/** Route, accessible name, short label, and position in the phone dock, where quick log takes column 2. */
const navigation: [Page, string, string, number][] = [
  ['today', 'Today', 'Today', 0], ['calendar', 'Calendar', 'History', 1], ['planner', 'Planner', 'Plan', 3], ['analytics', 'Analytics', 'Stats', 4]]
// Links saved before these screens were merged still open the right place.
const moved: Record<string, Page> = { log: 'today', goal: 'planner', achievements: 'analytics', backup: 'settings', sync: 'settings' }
function getPage(): Page {
  const hash = location.hash.slice(1)
  return hash === 'settings' || navigation.some(([route]) => route === hash) ? hash as Page : Object.hasOwn(moved, hash) ? moved[hash] : 'today'
}
function focusPage() {
  window.requestAnimationFrame(() => {
    document.getElementById('main')?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
    const hash = location.hash.slice(1)
    if (hash !== 'backup' && hash !== 'sync') return
    let tries = 0
    const find = () => {
      const section = document.getElementById(hash)
      if (section) section.scrollIntoView({ block: 'start' })
      else if (tries++ < 60) window.requestAnimationFrame(find)
    }
    find()
  })
}
function initialDate() {
  const dates = dateKeys()
  return dates.includes(todayKey()) ? todayKey() : todayKey() < dates[0] ? dates[0] : dates[dates.length - 1]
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

/** A screen file can fail to arrive on a bad connection. Saved data is unaffected, so offer a reload. */
class ScreenBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    return this.state.failed ? <div className="notice" role="alert">This screen could not open. Your workouts are safe. <button onClick={() => location.reload()}>Reload</button></div> : this.props.children
  }
}

const syncLabels: Record<SyncStatus, string> = { off: 'Sync off', offline: 'Offline', waiting: 'Not synced yet', syncing: 'Syncing', synced: 'Synced', attention: 'Sync problem' }
interface Toast { id: string; text: string; record?: SetRecord; party?: 'target' | 'milestone'; medal?: readonly [string, number] }

function App() {
  const [page, setPage] = useState(getPage)
  /** Which way the next screen slides in: 1 from the right, -1 from the left, 0 on opening the app. */
  const [direction, setDirection] = useState(0)
  const shownPage = useRef(page)
  const [update, setUpdate] = useState<ServiceWorkerRegistration>()
  const [today, setToday] = useState(todayKey)
  const observedToday = useRef(today)
  const [selected, select] = useState(initialDate)
  const [data, setData] = useState<Data>()
  const cloudSync = useCloudSync(Boolean(data))
  const [error, setError] = useState('')
  const [offlineReady, setOfflineReady] = useState(false)
  const [sheet, setSheet] = useState(0)
  const quickLog = useRef<HTMLDialogElement>(null)
  const [toast, setToast] = useState<Toast>()
  function openQuickLog() {
    if (quickLog.current?.open) return
    setSheet(key => key + 1)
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
    const order: Page[] = ['today', 'calendar', 'planner', 'analytics', 'settings']
    const route = () => {
      const next = getPage()
      setDirection(Math.sign(order.indexOf(next) - order.indexOf(shownPage.current)))
      shownPage.current = next
      setPage(next)
      focusPage()
    }
    let registration: ServiceWorkerRegistration | undefined
    let checked = Date.now()
    const checkForUpdate = () => {
      if (!registration || Date.now() - checked < 30 * 60_000) return
      checked = Date.now()
      void registration.update().catch(() => {})
    }
    const interval = window.setInterval(updateDay, 30_000)
    window.addEventListener('hashchange', route)
    window.addEventListener('focus', updateDay)
    window.addEventListener('focus', checkForUpdate)
    if (import.meta.env.PROD && 'serviceWorker' in navigator) {
      const base = new URL(import.meta.env.BASE_URL, document.baseURI)
      void navigator.serviceWorker.register(new URL('sw.js', base))
        .then(found => {
          registration = found
          // Without a controller this is the first install, not an update.
          const offer = () => { if (found.waiting && navigator.serviceWorker.controller) setUpdate(found) }
          offer()
          found.addEventListener('updatefound', () => found.installing?.addEventListener('statechange', offer))
          return navigator.serviceWorker.ready
        })
        .then(() => setOfflineReady(true))
        .catch(reason => console.warn('Offline setup failed', reason))
    }
    return () => {
      unsubscribe()
      window.clearInterval(interval)
      window.removeEventListener('hashchange', route)
      window.removeEventListener('focus', updateDay)
      window.removeEventListener('focus', checkForUpdate)
    }
  }, [])
  const ready = Boolean(data)
  useEffect(() => {
    if (!ready) return
    const timer = window.setTimeout(() => { for (const load of Object.values(loaders)) void load().catch(() => {}) }, 400)
    return () => window.clearTimeout(timer)
  }, [ready])
  useEffect(() => {
    document.documentElement.dataset.theme = data?.settings.theme ?? 'system'
  }, [data?.settings.theme])
  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(undefined), toast.record ? 6000 : 2500)
    return () => window.clearTimeout(timer)
  }, [toast])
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
  async function logSet(record: SetRecord) {
    let before: Data | undefined
    const ok = await save(current => { before = current; return { ...current, sets: [...current.sets.filter(set => set.id !== record.id), record] } })
    if (!ok || !before) return ok
    const target = workload(before, record.date).suggested ?? 0
    const reps = repsFor(before, record.date)
    const annual = before.sets.reduce((sum, set) => sum + set.reps, 0)
    const milestone = MILESTONES.filter(([, goal]) => annual < goal && annual + record.reps >= goal).at(-1)
    const hit = target > 0 && reps < target && reps + record.reps >= target
    const amount = `${record.reps.toLocaleString()} ${record.reps === 1 ? 'rep' : 'reps'} logged`
    select(record.date)
    setToast({ id: record.id, record, medal: milestone, party: milestone ? 'milestone' : hit ? 'target' : undefined,
      text: milestone ? `${milestone[0]} reached! ${amount}` : hit ? `Target done! ${amount}` : amount })
    navigator.vibrate?.(milestone || hit ? [20, 50, 20, 50, 60] : 15)
    return true
  }
  function applyUpdate() {
    if (!update?.waiting) { location.reload(); return }
    navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true })
    update.waiting.postMessage('activate')
  }
  /** Pull the log sheet down by its top edge to close it. */
  function dragSheet(event: PointerEvent<HTMLDialogElement>) {
    const sheet = event.currentTarget, target = event.target as Element
    if (event.button || !target.closest('.sheet-grip') || target.closest('button') || window.innerWidth >= 700) return
    const start = event.clientY, began = event.timeStamp
    let distance = 0
    const move = (next: globalThis.PointerEvent) => {
      if (next.pointerId !== event.pointerId) return
      distance = Math.max(0, next.clientY - start)
      sheet.style.transition = 'none'
      sheet.style.translate = `0 ${distance}px`
    }
    const end = (next: globalThis.PointerEvent) => {
      if (next.pointerId !== event.pointerId) return
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      sheet.style.transition = ''
      void sheet.offsetHeight // Start the closing or returning movement from where the finger left it.
      sheet.style.translate = ''
      const flicked = distance > 30 && distance / Math.max(1, next.timeStamp - began) > .6
      if (next.type === 'pointerup' && (distance > 110 || flicked)) sheet.close()
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
  }
  async function undo(record: SetRecord) {
    if (await save(current => ({ ...current, sets: current.sets.filter(set => set.id !== record.id) }))) setToast({ id: 'undone-' + record.id, text: 'Set removed' })
    document.getElementById('main')?.focus({ preventScroll: true })
  }
  const lastBackupTime = data?.lastBackup ? Date.parse(data.lastBackup) : 0
  const backupDue = data && data.sets.length > 0 && data.settings.backupDays > 0 &&
    Date.now() - lastBackupTime >= data.settings.backupDays * 86_400_000
  const row = navigation.findIndex(([route]) => route === page)
  function followRoute(event: MouseEvent<HTMLElement>) {
    const link = (event.target as Element).closest('a')
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    if (link.hash === location.hash) focusPage()
  }
  const closeSheet = () => quickLog.current?.close()
  const navigate = (route: string) => { location.hash = route }
  const Plain = plainScreens[page]
  if (cloudSync.mustSignIn) return <SignInGate cloud={cloudSync.client} message={cloudSync.message || error} />
  return <>
    <a className="skip" href="#main" onClick={event => { event.preventDefault(); document.getElementById('main')?.focus() }}>Skip to content</a>
    <header className="site-header" onClick={followRoute}>
      <a className="brand" href="#today" aria-label="PUSH 2027">PUSH <small>2027</small></a>
      <InstallControl />
      {data && <a className={`sync-pill is-${cloudSync.status}`} href="#sync"><i aria-hidden="true" />{syncLabels[cloudSync.status]}</a>}
    </header>
    <nav className="app-navigation" aria-label="Main navigation" onClick={followRoute}>
      <div className="nav-primary" style={{ '--column': navigation[row]?.[3] ?? 0, '--row': Math.max(0, row) } as CSSProperties}>
        <i className="nav-pill" hidden={row < 0} aria-hidden="true" />
        {navigation.map(([route, name, label]) => <a key={route} href={'#' + route} aria-label={name} aria-current={page === route ? 'page' : undefined}><Icon name={route} /><span>{label}</span></a>)}
        <button type="button" className="dock-add" aria-label="Open quick log" onClick={openQuickLog} disabled={!data}><Icon name="plus" /><span>Quick log</span></button>
      </div>
      <a className="nav-settings" href="#settings" aria-label="Settings" aria-current={page === 'settings' ? 'page' : undefined}><Icon name="settings" /><span>Settings</span></a>
    </nav>
    <main id="main" tabIndex={-1}>
      {page === 'today' && <div className="interface-ribbon" aria-hidden="true" />}
      {error && <div className="notice" role="alert">{error} <button onClick={() => { setError(''); refresh() }}>Retry reading data</button></div>}
      {update && <div className="update-bar" role="status"><span>A new version is ready.</span><button type="button" className="training-button training-button-primary" onClick={applyUpdate}>Update</button></div>}
      {data ? <ScreenBoundary key={page}><Suspense fallback={<p role="status">Opening…</p>}><div className="screen" style={{ '--direction': direction } as CSSProperties}>{(() => {
        const props: ScreenProps = { data, today, selected, select, save, openQuickLog, navigate }
        return page === 'settings' ? <Settings {...props} sync={cloudSync} /> : Plain ? <Plain {...props} />
          : <Today {...props} burst={toast?.record && { id: toast.id, reps: toast.record.reps, date: toast.record.date }} />
      })()}</div></Suspense></ScreenBoundary> : !error && <p role="status">Opening local data…</p>}
      {backupDue && page === 'today' && <p className="notice"><a href="#backup">Download a backup</a> to keep a copy of your progress.</p>}
    </main>
    <dialog className="quick-log-sheet" ref={quickLog} aria-labelledby="quick-log-title" onPointerDown={dragSheet} onClick={event => { if (event.target === event.currentTarget) closeSheet() }}>
      {sheet > 0 && data && <div className="sheet-body"><QuickLog key={sheet} data={data} day={selected} today={today} log={logSet} close={closeSheet} openPlanner={() => { closeSheet(); navigate('planner') }} /></div>}
    </dialog>
    <div className="toast-region" role="status">{toast && <div className={`toast${toast.party ? ' is-party' : ''}`} key={toast.id}>
      {toast.party && <Icon name="achievements" />}<span>{toast.text}</span>{toast.record && <><button type="button" onClick={() => void undo(toast.record!)}>Undo</button><i aria-hidden="true" /></>}</div>}</div>
    {toast?.medal && <div className="medal" key={'medal-' + toast.id} aria-hidden="true"><span><Icon name="achievements" /></span><strong>{toast.medal[0]}</strong><small>{toast.medal[1].toLocaleString()} reps</small></div>}
    {toast?.party && <Confetti key={toast.id} big={toast.party === 'milestone'} />}
    <footer><span className="local-dot" aria-hidden="true" />{offlineReady ? 'Available offline on this device' : 'Data stays in this browser'}</footer>
  </>
}

const root = document.getElementById('root')
if (root) createRoot(root).render(<App />)
