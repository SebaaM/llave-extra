import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useEffect, useState } from 'react'
import { ApiError, api, invalidatePrivateState } from '../api'
import type { Commission } from '../commission-data'
import { ReferredConsumptions } from '../workspace/ReferredConsumptions'
import { Commissions } from './Commissions'
import { BenefitCommissionRate } from '../workspace/BenefitCommissionRate'

vi.mock('../api', async importOriginal => ({
  ...await importOriginal<typeof import('../api')>(),
  api: vi.fn(),
}))
const mockApi = vi.mocked(api)

const row: Commission = {
  id: 'f9ac8701-00df-4898-b11d-09d562397f68', created_at: '2026-11-10T13:00:00Z',
  tourist_name: 'Ana Cliente', provider_id: 'negocio', provider_name: 'Comercio Sur',
  collaborator_id: 'colaborador', collaborator_name: 'Luz Colaboradora', benefit_title: 'Café con descuento',
  state: 'AWAITING_PROVIDER', next_step: 'Esperar declaración del Prestador', version: 'versión-1',
  declaration: null, approval: null, payment_approvals: [], payment: null, incident: false, current_rate: '5.00',
  events: [{ kind: 'validated', label: 'Validación por QR y PIN', created_at: '2026-11-10T13:00:00Z', actor: 'Ana Cliente', reason: null }],
  actions: ['declare'],
}
const adminList = '/api/v1/admin/commissions/'
const providerList = '/api/v1/provider/commissions/'
const page = { count: 2, next: '?page=2', previous: null, results: [row] }
const urls = '/gestion/comisiones'
const summary = { unreported: { count: 3, amount: '140.25' }, reported: { count: 1, amount: '500.00' }, incidents: 1 }

function CommissionRouter() {
  const [url, setUrl] = useState(() => new URL(window.location.href))
  useEffect(() => {
    function navigate(event: Event) {
      window.history.pushState({}, '', (event as CustomEvent<string>).detail)
      setUrl(new URL(window.location.href))
    }
    window.addEventListener('llave:navigate', navigate)
    return () => window.removeEventListener('llave:navigate', navigate)
  }, [])
  const [, , id, tab] = url.pathname.split('/').filter(Boolean)
  return <><h1 id="admin-list-title" tabIndex={-1}>Comisiones</h1><Commissions section="commissions" search={url.search} id={id} tab={tab} /></>
}

function renderCommissions(path = urls) {
  window.history.replaceState({}, '', path)
  return render(<CommissionRouter />)
}

function lookups(path: string) {
  if (path.startsWith(`${adminList}summary/`)) return summary
  if (path.startsWith('/api/v1/admin/providers/?')) return { results: [{ id: 'negocio', name: 'Comercio Sur' }] }
  if (path === '/api/v1/admin/providers/negocio/') return { id: 'negocio', name: 'Comercio Sur' }
  if (path.startsWith('/api/v1/admin/collaborators/?')) return { results: [{ id: 'colaborador', user_email: 'luz@example.test' }] }
  if (path === '/api/v1/admin/collaborators/colaborador/') return { id: 'colaborador', user_email: 'luz@example.test' }
  throw new Error(`Ruta inesperada: ${path}`)
}

afterEach(() => {
  cleanup()
  invalidatePrivateState()
  mockApi.mockReset()
  window.history.replaceState({}, '', '/')
})

