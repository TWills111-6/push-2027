export type Model = 'constant' | 'linear' | 'weekly' | 'nonlinear' | 'custom' | 'adaptive' | 'recovery' | 'monthly'
export interface SetRecord { id: string; date: string; timestamp: string; reps: number; variation: string; notes: string }
export interface Settings {
  goal: number; baseline: number; dailyLimit: number; weeklyLimit: number;
  restDays: number[]; model: Model; increment: number;
  recovery: { start: string; end: string; percent: number }[];
  monthly: number[]; presets: number[]; theme: 'system' | 'light' | 'dark';
  backupDays: number
}
export interface Override { target: number; locked: boolean }
export interface Day { date: string; target: number; kind: 'training' | 'rest' | 'recovery' }
export interface Data {
  revision: number; settings: Settings; sets: SetRecord[]; overrides: Record<string, Override>;
  plan: Day[]; lastBackup: string | null;
  checkIns: Record<string, 'ready' | 'reduce' | 'rest'>
  /** Reps of a saved target that were added to make up missed days (catchUp.ts). Absent when none. */
  catchUp?: Record<string, number>
}
export interface PlanResult {
  days: Day[]; projected: number; shortfall: number; conflicts: string[];
  remainingDays: number; remainingTrainingDays: number
}
export const MILESTONES = [
  ['Bronze', 50000], ['Silver', 66795], ['Gold', 100000],
  ['Platinum', 150000], ['Diamond', 200000], ['Legendary', 250000]
] as const
export const MODELS: Model[] = ['constant','linear','weekly','nonlinear','custom','adaptive','recovery','monthly']
export const DEFAULT_SETTINGS: Settings = {
  goal: 100000, baseline: 0, dailyLimit: 0, weeklyLimit: 0, restDays: [0, 3],
  model: 'constant', increment: 0, recovery: [], monthly: Array(12).fill(0),
  presets: [5, 10, 20], theme: 'system', backupDays: 14
}
export function emptyData(): Data {
  return { revision: 0, settings: structuredClone(DEFAULT_SETTINGS), sets: [], overrides: {}, plan: [], lastBackup: null, checkIns: {} }
}
