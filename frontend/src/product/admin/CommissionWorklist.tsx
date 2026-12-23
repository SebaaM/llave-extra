import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent, MouseEvent } from 'react'
import { CommissionAdminRowAction, CommissionCommandFeedback } from '../CommissionList'
import { commissionApi, localDateTime, pesos, stateLabels, paymentProgressLabels, commissionStateLabel, useCommissionCommand, useCommissionRead } from '../commission-data'
import type { Commission, CommissionPage } from '../commission-data'
import { navigate } from '../navigate'
import { ProductLink } from '../navigation'
import { useListReturnFocus } from './hooks'
import { ReferencePicker } from './ReferencePicker'
import './commission-workspace.css'

const basePath = '/gestion/comisiones'
const resultsId = 'comisiones-resultados'
const queues = [
  ['action', 'Por atender'],
  ['waiting', 'En espera del Prestador'],
  ['follow-up', 'Seguimiento'],
  ['all', 'Todas'],
] as const
const reviews = [
  ['overdue', 'Vencidas'],
  ['today', 'Hoy'],
  ['upcoming', 'Próximas'],
] as const
const stageLabels = {
  unreported: 'Sin transferencia informada',
  reported: 'Con transferencia informada por verificar',
  incident: 'Incidencias abiertas',
} as const

type Balance = { count: number; amount: string }
type Summary = { unreported: Balance; reported: Balance; incidents: number }

function exactAmount(value: string) {
  const [whole, cents = '00'] = value.split('.')
  return pesos.formatToParts(BigInt(whole)).map(part => part.type === 'fraction' ? cents : part.value).join('')
}

function listUrl(params: URLSearchParams, hash = '') {
  return `${basePath}${params.size ? `?${params}` : ''}${hash}`
}

function caseSearch(params: URLSearchParams) {
  const next = new URLSearchParams()
  for (const key of ['provider', 'collaborator']) {
    const value = params.get(key)
    if (value) next.set(key, value)
  }
  return next
}

function normalizeQuery(search: string) {
  const source = new URLSearchParams(search)
  const params = new URLSearchParams()
  const state = source.get('state') ?? ''
  const stage = source.get('stage') ?? ''
  const queue = queues.find(([key]) => key === source.get('queue'))?.[0] ?? (state || stage || source.get('payment_status') || source.get('overdue') === 'true' ? 'all' : 'action')
  params.set('queue', queue)
  if (Object.hasOwn(stateLabels, state)) params.set('state', state)
  if (Object.hasOwn(stageLabels, stage)) params.set('stage', stage)
  if (source.get('overdue') === 'true') params.set('overdue', 'true')
  const payment = source.get('payment_status') ?? ''
  if (Object.hasOwn(paymentProgressLabels, payment)) params.set('payment_status', payment)
  const outcome = source.get('outcome')
  if (outcome) params.set('outcome', outcome)
  const review = source.get('review')
  if (queue === 'follow-up' && reviews.some(([key]) => key === review)) params.set('review', review!)
  for (const key of ['search', 'provider', 'collaborator']) {
    const value = source.get(key)?.trim()
    if (value) params.set(key, value)
  }
  const parsedPage = Number(source.get('page'))
  return { params, queue, page: Number.isSafeInteger(parsedPage) && parsedPage > 0 ? parsedPage : 1 }
}

function rememberRow(event: MouseEvent<HTMLAnchorElement>, id: string) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}#registro-${encodeURIComponent(id)}`)
}

function rowTone(row: Commission) {
  if (row.incident) return 'closed'
  if (row.state === 'COMPLETED') return 'positive'
  if (row.state === 'TO_PAY' || row.state === 'AWAITING_PROVIDER') return 'attention'
  return 'neutral'
}

