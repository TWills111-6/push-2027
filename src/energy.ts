import { isChallengeDate } from './dates.ts'
import type { Data, Day } from './types.ts'

/* Energy choices are stored in `checkIns`, whose three values older copies of the app,
   backups and cloud documents already accept. A choice only changes the suggestion shown:
   the saved plan stays as it was. */
export type Energy = Data['checkIns'][string]
export const ENERGY_LEVELS: Energy[] = ['ready', 'reduce', 'rest']
export const ENERGY: Record<Energy, { label: string; mark: string; share: number; detail: string }> = {
  ready: { label: 'Good energy', mark: 'G', share: 1, detail: 'Saved target' },
  reduce: { label: 'Low energy', mark: 'L', share: .5, detail: 'Half on regular training days' },
  rest: { label: 'Rest', mark: 'R', share: 0, detail: 'No reps suggested' },
}

export interface Workload {
  /** Target in the saved plan, or null when the date has no saved plan. */
  saved: number | null
  /** Saved target adjusted for energy. Never higher than the saved target. */
  suggested: number | null
  energy?: Energy
  /** Low energy keeps this already-reduced recovery target. */
  usesRecoveryTarget: boolean
}

/* Older releases could overwrite a target and mark it recovery. There is no
   reliable way to distinguish those records from planned recovery days. Low
   energy keeps the saved recovery target in either case. */
/** `day` is the saved plan entry when the caller already has it; null means there is none. */
export function workload(data: Data, date: string, day: Day | null = data.plan.find(item => item.date === date) ?? null): Workload {
  const energy = data.checkIns[date]
  const saved = day ? day.target : null
  const usesRecoveryTarget = energy === 'reduce' && day?.kind === 'recovery'
  let suggested = saved
  if (energy === 'rest') suggested = 0
  else if (energy && saved !== null && !usesRecoveryTarget) suggested = Math.floor(saved * ENERGY[energy].share)
  return { saved, suggested, energy, usesRecoveryTarget }
}

/** Record or clear (undefined) the energy choice for one date. Nothing else changes. */
export function setEnergy(data: Data, date: string, energy: Energy | undefined): Data {
  if (!isChallengeDate(date)) throw new Error('Choose a date in the 2027 challenge.')
  const checkIns = { ...data.checkIns }
  if (energy) checkIns[date] = energy
  else delete checkIns[date]
  return { ...data, checkIns }
}
