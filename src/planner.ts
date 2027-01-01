import type { Data, Day, PlanResult, Settings } from './types.ts'
import { dateKeys, isChallengeDate, weekday, weekKey } from './dates.ts'
import { addedReps, shareEqually, withCatchUp } from './catchUp.ts'

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)
interface Candidate { day: Day; capacity: number }

/** Keep the largest marginal improvements in squared deviation from the profile. */
function allocate(capacities: number[], budget: number): number[] {
  if (sum(capacities) <= budget) return capacities
  let low = 0
  let high = Math.max(...capacities)
  while (low < high) {
    const middle = Math.floor((low + high) / 2)
    const amount = sum(capacities.map(capacity => Math.max(0, capacity - middle)))
    if (amount > budget) low = middle + 1
    else high = middle
  }
  const result = capacities.map(capacity => Math.max(0, capacity - low))
  let remaining = budget - sum(result)
  return result.map((amount, index) => {
    if (remaining > 0 && capacities[index] >= low) {
      remaining--
      return amount + 1
    }
    return amount
  })
}

export function makePlan(data: Data, asOf: string): PlanResult {
  const keys = dateKeys()
  const start = asOf < keys[0] ? keys[0] : asOf
  const settings = data.settings
  const old = new Map(data.plan.map(day => [day.date, day]))
  const weeksByDate = new Map(keys.map(date => [date, weekKey(date)]))
  const actual = new Map<string, number>()
  for (const set of data.sets) actual.set(set.date, (actual.get(set.date) ?? 0) + set.reps)
  const completed = sum(keys.map(date => actual.get(date) ?? 0))
  const weekdays = new Set(settings.restDays)
  const weekUsage = new Map<string, number>()
  const monthUsage = new Map<string, number>()
  function charge(date: string, volume: number) {
    const week = weeksByDate.get(date)!
    const month = date.slice(0, 7)
    weekUsage.set(week, (weekUsage.get(week) ?? 0) + volume)
    monthUsage.set(month, (monthUsage.get(month) ?? 0) + volume)
  }
  for (const date of keys) charge(date, actual.get(date) ?? 0)
  const ready = settings.baseline > 0 && settings.dailyLimit > 0 && settings.weeklyLimit > 0
  const conflicts: string[] = []
  if (!ready && start <= keys[364]) conflicts.push('Set a daily start and daily and weekly limits to generate a plan.')
  const weeks = new Map<string, Candidate[]>()
  const days: Day[] = []
  let fixed = 0
  let trainingIndex = 0
  let firstTrainingWeek = ''
  let trainingWeek = -1
  const elapsed = keys.filter(date => date < start)
  const recent = elapsed.slice(-28).filter(date => actual.has(date) || (
    !weekdays.has(weekday(date)) && data.checkIns[date] !== 'rest' &&
    !settings.recovery.some(range => range.percent === 0 && date >= range.start && date <= range.end)
  ))
  const observed = recent.length ? Math.floor(sum(recent.map(date => actual.get(date) ?? 0)) / recent.length) : settings.baseline
  for (const date of keys) {
    const scheduledRest = weekdays.has(weekday(date))
    const fallback: Day = { date, target: 0, kind: scheduledRest ? 'rest' : 'training' }
    if (date < start) {
      days.push(old.get(date) ?? fallback)
      continue
    }
    const period = settings.recovery.reduce((percent, range) =>
      date >= range.start && date <= range.end ? Math.min(percent, range.percent) : percent, 100)
    // Energy choices adjust the suggestion shown (energy.ts), never the saved plan.
    const intensity = period
    const override = data.overrides[date]
    const openedRest = scheduledRest && override?.locked && override.target > 0
    const available = (!scheduledRest || openedRest) && intensity > 0
    const kind = !available && intensity > 0 ? 'rest' : intensity < 100 ? 'recovery' : 'training'
    const day: Day = { date, target: 0, kind }
    days.push(day)
    const logged = actual.get(date) ?? 0
    const week = weeksByDate.get(date)!
    if (available && week !== firstTrainingWeek) { firstTrainingWeek = week; trainingWeek++ }
    const ordinal = trainingIndex
    if (available) trainingIndex++
    const factor = settings.model === 'recovery' && intensity === 100 && (trainingWeek + 1) % 4 === 0 ? 75 : intensity
    if (factor < 100) day.kind = 'recovery'
    const baseline = settings.baseline
    const increment = settings.increment
    let profile = baseline
    switch (settings.model) {
      case 'linear': profile += ordinal * increment; break
      case 'weekly': profile += Math.max(0, trainingWeek) * increment; break
      case 'nonlinear': profile += Math.floor(Math.sqrt(ordinal)) * increment; break
      case 'adaptive': profile = Math.min(baseline + Math.max(0, trainingWeek) * increment, observed + increment); break
      case 'custom': profile = override?.target ?? 0; break
    }
    const hardMaximum = ready && available ? Math.floor(settings.dailyLimit * factor / 100) : 0
    const requested = override?.target
    if (requested !== undefined && requested > hardMaximum) {
      conflicts.push(`${date}: manual target exceeds the available daily or recovery limit.`)
    }
    if (requested !== undefined) {
      day.target = Math.min(requested, hardMaximum)
      if (requested === 0 && day.kind !== 'recovery') day.kind = 'rest'
      const pending = Math.max(0, day.target - logged)
      fixed += pending
      charge(date, pending)
      continue
    }
    if (logged > 0) day.target = Math.min(logged, hardMaximum)
    const profileMaximum = Math.min(hardMaximum, Math.floor(profile * factor / 100))
    const capacity = Math.max(0, profileMaximum - logged)
    if (capacity) {
      const list = weeks.get(week) ?? []
      list.push({ day, capacity })
      weeks.set(week, list)
    }
  }
  for (const [week, usage] of weekUsage) {
    if (usage > settings.weeklyLimit && days.some(day => day.date >= start && weeksByDate.get(day.date) === week &&
      (data.overrides[day.date]?.target ?? 0) > (actual.get(day.date) ?? 0))) {
      conflicts.push(`${week}: manual targets and logged sets exceed the weekly limit.`)
    }
  }
  for (const [week, list] of weeks) {
    const assigned = allocate(list.map(item => item.capacity), Math.max(0, settings.weeklyLimit - (weekUsage.get(week) ?? 0)))
    list.forEach((item, index) => { item.capacity = assigned[index] })
  }
  const candidates = [...weeks.values()].flat()
  if (settings.model === 'monthly') {
    for (let month = 0; month < 12; month++) {
      const goal = settings.monthly[month]
      if (!goal) continue
      const key = '2027-' + String(month + 1).padStart(2, '0')
      const list = candidates.filter(item => item.day.date.startsWith(key))
      const assigned = allocate(list.map(item => item.capacity), Math.max(0, goal - (monthUsage.get(key) ?? 0)))
      list.forEach((item, index) => { item.capacity = assigned[index] })
    }
  }
  const budget = Math.max(0, settings.goal - completed - fixed)
  // A linear build keeps its starting baseline and daily steps, then holds level once the goal is in
  // reach. Taking an equal cut from every day instead would start below the baseline.
  const assigned = (settings.model === 'linear' ? shareEqually : allocate)(candidates.map(item => item.capacity), budget)
  candidates.forEach(({ day }, index) => { day.target += assigned[index] })
  const projected = completed + fixed + sum(assigned)
  return {
    days, projected, shortfall: Math.max(0, settings.goal - projected), conflicts,
    remainingDays: keys.filter(date => date >= start).length,
    remainingTrainingDays: days.filter(day => day.date >= start && day.target > 0).length
  }
}

