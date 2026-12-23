import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ConsumePage } from './ConsumptionPage'
import { api, ApiError, invalidatePrivateState } from './api'
import { setConsumptionToken } from './qr-intent'
import type { QrContext } from './qr-context'
import { useVisitCommand } from './useVisitCommand'

vi.mock('./api', async importOriginal => ({ ...await importOriginal<typeof import('./api')>(), api: (path: string, options?: Parameters<typeof api>[1]) =>
  (path.endsWith('/options/') ? optionsRequest : path.endsWith('/activity/scan/') ? scanRequest : request)(path, options) }))
const request = vi.fn<typeof api>()
const optionsRequest = vi.fn<typeof api>()
const scanRequest = vi.fn<typeof api>()
const result = { id: 'visit', provider_id: 'provider', collaborator_id: null, award: 450, balance: 1700, state: 'VALID', created_at: '2026-10-28T12:00:00Z' }
const direct: QrContext = { owner: 1, version: 1, revision: 1, status: 'none', collaborator: null, page: null, pageNumber: 1, error: '', missing: [] }
const referred: QrContext = { ...direct, status: 'ready', collaborator: { id: 'folder-a', name: 'Ana' } }
const submit = () => fireEvent.submit(screen.getByLabelText('PIN del negocio').closest('form')!)
function setup(context = direct) {
  const onComplete = vi.fn(), onReferenceDenied = vi.fn(), onDirect = vi.fn()
  const props = { context, onComplete, onReferenceDenied, onDirect }
  const view = render(<ConsumePage {...props} />)
  return { ...view, props, onComplete, onReferenceDenied }
}
beforeEach(() => {
  scanRequest.mockReset().mockResolvedValue(undefined)
  request.mockReset(); optionsRequest.mockReset().mockResolvedValue({ benefits: [{ id: 'benefit-a', title: 'Oferta de prueba' }] })
  setConsumptionToken('synthetic-qr')
})
afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('validación de visitas desde el contexto actual', () => {
  it('sin QR exige escanear el negocio y no envía un comando', () => {
    setConsumptionToken(null); setup()
    expect(screen.getByRole('heading', { name: 'Falta el QR del negocio' })).toBeTruthy()
    expect(screen.queryByLabelText('PIN del negocio')).toBeNull()
    expect(request).not.toHaveBeenCalled()
  })
  it.each([direct, referred])('congela dos submits síncronos con QR+PIN y referencia explícita: $status', async context => {
    let resolve!: (value: unknown) => void
    request.mockImplementation(() => new Promise(done => { resolve = done }))
    const { onComplete } = setup(context)
    if (context.collaborator) await screen.findByText('Oferta de prueba')
    fireEvent.change(screen.getByLabelText('PIN del negocio'), { target: { value: '000123' } })
    act(() => { submit(); submit() })
    expect(request).toHaveBeenCalledTimes(1)
    expect(request.mock.calls[0][1]?.body).toEqual({ qr_token: 'synthetic-qr', pin: '000123', ...(context.collaborator ? { folder_id: context.collaborator.id, benefit_id: 'benefit-a' } : {}) })
    for (const control of document.querySelectorAll<HTMLInputElement>('form input, form button')) expect(control.disabled).toBe(true)
    expect(onComplete).not.toHaveBeenCalled()
    await act(async () => resolve(result))
    expect(screen.getByRole('heading', { name: 'Visita verificada' })).toBeTruthy()
    expect(screen.getByText('450 créditos acreditados')).toBeTruthy()
    expect(screen.getByText('1.700 créditos')).toBeTruthy()
    expect(onComplete).toHaveBeenCalledOnce()
  })
  it('conserva cuerpo y clave después de timeout aun si cambia el QR o el contexto', async () => {
    request.mockRejectedValueOnce(new DOMException('Tiempo agotado', 'TimeoutError')).mockResolvedValueOnce(result)
    const view = setup(referred)
    await screen.findByText('Oferta de prueba')
    fireEvent.change(screen.getByLabelText('PIN del negocio'), { target: { value: '000123' } })
    submit(); await screen.findByRole('alert')
    const first = request.mock.calls[0][1]
    expect((screen.getByLabelText('PIN del negocio') as HTMLInputElement).disabled).toBe(true)
    setConsumptionToken('new-business-qr')
    view.rerender(<ConsumePage {...view.props} context={{ ...referred, collaborator: { id: 'folder-b', name: 'B' } }} />)
    submit(); await screen.findByRole('heading', { name: 'Visita verificada' })
    expect(request.mock.calls[1][1]).toEqual(first)
    expect(screen.queryByRole('button', { name: 'Continuar sin esta recomendación' })).toBeNull()
  })
  it('una referencia rechazada conserva el cuerpo y bloquea cualquier paso a directo', async () => {
    request.mockRejectedValue(new ApiError(403, 'Referencia revocada'))
    const view = setup(referred)
    await screen.findByText('Oferta de prueba')
    fireEvent.change(screen.getByLabelText('PIN del negocio'), { target: { value: '000123' } })
    submit(); await screen.findByRole('alert')
    expect(view.onReferenceDenied).toHaveBeenCalledOnce()
    expect(screen.queryByRole('button', { name: 'Continuar sin esta recomendación' })).toBeNull()
    view.rerender(<ConsumePage {...view.props} context={{ ...referred, status: 'blocked', error: 'QR no disponible' }} />)
    submit()
    expect(request).toHaveBeenCalledTimes(1)
    expect((screen.getByRole('button', { name: 'Validar visita' }) as HTMLButtonElement).disabled).toBe(true)
  })
  it('permite corregir un PIN rechazado con400 por acción explícita, sin cambiar la referencia', async () => {
    request.mockRejectedValueOnce(new ApiError(400, 'QR o PIN inválido')).mockResolvedValueOnce(result)
    setup(referred)
    await screen.findByText('Oferta de prueba')
    fireEvent.change(screen.getByLabelText('PIN del negocio'), { target: { value: '000123' } })
    submit(); await screen.findByRole('alert')
    const first = request.mock.calls[0][1]
    fireEvent.click(screen.getByRole('button', { name: 'Corregir PIN' }))
    expect(screen.queryByRole('button', { name: 'Continuar sin esta recomendación' })).toBeNull()
    fireEvent.change(screen.getByLabelText('PIN del negocio'), { target: { value: '000124' } })
    submit(); await screen.findByRole('heading', { name: 'Visita verificada' })
    expect(request.mock.calls[1][1]?.body).toEqual({ qr_token: 'synthetic-qr', pin: '000124', folder_id: 'folder-a', benefit_id: 'benefit-a' })
    expect(request.mock.calls[1][1]?.idempotencyKey).not.toBe(first?.idempotencyKey)
  })
  it.each(['qr', 'reference', 'both'])('no ofrece corregir el PIN de A con la intención B recibida durante el POST: %s', async changed => {
    let reject!: (reason: unknown) => void
    request.mockImplementationOnce(() => new Promise((_resolve, fail) => { reject = fail })).mockResolvedValueOnce(result)
    const view = setup(referred)
    await screen.findByText('Oferta de prueba')
    fireEvent.change(screen.getByLabelText('PIN del negocio'), { target: { value: '000123' } })
    submit()
    const first = request.mock.calls[0][1]
    if (changed !== 'reference') setConsumptionToken('business-qr-b')
    view.rerender(<ConsumePage {...view.props} context={changed !== 'qr' ? { ...referred, collaborator: { id: 'guide-b', name: 'Beatriz' } } : referred} />)
    await act(async () => reject(new ApiError(400, 'QR o PIN inválido')))
    expect(screen.queryByRole('button', { name: 'Corregir PIN' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Continuar sin esta recomendación' })).toBeNull()
    submit(); await screen.findByRole('heading', { name: 'Visita verificada' })
    expect(request.mock.calls[1][1]).toEqual(first)
    expect(first?.body).toEqual({ qr_token: 'synthetic-qr', pin: '000123', folder_id: 'folder-a', benefit_id: 'benefit-a' })
  })
  it('la corrección en el comando solo cambia PIN y clave aunque el llamador aporte otro QR y referencia', async () => {
    let reject!: (reason: unknown) => void
    request.mockImplementationOnce(() => new Promise((_resolve, fail) => { reject = fail })).mockResolvedValueOnce(result)
    const hook = renderHook(useVisitCommand)
    const bodyA = { qr_token: 'business-qr-a', pin: '000123', folder_id: 'guide-a', benefit_id: 'benefit-a' }
    let pending!: ReturnType<typeof hook.result.current.submit>
    act(() => { pending = hook.result.current.submit(bodyA) })
    act(() => { setConsumptionToken('business-qr-b'); hook.result.current.newIntent() })
    await act(async () => { reject(new ApiError(400, 'QR o PIN inválido')); await pending })
    act(() => hook.result.current.correct())
    await act(async () => { await hook.result.current.submit({ qr_token: 'business-qr-b', pin: '000124', folder_id: 'guide-b', benefit_id: 'benefit-b' }) })
    expect(request.mock.calls[0][1]?.body).toEqual(bodyA)
    expect(request.mock.calls[1][1]?.body).toEqual({ ...bodyA, pin: '000124' })
    expect(request.mock.calls[1][1]?.idempotencyKey).not.toBe(request.mock.calls[0][1]?.idempotencyKey)
  })
  it('no ofrece corregir PIN después de timeout seguido de400 ni borra su comando', async () => {
    request.mockRejectedValueOnce(new DOMException('Timeout', 'TimeoutError')).mockRejectedValueOnce(new ApiError(400, 'QR o PIN inválido')).mockResolvedValueOnce(result)
    const view = setup(referred)
    await screen.findByText('Oferta de prueba')
    fireEvent.change(screen.getByLabelText('PIN del negocio'), { target: { value: '000123' } })
    submit(); await screen.findByRole('alert')
    const first = request.mock.calls[0][1]
    submit(); await screen.findByText('QR o PIN inválido')
    expect(screen.queryByRole('button', { name: 'Corregir PIN' })).toBeNull()
    setConsumptionToken('another-qr')
    view.rerender(<ConsumePage {...view.props} context={{ ...referred, collaborator: { id: 'other-guide', name: 'B' } }} />)
    submit(); await screen.findByRole('heading', { name: 'Visita verificada' })
    expect(request.mock.calls[1][1]).toEqual(first)
    expect(request.mock.calls[2][1]).toEqual(first)
  })
  it.each(['pending', 'loading', 'blocked', 'error'] as const)('no envía consumo mientras la referencia está %s', status => {
    setup({ ...referred, status })
    submit()
    expect(request).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'Continuar sin esta recomendación' })).toBeNull()
  })
  it('exige elegir el beneficio exacto si el negocio tiene varias opciones', async () => {
    optionsRequest.mockResolvedValue({ benefits: [{ id: 'a', title: 'Oferta A' }, { id: 'b', title: 'Oferta B' }] })
    request.mockResolvedValue({ ...result, collaborator_id: 'folder-a' })
    setup(referred)
    const selector = await screen.findByLabelText('Beneficio')
    fireEvent.change(screen.getByLabelText('PIN del negocio'), { target: { value: '000123' } })
    submit()
    expect(request).not.toHaveBeenCalled()
    fireEvent.change(selector, { target: { value: 'b' } })
    submit()
    await screen.findByText('Folio de la visita')
    expect(request.mock.calls[0][0]).toBe('/api/v2/consumptions/')
    expect(request.mock.calls[0][1]?.body).toMatchObject({ benefit_id: 'b', folder_id: 'folder-a' })
  })
  it('pega doce dígitos con ceros iniciales y rechaza PIN inválido en submit programático', async () => {
    request.mockResolvedValue(result); setup()
    const keyboard = userEvent.setup(), pin = screen.getByLabelText('PIN del negocio')
    fireEvent.change(pin, { target: { value: '123' } }); submit()
    expect(request).not.toHaveBeenCalled()
    await keyboard.clear(pin); await keyboard.click(pin); await keyboard.paste('000123456789')
    expect((pin as HTMLInputElement).value).toBe('000123456789')
    submit(); await screen.findByRole('heading', { name: 'Visita verificada' })
    expect((request.mock.calls[0][1]?.body as { pin: string }).pin).toBe('000123456789')
  })
  it.each([{ ...result, award: 0 }, { ...result, state: 'ANNULLED' }, { ...result, state: 'PENDING' }])('diferencia un resultado sin premio o sin VALID: $state / $award', async value => {
    request.mockResolvedValue(value); setup()
    fireEvent.change(screen.getByLabelText('PIN del negocio'), { target: { value: '000123' } })
    submit(); await screen.findByRole('status')
    if (value.state === 'VALID') expect(screen.getByText('0 créditos acreditados')).toBeTruthy()
    else { expect(screen.queryByText(/créditos acreditados/)).toBeNull(); expect(document.querySelector('.client-result-stamp')).toBeNull() }
  })
  it.each([false, true])('descarta un POST tardío al cambiar sesión o desmontar (%s)', async unmount => {
    let resolve!: (value: unknown) => void
    request.mockImplementation(() => new Promise(done => { resolve = done }))
    const { onComplete } = setup()
    fireEvent.change(screen.getByLabelText('PIN del negocio'), { target: { value: '000123' } }); submit()
    if (unmount) cleanup(); else invalidatePrivateState()
    setConsumptionToken('another-session-qr')
    await act(async () => resolve(result))
    expect(onComplete).not.toHaveBeenCalled()
    expect(screen.queryByText('Visita verificada')).toBeNull()
    const intent = await import('./qr-intent'); expect(intent.consumptionToken).toBe('another-session-qr')
  })
})

