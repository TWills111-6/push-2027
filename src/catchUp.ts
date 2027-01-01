import { dateKeys, weekKey, weekday } from './dates.ts'
import { workload } from './energy.ts'
import type { Data, Day } from './types.ts'

/* Spreads missed reps over later training days.

   `Data.catchUp` records how many reps of each saved target were added here, so
   `target - extra` is always the original plan. Every preview starts from that original
   plan, which is why applying one and previewing again cannot stack. See ALGORITHMS.md. */

export interface MissedDay { date: string; expected: number; actual: number; short: number }
export interface CatchUpDay {
  date: string
  /** Target in the original plan, without added reps. */
  base: number
  /** Change in the original plan since the previous training day; null on the first one. */
  baseIncrease: number | null
  /** Added reps proposed for this day. */
  extra: number
  target: number
  /** Target saved right now, including reps added earlier. */
  saved: number
}
/** gap = scheduled + covered + distributed + unallocated */
export interface CatchUpPlan {
  hasPlan: boolean
  missed: MissedDay[]
  missedTotal: number
  /** Missed reps since repaid by going over a later target. */
  madeUp: number
  gap: number
  /** Repaid by today's target or sets, or already on a day that cannot change. */
  scheduled: number
  /** Not needed: the plan reaches the annual goal without them. */
  covered: number
  distributed: number
  /** No room under the daily, weekly or monthly limits. */
  unallocated: number
  days: CatchUpDay[]
  extraDays: number
  changed: boolean
  /** Added reps already saved on days that can still change. */
  applied: number
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)
export const addedReps = (data: Data, day: Day) => Math.min(day.target, data.catchUp?.[day.date] ?? 0)

/** Keep the stored document identical to older versions when nothing has been added. */
export function withCatchUp(data: Data, added: Record<string, number>): Data {
  const { catchUp: _previous, ...rest } = data
  const entries = Object.entries(added).filter(([, reps]) => reps > 0)
  return entries.length ? { ...rest, catchUp: Object.fromEntries(entries) } : rest
}

/** Equal whole-number shares up to each cap. Leftover single reps go to the earliest dates. */
export function shareEqually(caps: number[], amount: number): number[] {
  if (sum(caps) <= amount) return [...caps]
  let low = 0
  let high = Math.max(0, ...caps)
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    if (sum(caps.map(cap => Math.min(cap, middle))) <= amount) low = middle
    else high = middle - 1
  }
  let left = amount - sum(caps.map(cap => Math.min(cap, low)))
  return caps.map(cap => {
    if (cap <= low) return cap
    if (left <= 0) return low
    left--
    return low + 1
  })
}

function limitGroups(dates: string[], caps: number[], keyOf: (date: string) => string, room: (key: string) => number): number[] {
  const groups = new Map<string, number[]>()
  dates.forEach((date, index) => {
    const key = keyOf(date)
    groups.set(key, [...groups.get(key) ?? [], index])
  })
  const result = [...caps]
  for (const [key, indexes] of groups) {
    const shares = shareEqually(indexes.map(index => caps[index]), Math.max(0, room(key)))
    indexes.forEach((index, position) => { result[index] = shares[position] })
  }
  return result
}

