import { test } from 'node:test'
import assert from 'node:assert/strict'
import { emptyData } from '../src/types.ts'
import { mergeSync, syncPayload } from '../src/syncMerge.ts'

const workout = (id: string, reps: number) => ({ id, date: '2027-01-01', timestamp: '2027-01-01T10:00:00Z', reps, variation: '', notes: '' })

test('a new device pulls the plan and safely combines independent workouts', () => {
  const pc = emptyData()
  pc.settings.goal = 48_000
  pc.settings.theme = 'dark'
  pc.plan = [{ date: '2027-01-01', target: 30, kind: 'training' }]
  pc.sets.push(workout('pc', 8))
  const phone = emptyData()
  phone.sets.push(workout('phone', 12))
  const merged = mergeSync(null, syncPayload(phone), syncPayload(pc))
  assert.deepEqual(merged.conflicts, [])
  assert.deepEqual(merged.data.sets.map(set => set.id), ['pc', 'phone'])
  assert.equal(merged.data.settings.goal, 48_000)
  assert.equal(merged.data.settings.theme, 'system')
  assert.deepEqual(merged.data.plan, pc.plan)
})

test('offline deletion and an independent new set merge without resurrection', () => {
  const base = emptyData()
  base.sets.push(workout('delete', 5), workout('keep', 6))
  const phone = structuredClone(base)
  phone.sets.shift()
  const pc = structuredClone(base)
  pc.sets.push(workout('new', 15))
  assert.deepEqual(mergeSync(base, phone, pc).data.sets.map(set => set.id), ['keep', 'new'])
})

test('edit versus delete is surfaced and explicit resolution keeps unrelated sets', () => {
  const base = emptyData()
  base.sets.push(workout('same', 5))
  const local = structuredClone(base)
  local.sets[0].reps = 8
  const remote = structuredClone(base)
  remote.sets = [workout('other', 2)]
  assert.deepEqual(mergeSync(base, local, remote).conflicts, ['workout sets'])
  assert.deepEqual(mergeSync(base, local, remote, 'remote').data.sets.map(set => set.id), ['other'])
  assert.deepEqual(mergeSync(base, local, remote, 'local').data.sets.map(set => set.id), ['other', 'same'])
})

test('competing training limits and schedules are resolved together', () => {
  const base = emptyData()
  const local = structuredClone(base)
  local.settings.weeklyLimit = 150
  const remote = structuredClone(base)
  remote.settings.weeklyLimit = 400
  remote.plan = [{ date: '2027-01-01', target: 125, kind: 'training' }]
  assert.deepEqual(mergeSync(base, local, remote).conflicts, ['plan and training settings'])
  assert.deepEqual(mergeSync(base, local, remote, 'remote').data.plan, remote.plan)
  assert.deepEqual(mergeSync(base, local, remote, 'local').data.plan, [])
})
