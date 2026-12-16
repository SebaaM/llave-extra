import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, api, currentSessionVersion } from '../api'
import { OperationalDashboard } from './OperationalDashboard'

vi.mock('../api', async importOriginal => ({
  ...await importOriginal<typeof import('../api')>(),
  api: vi.fn(),
  currentSessionVersion: vi.fn(() => 1),
}))

const providerReport = {
  provider_id: 'business-1',
  period: { from: '2026-10-28', to: '2026-11-26', timezone: 'America/Argentina/Ushuaia' },
  granularity: 'day',
  includes_today: true,
  series: [{ from: '2026-11-26', to: '2026-11-26', direct_visits: 3, referred_visits: 2, partial: true }],
  comparison: { current: 4, previous: 0 },
  direct_visits: 3,
  referred_visits: 2,
  benefits: [
    { benefit_id: 'benefit-one', benefit_title: 'Una bebida', visits: 1 },
    { benefit_id: null, benefit_title: '', visits: 1 },
  ],
  other_benefit_visits: 0,
}
const collaboratorReport = {
  period: providerReport.period,
  granularity: 'day',
  includes_today: true,
  series: [{ ...providerReport.series[0], direct_visits: 0, referred_visits: 3 }],
  comparison: { current: 2, previous: 1 },
  valid_attributed_visits: 3,
  linked_clients: { status: 'unavailable', value: null },
  businesses: { count: 1, page: 1, page_size: 25, results: [{ provider_id: 'shop-one', provider_name: 'Comercio de la red', visits: 2 }] },
  other_business_visits: 1,
}

const mockedApi = vi.mocked(api)
const providerPath = '/api/v1/provider/analytics/visits/'
const pendingPath = '/api/v1/provider/analytics/pending/'
const collaboratorPath = '/api/v1/collaborator/analytics/visits/'
const pending = { provider_id: 'business-1', awaiting_provider: 4, to_pay: 2 }

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(done => { resolve = done })
  return { promise, resolve }
}

beforeEach(() => {
  mockedApi.mockReset()
  vi.mocked(currentSessionVersion).mockReturnValue(1)
  // In Ushuaia it is still November 26, even though UTC is already November 27.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-27T02:30:00Z'))
})
afterEach(() => { cleanup(); vi.useRealTimers() })

