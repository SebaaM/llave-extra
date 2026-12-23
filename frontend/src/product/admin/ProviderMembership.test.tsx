import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { invalidatePrivateState, setAccessToken } from '../api'
import { OwnEnrollment } from './ProviderMembershipPlans'
import { ProviderMembershipDetail } from './ProviderMembershipDetail'

const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } })
const enrollment = { provider_name: 'Comercio de prueba', version: 'enrollment-v1', enforced: false, eligible: true,
  accepted: false, current: null, next_expires_on: null, renewal_starts_on: null, periods: [], terms: { id: 'terms-1', version: 'v1', text: 'Condición sintética.', published_at: '2026-12-17' } }

beforeEach(() => { invalidatePrivateState(); setAccessToken('test-owner') })
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it('el prestador ve las condiciones exactas y elige expresamente aceptarlas', async () => {
  let accepted = false
  const requests: unknown[] = []
  vi.stubGlobal('fetch', vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method === 'POST') {
      requests.push(JSON.parse(String(init.body)))
      accepted = true
      return json({ terms_id: 'terms-1', accepted_at: '2026-12-17' })
    }
    return json({ ...enrollment, accepted })
  }))
  render(<OwnEnrollment providerId="provider-1" />)
  expect(await screen.findByText('Condición sintética.')).toBeTruthy()
  const button = screen.getByRole('button', { name: 'Aceptar condiciones' }) as HTMLButtonElement
  expect(button.disabled).toBe(true)
  fireEvent.click(screen.getByRole('checkbox', { name: 'Acepto expresamente estas condiciones.' }))
  expect(button.disabled).toBe(false)
  fireEvent.click(button)
  await screen.findByText('Condiciones aceptadas.')
  expect(requests).toEqual([{ terms_id: 'terms-1', accepted: true }])
})

it('conserva la clave y el cuerpo de un cobro manual cuando se pierde la respuesta', async () => {
  const requests: { body: unknown; key: string | null }[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method === 'POST') {
      requests.push({ body: JSON.parse(String(init.body)), key: new Headers(init.headers).get('Idempotency-Key') })
      if (requests.length === 1) throw new Error('Respuesta perdida')
      return json({})
    }
    if (String(input).includes('network-plans')) return json({ results: [{ id: 'plan-1', name: 'Mensual', price: '100.00', months: 1, active: true, version: 'plan-v1' }] })
    return json(enrollment)
  }))
  const view = render(<ProviderMembershipDetail providerId="provider-1" />)
  await screen.findByRole('heading', { name: 'Comercio de prueba' })
  fireEvent.change(screen.getByLabelText('Inicio contratado'), { target: { value: '2026-12-17' } })
  fireEvent.change(screen.getByLabelText('Fecha de cobro'), { target: { value: '2026-12-17' } })
  fireEvent.change(screen.getByLabelText('Referencia de cobro'), { target: { value: 'referencia-sintetica' } })
  fireEvent.click(screen.getByRole('button', { name: 'Registrar cobro' }))
  await screen.findByRole('alert')
  view.unmount()
  render(<ProviderMembershipDetail providerId="provider-1" />)
  fireEvent.click(await screen.findByRole('button', { name: 'Reintentar el mismo envío' }))
  await waitFor(() => expect(requests).toHaveLength(2))
  expect(requests[0]).toEqual(requests[1])
  expect(requests[0].key).toBeTruthy()
})

it('recupera la aceptación incierta al reabrir la ficha y reenvía la misma clave', async () => {
  const requests: { body: unknown; key: string | null }[] = []
  vi.stubGlobal('fetch', vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method === 'POST') {
      requests.push({ body: JSON.parse(String(init.body)), key: new Headers(init.headers).get('Idempotency-Key') })
      if (requests.length === 1) throw new Error('Respuesta perdida')
      return json({ terms_id: 'terms-1', accepted_at: '2026-12-17' })
    }
    return json({ ...enrollment, accepted: requests.length > 1 })
  }))
  const view = render(<OwnEnrollment providerId="provider-1" />)
  fireEvent.click(await screen.findByRole('checkbox'))
  fireEvent.click(screen.getByRole('button', { name: 'Aceptar condiciones' }))
  await screen.findByRole('alert')
  expect(screen.queryByRole('checkbox')).toBeNull()
  view.unmount()
  render(<OwnEnrollment providerId="provider-1" />)
  fireEvent.click(await screen.findByRole('button', { name: 'Reintentar la misma aceptación' }))
  await screen.findByText('Condiciones aceptadas.')
  expect(requests).toHaveLength(2)
  expect(requests[1]).toEqual(requests[0])
})

it('recarga la versión tras un 409 y exige un consentimiento nuevo', async () => {
  const requests: { body: unknown; key: string | null }[] = []
  vi.stubGlobal('fetch', vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method === 'POST') {
      requests.push({ body: JSON.parse(String(init.body)), key: new Headers(init.headers).get('Idempotency-Key') })
      if (requests.length === 1) return new Response(JSON.stringify({ detail: 'Condiciones cambiadas' }), { status: 409, headers: { 'Content-Type': 'application/json' } })
      return json({ terms_id: 'terms-2', accepted_at: '2026-12-17' })
    }
    return json(requests.length ? { ...enrollment, accepted: requests.length > 1, terms: { ...enrollment.terms, id: 'terms-2', version: 'v2', text: 'Nueva condición.' } } : enrollment)
  }))
  render(<OwnEnrollment providerId="provider-1" />)
  fireEvent.click(await screen.findByRole('checkbox'))
  fireEvent.click(screen.getByRole('button', { name: 'Aceptar condiciones' }))
  await screen.findByText('Nueva condición.')
  expect((screen.getByRole('checkbox') as HTMLInputElement).checked).toBe(false)
  expect((screen.getByRole('button', { name: 'Aceptar condiciones' }) as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(screen.getByRole('checkbox'))
  fireEvent.click(screen.getByRole('button', { name: 'Aceptar condiciones' }))
  await screen.findByText('Condiciones aceptadas.')
  expect(requests[1].key).not.toBe(requests[0].key)
  expect(requests[1].body).toEqual({ terms_id: 'terms-2', accepted: true })
})

it('muestra vencimiento y fecha efectiva de una renovación anticipada', async () => {
  const requests: Record<string, string>[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method === 'POST') {
      requests.push(JSON.parse(String(init.body)))
      return json({})
    }
    if (String(input).includes('network-plans')) return json({ results: [{ id: 'plan-1', name: 'Mensual', price: '100.00', months: 1, active: true, version: 'plan-v1' }] })
    return json({ ...enrollment, next_expires_on: '2027-01-17', renewal_starts_on: '2027-02-17' })
  }))
  render(<ProviderMembershipDetail providerId="provider-1" />)
  expect(await screen.findByText(/Modo preparación: todavía no se exige adhesión/)).toBeTruthy()
  expect(screen.getByText(/Próximo vencimiento: 2027-01-17/)).toBeTruthy()
  const start = screen.getByLabelText('Inicio efectivo de la renovación') as HTMLInputElement
  expect(start.readOnly).toBe(true)
  expect(start.value).toBe('2027-02-17')
  fireEvent.change(screen.getByLabelText('Fecha de cobro'), { target: { value: '2026-12-17' } })
  fireEvent.change(screen.getByLabelText('Referencia de cobro'), { target: { value: 'renovacion-sintetica' } })
  fireEvent.click(screen.getByRole('button', { name: 'Registrar cobro' }))
  await waitFor(() => expect(requests[0]?.starts_on).toBe('2027-02-17'))
})
