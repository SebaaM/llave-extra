import { useCallback, useState } from 'react'
import { ProductLink } from '../navigation'
import { BenefitActivity } from './BenefitActivity'
import { useAdminLoad } from './hooks'
import { LoadState } from './UI'
import { loadVisitReport, recentVisitDates, visitReportPath } from './visit-report'
import type { DailyVisit } from './visit-report'

const count = (value: number) => value.toLocaleString('es-AR')
const dayLabel = (value: string) => new Intl.DateTimeFormat('es-AR', {
  day: 'numeric', month: 'short', timeZone: 'UTC',
}).format(new Date(`${value}T12:00:00Z`))
const trendWidth = 480
const left = 43
const right = 456
const top = 17
const baseline = 124

export function DashboardVisits() {
  const [days, setDays] = useState(30)
  const dates = recentVisitDates(days)
  return <section className="admin-dashboard-section admin-visits-overview" aria-labelledby="dashboard-visits">
    <header className="admin-visit-hero">
      <h2 id="dashboard-visits">Visitas atribuidas</h2>
      <div className="admin-period" role="group" aria-label="Período de visitas">
        {[7, 30].map(period => <button key={period} type="button" aria-pressed={days === period} onClick={() => setDays(period)}>{period} días</button>)}
      </div>
    </header>
    <VisitSnapshot key={days} days={days} />
    <BenefitActivity key={"activity-" + days} {...dates} compact />
  </section>
}

function VisitSnapshot({ days }: { days: number }) {
  const load = useCallback((signal: AbortSignal) => {
    const params = new URLSearchParams({ ...recentVisitDates(days), include_series: 'true', page: '1' })
    return loadVisitReport(params.toString(), signal)
  }, [days])
  const { data, loading, error, reload } = useAdminLoad(load)
  if (!data) return <div className="admin-visits-placeholder"><LoadState loading={loading} error={error} retry={reload} /></div>
  const { from, to } = data.period
  const report = `${visitReportPath}?${new URLSearchParams({ from, to })}`
  const ranking = data.businesses.results.slice(0, 5)
  const maximum = ranking[0]?.visits ?? 1
  return <>
    <div className="admin-visits-total">
      <strong>{count(data.valid_attributed_visits)}</strong>
      <div><span>Visitas válidas</span><p>{dayLabel(from)} – {dayLabel(to)} · Ushuaia</p></div>
    </div>
    {!!data.series?.length && <DailyTrend days={data.series} />}
    <div className="admin-visit-ranking">
      <div><h3>Visitas por comercio</h3>{ranking.length > 0 && <p>{count(ranking.length)} de {count(data.businesses.count)} comercios</p>}</div>
      {ranking.length > 0 ? <ol>{ranking.map(row => <li key={row.provider_id}>
        <span>{row.provider_name}</span><strong>{count(row.visits)}</strong>
        <span aria-hidden="true" className="admin-ranking-track"><span style={{ width: `${100 * row.visits / maximum}%` }} /></span>
      </li>)}</ol> : <p className="admin-ranking-empty">Sin visitas atribuidas en este período.</p>}
    </div>
    <ProductLink className="admin-dashboard-link" href={report}>Ver informe completo</ProductLink>
  </>
}

function DailyTrend({ days }: { days: DailyVisit[] }) {
  const [selectedDate, setSelectedDate] = useState<string>()
  const index = days.findIndex(day => day.date === selectedDate)
  const selected = index < 0 ? days.length - 1 : index
  const current = days[selected]
  const step = Math.max(1, Math.ceil(Math.max(...days.map(day => day.visits)) / 4))
  const x = (position: number) => left + position * (right - left) / Math.max(1, days.length - 1)
  const y = (visits: number) => baseline - visits * (baseline - top) / (4 * step)
  const nearest = (position: number) => Math.min(days.length - 1, Math.max(0, Math.round((position - left) / (right - left) * (days.length - 1))))
  const points = days.map((day, position) => `${x(position)},${y(day.visits)}`).join(' ')
  return <div className="admin-visit-trend">
    <h3>Evolución diaria</h3>
    <svg viewBox={`0 0 ${trendWidth} 152`} aria-hidden="true" onClick={event => {
      const rect = event.currentTarget.getBoundingClientRect()
      const position = (event.clientX - rect.left) * trendWidth / rect.width
      setSelectedDate(days[nearest(position)].date)
    }}>
      {[0, 1, 2, 3, 4].map(tick => <g key={tick}>
        <line className="admin-chart-grid" x1={left} x2={right} y1={y(tick * step)} y2={y(tick * step)} />
        <text x={left - 8} y={y(tick * step) + 4} textAnchor="end">{count(tick * step)}</text>
      </g>)}
      <polygon className="admin-chart-fill" points={`${left},${baseline} ${points} ${x(days.length - 1)},${baseline}`} />
      <polyline className="admin-chart-line" points={points} />
      <line className="admin-chart-selection" x1={x(selected)} x2={x(selected)} y1={top} y2={baseline} />
      <circle className="admin-chart-point" cx={x(selected)} cy={y(current.visits)} r="5" />
      <text x={left} y="147">{dayLabel(days[0].date)}</text>
      <text x={right} y="147" textAnchor="end">{dayLabel(days.at(-1)!.date)}</text>
    </svg>
    <div className="admin-chart-readout">
      <label>Explorar por día<input type="range" min={0} max={days.length - 1} value={selected}
        aria-valuetext={`${dayLabel(current.date)}, ${count(current.visits)} visitas${current.partial ? ', día en curso' : ''}`}
        onChange={event => setSelectedDate(days[Number(event.target.value)].date)} /></label>
      <output>{dayLabel(current.date)} · {count(current.visits)} {current.visits === 1 ? 'visita' : 'visitas'}{current.partial ? ' · Día en curso' : ''}</output>
    </div>
    {days.some(day => day.partial) && <p className="admin-chart-note">La cifra de hoy es parcial.</p>}
    <details className="admin-chart-table">
      <summary>Ver datos en tabla</summary>
      <div tabIndex={0} role="region" aria-label="Tabla de visitas por día">
        <table><thead><tr><th scope="col">Día</th><th scope="col">Visitas</th></tr></thead>
          <tbody>{days.map(day => <tr key={day.date}><th scope="row">{dayLabel(day.date)}{day.partial && ' (parcial)'}</th><td>{count(day.visits)}</td></tr>)}</tbody>
        </table>
      </div>
    </details>
  </div>
}
