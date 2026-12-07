import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ApiError, currentSessionVersion } from '../api'
import { ProductLink } from '../navigation'
import { messageOf } from '../shared'
import { collection, detail, makeCommand, sendCommand } from './api'
import type { PendingCommand } from './api'
import { clientIsActive, onboardingPath, personName, userListParams } from './directory'
import { useAdminLoad, useDirtyGuard } from './hooks'
import type { Row } from './types'
import { BackLink, LoadState, Status } from './UI'
import './onboarding.css'

type Destination = 'PROVIDER' | 'COLLABORATOR'
type OnboardResult = { user_id: number; role: Destination; provider_id: string | null; collaborator_id: string | null }

const roles = [
  { value: 'PROVIDER', label: 'Prestador', description: 'Administrar un negocio y sus beneficios.' },
  { value: 'COLLABORATOR', label: 'Colaborador', description: 'Elegir beneficios para su carpeta y compartirlos con su QR.' },
] as const

function clientLabel(row: Row) {
  return personName(row) || 'Cliente'
}

function isEligible(row: Row) {
  return clientIsActive(row) && typeof row.version === 'string'
}

export function OnboardClient({ search }: { search: string }) {
  const query = new URLSearchParams(search)
  const userId = query.get('cliente') ?? ''
  const providerId = query.get('negocio') ?? ''
  const resumeProvider = Boolean(providerId) || query.get('rol') === 'prestador'
  const context = userListParams(search).toString()
  const users = `/gestion/usuarios${context ? `?${context}` : ''}`
  return <><BackLink href={`${users}${userId ? `#registro-${encodeURIComponent(userId)}` : ''}`}>Volver a usuarios</BackLink>
    <OnboardingFlow key={JSON.stringify([userId, providerId, resumeProvider])} userId={userId}
      providerId={providerId} resumeProvider={resumeProvider} context={context} /></>
}

function OnboardingFlow({ userId, providerId, resumeProvider, context }: { userId: string; providerId: string; resumeProvider: boolean; context: string }) {
  const [client, setClient] = useState<Row | null>(null)
  const [initialClientId, setInitialClientId] = useState(userId)
  const [provider, setProvider] = useState<Row | null>(null)
  const [initialProviderId, setInitialProviderId] = useState(providerId)
  const [role, setRole] = useState<Destination | ''>('')
  const [review, setReview] = useState(false)
  const [result, setResult] = useState<OnboardResult | null>(null)
  const [pending, setPending] = useState<PendingCommand | null>(null)
  const [error, setError] = useState('')
  const [refreshRequired, setRefreshRequired] = useState(false)
  const [busy, setBusy] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const inFlight = useRef(false)
  const changedStage = useRef(false)
  const step = result ? 4 : review ? 3 : client ? 2 : 1
  const restart = new URLSearchParams(context)
  if (resumeProvider) restart.set('rol', 'prestador')
  const createProvider = new URLSearchParams(context)
  if (client) createProvider.set('incorporar', String(client.id))
  const userRecord = `/gestion/usuarios/${encodeURIComponent(String(client?.id ?? ''))}${context ? `?${context}` : ''}`

  useDirtyGuard(busy || pending !== null)
  useEffect(() => {
    if (changedStage.current) heading.current?.focus()
    changedStage.current = true
  }, [step])

  const chooseClient = useCallback((row: Row) => {
    setClient(row)
    if (resumeProvider) setRole('PROVIDER')
  }, [resumeProvider])
  const chooseProvider = useCallback((row: Row) => {
    setProvider(row)
    setInitialProviderId('')
  }, [])
  const reset = () => {
    setError('')
    setRefreshRequired(false)
    setReview(false)
    setClient(null)
    setInitialClientId('')
    setProvider(null)
    setInitialProviderId('')
    setRole('')
  }
  const confirm = async (event: FormEvent) => {
    event.preventDefault()
    if (inFlight.current || refreshRequired || !client?.version || !role || (role === 'PROVIDER' && !provider?.version)) return
    const command = pending ?? makeCommand(`users/${encodeURIComponent(String(client.id))}/actions/onboard/`, {
      role, version: client.version,
      ...(role === 'PROVIDER' && provider ? { provider_id: provider.id, provider_version: provider.version } : {}),
    })
    const session = currentSessionVersion()
    inFlight.current = true
    setBusy(true)
    setPending(command)
    setError('')
    try {
      const next = await sendCommand<OnboardResult>(command)
      if (session !== currentSessionVersion()) return
      setPending(null)
      setResult(next)
    } catch (cause) {
      if (session !== currentSessionVersion()) return
      if (cause instanceof ApiError && cause.status >= 400 && cause.status < 500 && ![408, 429].includes(cause.status)) {
        setPending(null)
        setRefreshRequired(true)
        setError(messageOf(cause))
      } else {
        setError('No pudimos confirmar el resultado. Reintentá la misma incorporación para recuperarlo.')
      }
    } finally {
      inFlight.current = false
      if (session === currentSessionVersion()) setBusy(false)
    }
  }

  if (result) return <section className="admin-panel admin-onboard">
    <h2 ref={heading} tabIndex={-1}>Cliente incorporado</h2>
    <p>{String(client?.email)} ya tiene el rol de {result.role === 'PROVIDER' ? 'Prestador' : 'Colaborador'}. La persona deberá volver a ingresar a su cuenta.</p>
    <div className="admin-actions">
      <ProductLink className="button button-dark" href={result.role === 'PROVIDER' ? `/gestion/prestadores/${result.provider_id}` : `/gestion/colaboradores/${result.collaborator_id}`}>
        {result.role === 'PROVIDER' ? 'Ver negocio' : 'Ver colaborador'}
      </ProductLink><ProductLink className="button button-ghost" href={userRecord}>Ver cuenta actualizada</ProductLink>
    </div>
  </section>

  const roleLabel = roles.find(option => option.value === role)?.label
  return <section className="admin-panel admin-onboard" aria-labelledby="onboarding-step">
    <nav aria-label="Pasos de incorporación" className="admin-onboard-steps"><ol>
      {['Cliente', 'Rol y acceso', 'Confirmación'].map((label, index) =>
        <li key={label} aria-current={step === index + 1 ? 'step' : undefined}>{label}</li>)}
    </ol></nav>
    <h2 id="onboarding-step" tabIndex={-1} ref={heading}>{review ? 'Revisá la incorporación' : client ? 'Elegí su rol en la red' : 'Elegí al Cliente'}</h2>
    {!client && <EntitySearch kind="users" initialId={initialClientId} onChoose={chooseClient} />}
    {client && !review && <>
      <p className="admin-onboard-person"><strong>{clientLabel(client)}</strong> · {String(client.email)}</p>
      <fieldset className="admin-role-options"><legend>Rol que tendrá la cuenta</legend>
        {roles.map(option => <label key={option.value}>
          <input type="radio" name="onboard-role" value={option.value} checked={role === option.value}
            onChange={() => { setRole(option.value); setProvider(null) }} />
          <span><strong>{option.label}</strong><span>{option.description}</span></span>
        </label>)}
      </fieldset>
      {role === 'PROVIDER' && <div className="admin-onboard-business">
        <h3>Negocio que va a gestionar</h3>
        {provider ? <p><strong>{String(provider.name)}</strong> <button type="button" className="button button-ghost" onClick={() => setProvider(null)}>Cambiar negocio</button></p>
          : <EntitySearch kind="providers" initialId={initialProviderId} onChoose={chooseProvider} />}
        <ProductLink href={`/gestion/prestadores/nuevo?${createProvider}`}>Cargar un negocio nuevo</ProductLink>
      </div>}
      <div className="admin-actions">
        {userId ? <ProductLink className="button button-ghost" href={`${onboardingPath}${restart.size ? `?${restart}` : ''}`}>Elegir otro Cliente</ProductLink>
          : <button type="button" className="button button-ghost" onClick={reset}>Elegir otro Cliente</button>}
        <button type="button" className="button button-orange" disabled={!role || (role === 'PROVIDER' && !provider?.version)} onClick={() => setReview(true)}>Revisar incorporación</button>
      </div>
    </>}
    {client && review && <form className="admin-onboard-review" onSubmit={confirm}>
      <dl className="admin-details">
        <div><dt>Persona</dt><dd>{clientLabel(client)} · {String(client.email)}</dd></div>
        <div><dt>Cambio de rol</dt><dd>Cliente → {roleLabel}</dd></div>
        <div><dt>{role === 'PROVIDER' ? 'Negocio' : 'Carpeta'}</dt><dd>{role === 'PROVIDER' ? String(provider?.name) : 'Carpeta propia habilitada, sin beneficios seleccionados'}</dd></div>
      </dl>
      <div className="admin-onboard-impact"><strong>Efectos en la cuenta</strong><p>El cambio cierra las sesiones abiertas y retira el acceso a Mi viaje y a las operaciones de Cliente. Se conservan el historial, los pedidos y el saldo.</p></div>
      {error && <Status error>{error}</Status>}
      <div className="admin-actions">
        {refreshRequired ? <>
          <ProductLink className="button button-ghost" href={userRecord}>Ver ficha actual</ProductLink>
          <button type="button" className="button button-dark" onClick={reset}>Volver a elegir</button>
        </> : <>
          <button type="button" className="button button-ghost" disabled={busy || pending !== null} onClick={() => setReview(false)}>Volver</button>
          <button className="button button-orange" disabled={busy}>{busy ? 'Confirmando…' : pending ? 'Reintentar incorporación' : `Confirmar como ${roleLabel}`}</button>
        </>}
      </div>
    </form>}
  </section>
}

function EntitySearch({ kind, initialId, onChoose }: { kind: 'users' | 'providers'; initialId: string; onChoose: (row: Row) => void }) {
  const searchingClients = kind === 'users'
  const [term, setTerm] = useState('')
  const [applied, setApplied] = useState({ term: '', page: 1 })
  const [showInitial, setShowInitial] = useState(Boolean(initialId))
  const load = useCallback(async (signal: AbortSignal) => {
    if (showInitial) {
      const row = await detail(kind, initialId, signal)
      return { count: 1, results: [row], previous: null, next: null }
    }
    const params = new URLSearchParams({ search: applied.term, page: String(applied.page), page_size: '8' })
    if (searchingClients) {
      params.set('role', 'TOURIST')
      params.set('is_active', 'true')
    }
    return collection(kind, params.toString(), signal)
  }, [applied, kind, initialId, searchingClients, showInitial])
  const { data, loading, error, reload, setState } = useAdminLoad(load)
  // A ficha preseleccionada se confirma solo si el servidor aún la considera elegible.
  const initial = showInitial ? data?.results[0] : undefined
  const validInitial = initial && (searchingClients ? isEligible(initial) : Boolean(initial.version)) ? initial : undefined
  useEffect(() => {
    if (validInitial) onChoose(validInitial)
  }, [validInitial, onChoose])

  const visibleRows = data?.results.filter(row => searchingClients ? isEligible(row) : Boolean(row.version)) ?? []
  const startSearch = (event: FormEvent) => {
    event.preventDefault()
    setState({ data: null, loading: true, error: '' })
    setShowInitial(false)
    if (applied.term === term.trim() && applied.page === 1 && !showInitial) reload()
    else setApplied({ term: term.trim(), page: 1 })
  }
  const changePage = (page: number) => {
    setState({ data: null, loading: true, error: '' })
    setApplied({ term: applied.term, page })
  }
  return <div className="admin-onboard-picker">
    {(!showInitial || (!loading && !validInitial)) && <form className="admin-onboard-search" onSubmit={startSearch}>
      <label>{searchingClients ? 'Buscar por nombre, apellido o email' : 'Buscar por nombre de negocio'}
        <input value={term} onChange={event => setTerm(event.target.value)} type="search" maxLength={160} />
      </label>
      <button className="button button-dark">Buscar</button>
    </form>}
    <LoadState loading={loading} error={error} retry={reload} />
    {data && visibleRows.length === 0 && <p role="status">{showInitial ? 'La ficha seleccionada ya no está disponible para esta incorporación.' : searchingClients ? 'No encontramos clientes activos con esos datos.' : 'No encontramos negocios con esos datos.'}</p>}
    {!showInitial && visibleRows.length > 0 && <ul className="admin-onboard-results">
      {visibleRows.map(row => <li key={row.id} className="admin-onboard-match">
        <div><strong>{searchingClients ? clientLabel(row) : String(row.name)}</strong>
          <span>{String(searchingClients ? row.email : row.category ?? '')}</span></div>
        <button type="button" className="button button-ghost" onClick={() => onChoose(row)}
          aria-label={`Elegir ${String(searchingClients ? row.email : row.name)}`}>Elegir</button>
      </li>)}
    </ul>}
    {data && (data.previous || data.next) && <nav className="admin-pagination" aria-label={searchingClients ? 'Páginas de Clientes' : 'Páginas de negocios'}>
      <button type="button" disabled={!data.previous} onClick={() => changePage(applied.page - 1)}>Anterior</button>
      <span>Página {applied.page}</span>
      <button type="button" disabled={!data.next} onClick={() => changePage(applied.page + 1)}>Siguiente</button>
    </nav>}
  </div>
}