function CommissionRow({ row, search }: { row: Commission; search: string }) {
  const title = row.benefit_title || 'Beneficio no registrado'
  const href = `${basePath}/${encodeURIComponent(row.id)}${search}`
  const onNavigate = (event: MouseEvent<HTMLAnchorElement>) => rememberRow(event, row.id)
  return <li className="commission-card commission-inbox-row">
    <div className="commission-inbox-identity">
      <h3><ProductLink id={`registro-${row.id}`} href={href} onClick={onNavigate}>{title}</ProductLink></h3>
      <p>{row.provider_name} · {row.collaborator_name}</p>
      <p>Validado el <time dateTime={row.created_at}>{localDateTime(row.created_at)}</time></p>
    </div>
    <div className="commission-inbox-status">
      <strong className="admin-state-label" data-tone={rowTone(row)}>
        {commissionStateLabel(row.state, row.payment_status, row.origin)}
      </strong>
      {row.incident && <p>Incidencia abierta</p>}
      {row.payment_status && <p>{paymentProgressLabels[row.payment_status]}</p>}
      {row.next_step && <p>{row.next_step}</p>}
      {row.approval && <p>Comisión aprobada <strong>{pesos.format(Number(row.approval.amount))}</strong></p>}
      {row.review_on && <p>Revisión <time dateTime={row.review_on}>{row.review_on.split('-').reverse().join('/')}</time></p>}
    </div>
    <div className="commission-inbox-actions">
      <CommissionAdminRowAction row={row} href={href} onClick={onNavigate} />
      {!!row.unread_count && <ProductLink className="commission-unread" onClick={onNavigate}
        href={`${basePath}/${encodeURIComponent(row.id)}/mensajes${search}`}
        aria-label={`Mensajes de ${title}: ${row.unread_count} sin leer`}>{row.unread_count} sin leer</ProductLink>}
    </div>
  </li>
}

function CommissionTotals({ query, revision, onDenied, onChoose }: {
  query: string; revision: number; onDenied: () => void; onChoose: () => void
}) {
  const [retry, setRetry] = useState(0)
  const load = useCallback((signal: AbortSignal) =>
    commissionApi<Summary>('admin', `commissions/summary/${query ? `?${query}` : ''}`, { signal }), [query])
  const { data, loading, error } = useCommissionRead(load, revision + retry, onDenied)
  const max = Math.max(Number(data?.unreported.amount ?? 0), Number(data?.reported.amount ?? 0)) || 1
  function filtered(stage: keyof typeof stageLabels) {
    const target = new URLSearchParams(query)
    target.set('queue', 'all')
    target.set('stage', stage)
    return listUrl(target, `#${resultsId}`)
  }
  return <section className="commission-card commission-balance" aria-labelledby="commission-balance-title" aria-busy={loading}>
    <h2 id="commission-balance-title">Comisiones pendientes en ARS</h2>
    {loading && <p role="status">Calculando los importes aprobados…</p>}
    {error && <><p role="alert">{error}</p><button type="button" className="button button-ghost" onClick={() => setRetry(value => value + 1)}>Volver a calcular</button></>}
    {!loading && data && <>
      <p className="commission-muted">Comisiones aprobadas en ARS según los filtros de Prestador y Colaborador.</p>
      <ul className="commission-balance-chart">
        {(['unreported', 'reported'] as const).map(stage => {
          const { amount, count } = data[stage]
          return <li key={stage}>
            <ProductLink className="commission-balance-link" href={filtered(stage)} onClick={onChoose}>
              <span>{stageLabels[stage]}</span>
              <strong>{exactAmount(amount)} <small>· {count} {count === 1 ? 'ficha' : 'fichas'}</small></strong>
              <span className="commission-balance-track" aria-hidden="true"><span data-stage={stage} style={{ width: `${100 * Number(amount) / max}%` }} /></span>
            </ProductLink>
          </li>
        })}
      </ul>
      <ProductLink className="commission-incident-link" href={filtered('incident')} onClick={onChoose}>
        {data.incidents} {data.incidents === 1 ? 'incidencia abierta' : 'incidencias abiertas'}
      </ProductLink>
    </>}
  </section>
}

