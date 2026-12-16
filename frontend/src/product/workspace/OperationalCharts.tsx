import { useEffect, useId, useRef, useState } from 'react'
import { formatCount, formatInterval, formatShortDate, formatVisitCount } from './operational-data'
import type { OperationalReport, VisitInterval } from './operational-data'

const units = { day: 'día', week: 'semana', month: 'mes' }
const totalVisits = (interval: VisitInterval) => interval.direct_visits + interval.referred_visits

export function VisitTrend({ report }: { report: OperationalReport }) {
  const headingId = useId()
  const { data } = report
  const isProvider = report.role === 'provider'
  const title = isProvider ? 'Visitas confirmadas por origen' : 'Visitas válidas atribuidas'
  const hasVisits = report.role === 'provider' ? data.series.some(interval => totalVisits(interval) > 0) : data.series.some(interval => interval.referred_visits > 0)
  return <section className="od-trend" aria-labelledby={headingId}>
    <header className="od-panel-heading">
      <div><h3 id={headingId}>{title}</h3><p>Visitas por {units[data.granularity]}</p></div>
      {hasVisits && <ul className="od-chart-legend" aria-label="Series del gráfico">
        {isProvider ? <><li><span className="od-legend-direct" aria-hidden="true" />Directas</li><li><span className="od-legend-referred" aria-hidden="true" />Referidas</li></> :
          <li><span className="od-legend-line" aria-hidden="true" />Atribuidas</li>}
      </ul>}
    </header>
    {hasVisits ? <VisitGraph series={data.series} title={title} isProvider={isProvider} /> :
      <p className="od-state"><strong>Sin visitas en este período.</strong> No se registraron visitas de este tipo en las fechas consultadas.</p>}
    {hasVisits && data.series.some(interval => interval.partial) && <p className="od-chart-note">La franja sombreada y el asterisco (*) marcan intervalos parciales.</p>}
    {data.series.length > 0 && <details className="od-trend-table">
      <summary>Ver datos del gráfico en tabla</summary>
      <div className="od-table-scroll" role="region" aria-label="Datos de visitas por intervalo" tabIndex={0}>
        <table>
          <caption>{title} por intervalo</caption>
          <thead><tr><th scope="col">Fecha</th>{isProvider ?
            <><th scope="col">Directas</th><th scope="col">Referidas</th><th scope="col">Total</th></> : <th scope="col">Visitas</th>}</tr></thead>
          <tbody>{data.series.map(interval => <tr key={interval.from}>
            <th scope="row">{formatInterval(interval)}{interval.partial && ' (parcial)'}</th>
            {isProvider && <td>{formatCount(interval.direct_visits)}</td>}
            <td>{formatCount(interval.referred_visits)}</td>
            {isProvider && <td>{formatCount(totalVisits(interval))}</td>}
          </tr>)}</tbody>
        </table>
      </div>
    </details>}
  </section>
}

function tickIndices(series: VisitInterval[], width: number) {
  const last = series.length - 1
  const slots = Math.max(3, Math.floor(width / 78))
  const stride = Math.max(1, Math.ceil(last / (slots - 1)))
  const indices = new Set([0, last])
  for (let index = stride; index < last; index += stride) {
    if (last - index >= stride * 0.7) indices.add(index)
  }
  return [...indices].sort((a, b) => a - b)
}

