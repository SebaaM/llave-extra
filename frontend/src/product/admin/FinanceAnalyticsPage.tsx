import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ProductLink } from '../navigation'
import { messageOf } from '../shared'
import { financeReportPath, RecentReportPeriods, ReportPeriodSummary } from './AnalyticsPeriod'
import { adminApi } from './api'
import { useAdminLoad } from './hooks'
import { LoadState } from './UI'
import { visitReportPath } from './visit-report'

type Metric<T> =
  | { status: 'available'; value: T }
  | { status: 'unavailable'; value: null }

type FinanceReport = {
  period: { from: string; to: string; timezone: string }
  valid_visits: { direct: Metric<number>; referred: Metric<number> }
  credits: {
    earn: Metric<number>
    reversal: Metric<number>
    redeem: Metric<number>
    refund: Metric<number>
    adjustment: Metric<number>
  }
  shop: {
    credit_redemptions: Metric<number>
    confirmed_ars: Metric<string>
    refunded_ars: Metric<string>
    undated_confirmations_count: Metric<number>
  }
}

type LoadedReport = { requestKey: string; report?: FinanceReport; error?: string }
type DraftPeriod = { from: string; to: string; datesEdited: boolean }

function dispatchNavigation(params: URLSearchParams) {
  const query = params.toString()
  window.dispatchEvent(new CustomEvent('llave:navigate', {
    detail: financeReportPath + (query ? '?' + query : ''),
  }))
}

function numberLabel(value: number) {
  return value.toLocaleString('es-AR')
}

function countLabel(value: number, singular: string, plural: string) {
  return numberLabel(value) + ' ' + (value === 1 ? singular : plural)
}

function visitLabel(value: number) {
  return countLabel(value, 'visita', 'visitas')
}

function creditsLabel(value: number) {
  const sign = value > 0 ? '+' : ''
  return sign + numberLabel(value) + ' créditos'
}

function arsLabel(value: string) {
  const [whole, fraction = '00'] = value.split('.')
  const groupedWhole = BigInt(whole).toLocaleString('es-AR')
  return 'ARS ' + groupedWhole + ',' + fraction.padEnd(2, '0').slice(0, 2)
}

function FinanceMetric<T>({ label, metric, format }: {
  label: string
  metric: Metric<T>
  format: (value: T) => string
}) {
  return <div>
    <dt>{label}</dt>
    <dd data-unavailable={metric.status === 'unavailable'}>{metric.status === 'available' ? format(metric.value) : 'No disponible'}</dd>
  </div>
}

function isZeroMetric(metric: Metric<number | string>) {
  return metric.status === 'available' && Number(metric.value) === 0
}

function hasNoPeriodActivity(report: FinanceReport) {
  const metrics: Metric<number | string>[] = [
    report.valid_visits.direct,
    report.valid_visits.referred,
    report.credits.earn,
    report.credits.reversal,
    report.credits.redeem,
    report.credits.refund,
    report.credits.adjustment,
    report.shop.credit_redemptions,
    report.shop.confirmed_ars,
    report.shop.refunded_ars,
  ]
  return metrics.every(isZeroMetric)
}

