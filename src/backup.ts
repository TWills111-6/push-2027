import type { Data } from './types.ts'
import { updateData, validateData } from './storage.ts'

const BACKUP_FORMAT = 'push-2027-backup'
const BACKUP_VERSION = 1

export function exportJson(data: Data): string {
  return `${JSON.stringify({ format: BACKUP_FORMAT, version: BACKUP_VERSION, data: validateData(data) }, null, 2)}\n`
}

export function parseBackup(json: string): Data {
  if (typeof json !== 'string' || json.length > 50_000_000) throw new TypeError('Backup must be a JSON string under 50 MB')
  let parsed: unknown
  try { parsed = JSON.parse(json) } catch { throw new TypeError('Backup is not valid JSON') }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) throw new TypeError('Backup must be an object')
  const envelope = parsed as Record<string, unknown>
  if (envelope.format !== BACKUP_FORMAT) throw new TypeError('Backup format is not supported')
  if (envelope.version !== BACKUP_VERSION) throw new TypeError('Backup version is not supported')
  return validateData(envelope.data)
}

function csvCell(value: string | number): string {
  let text = String(value)
  // Prefix a quote before formula-like content, including values with leading whitespace/control chars.
  if (/^[\s\u0000-\u001f]*[=+\-@]/.test(text)) text = `'${text}`
  return `"${text.replace(/"/g, '""')}"`
}

export function exportCsv(data: Data): string {
  const safe = validateData(data)
  const rows = [
    ['id', 'date', 'timestamp', 'reps', 'variation', 'notes'],
    ...safe.sets.map(set => [set.id, set.date, set.timestamp, set.reps, set.variation, set.notes]),
  ]
  return `${rows.map(row => row.map(csvCell).join(',')).join('\r\n')}\r\n`
}

/** Atomically replace the current document; its monotonically increasing local revision is retained. */
export async function restoreBackup(data: Data): Promise<Data> {
  const replacement = validateData(data)
  return updateData(previous => ({ ...replacement, revision: previous.revision + 1 }))
}
