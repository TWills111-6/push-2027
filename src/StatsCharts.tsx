import { useState, type CSSProperties } from 'react'
import { Segmented } from './shared.tsx'
import type { AnalyticsSummary } from './analytics.ts'
import { weekKey } from './dates.ts'

const format = new Intl.NumberFormat()
const compact = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 })
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const shortDate = (key: string) => `${Number(key.slice(8))} ${months[Number(key.slice(5, 7)) - 1]}`

/* Drawn close to phone width so that labels stay about 11px instead of shrinking with the chart. */
const WIDTH = 360, LEFT = 38, RIGHT = 352, TOP = 20, BASE = 168
const y = (value: number, top: number) => BASE - value * (BASE - TOP) / top
/** Round the axis up so its half and full marks are easy numbers. */
function axisTop(value: number) {
  const unit = 10 ** Math.floor(Math.log10(Math.max(4, value)))
  return [1, 1.2, 1.6, 2, 3, 4, 6, 8, 10].map(step => step * unit).find(step => step >= value)!
}
function Axis({ top }: { top: number }) {
  return <>{[0, top / 2, top].map(mark => <g key={mark}>
    <path className="chart-grid" d={`M${LEFT} ${y(mark, top)}H${RIGHT}`} />
    <text className="chart-tick" x={LEFT - 6} y={y(mark, top) + 4} textAnchor="end">{compact.format(mark)}</text>
  </g>)}</>
}

export function ProgressChart({ stats, goal, today }: { stats: AnalyticsSummary; goal: number; today: string }) {
  const last = stats.daily.length - 1
  const now = stats.daily.filter(day => day.date <= today).length - 1
  const top = axisTop(Math.max(goal, stats.projected, stats.annual))
  const x = (index: number) => LEFT + index * (RIGHT - LEFT) / last
  const line = (from: number, to: number, value: (index: number) => number) => stats.daily.slice(from, to + 1)
    .map((_, offset) => `${offset ? 'L' : 'M'}${x(from + offset).toFixed(1)} ${y(value(from + offset), top).toFixed(1)}`).join('')
  const start = Math.max(0, now)
  const done = now < 0 ? 0 : stats.daily[now].cumulative
  const difference = stats.projected - goal
  return <section className="chart-body" aria-labelledby="progress-chart-title">
    <h2 id="progress-chart-title">Annual progress</h2>
    <p className="chart-summary">{goal <= 0 ? `On course for ${format.format(stats.projected)} reps by 31 December.`
      : difference >= 0 ? `Your plan reaches ${format.format(stats.projected)} reps by 31 December.`
        : `Your plan reaches ${format.format(stats.projected)} reps, ${format.format(-difference)} short of your goal.`}</p>
    <div className="chart-legend"><span>Logged</span><span className="comparison">Projected</span>{goal > 0 && <span className="is-goal">Goal</span>}</div>
    <figure className="chart-figure" aria-hidden="true"><svg className="stats-chart" viewBox={`0 0 ${WIDTH} 192`}>
      <Axis top={top} />
      {goal > 0 && <path className="chart-goal" d={`M${LEFT} ${y(goal, top)}H${RIGHT}`} />}
      <g className="chart-wipe">{start < last && <path className="chart-projected" d={line(start, last, index => index === start ? done : stats.daily[index].projected)} />}
      {now >= 0 && <><path className="chart-actual" d={line(0, now, index => stats.daily[index].cumulative)} />
        <circle className="chart-now" cx={x(now)} cy={y(done, top)} r="4.5" /></>}</g>
      {[0, 90, 181, 273].map(index => <text className="chart-tick" key={index} x={x(index)} y="186">{months[Number(stats.daily[index].date.slice(5, 7)) - 1]}</text>)}
      <text className="chart-tick" x={RIGHT} y="186" textAnchor="end">Dec</text>
    </svg></figure>
    <details><summary>View progress data</summary><div className="chart-table" tabIndex={0} role="group" aria-label="Annual progress data, scrollable">
      <table aria-label="Annual progress values"><thead><tr><th scope="col">Date</th><th scope="col">Logged</th><th scope="col">Projected</th></tr></thead>
        <tbody>{stats.daily.map((day, index) => <tr key={day.date}><th scope="row">{day.date}</th><td>{index <= now ? format.format(day.cumulative) : '–'}</td><td>{format.format(day.projected)}</td></tr>)}</tbody></table>
    </div></details>
  </section>
}