describe('Paneles operativos', () => {
  it.each([providerPath, pendingPath])('oculta el resumen si %s responde con otro negocio asignado', async mismatch => {
    const onDenied = vi.fn()
    mockedApi.mockImplementation(async path => ({
      ...(path === pendingPath ? pending : providerReport),
      provider_id: path === mismatch ? 'next-business' : 'business-1',
    }) as never)
    await act(async () => { render(<OperationalDashboard role="provider" providerId="business-1" onDenied={onDenied} />) })
    expect(onDenied).toHaveBeenCalledOnce()
    expect(screen.queryByText('Una bebida')).toBeNull()
    expect(screen.queryByRole('complementary', { name: 'Pendiente ahora' })).toBeNull()
  })
  it('usa el período predeterminado del servidor y distingue los orígenes, los pendientes y la base cero', async () => {
    mockedApi.mockImplementation(async path => (path === pendingPath ? pending : providerReport) as never)
    await act(async () => { render(<OperationalDashboard role="provider" providerId="business-1" />) })

    expect(screen.getByText('Una bebida')).toBeTruthy()
    expect(mockedApi.mock.calls.map(([path]) => path).sort()).toEqual([pendingPath, providerPath].sort())
    const actions = screen.getByRole('complementary', { name: 'Pendiente ahora' })
    expect(within(actions).getByRole('link', { name: 'Ver consumos pendientes' }).getAttribute('href')).toBe('/prestador/consumos-referidos')
    expect(within(actions).getByRole('link', { name: /Comisiones a pagar/ }).getAttribute('href')).toBe('/prestador/consumos-referidos')
    expect(within(actions).getByRole('link', { name: /QR y PIN/ }).getAttribute('href')).toBe('/prestador/qr')
    expect(within(actions).getByText('4')).toBeTruthy()
    expect(screen.getByText('Sin beneficio identificado')).toBeTruthy()
    expect(screen.getByText(/\+4 visitas/)).toBeTruthy()
    expect(screen.queryByText(/%/)).toBeNull()
    expect(screen.getByRole('img', { name: 'Visitas confirmadas por origen' }).querySelector('pattern')).toBeTruthy()
    fireEvent.click(screen.getByText('Ver datos del gráfico en tabla'))
    const table = screen.getByRole('table', { name: 'Visitas confirmadas por origen por intervalo' })
    expect(within(table).getByRole('columnheader', { name: 'Directas' })).toBeTruthy()
    expect(within(table).getByRole('columnheader', { name: 'Referidas' })).toBeTruthy()
    expect(within(table).getByRole('rowheader', { name: /parcial/ })).toBeTruthy()
  })

  it('no confunde vínculos no disponibles con cero visitas ni oculta las acciones del colaborador', async () => {
    mockedApi.mockResolvedValue(collaboratorReport)
    render(<OperationalDashboard role="collaborator" unavailableBenefits={0} />)

    await screen.findByRole('img', { name: 'Visitas válidas atribuidas' })
    expect(screen.getByText('No disponible')).toBeTruthy()
    expect(screen.getByText('Comercio de la red')).toBeTruthy()
    expect(screen.getByText('Otros')).toBeTruthy()
    expect(screen.getByText(/\+100\s?%/)).toBeTruthy()
    expect(screen.getByRole('link', { name: /Revisar mi selección/ }).getAttribute('href')).toBe('/colaborador/recomendaciones')
    expect(screen.getByRole('link', { name: /Mostrar mi QR/ }).getAttribute('href')).toBe('/colaborador/qr')
    expect(screen.getByRole('link', { name: /Mis comisiones/ }).getAttribute('href')).toBe('/colaborador/comisiones')
    expect(mockedApi.mock.calls.map(([path]) => path)).toEqual([collaboratorPath])
  })

  it('pagina los comercios y vuelve a la primera página al cambiar de período', async () => {
    mockedApi.mockImplementation(async path => {
      const second = String(path).includes('page=2')
      return { ...collaboratorReport, businesses: {
        ...collaboratorReport.businesses, count: 26, page: second ? 2 : 1,
        results: [{ provider_id: second ? 'shop-two' : 'shop-one',
          provider_name: second ? 'Comercio en página dos' : 'Comercio de la red', visits: 2 }],
      } } as never
    })
    render(<OperationalDashboard role="collaborator" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Siguiente' }))
    await screen.findByText('Comercio en página dos')
    fireEvent.click(screen.getByRole('button', { name: '7 días' }))
    await screen.findByText('Comercio de la red')
    expect(mockedApi.mock.calls.map(([path]) => String(path).includes('page=2'))).toEqual([false, true, false])
  })

  it('mantiene el acceso operativo durante un error de historial y reintenta solo la consulta afectada', async () => {
    let historyTries = 0
    mockedApi.mockImplementation(async path => {
      if (path === pendingPath) return pending as never
      if (++historyTries === 1) throw new ApiError(503, 'Error de prueba')
      return providerReport as never
    })
    render(<OperationalDashboard role="provider" providerId="business-1" />)

    const retry = await screen.findByRole('button', { name: 'Reintentar informe' })
    expect(screen.getByRole('link', { name: /Comisiones a pagar/ })).toBeTruthy()
    retry.focus()
    fireEvent.click(retry)
    await screen.findByText('Una bebida')
    expect(document.activeElement).toBe(retry)
    expect(mockedApi.mock.calls.filter(([path]) => path === pendingPath)).toHaveLength(1)
  })

  it('mantiene el historial disponible durante un error de pendientes y reintenta solo los pendientes', async () => {
    let pendingTries = 0
    mockedApi.mockImplementation(async path => {
      if (path === providerPath) return providerReport as never
      if (++pendingTries === 1) throw new ApiError(503, 'Error de prueba')
      return pending as never
    })
    render(<OperationalDashboard role="provider" providerId="business-1" />)

    await screen.findByText('Una bebida')
    fireEvent.click(await screen.findByRole('button', { name: 'Reintentar pendientes' }))
    await screen.findByText('4')
    expect(mockedApi.mock.calls.filter(([path]) => path === providerPath)).toHaveLength(1)
  })

  it('aplica fechas inclusivas de Ushuaia y descarta una respuesta anterior sin mover el foco', async () => {
    const initial = deferred<typeof collaboratorReport>()
    const latest = deferred<typeof collaboratorReport>()
    mockedApi.mockImplementation(path => (path === collaboratorPath ? initial : latest).promise as never)
    render(<OperationalDashboard role="collaborator" unavailableBenefits={1} />)

    const filter = screen.getByRole('button', { name: '7 días' })
    filter.focus()
    fireEvent.click(filter)
    await waitFor(() => expect(mockedApi).toHaveBeenCalledWith(
      `${collaboratorPath}?from=2026-11-20&to=2026-11-26`,
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    ))
    const firstSignal = mockedApi.mock.calls.find(([path]) => path === collaboratorPath)?.[1]?.signal
    expect(firstSignal?.aborted).toBe(true)
    const updated = { ...collaboratorReport, period: { ...providerReport.period, from: '2026-11-20' }, businesses: { ...collaboratorReport.businesses, results: [{ provider_id: 'shop-two', provider_name: 'Comercio del período', visits: 2 }] } }
    await act(async () => { latest.resolve(updated); await latest.promise })
    await act(async () => { initial.resolve(collaboratorReport); await initial.promise })
    expect(screen.queryByText('Comercio de la red')).toBeNull()
    expect(screen.getByText('Comercio del período')).toBeTruthy()
    expect(document.activeElement).toBe(filter)
  })

  it('valida el rango personalizado y presenta un hoy sin visitas como actividad cero', async () => {
    mockedApi.mockResolvedValue({ ...collaboratorReport, valid_attributed_visits: 0, comparison: null, series: [{ ...collaboratorReport.series[0], referred_visits: 0 }], businesses: { ...collaboratorReport.businesses, count: 0, results: [] }, other_business_visits: 0 })
    render(<OperationalDashboard role="collaborator" />)

    await screen.findByText('Sin visitas en este período.')
    fireEvent.click(screen.getByRole('button', { name: 'Personalizado' }))
    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2025-11-25' } })
    fireEvent.change(screen.getByLabelText('Hasta'), { target: { value: '2026-11-26' } })
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar fechas' }))
    expect(screen.getByRole('alert').textContent).toMatch(/366 días/)
    expect(mockedApi).toHaveBeenCalledTimes(1)

    const apply = screen.getByRole('button', { name: 'Aplicar fechas' })
    apply.focus()
    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2026-11-26' } })
    fireEvent.click(apply)
    await screen.findByText('Sin visitas en este período.')
    expect(mockedApi).toHaveBeenLastCalledWith(`${collaboratorPath}?from=2026-11-26&to=2026-11-26`, expect.anything())
    expect(screen.getByText(/no hay días cerrados comparables/i)).toBeTruthy()
    expect(document.activeElement).toBe(apply)
  })

  it.each([[401, false], [403, true], [404, false]] as const)('retira datos, pendientes y enlaces privados al perder acceso (%s)', async (status, rejectPending) => {
    let accessLost = false
    const onDenied = vi.fn()
    mockedApi.mockImplementation(async path => {
      if (accessLost && (rejectPending ? path === pendingPath : path === providerPath)) throw new ApiError(status, 'Acceso perdido')
      return (path === pendingPath ? pending : providerReport) as never
    })
    await act(async () => { render(<OperationalDashboard role="provider" providerId="business-1" onDenied={onDenied} />) })
    expect(screen.getByText('Una bebida')).toBeTruthy()
    expect(screen.getByText('2 fichas pendientes')).toBeTruthy()
    accessLost = true
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: rejectPending ? 'Actualizar pendientes' : 'Actualizar informe' })) })
    await screen.findByText('Tu espacio no está disponible')
    expect(onDenied).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('Una bebida')).toBeNull()
    expect(screen.queryByRole('link', { name: /Comisiones a pagar/ })).toBeNull()
  })

  it('descarta datos que resuelven después de un cambio de sesión', async () => {
    const response = deferred<typeof collaboratorReport>()
    mockedApi.mockReturnValue(response.promise)
    render(<OperationalDashboard role="collaborator" />)
    vi.mocked(currentSessionVersion).mockReturnValue(2)
    await act(async () => { response.resolve(collaboratorReport); await response.promise })
    expect(screen.queryByText('Comercio de la red')).toBeNull()
  })
})
