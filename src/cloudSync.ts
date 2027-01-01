import { createClient } from '@supabase/supabase-js'
import { readData, readSyncCheckpoint, validateData, writeSyncCheckpoint } from './storage.ts'
import { mergeSync, same, syncPayload, type ConflictChoice } from './syncMerge.ts'

const endpoint = import.meta.env.VITE_PUSH_SUPABASE_URL
const key = import.meta.env.VITE_PUSH_SUPABASE_KEY
export const cloud = endpoint && key ? createClient(endpoint, key, {
  auth: { flowType: 'pkce' },
  global: { fetch: (input, init) => {
    const timeout = AbortSignal.timeout(15_000)
    return fetch(input, { ...init, signal: init?.signal ? AbortSignal.any([timeout, init.signal]) : timeout })
  } },
}) : undefined

export async function syncAccount(account: string, choice?: ConflictChoice) {
  if (!cloud) throw new Error('Cloud sync is not configured.')
  const client = cloud
  return navigator.locks.request('push-2027-cloud-sync', async () => {
    const session = (await client.auth.getSession()).data.session
    if (session?.user.id !== account) throw new Error('Sign in again to sync.')
    const checkpoint = await readSyncCheckpoint()
    if (checkpoint?.account && checkpoint.account !== account) throw new Error('This browser is linked to another account. Use a separate browser profile.')
    if (!checkpoint) await writeSyncCheckpoint(account, null)
    const table = () => client.from('push_2027_sync')
    for (let attempt = 0; attempt < 4; attempt++) {
      const local = syncPayload(await readData())
      const result = await table().select('version,document').eq('owner', account).maybeSingle()
      if (result.error) throw new Error(result.error.message)
      const row = result.data
      if (!row && checkpoint?.base) throw new Error('Your cloud copy is missing. Local data is still available in Backups.')
      const remote = row ? syncPayload(validateData(row.document)) : null
      const merged = remote ? mergeSync(checkpoint?.base ?? null, local, remote, choice) : { data: local, conflicts: [] }
      if (merged.conflicts.length && !choice) return { conflicts: merged.conflicts, pending: false }
      if (!remote || !same(remote, merged.data)) {
        const write = row ? await table().update({ version: row.version + 1, document: merged.data })
          .eq('owner', account).eq('version', row.version).select('version').maybeSingle()
          : await table().insert({ owner: account, version: 1, document: merged.data }).select('version').single()
        if (write.error?.code === '23505' || (!write.error && !write.data)) {
          choice = undefined
          continue
        }
        if (write.error) throw new Error(write.error.message)
      }
      await writeSyncCheckpoint(account, merged.data, current => {
        const latest = syncPayload(current)
        const rebased = mergeSync(local, latest, merged.data, 'local').data
        return { ...rebased, revision: current.revision, lastBackup: current.lastBackup,
          settings: { ...rebased.settings, theme: current.settings.theme } }
      })
      // A set saved while this ran is not in the cloud copy yet.
      return { conflicts: [], pending: !same(syncPayload(await readData()), merged.data) }
    }
    throw new Error('Another device is syncing. Try again shortly.')
  })
}
