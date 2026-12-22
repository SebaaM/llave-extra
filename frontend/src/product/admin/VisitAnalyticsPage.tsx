import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { BenefitActivity } from './BenefitActivity'
import { ApiError } from '../api'
import { messageOf } from '../shared'
import { financeReportPath, RecentReportPeriods, ReportPeriodSummary } from './AnalyticsPeriod'
import { collection, detail } from './api'
import { useAdminLoad } from './hooks'
import type { Page, Row } from './types'
import { LoadState } from './UI'
import { loadVisitReport, visitReportPath as reportPath } from './visit-report'
import type { VisitReport } from './visit-report'

type Collaborator = Row & { user_email?: string }
type CollaboratorLookup = { search: string; page: number }
type DraftFilters = { from: string; to: string; collaboratorId: string; datesEdited: boolean }
type LoadedVisitReport = { requestKey: string; report?: VisitReport; error?: string }

const pageSize = 100

function positivePage(value: string | null) {
  const parsed = Number(value ?? '1')
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 1
}

function numberLabel(value: number) {
  return value.toLocaleString('es-AR')
}

function dispatchNavigation(params: URLSearchParams) {
  const query = params.toString()
  window.dispatchEvent(new CustomEvent('llave:navigate', { detail: `${reportPath}${query ? `?${query}` : ''}` }))
}

export function VisitAnalyticsPage({ search }: { search: string }) {
  const heading = useRef<HTMLHeadingElement>(null)
  const query = new URLSearchParams(search)
  const filtersKey = JSON.stringify([query.get('from') ?? '', query.get('to') ?? '', query.get('collaborator_id') ?? ''])

  return <section className="admin-panel admin-report admin-visit-analytics" aria-labelledby="visit-analytics-heading">
    <h2 id="visit-analytics-heading" ref={heading} tabIndex={-1}>Visitas atribuidas</h2>
    <p>Consultá cuántas visitas se atribuyeron a Colaboradores y en qué comercios se registraron.</p>
    <VisitAnalyticsReport key={filtersKey} search={search} focusHeading={() => heading.current?.focus()} />
  </section>
}