describe('verificación comercial v3', () => {
  it('exige elegir una ficha y avisa que una visita adicional no suma créditos ni progreso', async () => {
    optionsRequest.mockResolvedValue({ benefits: [{ id: 'benefit-a', title: 'Oferta de prueba' }], cases: [
      { id: 'case-a', benefit_id: 'benefit-a', created_at: '2026-12-17T12:00:00Z' },
      { id: 'case-b', benefit_id: 'benefit-a', created_at: '2026-12-18T12:00:00Z' },
    ] })
    request.mockResolvedValue({ verification_id: 'v3-id', case_id: 'case-b', provider_id: 'provider', collaborator_id: 'folder-a', award: 0, balance: 1700, repeat_visit: true, created_at: '2026-12-18T12:00:00Z' })
    render(<ConsumePage context={referred} mode="ACTIVE" onComplete={vi.fn()} onReferenceDenied={vi.fn()} onDirect={vi.fn()} />)
    await screen.findByLabelText('Consumo comercial')
    expect(screen.getByText(/Las visitas adicionales al mismo comercio/)).toBeTruthy()
    fireEvent.change(screen.getByLabelText('PIN del negocio'), { target: { value: '000123' } })
    submit()
    expect(request).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('Consumo comercial'), { target: { value: 'case-b' } })
    submit()
    await screen.findByText(/Esta visita adicional quedó registrada/)
    expect(optionsRequest.mock.calls[0][0]).toBe('/api/v3/consumptions/options/')
    expect(request.mock.calls[0][0]).toBe('/api/v3/consumptions/verify/')
    expect(request.mock.calls[0][1]?.body).toEqual({ qr_token: 'synthetic-qr', pin: '000123', folder_id: 'folder-a', benefit_id: 'benefit-a', case_id: 'case-b' })
  })
  it('usa v3 en una visita directa y no confunde una primera visita de cero créditos con repetición', async () => {
    request.mockResolvedValue({ verification_id: 'v3-id', case_id: null, provider_id: 'provider', collaborator_id: null, award: 0, balance: 20, repeat_visit: false, created_at: '2026-12-18T12:00:00Z' })
    render(<ConsumePage context={direct} mode="ACTIVE" onComplete={vi.fn()} onReferenceDenied={vi.fn()} onDirect={vi.fn()} />)
    expect(screen.getByRole('link', { name: 'reabrí el QR de quien te recomendó' })).toBeTruthy()
    fireEvent.change(screen.getByLabelText('PIN del negocio'), { target: { value: '000123' } })
    submit()
    await screen.findByText('Tu visita quedó registrada con una acreditación de 0 créditos.')
    expect(request.mock.calls[0][0]).toBe('/api/v3/consumptions/verify/')
    expect(request.mock.calls[0][1]?.body).toEqual({ qr_token: 'synthetic-qr', pin: '000123' })
  })
})

