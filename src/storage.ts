import { withCatchUp } from './catchUp.ts'
import { isChallengeDate } from './dates.ts'
import { emptyData, MODELS } from './types.ts'
import type { Data, Day, Model, SetRecord, Settings } from './types.ts'

const DATABASE_NAME = 'push-2027'
const DATABASE_VERSION = 2
const DOCUMENT_STORE = 'documents'
const DOCUMENT_KEY = 'current'
const CHANNEL_NAME = 'push-2027-data'
const CLIENT_ID = `${Date.now()}-${Math.random().toString(36).slice(2)}`

type Listener = () => void
const listeners = new Set<Listener>()
let channel: BroadcastChannel | null = null

function fail(message: string): never {
  throw new TypeError(`Invalid PUSH 2027 data: ${message}`)
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function integer(value: unknown, name: string, max = 1_000_000_000): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value > max) fail(`${name} must be an integer from 0 to ${max}`)
  return value
}

function validDate(value: unknown, name: string): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) fail(`${name} must be a YYYY-MM-DD date`)
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) fail(`${name} is not a real date`)
  if (!isChallengeDate(value)) fail(`${name} falls outside the 2027 challenge`)
  return value
}

function timestamp(value: unknown, name: string): string {
  if (typeof value !== 'string' || value.length > 64 || !/^\d{4}-\d\d-\d\dT/.test(value) || !Number.isFinite(Date.parse(value))) fail(`${name} must be a valid timestamp`)
  return value
}

function validateSettings(value: unknown): Settings {
  if (!isObject(value)) fail('settings must be an object')
  const allowed = ['goal', 'baseline', 'dailyLimit', 'weeklyLimit', 'restDays', 'model', 'increment', 'recovery', 'monthly', 'presets', 'theme', 'backupDays']
  if (Object.keys(value).some(key => !allowed.includes(key))) fail('settings contains unknown fields')
  for (const key of allowed) if (!(key in value)) fail(`settings.${key} is required`)
  if (!MODELS.includes(value.model as Model)) fail('settings.model is unsupported')
  if (!['system', 'light', 'dark'].includes(String(value.theme))) fail('settings.theme is unsupported')
  if (!Array.isArray(value.restDays) || value.restDays.some(day => !Number.isInteger(day) || (day as number) < 0 || (day as number) > 6) || new Set(value.restDays).size !== value.restDays.length) fail('settings.restDays must contain unique weekdays 0 to 6')
  if (!Array.isArray(value.recovery)) fail('settings.recovery must be an array')
  const recovery = value.recovery.map((entry, index) => {
    if (!isObject(entry) || Object.keys(entry).some(k => !['start', 'end', 'percent'].includes(k))) fail(`settings.recovery[${index}] is invalid`)
    const start = validDate(entry.start, `settings.recovery[${index}].start`)
    const end = validDate(entry.end, `settings.recovery[${index}].end`)
    if (start > end) fail(`settings.recovery[${index}] ends before it starts`)
    const percent = integer(entry.percent, `settings.recovery[${index}].percent`, 100)
    return { start, end, percent }
  })
  if (!Array.isArray(value.monthly) || value.monthly.length !== 12) fail('settings.monthly must contain 12 values')
  if (!Array.isArray(value.presets) || value.presets.length > 100) fail('settings.presets must be an array of at most 100 values')
  return {
    goal: integer(value.goal, 'settings.goal'), baseline: integer(value.baseline, 'settings.baseline'),
    dailyLimit: integer(value.dailyLimit, 'settings.dailyLimit'), weeklyLimit: integer(value.weeklyLimit, 'settings.weeklyLimit'),
    restDays: [...value.restDays] as number[], model: value.model as Model,
    increment: integer(value.increment, 'settings.increment'), recovery,
    monthly: value.monthly.map((n, i) => integer(n, `settings.monthly[${i}]`)),
    presets: value.presets.map((n, i) => integer(n, `settings.presets[${i}]`)),
    theme: value.theme as Settings['theme'], backupDays: integer(value.backupDays, 'settings.backupDays', 365),
  }
}

function validateSet(value: unknown, index: number): SetRecord {
  if (!isObject(value)) fail(`sets[${index}] must be an object`)
  const { id, date, timestamp: at, reps, variation, notes } = value
  if (typeof id !== 'string' || id.length < 1 || id.length > 200) fail(`sets[${index}].id is invalid`)
  if (typeof variation !== 'string' || variation.length > 200) fail(`sets[${index}].variation is invalid`)
  if (typeof notes !== 'string' || notes.length > 10_000) fail(`sets[${index}].notes is invalid`)
  const count = integer(reps, `sets[${index}].reps`)
  if (!count) fail(`sets[${index}].reps must be positive`)
  return { id, date: validDate(date, `sets[${index}].date`), timestamp: timestamp(at, `sets[${index}].timestamp`), reps: count, variation, notes }
}