function VisitGraph({ series, title, isProvider }: { series: VisitInterval[]; title: string; isProvider: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(640)
  const titleId = useId()
  const descriptionId = useId()
  const patternId = useId()
  useEffect(() => {
    const element = ref.current
    if (!element) return
    function measure() {
      if (element && element.clientWidth > 0) setWidth(element.clientWidth)
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  const height = width < 440 ? 182 : 232
  const maximum = Math.max(1, ...series.map(totalVisits))
  const step = Math.ceil(maximum / 4)
  const left = Math.max(35, formatCount(step * 4).length * 8 + 11)
  const right = width - 12
  const top = 12
  const bottom = height - 29
  const slot = Math.max(1, right - left) / series.length
  const x = (index: number) => left + (index + .5) * slot
  const y = (value: number) => bottom - (value / (step * 4)) * (bottom - top)
  const points = series.map((interval, index) => `${x(index)},${y(interval.referred_visits)}`).join(' ')
  const barWidth = Math.min(36, slot * .66)
  return <div className="od-chart" ref={ref}>
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-labelledby={titleId} aria-describedby={descriptionId}>
      <title id={titleId}>{title}</title>
      <desc id={descriptionId}>El eje vertical muestra la cantidad de visitas. Los valores exactos y los intervalos parciales se indican en la tabla siguiente.</desc>
      {isProvider && <defs><pattern id={patternId} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect className="od-pattern-fill" width="5" height="5" /><path className="od-pattern-stroke" d="M0 0v5" />
      </pattern></defs>}
      {series.map((interval, index) => interval.partial && <rect key={interval.from} className="od-partial-band" x={x(index) - slot / 2} y={top} width={slot} height={bottom - top} />)}
      {[0, 1, 2, 3, 4].map(tick => <g key={tick}>
        <line className={tick ? 'od-grid-line' : 'od-axis-line'} x1={left} x2={right} y1={y(tick * step)} y2={y(tick * step)} />
        <text className="od-axis-label" x={left - 7} y={y(tick * step) + 4} textAnchor="end">{formatCount(tick * step)}</text>
      </g>)}
      {isProvider ? series.map((interval, index) => {
        const directY = y(interval.direct_visits)
        const totalY = y(totalVisits(interval))
        const barX = x(index) - barWidth / 2
        return <g key={interval.from}>
          {interval.direct_visits > 0 && <rect className="od-series-direct" x={barX} y={directY} width={barWidth} height={bottom - directY} />}
          {interval.referred_visits > 0 && <rect className="od-series-referred" x={barX} y={totalY} width={barWidth} height={directY - totalY} fill={`url(#${patternId})`} />}
        </g>
      }) : <>
        {series.length > 1 && <>
          <polygon className="od-graph-area" points={`${x(0)},${bottom} ${points} ${x(series.length - 1)},${bottom}`} />
          <polyline className="od-graph-line" points={points} />
        </>}
        {series.map((interval, index) => <circle key={interval.from} className="od-graph-point" cx={x(index)} cy={y(interval.referred_visits)} r={series.length > 20 ? 2.2 : 3.1} />)}
      </>}
      {tickIndices(series, width).map(index => {
        const interval = series[index]
        return <g key={interval.from}>
          <line className="od-axis-line" x1={x(index)} x2={x(index)} y1={bottom} y2={bottom + 4} />
          <text className="od-axis-label" x={Math.max(37, Math.min(width - 37, x(index)))} y={height - 7} textAnchor="middle">
            {formatShortDate(interval.from)}{interval.partial && '*'}
          </text>
        </g>
      })}
    </svg>
  </div>
}

export function VisitBreakdown({ report, onPageChange }: { report: OperationalReport; onPageChange: (page: number) => void }) {
  const headingId = useId()
  const contributions = report.role === 'collaborator' ? report.data.businesses : null
  const pageCount = contributions ? Math.ceil(contributions.count / contributions.page_size) : 1
  const isProvider = report.role === 'provider'
  const title = isProvider ? 'Visitas referidas por beneficio' : 'Visitas por comercio'
  const rows = report.role === 'provider'
    ? report.data.benefits.flatMap(benefit => benefit.benefit_id && benefit.visits > 0
      ? [{ id: benefit.benefit_id, label: benefit.benefit_title ?? 'Beneficio sin título', visits: benefit.visits }] : [])
    : report.data.businesses.results.map(business => ({ id: business.provider_id, label: business.provider_name, visits: business.visits }))
  const unidentified = report.role === 'provider' ? report.data.benefits.find(benefit => benefit.benefit_id === null)?.visits ?? 0 : 0
  const other = report.role === 'provider' ? report.data.other_benefit_visits : report.data.other_business_visits
  const max = Math.max(1, ...rows.map(row => row.visits))
  return <section className="od-breakdown" aria-labelledby={headingId}>
    <header className="od-panel-heading"><div><h2 id={headingId}>{title}</h2><p>{isProvider
      ? 'Ordenado por visitas con un beneficio identificado. No incluye visitas directas.'
      : 'Ordenado por visitas atribuidas. Otros reúne comercios fuera de tu selección visible.'}</p></div></header>
    {rows.length > 0 ? <table className="od-ranking">
      <caption className="od-sr-only">{title}: cantidades exactas</caption>
      <colgroup><col className="od-rank-name" /><col /><col className="od-rank-value" /></colgroup>
      <thead><tr><th scope="col">{isProvider ? 'Beneficio' : 'Comercio'}</th><th aria-hidden="true" /><th scope="col">Visitas</th></tr></thead>
      <tbody>{rows.map(row => <tr key={row.id}>
        <th scope="row">{row.label}</th><td aria-hidden="true"><span className="od-rank-track"><span style={{ width: `${row.visits / max * 100}%` }} /></span></td>
        <td>{formatCount(row.visits)}</td>
      </tr>)}</tbody>
    </table> : <p className="od-state"><strong>{isProvider ? 'Sin visitas con beneficio identificado.' : 'Sin visitas por comercio.'}</strong> No hay registros de este tipo en el período.</p>}
    {contributions && pageCount > 1 && <nav className="workspace-pagination" aria-label="Paginación de comercios">
      <button type="button" className="button button-ghost" disabled={contributions.page === 1} onClick={() => onPageChange(contributions.page - 1)}>Anterior</button>
      <span>Página {contributions.page} de {pageCount}</span>
      <button type="button" className="button button-ghost" disabled={contributions.page === pageCount} onClick={() => onPageChange(contributions.page + 1)}>Siguiente</button>
    </nav>}
    {unidentified > 0 && <p className="od-unassigned"><span>Sin beneficio identificado</span><strong>{formatVisitCount(unidentified)}</strong></p>}
    {other > 0 && <p className="od-unassigned"><span>{isProvider ? 'Otros beneficios' : 'Otros'}</span><strong>{formatVisitCount(other)}</strong></p>}
  </section>
}
