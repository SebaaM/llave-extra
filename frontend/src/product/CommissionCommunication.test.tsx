import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { invalidatePrivateState, setAccessToken } from './api'
import { CommissionFollowUp, CommissionMessages, CommissionNotificationSettings } from './CommissionCommunication'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const emptyPage = { count: 0, next: null, previous: null }
const entry = { id: '1', text: 'Puedo revisar esta tarde.', author_name: 'Luz Sur', created_at: '2026-12-06T15:30:00Z' }

beforeEach(() => { invalidatePrivateState(); setAccessToken('session') })
afterEach(() => { cleanup(); invalidatePrivateState(); vi.unstubAllGlobals() })

describe('Comunicación de una comisión', () => {
  it('muestra quién escribió y marca el cursor solo en la conversación abierta', async () => {
    const requests: Array<{ url: string; body: unknown }> = []
    const onRead = vi.fn()
    vi.stubGlobal('fetch', vi.fn(async (input: URL | RequestInfo, options?: RequestInit) => {
      requests.push({ url: String(input), body: options?.body ? JSON.parse(String(options.body)) : null })
      if (String(input).endsWith('/read/')) return json({ unread_count: 0 })
      return json({ ...emptyPage, count: 1, results: [{ ...entry, author_role: 'COLLABORATOR', mine: false }], can_write: true, unread_count: 1 })
    }))
    render(<CommissionMessages scope="provider" id="thread-1" onRead={onRead} />)
    expect(await screen.findByText(entry.text)).toBeTruthy()
    expect(screen.getByText('Luz Sur')).toBeTruthy()
    expect(screen.getByText('Colaborador', { exact: true })).toBeTruthy()
    await waitFor(() => expect(onRead).toHaveBeenCalled())
    expect(requests.find(request => request.url.endsWith('/provider/commissions/thread-1/messages/read/'))?.body).toEqual({ message_id: '1' })
  })

  it('reintenta un mensaje incierto con el mismo texto y clave', async () => {
    const attempts: Array<{ body: unknown; key: string | null }> = []
    vi.stubGlobal('fetch', vi.fn(async (_: URL | RequestInfo, options?: RequestInit) => {
      if (options?.method === 'POST') {
        attempts.push({ body: JSON.parse(String(options.body)), key: new Headers(options.headers).get('Idempotency-Key') })
        return attempts.length === 1 ? json({ detail: 'Error temporal' }, 503) : json(entry, 201)
      }
      return json({ ...emptyPage, results: [], can_write: true, unread_count: 0 })
    }))
    render(<CommissionMessages scope="collaborator" id="thread-1" />)
    fireEvent.change(await screen.findByRole('textbox', { name: 'Mensaje' }), { target: { value: entry.text } })
    fireEvent.click(screen.getByRole('button', { name: 'Enviar mensaje' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Reintentar guardado' }))
    await screen.findByText('Mensaje enviado.')
    expect(attempts).toHaveLength(2)
    expect(attempts[0].key).toBeTruthy()
    expect(attempts[1]).toEqual(attempts[0])
  })

  it('mantiene una nota privada al actualizar una versión de seguimiento obsoleta', async () => {
    let version = 'v1'
    vi.stubGlobal('fetch', vi.fn(async (_: URL | RequestInfo, options?: RequestInit) => {
      if (options?.method === 'PATCH') { version = 'v2'; return json({ detail: 'El seguimiento cambió.' }, 409) }
      return json({ ...emptyPage, version, review_on: null, notes: [] })
    }))
    render(<CommissionFollowUp id="thread-1" />)
    const note = await screen.findByRole('textbox', { name: 'Agregar nota privada' })
    fireEvent.change(note, { target: { value: 'Revisar el martes.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar seguimiento' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Cargar la versión actual' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Guardar seguimiento' })).toHaveProperty('disabled', false))
    expect(note).toHaveProperty('value', 'Revisar el martes.')
  })

  it('guarda la elección personal aunque los correos globales estén pausados', async () => {
    let enabled = true
    const updates: unknown[] = []
    vi.stubGlobal('fetch', vi.fn(async (input: URL | RequestInfo, options?: RequestInit) => {
      expect(String(input)).toContain('/collaborator/commissions/notification-preferences/')
      if (options?.method === 'PATCH') {
        const body = JSON.parse(String(options.body))
        updates.push(body)
        enabled = body.enabled
      }
      return json({ enabled, version: 'v1', globally_enabled: false })
    }))
    render(<CommissionNotificationSettings scope="collaborator" />)
    expect(await screen.findByText(/Administración pausó los correos/)).toBeTruthy()
    const input = screen.getByRole('checkbox', { name: 'Recibir avisos de mensajes por email' })
    fireEvent.click(input)
    fireEvent.click(screen.getByRole('button', { name: 'Guardar preferencia' }))
    await screen.findByText('Preferencia guardada.')
    expect(updates).toEqual([{ enabled: false, version: 'v1' }])
  })
})

it('intercala eventos y mensajes, pagina con cursor y marca mensajes vistos en página anterior', async () => {
  const requests: Array<{ url: string; body: unknown }> = []
  const automatic = { id: 'commission-2', source: 'commission', message_id: null,
    text: 'Pago informado', author_name: 'Prestador', created_at: '2026-12-06T16:30:00Z' }
  const message = { ...entry, id: 'message-1', source: 'message', message_id: '1', author_role: 'COLLABORATOR' }
  vi.stubGlobal('fetch', vi.fn(async (input: URL | RequestInfo, options?: RequestInit) => {
    const url = String(input)
    requests.push({ url, body: options?.body ? JSON.parse(String(options.body)) : null })
    if (url.endsWith('/read/')) return json({ unread_count: 0 })
    return json({ ...emptyPage, results: [], can_write: true, unread_count: 1,
      timeline: url.includes('cursor=older') ? [message] : [automatic, { ...message, id: 'message-2', message_id: '2', text: 'Mensaje reciente' }],
      timeline_next: url.includes('cursor=older') ? null : 'older' })
  }))
  render(<CommissionMessages scope="provider" id="thread-1" />)
  expect(await screen.findByText('Pago informado')).toBeTruthy()
  await waitFor(() => expect(requests.some(request => JSON.stringify(request.body) === '{"message_ids":["2"]}')).toBe(true))
  expect(requests.some(request => JSON.stringify(request.body) === '{"message_ids":["1"]}')).toBe(false)
  screen.getByRole('button', { name: 'Más antiguos' }).click()
  expect(await screen.findByText(entry.text)).toBeTruthy()
  await waitFor(() => expect(requests.some(request => JSON.stringify(request.body) === '{"message_ids":["1"]}')).toBe(true))
  expect(requests.some(request => request.url.includes('?page=1&cursor=older'))).toBe(true)
})