function FinancePeriodFilters({ appliedFrom, appliedTo, reportPeriod, focusHeading }: {
  appliedFrom: string
  appliedTo: string
  reportPeriod?: FinanceReport['period']
  focusHeading: () => void
}) {
  const [draft, setDraft] = useState<DraftPeriod>(() => ({
    from: appliedFrom,
    to: appliedTo,
    datesEdited: Boolean(appliedFrom || appliedTo),
  }))
  const [filterError, setFilterError] = useState('')
  const fromValue = draft.datesEdited ? draft.from : reportPeriod?.from ?? ''
  const toValue = draft.datesEdited ? draft.to : reportPeriod?.to ?? ''

  const showPeriod = (from: string, to: string) => {
    setFilterError('')
    const params = new URLSearchParams()
    if (from && to) {
      params.set('from', from)
      params.set('to', to)
    }
    focusHeading()
    dispatchNavigation(params)
  }

  const applyPeriod = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (Boolean(fromValue) !== Boolean(toValue)) {
      setFilterError('Completá ambas fechas o dejá el período sin fechas.')
      return
    }
    showPeriod(fromValue, toValue)
  }

  const resetPeriod = () => {
    setDraft({ from: '', to: '', datesEdited: false })
    showPeriod('', '')
  }

  return <form className="admin-filters admin-finance-filters" aria-label="Filtros de actividad financiera" onSubmit={applyPeriod}>
    <RecentReportPeriods applied={reportPeriod} onSelect={({ from, to }) => {
      setDraft({ from, to, datesEdited: true })
      showPeriod(from, to)
    }} />
    <label htmlFor="finance-from">Desde<input
      id="finance-from"
      type="date"
      value={fromValue}
      required={Boolean(fromValue || toValue)}
      onChange={event => {
        setFilterError('')
        setDraft(current => ({ ...current, from: event.target.value, to: toValue, datesEdited: true }))
      }}
    /></label>
    <label htmlFor="finance-to">Hasta<input
      id="finance-to"
      type="date"
      value={toValue}
      required={Boolean(fromValue || toValue)}
      onChange={event => {
        setFilterError('')
        setDraft(current => ({ ...current, from: fromValue, to: event.target.value, datesEdited: true }))
      }}
    /></label>
    <div className="admin-filter-actions">
      <button className="button button-dark">Aplicar período</button>
      <button type="button" className="button button-ghost" onClick={resetPeriod}>Restablecer período</button>
    </div>
    {filterError && <p className="admin-field-error" role="alert">{filterError}</p>}
  </form>
}
export function FinanceAnalyticsPage({ search }: { search: string }) {
  const heading = useRef<HTMLHeadingElement>(null)
  const query = new URLSearchParams(search)
  const appliedFrom = query.get('from') ?? ''
  const appliedTo = query.get('to') ?? ''
  const reportParams = new URLSearchParams()
  if (appliedFrom) reportParams.set('from', appliedFrom)
  if (appliedTo) reportParams.set('to', appliedTo)
  const reportRequestKey = reportParams.toString()
  const [reportRevoked, setReportRevoked] = useState(false)

  const loadReport = useCallback(async (signal: AbortSignal): Promise<LoadedReport> => {
    try {
      const suffix = reportRequestKey ? '?' + reportRequestKey : ''
      const report = await adminApi<FinanceReport>('analytics/finance/' + suffix, { signal })
      return { requestKey: reportRequestKey, report }
    } catch (error) {
      return { requestKey: reportRequestKey, error: messageOf(error) }
    }
  }, [reportRequestKey])
  const { data: loadedReport, loading, reload, setState } = useAdminLoad(loadReport)
  const currentReport = !reportRevoked && loadedReport?.requestKey === reportRequestKey ? loadedReport : null
  const report = currentReport?.report ?? null
  const error = reportRevoked
    ? 'La sesión administrativa ya no está disponible.'
    : currentReport?.error ?? ''
  const reportLoading = !reportRevoked && (loading || !currentReport)

  useEffect(() => {
    const clearReport = () => {
      setReportRevoked(true)
      setState({ data: null, loading: false, error: '' })
    }
    window.addEventListener('llave:admin-revoked', clearReport)
    return () => window.removeEventListener('llave:admin-revoked', clearReport)
  }, [setState])


  return <section className="admin-panel admin-report admin-finance-analytics" aria-labelledby="finance-analytics-heading">
    <h2 id="finance-analytics-heading" ref={heading} tabIndex={-1}>Resumen del período</h2>
    <p>Consultá los consumos válidos, los movimientos de créditos y los pagos y reintegros verificados.</p>

    {reportRevoked ? <p className="admin-field-error" role="alert">{error}</p> : <>
      <FinancePeriodFilters
        key={reportRequestKey}
        appliedFrom={appliedFrom}
        appliedTo={appliedTo}
        reportPeriod={report?.period}
        focusHeading={() => heading.current?.focus()}
      />

      <LoadState loading={reportLoading} error={error} retry={reload} />
    </>}
    {report && <>
      <ReportPeriodSummary period={report.period} destination={visitReportPath} linkLabel="Ver visitas atribuidas de estas fechas" />
      {hasNoPeriodActivity(report) && <p className="admin-report-empty" role="status">
        Los totales del período son cero.
      </p>}

      <section className="admin-finance-store" aria-labelledby="finance-shop-heading">
        <h3 id="finance-shop-heading">Señales de tienda</h3>
        <dl className="admin-report-metrics">
          <FinanceMetric label="Pagos confirmados" metric={report.shop.confirmed_ars} format={arsLabel} />
          <FinanceMetric label="Reintegros confirmados" metric={report.shop.refunded_ars} format={arsLabel} />
          <FinanceMetric label="Pedidos canjeados con créditos" metric={report.shop.credit_redemptions} format={value => countLabel(value, 'pedido', 'pedidos')} />
        </dl>
        <dl className="admin-report-ledger">
          <FinanceMetric label="Confirmaciones sin fecha comprobable · Histórico" metric={report.shop.undated_confirmations_count} format={value => countLabel(value, 'confirmación', 'confirmaciones')} />
        </dl>
        <ProductLink href="/gestion/pedidos">Ver todos los pedidos</ProductLink>
        <details className="admin-report-method">
          <summary>Cómo se cuentan los pedidos y los importes</summary>
          <p>Los pedidos canjeados con créditos se cuentan por fecha de creación del pedido. Los importes ARS se fechan por el primer evento auditado y autorizado de pago o reintegro de cada pedido, no por la creación del pedido.</p>
          <p>Las confirmaciones sin fecha cubren todo el historial y quedan fuera de los importes del período. Las reservas, las revisiones y las integraciones simuladas quedan fuera de las ventas verificadas.</p>
        </details>
      </section>

      <div className="admin-finance-breakdown">
        <section aria-labelledby="finance-credits-heading">
          <h3 id="finance-credits-heading">Movimientos de créditos</h3>
          <dl className="admin-report-ledger">
            <FinanceMetric label="Acreditaciones" metric={report.credits.earn} format={creditsLabel} />
            <FinanceMetric label="Anulaciones" metric={report.credits.reversal} format={creditsLabel} />
            <FinanceMetric label="Canjes" metric={report.credits.redeem} format={creditsLabel} />
            <FinanceMetric label="Reintegros" metric={report.credits.refund} format={creditsLabel} />
            <FinanceMetric label="Ajustes" metric={report.credits.adjustment} format={creditsLabel} />
          </dl>
          <p className="admin-report-note">Totales en créditos con su signo original, según la fecha del movimiento en la billetera.</p>
          <ProductLink href="/gestion/billeteras">Ver billeteras</ProductLink>
        </section>

        <section aria-labelledby="finance-visits-heading">
          <h3 id="finance-visits-heading">Visitas</h3>
          <dl className="admin-report-ledger">
            <FinanceMetric label="Directas" metric={report.valid_visits.direct} format={visitLabel} />
            <FinanceMetric label="Referidas" metric={report.valid_visits.referred} format={visitLabel} />
          </dl>
          <p className="admin-report-note">Cuenta consumos que siguen válidos por fecha y origen.</p>
          <ProductLink href="/gestion/consumos">Ver todos los consumos</ProductLink>
        </section>
      </div>

      <p className="admin-report-note admin-report-source">«No disponible» indica que el origen de la cifra no pudo verificarse. El informe excluye registros DEMO y comisiones de Colaboradores.</p>
    </>}
  </section>
}
