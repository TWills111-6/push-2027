import test from 'node:test'
import assert from 'node:assert/strict'
import { dateKeys, isChallengeDate, todayKey, weekday, weekKey } from '../src/dates.ts'
import { makePlan } from '../src/planner.ts'
import { summarize } from '../src/analytics.ts'
import { emptyData } from '../src/types.ts'

test('calendar exposes exactly the 2027 local challenge dates', () => {
  const keys = dateKeys()
  assert.equal(keys.length, 365)
  assert.equal(keys[0], '2027-01-01')
  assert.equal(keys.at(-1), '2027-12-31')
  assert.equal(isChallengeDate('2027-02-29'), false)
  assert.equal(isChallengeDate('2027-12-31'), true)
  assert.equal(todayKey(new Date(2027, 6, 9, 23)), '2027-07-09')
  assert.equal(weekday('2027-01-01'), 5)
  assert.equal(weekKey('2027-01-01'), '2026-W53')
})

test('planner is deterministic, respects snapshots, overrides and annual shortfall', () => {
  const data = emptyData()
  data.settings.goal = 120
  data.settings.baseline = 10
  data.settings.restDays = []
  data.plan = [{ date: '2027-01-01', target: 8, kind: 'training' }]
  data.sets.push({ id: 'a', date: '2027-01-01', timestamp: '', reps: 5, variation: '', notes: '' })
  data.overrides['2027-01-03'] = { target: 30, locked: true }
  data.settings.dailyLimit = 20
  data.settings.weeklyLimit = 100
  const a = makePlan(data, '2027-01-02')
  const b = makePlan(data, '2027-01-02')
  assert.deepEqual(a, b)
  assert.equal(a.days.length, 365)
  assert.deepEqual(a.days[0], data.plan[0])
  assert.equal(a.days[2].target, 20)
  assert.match(a.conflicts.join(), /manual target/)
  assert.ok(a.shortfall >= 0)
  assert.equal(a.projected, a.days.filter(d => d.date >= '2027-01-02').reduce((s, d) => s + d.target, 0) + 5)
})

test('planner classifies recovery ranges and keeps energy choices out of the saved plan', () => {
  const data = emptyData()
  data.settings.goal = 9000
  data.settings.baseline = 20
  data.settings.dailyLimit = 20
  data.settings.weeklyLimit = 140
  data.settings.restDays = []
  data.settings.recovery = [{ start: '2027-01-01', end: '2027-01-01', percent: 50 }]
  data.checkIns['2027-01-02'] = 'rest'
  const result = makePlan(data, '2027-01-01')
  assert.equal(result.days[0].target, 10)
  assert.equal(result.days[0].kind, 'recovery')
  assert.equal(result.days[1].target, 20)
  assert.equal(result.days[1].kind, 'training')
})

test('each planner model produces stable whole-number targets and obeys weekly limits', () => {
  for (const model of ['constant', 'linear', 'weekly', 'nonlinear', 'custom', 'adaptive', 'recovery', 'monthly'] as const) {
    const data = emptyData()
    data.settings.model = model
    data.settings.goal = 500
    data.settings.baseline = 2
    data.settings.increment = 1
    data.settings.restDays = []
    data.settings.monthly = Array(12).fill(3)
    data.settings.weeklyLimit = 40
    data.settings.dailyLimit = 20
    const result = makePlan(data, '2027-01-01')
    assert.equal(result.days.length, 365, model)
    assert.ok(result.days.every(d => Number.isInteger(d.target) && d.target >= 0), model)
    for (const week of new Set(result.days.map(d => weekKey(d.date)))) {
      const volume = result.days.filter(d => weekKey(d.date) === week).reduce((s, d) => s + d.target, 0)
      assert.ok(volume <= 40, `${model} ${week}: ${volume}`)
    }
  }
})

test('analytics aggregates records, streaks, records and projection', () => {
  const data = emptyData()
  data.settings.goal = 30
  data.sets = [
    { id: 'a', date: '2027-01-01', timestamp: '', reps: 10, variation: '', notes: '' },
    { id: 'b', date: '2027-01-02', timestamp: '', reps: 15, variation: '', notes: '' }
  ]
  data.plan = [{ date: '2027-01-03', target: 8, kind: 'training' }]
  const a = summarize(data, '2027-01-02')
  assert.equal(a.annual, 25)
  assert.ok(Math.abs(a.progress - 100 * 25 / 30) < 1e-10)
  assert.equal(a.currentStreak, 2)
  assert.equal(a.longestStreak, 2)
  assert.equal(a.highestDay?.reps, 15)
  assert.equal(a.highestSet?.id, 'b')
  assert.equal(a.projected, 33)
  assert.equal(a.estimatedDate, '2027-01-03')
  assert.equal(a.daily.length, 365)
  assert.equal(a.weekly.length > 0, true)
  assert.equal(a.monthly[0].label, '2027-01')
})