/** Validate and detach persisted data. Exact duplicate set IDs collapse; divergent records sharing an ID fail. */
export function validateData(value: unknown): Data {
  if (!isObject(value)) fail('document must be an object')
  const revision = integer(value.revision, 'revision', Number.MAX_SAFE_INTEGER)
  const settings = validateSettings(value.settings)
  if (!Array.isArray(value.sets)) fail('sets must be an array')
  const byId = new Map<string, SetRecord>()
  for (const [index, raw] of value.sets.entries()) {
    const record = validateSet(raw, index)
    const existing = byId.get(record.id)
    if (existing && (existing.date !== record.date || existing.timestamp !== record.timestamp || existing.reps !== record.reps || existing.variation !== record.variation || existing.notes !== record.notes)) fail(`sets contains conflicting records for id ${record.id}`)
    if (!existing) byId.set(record.id, record)
  }
  if (!isObject(value.overrides)) fail('overrides must be an object')
  const overrides: Data['overrides'] = {}
  for (const [date, override] of Object.entries(value.overrides)) {
    validDate(date, `overrides key ${date}`)
    if (!isObject(override) || typeof override.locked !== 'boolean') fail(`overrides.${date} is invalid`)
    overrides[date] = { target: integer(override.target, `overrides.${date}.target`), locked: override.locked }
  }
  if (!Array.isArray(value.plan)) fail('plan must be an array')
  const seenDays = new Set<string>()
  const plan: Day[] = value.plan.map((raw, index) => {
    if (!isObject(raw)) fail(`plan[${index}] must be an object`)
    const date = validDate(raw.date, `plan[${index}].date`)
    if (seenDays.has(date)) fail(`plan contains duplicate date ${date}`)
    seenDays.add(date)
    if (!['training', 'rest', 'recovery'].includes(String(raw.kind))) fail(`plan[${index}].kind is invalid`)
    return { date, target: integer(raw.target, `plan[${index}].target`), kind: raw.kind as Day['kind'] }
  })
  if (value.lastBackup !== null) timestamp(value.lastBackup, 'lastBackup')
  if (!isObject(value.checkIns)) fail('checkIns must be an object')
  const checkIns: Data['checkIns'] = {}
  for (const [date, state] of Object.entries(value.checkIns)) {
    validDate(date, `checkIns key ${date}`)
    if (!['ready', 'reduce', 'rest'].includes(String(state))) fail(`checkIns.${date} is invalid`)
    checkIns[date] = state as Data['checkIns'][string]
  }
  const data: Data = { revision, settings, sets: [...byId.values()], overrides, plan, lastBackup: value.lastBackup as string | null, checkIns }
  if (value.catchUp === undefined) return data
  if (!isObject(value.catchUp)) fail('catchUp must be an object')
  const targets = new Map(plan.map(day => [day.date, day.target]))
  const catchUp: Record<string, number> = {}
  for (const [date, reps] of Object.entries(value.catchUp)) {
    validDate(date, `catchUp key ${date}`)
    catchUp[date] = Math.min(integer(reps, `catchUp.${date}`), targets.get(date) ?? 0)
  }
  return withCatchUp(data, catchUp)
}

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('IndexedDB is unavailable'))
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(DOCUMENT_STORE)) {
        db.createObjectStore(DOCUMENT_STORE)
      } else {
        const store = request.transaction!.objectStore(DOCUMENT_STORE)
        const read = store.get(DOCUMENT_KEY)
        read.onsuccess = () => {
          if (isObject(read.result)) {
            store.put({ checkIns: {}, lastBackup: null, ...read.result }, DOCUMENT_KEY)
          }
        }
      }
    }
    request.onsuccess = () => {
      const db = request.result
      db.onversionchange = () => db.close()
      resolve(db)
    }
    request.onerror = () => reject(request.error ?? new Error('Could not open IndexedDB'))
    request.onblocked = () => reject(new Error('IndexedDB upgrade is blocked by another open tab'))
  })
}