function VisitAnalyticsReport({ search, focusHeading }: { search: string; focusHeading: () => void }) {
  const query = new URLSearchParams(search)
  const appliedFrom = query.get('from') ?? ''
  const appliedTo = query.get('to') ?? ''
  const appliedCollaboratorId = query.get('collaborator_id') ?? ''
  const page = positivePage(query.get('page'))
  const [draft, setDraft] = useState<DraftFilters>(() => ({
    from: appliedFrom,
    to: appliedTo,
    collaboratorId: appliedCollaboratorId,
    datesEdited: Boolean(appliedFrom || appliedTo),
  }))
  const [filterError, setFilterError] = useState('')
  const [collaboratorSearchInput, setCollaboratorSearchInput] = useState('')
  const [collaboratorLookup, setCollaboratorLookup] = useState<CollaboratorLookup>({ search: '', page: 1 })
  const [selectedDraftCollaborator, setSelectedDraftCollaborator] = useState<Collaborator | null>(null)
  const [reportRevoked, setReportRevoked] = useState(false)
  const paginationFocusRequest = useRef<string | null>(null)
  const paginationRef = useRef<HTMLElement | null>(null)
  const collaboratorFocusPending = useRef(false)
  const collaboratorSelectRef = useRef<HTMLSelectElement | null>(null)

  const reportParams = new URLSearchParams()
  if (appliedFrom) reportParams.set('from', appliedFrom)
  if (appliedTo) reportParams.set('to', appliedTo)
  if (appliedCollaboratorId) reportParams.set('collaborator_id', appliedCollaboratorId)
  reportParams.set('page', String(page))
  const reportRequestKey = reportParams.toString()

  const loadReport = useCallback(async (signal: AbortSignal): Promise<LoadedVisitReport> => {
    try {
      const report = await loadVisitReport(reportRequestKey, signal)
      return { requestKey: reportRequestKey, report }
    } catch (error) {
      return { requestKey: reportRequestKey, error: messageOf(error) }
    }
  }, [reportRequestKey])
  const { data: loadedReport, loading: loadReportLoading, reload: reloadReport, setState: setReportState } = useAdminLoad(loadReport)
  const currentReport = !reportRevoked && loadedReport?.requestKey === reportRequestKey ? loadedReport : null
  const reportData = currentReport?.report ?? null
  const reportError = reportRevoked ? 'La sesión administrativa ya no está disponible.' : currentReport?.error ?? ''
  const reportLoading = !reportRevoked && (loadReportLoading || !currentReport)

  const loadCollaborators = useCallback(async (signal: AbortSignal): Promise<Page<Collaborator>> => {
    const params = new URLSearchParams({ page: String(collaboratorLookup.page), page_size: String(pageSize) })
    if (collaboratorLookup.search) params.set('search', collaboratorLookup.search)
    const result = await collection('collaborators', params.toString(), signal) as Page<Collaborator>
    if (!appliedCollaboratorId || result.results.some(row => String(row.id) === appliedCollaboratorId)) return result
    try {
      const selected = await detail('collaborators', appliedCollaboratorId, signal) as Collaborator
      return { ...result, results: [selected, ...result.results] }
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        return { ...result, results: [{ id: appliedCollaboratorId, user_email: 'Colaborador seleccionado no disponible' }, ...result.results] }
      }
      throw error
    }
  }, [appliedCollaboratorId, collaboratorLookup.page, collaboratorLookup.search])
  const collaborators = useAdminLoad(loadCollaborators)

  useLayoutEffect(() => {
    if (!collaboratorFocusPending.current || collaborators.loading || !collaborators.data) return
    collaboratorFocusPending.current = false
    collaboratorSelectRef.current?.focus()
  }, [collaborators.data, collaborators.loading])

  useLayoutEffect(() => {
    if (paginationFocusRequest.current !== reportRequestKey || !reportData || reportLoading) return
    paginationFocusRequest.current = null
    paginationRef.current?.focus()
  }, [reportData, reportLoading, reportRequestKey])

  useEffect(() => {
    const clearReport = () => {
      setReportRevoked(true)
      setReportState({ data: null, loading: false, error: '' })
    }
    window.addEventListener('llave:admin-revoked', clearReport)
    return () => window.removeEventListener('llave:admin-revoked', clearReport)
  }, [setReportState])

  const fromValue = draft.datesEdited ? draft.from : reportData?.period.from ?? ''
  const toValue = draft.datesEdited ? draft.to : reportData?.period.to ?? ''

  const showPeriod = (from: string, to: string) => {
    const params = new URLSearchParams({ page: '1' })
    if (from && to) {
      params.set('from', from)
      params.set('to', to)
    }
    if (draft.collaboratorId) params.set('collaborator_id', draft.collaboratorId)
    focusHeading()
    dispatchNavigation(params)
  }

  const applyFilters = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (Boolean(fromValue) !== Boolean(toValue)) {
      setFilterError('Completa ambas fechas o deja el período sin fechas.')
      return
    }
    setFilterError('')
    showPeriod(fromValue, toValue)
  }

  const searchCollaborators = () => {
    const next = { search: collaboratorSearchInput.trim(), page: 1 }
    collaboratorFocusPending.current = true
    collaborators.setState({ data: null, loading: true, error: '' })
    setCollaboratorLookup(next)
    if (next.search === collaboratorLookup.search && collaboratorLookup.page === 1) collaborators.reload()
  }

  const changeCollaboratorPage = (nextPage: number) => {
    collaboratorFocusPending.current = true
    collaborators.setState({ data: null, loading: true, error: '' })
    setCollaboratorLookup(current => ({ ...current, page: nextPage }))
  }

  const resetFilters = () => {
    setDraft({ from: '', to: '', collaboratorId: '', datesEdited: false })
    setSelectedDraftCollaborator(null)
    setFilterError('')
    setCollaboratorSearchInput('')
    collaborators.setState({ data: null, loading: true, error: '' })
    const resetLookup = { search: '', page: 1 }
    const lookupChanged = collaboratorLookup.search !== resetLookup.search || collaboratorLookup.page !== resetLookup.page
    setCollaboratorLookup(resetLookup)
    if (!lookupChanged) collaborators.reload()
    focusHeading()
    dispatchNavigation(new URLSearchParams('page=1'))
  }

  const changeReportPage = (nextPage: number) => {
    const nextRequestParams = new URLSearchParams(reportParams)
    nextRequestParams.set('page', String(nextPage))
    paginationFocusRequest.current = nextRequestParams.toString()
    const params = new URLSearchParams(search)
    params.set('page', String(nextPage))
    dispatchNavigation(params)
  }

  const totalPages = reportData ? Math.max(1, Math.ceil(reportData.businesses.count / reportData.businesses.page_size)) : 1
  const linkedClients = reportData?.linked_clients
  const linkedClientsValue = linkedClients?.status === 'available' && linkedClients.value !== null
    ? numberLabel(linkedClients.value)
    : 'No disponible para este período'

  const collaboratorRows = collaborators.data?.results ?? []
  const selectedDraftRow = selectedDraftCollaborator && String(selectedDraftCollaborator.id) === draft.collaboratorId
    ? selectedDraftCollaborator
    : null
  const collaboratorOptions = selectedDraftRow && !collaboratorRows.some(row => String(row.id) === draft.collaboratorId)
    ? [selectedDraftRow, ...collaboratorRows]
    : collaboratorRows

  if (reportRevoked) return <p className="admin-field-error" role="alert">{reportError}</p>

  return <>
    {reportData && <>
      <dl className="admin-details admin-visit-totals">
        <div><dt>Visitas atribuidas válidas</dt><dd>{numberLabel(reportData.valid_attributed_visits)}</dd></div>
        <div><dt>Clientes vinculados</dt><dd data-unavailable={linkedClients?.status !== 'available'}>{linkedClientsValue}</dd></div>
      </dl>
      <ReportPeriodSummary period={reportData.period} destination={financeReportPath} linkLabel="Ver actividad financiera de estas fechas" />
      <BenefitActivity key={reportData.period.from + reportData.period.to + appliedCollaboratorId} from={reportData.period.from} to={reportData.period.to} collaborator={appliedCollaboratorId || undefined} />
    </>}
    <form className="admin-filters admin-visit-filters" aria-label="Filtros de visitas" onSubmit={applyFilters}>
      <RecentReportPeriods applied={reportData?.period} onSelect={({ from, to }) => {
        setDraft(current => ({ ...current, from, to, datesEdited: true }))
        setFilterError('')
        showPeriod(from, to)
      }} />
      <label htmlFor="visit-from">Desde<input id="visit-from" type="date" value={fromValue} required={Boolean(fromValue || toValue)} onChange={event => { setFilterError(''); setDraft(current => ({ ...current, from: event.target.value, to: toValue, datesEdited: true })) }} /></label>
      <label htmlFor="visit-to">Hasta<input id="visit-to" type="date" value={toValue} required={Boolean(fromValue || toValue)} onChange={event => { setFilterError(''); setDraft(current => ({ ...current, from: fromValue, to: event.target.value, datesEdited: true })) }} /></label>
      <div className="admin-visit-collaborator-filter">
        <label htmlFor="visit-collaborator">Colaborador<select ref={collaboratorSelectRef} id="visit-collaborator" value={draft.collaboratorId} onChange={event => {
          const collaboratorId = event.target.value
          const selected = collaboratorRows.find(row => String(row.id) === collaboratorId) ?? null
          setSelectedDraftCollaborator(selected)
          setDraft(current => ({ ...current, collaboratorId }))
        }}>
          <option value="">Todos</option>
          {collaboratorOptions.map(collaborator => <option key={String(collaborator.id)} value={String(collaborator.id)}>{String(collaborator.user_email ?? 'Colaborador')}</option>)}
        </select></label>
        {collaborators.data && collaborators.data.count > pageSize && <nav className="admin-visit-lookup-controls" aria-label="Páginas de colaboradores">
          <span>Página {collaboratorLookup.page} de {Math.ceil(collaborators.data.count / pageSize)}</span>
          <button type="button" className="button button-ghost" aria-label="Colaboradores anteriores" onClick={() => changeCollaboratorPage(collaboratorLookup.page - 1)} disabled={collaborators.loading || !collaborators.data.previous}>Anteriores</button>
          <button type="button" className="button button-ghost" aria-label="Siguientes colaboradores" onClick={() => changeCollaboratorPage(collaboratorLookup.page + 1)} disabled={collaborators.loading || !collaborators.data.next}>Siguientes</button>
        </nav>}
      </div>
      <div className="admin-visit-filter-tools">
        <div className="admin-visit-collaborator-search">
          <label htmlFor="visit-collaborator-search">Buscar colaboradores<input id="visit-collaborator-search" value={collaboratorSearchInput} onChange={event => setCollaboratorSearchInput(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); searchCollaborators() } }} placeholder="Email o nombre de carpeta" /></label>
          <button type="button" className="button button-ghost" onClick={searchCollaborators} disabled={collaborators.loading}>Buscar colaboradores</button>
          {collaborators.loading && <p role="status">Buscando colaboradores…</p>}
          {collaborators.error && <p className="admin-field-error" role="alert">{collaborators.error}</p>}
        </div>
        <div className="admin-filter-actions">
          <button className="button button-dark">Aplicar filtros</button>
          <button type="button" className="button button-ghost" onClick={resetFilters}>Restablecer filtros</button>
        </div>
      </div>
      {filterError && <p className="admin-field-error" role="alert">{filterError}</p>}
    </form>

    <LoadState loading={reportLoading} error={reportError} retry={reloadReport} />
    {reportData && <>
      <p className="admin-visit-metric-definitions">Clientes vinculados cuenta personas distintas vinculadas mediante QR durante el período. Visitas atribuidas válidas cuenta visitas actualmente válidas atribuidas dentro del período. Son conteos independientes y no representan una tasa de conversión.</p>
      <section className="admin-visit-businesses" aria-labelledby="visit-businesses-heading">
        <div className="admin-visit-business-heading">
          <h3 id="visit-businesses-heading">Comercios con visitas</h3>
          <p>{numberLabel(reportData.businesses.count)} {reportData.businesses.count === 1 ? 'comercio' : 'comercios'}</p>
        </div>
        {reportData.businesses.count === 0 ? <p className="admin-report-empty">No hay visitas atribuidas en este período.</p> : <>
          <p className="admin-report-note" id="visit-businesses-scale">Las barras muestran la proporción de visitas de cada comercio sobre el total consultado.</p>
          <div className="admin-report-table">
            <table aria-labelledby="visit-businesses-heading" aria-describedby="visit-businesses-scale">
              <thead><tr><th scope="col">Comercio</th><th scope="col">Visitas válidas</th></tr></thead>
              <tbody>{reportData.businesses.results.map(row => <tr key={row.provider_id}>
                <th scope="row"><span>{row.provider_name}</span>
                  <span aria-hidden="true" className="admin-report-meter">
                    <span style={{ inlineSize: `${100 * row.visits / Math.max(1, reportData.valid_attributed_visits)}%` }} />
                  </span>
                </th>
                <td>{numberLabel(row.visits)}</td>
              </tr>)}</tbody>
            </table>
          </div>
          {totalPages > 1 && <nav ref={paginationRef} tabIndex={-1} className="admin-pagination admin-visit-pagination" aria-label="Páginas de comercios">
            <button type="button" disabled={reportData.businesses.page <= 1 || reportLoading} onClick={() => changeReportPage(reportData.businesses.page - 1)}>← Anterior</button>
            <span>Página {reportData.businesses.page} de {totalPages}</span>
            <button type="button" disabled={reportData.businesses.page >= totalPages || reportLoading} onClick={() => changeReportPage(reportData.businesses.page + 1)}>Siguiente →</button>
          </nav>}
        </>}
      </section>
    </>}
  </>
}
