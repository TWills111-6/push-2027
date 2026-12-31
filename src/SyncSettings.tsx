import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { Session } from '@supabase/supabase-js'
import { cloud, syncAccount } from './cloudSync.ts'
import type { ConflictChoice } from './syncMerge.ts'
import { readSyncCheckpoint, subscribeData } from './storage.ts'

export function useCloudSync() {
  const [session, setSession] = useState<Session | null>(null)
  const [message, setMessage] = useState('')
  const [conflicts, setConflicts] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const running = useRef(false)
  const account = session?.user.id
  useEffect(() => {
    if (!cloud) return
    const { data } = cloud.auth.onAuthStateChange((_event, next) => setSession(next))
    return () => data.subscription.unsubscribe()
  }, [])
  async function sync(choice?: ConflictChoice) {
    if (!account || running.current || !navigator.onLine) return
    running.current = true
    setBusy(true)
    try {
      const result = await syncAccount(account, choice)
      setConflicts(result.conflicts)
      setMessage(result.conflicts.length ? 'Review conflicting changes before sync can continue.' : 'Synced at ' + new Date().toLocaleTimeString())
    } catch (error) {
      setMessage('Sync paused. ' + (error instanceof Error ? error.message : 'Try again.'))
    } finally {
      running.current = false
      setBusy(false)
    }
  }
  useEffect(() => {
    if (!account) return
    let timer = 0
    const queue = () => {
      if (running.current) return
      window.clearTimeout(timer)
      timer = window.setTimeout(() => void sync(), 800)
    }
    queue()
    const interval = window.setInterval(queue, 25_000)
    const unsubscribe = subscribeData(queue)
    window.addEventListener('online', queue)
    window.addEventListener('focus', queue)
    return () => {
      unsubscribe()
      window.clearTimeout(timer)
      window.clearInterval(interval)
      window.removeEventListener('online', queue)
      window.removeEventListener('focus', queue)
    }
  }, [account])
  return { session, message, conflicts, busy, sync }
}

export function SyncSettings({ state }: { state: ReturnType<typeof useCloudSync> }) {
  const [notice, setNotice] = useState('')
  const [working, setWorking] = useState(false)
  async function authenticate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!cloud || working) return
    const values = new FormData(event.currentTarget)
    const email = String(values.get('email')).trim()
    const password = String(values.get('password'))
    const action = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value')
    setWorking(true)
    setNotice('')
    try {
      const checkpoint = await readSyncCheckpoint()
      if (action === 'create' && checkpoint) throw new Error('This browser is already linked. Sign in with your original account.')
      const result = action === 'create'
        ? await cloud.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } })
        : await cloud.auth.signInWithPassword({ email, password })
      if (result.error) throw result.error
      if (!result.data.session) setNotice('Check your email to confirm your account, then sign in here.')
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Sign-in failed.')
    } finally {
      setWorking(false)
    }
  }
  return <section className="panel setting-fields">
    <h2>Cross-device sync</h2>
    {!cloud ? <p>Sync is available in the hosted build. Your workouts are saved on this device.</p> : state.session ? <>
      <p>Signed in as {state.session.user.email}. Leave this app open while changes sync.</p>
      <p role="status">{state.message}</p>
      {state.conflicts.length > 0 && <div className="notice">
        <p>Both devices changed {state.conflicts.join(', ')}. Choosing a version affects only those conflicts. Download a JSON backup first if you want to keep a copy.</p>
        <div className="report-actions"><button disabled={state.busy} onClick={() => void state.sync('local')}>Keep this device’s changes</button>
          <button disabled={state.busy} onClick={() => void state.sync('remote')}>Keep cloud changes</button></div>
      </div>}
      <div className="report-actions"><button disabled={state.busy} onClick={() => void state.sync()}>{state.busy ? 'Syncing…' : 'Sync now'}</button>
        <button disabled={state.busy || working} onClick={() => {
          setWorking(true)
          void cloud!.auth.signOut({ scope: 'local' }).then(({ error }) => setNotice(error ? error.message : 'Signed out. Local workouts are still here.'))
            .catch(() => setNotice('Sign-out failed. Try again.')).finally(() => setWorking(false))
        }}>Sign out</button></div>
    </> : <form className="setting-fields" onSubmit={authenticate}>
      <p>Use the same account on your PC, phone and tablet. Signing in syncs the workouts and plan stored in this browser to that account.</p>
      <label>Email<input name="email" type="email" autoComplete="email" required /></label>
      <label>Password<input name="password" type="password" autoComplete="current-password" minLength={8} required /></label>
      <div className="report-actions"><button disabled={working} value="signin">Sign in</button><button disabled={working} value="create">Create account</button></div>
    </form>}
    {notice && <p role="status">{notice}</p>}
  </section>
}