it('permite volver a elegir folio después de un rechazo confirmado y conserva el envío incierto', async () => {
  optionsRequest.mockResolvedValue({ benefits: [{ id: 'benefit-a', title: 'Oferta de prueba' }], cases: [
    { id: 'case-a', benefit_id: 'benefit-a', created_at: '2026-12-17T12:00:00Z' },
  ] })
  request.mockRejectedValueOnce(new ApiError(400, 'Ficha incompatible', { case_id: 'Ficha incompatible' }))
    .mockRejectedValueOnce(new DOMException('Tiempo agotado', 'TimeoutError'))
    .mockResolvedValueOnce({ verification_id: 'v3-id', case_id: null, provider_id: 'provider', collaborator_id: 'folder-a', award: 0, balance: 20, repeat_visit: true, created_at: '2026-12-18T12:00:00Z' })
  render(<ConsumePage context={referred} mode="ACTIVE" onComplete={vi.fn()} onReferenceDenied={vi.fn()} onDirect={vi.fn()} />)
  await screen.findByLabelText('Consumo comercial')
  fireEvent.change(screen.getByLabelText('Consumo comercial'), { target: { value: 'case-a' } })
  fireEvent.change(screen.getByLabelText('PIN del negocio'), { target: { value: '000123' } })
  submit()
  fireEvent.click(await screen.findByRole('button', { name: 'Volver a elegir beneficio y folio' }))
  await screen.findByLabelText('Consumo comercial')
  fireEvent.change(screen.getByLabelText('Consumo comercial'), { target: { value: 'none' } })
  submit(); await screen.findByRole('alert')
  expect(request.mock.calls[1][1]?.idempotencyKey).not.toBe(request.mock.calls[0][1]?.idempotencyKey)
  expect(request.mock.calls[1][1]?.body).not.toHaveProperty('case_id')
  submit(); await screen.findByText(/Esta visita adicional quedó registrada/)
  expect(request.mock.calls[2][1]).toEqual(request.mock.calls[1][1])
})