function transact<T>(mode: IDBTransactionMode, operation: (store: IDBObjectStore, transaction: IDBTransaction) => IDBRequest<T>): Promise<T> {
  return openDatabase().then(db => new Promise<T>((resolve, reject) => {
    let request: IDBRequest<T>
    try {
      const transaction = db.transaction(DOCUMENT_STORE, mode)
      request = operation(transaction.objectStore(DOCUMENT_STORE), transaction)
      let result: T
      request.onsuccess = () => { result = request.result }
      transaction.oncomplete = () => { db.close(); resolve(result!) }
      transaction.onabort = () => { db.close(); reject(transaction.error ?? new Error('IndexedDB transaction aborted')) }
      transaction.onerror = () => { /* onabort supplies the rejection */ }
    } catch (error) {
      db.close()
      reject(error)
    }
  }))
}

export async function readData(): Promise<Data> {
  const stored = await transact<unknown>('readonly', store => store.get(DOCUMENT_KEY))
  return stored === undefined ? emptyData() : validateData(stored)
}

function announceChange(): void {
  for (const callback of [...listeners]) callback()
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      channel ??= new BroadcastChannel(CHANNEL_NAME)
      ;(channel as BroadcastChannel & { unref?: () => void }).unref?.()
      channel.postMessage({ type: 'data-changed', source: CLIENT_ID })
    } catch { /* Local storage remains successful when messaging is unavailable. */ }
  }
}

export async function updateData(change: (previous: Data) => Data): Promise<Data> {
  const db = await openDatabase()
  const result = await new Promise<Data>((resolve, reject) => {
    const transaction = db.transaction(DOCUMENT_STORE, 'readwrite')
    const store = transaction.objectStore(DOCUMENT_STORE)
    let next: Data | undefined
    let failure: unknown
    const request = store.get(DOCUMENT_KEY)
    request.onsuccess = () => {
      try {
        const previous = request.result === undefined ? emptyData() : validateData(request.result)
        const candidate = change(structuredClone(previous))
        next = validateData({ ...candidate, revision: previous.revision + 1 })
        store.put(next, DOCUMENT_KEY)
      } catch (error) {
        failure = error
        transaction.abort()
      }
    }
    transaction.oncomplete = () => { db.close(); resolve(next!) }
    transaction.onabort = () => { db.close(); reject(failure ?? transaction.error ?? new Error('IndexedDB transaction aborted')) }
    transaction.onerror = () => { /* onabort supplies the rejection */ }
  })
  announceChange()
  return result
}

export function subscribeData(callback: Listener): () => void {
  listeners.add(callback)
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      channel ??= new BroadcastChannel(CHANNEL_NAME)
      ;(channel as BroadcastChannel & { unref?: () => void }).unref?.()
      channel.onmessage = event => {
        if (event.data?.type === 'data-changed' && event.data.source !== CLIENT_ID) {
          for (const listener of [...listeners]) listener()
        }
      }
    } catch { /* Subscription still receives same-tab notifications. */ }
  }
  return () => listeners.delete(callback)
}

export async function requestPersistence(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false
  try { return await navigator.storage.persist() } catch { return false }
}
export interface SyncCheckpoint { account: string; base: Data | null }
export async function readSyncCheckpoint(): Promise<SyncCheckpoint | undefined> {
  return transact('readonly', store => store.get('sync-checkpoint'))
}

/** Update the local document and its common sync ancestor atomically. */
export async function writeSyncCheckpoint(account: string, base: Data | null, combine?: (current: Data) => Data) {
  const db = await openDatabase()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(DOCUMENT_STORE, 'readwrite')
    const store = tx.objectStore(DOCUMENT_STORE)
    const checkpoint = store.get('sync-checkpoint')
    const document = store.get(DOCUMENT_KEY)
    let failure: unknown
    document.onsuccess = () => {
      try {
        if (checkpoint.result && checkpoint.result.account !== account) throw new Error('This browser is linked to another account. Use a separate browser profile.')
        const current = document.result === undefined ? emptyData() : validateData(document.result)
        const next = combine?.(current)
        if (next && JSON.stringify(current) !== JSON.stringify(next)) {
          store.put(validateData({ ...next, revision: current.revision + 1 }), DOCUMENT_KEY)
        }
        store.put({ account, base }, 'sync-checkpoint')
      } catch (error) {
        failure = error
        tx.abort()
      }
    }
    tx.oncomplete = () => { db.close(); resolve() }
    tx.onabort = () => { db.close(); reject(failure ?? tx.error ?? new Error('Sync transaction aborted.')) }
  })
  if (combine) announceChange()
}
