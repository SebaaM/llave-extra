import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { HowItWorks } from './HowItWorks'
import { TripSummary } from './journey/TripSummary'

afterEach(() => { cleanup(); vi.restoreAllMocks() })
describe('recorrido del Cliente', () => {
  it.each([
    ['home', 'En tu recorrido'],
    ['catalog', 'Cómo funciona'],
  ] as const)('muestra los tres pasos completos desde el inicio en %s', (variant, regionName) => {
    render(<HowItWorks variant={variant} />)

    const journey = screen.getByRole('region', { name: regionName })
    expect(journey.id).toBe('como-funciona')
    const list = within(journey).getByRole('list', { name: 'Pasos de tu recorrido' })
    expect(list.tagName).toBe('OL')
    const steps = within(list).getAllByRole('listitem')
    expect(steps.map(step => within(step).getByRole('heading').textContent)).toEqual([
      'Explorá beneficios',
      'Visitá y validá',
      'Sumá créditos',
    ])
    expect(within(steps[0]).getByText(/sin crear una cuenta/)).toBeTruthy()
    expect(within(steps[0]).getByText(/QR de recomendaciones es opcional.*después de iniciar sesión.*no valida una visita/i)).toBeTruthy()
    expect(within(steps[1]).getByText(/QR y el PIN del negocio.*cuenta con email verificado/)).toBeTruthy()
    expect(within(steps[1]).getByText(/no necesitás una recomendación/i)).toBeTruthy()
    expect(within(steps[2]).getByText(/Cada negocio suma una visita a tu progreso y acredita créditos una sola vez/)).toBeTruthy()
    expect(within(steps[2]).getByText(/el canje aún no está habilitado/)).toBeTruthy()
    const shopLink = within(journey).getByRole('link', { name: 'Conocer la tienda' })
    expect(shopLink.getAttribute('href')).toBe('/tienda')
    expect(within(journey).getAllByRole('link')).toEqual([shopLink])
    expect(within(journey).queryByRole('button')).toBeNull()
  })
})

describe('resumen de Mi viaje', () => {
  it.each([[null, null], [{ balance: 83, redemptions_frozen: false }, null], [null, { total: 3, target: 5, completed: false }]])('omite cifras incompletas sin inventar cero (%j)', (wallet, progress) => {
    const fetcher = vi.fn()
    vi.stubGlobal('fetch', fetcher)
    render(<TripSummary wallet={wallet} progress={progress} />)
    expect(screen.queryByRole('definition')).toBeNull()
    expect(screen.queryByText('0')).toBeNull()
    expect(screen.getByRole('link', { name: 'Entrar a Mi viaje →' })).toBeTruthy()
    expect(fetcher).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })
  it('muestra los valores recibidos, meta cumplida y canjes en revisión', () => {
    render(<TripSummary wallet={{ balance: 83, redemptions_frozen: true }} progress={{ total: 3, target: 2, completed: true }} />)
    expect(screen.getAllByRole('definition').map(item => item.textContent)).toEqual(['3', '2', '83'])
    expect(screen.getByText('Alcanzaste tu meta actual.')).toBeTruthy()
    expect(screen.getByText('Los canjes están en revisión.')).toBeTruthy()
  })
})
