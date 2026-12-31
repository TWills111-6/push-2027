const YEAR = 2027
const DAY = 86_400_000
const KEYS = Array.from({ length: 365 }, (_, index) =>
  new Date(Date.UTC(YEAR, 0, 1 + index)).toISOString().slice(0, 10))
const KEY_SET = new Set(KEYS)

export function todayKey(now: Date = new Date()): string {
  const y = now.getFullYear(), m = now.getMonth() + 1, d = now.getDate()
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

export function dateKeys(): string[] {
  return [...KEYS]
}

export function isChallengeDate(value: string): boolean { return KEY_SET.has(value) }

export function weekday(value: string): number {
  if (!KEY_SET.has(value)) return NaN
  const [y, m, d] = value.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}

export function weekKey(value: string): string {
  if (!KEY_SET.has(value)) return ''
  const [y, m, d] = value.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d))
  const day = date.getUTCDay() || 7
  date.setUTCDate(date.getUTCDate() + 4 - day)
  const isoYear = date.getUTCFullYear()
  const first = new Date(Date.UTC(isoYear, 0, 1))
  const week = Math.ceil((((date.getTime() - first.getTime()) / DAY) + 1) / 7)
  return `${isoYear}-W${String(week).padStart(2, '0')}`
}
