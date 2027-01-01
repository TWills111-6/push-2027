import { useMemo, useRef, useState } from 'react'
import { applyCatchUp, planCatchUp, removeCatchUp, type CatchUpPlan } from './catchUp.ts'
import { Icon } from './Presentation.tsx'
import type { Data } from './types.ts'

const number = new Intl.NumberFormat()
const fmt = (value: number) => number.format(value)
const count = (value: number, unit: string) => `${fmt(value)} ${unit}${value === 1 ? '' : 's'}`
const signed = (value: number | null) => value === null ? '–' : value > 0 ? `+${fmt(value)}` : value < 0 ? `−${fmt(-value)}` : '0'
function dayLabel(key: string) {
  const [year, month, day] = key.split('-').map(Number)
  return new Date(year, month - 1, day).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
}

/** One line for the card. `mark` shows a tick when nothing needs doing. */
function describe(plan: CatchUpPlan, today: string): { title: string; detail?: string; mark?: boolean } {
  if (today > '2027-12-31') return { title: 'The 2027 plan has finished' }
  if (!plan.hasPlan) return { title: 'No plan yet', detail: 'Set a daily start and increase to get daily targets.' }
  if (!plan.gap) return plan.changed ? { title: 'Missed reps made up', detail: 'The added reps are no longer needed.' }
    : { title: 'On plan', detail: plan.missedTotal ? 'Missed reps made up.' : undefined, mark: true }
  const title = `${count(plan.gap, 'rep')} to make up`
  if (!plan.distributed) return { title, detail: plan.unallocated ? 'No later training day has room within your limits.'
    : plan.covered ? 'Your plan still reaches the annual goal.' : 'Today and your locked days already cover this.' }
  const added = plan.days.filter(day => day.extra > 0).map(day => day.extra)
  const low = Math.min(...added), high = Math.max(...added)
  return { title, mark: !plan.changed,
    detail: `${low === high ? signed(high) : `+${fmt(low)} to ${fmt(high)}`} a day over ${count(plan.extraDays, 'training day')}${plan.changed ? '' : ', in your plan'}` }
}

function DayTable({ plan, rows, label }: { plan: CatchUpPlan; rows: CatchUpPlan['days']; label: string }) {
  const added = plan.distributed > 0
  return <table className="optimizer-table" aria-label={label}>
    <thead><tr><th scope="col">Day</th><th scope="col">Planned</th><th scope="col">Build</th>
      {added && <><th scope="col">Added</th><th scope="col">Target</th></>}</tr></thead>
    <tbody>{rows.map(day => <tr key={day.date}><th scope="row">{dayLabel(day.date)}</th><td>{fmt(day.base)}</td><td>{signed(day.baseIncrease)}</td>
      {added && <><td className={day.extra ? 'is-added' : undefined}>{day.extra ? signed(day.extra) : '0'}</td><td><strong>{fmt(day.target)}</strong></td></>}</tr>)}</tbody>
  </table>
}

