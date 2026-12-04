import { useCallback, useEffect, useState } from 'react'
import { ApiError } from './api'
import { homeProposals } from './catalog'
import type { PublicBenefit } from './catalog'
import { messageOf } from './shared'

type ProposalState = { revision: number; enabled: boolean | null; benefits: PublicBenefit[]; error: string }

export function useHomeProposals() {
  const [revision, setRevision] = useState(0)
  const [state, setState] = useState<ProposalState | null>(null)
  const retry = useCallback(() => setRevision(value => value + 1), [])

  useEffect(() => {
    const controller = new AbortController()
    const save = (enabled: boolean | null, benefits: PublicBenefit[], error = '') => {
      if (!controller.signal.aborted) setState({ revision, enabled, benefits, error })
    }
    void homeProposals(controller.signal)
      .then(({ results }) => save(true, results.slice(0, 3)))
      .catch(error => {
        if (error instanceof ApiError && error.status === 404) save(false, [])
        else save(null, [], messageOf(error))
      })
    return () => controller.abort()
  }, [revision])

  useEffect(() => {
    const refresh = () => { if (document.visibilityState === 'visible') retry() }
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [retry])

  const current = state?.revision === revision ? state : null
  return { enabled: current?.enabled ?? null, benefits: current?.benefits ?? [], loading: !current, error: current?.error ?? '', retry }
}