type Range = 'days' | 'weeks' | 'months'
const ranges: [Range, string][] = [['days', '14 days'], ['weeks', '8 weeks'], ['months', '12 months']]
interface Bar { label: string; tick: string; actual: number; target: number }

export function VolumeChart({ stats, today }: { stats: AnalyticsSummary; today: string }) {
  const [range, setRange] = useState<Range>('weeks')
  const day = today < '2027-01-01' ? '2027-01-01' : today > '2027-12-31' ? '2027-12-31' : today
  const weekStart = (label: string) => shortDate(stats.daily.find(item => weekKey(item.date) === label)!.date)
  const all = range === 'days' ? stats.daily.map(item => ({ ...item, label: item.date }))
    : range === 'weeks' ? stats.weekly : stats.monthly
  const current = all.findIndex(row => row.label === (range === 'days' ? day : range === 'weeks' ? weekKey(day) : day.slice(0, 7)))
  const shown = range === 'months' ? all : all.slice(Math.max(0, current - (range === 'weeks' ? 7 : 13)), current + 1)
  const bars: Bar[] = shown.map(row => ({ label: row.label, actual: row.actual, target: row.target,
    tick: range === 'days' ? String(Number(row.label.slice(8))) : range === 'weeks' ? weekStart(row.label) : months[Number(row.label.slice(5)) - 1][0] }))
  const now = all[current]
  const top = axisTop(Math.max(...bars.flatMap(bar => [bar.actual, bar.target])))
  const slot = (RIGHT - LEFT) / Math.max(bars.length, range === 'weeks' ? 4 : 1)
  const width = Math.min(30, slot * .72)
  return <section className="chart-body" aria-labelledby="volume-chart-title">
    <h2 id="volume-chart-title">Training volume</h2>
    <p className="chart-summary">{range === 'days' ? 'Today' : range === 'weeks' ? 'This week' : 'This month'}: {format.format(now.actual)} of {format.format(now.target)} planned reps.</p>
    <Segmented small label="Training volume range" options={ranges} value={range} onChange={setRange} />
    <div className="chart-legend"><span className="is-bar actual">Logged</span><span className="is-bar">Planned</span></div>
    {bars.some(bar => bar.actual || bar.target) ? <figure className="chart-figure" aria-hidden="true"><svg className="stats-chart" key={range} viewBox={`0 0 ${WIDTH} 192`}>
      <Axis top={top} />
      {bars.map((bar, index) => {
        const middle = LEFT + slot * (index + .5)
        return <g className="chart-bar" key={bar.label} style={{ '--order': index } as CSSProperties}>
          <title>{`${bar.label}: ${format.format(bar.actual)} logged, ${format.format(bar.target)} planned`}</title>
          <rect className="comparison-bar" x={middle - width / 2} y={y(bar.target, top)} width={width} height={BASE - y(bar.target, top)} rx="3" />
          <rect className="actual-bar" x={middle - width * .3} y={y(bar.actual, top)} width={width * .6} height={BASE - y(bar.actual, top)} rx="2" />
          {range === 'weeks' && bar.actual > 0 && <text className="chart-value" x={middle} y={y(bar.actual, top) - 5} textAnchor="middle">{compact.format(bar.actual)}</text>}
          {(range !== 'weeks' || (bars.length - 1 - index) % 2 === 0) && <text className="chart-tick" x={middle} y="186" textAnchor="middle">{bar.tick}</text>}
        </g>
      })}
    </svg></figure> : <p className="chart-empty">Logged sets and planned reps for this period will show here.</p>}
    <details><summary>View volume data</summary><div className="chart-table" tabIndex={0} role="group" aria-label="Training volume data, scrollable">
      <table aria-label="Training volume values"><thead><tr><th scope="col">{range === 'days' ? 'Date' : range === 'weeks' ? 'Week' : 'Month'}</th><th scope="col">Logged</th><th scope="col">Planned</th></tr></thead>
        <tbody>{all.map(row => <tr key={row.label}><th scope="row">{row.label}</th><td>{format.format(row.actual)}</td><td>{format.format(row.target)}</td></tr>)}</tbody></table>
    </div></details>
  </section>
}
