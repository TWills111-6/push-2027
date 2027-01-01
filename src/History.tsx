import { useState } from 'react'
import { isChallengeDate, weekKey } from './dates.ts'
import { ENERGY, workload } from './energy.ts'
import { applyCalendarChanges } from './planner.ts'
import { Icon } from './Presentation.tsx'
import { currentDay, currentTarget, dateLabel, dayNames, EnergyPicker, Field, fmt, isAdjusted, monthNames, Notice, numberOr, Page,
  RecordList, recordsFor, repsFor, Section, useQueuedSave, type ScreenProps } from './shared.tsx'

export function Calendar(props: ScreenProps) {
  const { data, today, selected, select, openQuickLog } = props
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
  return <Page title="History">
    <div className="calendar-legend"><span className="legend-complete">Completed</span><span className="legend-planned">Planned</span><span className="legend-rest">Rest</span></div>
    <section className="training-calendar"><div className="training-calendar-head"><button className="training-button training-button-quiet" type="button" aria-label="Previous month" onClick={() => changeMonth(-1)} disabled={month === '2026-01'}><Icon name="left" /></button><div><h2>{monthNames[monthNumber - 1]} {year}</h2>
      <label>Year <select value={year} onChange={event => setMonth(event.target.value + month.slice(4))}>
        {[2026, 2027, 2028].map(value => <option key={value}>{value}</option>)}
      </select></label></div><button className="training-button training-button-quiet" type="button" aria-label="Next month" onClick={() => changeMonth(1)} disabled={month === '2028-12'}><Icon name="right" /></button></div><div className="training-calendar-grid" role="group" aria-label={`${monthNames[monthNumber - 1]} ${year}`}><div className="training-calendar-weekdays" aria-hidden="true">{[...dayNames.slice(1), dayNames[0]].map(name => <span key={name}>{name}</span>)}</div><div className="training-calendar-days" key={month}>{Array.from({ length: padding }, (_, i) => <span className="training-calendar-blank" key={`pad-${i}`} />)}{days.map(day => {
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
    <Section className="calendar-selection" title={dateLabel(selected)} detail={`${fmt(repsFor(data, selected))} reps logged · ${data.overrides[selected]?.locked ? 'target locked' : 'target movable'} · ${weekKey(selected)}`}><div className="training-selected-day"><div><span>Target</span><strong>{currentTarget(data, selected) ? `${fmt(currentTarget(data, selected))} reps` : 'Rest'}</strong></div><div><span>Suggested</span><strong>{selectedLoad.suggested === null ? '-' : fmt(selectedLoad.suggested)}</strong></div><div><span>Logged</span><strong>{fmt(repsFor(data, selected))}</strong></div><div><span>Remaining</span><strong>{fmt(Math.max(0, (selectedLoad.suggested ?? 0) - repsFor(data, selected)))}</strong></div><div><span>Plan type</span><strong>{currentDay(data, selected)?.kind ?? 'custom'}</strong></div><div><span>Status</span><strong>{selectedLoad.energy === 'rest' ? 'Rest (your choice)' : selected < today ? (!selectedLoad.suggested ? 'Rest or unplanned' : repsFor(data, selected) >= selectedLoad.suggested ? 'Complete' : 'Missed / partial') : 'Upcoming'}</strong></div><div className="training-inline-actions">{isChallengeDate(selected) && selected <= today && <button type="button" className="training-button training-button-primary" onClick={openQuickLog}><Icon name="plus" />Add set</button>}<button type="button" className="training-button training-button-quiet" aria-label={`${data.overrides[selected]?.locked ? 'Unlock' : 'Lock'} ${dateLabel(selected)}`} disabled={busy || selected < today} onClick={() => void toggleLock(selected)}>{data.overrides[selected]?.locked ? 'Unlock target' : 'Lock target'}</button><button type="button" className="training-button training-button-quiet" onClick={() => setMove(value => !value)} disabled={selected < today}>Move target</button><button type="button" className="training-button training-button-quiet" onClick={() => { setMessage(''); void setTarget(selected) }} disabled={busy || selected < today}>Edit target</button></div></div>{isChallengeDate(selected) && selected <= today && <div className="energy-picker-block"><h3>Energy level</h3><EnergyPicker key={selected} data={data} day={selected} save={save} /></div>}{move && <div className="training-move-row"><Field label="Move to date"><input type="date" min={today} max="2027-12-31" value={today > selected ? today : selected} onChange={event => { if (event.target.value) void moveTarget(selected, event.target.value) }} /></Field><p>Moving sets the selected day to rest and adds its target to the destination.</p></div>}</Section>
    {recordsFor(data, selected).length > 0 && <Section title="Logged sets"><RecordList key={selected} records={recordsFor(data, selected)} save={save} /></Section>}
    {message && <Notice kind={message.includes('could not') || message.startsWith('Enter') ? 'error' : 'success'}>{message}</Notice>}
  </Page>
}
