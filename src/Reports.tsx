import { useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { weekKey } from './dates.ts'
import { summarize } from './analytics.ts'
import { exportCsv, exportJson, parseBackup } from './backup.ts'
import { requestPersistence } from './storage.ts'
import { MILESTONES, type Data, type Settings } from './types.ts'
import type { ScreenProps } from './main.tsx'
import { Icon, ScreenHeading } from './Presentation.tsx'
import { EnergyHistory } from './EnergyHistory.tsx'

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
  return <section className="panel chart-panel">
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
  const daily = stats.daily.map(day => ({ ...day, label: day.date }))
  const currentWeek = weekKey(today < '2027-01-01' ? '2027-01-01' : today > '2027-12-31' ? '2027-12-31' : today)
  const latestWeeks = stats.weekly.filter(row => row.label <= currentWeek).slice(-8)
  const periods = (rows: { label: string; actual: number; target: number }[]) =>
    rows.map(row => ({ ...row, comparison: row.target }))
  return <div className="report-page">
    <ScreenHeading title="Analytics" intro="Review your recorded volume and how it tracks against the plan. Projections assume you complete future sessions." />
    <section className="stats-hero"><h2>Total reps</h2><strong>{format.format(stats.annual)}</strong><p>All time (2027)</p></section>
    <div className="report-grid stats-first">
      <Chart title="Actual versus projected progress" points={daily.map(day => ({label: day.date, actual: day.cumulative, comparison: day.projected}))} actualLabel="Actual" comparisonLabel="Projected" />
      <Chart bars title="Weekly volume" points={periods(latestWeeks)} actualLabel="Completed" comparisonLabel="Planned" />
    </div>
    <EnergyHistory stats={stats} today={today} />
    <section className="panel stats-milestones"><h2>Milestones</h2>
      <ul>{MILESTONES.map(([name, goal]) => <li key={goal}><span><Icon name={stats.annual >= goal ? 'ready' : 'goal'} /> {name}</span>
        <span>{stats.annual >= goal ? 'Reached' : `${format.format(goal - stats.annual)} reps to go`}</span></li>)}</ul>
      <a href="#achievements">All achievements</a>
    </section>
    <div className="report-grid">
      <section className="panel"><h2>Annual progress</h2><MetricList values={[
        ['Completed', format.format(stats.annual)], ['Goal completed', format.format(stats.progress) + '%'],
        ['Remaining', format.format(stats.remaining)], ['Projected at year end', format.format(stats.projected)],
        ['Estimated goal date', stats.estimatedDate ?? 'Beyond current projection']
      ]} /></section>
      <section className="panel"><h2>Training totals</h2><MetricList values={[
        ['Daily average', format.format(stats.dailyAverage)], ['Weekly average', format.format(stats.weeklyAverage)],
        ['Monthly average', format.format(stats.monthlyAverage)], ['Training days', stats.trainingDays],
        ['Scheduled rest days', stats.restDays], ['Current training streak', stats.currentStreak],
        ['Longest training streak', stats.longestStreak]
      ]} /></section>
      <section className="panel"><h2>Personal records</h2><MetricList values={[
        ['Highest day', recordTotal(stats.highestDay)], ['Highest set', recordTotal(stats.highestSet)],
        ['Highest week', recordTotal(stats.weeklyRecord)], ['Highest month', recordTotal(stats.monthlyRecord)]
      ]} /></section>
    </div>
    <h2 className="report-section-title">Volume charts</h2>
    <div className="report-grid">
      <Chart title="Annual cumulative progress" points={daily.map(day => ({label: day.date, actual: day.cumulative}))} actualLabel="Cumulative actual" />

      <Chart bars title="Full-year weekly volume" points={periods(stats.weekly)} actualLabel="Completed" comparisonLabel="Planned" />
      <Chart bars title="Monthly totals" points={periods(stats.monthly)} actualLabel="Completed" comparisonLabel="Planned" />
      <Chart title="Daily repetitions" points={daily} actualLabel="Completed" />
      <Chart title="Planned training volume" points={daily.map(day => ({label: day.date, actual: day.target}))} actualLabel="Daily target" />
    </div>
  </div>
}
export function Achievements({ data, today }: ScreenProps) {
  const stats = useMemo(() => summarize(data, today), [data, today])
  const earned = MILESTONES.filter(([, threshold]) => stats.annual >= threshold).length
  return <div className="report-page">
    <ScreenHeading title="Achievements" intro={`${earned} of ${MILESTONES.length} milestones earned \u00b7 ${format.format(stats.annual)} challenge reps logged`} />
    <div className="report-grid">{MILESTONES.map(([name, threshold]) => {
      const achieved = stats.annual >= threshold
      const date = stats.daily.find(day => day.cumulative >= threshold)?.date
      return <section className={`panel milestone${achieved ? ' is-achieved' : ''}`} key={name}>
        <span className="milestone-mark"><Icon name={achieved ? 'achievements' : 'goal'} /></span>
        <h2>{name}</h2><p>{format.format(threshold)} push-ups</p>
        <progress aria-label={name + ' milestone progress'} max={threshold} value={Math.min(stats.annual, threshold)} />
        <p className="milestone-state">{achieved ? 'Achieved ' + (date ?? '') : format.format(threshold - stats.annual) + ' reps remaining'}</p>
      </section>
    })}</div>
  </div>
}