const unavailableCase = new ApiError(409, 'Ficha ya verificada', { case_id: 'La ficha ya tiene una visita verificada' })
const v3Options = (id: string) => ({ benefits: [{ id: 'benefit-a', title: 'Oferta de prueba' }], cases: [
  { id, benefit_id: 'benefit-a', created_at: '2026-12-17T12:00:00Z' },
] })

function setupV3Case() {
  const props = { context: referred, mode: 'ACTIVE' as const, onComplete: vi.fn(), onReferenceDenied: vi.fn(), onDirect: vi.fn() }
  return { ...render(<ConsumePage {...props} />), props }
}

async function selectOriginalCase() {
  await screen.findByLabelText('Consumo comercial')
  fireEvent.change(screen.getByLabelText('Consumo comercial'), { target: { value: 'case-a' } })
  fireEvent.change(screen.getByLabelText('PIN del negocio'), { target: { value: '000123' } })
}

it('permite recargar folios y crear otra intención si una segunda pestaña ya verificó el elegido', async () => {
  optionsRequest.mockResolvedValueOnce(v3Options('case-a')).mockResolvedValueOnce(v3Options('case-b'))
  request.mockRejectedValueOnce(unavailableCase)
    .mockResolvedValueOnce({ verification_id: 'v3-id', case_id: 'case-b', provider_id: 'provider', collaborator_id: 'folder-a', award: 0, balance: 20, repeat_visit: true, created_at: '2026-12-18T12:00:00Z' })
  setupV3Case()
  await selectOriginalCase()
  submit()
  expect((await screen.findByRole('alert')).textContent).toBe('La ficha ya tiene una visita verificada')
  fireEvent.click(screen.getByRole('button', { name: 'Volver a elegir beneficio y folio' }))
  await screen.findByRole('option', { name: /Folio case-b/ })
  expect(screen.queryByRole('option', { name: /Folio case-a/ })).toBeNull()
  fireEvent.change(screen.getByLabelText('Consumo comercial'), { target: { value: 'case-b' } })
  submit()
  await screen.findByText(/Esta visita adicional quedó registrada/)
  expect(optionsRequest).toHaveBeenCalledTimes(2)
  expect(request.mock.calls[0][0]).toBe('/api/v3/consumptions/verify/')
  expect(request.mock.calls[1][0]).toBe(request.mock.calls[0][0])
  expect(request.mock.calls[1][1]?.body).toEqual({ qr_token: 'synthetic-qr', pin: '000123', folder_id: 'folder-a', benefit_id: 'benefit-a', case_id: 'case-b' })
  expect(request.mock.calls[1][1]?.idempotencyKey).not.toBe(request.mock.calls[0][1]?.idempotencyKey)
})

