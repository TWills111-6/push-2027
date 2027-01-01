import test from 'node:test'
import assert from 'node:assert/strict'
import { addedReps, applyCatchUp, planCatchUp, removeCatchUp, replacePlan, shareEqually } from '../src/catchUp.ts'
import { exportJson, parseBackup } from '../src/backup.ts'
import { dateKeys, weekKey } from '../src/dates.ts'
import { applyCalendarChanges, makePlan } from '../src/planner.ts'
import { mergeSync, syncPayload } from '../src/syncMerge.ts'
import { emptyData, type Data } from '../src/types.ts'

/** 150 reps a day, +2 each training day, Sundays off, saved on 1 January. */
function ramp(change: Partial<Data['settings']> = {}): Data {
  const data = emptyData()
  Object.assign(data.settings, { goal: 200_000, baseline: 150, increment: 2, model: 'linear', dailyLimit: 2000, weeklyLimit: 12_000, restDays: [0] }, change)
  return { ...data, plan: makePlan(data, '2027-01-01').days }
}
let next = 0
function log(data: Data, date: string, reps: number): Data {
  return { ...data, sets: [...data.sets, { id: `set-${next++}`, date, timestamp: `${date}T08:00:00Z`, reps, variation: '', notes: '' }] }
}
/** Log the saved target on each date after the latest set and before `end`, except the overrides. */
function follow(data: Data, end: string, except: Record<string, number> = {}): Data {
  const last = data.sets.reduce((latest, set) => set.date > latest ? set.date : latest, '')
  for (const day of data.plan) {
    if (day.date >= end) break
    if (day.date <= last) continue
    const reps = except[day.date] ?? day.target
    if (reps) data = log(data, day.date, reps)
  }
  return data
}
const targetOn = (data: Data, date: string) => data.plan.find(day => day.date === date)!.target
const total = (data: Data) => data.plan.reduce((sum, day) => sum + day.target, 0)
function checkSums(data: Data, today: string) {
  const plan = planCatchUp(data, today)
  assert.equal(plan.gap, plan.scheduled + plan.covered + plan.distributed + plan.unallocated)
  assert.equal(plan.gap, plan.missedTotal - plan.madeUp)
  assert.equal(plan.distributed, plan.days.reduce((sum, day) => sum + day.extra, 0))
  for (const day of plan.days) {
    assert.ok(Number.isInteger(day.extra) && day.extra >= 0)
    assert.equal(day.target, day.base + day.extra)
  }
  return plan
}

test('equal shares are whole numbers, respect caps and put leftovers first', () => {
  assert.deepEqual(shareEqually([9, 9, 9], 7), [3, 2, 2])
  assert.deepEqual(shareEqually([1, 9, 9], 9), [1, 4, 4])
  assert.deepEqual(shareEqually([0, 2, 5], 20), [0, 2, 5])
  assert.deepEqual(shareEqually([0, 1, 1], 1), [0, 1, 0])
  assert.deepEqual(shareEqually([5, 5], 0), [0, 0])
  assert.deepEqual(shareEqually([], 4), [])
})

test('a gradual ramp is untouched while training follows the plan', () => {
  const data = ramp()
  assert.deepEqual(['2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04'].map(date => targetOn(data, date)), [150, 152, 0, 154])
  const plan = checkSums(follow(data, '2027-01-05'), '2027-01-05')
  assert.equal(plan.gap, 0)
  assert.equal(plan.changed, false)
  assert.deepEqual(plan.days.slice(0, 3).map(day => [day.date, day.base, day.baseIncrease, day.extra]),
    [['2027-01-06', 158, 2, 0], ['2027-01-07', 160, 2, 0], ['2027-01-08', 162, 2, 0]])
})

test('a missed day and a partial day spread equally over future training days only', () => {
  const data = follow(ramp(), '2027-01-06', { '2027-01-04': 0, '2027-01-05': 100 })
  const plan = checkSums(data, '2027-01-06')
  assert.deepEqual(plan.missed, [
    { date: '2027-01-04', expected: 154, actual: 0, short: 154 },
    { date: '2027-01-05', expected: 156, actual: 100, short: 56 },
  ])
  assert.equal(plan.distributed, 210)
  assert.equal(plan.unallocated, 0)
  assert.ok(plan.days.every(day => day.date > '2027-01-06' && new Date(day.date).getUTCDay() !== 0))
  assert.ok(Math.max(...plan.days.map(day => day.extra)) - Math.min(...plan.days.map(day => day.extra)) <= 1)
  assert.deepEqual(plan, planCatchUp(data, '2027-01-06'))
  // Today is unfinished and does not count as missed.
  assert.ok(!plan.missed.some(day => day.date === '2027-01-06'))
})

