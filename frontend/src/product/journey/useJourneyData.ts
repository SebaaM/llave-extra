import { useCallback, useEffect, useRef, useState } from 'react'
import { api, currentSessionVersion, profilePath } from '../api'
import type { Consumption, PersonalDetails, Progress, Wallet } from '../api'

type JourneyOwner = { identity: number; version: number }
type JourneySnapshot = JourneyOwner & { wallet: Wallet; progress: Progress; history: Consumption[] }
type ProfileSnapshot = JourneyOwner & { personalDetails: PersonalDetails | null }

export function useJourneyData(
  touristId: number | undefined,
  path: string,
  stillCurrent: (version: number, identity: number) => boolean,
  onError: (error: unknown) => void,
) {
  const [snapshot, setSnapshot] = useState<JourneySnapshot | null>(null)
  const [profile, setProfile] = useState<ProfileSnapshot | null>(null)
  const [profileAttempt, setProfileAttempt] = useState(0)
  const pending = useRef<AbortController | null>(null)
  const pendingProfile = useRef<AbortController | null>(null)
  const preloadedEntry = useRef<JourneyOwner | null>(null)
  const inJourney = path === '/mi-viaje'
  const sessionVersion = currentSessionVersion()

  const cancel = useCallback(() => {
    const request = pending.current
    pending.current = null
    request?.abort()
  }, [])
  useEffect(() => cancel, [cancel])

  const clear = useCallback(() => {
    cancel()
    pendingProfile.current?.abort()
    preloadedEntry.current = null
    setSnapshot(null)
    setProfile(null)
  }, [cancel])

  const load = useCallback(async (identity: number) => {
    const version = currentSessionVersion()
    if (!stillCurrent(version, identity)) return
    cancel()
    const request = new AbortController()
    pending.current = request
    const isLatest = () => pending.current === request && stillCurrent(version, identity)
    const options = { signal: request.signal }
    try {
      const [wallet, progress, history] = await Promise.all([
        api<Wallet>('/api/v1/me/wallet/', options),
        api<Progress>('/api/v1/me/progress/', options),
        api<Consumption[]>('/api/v1/me/consumptions/', options),
      ])
      if (isLatest()) setSnapshot({ identity, version, wallet, progress, history })
    } catch (error) {
      request.abort()
      if (isLatest()) throw error
    } finally {
      if (pending.current === request) pending.current = null
    }
  }, [cancel, stillCurrent])

  const preload = useCallback((identity: number, target: string) => {
    preloadedEntry.current = target === '/mi-viaje' ? { identity, version: currentSessionVersion() } : null
    return load(identity)
  }, [load])

  useEffect(() => {
    const entry = preloadedEntry.current
    preloadedEntry.current = null
    if (!inJourney || touristId === undefined) return
    // Restoration or login already started the load for this entry, even if it settled before the effect.
    if (entry?.identity === touristId && entry.version === currentSessionVersion()) return
    let active = true
    void load(touristId).catch(error => { if (active) onError(error) })
    return () => { active = false }
  }, [inJourney, touristId, load, onError])

  const refreshProfile = useCallback(() => {
    pendingProfile.current?.abort()
    setProfile(null)
    setProfileAttempt(attempt => attempt + 1)
  }, [])

  useEffect(() => {
    if (!inJourney || touristId === undefined || !stillCurrent(sessionVersion, touristId)) return
    const request = new AbortController()
    pendingProfile.current = request
    const finish = (personalDetails: PersonalDetails | null) => {
      if (!request.signal.aborted && stillCurrent(sessionVersion, touristId)) {
        setProfile({ identity: touristId, version: sessionVersion, personalDetails })
      }
    }
    void api<PersonalDetails>(profilePath, { signal: request.signal }).then(finish, () => finish(null))
    return () => {
      request.abort()
      if (pendingProfile.current === request) pendingProfile.current = null
    }
  }, [inJourney, touristId, sessionVersion, stillCurrent, profileAttempt])

  const journey = snapshot && snapshot.identity === touristId && snapshot.version === sessionVersion ? snapshot : null
  const personalDetails = inJourney && profile?.identity === touristId && profile?.version === sessionVersion
    ? profile.personalDetails : undefined
  return { journey, personalDetails, refreshProfile, clear, load, preload }
}