export function SettingsScreen({ data, save, navigate }: ScreenProps) {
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
    <ScreenHeading title="Settings" intro="Choose how the app looks, how you log sets, and when it reminds you to back up your data." />
    <div className="report-workspace">
      <section className="panel setting-fields">
        <h2>App preferences</h2>
        <label>Appearance<select value={data.settings.theme} onChange={event => void setting({ theme: event.target.value as Settings['theme'] })}>
          <option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option>
        </select></label>
        <label>Backup reminder<select value={data.settings.backupDays} onChange={event => void setting({ backupDays: Number(event.target.value) })}>
          {[0, 7, 14, 30, 60].map(days => <option key={days} value={days}>{days ? 'Every ' + days + ' days' : 'Off'}</option>)}
          {![0, 7, 14, 30, 60].includes(data.settings.backupDays) && <option value={data.settings.backupDays}>Every {data.settings.backupDays} days</option>}
        </select></label>
      </section>
      <section className="panel setting-fields">
        <h2>Quick logging</h2>
        <form className="setting-fields" onSubmit={savePresets}><label>Quick-add presets (comma separated)
          <input value={presets} onChange={event => setPresets(event.target.value)} required /></label>
          {error && <p className="report-error" role="alert">{error}</p>}
          <button className="training-button training-button-primary">Save presets</button>
        </form>
      </section>
      <section className="panel setting-fields">
        <h2>Training preferences</h2><p>Set your workload limits and schedule recovery in Planner.</p>
        <button className="training-button" onClick={() => navigate('planner')}>Training limits and recovery</button>
      </section>
    </div>
    {notice && <p className="training-notice is-success" role="status">{notice}</p>}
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
export function Backup({ data, today, save }: ScreenProps) {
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
  return <div className="report-page">
    <ScreenHeading title="Backup and restoration" intro="Save a copy of your progress so you can restore it when you switch devices or clear your browser." />
    <div className="report-workspace">
      <section className="panel">
        <h2>Export your data</h2>
        <p>Save the full JSON backup outside this browser. Use CSV to review individual sets in a spreadsheet.</p>
        <p className="backup-last">Last backup download <strong>{data.lastBackup ? new Date(data.lastBackup).toLocaleDateString() : 'None yet'}</strong></p>
        <div className="report-actions">
          <button className="training-button training-button-primary" onClick={() => void json()}>Download JSON backup</button>
          <button onClick={() => download(exportCsv(data), 'text/csv;charset=utf-8', 'push-2027-sets.csv')}>Download sets CSV</button>
        </div>
      </section>
      <section className="panel"><h2>Restore a JSON backup</h2>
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
        <h2>Browser storage</h2><p>Ask the browser to keep your local training data when it frees up space.</p>
        <button onClick={() => void requestPersistence().then(granted => setNotice(granted ? 'Browser storage persistence granted.' :
          'Browser storage persistence is unavailable. Keep a JSON backup.')).catch(() => setNotice('Could not request storage persistence.'))}>Request persistent storage</button>
      </section>
    </div>
    {notice && <p className="training-notice is-success" role="status">{notice}</p>}
  </div>
}
