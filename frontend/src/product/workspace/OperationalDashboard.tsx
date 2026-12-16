import { useCallback, useEffect, useId, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { ApiError, currentSessionVersion } from '../api'
import { ProductLink } from '../navigation'
import { VisitBreakdown, VisitTrend } from './OperationalCharts'
import { QRIcon } from './QRIcon'
import { dateRangeError, formatCount, formatDifference, formatInterval, formatVisitCount, loadProviderPending, loadVisitReport, presetRange, ushuaiaToday } from './operational-data'
import type { DateRange, OperationalReport, OperationalRole, ProviderPending } from './operational-data'
import './operational-dashboard.css'

type ReadState<T> = { status: 'loading' | 'idle' | 'error' | 'denied' } | { status: 'loaded'; data: T }
type Loader<T> = (signal: AbortSignal) => Promise<T>

function useDashboardRead<T>(load: Loader<T>, enabled: boolean, deniesOnNotFound: boolean) {
  const [revision, setRevision] = useState(0)
  const [result, setResult] = useState<{ load: Loader<T>; revision: number; version: number; state: ReadState<T> }>()
  const version = currentSessionVersion()
  const state: ReadState<T> = !enabled ? { status: 'idle' } :
    result?.load === load && result.revision === revision && result.version === version ? result.state : { status: 'loading' }
  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    function finish(state: ReadState<T>) {
      if (!controller.signal.aborted && version === currentSessionVersion()) setResult({ load, revision, version, state })
    }
    void load(controller.signal).then(data => finish({ status: 'loaded', data }), (error: unknown) => {
      const denied = error instanceof ApiError && (error.status === 401 || error.status === 403 || (deniesOnNotFound && error.status === 404))
      finish({ status: denied ? 'denied' : 'error' })
    })
    return () => controller.abort()
  }, [deniesOnNotFound, enabled, load, revision, version])
  return { state, reload: () => setRevision(value => value + 1) }
}

type DashboardProps = { onDenied?: () => void } & (
  | { role: 'provider'; providerId: string; unavailableBenefits?: never }
  | { role: 'collaborator'; providerId?: never; unavailableBenefits?: number }
)
const periods = [7, 30, 90] as const
type Period = (typeof periods)[number] | 'custom'

export function OperationalDashboard(props: DashboardProps) {
  return <ScopedDashboard key={props.role} {...props} />
}

