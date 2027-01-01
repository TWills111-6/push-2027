import { useRef, useState, type FormEvent } from 'react'
import { exportCsv, exportJson, parseBackup } from './backup.ts'
import { ScreenHeading } from './Presentation.tsx'
import type { ScreenProps } from './shared.tsx'
import { requestPersistence } from './storage.ts'
import { SyncSettings } from './SyncSettings.tsx'
import type { Data, Settings } from './types.ts'
import type { useCloudSync } from './useCloudSync.ts'

export function SettingsScreen({ data, today, save, sync }: ScreenProps & { sync: ReturnType<typeof useCloudSync> }) {
  const [presets, setPresets] = useState(data.settings.presets.join(', '))
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  async function setting(change: Partial<Settings>) {
    if (await save(previous => ({...previous, settings: {...previous.settings, ...change}}))) setNotice('Settings saved.')
  }
  async function savePresets(event: FormEvent) {
    event.preventDefault()
    const numbers = presets.split(',').map(part => Number(part.trim()))
    if (numbers.length > 8 || numbers.some(number => !Number.isInteger(number) || number <= 0 || number > 10000) || new Set(numbers).size !== numbers.length) {
      setError('Enter up to eight different whole numbers between 1 and 10,000.')
      return
    }
    setError('')
    await setting({ presets: numbers })
  }
  return <div className="report-page">
    <ScreenHeading title="Settings" />
    <div className="report-workspace">
      <section className="panel setting-fields">
        <h2>App</h2>
        <label>Appearance<select value={data.settings.theme} onChange={event => void setting({ theme: event.target.value as Settings['theme'] })}>
          <option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option>
        </select></label>
        <label>Backup reminder<select value={data.settings.backupDays} onChange={event => void setting({ backupDays: Number(event.target.value) })}>
          {[0, 7, 14, 30, 60].map(days => <option key={days} value={days}>{days ? 'Every ' + days + ' days' : 'Off'}</option>)}
          {![0, 7, 14, 30, 60].includes(data.settings.backupDays) && <option value={data.settings.backupDays}>Every {data.settings.backupDays} days</option>}
        </select></label>
      </section>
      <section className="panel setting-fields">
        <h2>One-tap amounts</h2>
        <form className="setting-fields" onSubmit={savePresets}><label>Amounts on the log sheet (comma separated)
          <input value={presets} onChange={event => setPresets(event.target.value)} required /></label>
          {error && <p className="report-error" role="alert">{error}</p>}
          <button className="training-button training-button-primary">Save presets</button>
        </form>
      </section>
      <SyncSettings state={sync} />
    </div>
    {notice && <p className="training-notice is-success" role="status">{notice}</p>}
    <Backup data={data} today={today} save={save} />
  </div>
}

function download(contents: string, type: string, name: string) {
  const url = URL.createObjectURL(new Blob([contents], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
}
function Backup({ data, today, save }: Pick<ScreenProps, 'data' | 'today' | 'save'>) {
  const [candidate, setCandidate] = useState<Data>()
  const selection = useRef(0)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  async function json() {
    download(exportJson(data), 'application/json', 'push-2027-' + today + '.json')
    if (await save(previous => ({...previous, lastBackup: new Date().toISOString()}))) setNotice('JSON backup download started.')
  }
  async function selectFile(file?: File) {
    setCandidate(undefined)
    setError('')
    const request = ++selection.current
    if (!file) return
    try {
      if (file.size > 25_000_000) throw new Error('Choose a JSON backup smaller than 25 MB.')
      const validated = parseBackup(await file.text())
      if (selection.current === request) setCandidate(validated)
    } catch (reason) {
      if (selection.current === request) setError(reason instanceof Error ? reason.message : String(reason))
    }
  }
  async function restore() {
    if (!candidate || busy) return
    setBusy(true)
    if (await save(() => candidate)) {
      setCandidate(undefined)
      setNotice('Backup restored.')
    }
    setBusy(false)
  }
  return <section className="backups" id="backup" aria-labelledby="backup-title">
    <h2 id="backup-title">Backups</h2>
    <div className="report-workspace">
      <section className="panel">
        <h3>Save a copy</h3>
        <p>Save the full JSON backup outside this browser. Use CSV to review individual sets in a spreadsheet.</p>
        <p className="backup-last">Last backup download <strong>{data.lastBackup ? new Date(data.lastBackup).toLocaleDateString() : 'None yet'}</strong></p>
        <div className="report-actions">
          <button className="training-button training-button-primary" onClick={() => void json()}>Download JSON backup</button>
          <button onClick={() => download(exportCsv(data), 'text/csv;charset=utf-8', 'push-2027-sets.csv')}>Download sets CSV</button>
        </div>
      </section>
      <section className="panel"><h3>Restore a copy</h3>
        <p>Choose a PUSH 2027 backup file. Review what will be replaced before restoring.</p>
        <label className="backup-file">Backup file <input type="file" accept=".json,application/json" disabled={busy} onChange={event => {
          const file = event.target.files?.[0]
          event.target.value = ''
          void selectFile(file)
        }}/></label>
        {error && <p className="report-error" role="alert">{error}</p>}
        {candidate && <div className="notice restore-warning">
          <p>This replaces all local records, settings and plans. The backup contains {candidate.sets.length} sets. Export the current data first if you want to keep it.</p>
          <div className="report-actions"><button disabled={busy} onClick={() => void restore()}>Confirm replace and restore</button>
            <button disabled={busy} onClick={() => setCandidate(undefined)}>Cancel restore</button></div>
        </div>}
      </section>
      <section className="panel">
        <h3>Browser storage</h3><p>Ask the browser to keep your local training data when it frees up space.</p>
        <button onClick={() => void requestPersistence().then(granted => setNotice(granted ? 'Browser storage persistence granted.' :
          'Browser storage persistence is unavailable. Keep a JSON backup.')).catch(() => setNotice('Could not request storage persistence.'))}>Request persistent storage</button>
      </section>
    </div>
    {notice && <p className="training-notice is-success" role="status">{notice}</p>}
  </section>
}