test('applying changes only future targets, and previewing again never compounds', () => {
  const before = follow(ramp(), '2027-01-06', { '2027-01-04': 0 })
  const plan = planCatchUp(before, '2027-01-06')
  const applied = applyCatchUp(before, '2027-01-06')
  assert.deepEqual(applied.sets, before.sets)
  assert.deepEqual(applied.settings, before.settings)
  assert.deepEqual(applied.plan.slice(0, 6), before.plan.slice(0, 6))
  assert.equal(total(applied), total(before) + 154)
  const again = checkSums(applied, '2027-01-06')
  assert.equal(again.changed, false)
  assert.equal(again.applied, 154)
  assert.deepEqual(again.days.map(day => [day.base, day.extra]), plan.days.map(day => [day.base, day.extra]))
  assert.deepEqual(applyCatchUp(applied, '2027-01-06'), applied)
  assert.deepEqual(removeCatchUp(applied, '2027-01-06'), before)
})

test('keeping up with added reps repays the gap without moving later targets', () => {
  let data = applyCatchUp(follow(ramp(), '2027-01-06', { '2027-01-04': 0 }), '2027-01-06')
  for (const today of ['2027-01-07', '2027-01-08', '2027-01-09', '2027-01-20', '2027-03-01']) {
    data = follow(data, today)
    const plan = checkSums(data, today)
    assert.equal(plan.changed, false, today)
    assert.equal(plan.unallocated, 0, today)
  }
  data = follow(data, '2027-12-31')
  assert.equal(planCatchUp(data, '2027-12-31').gap, 0)
})

test('missing more days after applying counts each original target once', () => {
  let data = applyCatchUp(follow(ramp(), '2027-01-06', { '2027-01-04': 0 }), '2027-01-06')
  const original = targetOn(ramp(), '2027-01-07')
  assert.equal(targetOn(data, '2027-01-07'), original + 1)
  data = follow(data, '2027-01-08', { '2027-01-07': 0 })
  const plan = checkSums(data, '2027-01-08')
  assert.equal(plan.gap, 154 + original)
  assert.equal(plan.missed.at(-1)!.expected, original)
  const reapplied = applyCatchUp(data, '2027-01-08')
  assert.equal(planCatchUp(reapplied, '2027-01-08').gap, 154 + original)
  assert.equal(planCatchUp(reapplied, '2027-01-08').changed, false)
})

test('going over a later target repays the gap, but is not banked against later misses', () => {
  const data = follow(ramp(), '2027-01-08', { '2027-01-01': 400, '2027-01-04': 0, '2027-01-05': 256 })
  const plan = checkSums(data, '2027-01-08')
  assert.equal(plan.missedTotal, 154)
  assert.equal(plan.madeUp, 100)
  assert.equal(plan.gap, 54)
  const today = checkSums(log(data, '2027-01-08', 162 + 20), '2027-01-08')
  assert.equal(today.scheduled, 20)
  assert.equal(today.distributed, 34)
})

test('daily and weekly limits hold, and reps without room are reported', () => {
  const base = ramp({ increment: 0, goal: 60_000, dailyLimit: 155, weeklyLimit: 912 })
  const data = follow(base, '2027-02-01', Object.fromEntries(dateKeys().slice(0, 31).map(date => [date, 0])))
  const plan = checkSums(data, '2027-02-01')
  assert.ok(plan.unallocated > 0)
  const applied = applyCatchUp(data, '2027-02-01')
  const weeks = new Map<string, number>()
  for (const day of applied.plan.filter(day => day.date >= '2027-02-01')) {
    assert.ok(day.target <= 155)
    weeks.set(weekKey(day.date), (weeks.get(weekKey(day.date)) ?? 0) + day.target)
  }
  assert.ok([...weeks.values()].every(volume => volume <= 912))
  assert.equal(weeks.get('2027-W06'), 912)
  assert.deepEqual(plan.days.filter(day => weekKey(day.date) === '2027-W06').map(day => day.extra), [2, 2, 2, 2, 2, 2])
})

test('rest, recovery, edited and locked days receive nothing', () => {
  let data = ramp({ recovery: [{ start: '2027-01-18', end: '2027-01-20', percent: 50 }, { start: '2027-01-21', end: '2027-01-22', percent: 0 }] })
  data = applyCalendarChanges(data, { '2027-01-12': { target: 100, locked: true }, '2027-01-13': { target: 90, locked: false } }, '2027-01-02')
  data.checkIns['2027-01-14'] = 'reduce'
  data = follow(data, '2027-01-06', { '2027-01-04': 0 })
  const dates = new Set(checkSums(data, '2027-01-06').days.map(day => day.date))
  for (const date of ['2027-01-10', '2027-01-12', '2027-01-13', '2027-01-14', '2027-01-18', '2027-01-20', '2027-01-21', '2027-01-24']) assert.ok(!dates.has(date), date)
  const applied = applyCatchUp(data, '2027-01-06')
  assert.equal(targetOn(applied, '2027-01-12'), 100)
  assert.deepEqual(applied.overrides, data.overrides)
})

test('low energy and rest choices lower what a past day expected', () => {
  const data = follow(ramp(), '2027-01-06', { '2027-01-04': 0, '2027-01-05': 78 })
  data.checkIns = { '2027-01-04': 'rest', '2027-01-05': 'reduce' }
  assert.equal(planCatchUp(data, '2027-01-06').gap, 0)
  delete data.checkIns['2027-01-04']
  assert.equal(planCatchUp(data, '2027-01-06').gap, 154)
})

