import { useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react'
import { Icon, ScreenHeading } from './Presentation.tsx'
import { ENERGY, ENERGY_LEVELS, setEnergy, workload, type Energy, type Workload } from './energy.ts'
import type { Data, SetRecord } from './types.ts'

export interface ScreenProps {
  data: Data
  today: string
  selected: string
  select: (date: string) => void
  save: (change: (data: Data) => Data) => Promise<boolean>
  navigate: (page: string) => void
  openQuickLog: () => void
}
type Save = ScreenProps['save']

export const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
export const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const id = () => globalThis.crypto?.randomUUID?.() ?? `set-${Date.now()}-${Math.random().toString(36).slice(2)}`
export const numberOr = (value: string, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback
export const integerFormat = new Intl.NumberFormat()
export const fmt = (n: number) => integerFormat.format(Math.max(0, Math.round(n)))
export const dateLabel = (key: string, options: Intl.DateTimeFormatOptions = { weekday: 'long', month: 'long', day: 'numeric' }) => {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString(undefined, options)
}
export const recordsFor = (data: Data, day: string) => data.sets.filter(set => set.date === day).sort((a, b) => a.timestamp.localeCompare(b.timestamp))
export const repsFor = (data: Data, day: string) => recordsFor(data, day).reduce((sum, set) => sum + set.reps, 0)
export const currentTarget = (data: Data, day: string) => data.plan.find(item => item.date === day)?.target ?? 0
export const currentDay = (data: Data, day: string) => data.plan.find(item => item.date === day)

export function useQueuedSave(save: Save) {
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const run = (change: (data: Data) => Data) => {
    const next = queue.current.then(() => save(change), () => save(change))
    queue.current = next.catch(() => false)
    return next
  }
  return run
}

export function Page({ title, intro, children, actions }: { title: string; intro?: string; children: ReactNode; actions?: ReactNode }) {
  return <div className="training-page"><ScreenHeading title={title} intro={intro} actions={actions} />{children}</div>
}
export function Section({ title, detail, children, className = '' }: { title: string; detail?: string; children: ReactNode; className?: string }) {
  return <section className={`training-section ${className}`}><div className="training-section-head"><div><h2>{title}</h2>{detail && <p>{detail}</p>}</div></div>{children}</section>
}
export function Notice({ children, kind = 'info' }: { children: ReactNode; kind?: 'info' | 'success' | 'error' }) {
  return <p className={`training-notice is-${kind}`} role={kind === 'error' ? 'alert' : 'status'}>{children}</p>
}
export function Field({ label, help, children }: { label: string; help?: string; children: ReactNode }) {
  return <label className="training-field"><span>{label}</span>{children}{help && <small>{help}</small>}</label>
}

/** Two or more exclusive choices with a highlight that slides to the current one. */
export function Segmented<T extends string>({ label, options, value, onChange, small = false }: {
  label: string; options: readonly (readonly [T, string])[]; value: T; onChange: (value: T) => void; small?: boolean
}) {
  const index = options.findIndex(([option]) => option === value)
  return <div className={`segmented${small ? ' is-small' : ''}`} role="group" aria-label={label} style={{ '--n': options.length, '--i': index } as CSSProperties}>
    <i className="segmented-pill" aria-hidden="true" />
    {options.map(([option, text]) => <button type="button" key={option} aria-pressed={option === value} onClick={() => onChange(option)}>{text}</button>)}
  </div>
}
export function RecordList({ records, save }: { records: SetRecord[]; save: Save }) {
  const [draft, setDraft] = useState<SetRecord>()
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState('')
  async function edit(event: FormEvent) {
    event.preventDefault()
    if (!draft || pending || !Number.isInteger(draft.reps) || draft.reps < 1) return
    setPending(true)
    const ok = await save(data => ({
      ...data, sets: data.sets.map(set => set.id === draft.id ? draft : set)
    }))
    setPending(false)
    if (ok) { setDraft(undefined); setMessage('Set updated.') }
  }
  async function remove(record: SetRecord) {
    if (pending || !window.confirm(`Remove this set of ${record.reps} repetitions?`)) return
    setPending(true)
    const ok = await save(data => ({ ...data, sets: data.sets.filter(item => item.id !== record.id) }))
    setPending(false)
    if (ok) { setDraft(undefined); setMessage('Set removed.') }
  }
  return <>
    {records.length ? <ol className="training-records">{records.map(record => <li key={record.id} className="record">
      <div><strong>{fmt(record.reps)} reps</strong><span>{new Date(record.timestamp).toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'})}
        {record.variation && ' / ' + record.variation}</span>{record.notes && <p>{record.notes}</p>}</div>
      <div className="training-row-actions"><button type="button" onClick={() => setDraft(record)}>Edit</button>
        <button type="button" disabled={pending} onClick={() => void remove(record)}>Delete</button></div>
    </li>)}</ol> : <p className="muted-line">No sets yet.</p>}
    {draft && records.some(record => record.id === draft.id) && <form className="training-form" onSubmit={edit}>
      <h3>Edit set</h3>
      <Field label="Edited repetitions"><input type="number" min="1" max="1000000000" required value={draft.reps}
        onChange={event => setDraft({ ...draft, reps: Number(event.target.value) })}/></Field>
      <Field label="Edited variation"><input maxLength={200} value={draft.variation}
        onChange={event => setDraft({ ...draft, variation: event.target.value })}/></Field>
      <Field label="Edited notes"><textarea maxLength={10000} value={draft.notes}
        onChange={event => setDraft({ ...draft, notes: event.target.value })}/></Field>
      <div className="training-inline-actions"><button disabled={pending}>Save changes</button>
        <button type="button" onClick={() => setDraft(undefined)}>Cancel edit</button></div>
    </form>}
    {message && <Notice kind="success">{message}</Notice>}
  </>
}

export function EnergyPicker({ data, day, save }: { data: Data; day: string; save: Save }) {
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ day: string; ok: boolean; text: string }>()
  const lock = useRef(false)
  const { saved, suggested, energy, usesRecoveryTarget } = workload(data, day)
  const choose = async (value: Energy | undefined) => {
    if (lock.current) return
    lock.current = true; setBusy(true)
    const ok = await save(current => setEnergy(current, day, value))
    lock.current = false; setBusy(false)
    setResult({ day, ok, text: !ok ? 'Could not save your energy level. Try again.' : value ? 'Energy level saved.' : 'Energy level cleared.' })
  }
  return <>
    <div className="training-checkins" role="group" aria-label={`Energy level for ${dateLabel(day)}`}>{ENERGY_LEVELS.map(value => <button type="button" key={value}
      className={`training-checkin ${energy === value ? 'is-selected' : ''}`} aria-pressed={energy === value} disabled={busy} onClick={() => void choose(value)}>
      <Icon name={value} /><span><strong>{ENERGY[value].label}</strong><small>{ENERGY[value].detail}</small></span>
    </button>)}</div>
    <p className="energy-summary">Saved target: {saved === null ? 'none' : fmt(saved)} · Suggested: {suggested === null ? 'none' : fmt(suggested)} · Logged: {fmt(repsFor(data, day))}</p>
    {usesRecoveryTarget && <p className="energy-summary">Low energy keeps the existing recovery target.</p>}
    {energy && <button type="button" className="training-link-button" disabled={busy} onClick={() => void choose(undefined)}>Clear energy level</button>}
    {result?.day === day && <Notice kind={result.ok ? 'success' : 'error'}>{result.text}</Notice>}
  </>
}
export const isAdjusted = ({ saved, suggested }: Workload) => suggested !== null && suggested !== saved

