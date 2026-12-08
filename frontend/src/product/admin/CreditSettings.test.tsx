import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { invalidatePrivateState, setAccessToken } from '../api'
import { CreditSettings } from './CreditSettings'

const policy = { version: 'version-1', base_reward: 100, target_visits: 8, milestones: [], job: null }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json' },
})

beforeEach(() => { invalidatePrivateState(); setAccessToken('synthetic') })
afterEach(() => { cleanup(); invalidatePrivateState(); vi.unstubAllGlobals() })

describe('Configuración de hitos de créditos', () => {
  it('presenta el impacto y conserva la clave y el cuerpo de una publicación incierta', async () => {
    const requests: RequestInit[] = []
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/credits/estimate/')) return json({ customers: 2, credits: 400 })
      if (url.endsWith('/credits/') && init?.method === 'PATCH') {
        requests.push(init)
        if (requests.length === 1) throw new TypeError('Red interrumpida')
        return json({ ...policy, version: 'version-2', milestones: [{ visits: 5, credits: 200 }] })
      }
      return json(policy)
    }))

    render(<CreditSettings />)
    fireEvent.click(await screen.findByRole('button', { name: 'Agregar hito' }))
    const help = screen.getByRole('button', { name: 'Ayuda sobre Visitas del hito 1' })
    fireEvent.focus(help)
    const tooltip = screen.getByRole('tooltip')
    expect(tooltip.textContent).toContain('visitas válidas')
    expect(screen.getByRole('spinbutton', { name: 'Visitas del hito 1' }).getAttribute('aria-describedby')).toBe(tooltip.id)
    fireEvent.keyDown(help, { key: 'Escape' })
    expect(screen.queryByRole('tooltip')).toBeNull()
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Visitas del hito 1' }), { target: { value: '5' } })
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Créditos extra del hito 1' }), { target: { value: '200' } })
    fireEvent.click(screen.getByRole('button', { name: 'Revisar publicación' }))
    expect(await screen.findByText(/2 clientes ya califican para 400 créditos/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Publicar configuración' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Reintentar publicación' }))
    await screen.findByText('Configuración publicada.')

    expect(requests).toHaveLength(2)
    const [first, second] = requests
    expect(new Headers(first.headers).get('Idempotency-Key')).toBeTruthy()
    expect(new Headers(second.headers).get('Idempotency-Key')).toBe(new Headers(first.headers).get('Idempotency-Key'))
    expect(second.body).toBe(first.body)
    expect(JSON.parse(String(second.body))).toMatchObject({ version: 'version-1', milestones: [{ visits: 5, credits: 200 }] })
  })

  it('conserva el borrador ante conflicto y expone la versión vigente', async () => {
    let reads = 0
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith('/credits/estimate/')) return json({ detail: 'Versión previa' }, 409)
      if (init?.method === 'PATCH') throw new Error('El conflicto de vista previa no debería publicar')
      reads += 1
      return json(reads === 1 ? policy : { ...policy, version: 'version-2', target_visits: 6 })
    }))
    render(<CreditSettings />)
    const target = await screen.findByRole('spinbutton', { name: 'Meta de visitas' }) as HTMLInputElement
    fireEvent.change(target, { target: { value: '9' } })
    fireEvent.click(screen.getByRole('button', { name: 'Revisar publicación' }))
    await screen.findByRole('alert')
    fireEvent.click(screen.getByRole('button', { name: 'Cargar versión vigente' }))
    await waitFor(() => expect(screen.getByText(/Meta de 6 visitas/)).toBeTruthy())
    expect(target.value).toBe('9')
  })

  it('prevé el retiro de un hito publicado al preparar su reemplazo', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => String(input).endsWith('/credits/estimate/')
      ? json({ customers: 1, credits: 150 })
      : json({ ...policy, milestones: [{ visits: 3, credits: 100 }] })))
    render(<CreditSettings />)
    const current = await screen.findByRole<HTMLInputElement>('spinbutton', { name: 'Visitas del hito 1' })
    expect(current.readOnly).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Retirar hito 1' }))
    fireEvent.click(screen.getByRole('button', { name: 'Agregar hito' }))
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Visitas del hito 1' }), { target: { value: '4' } })
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Créditos extra del hito 1' }), { target: { value: '150' } })
    fireEvent.click(screen.getByRole('button', { name: 'Revisar publicación' }))
    expect(await screen.findByText('Hitos que se retiran. 3 visitas.')).toBeTruthy()
    expect(screen.getByText('+150 créditos')).toBeTruthy()
  })

  it('pide recargar la configuración antes de ofrecer el lote de otra versión', async () => {
    let reads = 0
    vi.stubGlobal('fetch', vi.fn(async () => {
      reads += 1
      return reads === 1
        ? json({ ...policy, job: { id: 1, status: 'pending', processed: 0, grants: 0, credits: 0 } })
        : json({ ...policy, version: 'version-2', job: { id: 2, status: 'failed', processed: 1, grants: 0, credits: 0 } })
    }))
    render(<CreditSettings />)
    await screen.findByText(/Hay una configuración más reciente/, {}, { timeout: 6500 })
    expect(screen.queryByRole('button', { name: 'Reanudar acreditación' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Cargar versión vigente' }))
    expect(await screen.findByRole('button', { name: 'Reanudar acreditación' })).toBeTruthy()
  }, 10_000)
})
