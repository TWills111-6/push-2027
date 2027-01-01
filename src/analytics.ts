import { MILESTONES, type Data } from './types.ts'
import { dateKeys, isChallengeDate, weekKey } from './dates.ts'
import { workload, type Energy } from './energy.ts'

export interface BucketSummary {
  label: string; actual: number; target: number
  suggested: number; good: number; low: number; rest: number; recoveryTargetDays: number
}
export interface DailySummary {
  date: string; actual: number; target: number; cumulative: number; projected: number
  planned: boolean; suggested: number; energy?: Energy; usesRecoveryTarget: boolean
}
export interface AnalyticsSummary {
  annual: number; progress: number; remaining: number; dailyAverage: number; weeklyAverage: number; monthlyAverage: number
  currentStreak: number; longestStreak: number; highestDay: { date: string; reps: number } | null
  highestSet: { date: string; reps: number; id: string } | null; weeklyRecord: BucketSummary | null; monthlyRecord: BucketSummary | null
  projected: number; estimatedDate: string | null; milestoneDates: Record<string, string | null>; trainingDays: number; restDays: number
  daily: DailySummary[]; weekly: BucketSummary[]; monthly: BucketSummary[]
}

const n = (v: number) => Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0
const monthLabel = (key: string) => key.slice(0, 7)

export function summarize(data: Data, asOf: string): AnalyticsSummary {
  const keys = dateKeys(), cutoff = asOf
  const actuals = new Map<string, number>()
  for (const s of data.sets ?? []) if (isChallengeDate(s.date)) actuals.set(s.date, (actuals.get(s.date) ?? 0) + n(s.reps))
  const plan = new Map(data.plan.map(d => [d.date, d]))
  const rest = new Set(data.plan.filter(day => day.kind !== 'training' && day.target === 0).map(day => day.date))
  const days = keys.map(date => {
    const planned = plan.get(date)
    const { suggested, energy, usesRecoveryTarget } = workload(data, date, planned ?? null)
    return { date, actual: actuals.get(date) ?? 0, target: n(planned?.target ?? 0), planned: !!planned,
      suggested: n(suggested ?? 0), energy, usesRecoveryTarget }
  })
  let cumulative = 0
  const known = days.filter(d => d.date <= cutoff)
  const passedActual = known.reduce((a, d) => a + d.actual, 0)
  let remainingPlan = 0
  const daily: DailySummary[] = days.map(day => {
    cumulative += day.actual
    if (day.date >= cutoff) remainingPlan += Math.max(0, day.target - day.actual)
    return { ...day, cumulative, projected: day.date < cutoff ? cumulative : passedActual + remainingPlan }
  })
  const projected = passedActual + remainingPlan
  const weekMap = new Map<string, BucketSummary>(), monthMap = new Map<string, BucketSummary>()
  for (const d of days) {
    const wk = weekKey(d.date), mo = monthLabel(d.date)
    for (const [map, label] of [[weekMap, wk], [monthMap, mo]] as const) {
      const b = map.get(label) ?? { label, actual: 0, target: 0, suggested: 0, good: 0, low: 0, rest: 0, recoveryTargetDays: 0 }
      b.actual += d.actual; b.target += d.target; b.suggested += d.suggested
      if (d.energy === 'ready') b.good++
      else if (d.energy === 'reduce') b.low++
      else if (d.energy === 'rest') b.rest++
      if (d.usesRecoveryTarget) b.recoveryTargetDays++
      map.set(label, b)
    }
  }
  const weekly = [...weekMap.values()], monthly = [...monthMap.values()]
  const highestDay = days.reduce<{ date: string; reps: number } | null>((best, d) => d.actual > (best?.reps ?? 0) ? { date: d.date, reps: d.actual } : best, null)
  const highestSet = (data.sets ?? []).filter(s => isChallengeDate(s.date)).reduce<{ date: string; reps: number; id: string } | null>((best, s) => n(s.reps) > (best?.reps ?? 0) ? { date: s.date, reps: n(s.reps), id: s.id } : best, null)
  const recordedDays = days.filter(d => d.date <= cutoff)
  let longestStreak = 0
  let currentStreak = 0
  for (const day of recordedDays) {
    if (day.actual > 0) currentStreak++
    else if (!rest.has(day.date) && day.energy !== 'rest' && day.date !== cutoff) currentStreak = 0
    longestStreak = Math.max(longestStreak, currentStreak)
  }
  const goal = n(data.settings.goal)
  const milestones = Object.fromEntries(MILESTONES.map(([, mark]) =>
    [String(mark), daily.find(day => day.cumulative >= mark)?.date ?? null]))
  const trainingDays = days.filter(day => day.actual > 0 || day.target > 0).length
  const actualSum = days.reduce((a, d) => a + d.actual, 0)
  return {
    annual: actualSum, progress: goal ? actualSum / goal * 100 : 100, remaining: Math.max(0, goal - actualSum),
    dailyAverage: passedActual / Math.max(1, recordedDays.length), weeklyAverage: passedActual / Math.max(1, new Set(recordedDays.map(d => weekKey(d.date))).size),
    monthlyAverage: passedActual / Math.max(1, new Set(recordedDays.map(d => monthLabel(d.date))).size),
    currentStreak, longestStreak, highestDay, highestSet,
    weeklyRecord: weekly.reduce<BucketSummary | null>((best, x) => x.actual > (best?.actual ?? 0) ? x : best, null),
    monthlyRecord: monthly.reduce<BucketSummary | null>((best, x) => x.actual > (best?.actual ?? 0) ? x : best, null),
    projected, estimatedDate: daily.find(d => d.projected >= goal)?.date ?? null, milestoneDates: milestones,
    trainingDays, restDays: rest.size, daily, weekly, monthly
  }
}
