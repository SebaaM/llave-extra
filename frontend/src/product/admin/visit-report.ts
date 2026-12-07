import { adminApi } from './api'

export const visitReportPath = '/gestion/analitica/visitas'
const timeZone = 'America/Argentina/Ushuaia'

export type DailyVisit = { date: string; visits: number; partial: boolean }
export type VisitReport = {
  period: { from: string; to: string; timezone: string }
  linked_clients: { status: 'available' | 'unavailable'; value: number | null }
  valid_attributed_visits: number
  businesses: {
    count: number
    page: number
    page_size: number
    results: { provider_id: string; provider_name: string; visits: number }[]
  }
  series?: DailyVisit[]
}

export function recentVisitDates(days: number, now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now)
  const value = (name: string) => parts.find(part => part.type === name)?.value
  const to = `${value('year')}-${value('month')}-${value('day')}`
  const start = new Date(`${to}T00:00:00Z`)
  start.setUTCDate(start.getUTCDate() - days + 1)
  return { from: start.toISOString().slice(0, 10), to }
}

export function loadVisitReport(params: string, signal: AbortSignal) {
  return adminApi<VisitReport>(`analytics/visits/?${params}`, { signal })
}
