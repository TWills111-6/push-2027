import test from 'node:test'
import assert from 'node:assert/strict'
import { applyCatchUp, replacePlan } from '../src/catchUp.ts'
import { continueFrom, makePlan } from '../src/planner.ts'
import { emptyData, type Data } from '../src/types.ts'

function building(): Data {
  const data = emptyData()
  Object.assign(data.settings, { model: 'linear', baseline: 150, increment: 2, dailyLimit: 550, weeklyLimit: 2750 })
  data.plan = makePlan(data, '2027-01-01').days
  return data
}
const train = (data: Data, before: string, skip: string[] = []) => {
  data.sets = data.plan.filter(day => day.date < before && day.target > 0 && !skip.includes(day.date))
    .map(day => ({ id: day.date, date: day.date, timestamp: day.date + 'T08:00:00Z', reps: day.target, variation: '', notes: '' }))
}

test('the suggested limits fit the plan they were suggested for', () => {
  const data = building()
  assert.equal(makePlan(data, '2027-01-01').shortfall, 0)
  assert.ok(Math.max(...data.plan.map(day => day.target)) < 550)
})

test('a replacement linear plan carries on from the current level and matches the plan being followed', () => {
  const data = building()
  for (const today of ['2027-02-15', '2027-06-01', '2027-11-08']) {
    train(data, today)
    const settings = continueFrom(data, today)
    assert.equal(settings.baseline, data.plan.find(day => day.date >= today && day.target > 0)!.target)
    assert.deepEqual(makePlan({ ...data, settings }, today).days, data.plan, today)
  }
  assert.equal(data.settings.baseline, 150, 'saved settings are not touched')
})

test('added reps, edited days and other models do not inflate the carried level', () => {
  let data = building()
  const today = '2027-03-01'
  const original = data.plan.find(day => day.date > today && day.target > 0)!
  train(data, today, ['2027-02-22', '2027-02-23'])
  data = applyCatchUp(data, today)
  data.overrides[today] = { target: 400, locked: true }
  data.plan = data.plan.map(day => day.date === today ? { ...day, target: 400 } : day)
  assert.equal(continueFrom(data, today).baseline, original.target)
  data.settings.model = 'weekly'
  assert.equal(continueFrom(data, today).baseline, 150)
  assert.equal(continueFrom(emptyData(), today).baseline, 0)
})

test('confirming twice in a row changes nothing the second time', () => {
  let data = building()
  const today = '2027-04-12'
  train(data, today)
  const confirm = () => { const settings = continueFrom(data, today); data = replacePlan(data, settings, makePlan({ ...data, settings }, today).days, today) }
  confirm()
  const once = structuredClone(data)
  confirm()
  assert.deepEqual(data, once)
})
