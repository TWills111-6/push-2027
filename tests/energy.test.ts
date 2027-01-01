import test from 'node:test'
import assert from 'node:assert/strict'
import { setEnergy, workload } from '../src/energy.ts'
import { makePlan } from '../src/planner.ts'
import { summarize } from '../src/analytics.ts'
import { exportJson, parseBackup } from '../src/backup.ts'
import { mergeSync, syncPayload } from '../src/syncMerge.ts'
import { emptyData } from '../src/types.ts'

function planned() {
  const data = emptyData()
  Object.assign(data.settings, { baseline: 21, dailyLimit: 30, weeklyLimit: 200, restDays: [] })
  data.plan = [
    { date: '2027-01-04', target: 21, kind: 'training' },
    { date: '2027-01-05', target: 21, kind: 'training' },
  ]
  data.sets.push({ id: 'a', date: '2027-01-04', timestamp: '2027-01-04T01:00:00Z', reps: 12, variation: '', notes: '' })
  data.overrides['2027-01-05'] = { target: 21, locked: true }
  return data
}

test('changing and clearing energy only changes the suggestion', () => {
  const data = planned()
  for (const [energy, suggested] of [['reduce', 10], ['rest', 0], ['ready', 21], [undefined, 21]] as const) {
    const next = setEnergy(data, '2027-01-05', energy)
    assert.equal(workload(next, '2027-01-05').suggested, suggested)
    assert.equal(workload(next, '2027-01-05').saved, 21)
    assert.deepEqual({ ...next, checkIns: {} }, data)
  }
  const cleared = setEnergy(setEnergy(data, '2027-01-05', 'rest'), '2027-01-05', undefined)
  assert.deepEqual(cleared, data)
  assert.throws(() => setEnergy(data, '2028-01-01', 'ready'))
})

test('dates without a saved plan have no invented target', () => {
  const data = setEnergy(planned(), '2027-02-01', 'reduce')
  assert.equal(workload(data, '2027-02-01').saved, null)
  assert.equal(workload(data, '2027-02-01').suggested, null)
  assert.equal(workload(setEnergy(data, '2027-02-01', 'rest'), '2027-02-01').suggested, 0)
})

test('a replanned schedule keeps full targets and never adds catch-up for low energy', () => {
  const data = planned()
  data.settings.goal = 5000
  const low = setEnergy(data, '2027-01-05', 'reduce')
  assert.deepEqual(makePlan(low, '2027-01-05').days, makePlan(data, '2027-01-05').days)
})

test('a day an earlier version already lowered is not halved again or rewritten', () => {
  const data = planned()
  data.plan[0] = { date: '2027-01-04', target: 10, kind: 'recovery' }
  data.checkIns['2027-01-04'] = 'reduce'
  assert.deepEqual(workload(data, '2027-01-04'), { saved: 10, suggested: 10, energy: 'reduce', usesRecoveryTarget: true })
  assert.equal(workload(setEnergy(data, '2027-01-04', undefined), '2027-01-04').usesRecoveryTarget, false)
  assert.equal(workload(setEnergy(data, '2027-01-04', 'rest'), '2027-01-04').suggested, 0)
  assert.equal(makePlan(data, '2027-01-05').days[3].target, 10)
  // Configured and legacy recovery days follow the same stable rule.
  data.settings.recovery = [{ start: '2027-01-04', end: '2027-01-04', percent: 50 }]
  assert.equal(workload(data, '2027-01-04').suggested, 10)
})

test('graph data carries saved, suggested, logged and energy by day and week', () => {
  let data = setEnergy(planned(), '2027-01-04', 'reduce')
  data = setEnergy(data, '2027-01-05', 'rest')
  const stats = summarize(data, '2027-01-06')
  const pick = (index: number) => {
    const { target, suggested, actual, energy } = stats.daily[index]
    return { target, suggested, actual, energy }
  }
  assert.deepEqual(pick(3), { target: 21, suggested: 10, actual: 12, energy: 'reduce' })
  assert.deepEqual(pick(4), { target: 21, suggested: 0, actual: 0, energy: 'rest' })
  const week = stats.weekly.find(row => row.label === '2027-W01')!
  assert.deepEqual([week.target, week.suggested, week.actual, week.good, week.low, week.rest], [42, 10, 12, 0, 1, 1])
  assert.equal(stats.currentStreak, 1, 'a rest choice does not break the streak')
  const cleared = summarize(setEnergy(data, '2027-01-05', undefined), '2027-01-06')
  assert.equal(cleared.daily[4].suggested, 21)
  assert.equal(cleared.daily[4].energy, undefined)
})

test('energy choices survive backups and merge per date with another device', () => {
  const base = setEnergy(planned(), '2027-01-04', 'reduce')
  assert.deepEqual(parseBackup(exportJson(base)).checkIns, base.checkIns)
  const local = setEnergy(base, '2027-01-04', undefined)
  const remote = setEnergy(base, '2027-01-05', 'rest')
  const merged = mergeSync(syncPayload(base), syncPayload(local), syncPayload(remote))
  assert.deepEqual(merged.conflicts, [])
  assert.deepEqual(merged.data.checkIns, { '2027-01-05': 'rest' })
})
