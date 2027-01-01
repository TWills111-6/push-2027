import { useRef, useState } from 'react'
import { dateKeys, isChallengeDate, weekKey, weekday } from './dates.ts'
import { workload } from './energy.ts'
import { Odometer, Ring } from './Motion.tsx'
import { Optimizer } from './Optimizer.tsx'
import { Icon, ScreenHeading } from './Presentation.tsx'
import { currentDay, dateLabel, dayNames, EnergyPicker, Field, fmt, id, isAdjusted, Notice, RecordList, recordsFor, repsFor,
  Section, useQueuedSave, type ScreenProps } from './shared.tsx'
import type { Data, SetRecord } from './types.ts'

export function Today(props: ScreenProps & { burst?: { id: string; reps: number; date: string } }) {
  const { data, today, selected, select, navigate, openQuickLog, burst } = props
  const save = useQueuedSave(props.save)
  const day = selected || today
  const isToday = day === today
  const load = workload(data, day)
  const adjusted = isAdjusted(load)
  const target = load.suggested ?? 0
  const records = recordsFor(data, day)
  const done = repsFor(data, day)
  const reached = target > 0 && done >= target
  const rest = !target && (load.energy === 'rest' || currentDay(data, day)?.kind === 'rest')
  const canLog = isChallengeDate(day) && day <= today
  const annual = data.sets.reduce((sum, set) => sum + set.reps, 0)
  const goal = data.settings.goal
  const annualPercent = goal ? annual / goal * 100 : 0
  const week = dateKeys().filter(date => weekKey(date) === weekKey(day))
  const shortDate = (date: string) => dateLabel(date, { month: 'short', day: 'numeric' })
  const status = reached ? done > target ? `Target done, ${fmt(done - target)} extra` : 'Target done'
    : target ? `${fmt(target - done)} to go` : rest ? 'Rest day' : 'No target for this day'
  return <div className="training-page today-page">
    <ScreenHeading title={isToday ? 'Today' : dateLabel(day, { weekday: 'long' })} intro={dateLabel(day, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}
      actions={!isToday && isChallengeDate(today) && <button onClick={() => select(today)}>Back to today</button>} />
    <div className="today-layout">
      <section className="today-focus" aria-label={isToday ? "Today's reps" : 'Reps on this day'}>
        <Ring percent={target ? done / target * 100 : done ? 100 : 0} done={reached} label="Daily repetitions" burst={burst?.date === day ? burst : undefined}>
          <strong className="ring-count" data-long={done > 999 || undefined}><Odometer value={done} /></strong>
          <span className="ring-target">{target ? `of ${fmt(target)} reps` : 'reps'}</span>
        </Ring>
        <p className={`today-status${reached ? ' is-done' : ''}`}>{reached && <Icon name="ready" />}{status}</p>
        {adjusted && <p className="today-note">Suggested for your energy. Saved target {load.saved === null ? 'none' : fmt(load.saved)}.</p>}
        {canLog ? <button className="add-set" type="button" onClick={openQuickLog}><Icon name="plus" />Add set</button>
          : <button className="add-set" type="button" onClick={() => navigate('planner')}><Icon name="planner" />Open planner</button>}
      </section>
      <div className="today-side">
        <section className="training-section today-annual">
          <h2>Total reps</h2>
          <div className="annual-count"><strong><Odometer value={annual} /></strong>{goal > 0 && <span>of {fmt(goal)}</span>}</div>
          {goal > 0 && <><div className="bar" role="progressbar" aria-label="Annual goal progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, Math.round(annualPercent))}><i style={{ width: `${Math.min(100, annualPercent)}%` }} /></div>
            <div className="annual-caption"><span>{annualPercent.toFixed(1)}% complete</span><span>{fmt(goal - annual)} to go</span></div></>}
        </section>
        <Optimizer data={data} today={today} save={save} navigate={navigate} />
        <section className="today-week">
          <div className="week-heading"><h2>{week.includes(today) ? 'This week' : 'Week'}</h2>{week.length > 0 && <span>{shortDate(week[0])} – {shortDate(week[week.length - 1])}</span>}</div>
          <div className="training-day-picker">{week.map(date => {
            const logged = repsFor(data, date)
            const dayLoad = workload(data, date)
            const scheduled = dayLoad.suggested ?? 0
            const complete = scheduled > 0 && logged >= scheduled
            const resting = dayLoad.energy === 'rest' || currentDay(data, date)?.kind === 'rest'
            return <button type="button" key={date} className={`training-date-chip ${date === day ? 'is-selected' : ''} ${complete ? 'is-complete' : ''}`}
              aria-label={dateLabel(date)} aria-pressed={date === day} onClick={() => select(date)}>
              <span>{dayNames[weekday(date)]}</span><strong>{Number(date.slice(-2))}</strong>
              {complete ? <Icon name="ready" /> : <small>{resting && !logged ? 'Rest' : logged ? fmt(logged) : scheduled ? fmt(scheduled) : '-'}</small>}
            </button>
          })}</div>
        </section>
      </div>
      <Section title="Sets" detail={records.length ? `${records.length} logged · ${fmt(done)} reps` : undefined} className="today-records">
        <RecordList key={day} records={records} save={save} />
      </Section>
      {canLog && <Section title="Energy" detail={`Changes the suggested reps for ${isToday ? 'today' : dateLabel(day)}. Your saved plan stays the same.`} className="today-readiness">
        <EnergyPicker key={day} data={data} day={day} save={save} />
      </Section>}
    </div>
  </div>
}

/** The one place to log a set: one tap on a preset, or an exact amount with an optional date, variation and note. */
export function QuickLog({ data, day: selected, today, log, close, openPlanner }: {
  data: Data; day: string; today: string; log: (record: SetRecord) => Promise<boolean>; close: () => void; openPlanner: () => void
}) {
  const [day, setDay] = useState(selected <= today ? selected : today)
  const [reps, setReps] = useState(() => String(data.sets.reduce<SetRecord | undefined>((last, set) => !last || set.timestamp > last.timestamp ? set : last, undefined)?.reps ?? 10))
  const [variation, setVariation] = useState('Standard push-ups')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  // State updates too late to stop the second half of a fast double tap.
  const lock = useRef(false)
  const allowed = isChallengeDate(day) && day <= today
  const adjust = (by: number) => setReps(value => String(Math.min(1_000_000_000, Math.max(1, (Number(value) || 0) + by))))
  const submit = async (count: number) => {
    if (lock.current || !allowed || !Number.isInteger(count) || count < 1 || count > 1_000_000_000) return
    lock.current = true; setBusy(true); setFailed(false)
    if (await log({ id: id(), date: day, timestamp: new Date().toISOString(), reps: count, variation: variation.trim(), notes: notes.trim() })) close()
    else { lock.current = false; setBusy(false); setFailed(true) }
  }
  return <>
    <div className="sheet-grip"><div className="sheet-handle" aria-hidden="true" />
    <div className="sheet-heading"><div><h2 id="quick-log-title">Log set</h2><p>{dateLabel(day, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</p></div>
      <button type="button" className="sheet-round" aria-label="Close quick log" onClick={close} disabled={busy}><Icon name="close" /></button></div></div>
    {today >= '2027-01-01' ? <form onSubmit={event => { event.preventDefault(); void submit(Number(reps)) }}>
      <div className="sheet-presets" role="group" aria-label="Log in one tap">{data.settings.presets.map(preset =>
        <button key={preset} type="button" aria-label={`Log ${fmt(preset)} reps`} onClick={() => void submit(preset)} disabled={busy}>+{fmt(preset)}</button>)}</div>
      <p className="sheet-hint">Tap to log straight away, or choose an amount.</p>
      <div className="sheet-counter">
        <button type="button" className="sheet-round" aria-label="Decrease repetitions" onClick={() => adjust(-1)} disabled={busy || Number(reps) <= 1}><Icon name="minus" /></button>
        <label><input aria-label="Repetitions" type="number" inputMode="numeric" min="1" max="1000000000" value={reps} onChange={event => setReps(event.target.value)} required /><span>reps</span></label>
        <button type="button" className="sheet-round" aria-label="Increase repetitions" onClick={() => adjust(1)} disabled={busy}><Icon name="plus" /></button>
      </div>
      {failed && <Notice kind="error">The set could not be saved. Try again.</Notice>}
      <button className="training-button training-button-primary sheet-save" disabled={busy} type="submit">{busy ? 'Saving…' : 'Save set'}</button>
      <details className="fold sheet-details"><summary>Date, variation and notes</summary><div className="training-form">
        <Field label="Training date"><input type="date" min="2027-01-01" max={today > '2027-12-31' ? '2027-12-31' : today} required value={day} onChange={event => { if (isChallengeDate(event.target.value)) setDay(event.target.value) }} /></Field>
        <Field label="Variation"><input maxLength={200} list="training-variations" value={variation} onChange={event => setVariation(event.target.value)} /></Field>
        <datalist id="training-variations">{[...new Set(['Standard push-ups', 'Knee push-ups', 'Close grip', 'Incline push-ups', ...data.sets.map(item => item.variation).filter(Boolean)])].map(item => <option key={item} value={item} />)}</datalist>
        <Field label="Notes"><textarea rows={2} value={notes} onChange={event => setNotes(event.target.value)} maxLength={500} /></Field>
      </div></details>
    </form> : <><p>Logging opens on 1 January 2027.</p><button className="training-button training-button-primary sheet-save" type="button" onClick={openPlanner}>Open planner</button></>}
  </>
}