it.each([new DOMException('Tiempo agotado', 'TimeoutError'), new ApiError(503, 'Servicio no disponible')])('conserva el comando incierto si recibe después un conflicto de folio (%s)', async initialError => {
  optionsRequest.mockResolvedValue(v3Options('case-a'))
  request.mockRejectedValueOnce(initialError).mockRejectedValue(unavailableCase)
  const view = setupV3Case()
  await selectOriginalCase()
  submit(); await screen.findByRole('alert')
  setConsumptionToken('different-qr')
  view.rerender(<ConsumePage {...view.props} context={{ ...referred, status: 'blocked', error: 'Otro QR' }} mode="LEGACY" />)
  submit(); await screen.findByText('La ficha ya tiene una visita verificada')
  expect(screen.queryByRole('button', { name: 'Volver a elegir beneficio y folio' })).toBeNull()
  expect((screen.getByLabelText('PIN del negocio') as HTMLInputElement).disabled).toBe(true)
  expect(request.mock.calls[1]).toEqual(request.mock.calls[0])
  submit()
  expect(request.mock.calls[2]).toEqual(request.mock.calls[0])
})

it.each(['Clave reutilizada', 'Circuito cerrado'])('no permite elegir otra ficha ante conflicto genérico (%s)', async message => {
  optionsRequest.mockResolvedValue(v3Options('case-a'))
  request.mockRejectedValue(new ApiError(409, message, { detail: message }))
  setupV3Case()
  await selectOriginalCase()
  submit(); await screen.findByText(message)
  expect(screen.queryByRole('button', { name: 'Volver a elegir beneficio y folio' })).toBeNull()
  expect((screen.getByLabelText('PIN del negocio') as HTMLInputElement).disabled).toBe(true)
  expect(optionsRequest).toHaveBeenCalledTimes(1)
})