function ScopedDashboard({ role, providerId, unavailableBenefits, onDenied }: DashboardProps) {
  const [selection, setSelection] = useState<{ period: Period; range?: DateRange }>({ period: 30 })
  const [page, setPage] = useState(1)
  const [customOpen, setCustomOpen] = useState(false)
  const [draft, setDraft] = useState<DateRange>({ from: '', to: '' })
  const [rangeError, setRangeError] = useState('')
  const loadReport = useCallback(async (signal: AbortSignal) => {
    const report = await loadVisitReport(role, selection.range, signal, page)
    if (report.role === 'provider') checkProviderScope(report.data.provider_id, providerId)
    return report
  }, [role, providerId, selection.range, page])
  const loadPending = useCallback(async (signal: AbortSignal) => {
    const pending = await loadProviderPending(signal)
    checkProviderScope(pending.provider_id, providerId)
    return pending
  }, [providerId])
  const isProvider = role === 'provider'
  const history = useDashboardRead(loadReport, true, isProvider)
  const pending = useDashboardRead(loadPending, isProvider, true)
  const denied = history.state.status === 'denied' || pending.state.status === 'denied'
  const report = history.state.status === 'loaded' ? history.state.data : null
  const reportTitle = useId()
  const formId = useId()
  const dateHelp = useId()
  const dateError = useId()

  useEffect(() => {
    if (denied) onDenied?.()
  }, [denied, onDenied])

  function selectPreset(period: (typeof periods)[number]) {
    setPage(1)
    setSelection({ period, range: presetRange(period) })
    setCustomOpen(false)
    setRangeError('')
  }

  function toggleCustom() {
    if (!customOpen) setDraft(selection.range ?? report?.data.period ?? presetRange(30))
    setCustomOpen(!customOpen)
    setRangeError('')
  }

  function applyCustom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const error = dateRangeError(draft)
    setRangeError(error)
    if (!error) {
      setPage(1)
      setSelection({ period: 'custom', range: { from: draft.from, to: draft.to } })
    }
  }

  if (denied) return <section className="operational-dashboard">
    <p className="od-state" role="alert"><strong>Tu espacio no está disponible</strong> El acceso a este panel ya no está habilitado.</p>
  </section>

  const effectiveRange = report?.data.period ?? selection.range
  return <div className="operational-dashboard">
    <p className="od-intro">{isProvider
      ? 'Consulta cuántas visitas se confirmaron en tu negocio y cuántas llegaron por la red.'
      : 'Consulta las visitas que generaron tus recomendaciones.'}</p>
    <div className="od-layout">
      <PendingActions role={role} unresolved={unavailableBenefits} pending={pending.state} onRetry={pending.reload} />
      <div className="od-history">
        <section className="od-report" aria-labelledby={reportTitle}>
          <header className="od-report-header">
            <div>
              <h2 id={reportTitle}>Período del informe</h2>
              <p>{effectiveRange ? <><strong>{formatInterval(effectiveRange)}</strong> · hora de Ushuaia</> : 'Últimos 30 días · hora de Ushuaia'}</p>
            </div>
            <div className="od-period-controls" role="group" aria-labelledby={reportTitle}>
              {periods.map(period => <button type="button" key={period} aria-pressed={selection.period === period} onClick={() => selectPreset(period)}>{period} días</button>)}
              <button type="button" aria-pressed={selection.period === 'custom'} aria-expanded={customOpen} aria-controls={formId} onClick={toggleCustom}>Personalizado</button>
            </div>
          </header>
          <form className="od-date-form" id={formId} hidden={!customOpen} onSubmit={applyCustom} noValidate aria-describedby={dateHelp}>
            <label>Desde <input type="date" value={draft.from} min="0001-01-01" max={ushuaiaToday()} required
              aria-invalid={!!rangeError} aria-describedby={rangeError ? dateError : undefined}
              onChange={event => { setDraft({ ...draft, from: event.target.value }); setRangeError('') }} /></label>
            <label>Hasta <input type="date" value={draft.to} min="0001-01-01" max={ushuaiaToday()} required
              aria-invalid={!!rangeError} aria-describedby={rangeError ? dateError : undefined}
              onChange={event => { setDraft({ ...draft, to: event.target.value }); setRangeError('') }} /></label>
            <button type="submit" className="od-button">Aplicar fechas</button>
            <p id={dateHelp}>Se incluyen ambas fechas. Puedes elegir hasta 366 días.</p>
            {rangeError && <p className="od-date-error" id={dateError} role="alert">{rangeError}</p>}
          </form>
          {report?.data.includes_today && <p className="od-period-note">
            <strong>Hoy está en curso.</strong> {report.data.comparison ? 'La comparación usa solo días cerrados.' : 'No hay días cerrados comparables.'}
          </p>}
          <div className="od-history-status">
            <div role="status">
              {history.state.status === 'loading' && <p>Cargando el informe de visitas…</p>}
              {history.state.status === 'error' && <p><strong>No pudimos cargar el informe.</strong> Puedes volver a intentarlo sin cambiar el período.</p>}
              {report && <p className="od-sr-only">Informe actualizado: {formatInterval(report.data.period)}.</p>}
              {history.state.status === 'error' && page > 1 && <button type="button" className="od-refresh" onClick={() => setPage(1)}>Volver a la página 1</button>}
            </div>
            <button type="button" className="od-refresh" onClick={() => { if (history.state.status !== 'loading') history.reload() }}
              aria-disabled={history.state.status === 'loading'}>
              {history.state.status === 'error' ? 'Reintentar informe' : 'Actualizar informe'}
            </button>
          </div>
          {report && <><Metrics report={report} /><VisitTrend report={report} /></>}
        </section>
        {report && <VisitBreakdown report={report} onPageChange={setPage} />}
      </div>
    </div>
  </div>
}

function checkProviderScope(actual: string, expected: string | undefined) {
  if (!expected || actual !== expected) throw new ApiError(404, 'La asignación del negocio cambió.')
}

function Metrics({ report }: { report: OperationalReport }) {
  const comparison = report.data.comparison
  const comparisonText = comparison && <>
    <strong>{formatDifference(comparison.current, comparison.previous)}</strong> frente al período anterior.
    <span className="od-comparison-detail"> En la comparación: {formatVisitCount(comparison.current)} frente a {formatVisitCount(comparison.previous)}.</span>
  </>
  if (report.role === 'provider') return <div className="od-metrics od-metrics-provider">
    <Metric label="Visitas confirmadas" count={report.data.direct_visits + report.data.referred_visits} detail={comparisonText} />
    <Metric label="Directas" count={report.data.direct_visits} />
    <Metric label="Referidas" count={report.data.referred_visits} />
  </div>
  const linked = report.data.linked_clients
  return <div className="od-metrics">
    <Metric label="Visitas válidas atribuidas" count={report.data.valid_attributed_visits} detail={comparisonText} />
    <Metric label="Clientes vinculados" count={linked.value} detail={linked.status === 'available' ?
      'Personas distintas vinculadas en el período. No es una tasa de conversión.' :
      'No hay datos confiables para esta cifra. El informe de visitas sigue disponible.'} />
  </div>
}