/** Live preview of missed reps shared over later training days. Nothing is saved until the user applies it. */
export function Optimizer({ data, today, save, navigate }: {
  data: Data; today: string; save: (change: (data: Data) => Data) => Promise<boolean>; navigate: (page: string) => void
}) {
  const plan = useMemo(() => planCatchUp(data, today), [data, today])
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ ok: boolean; text: string }>()
  const lock = useRef(false)
  const [open, setOpen] = useState(false)
  const { title, detail, mark } = describe(plan, today)
  const commit = async (change: (data: Data, today: string) => Data, text: string) => {
    if (lock.current) return
    lock.current = true; setBusy(true); setResult(undefined)
    const expected = data.revision
    const ok = await save(current => {
      if (current.revision !== expected) throw new Error('Your data changed in another tab. Check the updated preview, then try again.')
      return change(current, today)
    })
    lock.current = false; setBusy(false)
    setResult({ ok, text: ok ? text : 'The plan was not changed. Check the preview and try again.' })
  }
  const sums: [string, number][] = [
    [`Missed on ${count(plan.missed.length, 'day')}`, plan.missedTotal],
    ['Made up since', -plan.madeUp],
    ['Covered by today or locked days', -plan.scheduled],
    ['Not needed to reach your goal', -plan.covered],
    ['Shared over later days', plan.distributed],
    ['No room within your limits', plan.unallocated],
  ]
  return <section className={`training-section optimizer${plan.changed ? ' needs-action' : ''}`} aria-label="Plan optimizer">
    <div className="optimizer-line"><div><h2>{mark && <Icon name="ready" />}{title}</h2>{detail && <p>{detail}</p>}</div>
      {!plan.hasPlan ? today <= '2027-12-31' && <button type="button" className="training-button training-button-primary" onClick={() => navigate('planner')}>Build your plan</button>
        : plan.days.length > 0 || plan.gap > 0 ? <button type="button" className={`training-button${plan.changed && !open ? ' training-button-primary' : ''}`} aria-expanded={open} aria-controls="optimizer-details"
          onClick={() => setOpen(value => !value)}>{open ? 'Hide' : plan.changed ? 'Fix it' : 'Details'}</button> : null}
    </div>
    {open && plan.hasPlan && <div className="unfold" id="optimizer-details"><div>
    {plan.days.length > 0 && <DayTable plan={plan} rows={plan.days.slice(0, 3)} label="Next training days" />}
    {plan.unallocated > 0 && plan.distributed > 0 && <p className="optimizer-note"><strong>{count(plan.unallocated, 'rep')}</strong> {plan.unallocated === 1 ? 'does' : 'do'} not fit within your limits and will stay out of the plan.</p>}
    {(plan.changed || plan.applied > 0) && <div className="optimizer-actions">
      {plan.changed ? <button type="button" className="training-button training-button-primary" disabled={busy}
        onClick={() => void commit(applyCatchUp, plan.distributed ? 'Added reps saved to your plan.' : 'Plan updated.')}>{busy ? 'Saving…' : plan.applied || !plan.distributed ? 'Update plan' : 'Add to plan'}</button>
        : <span className="optimizer-saved"><Icon name="ready" />Saved in your plan</span>}
      {plan.applied > 0 && plan.distributed > 0 && <button type="button" className="training-link-button" disabled={busy}
        onClick={() => void commit(removeCatchUp, 'Added reps removed from later days.')}>Remove added reps</button>}
    </div>}
    {result && <p className={`training-notice is-${result.ok ? 'success' : 'error'}`} role={result.ok ? 'status' : 'alert'}>{result.text}</p>}
    {plan.hasPlan && (plan.missed.length > 0 || plan.days.length > 3) && <details className="fold optimizer-breakdown">
      <summary>See the full breakdown</summary>
      {plan.missed.length > 0 && <>
        <h3>How the total is worked out</h3>
        <dl className="metric-list">{sums.filter(([, value], index) => index === 0 || value !== 0).map(([label, value]) =>
          <div key={label}><dt>{label}</dt><dd>{value < 0 ? signed(value) : fmt(value)}</dd></div>)}</dl>
        <p>Only finished days count. A day marked Low energy or Rest counts at its reduced amount. Extra reps repay earlier misses but are not saved up for later ones.</p>
        <h3>Missed days</h3>
        <div className="chart-table" tabIndex={0} role="group" aria-label="Missed days, scrollable"><table className="optimizer-table" aria-label="Missed days">
          <thead><tr><th scope="col">Day</th><th scope="col">Planned</th><th scope="col">Logged</th><th scope="col">Short</th></tr></thead>
          <tbody>{plan.missed.map(day => <tr key={day.date}><th scope="row">{dayLabel(day.date)}</th><td>{fmt(day.expected)}</td><td>{fmt(day.actual)}</td><td>{fmt(day.short)}</td></tr>)}</tbody>
        </table></div>
      </>}
      {plan.days.length > 0 && <>
        <h3>Every later training day</h3>
        <p>Build is the plan’s own step since the previous training day.{plan.distributed > 0 && ' Added is that day’s share of the missed reps.'} Rest, recovery, edited and locked days are left alone.</p>
        <div className="chart-table" tabIndex={0} role="group" aria-label="Every later training day, scrollable"><DayTable plan={plan} rows={plan.days} label="Every later training day" /></div>
      </>}
    </details>}
    </div></div>}
  </section>
}
