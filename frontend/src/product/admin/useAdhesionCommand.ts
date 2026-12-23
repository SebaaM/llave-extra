import { useEffect, useRef, useState } from 'react'
import { api, ApiError, currentSessionVersion } from '../api'
import { adminApi } from './api'
import type { PendingCommand } from './api'
import { messageOf } from '../shared'

type AdhesionCommand = PendingCommand & { method: 'POST' | 'PATCH' }
const pendingCommands = new Map<string, AdhesionCommand>()
const runningCommands = new Set<string>()
let pendingSession = -1
if (typeof window !== "undefined") window.addEventListener("llave:private-state-invalidated", () => {
  pendingCommands.clear()
  runningCommands.clear()
})

export function useAdhesionCommand(scope: string, reload: () => void, own = false) {
  const session = currentSessionVersion()
  const [pending, setPending] = useState<AdhesionCommand | null>(() => pendingSession === session ? pendingCommands.get(scope) ?? null : null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    if (pendingSession !== session) {
      pendingCommands.clear()
      runningCommands.clear()
      pendingSession = session
    }
    return () => { mounted.current = false }
  }, [session])

  async function submit(request: AdhesionCommand) {
    if (currentSessionVersion() !== session || runningCommands.has(scope)) return
    const command = pendingCommands.get(scope) ?? request
    pendingCommands.set(scope, command)
    runningCommands.add(scope)
    setPending(command)
    setBusy(true)
    setError('')
    const current = () => mounted.current && currentSessionVersion() === session
    try {
      await (own ? api : adminApi)(command.path, { method: command.method, body: command.body, idempotencyKey: command.key })
      if (currentSessionVersion() !== session) return
      pendingCommands.delete(scope)
      if (current()) { setPending(null); reload() }
    } catch (failure) {
      if (currentSessionVersion() !== session) return
      // An explicit client error confirms that this command was not applied.
      if (failure instanceof ApiError && [400, 403, 404, 409].includes(failure.status)) {
        pendingCommands.delete(scope)
        if (current()) { setPending(null); if (own) reload() }
      }
      if (current()) setError(messageOf(failure))
    } finally {
      if (currentSessionVersion() === session) runningCommands.delete(scope)
      if (current()) setBusy(false)
    }
  }
  function refresh() { setError(''); reload() }
  return { busy, pending, error, submit, refresh }
}
