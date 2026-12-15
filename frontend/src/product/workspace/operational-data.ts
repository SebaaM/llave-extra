import { api } from '../api'

export type OperationalRole = 'collaborator' | 'provider'
export type DateRange = { from: string; to: string }
export type VisitInterval = DateRange & { direct_visits: number; referred_visits: number; partial: boolean }
type VisitReport = {
  period: DateRange & { timezone: string }
  includes_today: boolean
  granularity: 'day' | 'week' | 'month'
  series: VisitInterval[]
  comparison: { current: number; previous: number } | null
}
export type ProviderReport = VisitReport & {
  provider_id: string
  direct_visits: number
  referred_visits: number
  benefits: { benefit_id: string | null; benefit_title: string | null; visits: number }[]
  other_benefit_visits: number
}
export type CollaboratorReport = VisitReport & {
  valid_attributed_visits: number
  linked_clients: { status: 'available'; value: number } | { status: 'unavailable'; value: null }
  businesses: { count: number; page: number; page_size: number; results: { provider_id: string; provider_name: string; visits: number }[] }
  other_business_visits: number
}
export type OperationalReport =
  | { role: 'provider'; data: ProviderReport }
  | { role: 'collaborator'; data: CollaboratorReport }
export type ProviderPending = { provider_id: string; awaiting_provider: number; to_pay: number }

export async function loadVisitReport(role: OperationalRole, range: DateRange | undefined, signal: AbortSignal, page = 1): Promise<OperationalReport> {
  const params = new URLSearchParams(range)
  if (role === 'collaborator' && page > 1) params.set('page', String(page))
  const query = params.size ? `?${params}` : ''
  if (role === 'provider') {
    return { role, data: await api<ProviderReport>(`/api/v1/provider/analytics/visits/${query}`, { signal }) }
  }
  return { role, data: await api<CollaboratorReport>(`/api/v1/collaborator/analytics/visits/${query}`, { signal }) }
}

export function loadProviderPending(signal: AbortSignal) {
  return api<ProviderPending>('/api/v1/provider/analytics/pending/', { signal })
}

const civilDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Argentina/Ushuaia', year: 'numeric', month: '2-digit', day: '2-digit',
})
const fullDateFormatter = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const shortDateFormatter = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const numberFormatter = new Intl.NumberFormat('es-AR')
const signedFormatter = new Intl.NumberFormat('es-AR', { signDisplay: 'exceptZero' })
const percentFormatter = new Intl.NumberFormat('es-AR', { style: 'percent', signDisplay: 'exceptZero', maximumFractionDigits: 1 })
const dayMilliseconds = 86_400_000

// UTC arithmetic here shifts date-only strings. The current day itself comes from Ushuaia.
const dateObject = (date: string) => new Date(`${date}T00:00:00Z`)
export function ushuaiaToday(now = new Date()) {
  const parts = civilDateFormatter.formatToParts(now)
  return ['year', 'month', 'day'].map(type => parts.find(part => part.type === type)?.value).join('-')
}
export function presetRange(days: number) {
  const to = ushuaiaToday()
  const from = new Date(dateObject(to).getTime() - (days - 1) * dayMilliseconds).toISOString().slice(0, 10)
  return { from, to }
}
export function dateRangeError({ from, to }: DateRange) {
  const validDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(dateObject(value).getTime()) && dateObject(value).toISOString().slice(0, 10) === value && value >= '0001-01-01'
  if (!validDate(from) || !validDate(to)) return 'Introduce ambas fechas válidas para aplicar el período.'
  if (from > to) return 'La fecha «Hasta» no puede ser anterior a «Desde».'
  if (to > ushuaiaToday()) return 'El período no puede incluir fechas futuras en Ushuaia.'
  if ((dateObject(to).getTime() - dateObject(from).getTime()) / dayMilliseconds + 1 > 366) return 'Puedes elegir hasta 366 días.'
  return ''
}

export function formatInterval({ from, to }: DateRange) {
  const first = fullDateFormatter.format(dateObject(from))
  return from === to ? first : `${first} – ${fullDateFormatter.format(dateObject(to))}`
}
export const formatShortDate = (date: string) => shortDateFormatter.format(dateObject(date))
export const formatCount = (count: number) => numberFormatter.format(count)
export const formatVisitCount = (count: number) => `${formatCount(count)} ${count === 1 ? 'visita' : 'visitas'}`
export const formatDifference = (current: number, previous: number) => {
  const difference = current - previous
  if (previous !== 0) return percentFormatter.format(difference / previous)
  return `${signedFormatter.format(difference)} ${Math.abs(difference) === 1 ? 'visita' : 'visitas'}`
}
