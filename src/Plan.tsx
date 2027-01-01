import { useMemo, useState } from 'react'
import { addedReps, replacePlan } from './catchUp.ts'
import { isChallengeDate } from './dates.ts'
import { continueFrom, makePlan } from './planner.ts'
import { Icon } from './Presentation.tsx'
import { dateLabel, dayNames, Field, fmt, monthNames, Notice, numberOr, Page, repsFor, Section, useQueuedSave, type ScreenProps } from './shared.tsx'
import { MILESTONES, MODELS, type Model, type PlanResult, type Settings } from './types.ts'

const modelNames: Record<Model, string> = {
  constant: 'Steady', linear: 'Linear build', weekly: 'Weekly waves', nonlinear: 'Nonlinear',
  custom: 'Custom', adaptive: 'Adaptive', recovery: 'Recovery led', monthly: 'Monthly shape',
}
const modelHelp: Record<Model, string> = {
  constant: 'Keep training days close to one steady daily target.',
  linear: 'Start at your daily start and add the increase each training day, holding level once the plan reaches your goal.',
  weekly: 'Shape volume in weekly waves around your available days.',
  nonlinear: 'Vary sessions while keeping the overall goal in view.',
  custom: 'Use the targets you enter on individual calendar dates.',
  adaptive: 'Adjust the plan around your recent training history.',
  recovery: 'Leave room for recovery ranges and a lighter fourth week.',
  monthly: 'Use the monthly totals in Advanced.',
}
function PlanSummary({ result }: { result: PlanResult }) {
  return <div className="training-plan-summary"><div><strong>{fmt(result.projected)}</strong><span>projected total</span></div><div><strong>{fmt(result.shortfall)}</strong><span>short of goal</span></div><div><strong>{fmt(result.remainingTrainingDays)}</strong><span>training days left</span></div>{result.conflicts.length > 0 && <div className="training-plan-conflicts"><strong>Needs attention</strong><ul>{result.conflicts.map((conflict, index) => <li key={`${conflict}-${index}`}>{conflict}</li>)}</ul></div>}</div>
}

type Update = (patch: Partial<Settings>) => void
function NumberField({ label, help, value, min = 0, onChange }: { label: string; help?: string; value: number; min?: number; onChange: (value: number) => void }) {
  return <Field label={label} help={help}><input type="number" inputMode="numeric" min={min} step="1" value={value} onChange={event => onChange(Math.max(0, numberOr(event.target.value)))} /></Field>
}

function Recovery({ settings, update, today }: { settings: Settings; update: Update; today: string }) {
  const first = isChallengeDate(today) ? today : '2027-01-01'
  const [start, setStart] = useState(first)
  const [end, setEnd] = useState(first)
  const [percent, setPercent] = useState('50')
  const [notice, setNotice] = useState<{ ok: boolean; text: string }>()
  const add = () => {
    if (!isChallengeDate(start) || !isChallengeDate(end) || end < start) { setNotice({ ok: false, text: 'Choose 2027 dates with the end on or after the start.' }); return }
    const amount = numberOr(percent, NaN)
    if (!Number.isInteger(amount) || amount < 0 || amount > 100) { setNotice({ ok: false, text: 'Recovery intensity must be between 0 and 100%.' }); return }
    update({ recovery: [...settings.recovery, { start, end, percent: amount }] })
    setNotice({ ok: true, text: 'Recovery range added.' })
  }
  return <div className="plan-group"><h3>Easier weeks and pauses</h3><p>0% pauses training for those dates.</p>
    <div className="training-form-grid"><Field label="Start"><input type="date" min="2027-01-01" max="2027-12-31" value={start} onChange={event => setStart(event.target.value)} /></Field>
      <Field label="End"><input type="date" min="2027-01-01" max="2027-12-31" value={end} onChange={event => setEnd(event.target.value)} /></Field>
      <Field label="Training intensity (%)"><input type="number" min="0" max="100" value={percent} onChange={event => setPercent(event.target.value)} /></Field></div>
    <button type="button" className="training-button" onClick={add}>Add recovery range</button>
    {settings.recovery.length > 0 && <ul className="training-recovery-list">{settings.recovery.map((range, index) => <li key={`${range.start}-${range.end}-${index}`}>
      <span>{dateLabel(range.start, { month: 'short', day: 'numeric' })} – {dateLabel(range.end, { month: 'short', day: 'numeric', year: 'numeric' })} · {range.percent}%</span>
      <button type="button" className="training-link-button" onClick={() => { update({ recovery: settings.recovery.filter((_, i) => i !== index) }); setNotice({ ok: true, text: 'Recovery range removed.' }) }}>Remove</button></li>)}</ul>}
    {notice && <Notice kind={notice.ok ? 'success' : 'error'}>{notice.text}</Notice>}
  </div>
}

