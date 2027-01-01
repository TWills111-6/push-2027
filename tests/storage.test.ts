import 'fake-indexeddb/auto'
import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { emptyData } from '../src/types.ts'
import { readData, subscribeData, updateData } from '../src/storage.ts'
import { exportCsv, exportJson, parseBackup, restoreBackup } from '../src/backup.ts'

const DB_NAME = 'push-2027'

function resetDatabase(): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DB_NAME)
    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('database reset blocked'))
  })
}

beforeEach(resetDatabase)

test('first read creates and returns a valid empty document', async () => {
  const data = await readData()
  assert.deepEqual(data, emptyData())
})

test('updates are atomic, increment revision and serialize concurrent changes', async () => {
  const makeChange = (id: string) => (previous: ReturnType<typeof emptyData>) => ({
    ...previous,
    sets: [...previous.sets, { id, date: '2027-01-01', timestamp: '2027-01-01T12:00:00.000Z', reps: 1, variation: 'push-up', notes: '' }],
  })
  const [one, two] = await Promise.all([updateData(makeChange('one')), updateData(makeChange('two'))])
  assert.equal(one.revision, 1)
  assert.equal(two.revision, 2)
  const final = await readData()
  assert.equal(final.revision, 2)
  assert.deepEqual(final.sets.map(set => set.id), ['one', 'two'])
})

test('subscriber gets same-tab notification and can unsubscribe', async () => {
  let calls = 0
  const unsubscribe = subscribeData(() => calls++)
  await updateData(data => data)
  assert.equal(calls, 1)
  unsubscribe()
  await updateData(data => data)
  assert.equal(calls, 1)
})

test('subscriber receives changes broadcast by another tab once', async () => {
  let calls = 0
  let notify!: () => void
  let timeout: ReturnType<typeof setTimeout> | undefined
  const received = new Promise<void>((resolve, reject) => {
    notify = resolve
    timeout = setTimeout(() => reject(new Error('Cross-tab notification was not delivered.')), 2000)
  })
  const unsubscribe = subscribeData(() => { calls++; notify() })
  const otherTab = new BroadcastChannel('push-2027-data')
  try {
    otherTab.postMessage({ type: 'data-changed', source: 'other-tab' })
    await received
    assert.equal(calls, 1)
  } finally {
    clearTimeout(timeout)
    otherTab.close()
    unsubscribe()
  }
})

test('historical valid dates are accepted, invalid civil dates are rejected', async () => {
  await updateData(data => ({ ...data, sets: [{ id: 'old', date: '2027-02-28', timestamp: '1999-02-28T08:00:00Z', reps: 3, variation: '', notes: '' }] }))
  await assert.rejects(updateData(data => ({ ...data, sets: [{ id: 'bad', date: '2027-02-29', timestamp: '2027-02-28T08:00:00Z', reps: 3, variation: '', notes: '' }] })), /real date/)
  assert.equal((await readData()).sets[0].id, 'old')
})

test('exact duplicate IDs dedupe and conflicting duplicate IDs reject without writing', async () => {
  const record = { id: 'same', date: '2027-01-01', timestamp: '2027-01-01T00:00:00Z', reps: 5, variation: 'standard', notes: '' }
  const saved = await updateData(data => ({ ...data, sets: [record, { ...record }] }))
  assert.equal(saved.sets.length, 1)
  await assert.rejects(updateData(data => ({ ...data, sets: [record, { ...record, reps: 6 }] })), /conflicting records/)
  assert.equal((await readData()).sets[0].reps, 5)
})

test('backup JSON round trips and rejects unknown versions and malformed data', () => {
  const data = emptyData()
  data.sets = [{ id: 'x', date: '2027-03-01', timestamp: '2027-03-01T09:00:00Z', reps: 8, variation: 'wide', notes: 'ok' }]
  const json = exportJson(data)
  assert.deepEqual(parseBackup(json), data)
  assert.throws(() => parseBackup(json.replace('"version": 1', '"version": 2')), /version/)
  assert.throws(() => parseBackup('{'), /valid JSON/)
})

test('CSV quotes values and neutralizes spreadsheet formulas', () => {
  const data = emptyData()
  data.sets = [{ id: 'x', date: '2027-01-01', timestamp: '2027-01-01T00:00:00Z', reps: 4, variation: 'wide, "slow"', notes: ' =HYPERLINK("x")' }]
  const csv = exportCsv(data)
  assert.match(csv, /"wide, ""slow"""/)
  assert.match(csv, /"' =HYPERLINK\(""x""\)"/)
})

test('restore replaces data atomically and increments the existing revision', async () => {
  await updateData(data => ({ ...data, settings: { ...data.settings, goal: 222 } }))
  const imported = emptyData()
  imported.settings.goal = 333
  imported.sets = [{ id: 'restored', date: '2027-01-01', timestamp: '2026-12-31T11:00:00Z', reps: 2, variation: 'standard', notes: '' }]
  const restored = await restoreBackup(imported)
  assert.equal(restored.revision, 2)
  assert.equal(restored.settings.goal, 333)
  assert.equal(restored.sets[0].id, 'restored')
  assert.equal((await readData()).revision, 2)
})

test('version 1 upgrade preserves records and populates new fields', async () => {
  const legacy = emptyData()
  legacy.sets = [{ id: 'legacy', date: '2027-02-01', timestamp: '2027-02-01T09:00:00Z', reps: 8, variation: 'wide', notes: '' }]
  const { checkIns, lastBackup, ...oldDocument } = legacy
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => request.result.createObjectStore('documents').put(oldDocument, 'current')
    request.onsuccess = () => { request.result.close(); resolve() }
    request.onerror = () => reject(request.error)
  })
  assert.deepEqual(await readData(), legacy)
})

test('sync checkpoint and data commit together and cannot switch account', async () => {
  const { readSyncCheckpoint, writeSyncCheckpoint } = await import('../src/storage.ts')
  const base = emptyData()
  base.settings.goal = 72_000
  await writeSyncCheckpoint('account-a', base, prior => ({ ...prior, settings: base.settings }))
  assert.equal((await readData()).settings.goal, 72_000)
  assert.equal((await readSyncCheckpoint())?.base?.settings.goal, 72_000)
  await assert.rejects(writeSyncCheckpoint('account-b', null, () => emptyData()), /another account/)
  assert.equal((await readData()).settings.goal, 72_000)
})
