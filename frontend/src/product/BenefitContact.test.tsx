import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BenefitContact } from './BenefitContact'
import { invalidatePrivateState, setAccessToken } from './api'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const result = { recorded: true, contact_event_id: '00000000-0000-4000-8000-000000000001' }
const provider = {
  id: 'provider', name: 'Negocio', slug: 'negocio', category: '', description: '', address: '', hours: '',
  contact: '', contact_whatsapp: '+5491234567890', contact_email: 'hello@example.test', contact_version: 'f'.repeat(64),
  map_url: '', website: '', status: 'PUBLISHED', image_url: null, demo: false,
}
const props = { folderId: 'folder', benefitId: 'benefit', title: 'Paseo & café', provider }

beforeEach(() => setAccessToken('synthetic'))
afterEach(() => { cleanup(); invalidatePrivateState(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('contacto privado', () => {
  it('espera el registro antes de navegar con mensaje editable y referencia neutral', async () => {
    let resolve!: (response: Response) => void
    const fetcher = vi.fn(() => new Promise<Response>(done => { resolve = done }))
    vi.stubGlobal('fetch', fetcher)
    const navigate = vi.fn()
    render(<BenefitContact {...props} navigate={navigate} />)
    fireEvent.click(screen.getByRole('button', { name: 'Contactar por WhatsApp' }))
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1))
    expect(navigate).not.toHaveBeenCalled()
    await act(async () => resolve(json(result, 201)))
    const href = new URL(navigate.mock.calls[0][0])
    expect(href.origin).toBe('https://wa.me')
    expect(href.pathname).toBe('/5491234567890')
    expect(href.searchParams.get('text')).toContain(props.title)
    expect(href.searchParams.get('text')).toContain(result.contact_event_id)
  })

  it('reintenta con exactamente el mismo cuerpo y clave tras pérdida de respuesta', async () => {
    const requests: RequestInit[] = []
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
      requests.push(init)
      if (requests.length === 1) throw new Error('net')
      return json(result, 201)
    }))
    const navigate = vi.fn()
    const first = render(<BenefitContact {...props} navigate={navigate} />)
    fireEvent.click(screen.getByRole('button', { name: 'Contactar por correo' }))
    await screen.findByRole('alert')
    first.unmount()
    render(<BenefitContact {...props} navigate={navigate} />)
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar contacto' }))
    await waitFor(() => expect(navigate).toHaveBeenCalledTimes(1))
    expect(requests[0].body).toBe(requests[1].body)
    expect(new Headers(requests[0].headers).get('Idempotency-Key')).toBe(new Headers(requests[1].headers).get('Idempotency-Key'))
    expect(navigate.mock.calls[0][0]).toContain('mailto:hello@example.test?')
    fireEvent.click(screen.getByRole('button', { name: 'Contactar por correo' }))
    await waitFor(() => expect(navigate).toHaveBeenCalledTimes(2))
    expect(new Headers(requests[2].headers).get('Idempotency-Key')).not.toBe(new Headers(requests[1].headers).get('Idempotency-Key'))
  })

  it.each(['antes', 'después'])('conserva la clave al reabrir %s de la respuesta tardía', async order => {
    let resolve!: (response: Response) => void
    const requests: RequestInit[] = []
    vi.stubGlobal('fetch', vi.fn((_url: string, init: RequestInit) => {
      requests.push(init)
      if (requests.length === 1) return new Promise<Response>(done => { resolve = done })
      return Promise.resolve(json(result, 201))
    }))
    const navigate = vi.fn()
    const first = render(<BenefitContact {...props} navigate={navigate} />)
    fireEvent.click(screen.getByRole('button', { name: 'Contactar por WhatsApp' }))
    await waitFor(() => expect(resolve).toBeTypeOf('function'))
    first.unmount()
    if (order === 'antes') render(<BenefitContact {...props} navigate={navigate} />)
    await act(async () => resolve(json(result, 201)))
    if (order === 'después') render(<BenefitContact {...props} navigate={navigate} />)
    expect(navigate).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar contacto' }))
    await waitFor(() => expect(navigate).toHaveBeenCalledTimes(1))
    expect(requests[0].body).toBe(requests[1].body)
    expect(new Headers(requests[0].headers).get('Idempotency-Key')).toBe(new Headers(requests[1].headers).get('Idempotency-Key'))
  })

  it.each(['cancel', 'session'])('no abre un resultado de operación cancelada: %s', async mode => {
    let resolve!: (response: Response) => void
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(done => { resolve = done })))
    const navigate = vi.fn()
    const view = render(<BenefitContact {...props} navigate={navigate} />)
    fireEvent.click(screen.getByRole('button', { name: 'Contactar por WhatsApp' }))
    await waitFor(() => expect(resolve).toBeTypeOf('function'))
    if (mode === 'cancel') view.unmount()
    else invalidatePrivateState()
    await act(async () => resolve(json(result, 201)))
    expect(navigate).not.toHaveBeenCalled()
  })
})