describe('Comisiones', () => {
  it('abre Historial con teclado y conserva los filtros al volver y paginar', async () => {
    mockApi.mockImplementation(async path => {
      if (path.startsWith(`${adminList}?`)) return page
      if (path === `${adminList}${row.id}/`) return {
        ...row,
        events: [...row.events,
          { id: '41', kind: 'approved', label: 'Comisión aprobada', created_at: '2026-11-10T14:00:00Z', actor: 'Administración', base_amount: '800.00', rate: '25.00', amount: '200.00' },
          { id: '43', basis_id: '41', kind: 'reported', label: 'Transferencia informada', created_at: '2026-11-10T15:00:00Z', actor: 'Prestador', reference: 'REF-9', date: '2026-11-10', amount: '200.00' },
          { id: '44', kind: 'reconciled', label: 'Pago confirmado', created_at: '2026-11-10T16:00:00Z', actor: 'Administración', receipt_checked: true, receipt_confirmed: true },
        ],
      }
      return lookups(path)
    })
    const user = userEvent.setup()
    renderCommissions()

    const firstRow = (await screen.findByRole('link', { name: 'Café con descuento' })).closest('li') as HTMLLIElement
    expect(screen.getByRole('link', { name: 'Por atender' }).getAttribute('aria-current')).toBe('page')
    expect(within(firstRow).getByText('Falta verificación del Prestador')).toBeTruthy()
    expect(within(firstRow).getByText('Esperar declaración del Prestador')).toBeTruthy()
    expect(screen.queryByText('Validación por QR y PIN')).toBeNull()

    fireEvent.change(screen.getByLabelText('Buscar'), { target: { value: 'Comercio Sur' } })
    await user.selectOptions(screen.getByLabelText('Estado'), 'TO_PAY')
    await user.click(screen.getByText('Filtrar por Prestador o Colaborador'))
    await user.selectOptions(screen.getByLabelText('Prestador', { selector: 'select' }), await screen.findByRole('option', { name: /Comercio Sur/ }))
    await user.selectOptions(screen.getByLabelText('Colaborador', { selector: 'select' }), await screen.findByRole('option', { name: 'luz@example.test' }))
    await user.click(screen.getByRole('button', { name: 'Filtrar' }))
    const filtered = 'queue=all&state=TO_PAY&search=Comercio+Sur&provider=negocio&collaborator=colaborador'
    await waitFor(() => expect(mockApi).toHaveBeenCalledWith(`${adminList}?${filtered}&page=1`, expect.any(Object)))
    await user.click(await screen.findByRole('button', { name: 'Siguiente' }))
    await waitFor(() => expect(mockApi).toHaveBeenCalledWith(`${adminList}?${filtered}&page=2`, expect.any(Object)))
    const entry = await screen.findByRole('link', { name: 'Café con descuento' })
    entry.focus()
    await user.keyboard('{Enter}')
    expect(screen.queryByText('Validación por QR y PIN')).toBeNull()
    const history = await screen.findByRole('link', { name: 'Historial' })
    history.focus()
    await user.keyboard('{Enter}')
    expect(await screen.findByText('Validación por QR y PIN')).toBeTruthy()
    expect(screen.getByText('Porcentaje 25.00 %')).toBeTruthy()
    expect(screen.getByText('Referencia REF-9')).toBeTruthy()
    expect(screen.getByText(/Aprobación del/)).toBeTruthy()
    expect(screen.getByText('Comprobante cotejado')).toBeTruthy()
    expect(screen.getByText('Recepción confirmada')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Declarar consumo' })).toBeNull()
    expect(window.location.pathname).toBe(`${urls}/${row.id}/historial`)
    await user.click(screen.getByRole('link', { name: 'Volver a la bandeja' }))
    const returned = await screen.findByRole('link', { name: 'Café con descuento' })
    expect(document.activeElement).toBe(returned)
    expect(window.location.search).toBe(`?${filtered}&page=2`)
  }, 12000)

  it('calcula los importes por partes y lleva cada barra a los resultados correspondientes', async () => {
    mockApi.mockImplementation(async path => path.startsWith(`${adminList}?`) ? page : lookups(path))
    const user = userEvent.setup()
    renderCommissions(`${urls}?queue=action&provider=negocio&search=Caf%C3%A9&page=2`)
    const unreported = await screen.findByRole('link', { name: /Sin transferencia informada/ })
    expect(unreported.textContent).toMatch(/140,25.*3 fichas/)
    expect(screen.getByRole('link', { name: /Con transferencia informada/ }).textContent).toMatch(/500,00.*1 ficha/)
    expect(mockApi).toHaveBeenCalledWith(`${adminList}summary/?provider=negocio`, expect.any(Object))
    await user.click(unreported)
    expect(window.location.search).toBe('?provider=negocio&queue=all&stage=unreported')
    expect(await screen.findByRole('heading', { name: 'Sin transferencia informada' })).toBeTruthy()
    await waitFor(() => expect(mockApi).toHaveBeenCalledWith(`${adminList}?queue=all&stage=unreported&provider=negocio&page=1`, expect.any(Object)))
  })

  it('abre la gestión de una incidencia en su bloque y destaca importes discrepantes', async () => {
    const detail = {
      ...row, state: 'TO_PAY', incident: true, next_step: 'Resolver incidencia', actions: ['close-incident'],
      approval: { base_amount: '9000.00', rate: '5.00', amount: '450.00', created_at: row.created_at },
      payment: { approval_id: '41', date: '2026-11-10', reference: 'REF-1', amount: '400.00', created_at: row.created_at },
    }
    mockApi.mockImplementation(async url => {
      if (url.startsWith(`${adminList}?`)) return { ...page, results: [detail] }
      if (url === `${adminList}${row.id}/`) return detail
      return lookups(url)
    })
    const user = userEvent.setup()
    renderCommissions()
    await user.click(await screen.findByRole('link', { name: 'Revisar incidencia: Café con descuento' }))
    expect(await screen.findByText(/El importe informado difiere/)).toBeTruthy()
    const actions = screen.getByRole('group', { name: 'Acciones de la comisión' })
    const close = await within(actions).findByRole('button', { name: 'Cerrar incidencia' })
    expect(close.closest('details')?.open).toBe(true)
    expect(screen.queryByRole('region', { name: 'Acción principal' })).toBeNull()
  })

  it('mantiene ruta, cuerpo y clave del intento incierto al declarar como Prestador', async () => {
    const path = `${providerList}${row.id}/actions/declare/`
    let attempts = 0
    mockApi.mockImplementation(async url => {
      if (url.startsWith(`${providerList}?`)) return page
      if (url === `${providerList}${row.id}/`) return { ...row, events: [], actions: ['approve', 'declare', 'bank-details'], bank_configured: true }
      if (url === path) {
        if (++attempts === 1) throw new TypeError('Network failure')
        return { id: row.id, state: 'NO_COMMISSION' }
      }
      throw new Error(`Ruta inesperada: ${url}`)
    })
    const user = userEvent.setup()
    render(<ReferredConsumptions />)
    await user.click(await screen.findByRole('button', { name: /Café con descuento/ }))
    expect(screen.queryByText('Ana Cliente')).toBeNull()
    expect(screen.queryByText('Datos bancarios del Colaborador')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Aprobar comisión' })).toBeNull()
    await user.selectOptions(await screen.findByLabelText('Resultado del consumo'), 'NOT_CONSUMED')
    await user.click(screen.getByRole('button', { name: 'Declarar consumo' }))
    const retry = await screen.findByRole('button', { name: 'Reintentar el envío' })
    expect((screen.getByRole('button', { name: 'Declarar consumo' }) as HTMLButtonElement).closest('fieldset')?.disabled).toBe(true)
    await user.click(retry)
    expect(await screen.findByText('Cambios guardados.')).toBeTruthy()
    const calls = mockApi.mock.calls.filter(([url]) => url === path)
    expect(calls).toHaveLength(2)
    expect(calls[0]).toEqual([path, { method: 'POST', body: { version: row.version, outcome: 'NOT_CONSUMED', amount: null }, idempotencyKey: expect.any(String) }])
    expect(calls[1]).toEqual(calls[0])
  })

  it.each([true, false])('conserva el contexto al confirmar un pago con coincidencia restante %s', async remains => {
    const path = `${adminList}${row.id}/actions/reconcile/`
    const nextStep = 'Verificar pago informado'
    const detail = { ...row, state: 'TO_PAY', next_step: nextStep, actions: ['reconcile', 'reject-report', 'open-incident'] }
    let confirmed = false
    mockApi.mockImplementation(async url => {
      if (url === `${adminList}?queue=all&state=TO_PAY&page=2`) return confirmed && !remains
        ? { count: 0, next: null, previous: null, results: [] }
        : { ...page, results: [detail] }
      if (url === `${adminList}${row.id}/`) return confirmed ? { ...detail, state: 'COMPLETED', actions: [], version: 'versión-2' } : detail
      if (url === path) {
        confirmed = true
        return { id: row.id, state: 'COMPLETED' }
      }
      return lookups(url)
    })
    const user = userEvent.setup()
    renderCommissions(`${urls}?state=TO_PAY&page=2`)
    expect((screen.getByLabelText('Estado') as HTMLSelectElement).value).toBe('TO_PAY')
    const action = await screen.findByRole('link', { name: /Confirmar pago: Café con descuento/ })
    action.focus()
    await user.keyboard('{Enter}')

    const primary = await screen.findByRole('region', { name: 'Acción principal' })
    expect(screen.getByText('Correcciones, rechazos e incidencias').closest('details')?.open).toBe(false)
    await user.click(within(primary).getByLabelText('Cotejé el comprobante externo.'))
    await user.click(within(primary).getByLabelText('Confirmé la recepción con el Colaborador.'))
    await user.click(within(primary).getByRole('button', { name: 'Confirmar pago' }))
    expect(await screen.findByText('Cambios guardados.')).toBeTruthy()
    expect(mockApi).toHaveBeenCalledWith(path, {
      method: 'POST', idempotencyKey: expect.any(String),
      body: { version: row.version, receipt_checked: true, receipt_confirmed: true },
    })
    await user.click(screen.getByRole('link', { name: 'Volver a la bandeja' }))
    if (!remains) {
      await screen.findByText('0 fichas')
      expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Comisiones' }))
      expect(screen.queryByRole('link', { name: /Café con descuento/ })).toBeNull()
      expect((screen.getByLabelText('Estado') as HTMLSelectElement).value).toBe('TO_PAY')
      return
    }
    const returned = await screen.findByRole('link', { name: 'Café con descuento' })
    expect(document.activeElement).toBe(returned)
    expect(await screen.findByText('Página 2')).toBeTruthy()
  })


  it.each([
    { state: 'TO_PAY', candidates: [], selection: null, amount: '350.00' },
    { state: 'ANNULLED', candidates: ['41'], selection: null, amount: '200.00' },
    { state: 'ANNULLED', candidates: ['41', '42'], selection: '41', amount: '200.00' },
  ] as const)('informa la transferencia en $state con candidatos $candidates', async ({ state, candidates, selection, amount }) => {
    const approval = { base_amount: '7000.00', rate: '5.00', amount: '350.00', created_at: '2026-11-09T12:00:00Z' }
    const detail = {
      ...row, state, approval, actions: ['report-payment'],
      payment: selection ? { approval_id: '40', date: '2026-11-07', reference: 'ANTERIOR-40', amount: '100.00', created_at: '2026-11-07T12:00:00Z' } : null,
      payment_approvals: candidates.map((id, index) => index ? { ...approval, id } : { ...approval, id, amount: '200.00', created_at: '2026-11-08T12:00:00Z' }),
    }
    const paymentPath = `${providerList}${row.id}/actions/report-payment/`
    mockApi.mockImplementation(async path => {
      if (path.startsWith(`${providerList}?`)) return { ...page, results: [detail] }
      if (path === `${providerList}${row.id}/`) return detail
      if (path === paymentPath) return { id: row.id, state }
      throw new Error(`Ruta inesperada: ${path}`)
    })
    const user = userEvent.setup()
    render(<ReferredConsumptions />)
    await user.click(await screen.findByRole('button', { name: /Café con descuento/ }))
    const date = await screen.findByLabelText('Fecha de transferencia')
    const amountInput = screen.getByLabelText('Importe transferido (ARS)') as HTMLInputElement
    const approvalInput = screen.queryByLabelText('Aprobación de la transferencia') as HTMLSelectElement | null
    fireEvent.change(date, { target: { value: '2026-11-09' } })
    await user.type(screen.getByLabelText('Referencia de transferencia'), 'COMPROBANTE-123')
    if (selection && approvalInput) {
      expect(approvalInput.required).toBe(true)
      expect(within(approvalInput).getByRole('option', { name: /200,00/ })).toBeTruthy()
      expect(within(approvalInput).getByRole('option', { name: /350,00/ })).toBeTruthy()
      await user.type(amountInput, amount)
      await user.click(screen.getByRole('button', { name: 'Informar transferencia' }))
      expect(mockApi.mock.calls.some(([path]) => path === paymentPath)).toBe(false)
      await user.selectOptions(approvalInput, selection)
    } else {
      expect(selection).toBeNull()
      expect(approvalInput).toBeNull()
      expect(amountInput.value).toBe(amount)
    }
    await user.click(screen.getByRole('button', { name: 'Informar transferencia' }))
    await waitFor(() => expect(mockApi).toHaveBeenCalledWith(paymentPath, {
      method: 'POST', idempotencyKey: expect.any(String),
      body: { version: row.version, date: '2026-11-09', reference: 'COMPROBANTE-123', amount: amountInput.value, ...(selection ? { approval_id: selection } : {}) },
    }))
  })

  it('revela los datos bancarios al pedirlos y los borra al cerrar la ficha', async () => {
    const detail = { ...row, state: 'TO_PAY', bank_configured: true, bank_changed: true, actions: ['bank-details'] }
    const revealPath = `${adminList}${row.id}/bank-details/`
    mockApi.mockImplementation(async path => {
      if (path.startsWith(`${adminList}?`)) return { ...page, results: [detail] }
      if (path === `${adminList}${row.id}/`) return detail
      if (path === revealPath) return { cbu: '0000000000000000000001', alias: 'cuenta.alias' }
      return lookups(path)
    })
    const user = userEvent.setup()
    renderCommissions(`${urls}/${row.id}`)
    expect(await screen.findByText('Los datos bancarios cambiaron después de la aprobación.')).toBeTruthy()
    expect(mockApi.mock.calls.some(([path]) => path === revealPath)).toBe(false)
    await user.selectOptions(screen.getByLabelText('Motivo de consulta'), 'verify')
    await user.click(screen.getByRole('button', { name: 'Revelar datos bancarios' }))
    expect(await screen.findByText('0000000000000000000001')).toBeTruthy()
    expect(mockApi).toHaveBeenCalledWith(revealPath, { method: 'POST', body: { reason: 'verify' }, signal: expect.any(AbortSignal) })
    await user.click(screen.getByRole('link', { name: 'Volver a la bandeja' }))
    expect(screen.queryByText('0000000000000000000001')).toBeNull()
    await user.click(await screen.findByRole('link', { name: 'Café con descuento' }))
    expect(await screen.findByRole('button', { name: 'Revelar datos bancarios' })).toBeTruthy()
    expect(screen.queryByText('cuenta.alias')).toBeNull()
  })


  it('descarta una revelación bancaria que llega después de cambiar de sesión', async () => {
    const detail = { ...row, state: 'TO_PAY', bank_configured: true, actions: ['bank-details'] }
    const revealPath = `${adminList}${row.id}/bank-details/`
    let release: (details: { cbu: string; alias: string }) => void = () => {}
    const delayedBank = new Promise<{ cbu: string; alias: string }>(resolve => { release = resolve })
    mockApi.mockImplementation(async path => {
      if (path.startsWith(`${adminList}?`)) return { ...page, results: [detail] }
      if (path === `${adminList}${row.id}/`) return detail
      if (path === revealPath) return delayedBank
      return lookups(path)
    })
    const user = userEvent.setup()
    renderCommissions(`${urls}/${row.id}`)
    await screen.findByRole('button', { name: 'Revelar datos bancarios' })
    await user.selectOptions(await screen.findByLabelText('Motivo de consulta'), 'verify')
    await user.click(screen.getByRole('button', { name: 'Revelar datos bancarios' }))
    await screen.findByRole('button', { name: 'Cancelar consulta' })

    await act(async () => {
      invalidatePrivateState()
      release({ cbu: '0000000000000000000001', alias: 'cuenta.alias' })
    })
    expect(screen.queryByText('0000000000000000000001')).toBeNull()
    expect(screen.queryByText('cuenta.alias')).toBeNull()
  })

  it('muestra un error por campo y exige recargar la versión tras un conflicto', async () => {
    const rulesPath = '/api/v1/admin/commission-rules/'
    const globalPath = `${rulesPath}global/`
    let requests = 0
    let commands = 0
    mockApi.mockImplementation(async path => {
      if (path === rulesPath) return { global: { rate: '5.00', version: `v${++requests}`, provider_id: null, provider_name: null }, providers: [] }
      if (path === globalPath) {
        if (++commands === 1) throw new ApiError(400, 'Inválido', { rate: ['Verificá el porcentaje.'] })
        if (commands === 2) throw new ApiError(409, 'Cambió')
        return {}
      }
      throw new Error(`Ruta inesperada: ${path}`)
    })
    render(<Commissions section="commission-rules" />)
    const save = await screen.findByRole('button', { name: 'Guardar regla global' })
    fireEvent.click(save)
    expect(await screen.findByText('Verificá el porcentaje.')).toBeTruthy()
    expect(screen.getByLabelText('Porcentaje global').getAttribute('aria-invalid')).toBe('true')
    fireEvent.click(save)
    fireEvent.click(await screen.findByRole('button', { name: 'Actualizar datos' }))
    const input = await screen.findByLabelText('Porcentaje global')
    fireEvent.change(input, { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar regla global' }))
    expect(await screen.findByText('Cambios guardados.')).toBeTruthy()
    const last = mockApi.mock.calls.filter(([path]) => path === globalPath).at(-1)?.[1]
    expect(last).toMatchObject({ method: 'PUT', body: { version: 'v2', rate: null } })
  })
})


it('administra la elegibilidad comercial y conserva el porcentaje en un comando versionado', async () => {
  const path = 'commission-rules/benefits/benefit-1/'
  const initial = { commissionable: false, rate: null, version: null, global_rate: '5.00' }
  mockApi.mockImplementation(async (_path, options) => options?.method === 'PATCH'
    ? { commissionable: true, rate: 7, version: 'saved', global_rate: '5.00' }
    : initial)
  render(<BenefitCommissionRate admin title="Oferta" path={path} onDenied={vi.fn()} />)
  fireEvent.click(await screen.findByRole('checkbox', { name: 'Beneficio comisionable' }))
  fireEvent.change(screen.getByRole('combobox', { name: 'Porcentaje de comisión' }), { target: { value: '7' } })
  fireEvent.click(screen.getByRole('button', { name: 'Guardar política' }))
  await screen.findByText('Cambios guardados.')
  expect(mockApi).toHaveBeenCalledWith(`/api/v1/admin/${path}`, expect.objectContaining({
    method: 'PATCH', body: { commissionable: true, rate: '7', version: null }, idempotencyKey: expect.any(String),
  }))
})

it('declara la hora de Ushuaia y el plazo comercial con versión de política', async () => {
  const path = providerList + row.id + '/actions/declare/'
  const detail = { ...row, origin: 'CONTACT', maximum_due_days: 5, payment_policy_version: 'policy-1' }
  mockApi.mockImplementation(async url => {
    if (url === path) return { id: row.id, state: 'TO_PAY' }
    if (url === providerList + row.id + '/') return detail
    if (url.includes('/messages/')) return { count: 0, next: null, previous: null, results: [], timeline: [], can_write: true, unread_count: 0 }
    if (url.startsWith(providerList + '?')) return { ...page, results: [detail] }
    throw new Error('Ruta inesperada: ' + url)
  })
  const user = userEvent.setup()
  render(<ReferredConsumptions />)
  await user.click(await screen.findByRole('button', { name: /Café con descuento/ }))
  expect(screen.getAllByText('Falta declaración del Prestador').length).toBeGreaterThan(0)
  await user.selectOptions(await screen.findByLabelText('Resultado del consumo'), 'CONSUMED')
  fireEvent.change(screen.getByLabelText('Importe aproximado (ARS)'), { target: { value: '100' } })
  fireEvent.change(await screen.findByLabelText(/Finalización de la actividad/), { target: { value: '2026-12-19T13:30' } })
  const choice = screen.getByLabelText('Plazo para pagar la comisión')
  expect(screen.queryByRole('option', { name: '7 días' })).toBeNull()
  await user.selectOptions(choice, 'MAXIMUM')
  await user.click(screen.getByRole('button', { name: 'Declarar consumo' }))
  await waitFor(() => expect(mockApi).toHaveBeenCalledWith(path, expect.objectContaining({
    body: { version: row.version, outcome: 'CONSUMED', amount: '100', deadline_choice: 'MAXIMUM',
      service_end_at: '2026-12-19T13:30:00-03:00', payment_policy_version: 'policy-1' },
  })))
})

it('mantiene el estado anulado junto al progreso de pago y permite filtrar la recepción', async () => {
  const annulled = { ...row, state: 'ANNULLED', payment_status: 'RECEIPT_CONFIRMED', actions: [], next_step: 'Consumo anulado' }
  mockApi.mockImplementation(async url => {
    if (url.startsWith(adminList + '?') || url.startsWith(providerList + '?')) return { ...page, results: [annulled] }
    return lookups(url)
  })
  const user = userEvent.setup()
  const rendered = renderCommissions()
  const adminRow = (await screen.findByRole('link', { name: 'Café con descuento' })).closest('li')!
  expect(within(adminRow).getByText('Anulado')).toBeTruthy()
  expect(within(adminRow).getByText('Recepción confirmada')).toBeTruthy()
  await user.selectOptions(screen.getByLabelText('Progreso de pago'), 'RECEIPT_CONFIRMED')
  await user.click(screen.getByRole('button', { name: 'Filtrar' }))
  await waitFor(() => expect(mockApi.mock.calls.some(([url]) => url.includes('payment_status=RECEIPT_CONFIRMED'))).toBe(true))
  rendered.unmount()
  render(<ReferredConsumptions />)
  const providerRow = (await screen.findByRole('button', { name: /Café con descuento/ })).closest('article')!
  expect(within(providerRow).getByText('Anulado')).toBeTruthy()
  expect(within(providerRow).getByText('Recepción confirmada')).toBeTruthy()
})
