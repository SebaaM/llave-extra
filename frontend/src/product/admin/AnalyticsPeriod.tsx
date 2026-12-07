import { ProductLink } from '../navigation'
import { recentVisitDates } from './visit-report'
import './analytics.css'

export type ReportPeriod = { from: string; to: string; timezone: string }
type ReportDates = Pick<ReportPeriod, 'from' | 'to'>

export const financeReportPath = '/gestion/analitica/actividad'

const dateLabel = new Intl.DateTimeFormat('es-AR', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
})

function calendarLabel(value: string) {
  return dateLabel.format(new Date(`${value}T12:00:00Z`))
}

export function RecentReportPeriods({ applied, onSelect }: {
  applied?: ReportDates
  onSelect: (period: ReportDates) => void
}) {
  return <div className="admin-report-ranges" role="group" aria-label="Períodos rápidos">
    {[7, 30].map(days => {
      const period = recentVisitDates(days)
      return <button type="button" key={days} className="button button-ghost"
        aria-pressed={applied?.from === period.from && applied?.to === period.to}
        onClick={() => onSelect(period)}>Últimos {days} días</button>
    })}
  </div>
}

export function ReportPeriodSummary({ period, destination, linkLabel }: {
  period: ReportPeriod
  destination: string
  linkLabel: string
}) {
  const { from, to, timezone } = period
  const href = `${destination}?${new URLSearchParams({ from, to })}`
  return <div className="admin-report-period">
    <p><strong>Período consultado</strong> <time dateTime={from}>{calendarLabel(from)}</time> al <time dateTime={to}>{calendarLabel(to)}</time>
      <span>{timezone === 'America/Argentina/Ushuaia' ? 'Hora de Ushuaia' : timezone}</span>
    </p>
    <ProductLink href={href}>{linkLabel}</ProductLink>
  </div>
}
