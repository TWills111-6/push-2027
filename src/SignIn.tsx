import { useState, type FormEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { readSyncCheckpoint } from './storage.ts'

/** Signs in to an account, or creates one. */
export function SignInForm({ cloud }: { cloud: SupabaseClient }) {
  const [notice, setNotice] = useState('')
  const [working, setWorking] = useState(false)
  async function authenticate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (working) return
    const values = new FormData(event.currentTarget)
    const email = String(values.get('email')).trim()
    const password = String(values.get('password'))
    const action = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value')
    if (!navigator.onLine) { setNotice('You’re offline. Connect to the internet to sign in.'); return }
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
  return <form className="setting-fields" onSubmit={authenticate}>
    <label>Email<input name="email" type="email" autoComplete="email" required /></label>
    <label>Password<input name="password" type="password" autoComplete="current-password" minLength={8} required /></label>
    <div className="report-actions"><button className="training-button training-button-primary" disabled={working} value="signin">{working ? 'One moment…' : 'Sign in'}</button>
      <button className="training-button" disabled={working} value="create">Create account</button></div>
    <p role="status">{notice}</p>
  </form>
}

/** Stands in front of the app until someone signs in. */
export function SignInGate({ cloud, message }: { cloud?: SupabaseClient; message: string }) {
  return <main className="sign-in-gate">
    <section className="panel setting-fields" aria-labelledby="sign-in-title">
      <p className="brand">PUSH <small>2027</small></p>
      <h1 id="sign-in-title">Sign in to start</h1>
      <p>Your push-ups follow your account on every device. Anything already logged in this browser is added to it.</p>
      {cloud ? <SignInForm cloud={cloud} /> : message
        ? <p role="alert">Sign-in could not load. Check your internet. <button onClick={() => location.reload()}>Reload</button></p>
        : <p role="status">Loading sign-in…</p>}
    </section>
  </main>
}
