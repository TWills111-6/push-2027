import { useState, type FormEvent } from 'react'
import { readSyncCheckpoint } from './storage.ts'
import { syncConfigured, type useCloudSync } from './useCloudSync.ts'

export function SyncSettings({ state }: { state: ReturnType<typeof useCloudSync> }) {
  const [notice, setNotice] = useState('')
  const [working, setWorking] = useState(false)
  const cloud = state.client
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
  return <section className="panel setting-fields" id="sync">
    <h2>Cross-device sync</h2>
    {!syncConfigured ? <p>Sync is available in the hosted build. Your workouts are saved on this device.</p>
      : !cloud ? <p role="status">{state.message || 'Loading sync…'}</p> : state.session ? <>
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
          void cloud.auth.signOut({ scope: 'local' }).then(({ error }) => setNotice(error ? error.message : 'Signed out. Local workouts are still here.'))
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
