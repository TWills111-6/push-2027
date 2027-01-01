import { useState } from 'react'
import { SignInForm } from './SignIn.tsx'
import { syncConfigured, type useCloudSync } from './useCloudSync.ts'

export function SyncSettings({ state }: { state: ReturnType<typeof useCloudSync> }) {
  const [notice, setNotice] = useState('')
  const [working, setWorking] = useState(false)
  const cloud = state.client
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
    </> : <>
      <p>Use the same account on your PC, phone and tablet. Signing in syncs the workouts and plan stored in this browser to that account.</p>
      <SignInForm cloud={cloud} />
    </>}
    {notice && <p role="status">{notice}</p>}
  </section>
}