export function Planner(props: ScreenProps) {
  const { data, today } = props
  const save = useQueuedSave(props.save)
  const [draft, setDraft] = useState<Settings>(() => continueFrom(data, today))
  const [carriedOn] = useState(draft.baseline > data.settings.baseline ? draft.baseline : 0)
  const [result, setResult] = useState<{ ok: boolean; text: string }>()
  const [busy, setBusy] = useState(false)
  const [confirmedRevision, setConfirmedRevision] = useState(-1)
  const [advancedOpen] = useState(!data.settings.dailyLimit || !data.settings.weeklyLimit)
  const revision = data.revision
  const confirmed = confirmedRevision === revision
  const plan = useMemo(() => makePlan({ ...data, settings: draft }, today), [data, draft, today])
  const savedByDate = useMemo(() => new Map(data.plan.map(day => [day.date, day])), [data.plan])
  const differences = plan.days.filter(day => savedByDate.get(day.date)?.target !== day.target || savedByDate.get(day.date)?.kind !== day.kind)
  const upcomingExtra = data.plan.reduce((total, day) => day.date >= today ? total + addedReps(data, day) : total, 0)
  const ready = draft.baseline > 0 && draft.dailyLimit > 0 && draft.weeklyLimit > 0
  const update: Update = patch => { setDraft(current => ({ ...current, ...patch })); setConfirmedRevision(-1); setResult(undefined) }
  // A steady plan ignores the increase, so entering one starts a linear build, and clearing it goes back.
  const setIncrease = (increment: number) => update({ increment,
    model: draft.model === 'constant' && increment > 0 ? 'linear' : draft.model === 'linear' && !increment ? 'constant' : draft.model })
  const commit = async (change: Parameters<typeof save>[0], text: string) => {
    setBusy(true)
    const ok = await save(current => {
      if (current.revision !== revision) throw new Error('Your data changed in another tab. Check the latest plan, then confirm again.')
      return change(current)
    })
    setBusy(false)
    setResult({ ok, text: ok ? text : 'Nothing was saved because your data changed while this was open. Check the plan and confirm again.' })
  }
  const monthTotal = (index: number) => plan.days.filter(day => Number(day.date.slice(5, 7)) === index + 1).reduce((sum, day) => sum + day.target, 0)
  const monthMismatch = draft.model === 'monthly' && draft.monthly.some((target, index) => target > 0 && monthTotal(index) !== target)
  const weekly = draft.model === 'weekly' || draft.model === 'adaptive'
  return <Page title="Plan">
    <Section title="Your plan" className="plan-basics">
      <div className="plan-goal"><NumberField label="Annual goal" value={draft.goal} onChange={goal => update({ goal })} />
        <div className="chips" role="group" aria-label="Milestone goals">{MILESTONES.map(([name, amount]) => <button type="button" title={name} aria-label={`${name} goal, ${fmt(amount)} reps`} aria-pressed={draft.goal === amount} key={amount} onClick={() => update({ goal: amount })}>{Math.round(amount / 1000)}K</button>)}</div></div>
      <div className="training-form-grid plan-pair">
        <NumberField label="Daily start" help={carriedOn && draft.baseline === carriedOn ? `Carries on from your current level. You began at ${fmt(data.settings.baseline)}.` : undefined} value={draft.baseline} onChange={baseline => update({ baseline })} />
        <NumberField label={weekly ? 'Weekly increase' : 'Daily increase'} value={draft.increment} onChange={setIncrease} />
      </div>
      <fieldset className="training-fieldset"><legend>Rest days</legend><div className="training-weekday-options">{[1, 2, 3, 4, 5, 6, 0].map(index => <label key={index}><input type="checkbox" checked={draft.restDays.includes(index)}
        onChange={event => update({ restDays: event.target.checked ? [...new Set([...draft.restDays, index])].sort() : draft.restDays.filter(day => day !== index) })} /><span>{dayNames[index]}</span></label>)}</div></fieldset>
      <details className="fold plan-advanced" open={advancedOpen}><summary><span>Advanced</span><small>{draft.dailyLimit && draft.weeklyLimit ? `${modelNames[draft.model]} · up to ${fmt(draft.dailyLimit)} a day` : 'Set your limits'}</small></summary>
        <div className="plan-group"><h3>Limits</h3><p>The plan never goes above these. Both are needed to build one.</p><div className="training-form-grid plan-pair">
          <NumberField label="Daily limit" min={1} value={draft.dailyLimit} onChange={dailyLimit => update({ dailyLimit })} />
          <NumberField label="Weekly limit" min={1} value={draft.weeklyLimit} onChange={weeklyLimit => update({ weeklyLimit })} /></div></div>
        <div className="plan-group"><h3>Plan style</h3><Field label="Training model" help={modelHelp[draft.model]}><select value={draft.model} onChange={event => update({ model: event.target.value as Model })}>{MODELS.map(model => <option value={model} key={model}>{modelNames[model]}</option>)}</select></Field>
          {draft.model === 'monthly' && <div className="training-month-grid">{monthNames.map((name, index) => <NumberField label={`${name} target (reps)`} key={name} value={draft.monthly[index] ?? 0}
            onChange={value => update({ monthly: draft.monthly.map((old, i) => i === index ? value : old) })} />)}</div>}</div>
        <Recovery settings={draft} update={update} today={today} />
      </details>
    </Section>
    <Section title="New schedule" detail={!ready ? 'Enter a daily start and both limits to see your schedule.' : differences.length ? `${fmt(differences.length)} days would change.` : 'This matches your saved plan.'} className="plan-result">
      {ready && <PlanSummary result={plan} />}
      {upcomingExtra > 0 && <Notice>The saved plan includes {fmt(upcomingExtra)} added reps for missed days. A new plan starts without them, and Today works out again what is still needed.</Notice>}
      {monthMismatch && <Notice>One or more monthly totals cannot fit the current rest days or limits.</Notice>}
      <details className="fold"><summary>Compare the next four weeks</summary><div className="training-compare-wrap"><table className="training-compare"><caption className="sr-only">Saved and proposed targets for the next four weeks</caption>
        <thead><tr><th scope="col">Date</th><th scope="col">Saved</th><th scope="col">New</th><th scope="col">Logged</th><th scope="col">Type</th></tr></thead>
        <tbody>{plan.days.filter(day => day.date >= today).slice(0, 28).map(day => <tr key={day.date}><th scope="row">{dateLabel(day.date, { weekday: 'short', month: 'short', day: 'numeric' })}</th><td>{fmt(savedByDate.get(day.date)?.target ?? 0)}</td><td>{fmt(day.target)}</td><td>{fmt(repsFor(data, day.date))}</td><td>{data.overrides[day.date]?.locked ? 'locked' : day.kind}</td></tr>)}</tbody></table></div></details>
      <details className="fold"><summary>Month by month</summary><div className="training-month-overview">{monthNames.map((name, index) => <div className="training-month-total" key={name}><span>{name.slice(0, 3)}</span><strong>{fmt(monthTotal(index))}</strong></div>)}</div></details>
      <div className="training-confirm"><label className="training-confirm-check"><input type="checkbox" checked={confirmed} onChange={event => setConfirmedRevision(event.target.checked ? revision : -1)} /><span>I reviewed the comparison. Replace my saved plan, except locked days.</span></label>
        <button className="training-button training-button-primary" type="button" disabled={busy || !confirmed || plan.conflicts.length > 0 || !ready}
          onClick={() => void commit(current => replacePlan(current, structuredClone(draft), plan.days, today), 'Plan confirmed and saved.')}>{busy ? 'Saving…' : 'Confirm and apply plan'}</button>
        {draft.goal !== data.settings.goal && <button type="button" className="training-link-button" disabled={busy}
          onClick={() => void commit(current => ({ ...current, settings: { ...current.settings, goal: draft.goal } }), 'Annual goal saved. Your daily targets have not changed.')}>Save the goal only</button>}</div>
      {result && <Notice kind={result.ok ? 'success' : 'error'}>{result.ok && <Icon name="ready" />}{result.text}</Notice>}
    </Section>
  </Page>
}