function CommissionFilters({ params, apply }: { params: URLSearchParams; apply: (next: URLSearchParams) => void }) {
  const [provider, setProvider] = useState(params.get('provider') ?? '')
  const [collaborator, setCollaborator] = useState(params.get('collaborator') ?? '')
  const [showParties, setShowParties] = useState(Boolean(provider || collaborator))
  const active = ['search', 'state', 'stage', 'provider', 'collaborator', 'review', 'overdue', 'outcome', 'payment_status'].some(key => params.has(key))
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    const next = new URLSearchParams(params)
    const state = String(values.get('state') ?? '')
    if ((values.get('overdue') || values.get('payment_status') || state && state !== params.get('state')) && next.get('queue') !== 'follow-up') {
      next.set('queue', 'all')
      next.delete('stage')
    }
    for (const key of ['search', 'state', 'overdue', 'outcome', 'payment_status']) {
      const value = String(values.get(key) ?? '').trim()
      if (value) next.set(key, value)
      else next.delete(key)
    }
    if (provider) next.set('provider', provider)
    else next.delete('provider')
    if (collaborator) next.set('collaborator', collaborator)
    else next.delete('collaborator')
    apply(next)
  }
  return <form className="commission-filters commission-inbox-filters" onSubmit={submit} aria-label="Filtros de comisiones">
    <label>Buscar<input type="search" name="search" placeholder="Folio, comercio o beneficio" maxLength={160} defaultValue={params.get('search') ?? ''} /></label>
    <label>Estado<select name="state" defaultValue={params.get('state') ?? ''}><option value="">Todos los estados</option>
      {Object.entries(stateLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </select></label>
    <label>Progreso de pago<select name="payment_status" defaultValue={params.get('payment_status') ?? ''}><option value="">Todos</option>{Object.entries(paymentProgressLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
    <label><input type="checkbox" name="overdue" value="true" defaultChecked={params.get('overdue') === 'true'} /> Solo vencidas</label>
    <label>Resultado<select name="outcome" defaultValue={params.get('outcome') ?? ''}><option value="">Todos</option><option value="CONSUMED">Se concretó</option><option value="NOT_CONSUMED">No consumió</option><option value="NOT_RECEIVED">No fue recibido</option><option value="NO_RESPONSE">Sin respuesta</option></select></label>
    <div className="commission-filter-actions">
      <button type="submit" className="button button-dark">Filtrar</button>
      {active && <button type="button" className="button button-ghost" onClick={() => apply(new URLSearchParams({ queue: params.get('queue') ?? 'action' }))}>Limpiar filtros</button>}
    </div>
    <details className="commission-more-filters" open={showParties} onToggle={event => setShowParties(event.currentTarget.open)}>
      <summary>Filtrar por Prestador o Colaborador</summary>
      {showParties && <div className="commission-party-filters">
        <div className="commission-filter-field"><span>Prestador</span>
          <ReferencePicker kind="providers" label="Prestador" value={provider} onChange={setProvider} required={false} emptyLabel="Todos los prestadores" />
        </div>
        <div className="commission-filter-field"><span>Colaborador</span>
          <ReferencePicker kind="collaborators" label="Colaborador" value={collaborator} onChange={setCollaborator} required={false} emptyLabel="Todos los colaboradores" />
        </div>
      </div>}
    </details>
  </form>
}

export function CommissionWorklist({ search }: { search: string }) {
  const { params, queue, page } = normalizeQuery(search)
  const [revision, setRevision] = useState(0)
  const [denied, setDenied] = useState(false)
  const focusResults = useRef(false)
  const results = useRef<HTMLHeadingElement>(null)
  const reload = useCallback(() => setRevision(value => value + 1), [])
  const deny = useCallback(() => setDenied(true), [])
  const request = `${params.toString()}&page=${page}`
  const load = useCallback((signal: AbortSignal) =>
    commissionApi<CommissionPage>('admin', `commissions/?${request}`, { signal }), [request])
  const { data, loading, error } = useCommissionRead(load, revision, deny)
  const command = useCommissionCommand('admin', reload, deny)
  useListReturnFocus(Boolean(!loading && (data || error)), search)
  useEffect(() => {
    if (loading || !focusResults.current) return
    focusResults.current = false
    results.current?.focus()
  }, [loading, request])

  function navigation(next: URLSearchParams, nextPage = 1) {
    if (nextPage > 1) next.set('page', String(nextPage))
    else next.delete('page')
    const href = listUrl(next, `#${resultsId}`)
    if (`${window.location.pathname}${window.location.search}` === href.split('#')[0]) {
      results.current?.focus()
      return
    }
    focusResults.current = true
    navigate(href)
  }
  function pickQueue(nextQueue: string) {
    const next = caseSearch(params)
    next.set('queue', nextQueue)
    const term = params.get('search')
    if (term) next.set('search', term)
    return next
  }
  function handleChartChoice() {
    // The result heading stays mounted while the next view loads, including when a bar is chosen twice.
    results.current?.focus()
  }
  if (denied) return <p role="alert">El acceso a estas comisiones ya no está habilitado.</p>
  const stage = params.get('stage') as keyof typeof stageLabels | null
  const heading = stage ? stageLabels[stage] : queues.find(([key]) => key === queue)?.[1]
  return <section className="commission-page commission-admin commission-inbox">
    <CommissionTotals query={caseSearch(params).toString()} revision={revision} onDenied={deny} onChoose={handleChartChoice} />
    <nav className="commission-local-nav" aria-label="Bandejas de comisiones">
      {queues.map(([key, label]) => <ProductLink key={key} href={listUrl(pickQueue(key))} aria-current={key === queue && !stage ? 'page' : undefined}>{label}</ProductLink>)}
    </nav>
    {queue === 'follow-up' && <nav className="commission-local-nav commission-review-nav" aria-label="Próxima revisión">
      {reviews.map(([code, label]) => {
        const next = new URLSearchParams(params)
        next.set('review', code)
        return <ProductLink key={code} href={listUrl(next)} aria-current={params.get('review') === code ? 'page' : undefined}>{label}</ProductLink>
      })}
    </nav>}
    <CommissionFilters key={params.toString()} params={params} apply={navigation} />
    <CommissionCommandFeedback command={command} />
    <section className="commission-results" aria-labelledby={resultsId} aria-busy={loading}>
      <div className="commission-results-title"><h2 ref={results} id={resultsId} tabIndex={-1}>{heading}</h2>
        {!loading && data && <p role="status" className="commission-result">{data.count} {data.count === 1 ? 'ficha' : 'fichas'}</p>}
      </div>
      {loading && <p role="status">Cargando comisiones…</p>}
      {error && <><p role="alert">{error}</p><button type="button" className="button button-dark" onClick={reload}>Volver a intentar</button>{page > 1 && <button type="button" className="button button-ghost" onClick={() => navigation(new URLSearchParams(params))}>Volver a la primera página</button>}</>}
      {!loading && data && (data.results.length === 0 ? <p className="commission-muted">No hay comisiones para esta vista. Podés cambiar de bandeja o ajustar los filtros.</p>
        : <ul className="commission-inbox-list">{data.results.map(row => <CommissionRow key={row.id} row={row} search={search} />)}</ul>)}
      {!loading && data && (data.previous || data.next || page > 1) && <nav aria-label="Paginación de comisiones" className="commission-pagination">
        <span>Página {page}</span>
        <button type="button" className="button button-ghost" disabled={!data.previous} onClick={() => navigation(new URLSearchParams(params), page - 1)}>Anterior</button>
        <button type="button" className="button button-ghost" disabled={!data.next} onClick={() => navigation(new URLSearchParams(params), page + 1)}>Siguiente</button>
      </nav>}
    </section>
  </section>
}
