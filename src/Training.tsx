import { useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { dateKeys, isChallengeDate, todayKey, weekKey, weekday } from './dates.ts'
import { applyCalendarChanges, makePlan } from './planner.ts'
import { MILESTONES, MODELS, type Data, type Day, type Model, type PlanResult, type SetRecord } from './types.ts'
import { Icon, ScreenHeading } from './Presentation.tsx'
import { Optimizer } from './Optimizer.tsx'
import { addedReps, replacePlan } from './catchUp.ts'
import { ENERGY, ENERGY_LEVELS, setEnergy, workload, type Energy, type Workload } from './energy.ts'
import './training.css'

export interface TrainingProps {
  data: Data
  today: string
  selected: string
  select: (date: string) => void
  save: (change: (data: Data) => Data) => Promise<boolean>
  navigate: (page: string) => void
  openQuickLog: () => void
}

const modelNames: Record<Model, string> = {
  constant: 'Steady', linear: 'Linear build', weekly: 'Weekly waves', nonlinear: 'Nonlinear',
  custom: 'Custom', adaptive: 'Adaptive', recovery: 'Recovery led', monthly: 'Monthly shape',
}
const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const modelHelp: Record<Model, string> = {
  constant: 'Keep training days close to one steady daily target.',
  linear: 'Start at your baseline and add the daily build increment each training day, holding level once the plan reaches your goal.',
  weekly: 'Shape volume in weekly waves around your available days.',
  nonlinear: 'Vary sessions while keeping the overall goal in view.',
  custom: 'Use the targets you enter on individual calendar dates.',
  adaptive: 'Adjust the plan around your recent training history.',
  recovery: 'Leave room for recovery ranges and a lighter fourth week.',
  monthly: 'Use the monthly totals you enter below.',
}
const id = () => globalThis.crypto?.randomUUID?.() ?? `set-${Date.now()}-${Math.random().toString(36).slice(2)}`
const numberOr = (value: string, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback
const integerFormat = new Intl.NumberFormat()
const fmt = (n: number) => integerFormat.format(Math.max(0, Math.round(n)))
const dateLabel = (key: string, options: Intl.DateTimeFormatOptions = { weekday: 'long', month: 'long', day: 'numeric' }) => {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString(undefined, options)
}
const recordsFor = (data: Data, day: string) => data.sets.filter(set => set.date === day).sort((a, b) => a.timestamp.localeCompare(b.timestamp))
const repsFor = (data: Data, day: string) => recordsFor(data, day).reduce((sum, set) => sum + set.reps, 0)
const currentTarget = (data: Data, day: string) => data.plan.find(item => item.date === day)?.target ?? 0
const currentDay = (data: Data, day: string) => data.plan.find(item => item.date === day)

function useQueuedSave(save: TrainingProps['save']) {
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const run = (change: (data: Data) => Data) => {
    const next = queue.current.then(() => save(change), () => save(change))
    queue.current = next.catch(() => false)
    return next
  }
  return run
}

function Page({ title, intro, children, actions }: { title: string; intro: string; children: ReactNode; actions?: ReactNode }) {
  return <div className="training-page"><ScreenHeading title={title} intro={intro} actions={actions} />{children}</div>
}
function Section({ title, detail, children, className = '' }: { title: string; detail?: string; children: ReactNode; className?: string }) {
  return <section className={`training-section ${className}`}><div className="training-section-head"><div><h2>{title}</h2>{detail && <p>{detail}</p>}</div></div>{children}</section>
}
function Notice({ children, kind = 'info' }: { children: ReactNode; kind?: 'info' | 'success' | 'error' }) {
  return <p className={`training-notice is-${kind}`} role={kind === 'error' ? 'alert' : 'status'}>{children}</p>
}
function Field({ label, help, children }: { label: string; help?: string; children: ReactNode }) {
  return <label className="training-field"><span>{label}</span>{children}{help && <small>{help}</small>}</label>
}
function TargetBadge({ value }: { value: number }) {
  return <span className="training-target">{value ? `${fmt(value)} reps` : 'Rest'}</span>
}
function DayPicker({ selected, today, select: onSelect }: Pick<TrainingProps, 'selected' | 'today' | 'select'>) {
  const allDates = dateKeys()
  const anchor = allDates.includes(selected) ? allDates.indexOf(selected) : allDates.findIndex(day => day >= today)
  const weekStart = Math.max(0, anchor - (weekday(selected) + 6) % 7)
  const dates = allDates.slice(weekStart, weekStart + 7)
  return <div className="training-date-strip"><Field label="Training date"><input type="date" min="2027-01-01" max="2027-12-31" value={selected}
    onChange={event => { if (isChallengeDate(event.target.value)) onSelect(event.target.value) }} /></Field>
    <div className="training-day-picker" aria-label="Choose a training date">{dates.map(day => <button type="button" key={day} className={`training-date-chip ${selected === day ? 'is-selected' : ''}`} aria-pressed={selected === day} onClick={() => onSelect(day)}><span>{dayNames[weekday(day)]}</span><strong>{Number(day.slice(-2))}</strong>{day === today && <small>Today</small>}</button>)}</div></div>
}
function Progress({ done, target }: { done: number; target: number }) {
  const percent = target > 0 ? Math.min(100, Math.round(done / target * 100)) : done ? 100 : 0
  return <div className="training-progress-wrap"><div className="training-progress" role="progressbar" aria-label="Daily repetitions" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${percent}%` }} /></div><span>{percent}%</span></div>
}
function RecordList({ records, save }: { records: SetRecord[]; save: TrainingProps['save'] }) {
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
    {records.length ? <ol className="training-records">{records.map(record => <li key={record.id}>
      <div><strong>{fmt(record.reps)} reps</strong><span>{new Date(record.timestamp).toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'})}
        {record.variation && ' / ' + record.variation}</span>{record.notes && <p>{record.notes}</p>}</div>
      <div className="training-row-actions"><button type="button" onClick={() => setDraft(record)}>Edit</button>
        <button type="button" disabled={pending} onClick={() => void remove(record)}>Undo set</button></div>
    </li>)}</ol> : <div className="training-empty"><Icon name="log" /><div><strong>No sets logged yet</strong><p>Sets you record for this date will appear here.</p></div></div>}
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

function EnergyPicker({ data, day, save }: { data: Data; day: string; save: TrainingProps['save'] }) {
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
const isAdjusted = ({ saved, suggested }: Workload) => suggested !== null && suggested !== saved

export function Today(props: TrainingProps) {
  const { data, today, selected, select, navigate, openQuickLog } = props
  const save = useQueuedSave(props.save)
  const day = selected || today
  const load = workload(data, day)
  const adjusted = isAdjusted(load)
  const target = adjusted ? load.suggested! : load.saved ?? 0
  const done = repsFor(data, day)
  const records = recordsFor(data, day)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const actionLock = useRef(false)
  const add = async (reps: number) => {
    if (actionLock.current || !isChallengeDate(day) || day > today || !Number.isInteger(reps) || reps <= 0) return
    actionLock.current = true
    const record: SetRecord = { id: id(), date: day, timestamp: new Date().toISOString(), reps: Math.round(reps), variation: '', notes: '' }
    setBusy(true)
    const ok = await save(current => current.sets.some(item => item.id === record.id) ? current : { ...current, sets: [...current.sets, record] })
    actionLock.current = false; setBusy(false); setMessage(ok ? `${fmt(record.reps)} repetitions logged.` : 'Could not save that set. Try again.')
  }
  const canLog = isChallengeDate(day) && day <= today
  const annual = data.sets.reduce((sum, set) => sum + set.reps, 0)
  const goal = data.settings.goal
  const annualPercent = goal ? annual / goal * 100 : 0
  const week = dateKeys().filter(date => weekKey(date) === weekKey(day))
  const shortDate = (date: string) => dateLabel(date, { month: 'short', day: 'numeric' })
  return <div className="training-page today-page">
    <ScreenHeading title="Today" intro={dateLabel(day, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}
      actions={day !== today && isChallengeDate(today) && <button onClick={() => select(today)}>Back to today</button>} />
    <div className="today-layout">
      <div className="training-section today-hero">
        <section className="today-annual">
          <div className="annual-heading"><h2>Total reps</h2><span><Icon name="calendar" /> 2027</span></div>
          <div className="annual-count"><strong>{fmt(annual)}</strong><span>{goal ? `of ${fmt(goal)} annual goal` : 'reps logged in 2027'}</span></div>
          {goal > 0 && <><progress aria-label="Annual goal progress" max={100} value={Math.min(100, annualPercent)} />
            <div className="annual-caption"><span>{annualPercent.toFixed(1)}% complete</span><span>{fmt(goal - annual)} to go</span></div></>}
          <div className="session-metrics">
            <section><Icon name="goal" /><div><h2>{adjusted ? day === today ? 'Suggested today' : 'Suggested' : day === today ? "Today's target" : 'Daily target'}</h2><strong>{target ? fmt(target) : load.energy === 'rest' || currentDay(data, day)?.kind === 'rest' ? 'Rest' : '-'}</strong>{adjusted && <small>Saved target {load.saved === null ? 'none' : fmt(load.saved)}</small>}</div></section>
            <section><Icon name="reps" /><div><h2>{day === today ? 'Logged today' : 'Logged'}</h2><strong>{fmt(done)}</strong></div></section>
          </div>
        </section>
        <Optimizer data={data} today={today} save={save} navigate={navigate} />
      </div>
      <section className="today-week">
        <div className="week-heading"><h2>This week</h2>{week.length > 0 && <span>{shortDate(week[0])} - {shortDate(week[week.length - 1])}</span>}</div>
        <div className="training-day-picker">{week.map(date => {
          const logged = repsFor(data, date)
          const dayLoad = workload(data, date)
          const scheduled = dayLoad.suggested ?? 0
          const complete = scheduled > 0 && logged >= scheduled
          const rest = dayLoad.energy === 'rest' || currentDay(data, date)?.kind === 'rest'
          return <button type="button" key={date} className={`training-date-chip ${date === day ? 'is-selected' : ''} ${complete ? 'is-complete' : ''}`}
            aria-label={dateLabel(date)} aria-pressed={date === day} onClick={() => select(date)}>
            <span>{dayNames[weekday(date)]}</span><strong>{Number(date.slice(-2))}</strong>
            {complete ? <Icon name="ready" /> : <small>{rest ? 'Rest' : logged ? fmt(logged) : scheduled ? fmt(scheduled) : '-'}</small>}
          </button>
        })}</div>
        {canLog ? <button className="add-set-glass" type="button" onClick={openQuickLog}><Icon name="reps" />Add set</button> :
          <button className="add-set-glass" type="button" onClick={() => navigate('planner')}><Icon name="planner" />Open planner</button>}
      </section>
      {canLog && <Section title="Quick log" detail="Tap to add a set." className="today-quick">
        <div className="training-presets">
          {data.settings.presets.map((preset, index) => <button type="button" className="training-preset" key={`${preset}-${index}`} disabled={busy}
            onClick={() => void add(preset)}><strong>+{fmt(preset)}</strong><span>reps</span></button>)}
          <button type="button" className="training-preset training-preset-custom" disabled={busy}
            onClick={openQuickLog}><strong>Custom</strong><span>amount</span></button>
        </div>
        <button type="button" className="training-link-button" onClick={() => navigate('log')}>Open set logger <Icon name="arrow" /></button>
        {message && <Notice kind={message.startsWith('Could') ? 'error' : 'success'}>{message}</Notice>}
      </Section>}
      <Section title="Logged sets" detail={`${records.length} ${records.length === 1 ? 'set' : 'sets'} · ${fmt(done)} total`} className="today-records">
        <RecordList key={day} records={records} save={save} />
      </Section>
      {isChallengeDate(day) && day <= today && <Section title="How are you feeling?" detail={`Your energy level changes the suggested reps for ${day === today ? 'today' : dateLabel(day)}. The saved plan stays as it is.`} className="today-readiness">
        <EnergyPicker key={day} data={data} day={day} save={save} />
      </Section>}
    </div>
  </div>
}

export function QuickLog({ data, day, today, save, close, openFull }: {
  data: Data; day: string; today: string; save: TrainingProps['save']; close: () => void; openFull: () => void;
}) {
  const [reps, setReps] = useState('10')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const saving = useRef(false)
  const allowed = isChallengeDate(day) && day <= today
  const count = Number(reps)
  const adjust = (by: number) => setReps(value => String(Math.min(1_000_000_000, Math.max(1, (Number(value) || 0) + by))))
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (saving.current || !allowed || !Number.isInteger(count) || count < 1 || count > 1_000_000_000) return
    saving.current = true
    setBusy(true)
    setFailed(false)
    const record: SetRecord = { id: id(), date: day, timestamp: new Date().toISOString(), reps: count, variation: 'Standard push-ups', notes: '' }
    if (await save(current => current.sets.some(set => set.id === record.id) ? current : { ...current, sets: [...current.sets, record] })) {
      close()
    } else {
      saving.current = false
      setBusy(false)
      setFailed(true)
    }
  }
  return <>
    <div className="sheet-handle" aria-hidden="true" />
    <div className="sheet-heading"><div><h2 id="quick-log-title">Log set</h2><p>{dateLabel(day, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</p></div>
      <button type="button" className="sheet-round" aria-label="Close quick log" onClick={close} disabled={busy}><Icon name="close" /></button></div>
    {allowed ? <form onSubmit={submit}>
      <div className="sheet-counter">
        <button type="button" className="sheet-round" aria-label="Decrease repetitions" onClick={() => adjust(-1)} disabled={busy || count <= 1}><Icon name="minus" /></button>
        <label><input aria-label="Repetitions" type="number" inputMode="numeric" min="1" max="1000000000" value={reps} onChange={event => setReps(event.target.value)} required /><span>reps</span></label>
        <button type="button" className="sheet-round" aria-label="Increase repetitions" onClick={() => adjust(1)} disabled={busy}><Icon name="plus" /></button>
      </div>
      <div className="sheet-presets">{data.settings.presets.map(preset => <button key={preset} type="button" onClick={() => adjust(preset)} disabled={busy}>+{fmt(preset)}</button>)}</div>
      {failed && <Notice kind="error">The set could not be saved. Try again.</Notice>}
      <button className="training-button training-button-primary sheet-save" disabled={busy} type="submit">{busy ? 'Saving...' : 'Save set'}</button>
      <button className="training-link-button sheet-details" type="button" onClick={openFull} disabled={busy}>Open full logger</button>
    </form> : <><p>Logging opens on the selected training date.</p><button className="training-button training-button-primary sheet-save" type="button" onClick={openFull}>Open planner</button></>}
  </>
}

export function Logger(props: TrainingProps) {
  const { data, today, selected, select } = props
  const save = useQueuedSave(props.save)
  const [reps, setReps] = useState('10')
  const [variation, setVariation] = useState('Standard push-ups')
  const [notes, setNotes] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const submitLock = useRef(false)
  const day = selected || today
  const records = recordsFor(data, day)
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (submitLock.current) return
    const count = numberOr(reps, NaN)
    const instant = new Date()
    if (!Number.isInteger(count) || count < 1) { setMessage('Use a whole number greater than zero.'); return }
    if (!isChallengeDate(day) || day > today) { setMessage('Choose today or a past date in the 2027 challenge.'); return }
    const record: SetRecord = { id: id(), date: day, timestamp: instant.toISOString(), reps: count, variation: variation.trim(), notes: notes.trim() }
    submitLock.current = true; setBusy(true)
    const ok = await save(current => current.sets.some(item => item.id === record.id) ? current : { ...current, sets: [...current.sets, record] })
    submitLock.current = false; setBusy(false)
    if (ok) { setMessage('Set saved.'); setNotes('') } else setMessage('The set could not be saved. Try again.')
  }
  return <Page title="Log a set" intro="Record each set as it happens, with its own time, variation and note.">
    <DayPicker selected={day} today={today} select={select} />
    <Section title={`Session · ${dateLabel(day)}`} detail={`${fmt(repsFor(data, day))} reps logged so far`}>
      <form className="training-form" onSubmit={submit}>
        <div className="training-form-grid"><Field label="Repetitions"><input type="number" min="1" step="1" inputMode="numeric" required value={reps} onChange={event => setReps(event.target.value)} /></Field></div>
        <Field label="Variation"><input maxLength={200} list="training-variations" value={variation} onChange={event => setVariation(event.target.value)} placeholder="e.g. Close grip" /><datalist id="training-variations">{Array.from(new Set(data.sets.map(item => item.variation).filter(Boolean))).map(item => <option key={item} value={item} />)}<option value="Standard push-ups" /><option value="Knee push-ups" /><option value="Close grip" /><option value="Incline push-ups" /></datalist></Field>
        <Field label="Notes" help="Optional context: form, energy, or how the set felt."><textarea rows={3} value={notes} onChange={event => setNotes(event.target.value)} maxLength={500} /></Field>
        <div className="training-inline-actions"><button className="training-button training-button-primary" type="submit" disabled={busy || day > today}>{busy ? 'Saving…' : 'Save set'}</button><span className="training-muted">Future dates are locked.</span></div>
      </form>
    </Section>
    <Section title="This day’s sets" detail="Edit details or undo a set. Edits preserve the original recording time."><RecordList key={day} records={records} save={save} /></Section>
    {message && <Notice kind={message.includes('could not') || message.includes('Use ') || message.includes('Future') ? 'error' : 'success'}>{message}</Notice>}
  </Page>
}

export function Calendar(props: TrainingProps) {
  const { data, today, selected, select } = props
  const save = useQueuedSave(props.save)
  const [month, setMonth] = useState(() => selected.slice(0, 7) || today.slice(0, 7))
  const [move, setMove] = useState(false)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [year, monthNumber] = month.split('-').map(Number)
  const count = new Date(year, monthNumber, 0).getDate()
  const padding = (new Date(year, monthNumber - 1, 1).getDay() + 6) % 7
  const days = Array.from({ length: count }, (_, index) => `${year}-${String(monthNumber).padStart(2, '0')}-${String(index + 1).padStart(2, '0')}`)
  const changeMonth = (offset: number) => {
    const next = new Date(year, monthNumber - 1 + offset, 1)
    const value = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`
    if (value >= '2026-01' && value <= '2028-12') setMonth(value)
  }
  const setTarget = async (day: string) => {
    if (!isChallengeDate(day)) { setMessage('Targets are available only during the 2027 challenge.'); return }
    if (day < today) { select(day); return }
    const base = currentTarget(data, day)
    const value = window.prompt('Set this day’s target. Use 0 for rest.', String(base))
    if (value === null) return
    const target = numberOr(value, NaN)
    if (!Number.isInteger(target) || target < 0) { setMessage('Enter a whole number of zero or more.'); return }
    setBusy(true)
    const ok = await save(current => applyCalendarChanges(current, {
      [day]: { target, locked: current.overrides[day]?.locked ?? false }
    }, today))
    setBusy(false); setMessage(ok ? `${dateLabel(day)} target updated.` : 'Target could not be saved. Try again.')
  }
  const toggleLock = async (day: string) => {
    if (!isChallengeDate(day) || day < today) return
    setBusy(true)
    const ok = await save(current => {
      const overrides = { ...current.overrides }
      if (overrides[day]?.locked) {
        delete overrides[day]
        return { ...current, overrides }
      }
      return applyCalendarChanges(current, { [day]: { target: currentTarget(current, day), locked: true } }, today)
    })
    setBusy(false); setMessage(ok ? `${dateLabel(day)} ${data.overrides[day]?.locked ? 'unlocked' : 'locked'}.` : 'Lock could not be saved. Try again.')
  }
  const moveTarget = async (source: string, destination: string) => {
    if (source === destination || !isChallengeDate(source) || !isChallengeDate(destination) || source < today || destination < today) return
    setBusy(true)
    const ok = await save(current => applyCalendarChanges(current, {
      [source]: { target: 0, locked: true },
      [destination]: { target: currentTarget(current, destination) + currentTarget(current, source), locked: true }
    }, today))
    setBusy(false)
    if (ok) { setMove(false); select(destination); setMonth(destination.slice(0, 7)) }
    setMessage(ok ? `Moved ${dateLabel(source, { month: 'short', day: 'numeric' })} target to ${dateLabel(destination, { month: 'short', day: 'numeric' })}.` : 'Target could not be moved. Try again.')
  }
  const selectedLoad = workload(data, selected)
  return <Page title="Calendar" intro="Track, plan, and adjust.">
    <div className="calendar-legend"><span className="legend-complete">Completed</span><span className="legend-planned">Planned</span><span className="legend-rest">Rest</span></div>
    <section className="training-calendar"><div className="training-calendar-head"><button className="training-button training-button-quiet" type="button" aria-label="Previous month" onClick={() => changeMonth(-1)} disabled={month === '2026-01'}><Icon name="left" /></button><div><h2>{monthNames[monthNumber - 1]} {year}</h2>
      <label>Year <select value={year} onChange={event => setMonth(event.target.value + month.slice(4))}>
        {[2026, 2027, 2028].map(value => <option key={value}>{value}</option>)}
      </select></label></div><button className="training-button training-button-quiet" type="button" aria-label="Next month" onClick={() => changeMonth(1)} disabled={month === '2028-12'}><Icon name="right" /></button></div><div className="training-calendar-grid" role="group" aria-label={`${monthNames[monthNumber - 1]} ${year}`}><div className="training-calendar-weekdays" aria-hidden="true">{[...dayNames.slice(1), dayNames[0]].map(name => <span key={name}>{name}</span>)}</div><div className="training-calendar-days">{Array.from({ length: padding }, (_, i) => <span className="training-calendar-blank" key={`pad-${i}`} />)}{days.map(day => {
      const target = currentTarget(data, day), done = repsFor(data, day), override = data.overrides[day]
      const load = workload(data, day)
      const goal = load.suggested ?? 0
      const complete = goal > 0 && done >= goal
      const rest = load.energy === 'rest' || currentDay(data, day)?.kind === 'rest'
      const energyLabel = load.energy ? `, ${ENERGY[load.energy].label.toLowerCase()}` : ''
      const suggestedLabel = isAdjusted(load) ? `, ${fmt(goal)} suggested` : ''
      return <div className={`training-calendar-cell ${selected === day ? 'is-selected' : ''} ${day < today ? 'is-past' : ''} ${goal ? 'has-target' : ''} ${complete ? 'is-complete' : ''} ${rest ? 'is-rest' : ''}`} key={day}>
        <button type="button" className="training-calendar-day" aria-pressed={selected === day} aria-label={`${dateLabel(day)}: ${fmt(target)} target, ${fmt(done)} logged${override?.locked ? ', locked' : ''}${energyLabel}${suggestedLabel}`} disabled={!isChallengeDate(day)} onClick={() => { select(day); setMove(false); setMessage('') }} onDoubleClick={() => void setTarget(day)}><strong>{Number(day.slice(-2))}</strong>{complete ? <Icon name="ready" /> : goal ? <i className="day-dot" aria-hidden="true" /> : rest ? <Icon name="minus" /> : null}{load.energy && <span className="day-energy" aria-hidden="true">{ENERGY[load.energy].mark}</span>}</button>

      </div>
    })}</div></div><p className="training-calendar-help">Select a day to inspect it. Use Edit to set a target; locks keep a day in place. Past entries stay as recorded. G, L and R mark good energy, low energy and rest.</p></section>
    <Section className="calendar-selection" title={dateLabel(selected)} detail={`${fmt(repsFor(data, selected))} reps logged · ${data.overrides[selected]?.locked ? 'target locked' : 'target movable'} · ${weekKey(selected)}`}><div className="training-selected-day"><div><span>Target</span><TargetBadge value={currentTarget(data, selected)} /></div><div><span>Suggested</span><strong>{selectedLoad.suggested === null ? '-' : fmt(selectedLoad.suggested)}</strong></div><div><span>Logged</span><strong>{fmt(repsFor(data, selected))}</strong></div><div><span>Remaining</span><strong>{fmt(Math.max(0, (selectedLoad.suggested ?? 0) - repsFor(data, selected)))}</strong></div><div><span>Plan type</span><strong>{currentDay(data, selected)?.kind ?? 'custom'}</strong></div><div><span>Status</span><strong>{selectedLoad.energy === 'rest' ? 'Rest (your choice)' : selected < today ? (!selectedLoad.suggested ? 'Rest or unplanned' : repsFor(data, selected) >= selectedLoad.suggested ? 'Complete' : 'Missed / partial') : 'Upcoming'}</strong></div><div className="training-inline-actions"><button type="button" className="training-button training-button-quiet" aria-label={`${data.overrides[selected]?.locked ? 'Unlock' : 'Lock'} ${dateLabel(selected)}`} disabled={busy || selected < today} onClick={() => void toggleLock(selected)}>{data.overrides[selected]?.locked ? 'Unlock target' : 'Lock target'}</button><button type="button" className="training-button training-button-quiet" onClick={() => setMove(value => !value)} disabled={selected < today}>Move target</button><button type="button" className="training-button training-button-primary" onClick={() => { setMessage(''); void setTarget(selected) }} disabled={busy || selected < today}>Edit target</button></div></div>{isChallengeDate(selected) && selected <= today && <div className="energy-picker-block"><h3>Energy level</h3><EnergyPicker key={selected} data={data} day={selected} save={save} /></div>}{move && <div className="training-move-row"><Field label="Move to date"><input type="date" min={today} max="2027-12-31" value={today > selected ? today : selected} onChange={event => { if (event.target.value) void moveTarget(selected, event.target.value) }} /></Field><p>Moving sets the selected day to rest and adds its target to the destination.</p></div>}</Section>
    {recordsFor(data, selected).length > 0 && <Section title="Logged sets"><RecordList key={selected} records={recordsFor(data, selected)} save={save} /></Section>}
    {message && <Notice kind={message.includes('could not') || message.startsWith('Enter') ? 'error' : 'success'}>{message}</Notice>}
  </Page>
}

function PlanSummary({ result }: { result: PlanResult }) {
  return <div className="training-plan-summary"><div><strong>{fmt(result.projected)}</strong><span>projected total</span></div><div><strong>{fmt(result.shortfall)}</strong><span>remaining gap</span></div><div><strong>{fmt(result.remainingTrainingDays)}</strong><span>training days left</span></div>{result.conflicts.length > 0 && <div className="training-plan-conflicts"><strong>Needs attention</strong><ul>{result.conflicts.map((conflict, index) => <li key={`${conflict}-${index}`}>{conflict}</li>)}</ul></div>}</div>
}
function GoalFields({ data, update }: { data: Data; update: (patch: Partial<Data['settings']>) => void }) {
  const settings = data.settings
  const initialDay = isChallengeDate(todayKey()) ? todayKey() : '2027-01-01'
  const [recoveryStart, setRecoveryStart] = useState(initialDay)
  const [recoveryEnd, setRecoveryEnd] = useState(initialDay)
  const [recoveryPercent, setRecoveryPercent] = useState('50')
  const [initiallyOpen] = useState(!settings.baseline || !settings.dailyLimit || !settings.weeklyLimit)
  const [notice, setNotice] = useState('')
  const addRecovery = () => {
    if (!isChallengeDate(recoveryStart) || !isChallengeDate(recoveryEnd) || recoveryEnd < recoveryStart) { setNotice('Choose 2027 challenge dates with the end on or after the start.'); return }
    const percent = numberOr(recoveryPercent, NaN)
    if (!Number.isInteger(percent) || percent < 0 || percent > 100) { setNotice('Recovery intensity must be between 0 and 100%.'); return }
    update({ recovery: [...settings.recovery, { start: recoveryStart, end: recoveryEnd, percent }] })
    setNotice('Recovery range added.')
  }
  return <>
    <details className="plan-fold" open={initiallyOpen}>
      <summary><Icon name="reps" /><span>Training limits</span><small>{data.settings.dailyLimit ? `${fmt(data.settings.dailyLimit)} reps/day` : 'Set your limits'}</small></summary>
    <div className="training-form-grid"><Field label="Annual goal (repetitions)"><input type="number" min="0" step="1" value={settings.goal} onChange={event => update({ goal: Math.max(0, numberOr(event.target.value)) })} /></Field><Field label="Starting baseline" help="Your starting repetitions per training day."><input type="number" min="0" step="1" value={settings.baseline} onChange={event => update({ baseline: Math.max(0, numberOr(event.target.value)) })} /></Field><Field label="Daily limit" help="A positive limit is required to generate a plan."><input type="number" min="1" step="1" value={settings.dailyLimit} onChange={event => update({ dailyLimit: Math.max(0, numberOr(event.target.value)) })} /></Field><Field label="Weekly limit" help="A positive limit is required to generate a plan."><input type="number" min="1" step="1" value={settings.weeklyLimit} onChange={event => update({ weeklyLimit: Math.max(0, numberOr(event.target.value)) })} /></Field><Field label="Daily build increment"><input type="number" min="0" step="1" value={settings.increment} onChange={event => update({ increment: Math.max(0, numberOr(event.target.value)) })} /></Field></div>
    </details>
    <details className="plan-fold">
      <summary><Icon name="calendar" /><span>Recovery days</span><small>{data.settings.restDays.length} per week</small></summary>
    <fieldset className="training-fieldset"><legend>Regular rest days</legend><div className="training-weekday-options">{dayNames.map((name, index) => <label key={name}><input type="checkbox" checked={settings.restDays.includes(index)} onChange={event => update({ restDays: event.target.checked ? [...new Set([...settings.restDays, index])].sort() : settings.restDays.filter(day => day !== index) })} /><span>{name}</span></label>)}</div></fieldset>
    <div className="training-recovery-editor"><h3>Recovery ranges and pauses</h3><p>Choose 0% to pause planned repetitions for a date range. Remove a range to resume its regular plan.</p><div className="training-form-grid"><Field label="Start"><input type="date" min="2027-01-01" max="2027-12-31" value={recoveryStart} onChange={event => setRecoveryStart(event.target.value)} /></Field><Field label="End"><input type="date" min="2027-01-01" max="2027-12-31" value={recoveryEnd} onChange={event => setRecoveryEnd(event.target.value)} /></Field><Field label="Training intensity (%)"><input type="number" min="0" max="100" value={recoveryPercent} onChange={event => setRecoveryPercent(event.target.value)} /></Field></div><button type="button" className="training-button training-button-quiet" onClick={addRecovery}>Add recovery range</button>{settings.recovery.length > 0 && <ul className="training-recovery-list">{settings.recovery.map((range, index) => <li key={`${range.start}-${range.end}-${index}`}><span>{dateLabel(range.start, { month: 'short', day: 'numeric' })} – {dateLabel(range.end, { month: 'short', day: 'numeric', year: 'numeric' })} · {range.percent}%</span><button type="button" className="training-link-button" onClick={() => { update({ recovery: settings.recovery.filter((_, i) => i !== index) }); setNotice('Recovery range removed.') }}>Remove</button></li>)}</ul>}</div>
    </details>
    {notice && <Notice kind={notice.startsWith('Choose') || notice.startsWith('Recovery intensity') ? 'error' : 'success'}>{notice}</Notice>}
  </>
}

export function Goal(props: TrainingProps) {
  const save = useQueuedSave(props.save)
  const [draft, setDraft] = useState<Data['settings']>(() => structuredClone(props.data.settings))
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [preview, setPreview] = useState(false)
  const update = (patch: Partial<Data['settings']>) => setDraft(current => ({ ...current, ...patch }))
  const draftData = useMemo(() => ({ ...props.data, settings: draft }), [props.data, draft])
  const plan = useMemo(() => makePlan(draftData, props.today), [draftData, props.today])
  const commit = async () => {
    setBusy(true)
    const expectedRevision = props.data.revision
    const ok = await save(current => { if (current.revision !== expectedRevision) throw new Error('Your data changed in another tab. Refresh this screen before saving the goal.'); return { ...current, settings: { ...current.settings, goal: draft.goal } } })
    setBusy(false)
    setMessage(ok ? 'Annual goal saved. Review Planner to update your schedule.' : 'Your data changed elsewhere. Review the latest plan and save again.')
  }
  const refresh = () => { setDraft(structuredClone(props.data.settings)); setMessage('Draft reset from saved settings.') }
  return <Page title="Your goal" intro="Choose an annual goal and see how it changes your projected progress.">
    <Section title="Annual goal" detail="Choose a milestone or enter your own target."><Field label="Annual goal (repetitions)"><input type="number" min="0" max="1000000000" step="1" value={draft.goal}
      onChange={event => update({ goal: Math.max(0, numberOr(event.target.value)) })} /></Field>
    <div className="report-actions" aria-label="Milestone goals">{MILESTONES.map(([name, amount]) =>
      <button type="button" key={name} aria-pressed={draft.goal === amount} onClick={() => update({ goal: amount })}>
        {name} ({fmt(amount)})
      </button>)}</div><div className="training-inline-actions training-save-row"><button type="button" className="training-button training-button-primary" disabled={busy} onClick={() => void commit()}>{busy ? 'Saving…' : 'Save goal'}</button><button type="button" className="training-button training-button-quiet" onClick={refresh}>Reset draft</button><button type="button" className="training-button training-button-quiet" onClick={() => setPreview(value => !value)}>{preview ? 'Hide plan preview' : 'Preview plan'}</button></div>{preview && <div className="training-preview"><h3>Projected with this goal</h3><p>{modelNames[draft.model]} · {fmt(plan.projected)} planned reps · {fmt(plan.shortfall)} remaining gap.</p><PlanSummary result={plan} /></div>}</Section>
    {message && <Notice kind={message.includes('changed elsewhere') ? 'error' : 'success'}>{message}</Notice>}
  </Page>
}

export function Planner(props: TrainingProps) {
  const { data, today } = props
  const save = useQueuedSave(props.save)
  const [draft, setDraft] = useState<Data['settings']>(() => structuredClone(data.settings))
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirmedRevision, setConfirmedRevision] = useState(-1)
  const confirmed = confirmedRevision === data.revision
  const plan = useMemo(() => makePlan({ ...data, settings: draft }, today), [data, draft, today])
  const savedByDate = useMemo(() => new Map(data.plan.map(day => [day.date, day])), [data.plan])
  const differences = plan.days.filter(day => savedByDate.get(day.date)?.target !== day.target || savedByDate.get(day.date)?.kind !== day.kind)
  const revision = data.revision
  const upcomingExtra = data.plan.reduce((total, day) => day.date >= today ? total + addedReps(data, day) : total, 0)
  const update = (patch: Partial<Data['settings']>) => { setDraft(current => ({ ...current, ...patch })); setConfirmedRevision(-1) }
  const confirmPlan = async () => {
    if (plan.conflicts.length) return
    if (!confirmed) { setMessage('Review the comparison and check the confirmation before applying this plan.'); return }
    setBusy(true)
    const ok = await save(current => {
      if (current.revision !== revision) throw new Error('Your data changed in another tab. Reopen and review the latest comparison before confirming.')
      return replacePlan(current, structuredClone(draft), plan.days, today)
    })
    setBusy(false)
    setMessage(ok ? 'Plan confirmed and saved.' : 'Your data changed while this preview was open. Review the latest comparison before confirming again.')
  }
  const monthTotal = (monthIndex: number) => plan.days.filter(day => Number(day.date.slice(5, 7)) === monthIndex + 1).reduce((sum, day) => sum + day.target, 0)
  const updateMonth = (index: number, value: string) => {
    const monthly = [...draft.monthly]
    monthly[index] = Math.max(0, numberOr(value))
    update({ monthly })
  }
  const customDays = plan.days.filter(day => day.date >= today)
  const monthMismatch = draft.model === 'monthly' && draft.monthly.some((target, index) => target > 0 && monthTotal(index) !== target)
  return <Page title="Plan" intro="Set your goal, limits, and training approach.">
    <section className="training-section plan-goal-hero"><div><h2>Annual goal</h2><strong>{fmt(draft.goal)}</strong><p>Total reps in 2027</p></div><Icon name="goal" /></section>
    <div className="plan-milestones"><h2>Choose a goal</h2><div>{MILESTONES.map(([name, amount]) => <button type="button" title={name} aria-label={`${name} goal, ${fmt(amount)} reps`} aria-pressed={draft.goal === amount} key={amount} onClick={() => update({ goal: amount })}>{Math.round(amount / 1000)}K</button>)}</div></div>

    <Section title="Plan style" detail="Models adapt to your logged volume, rest days, limits and recovery ranges."><Field label="Training model"><select value={draft.model} onChange={event => update({ model: event.target.value as Model })}>{MODELS.map(model => <option value={model} key={model}>{modelNames[model]}</option>)}</select></Field><p className="training-model-help">{modelHelp[draft.model]}</p><GoalFields data={{ ...data, settings: draft }} update={update} />
      {draft.model === 'custom' && <p className="training-model-help">Custom targets are entered per date in Calendar. Monthly goals do not apply to this model.</p>}
      {draft.model === 'monthly' && <div className="training-monthly-inputs"><h3>Monthly targets</h3><p>Enter 0 to let the model distribute that month’s remaining volume.</p><div className="training-month-grid">{monthNames.map((name, index) => <Field label={`${name} target (reps)`} key={name}><input type="number" min="0" step="1" value={draft.monthly[index] ?? 0} onChange={event => updateMonth(index, event.target.value)} /></Field>)}</div></div>}
    </Section>
    <a className="training-button training-button-primary plan-preview-link" href="#plan-preview" onClick={event => { event.preventDefault(); document.getElementById('plan-preview')?.focus() }}><Icon name="planner" />Preview changes</a>
    <div id="plan-preview" tabIndex={-1} />
    <Section title="Proposed plan" detail={`${fmt(plan.remainingDays)} calendar days remain · ${differences.length} days differ from the saved plan`}><PlanSummary result={plan} />{upcomingExtra > 0 && <Notice>The saved plan includes {fmt(upcomingExtra)} added reps for missed days. A new plan starts without them, and Today works out again what is still needed.</Notice>}{monthMismatch && <Notice kind="info">One or more monthly totals cannot fit the current rest days or limits. Adjust targets or limits to reduce the difference.</Notice>}<div className="training-compare-wrap"><table className="training-compare"><caption>Saved and proposed targets for the next four weeks</caption><thead><tr><th scope="col">Date</th><th scope="col">Saved</th><th scope="col">Proposed</th><th scope="col">Logged</th><th scope="col">Rule</th></tr></thead><tbody>{customDays.slice(0, 28).map(day => { const old = savedByDate.get(day.date); const override = data.overrides[day.date]; return <tr key={day.date}><th scope="row">{dateLabel(day.date, { weekday: 'short', month: 'short', day: 'numeric' })}</th><td>{fmt(old?.target ?? 0)}</td><td>{fmt(day.target)}</td><td>{fmt(repsFor(data, day.date))}</td><td>{override?.locked ? 'Locked' : day.kind}</td></tr> })}</tbody></table></div><div className="training-confirm"><label className="training-confirm-check"><input type="checkbox" checked={confirmed} onChange={event => setConfirmedRevision(event.target.checked ? revision : -1)} /><span>I reviewed the comparison and want to replace the saved plan for unlocked dates.</span></label><button className="training-button training-button-primary" type="button" disabled={busy || !confirmed || plan.conflicts.length > 0 || draft.baseline <= 0 || draft.dailyLimit <= 0 || draft.weeklyLimit <= 0} onClick={() => void confirmPlan()}>{busy ? 'Saving…' : 'Confirm and apply plan'}</button></div></Section>
    <Section title="Monthly overview" detail="Proposed volume by calendar month, including locked sessions."><div className="training-month-overview">{monthNames.map((name, index) => <div className="training-month-total" key={name}><span>{name.slice(0, 3)}</span><strong>{fmt(monthTotal(index))}</strong><small>{draft.monthly[index] ? `${fmt(draft.monthly[index])} goal` : 'distributed'}</small></div>)}</div></Section>
    {message && <Notice kind={message.includes('cannot') || message.includes('changed') || message.includes('Review') ? 'error' : 'success'}>{message}</Notice>}
    <p className="training-footnote">Preview based on revision {revision}. A newer revision must be reviewed before this plan can replace saved targets.</p>
  </Page>
}