/** Settings to start a replacement plan from. A linear build that is under way carries on from the next
    training day's own target, so changing the plan mid-year does not drop back to the first day. */
export function continueFrom(data: Data, asOf: string): Settings {
  const settings = structuredClone(data.settings)
  if (settings.model !== 'linear') return settings
  const next = data.plan.find(day => day.date >= asOf && day.kind === 'training' && day.target > 0 && !Object.hasOwn(data.overrides, day.date))
  return next ? { ...settings, baseline: Math.max(settings.baseline, next.target - addedReps(data, next)) } : settings
}

/** Apply just the edited calendar dates after checking the saved weekly workload. */
export function applyCalendarChanges(data: Data, edits: Data['overrides'], asOf: string): Data {
  const editedDates = Object.keys(edits)
  if (editedDates.some(date => date < asOf || !isChallengeDate(date))) {
    throw new Error('Edit current or upcoming dates in the 2027 calendar.')
  }
  const overrides = { ...data.overrides, ...edits }
  const proposed = makePlan({ ...data, overrides }, asOf)
  if (proposed.conflicts.length) throw new Error(proposed.conflicts.join(' '))
  const planned = new Map(data.plan.map(day => [day.date, day]))
  for (const day of proposed.days) {
    if (Object.hasOwn(edits, day.date)) planned.set(day.date, day)
  }
  const actual = new Map<string, number>()
  for (const set of data.sets) actual.set(set.date, (actual.get(set.date) ?? 0) + set.reps)
  for (const week of new Set(editedDates.map(weekKey))) {
    const volume = sum(dateKeys().filter(date => weekKey(date) === week).map(date =>
      Math.max(actual.get(date) ?? 0, date >= asOf ? planned.get(date)?.target ?? 0 : 0)))
    if (volume > data.settings.weeklyLimit) throw new Error(`${week} would exceed the weekly limit. Reduce a target in that week first.`)
  }
  // A locked target keeps its record of added reps. A target the user typed or moved is theirs as entered.
  const saved = new Map(data.plan.map(day => [day.date, day.target]))
  const added = { ...data.catchUp }
  for (const date of editedDates) if (planned.get(date)?.target !== saved.get(date)) delete added[date]
  return withCatchUp({ ...data, overrides, plan: [...planned.values()].sort((a, b) => a.date.localeCompare(b.date)) }, added)
}