describe('cambio de modo comercial en validación', () => {
  const account = (mode: 'LEGACY' | 'ACTIVE' | 'PAUSED') => ({ id: 1, email: 'cliente@example.test', role: 'TOURIST' as const, email_verified: true, commercial_consumptions_mode: mode })
  const commercialResult = { ...result, verification_id: 'verified', case_id: null, repeat_visit: false }

  it('bloquea un comando nuevo hasta confirmar modo y recupera una lectura de foco fallida', async () => {
    let finish!: (value: ReturnType<typeof account>) => void
    const refreshMode = vi.fn().mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
      .mockRejectedValueOnce(new Error('red')).mockResolvedValueOnce(account('PAUSED'))
    request.mockResolvedValue(commercialResult)
    render(<ConsumePage context={direct} refreshMode={refreshMode} onComplete={vi.fn()} onReferenceDenied={vi.fn()} onDirect={vi.fn()} />)
    fireEvent.change(screen.getByLabelText('PIN del negocio'), { target: { value: '000123' } })
    submit()
    expect(request).not.toHaveBeenCalled()
    await waitFor(() => expect(refreshMode).toHaveBeenCalledTimes(1))
    await act(async () => finish(account('LEGACY')))
    await act(async () => window.dispatchEvent(new Event('focus')))
    await screen.findByRole('button', { name: 'Reintentar comprobación' })
    submit()
    expect(request).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar comprobación' }))
    await act(async () => {})
    submit()
    await screen.findByRole('heading', { name: 'Visita verificada' })
    expect(request.mock.calls[0][0]).toBe('/api/v3/consumptions/verify/')
  })

  it('libera solo el rechazo de modo definitivo y vuelve a elegir con otra clave', async () => {
    const refreshMode = vi.fn().mockResolvedValueOnce(account('LEGACY')).mockResolvedValueOnce(account('ACTIVE'))
    request.mockRejectedValueOnce(new ApiError(409, 'Actualizá', { detail: 'Actualizá', commercial_mode: 'ACTIVE' })).mockResolvedValueOnce(commercialResult)
    render(<ConsumePage context={direct} refreshMode={refreshMode} onComplete={vi.fn()} onReferenceDenied={vi.fn()} onDirect={vi.fn()} />)
    await act(async () => {})
    fireEvent.change(screen.getByLabelText('PIN del negocio'), { target: { value: '000123' } })
    await act(async () => submit())
    expect(refreshMode).toHaveBeenCalledTimes(2)
    submit()
    await screen.findByRole('heading', { name: 'Visita verificada' })
    expect(request.mock.calls.map(([url]) => url)).toEqual(['/api/v1/consumptions/', '/api/v3/consumptions/verify/'])
    expect(request.mock.calls[1][1]?.idempotencyKey).not.toBe(request.mock.calls[0][1]?.idempotencyKey)
  })

  it('recupera un comando LEGACY incierto durante ACTIVE sin cambiar su ruta, cuerpo ni clave', async () => {
    const refreshMode = vi.fn().mockResolvedValueOnce(account('LEGACY')).mockRejectedValueOnce(new Error('red')).mockResolvedValueOnce(account('ACTIVE'))
    request.mockRejectedValueOnce(new TypeError('respuesta perdida'))
      .mockRejectedValueOnce(new ApiError(409, 'Actualizá', { commercial_mode: 'ACTIVE' }))
      .mockResolvedValueOnce(result)
    render(<ConsumePage context={direct} refreshMode={refreshMode} onComplete={vi.fn()} onReferenceDenied={vi.fn()} onDirect={vi.fn()} />)
    await act(async () => {})
    fireEvent.change(screen.getByLabelText('PIN del negocio'), { target: { value: '000123' } })
    await act(async () => submit())
    await act(async () => window.dispatchEvent(new Event('focus')))
    await act(async () => submit())
    expect(screen.getByText(/La respuesta no se confirmó/)).toBeTruthy()
    await act(async () => window.dispatchEvent(new Event('focus')))
    await act(async () => submit())
    await screen.findByRole('heading', { name: 'Visita verificada' })
    expect(request.mock.calls[1]).toEqual(request.mock.calls[0])
    expect(request.mock.calls[2]).toEqual(request.mock.calls[0])
  })
})
