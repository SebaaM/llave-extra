import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { invalidatePrivateState, setAccessToken } from '../api'
import { Dashboard } from './Dashboard'
import { recentVisitDates } from './visit-report'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json' },
})
const snapshot = {
  counts: { active_users: 10, published_providers: 8, current_benefits: 7, enabled_collaborators: 5 },
  queues: { payment_reviews: 2, orders_to_prepare: 4, orders_to_deliver: 1, draft_providers: 3 },
  settings: { catalog_enabled: true, pickup_enabled: false, pickup_configured: false, base_reward: 10, target_visits: 5, payment_provider: 'disabled' },
  recent_activity: [],
  refreshed_at: '2026-12-04T12:00:00Z',
}
function report(from: string, to: string, total: number) {
  return {
    period: { from, to, timezone: 'America/Argentina/Ushuaia' },
    valid_attributed_visits: total,
    series: [{ date: from, visits: total, partial: false }, { date: to, visits: 0, partial: true }],
    businesses: { count: 30, page: 1, page_size: 25, results: Array.from({ length: 25 }, (_, i) => ({
      provider_id: String(i), provider_name: `Comercio ${i + 1}`, visits: 30 - i,
    })) },
  }
}

beforeEach(() => { invalidatePrivateState(); setAccessToken('admin-test') })
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it('prioriza los pagos y enlaza las nueve bandejas aun cuando falle la analítica', async () => {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => String(input).includes('analytics/visits')
    ? json({ detail: 'No se pudo consultar el informe.' }, 503)
    : json(snapshot)))
  const { container } = render(<Dashboard />)
  expect((await screen.findByRole('link', { name: 'Revisar pagos' })).getAttribute('href')).toBe('/gestion/pedidos?state=PAYMENT_REVIEW')
  expect(await screen.findByText('No se pudo consultar el informe.')).toBeTruthy()
  fireEvent.click(screen.getByText('Ver las 9 bandejas'))
  expect(within(container.querySelector('.admin-all-queues') as HTMLElement).getAllByRole('link')).toHaveLength(9)
})

it('mantiene visible la evolución en el inicio cuando la serie tiene cero visitas', async () => {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input), 'http://localhost')
    if (!url.pathname.includes('analytics/visits')) return json(snapshot)
    return json({
      ...report(url.searchParams.get('from')!, url.searchParams.get('to')!, 0),
      businesses: { count: 0, page: 1, page_size: 25, results: [] },
    })
  }))
  const { container } = render(<Dashboard />)
  expect(await screen.findByRole('heading', { name: 'Evolución diaria' })).toBeTruthy()
  expect(container.querySelector('.admin-chart-line')).not.toBeNull()
  expect(screen.getByRole('slider').getAttribute('aria-valuetext')).toContain('0 visitas')
  expect(screen.getByRole('heading', { name: 'Visitas por comercio' })).toBeTruthy()
  expect(screen.getByText('Sin visitas atribuidas en este período.')).toBeTruthy()
})

it('muestra cinco comercios de la primera página y enlaza el período del resultado más reciente', async () => {
  let releaseOld: (() => void) | undefined
  const calls: URLSearchParams[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input), 'http://localhost')
    if (!url.pathname.includes('analytics/visits')) return json({ ...snapshot, queues: {} })
    calls.push(url.searchParams)
    if (calls.length === 1) await new Promise<void>(resolve => { releaseOld = resolve })
    const from = url.searchParams.get('from')!
    const to = url.searchParams.get('to')!
    return json(report(from, to, from === recentVisitDates(7).from ? 31 : 97))
  }))
  render(<Dashboard />)
  await screen.findByText('Todo al día')
  fireEvent.click(screen.getByRole('button', { name: '7 días' }))
  expect(await screen.findByText('5 de 30 comercios')).toBeTruthy()
  expect(screen.getByText('Comercio 5')).toBeTruthy()
  expect(screen.queryByText('Comercio 6')).toBeNull()
  expect(screen.getByRole('link', { name: 'Ver informe completo' }).getAttribute('href'))
    .toBe(`/gestion/analitica/visitas?${new URLSearchParams(recentVisitDates(7)).toString()}`)
  expect(calls[1].get('include_series')).toBe('true')
  expect(screen.getByRole('slider').getAttribute('aria-valuetext')).toContain('día en curso')
  fireEvent.change(screen.getByRole('slider'), { target: { value: '0' } })
  expect(screen.getByRole('slider').getAttribute('aria-valuetext')).toContain('31 visitas')
  await act(async () => { releaseOld?.() })
  expect(screen.queryByText('97')).toBeNull()
})


it('muestra visitas adicionales del período y enlaza su desglose sin inferir residencia', async () => {
  const requests: URLSearchParams[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input), 'http://localhost')
    if (url.pathname.includes('analytics/benefit-activity')) {
      requests.push(url.searchParams)
      const count = url.searchParams.get('from') === recentVisitDates(7).from ? 3 : 9
      return json({ totals: { repeat_visits: count }, businesses: { count: 0, results: [], page: 1, page_size: 25 } })
    }
    if (url.pathname.includes('analytics/visits')) return json({ detail: 'Informe no disponible' }, 503)
    return json(snapshot)
  }))
  render(<Dashboard />)
  const heading = await screen.findByRole('heading', { name: 'Visitas adicionales sin créditos' })
  const area = heading.closest('section')!
  expect(within(area).getByText('9')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: '7 días' }))
  await screen.findByText('3', { selector: '.admin-panel strong' })
  expect(screen.getByRole('link', { name: 'Ver desglose por comercio' }).getAttribute('href'))
    .toBe('/gestion/analitica/visitas?' + new URLSearchParams(recentVisitDates(7)))
  expect(requests.at(-1)?.get('from')).toBe(recentVisitDates(7).from)
})
