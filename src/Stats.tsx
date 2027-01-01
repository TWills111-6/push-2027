import { useMemo, useState, type ReactNode } from 'react'
import { summarize } from './analytics.ts'
import { EnergyHistory } from './EnergyHistory.tsx'
import { Odometer } from './Motion.tsx'
import { Icon, ScreenHeading } from './Presentation.tsx'
import { Segmented, type ScreenProps } from './shared.tsx'
import { ProgressChart, VolumeChart } from './StatsCharts.tsx'
import { MILESTONES } from './types.ts'

const format = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 })
type Point = { label: string; actual: number; comparison?: number }
function Chart({ title, points, actualLabel, comparisonLabel, bars = false }: {
  title: string; points: Point[]; actualLabel: string; comparisonLabel?: string; bars?: boolean
}) {
  const scale = Math.max(1, ...points.flatMap(point => [point.actual, point.comparison ?? 0]))
  const height = (value: number) => value * 116 / scale
  const line = (series: 'actual' | 'comparison') => points.map((point, index) =>
    [16 + index * 448 / Math.max(1, points.length - 1), 134 - height(point[series] ?? 0)].join(',')).join(' ')
  const step = 448 / Math.max(1, points.length)
  const hasVolume = points.some(point => point.actual > 0 || (point.comparison ?? 0) > 0)
  return <section className="chart-body">
    <h3>{title}</h3>
    <div className="chart-legend"><span className={bars ? "is-bar actual" : undefined}>{actualLabel}</span>{comparisonLabel && <span className={bars ? "comparison is-bar" : "comparison"}>{comparisonLabel}</span>}</div>
    {hasVolume ? <figure className="chart-figure" aria-hidden="true"><svg className="report-chart" viewBox="0 0 480 152" aria-hidden="true">
      <path className="chart-grid" d="M16 18h448M16 47h448M16 76h448M16 105h448M16 134h448" />
      {bars ? points.map((point, index) => {
        const x = 16 + index * step
        return <g key={point.label}>
          {comparisonLabel && <rect className="comparison-bar" x={x + step * .12} y={134 - height(point.comparison ?? 0)}
            width={step * .76} height={height(point.comparison ?? 0)} rx="1" />}
          <rect fill="currentColor" x={x + step * .32} y={134 - height(point.actual)}
            width={step * .36} height={height(point.actual)} rx="1" />
        </g>
      }) : <>
        {comparisonLabel && <polyline className="secondary" points={line('comparison')} />}
        <polyline points={line('actual')} fill="none" stroke="currentColor" strokeWidth="2.5" />
      </>}
    </svg><figcaption className="chart-periods"><span>Jan</span><span>Apr</span><span>Jul</span><span>Oct</span><span>Dec</span></figcaption>
    </figure> : <p className="chart-empty">No repetitions to show for this series yet.</p>}
    <details><summary>View chart data</summary><div className="chart-table" tabIndex={0}>
      <table><thead><tr><th scope="col">Period</th><th scope="col">{actualLabel}</th>{comparisonLabel && <th scope="col">{comparisonLabel}</th>}</tr></thead>
      <tbody>{points.map(point => <tr key={point.label}><th scope="row">{point.label}</th><td>{format.format(point.actual)}</td>
        {comparisonLabel && <td>{format.format(point.comparison ?? 0)}</td>}</tr>)}</tbody></table>
    </div></details>
  </section>
}

