import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CollaboratorCommissions } from './CollaboratorCommissions'
import { api } from '../api'

vi.mock('../api', async importOriginal => ({ ...await importOriginal<typeof import('../api')>(), api: vi.fn() }))

afterEach(() => { cleanup(); vi.clearAllMocks() })

const record = {
  id: 'one', created_at: '2026-11-10T12:00:00Z', provider_name: 'Café Austral', benefit_title: 'Desayuno local',
  state: 'TO_PAY', rate: '7.00', approved_amount: '70.00', payment_reported: true,
}

describe('historial de comisiones del Colaborador', () => {
  it('muestra el total pendiente y el estado real de pago informado', async () => {
    vi.mocked(api).mockResolvedValue({ count: 1, next: null, previous: null, pending_total: '70.00', results: [record] })
    render(<CollaboratorCommissions />)
    expect(await screen.findByText('Desayuno local')).toBeTruthy()
    expect(within(screen.getByRole('article')).getByText('Pendiente de pago')).toBeTruthy()
    expect(screen.getByText('Informado, pendiente de conciliación')).toBeTruthy()
    expect(screen.getAllByText(/70,00/)).toHaveLength(2)
  })

  it('permite reintentar cuando falla la lectura', async () => {
    vi.mocked(api).mockRejectedValueOnce(new Error('No se pudo cargar')).mockResolvedValueOnce({
      count: 0, next: null, previous: null, pending_total: '0.00', results: [],
    })
    render(<CollaboratorCommissions />)
    expect(await screen.findByRole('alert')).toBeTruthy()
    screen.getByRole('button', { name: 'Volver a intentar' }).click()
    await waitFor(() => expect(screen.getByText('No hay consumos referidos en tu historial.')).toBeTruthy())
  })
})

it('confirma solo el informe de pago vigente con versión y clave', async () => {
  const paid = { ...record, can_confirm_receipt: true, payment_status: 'PAID_PENDING_RECEIPT', version: 'v1', payment_id: '7' }
  vi.mocked(api).mockImplementation(async path => path.includes('confirm-receipt')
    ? { id: record.id, state: 'TO_PAY' }
    : { count: 1, next: null, previous: null, pending_total: '70.00', results: [paid] })
  render(<CollaboratorCommissions />)
  await screen.findByText('Desayuno local')
  expect(within(screen.getByRole('article')).getByText('Pagada · pendiente de confirmación')).toBeTruthy()
  screen.getByRole('button', { name: 'Confirmar recepción de transferencia' }).click()
  await waitFor(() => expect(api).toHaveBeenCalledWith('/api/v1/collaborator/commissions/one/actions/confirm-receipt/', {
    method: 'POST', body: { version: 'v1', payment_id: '7' }, idempotencyKey: expect.any(String),
  }))
})

it('muestra anulación y evidencia vigente de transferencia como hechos independientes', async () => {
  const paid = { ...record, state: 'ANNULLED', rate_fixed_at_origin: true, contact_open: false,
    first_contact_channel: 'EMAIL', outcome: 'CONSUMED', service_end_at: '2026-11-10T12:00:00Z',
    deadline_choice: 'AFTER_48H', deadline_days: 2, payment_status: 'RECEIPT_CONFIRMED',
    payment: { date: '2026-11-12', transferred_at: '2026-11-12T15:00:00Z', reference: 'REF-VIGENTE', amount: '70.00' } }
  vi.mocked(api).mockResolvedValue({ count: 1, next: null, previous: null, pending_total: '0.00', results: [paid] })
  render(<CollaboratorCommissions />)
  await screen.findByText('Desayuno local')
  const article = within(screen.getByRole('article'))
  for (const text of ['Anulada', 'Recepción confirmada', 'Se concretó', 'Cerrado · Correo electrónico', '48 horas', 'REF-VIGENTE']) {
    expect(article.getByText(text)).toBeTruthy()
  }
})
