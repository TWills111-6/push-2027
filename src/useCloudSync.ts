import { useEffect, useRef, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import type { ConflictChoice } from './syncMerge.ts'
import { subscribeData } from './storage.ts'

type Cloud = typeof import('./cloudSync.ts')
export type SyncStatus = 'off' | 'offline' | 'waiting' | 'syncing' | 'synced' | 'attention'
export const syncConfigured = Boolean(import.meta.env.VITE_PUSH_SUPABASE_URL && import.meta.env.VITE_PUSH_SUPABASE_KEY)

/** True when this browser holds a sign-in. Works offline and before the sync code loads, so nobody signed in is stopped at the door. */
function hasSavedSession() {
  if (!syncConfigured) return false
  const project = new URL(import.meta.env.VITE_PUSH_SUPABASE_URL).hostname.split('.')[0]
  try { return localStorage.getItem(`sb-${project}-auth-token`) !== null } catch { return false }
}

/** Loads the sync code once the first screen is ready, then keeps this browser and the account in step. */
export function useCloudSync(ready: boolean) {
  const [cloud, setCloud] = useState<Cloud>()
  const [session, setSession] = useState<Session | null>(null)
  const [known, setKnown] = useState(hasSavedSession)
  const [message, setMessage] = useState('')
  const [conflicts, setConflicts] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [online, setOnline] = useState(() => navigator.onLine)
  const [progress, setProgress] = useState<'waiting' | 'synced' | 'attention'>('waiting')
  const running = useRef(false)
  const account = session?.user.id
  useEffect(() => {
    if (!ready || !syncConfigured) return
    let active = true
    void import('./cloudSync.ts').then(module => { if (active) setCloud(module) })
      .catch(() => { if (active) { setProgress('attention'); setMessage('Sync could not load. Reopen the app while online.') } })
    return () => { active = false }
  }, [ready])
  useEffect(() => {
    if (!cloud?.cloud) return
    const { data } = cloud.cloud.auth.onAuthStateChange((_event, next) => { setSession(next); setKnown(Boolean(next) || hasSavedSession()) })
    return () => data.subscription.unsubscribe()
  }, [cloud])
  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update) }
  }, [])
  /** Resolves to true when something was saved here while the sync was running. */
  async function sync(choice?: ConflictChoice): Promise<boolean> {
    if (!cloud || !account || running.current || !navigator.onLine) return false
    running.current = true
    setBusy(true)
    try {
      const result = await cloud.syncAccount(account, choice)
      setConflicts(result.conflicts)
      setMessage(result.conflicts.length ? 'Review conflicting changes before sync can continue.' : 'Synced at ' + new Date().toLocaleTimeString())
      setProgress(result.conflicts.length ? 'attention' : result.pending ? 'waiting' : 'synced')
      return result.pending
    } catch (error) {
      setMessage('Sync paused. ' + (error instanceof Error ? error.message : 'Try again.'))
      setProgress('attention')
      return false
    } finally {
      running.current = false
      setBusy(false)
    }
  }
  useEffect(() => {
    if (!account) return
    let timer = 0
    const queue = (delay = 800) => {
      if (running.current) return
      window.clearTimeout(timer)
      timer = window.setTimeout(() => void sync().then(pending => { if (pending) queue(2000) }), delay)
    }
    const poll = () => queue()
    const changed = () => {
      if (running.current) return
      setProgress(current => current === 'synced' ? 'waiting' : current)
      queue()
    }
    setProgress('waiting')
    queue()
    const interval = window.setInterval(poll, 25_000)
    const unsubscribe = subscribeData(changed)
    window.addEventListener('online', poll)
    window.addEventListener('focus', poll)
    return () => {
      unsubscribe()
      window.clearTimeout(timer)
      window.clearInterval(interval)
      window.removeEventListener('online', poll)
      window.removeEventListener('focus', poll)
    }
  }, [account])
  // A routine check while everything is already synced does not flicker the label.
  const status: SyncStatus = !session ? progress === 'attention' ? 'attention' : 'off' : !online ? 'offline'
    : progress === 'waiting' && busy ? 'syncing' : progress
  return { client: cloud?.cloud, session, message, conflicts, busy, sync, status, mustSignIn: syncConfigured && !known }
}