function Metric({ label, count, detail }: { label: string; count: number | null; detail?: ReactNode }) {
  return <div className="od-metric"><h3>{label}</h3>
    <strong className={count === null ? 'od-metric-unavailable' : 'od-metric-value'}>{count === null ? 'No disponible' : formatCount(count)}</strong>
    {detail && <p>{detail}</p>}
  </div>
}

function PendingActions({ role, unresolved, pending, onRetry }: {
  role: OperationalRole; unresolved?: number; pending: ReadState<ProviderPending>; onRetry: () => void
}) {
  const heading = useId()
  const isProvider = role === 'provider'
  const count = isProvider ? pending.status === 'loaded' ? pending.data.awaiting_provider : undefined : unresolved
  const referralPath = '/prestador/consumos-referidos'
  return <aside className="od-actions" aria-labelledby={heading}>
    <h2 id={heading}><span aria-hidden="true" />Pendiente ahora</h2>
    <p className="od-actions-intro">Estado actual. No cambia con el período del informe.</p>
    <div className="od-primary-action">
      <div className="od-action-title">
        {count !== undefined && <strong className="od-action-count">{formatCount(count)}</strong>}
        <h3>{isProvider ? 'Consumos por verificar' : 'Beneficios no disponibles'}</h3>
      </div>
      <p>{isProvider ? 'Consulta los consumos referidos que todavía necesitan revisión.' : 'Revisa tu selección para que siga siendo útil a quienes la consultan.'}</p>
      <ProductLink href={isProvider ? referralPath : '/colaborador/recomendaciones'} className="od-button">
        {isProvider ? 'Ver consumos pendientes' : 'Revisar mi selección'}<Arrow />
      </ProductLink>
    </div>
    <div className="od-shortcuts">
      {isProvider ? <>
        <Shortcut href={referralPath} icon={<Receipt />} title="Comisiones a pagar" detail={pending.status === 'loaded'
          ? `${formatCount(pending.data.to_pay)} ${pending.data.to_pay === 1 ? 'ficha pendiente' : 'fichas pendientes'}` : undefined} />
        <Shortcut href="/prestador/qr" icon={<QRIcon />} title="QR y PIN" detail="Validar visitas en tu negocio" />
      </> : <>
        <Shortcut href="/colaborador/qr" icon={<QRIcon />} title="Mostrar mi QR" detail="Acceso a tu selección" />
        <Shortcut href="/colaborador/comisiones" icon={<Receipt />} title="Mis comisiones" detail="Consultar estados" />
      </>}
    </div>
    {isProvider && <div className="od-pending-status">
      <div role="status">
        {pending.status === 'loading' && <p>Cargando los pendientes…</p>}
        {pending.status === 'error' && <p><strong>No pudimos consultar los pendientes.</strong> Puedes abrir las secciones de todas formas.</p>}
        {pending.status === 'loaded' && <p className="od-sr-only">Pendientes actualizados.</p>}
      </div>
      <button type="button" className="od-refresh" onClick={() => { if (pending.status !== 'loading') onRetry() }}
        aria-disabled={pending.status === 'loading'}>
        {pending.status === 'error' ? 'Reintentar pendientes' : 'Actualizar pendientes'}
      </button>
    </div>}
  </aside>
}

function Shortcut({ href, icon, title, detail }: { href: string; icon: ReactNode; title: string; detail?: string }) {
  const titleId = useId()
  const detailId = useId()
  return <ProductLink className="od-shortcut" href={href} aria-labelledby={titleId} aria-describedby={detail ? detailId : undefined}>
    {icon}<span><strong id={titleId}>{title}</strong>{detail && <span id={detailId}>{detail}</span>}</span><Arrow />
  </ProductLink>
}

function Arrow() {
  return <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12h15m-6-6 6 6-6 6" /></svg>
}

function Receipt() {
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M5 3h14v18l-3.5-2-3.5 2-3.5-2L5 21zM8 8h8m-8 4h7" /></svg>
}
