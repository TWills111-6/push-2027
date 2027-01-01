import { useState } from 'react'
import type { AnalyticsSummary } from './analytics.ts'
import { weekKey } from './dates.ts'
import { ENERGY } from './energy.ts'

const format = new Intl.NumberFormat()

interface Row { label: string; saved: number | null; suggested: number | null; actual: number; mark: string; energy: string; note: boolean; counts: number[] }

/** Saved plan, energy-adjusted suggestion and logged reps over time, with the exact values. */
export function EnergyHistory({ stats, today }: { stats: AnalyticsSummary; today: string }) {
  const [weekly, setWeekly] = useState(false)
  const last = today > '2027-12-31' ? '2027-12-31' : today
  const rows: Row[] = today < '2027-01-01' ? [] : weekly
    ? stats.weekly.filter(week => week.label <= weekKey(last)).map(week => ({
      label: week.label, saved: week.target, suggested: week.suggested, actual: week.actual, mark: '', energy: '',
      note: week.recoveryTargetDays > 0, counts: [week.good, week.low, week.rest],
    }))
    : stats.daily.filter(day => day.date <= last).slice(-28).map(day => ({
      label: day.date, saved: day.planned ? day.target : null,
      suggested: day.planned || day.energy === 'rest' ? day.suggested : null, actual: day.actual,
      mark: day.energy ? ENERGY[day.energy].mark : '', energy: day.energy ? ENERGY[day.energy].label : 'Not set',
      note: day.usesRecoveryTarget, counts: [],
    }))
  const scale = Math.max(1, ...rows.flatMap(row => [row.saved ?? 0, row.suggested ?? 0, row.actual]))
  const height = (value: number) => value * 110 / scale
  const step = 448 / Math.max(1, rows.length)
  const shown = (value: number | null) => value === null ? '—' : format.format(value)
  const hasData = rows.some(row => row.actual > 0 || (row.saved ?? 0) > 0 || row.mark || row.counts.some(count => count > 0))
  const reduced = rows.some(row => row.note)
  return <section className="energy-history" aria-labelledby="energy-history-title">
    <h2 className="sr-only" id="energy-history-title">Energy and workload</h2>
    <div className="report-actions energy-range" role="group" aria-label="Energy history range">
      <button type="button" aria-pressed={!weekly} onClick={() => setWeekly(false)}>Last 28 days</button>
      <button type="button" aria-pressed={weekly} onClick={() => setWeekly(true)}>By week</button>
    </div>
    <div className="chart-legend"><span className="is-bar">Saved plan</span><span className="is-tick">Suggested</span><span className="is-bar actual">Logged</span></div>
    {!weekly && <p className="energy-key">Letters under the bars: G good energy, L low energy, R rest.</p>}
    {hasData ? <figure className="chart-figure" aria-hidden="true">
      <svg className="report-chart" viewBox="0 0 480 156">
        <path className="chart-grid" d="M16 24h448M16 79h448M16 134h448" />
        <text className="chart-scale" x="16" y="16">{format.format(scale)} reps</text>
        {rows.map((row, index) => {
          const x = 16 + index * step
          return <g key={row.label}>
            <title>{`${row.label}: saved ${shown(row.saved)}, suggested ${shown(row.suggested)}, logged ${shown(row.actual)}${row.energy ? `, ${row.energy}` : ''}`}</title>
            <rect x={x} y="24" width={step} height="128" fill="transparent" />
            <rect className="comparison-bar" x={x + step * .1} y={134 - height(row.saved ?? 0)} width={step * .8} height={height(row.saved ?? 0)} />
            <rect fill="currentColor" x={x + step * .3} y={134 - height(row.actual)} width={step * .4} height={height(row.actual)} />
            {row.suggested !== null && (row.suggested > 0 || (row.saved ?? 0) > 0 || row.mark === 'R') && <path className="suggested-tick" d={`M${x + step * .05} ${134 - height(row.suggested)}h${step * .9}`} />}
            {row.mark && <text className="energy-mark" x={x + step / 2} y="149" textAnchor="middle">{row.mark}</text>}
          </g>
        })}
      </svg>
      <figcaption className="energy-periods"><span>{rows[0].label}</span><span>{rows[rows.length - 1].label}</span></figcaption>
    </figure> : <p className="chart-empty">No energy choices, plan or logged reps to show yet.</p>}
    {reduced && <p className="energy-key">* Low energy kept the existing recovery target on at least one of these days.</p>}
    <details><summary>View energy data</summary><div className="chart-table" tabIndex={0}>
      <table aria-label="Energy and workload values"><thead><tr><th scope="col">{weekly ? 'Week' : 'Date'}</th>
        {weekly ? <><th scope="col">Good days</th><th scope="col">Low days</th><th scope="col">Rest days</th></> : <th scope="col">Energy</th>}
        <th scope="col">Saved plan</th><th scope="col">Suggested</th><th scope="col">Logged</th></tr></thead>
        <tbody>{[...rows].reverse().map(row => <tr key={row.label}><th scope="row">{row.label}{row.note && ' *'}</th>
          {weekly ? row.counts.map((count, index) => <td key={index}>{count}</td>) : <td>{row.energy}</td>}
          <td>{shown(row.saved)}</td><td>{shown(row.suggested)}</td><td>{shown(row.actual)}</td></tr>)}</tbody></table>
    </div></details>
  </section>
}