function MetricList({ values }: { values: [string, ReactNode][] }) {
  return <dl className="metric-list">{values.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
}
function recordTotal(value: unknown): ReactNode {
  if (typeof value === 'number') return format.format(value)
  if (value && typeof value === 'object') {
    for (const key of ['total', 'reps', 'actual']) {
      const total = (value as Record<string, unknown>)[key]
      if (typeof total === 'number') return format.format(total)
    }
  }
  return '—'
}

export function Analytics({ data, today }: ScreenProps) {
  const stats = useMemo(() => summarize(data, today), [data, today])
  const [view, setView] = useState<'progress' | 'volume'>('progress')
  const [more, setMore] = useState(false)
  const next = MILESTONES.find(([, goal]) => stats.annual < goal)
  return <div className="report-page">
    <ScreenHeading title="Stats" />
    <section className="stats-hero"><h2 className="sr-only">Total reps</h2><strong><Odometer value={stats.annual} /></strong>
      <dl className="stats-key"><div><dt>Of goal</dt><dd>{format.format(stats.progress)}%</dd></div>
        <div><dt>Daily average</dt><dd>{format.format(Math.round(stats.dailyAverage))}</dd></div>
        <div><dt>Streak</dt><dd>{stats.currentStreak} {stats.currentStreak === 1 ? 'day' : 'days'}</dd></div></dl>
    </section>
    <div className="panel stats-main">
      <Segmented label="Graph" options={[['progress', 'Progress'], ['volume', 'Volume']] as const} value={view} onChange={setView} />
      {view === 'progress' ? <ProgressChart stats={stats} goal={data.settings.goal} today={today} /> : <VolumeChart stats={stats} today={today} />}
    </div>
    <section className="panel stats-milestones" aria-labelledby="milestones-title"><h2 id="milestones-title">{next ? `Next: ${next[0]}` : 'Every milestone reached'}</h2>
      {next && <><div className="bar" role="progressbar" aria-label={`${next[0]} milestone progress`} aria-valuemin={0} aria-valuemax={next[1]} aria-valuenow={stats.annual}><i style={{ width: `${stats.annual / next[1] * 100}%` }} /></div>
        <p>{format.format(next[1] - stats.annual)} reps to {format.format(next[1])}</p></>}
      <ul className="badges">{MILESTONES.map(([name, threshold]) => {
        const earned = stats.annual >= threshold
        const date = stats.daily.find(day => day.cumulative >= threshold)?.date
        return <li key={name} className={earned ? 'is-earned' : undefined}><Icon name={earned ? 'achievements' : 'goal'} /><strong>{name}</strong><small>{earned ? date : format.format(threshold)}</small></li>
      })}</ul>
    </section>
    <details className="panel fold stats-more" onToggle={event => { if (event.target === event.currentTarget) setMore(event.currentTarget.open) }}><summary>More stats</summary>{more && <div className="stats-sections">
      <EnergyHistory stats={stats} today={today} />
      <section aria-labelledby="totals-title"><h2 id="totals-title">Totals and records</h2><div className="report-grid">
        <MetricList values={[
          ['Completed', format.format(stats.annual)], ['Remaining', format.format(stats.remaining)], ['Projected at year end', format.format(stats.projected)],
          ['Estimated goal date', stats.estimatedDate ?? 'Beyond current projection'], ['Weekly average', format.format(stats.weeklyAverage)], ['Monthly average', format.format(stats.monthlyAverage)]
        ]} />
        <MetricList values={[
          ['Training days', stats.trainingDays], ['Scheduled rest days', stats.restDays], ['Longest training streak', stats.longestStreak],
          ['Highest day', recordTotal(stats.highestDay)], ['Highest set', recordTotal(stats.highestSet)],
          ['Highest week', recordTotal(stats.weeklyRecord)], ['Highest month', recordTotal(stats.monthlyRecord)]
        ]} /></div></section>
      <section aria-labelledby="year-title"><h2 id="year-title">Full year</h2><div className="report-grid">
        <Chart bars title="Weekly volume" points={stats.weekly.map(row => ({ ...row, comparison: row.target }))} actualLabel="Completed" comparisonLabel="Planned" />
        <Chart title="Daily repetitions" points={stats.daily.map(day => ({ ...day, label: day.date }))} actualLabel="Completed" />
        <Chart title="Planned training volume" points={stats.daily.map(day => ({ label: day.date, actual: day.target }))} actualLabel="Daily target" />
      </div></section>
    </div>}</details>
  </div>
}