test('locking keeps the record of added reps and typing a target clears it', () => {
  const data = applyCatchUp(follow(ramp(), '2027-01-06', { '2027-01-04': 0 }), '2027-01-06')
  const target = targetOn(data, '2027-01-07')
  const locked = applyCalendarChanges(data, { '2027-01-07': { target, locked: true } }, '2027-01-06')
  assert.equal(locked.catchUp!['2027-01-07'], 1)
  const plan = checkSums(locked, '2027-01-06')
  assert.equal(plan.scheduled, 1)
  assert.equal(plan.distributed, 153)
  assert.equal(plan.changed, false)
  const typed = applyCalendarChanges(data, { '2027-01-07': { target: 120, locked: false } }, '2027-01-06')
  assert.equal(typed.catchUp!['2027-01-07'], undefined)
  assert.equal(checkSums(typed, '2027-01-06').distributed, 154)
})

test('a replacement plan that already reaches the goal is not added to twice', () => {
  const settings = { goal: 30_000, increment: 0 }
  const data = applyCatchUp(follow(ramp(settings), '2027-01-06', { '2027-01-04': 0 }), '2027-01-06')
  const replaced = replacePlan(data, data.settings, makePlan(data, '2027-01-06').days, '2027-01-06')
  assert.equal(replaced.catchUp, undefined)
  const plan = checkSums(replaced, '2027-01-06')
  assert.ok(plan.gap > 0)
  assert.equal(plan.covered, plan.gap)
  assert.equal(plan.distributed, 0)
  // Past days keep their record so an old added rep never becomes part of the original plan.
  const later = replacePlan(data, data.settings, makePlan(data, '2027-01-09').days, '2027-01-09')
  assert.deepEqual(Object.keys(later.catchUp!), ['2027-01-07', '2027-01-08'])
})

test('every plan model stays within limits and monthly totals after applying', () => {
  for (const model of ['constant', 'linear', 'weekly', 'nonlinear', 'custom', 'adaptive', 'recovery', 'monthly'] as const) {
    const base = ramp({ model, goal: 40_000, dailyLimit: 200, weeklyLimit: 1000, monthly: Array(12).fill(3000) })
    const data = follow(base, '2027-01-20', { '2027-01-04': 0, '2027-01-05': 0, '2027-01-06': 0 })
    checkSums(data, '2027-01-20')
    const applied = applyCatchUp(data, '2027-01-20')
    const months = new Map<string, number>(), weeks = new Map<string, number>()
    for (const day of applied.plan.filter(day => day.date > '2027-01-31')) {
      assert.ok(day.target <= 200, model)
      weeks.set(weekKey(day.date), (weeks.get(weekKey(day.date)) ?? 0) + day.target)
      months.set(day.date.slice(0, 7), (months.get(day.date.slice(0, 7)) ?? 0) + day.target)
    }
    assert.ok([...weeks.values()].every(volume => volume <= 1000), model)
    if (model === 'monthly') assert.ok([...months.values()].every(volume => volume <= 3000))
  }
})

test('no plan, before the year and after the year are all quiet', () => {
  for (const today of ['2026-12-31', '2027-06-01', '2028-01-01']) {
    const plan = checkSums(emptyData(), today)
    assert.equal(plan.hasPlan, false)
    assert.equal(plan.gap, 0)
  }
  const after = checkSums(ramp(), '2028-01-01')
  assert.equal(after.days.length, 0)
  assert.equal(after.unallocated, after.gap - after.covered)
  assert.ok(after.gap > 0)
})

test('the added-rep record survives backups and sync, including older app versions', () => {
  const before = follow(ramp(), '2027-01-06', { '2027-01-04': 0 })
  const applied = applyCatchUp(before, '2027-01-06')
  assert.deepEqual(parseBackup(exportJson(applied)).catchUp, applied.catchUp)
  assert.equal('catchUp' in parseBackup(exportJson(before)), false)
  assert.throws(() => parseBackup(exportJson(applied).replace(/("catchUp": \{\s*"[\d-]+": )1/, '$1-1')), /catchUp/)
  // An older version strips the record while adding a set.
  const { catchUp: _dropped, ...rest } = applied
  const older = log(rest, '2027-01-06', 20)
  const merged = mergeSync(syncPayload(applied), syncPayload(applied), syncPayload(older))
  assert.deepEqual(merged.conflicts, [])
  assert.deepEqual(merged.data.catchUp, applied.catchUp)
  assert.equal(merged.data.sets.length, older.sets.length)
  // Applying on one device reaches the other.
  const pulled = mergeSync(syncPayload(before), syncPayload(before), syncPayload(applied))
  assert.deepEqual([pulled.conflicts, pulled.data.catchUp, pulled.data.plan], [[], applied.catchUp, applied.plan])
  const removed = mergeSync(syncPayload(applied), syncPayload(applied), syncPayload(before))
  assert.equal(removed.data.catchUp, undefined)
  assert.deepEqual(removed.data.plan, before.plan)
  assert.equal(addedReps(applied, applied.plan.find(day => day.date === '2027-01-07')!), 1)
})
