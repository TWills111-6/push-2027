import { emptyData, type Data } from './types.ts'

function stableJson(value: unknown): string | undefined {
  return JSON.stringify(value, (_key, entry) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return entry
    return Object.fromEntries(Object.keys(entry).sort().map(key => [key, entry[key]]))
  })
}
export const same = (a: unknown, b: unknown) => stableJson(a) === stableJson(b)
export function syncPayload(data: Data): Data {
  return { ...data, revision: 0, settings: { ...data.settings, theme: 'system' }, lastBackup: null,
    sets: [...data.sets].sort((a, b) => a.id.localeCompare(b.id)) }
}

export type ConflictChoice = 'local' | 'remote'
export function mergeSync(base: Data | null, local: Data, remote: Data, choice?: ConflictChoice) {
  const conflicts: string[] = []
  const previous = base ?? emptyData()
  function merge<T>(label: string, old: T, here: T, there: T): T {
    if (same(here, there) || same(there, old)) return here
    if (same(here, old)) return there
    conflicts.push(label)
    return choice === 'remote' ? there : here
  }
  function records<T>(label: string, old: Record<string, T>, here: Record<string, T>, there: Record<string, T>) {
    const result: [string, T][] = []
    for (const key of new Set([...Object.keys(old), ...Object.keys(here), ...Object.keys(there)])) {
      const value = merge<T | undefined>(label, Object.hasOwn(old, key) ? old[key] : undefined,
        Object.hasOwn(here, key) ? here[key] : undefined, Object.hasOwn(there, key) ? there[key] : undefined)
      if (value !== undefined) result.push([key, value])
    }
    return Object.fromEntries(result)
  }
  const sets = (data: Data) => Object.fromEntries(data.sets.map(set => [set.id, set]))
  // A generated plan, its limits and calendar overrides are one coherent unit.
  // App versions from before added reps were recorded drop that record when they sync. If the
  // targets are unchanged the record still describes them, so restore it from a copy that has it.
  const addedReps = (data: Data) => data.catchUp ??
    [local, remote, previous].find(copy => copy.catchUp && same(copy.plan, data.plan))?.catchUp
  const plan = (data: Data) => {
    const { theme, presets, backupDays, ...settings } = data.settings
    return { settings, plan: data.plan, overrides: data.overrides, catchUp: addedReps(data) }
  }
  const schedule = merge('plan and training settings', plan(previous), plan(local), plan(remote))
  const presets = merge('quick-add presets', previous.settings.presets, local.settings.presets, remote.settings.presets)
  const backupDays = merge('backup reminder', previous.settings.backupDays, local.settings.backupDays, remote.settings.backupDays)
  const data = syncPayload({ ...local, ...schedule,
    settings: { ...local.settings, ...schedule.settings, presets, backupDays },
    sets: Object.values(records('workout sets', sets(previous), sets(local), sets(remote))),
    checkIns: records('recovery check-ins', previous.checkIns, local.checkIns, remote.checkIns),
  })
  return { data, conflicts: [...new Set(conflicts)] }
}