export function planCatchUp(data: Data, today: string): CatchUpPlan {
  const { settings } = data
  const keys = dateKeys()
  const actual = new Map<string, number>()
  for (const set of data.sets) actual.set(set.date, (actual.get(set.date) ?? 0) + set.reps)
  const saved = new Map(data.plan.map(day => [day.date, day]))
  const original = (day: Day) => ({ ...day, target: day.target - addedReps(data, day) })

  // Elapsed days only. Going over a later target repays what is owed, but nothing is banked ahead.
  const missed: MissedDay[] = []
  let gap = 0
  for (const date of keys) {
    if (date >= today) break
    const day = saved.get(date)
    if (!day) continue
    // A Low energy or Rest choice lowers what that day expected, so it is not a miss.
    const expected = workload(data, date, original(day)).suggested ?? 0
    const done = actual.get(date) ?? 0
    if (done < expected) missed.push({ date, expected, actual: done, short: expected - done })
    gap = Math.max(0, gap + expected - done)
  }

  const eligible = (day: Day) => day.date > today && day.kind === 'training' && original(day).target > 0 &&
    !Object.hasOwn(data.overrides, day.date) && !settings.restDays.includes(weekday(day.date)) &&
    !['reduce', 'rest'].includes(data.checkIns[day.date] ?? '') &&
    !settings.recovery.some(range => range.percent < 100 && day.date >= range.start && day.date <= range.end)

  const days: CatchUpDay[] = []
  const weekUse = new Map<string, number>()
  const monthUse = new Map<string, number>()
  let projected = 0
  let scheduled = 0
  let previousBase: number | null = null
  for (const date of keys) {
    const day = saved.get(date)
    const done = actual.get(date) ?? 0
    let committed = done
    if (day) {
      const base = original(day).target
      const open = eligible(day)
      if (date >= today) committed = Math.max(done, open ? base : day.target)
      if (open) {
        days.push({ date, base, baseIncrease: previousBase === null ? null : base - previousBase, extra: 0, target: base, saved: day.target })
      } else if (date >= today) {
        const expected = workload(data, date, original(day)).suggested ?? 0
        const planned = ['reduce', 'rest'].includes(data.checkIns[date] ?? '') ? 0 : addedReps(data, day)
        scheduled += Math.max(planned, date === today ? done - expected : 0)
      }
      if (day.kind === 'training' && base > 0) previousBase = base
    } else if (date === today) scheduled += done
    projected += committed
    weekUse.set(weekKey(date), (weekUse.get(weekKey(date)) ?? 0) + committed)
    monthUse.set(date.slice(0, 7), (monthUse.get(date.slice(0, 7)) ?? 0) + committed)
  }

  scheduled = Math.min(gap, scheduled)
  const needed = Math.min(gap - scheduled, Math.max(0, settings.goal - projected))
  const dates = days.map(day => day.date)
  let caps = days.map(day => Math.max(0, settings.dailyLimit - Math.max(day.base, actual.get(day.date) ?? 0)))
  caps = limitGroups(dates, caps, weekKey, week => settings.weeklyLimit - (weekUse.get(week) ?? 0))
  if (settings.model === 'monthly') {
    caps = limitGroups(dates, caps, date => date.slice(0, 7), month => {
      const goal = settings.monthly[Number(month.slice(5)) - 1]
      return goal ? goal - (monthUse.get(month) ?? 0) : Infinity
    })
  }
  const extra = shareEqually(caps, needed)
  days.forEach((day, index) => { day.extra = extra[index]; day.target = day.base + day.extra })
  const distributed = sum(extra)
  const missedTotal = sum(missed.map(day => day.short))
  return {
    hasPlan: data.plan.some(day => day.target > 0), missed, missedTotal, madeUp: missedTotal - gap, gap, scheduled,
    covered: gap - scheduled - needed, distributed, unallocated: needed - distributed, days,
    extraDays: extra.filter(reps => reps > 0).length,
    changed: days.some(day => day.target !== day.saved),
    applied: sum(days.map(day => day.saved - day.base)),
  }
}

function saveExtras(data: Data, days: CatchUpDay[], extraFor: (day: CatchUpDay) => number): Data {
  const updates = new Map(days.map(day => [day.date, { target: day.base + extraFor(day), extra: extraFor(day) }]))
  const added = { ...data.catchUp }
  for (const [date, { extra }] of updates) added[date] = extra
  return withCatchUp({
    ...data, plan: data.plan.map(day => updates.has(day.date) ? { ...day, target: updates.get(day.date)!.target } : day),
  }, added)
}

/** Save the current preview. Only future targets that can change are touched. */
export function applyCatchUp(data: Data, today: string): Data {
  return saveExtras(data, planCatchUp(data, today).days, day => day.extra)
}

/** Return future targets to the original plan. Missed days stay on record. */
export function removeCatchUp(data: Data, today: string): Data {
  return saveExtras(data, planCatchUp(data, today).days, () => 0)
}

/** Replace the plan, keeping the added-rep record where the saved target carries over. */
export function replacePlan(data: Data, settings: Data['settings'], plan: Day[], today: string): Data {
  const previous = new Map(data.plan.map(day => [day.date, day.target]))
  const kept = plan.filter(day => previous.get(day.date) === day.target &&
    (day.date < today || Object.hasOwn(data.overrides, day.date)))
  return withCatchUp({ ...data, settings, plan }, Object.fromEntries(kept.map(day => [day.date, data.catchUp?.[day.date] ?? 0])))
}