test('analytics keeps 0-volume day records and returns null estimated date if projection misses goal', () => {
  const data = emptyData()
  data.settings.goal = 999999
  const a = summarize(data, '2027-01-01')
  assert.equal(a.highestDay, null)
  assert.equal(a.estimatedDate, null)
  assert.equal(a.remaining, 999999)
  assert.equal(a.restDays, 0)
})

test('no plan before setup or after the year and no hidden catch-up', () => {
  const data = emptyData()
  assert.equal(makePlan(data, '2026-12-31').projected, 0)
  assert.ok(makePlan(data, '2026-12-31').conflicts.length)
  Object.assign(data.settings, { baseline: 8, dailyLimit: 12, weeklyLimit: 20, restDays: [0] })
  data.settings.recovery = [{ start: '2027-01-01', end: '2027-01-04', percent: 0 }]
  data.sets.push({ id: 'valid', date: '2027-01-05', timestamp: '', reps: 9, variation: '', notes: '' })
  const result = makePlan(data, '2027-01-05')
  assert.equal(result.days[4].target, 9)
  assert.equal(result.days[9].target, 0)
  assert.ok(result.shortfall > 0)
  assert.equal(makePlan(data, '2028-01-01').projected, 9)
})

test('scheduled rests preserve streaks and milestone dates require completed sets', () => {
  const data = emptyData()
  data.settings.goal = 50_000
  data.sets = ['2027-01-01', '2027-01-03'].map(date => ({ id: date, date, timestamp: '', reps: 20, variation: '', notes: '' }))
  data.plan = [
    { date: '2027-01-02', kind: 'rest', target: 0 },
    { date: '2027-01-04', kind: 'training', target: 49970 }
  ]
  const stats = summarize(data, '2027-01-03')
  assert.equal(stats.currentStreak, 2)
  assert.equal(stats.estimatedDate, '2027-01-04')
  assert.equal(stats.milestoneDates['50000'], null)
  assert.equal(summarize(data, '2028-01-03').projected, 40)
})

test('local day keys differ across UTC midnight and daylight-saving transitions', () => {
  const previousTZ = process.env.TZ
  try {
    process.env.TZ = 'Australia/Sydney'
    assert.equal(todayKey(new Date('2026-12-31T13:05:00Z')), '2027-01-01')
    assert.equal(todayKey(new Date('2027-10-02T16:05:00Z')), '2027-10-03')
    process.env.TZ = 'America/Los_Angeles'
    assert.equal(todayKey(new Date('2028-01-01T02:05:00Z')), '2027-12-31')
  } finally {
    if (previousTZ === undefined) delete process.env.TZ
    else process.env.TZ = previousTZ
  }
})

test('actual weekly volume consumes capacity and overlapping pauses win', () => {
  const data = emptyData()
  Object.assign(data.settings, { baseline: 20, dailyLimit: 25, weeklyLimit: 40, restDays: [] })
  data.settings.recovery = [
    { start: '2027-01-06', end: '2027-01-09', percent: 60 },
    { start: '2027-01-07', end: '2027-01-08', percent: 0 }
  ]
  data.sets.push({ id: 'a', date: '2027-01-04', timestamp: '', reps: 23, variation: '', notes: '' })
  const plan = makePlan(data, '2027-01-05')
  const part = plan.days.filter(day => day.date >= '2027-01-05' && day.date <= '2027-01-10')
  assert.equal(part.reduce((total, day) => total + day.target, 0), 17)
  assert.equal(part.find(day => day.date === '2027-01-07')?.target, 0)
  assert.ok(part.find(day => day.date === '2027-01-06')!.target <= 15)
})
test('calendar changes are isolated and reject a weekly overload', async () => {
  const { applyCalendarChanges } = await import('../src/planner.ts')
  const data = emptyData()
  Object.assign(data.settings, { baseline: 10, dailyLimit: 20, weeklyLimit: 25, restDays: [] })
  data.plan = [
    { date: '2027-01-04', target: 15, kind: 'training' },
    { date: '2027-01-05', target: 10, kind: 'training' }
  ]
  assert.throws(() => applyCalendarChanges(data, { '2027-01-05': { target: 12, locked: true } }, '2027-01-04'), /weekly limit/)
  const patched = applyCalendarChanges(data, { '2027-01-05': { target: 8, locked: true } }, '2027-01-04')
  assert.equal(patched.plan[0].target, 15)
  assert.equal(patched.plan[1].target, 8)
  assert.equal(patched.overrides['2027-01-05'].locked, true)
})

test('a linear build starts at the baseline, adds the increment and levels off at the goal', () => {
  const data = emptyData()
  Object.assign(data.settings, { goal: 100_000, baseline: 150, increment: 2, model: 'linear', dailyLimit: 1000, weeklyLimit: 5000 })
  const plan = makePlan(data, '2027-01-01')
  const targets = plan.days.filter(day => day.target > 0).map(day => day.target)
  assert.deepEqual(targets.slice(0, 4), [150, 152, 154, 156])
  assert.equal(plan.projected, 100_000)
  assert.ok(targets.every((target, index) => index === 0 || (target - targets[index - 1] <= 2 && target - targets[index - 1] >= -1)))
})
