import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { invalidatePrivateState, setAccessToken } from './api'
import { NetworkCanvas } from './NetworkCanvas'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const provider = { id: 'p1', slug: 'local', name: 'Local seguro', category: 'Paseos', description: '', address: '', hours: '', contact: '', map_url: '', website: '', demo: true, image_url: null as string | null }
const item = { provider, benefit_id: 'b1', benefit_title: 'Paseo vigente' }
const presentation = { title: 'Red elegida', layout: 'ORBIT', theme: 'OCEAN', background: 'HARBOR', page_size: 8, interval_seconds: 10, city: 'Ushuaia' }
const page = (results = [item], extra = {}) => ({ count: 16, next: 'next', previous: null, results, presentation, ...extra })
const dialogPrototype = HTMLDialogElement.prototype
const dialogMethods = ['showModal', 'close'].map(name => [name, Object.getOwnPropertyDescriptor(dialogPrototype, name)] as const)

function viewport(mobile = false) {
  const listeners = new Set<() => void>()
  const media = { matches: mobile, addEventListener: vi.fn((_event: string, listener: () => void) => listeners.add(listener)), removeEventListener: vi.fn((_event: string, listener: () => void) => listeners.delete(listener)) }
  vi.stubGlobal('matchMedia', vi.fn((query: string) => query === '(max-width: 680px)' ? media : { matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  return { media, resize(value: boolean) { act(() => { media.matches = value; listeners.forEach(listener => listener()) }) } }
}

beforeEach(() => {
  Object.defineProperties(dialogPrototype, {
    showModal: { configurable: true, value(this: HTMLDialogElement) { this.open = true } },
    close: { configurable: true, value(this: HTMLDialogElement) { this.open = false; this.dispatchEvent(new Event('close')) } },
  })
  setAccessToken('sesion-a')
  vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { locks: { request: (_name: string, _options: unknown, callback: () => Promise<unknown>) => callback() } }))
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })))
})
afterEach(() => {
  cleanup(); invalidatePrivateState(); vi.unstubAllGlobals(); vi.restoreAllMocks()
  for (const [name, descriptor] of dialogMethods) {
    if (descriptor) Object.defineProperty(dialogPrototype, name, descriptor)
    else Reflect.deleteProperty(dialogPrototype, name)
  }
})

describe('vista previa de la red', () => {
  it('abre la oferta exacta desde el título, la acción principal y otras ofertas privadas del comercio', async () => {
    const paths: string[] = []
    const base = '/api/v1/folders/guia/providers/p1/benefits/'
    vi.stubGlobal('fetch', vi.fn(async (input: URL | RequestInfo) => {
      const path = new URL(String(input)).pathname
      paths.push(path)
      if (path.endsWith('/network/')) return json(page())
      if (path === base) return json([{ id: 'b2', title: 'Otra oferta' }])
      const id = path === base + 'b1/' ? 'b1' : 'b2'
      return json({ id, title: 'Ficha ' + id, conditions: 'Reserva previa', valid_until: '2027-01-31' })
    }))
    render(<NetworkCanvas folderId="guia" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Local seguro: Paseo vigente' }))
    fireEvent.click(screen.getByRole('button', { name: 'Ver beneficios de este negocio' }))
    await screen.findByText('Otra oferta')
    for (const [name, id] of [['Paseo vigente', 'b1'], ['Ver beneficio completo', 'b1'], ['Otra oferta', 'b2']]) {
      const trigger = screen.getByRole('button', { name })
      fireEvent.click(trigger)
      const dialog = screen.getByRole('dialog')
      await within(dialog).findByText('Ficha ' + id)
      expect(paths.filter(path => path.startsWith(base)).at(-1)).toBe(base + id + '/')
      expect(within(dialog).getByText(/31 de enero de 2027/)).toBeTruthy()
      fireEvent.click(within(dialog).getByRole('button', { name: 'Cerrar detalle' }))
      expect(document.activeElement).toBe(trigger)
    }
    expect(paths.every(path => path.startsWith("/api/v1/folders/guia/") || path === "/api/v3/consumptions/activity/view/")).toBe(true)
    expect(paths.filter(path => path === "/api/v3/consumptions/activity/view/")).toHaveLength(3)
  })

  it('cancela la ficha de la lista móvil al cambiar de colaborador y descarta una respuesta tardía', async () => {
    viewport(true)
    let finish!: (value: Response) => void
    let signal: AbortSignal | null | undefined
    const revoke = vi.fn()
    vi.stubGlobal('fetch', vi.fn(async (input: URL | RequestInfo, init?: RequestInit) => {
      if (String(input).includes('/network/')) return json(page())
      signal = init?.signal
      return new Promise<Response>(resolve => { finish = resolve })
    }))
    const view = render(<NetworkCanvas folderId="guia" onAccessRevoked={revoke} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Paseo vigente' }))
    await screen.findByText('Consultando beneficio…')
    await waitFor(() => expect(finish).toBeTypeOf('function'))
    view.rerender(<NetworkCanvas folderId="nuevo" onAccessRevoked={revoke} />)
    await screen.findByRole('button', { name: 'Paseo vigente' })
    expect(signal?.aborted).toBe(true)
    await act(async () => finish(json({}, 403)))
    expect(revoke).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it.each([403, 404])('descarta la ficha privada si el detalle devuelve %s', async status => {
    const revoke = vi.fn()
    const change = vi.fn()
    vi.stubGlobal('fetch', vi.fn(async (input: URL | RequestInfo) =>
      String(input).includes('/network/') ? json(page()) : json({}, status)))
    render(<NetworkCanvas folderId="guia" onAccessRevoked={revoke} onSelectionChanged={change} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Local seguro: Paseo vigente' }))
    fireEvent.click(screen.getByRole('button', { name: 'Ver beneficio completo' }))
    await waitFor(() => expect(status === 403 ? revoke : change).toHaveBeenCalledOnce())
    expect(status === 403 ? change : revoke).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('abre el negocio público por teclado, enlaza la ficha y devuelve foco al cerrar', async () => {
    const user = userEvent.setup()
    const fetcher = vi.fn(async () => json(page()))
    vi.stubGlobal('fetch', fetcher)
    render(<NetworkCanvas />)
    const node = await screen.findByRole('button', { name: 'Local seguro: Paseo vigente' })
    node.focus()
    await user.keyboard('{Enter}')
    const preview = screen.getByRole('dialog', { name: 'Local seguro' })
    expect(node.getAttribute('aria-haspopup')).toBe('dialog')
    expect(within(preview).getByRole('heading', { name: 'Local seguro' })).toBe(document.activeElement)
    expect(within(preview).getByText(/Paseos/)).toBeTruthy()
    expect(within(preview).getByRole('link', { name: 'Paseo vigente' }).getAttribute('href')).toBe('/beneficios/b1')
    expect(within(preview).getByRole('link', { name: 'Ver beneficio completo' }).getAttribute('href')).toBe('/beneficios/b1')
    expect(fetcher).toHaveBeenCalledTimes(1)
    await user.click(within(preview).getByRole('button', { name: 'Cerrar vista previa' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(node)
  })

  it('devuelve el foco al título de la red si la revalidación retira el diálogo y su botón', async () => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    const fetcher = vi.fn(async () => json(page()))
    vi.stubGlobal('fetch', fetcher)
    render(<NetworkCanvas />)
    fireEvent.click(await screen.findByRole('button', { name: 'Local seguro: Paseo vigente' }))
    expect(screen.getByRole('dialog', { name: 'Local seguro' })).toBeTruthy()

    fireEvent(document, new Event('visibilitychange'))

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Red elegida' }))
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2))
    expect(await screen.findByRole('button', { name: 'Local seguro: Paseo vigente' })).toBeTruthy()
  })

  it('abre el mismo diálogo desde la lista móvil y devuelve foco al salir con Escape', async () => {
    viewport(true)
    vi.stubGlobal('fetch', vi.fn(async () => json(page())))
    render(<NetworkCanvas />)
    const list = screen.getByRole('list', { name: 'Negocios de esta página' })
    const node = await within(list).findByRole('button', { name: 'Local seguro: Paseo vigente' })
    expect(within(list).getByRole('link', { name: 'Paseo vigente' }).getAttribute('href')).toBe('/beneficios/b1')
    fireEvent.click(node)
    const preview = screen.getByRole('dialog', { name: 'Local seguro' })
    // Native Escape dispatches cancel; jsdom does not implement that default action.
    fireEvent(preview, new Event('cancel', { cancelable: true }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(node)
  })

  it('muestra la foto pública disponible sin pedir detalles ni credenciales', async () => {
    const mediaPath = '/api/v1/catalog/providers/p1/media/'
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:foto-publica')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
    const fetcher = vi.fn(async (...[input]: Parameters<typeof fetch>) => new URL(String(input)).pathname === mediaPath
      ? new Response('foto')
      : json(page([{ ...item, provider: { ...provider, image_url: mediaPath } }])))
    vi.stubGlobal('fetch', fetcher)
    render(<NetworkCanvas />)
    fireEvent.click(await screen.findByRole('button', { name: 'Local seguro: Paseo vigente' }))
    const preview = screen.getByRole('dialog', { name: 'Local seguro' })
    const photo = await within(preview).findByRole('img', { name: 'Imagen de Local seguro' })
    expect(photo.getAttribute('src')).toBe('blob:foto-publica')
    const paths = fetcher.mock.calls.map(([request]) => new URL(String(request)).pathname)
    expect(new Set(paths)).toEqual(new Set(['/api/v1/catalog/network/', mediaPath]))
    expect(fetcher.mock.calls.every(([, init]) => !new Headers(init?.headers).has('Authorization'))).toBe(true)
  })

  it('solo cierra al clicar el fondo, no dentro del diálogo ni al arrastrar hacia fuera', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(page())))
    render(<NetworkCanvas />)
    const node = await screen.findByRole('button', { name: 'Local seguro: Paseo vigente' })
    fireEvent.click(node)
    const preview = screen.getByRole('dialog', { name: 'Local seguro' })
    vi.spyOn(preview, 'getBoundingClientRect').mockReturnValue(new DOMRect(40, 40, 300, 300))
    const inside = { clientX: 60, clientY: 60, button: 0 }
    const outside = { clientX: 10, clientY: 10, button: 0 }
    const title = within(preview).getByRole('heading', { name: 'Local seguro' })
    const click = (target: HTMLElement, coords: MouseEventInit) => {
      fireEvent(target, new MouseEvent('pointerdown', { ...coords, bubbles: true }))
      fireEvent.click(target, coords)
    }
    click(title, inside)
    click(preview, inside)
    fireEvent(title, new MouseEvent('pointerdown', { ...inside, bubbles: true }))
    fireEvent.click(preview, outside)
    expect(screen.getByRole('dialog', { name: 'Local seguro' })).toBe(preview)
    click(preview, outside)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(node)
  })

  it('conserva la vista previa integrada si el navegador no admite diálogos modales', async () => {
    Reflect.deleteProperty(dialogPrototype, 'showModal')
    vi.stubGlobal('fetch', vi.fn(async () => json(page())))
    render(<NetworkCanvas />)
    fireEvent.click(await screen.findByRole('button', { name: 'Local seguro: Paseo vigente' }))
    const preview = screen.getByRole('region', { name: 'Vista previa de Local seguro' })
    expect(within(preview).getByRole('link', { name: 'Ver beneficio completo' }).getAttribute('href')).toBe('/beneficios/b1')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('adapta Red y Lista al ancho conservando página, resultados y foco sin selector manual', async () => {
    const screenSize = viewport()
    const fetcher = vi.fn(async (input: URL | RequestInfo) => new URL(String(input)).searchParams.get('page') === '2'
      ? json(page([{ ...item, provider: { ...provider, name: 'Último local' } }], { next: null, previous: 'prev' })) : json(page()))
    vi.stubGlobal('fetch', fetcher)
    render(<NetworkCanvas />)
    await screen.findByText('Local seguro')
    fireEvent.click(screen.getByRole('button', { name: 'Página siguiente' }))
    await screen.findByText('Último local')
    expect(screen.queryByRole('group', { name: 'Vista de la red' })).toBeNull()
    screen.getByRole('button', { name: 'Último local: Paseo vigente' }).focus()
    screenSize.resize(true)
    const list = screen.getByRole('list', { name: 'Negocios de esta página' })
    expect(within(list).getAllByRole('button')).toHaveLength(1)
    expect(within(list).getByText('Último local')).toBeTruthy()
    expect(screen.queryByText('Local seguro')).toBeNull()
    expect(document.activeElement).toBe(within(list).getByRole('button'))
    expect(screen.getByText('Página 2 de 2 · 16 negocios')).toBeTruthy()
    screenSize.resize(false)
    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('button', { name: 'Último local: Paseo vigente' })).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Último local: Paseo vigente' }))
  })

  it('inicia en lista móvil y retira su escucha al desmontarse', async () => {
    const screenSize = viewport(true)
    vi.stubGlobal('fetch', vi.fn(async () => json(page())))
    const { unmount, container } = render(<NetworkCanvas />)
    await screen.findByRole('list', { name: 'Negocios de esta página' })
    expect(screen.getAllByRole('button', { name: 'Local seguro: Paseo vigente' })).toHaveLength(1)
    expect(container.textContent).not.toMatch(/prestador|colaborador|carpeta|servidor/i)
    unmount()
    expect(screenSize.media.removeEventListener).toHaveBeenCalledWith('change', screenSize.media.addEventListener.mock.calls[0][1])
  })

  it('conserva la ficha seleccionada y devuelve foco al nodo vigente después de cambiar ancho', async () => {
    const screenSize = viewport()
    const fetcher = vi.fn(async () => json(page()))
    vi.stubGlobal('fetch', fetcher)
    render(<NetworkCanvas />)
    fireEvent.click(await screen.findByRole('button', { name: 'Local seguro: Paseo vigente' }))
    const heading = screen.getByRole('heading', { name: 'Local seguro' })
    screenSize.resize(true)
    expect(document.activeElement).toBe(heading)
    expect(screen.getByRole('dialog', { name: 'Local seguro' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar vista previa' }))
    const list = screen.getByRole('list', { name: 'Negocios de esta página' })
    expect(document.activeElement).toBe(within(list).getByRole('button'))
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('retira selección al cambiar página y no la restaura con una respuesta tardía', async () => {
    let finish!: (response: Response) => void
    vi.stubGlobal('fetch', vi.fn((input: URL | RequestInfo) => new URL(String(input)).searchParams.get('page') === '2'
      ? new Promise<Response>(resolve => { finish = resolve }) : Promise.resolve(json(page()))))
    render(<NetworkCanvas />)
    fireEvent.click(await screen.findByRole('button', { name: 'Local seguro: Paseo vigente' }))
    expect(screen.getByRole('dialog', { name: 'Local seguro' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Página siguiente' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    await act(async () => finish(json(page())))
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Página anterior' }))
    await screen.findByRole('button', { name: 'Local seguro: Paseo vigente' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('abre el callback privado sin solicitar detalles ni medios públicos', async () => {
    const open = vi.fn()
    const requests: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (input: URL | RequestInfo) => { requests.push(String(input)); return json(page()) }))
    render(<NetworkCanvas folderId="carpeta-a" onOpenProvider={open} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Local seguro: Paseo vigente' }))
    expect(screen.getByRole('region', { name: 'Vista previa de Local seguro' })).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(open).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Ver beneficios de este negocio' }))
    expect(open).toHaveBeenCalledWith('p1')
    expect(requests).toHaveLength(1)
    expect(requests.every(url => url.includes('/folders/carpeta-a/network/'))).toBe(true)
    expect(screen.queryByRole('link')).toBeNull()
  })

  it.each([401, 403, 404])('retira ficha y nodos al denegar la red privada con %s', async status => {
    let deny = false
    const revoked = vi.fn()
    vi.stubGlobal('fetch', vi.fn(async (input: URL | RequestInfo) => String(input).includes('/auth/') ? json({}, 401) : deny ? json({}, status) : json(page())))
    render(<NetworkCanvas folderId="carpeta-a" onAccessRevoked={revoked} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Local seguro: Paseo vigente' }))
    deny = true
    fireEvent.click(screen.getByRole('button', { name: 'Página siguiente' }))
    await waitFor(() => expect(revoked).toHaveBeenCalledTimes(1))
    expect(screen.queryByText('Local seguro')).toBeNull()
    expect(screen.queryByText('Paseo vigente')).toBeNull()
  })

  it('descarta la carpeta anterior y la sesión A al reemplazarlas', async () => {
    let finish!: (response: Response) => void
    const revoked = vi.fn()
    const available = vi.fn()
    vi.stubGlobal('fetch', vi.fn((input: URL | RequestInfo) => String(input).includes('/carpeta-a/')
      ? new Promise<Response>(resolve => { finish = resolve }) : Promise.resolve(json(page([{ ...item, provider: { ...provider, name: 'Cuenta B' } }])))))
    const view = render(<NetworkCanvas folderId="carpeta-a" onAccessRevoked={revoked} onAvailabilityChange={available} />)
    invalidatePrivateState(); setAccessToken('sesion-b')
    view.rerender(<NetworkCanvas folderId="carpeta-b" onAccessRevoked={revoked} onAvailabilityChange={available} />)
    await screen.findByText('Cuenta B')
    await act(async () => finish(json(page([], { count: 0 }))))
    expect(screen.queryByText('Local seguro')).toBeNull()
    expect(revoked).not.toHaveBeenCalled()
    expect(available.mock.calls).toEqual([[true]])
  })

  it('la lectura pública no modifica la disponibilidad de recomendaciones privadas', async () => {
    const available = vi.fn()
    vi.stubGlobal('fetch', vi.fn(async () => json(page([], { count: 0 }))))
    render(<NetworkCanvas onAvailabilityChange={available} />)
    await screen.findByText('Pronto habrá negocios con beneficios para mostrar.')
    expect(available).not.toHaveBeenCalled()
  })

  it.each([true, false])('revalida un medio 404, diferenciando archivo ausente de acceso retirado (%s)', async authorized => {
    let networkCalls = 0
    const requests: string[] = []
    const revoked = vi.fn()
    const withPhoto = { ...item, provider: { ...provider, image_url: '/api/v1/folders/carpeta-a/providers/p1/media/' } }
    vi.stubGlobal('fetch', vi.fn(async (input: URL | RequestInfo) => {
      const url = String(input); requests.push(url)
      if (url.includes('/media/')) return json({}, 404)
      networkCalls++
      return networkCalls > 1 && !authorized ? json({}, 403) : json(page([withPhoto]))
    }))
    render(<NetworkCanvas folderId="carpeta-a" onAccessRevoked={revoked} />)
    await waitFor(() => expect(networkCalls).toBe(2))
    if (authorized) {
      fireEvent.click(await screen.findByRole('button', { name: 'Local seguro: Paseo vigente' }))
      expect(screen.getByRole('region', { name: 'Vista previa de Local seguro' })).toBeTruthy()
      expect(revoked).not.toHaveBeenCalled()
    } else {
      await waitFor(() => expect(revoked).toHaveBeenCalledTimes(1))
      expect(screen.queryByText('Local seguro')).toBeNull()
    }
    expect(requests.filter(url => url.includes('/media/'))).toHaveLength(1)
    expect(requests.some(url => url.includes('/catalog/'))).toBe(false)
  })

  it('presenta error recuperable y respeta resultados vacíos', async () => {
    let failure = true
    vi.stubGlobal('fetch', vi.fn(async () => failure ? json({}, 503) : json(page([], { count: 0, next: null }))))
    render(<NetworkCanvas />)
    await screen.findByRole('alert')
    failure = false
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    await screen.findByText('Pronto habrá negocios con beneficios para mostrar.')
    expect(screen.queryByRole('button', { name: 'Página siguiente' })).toBeNull()
  })

  it('mantiene la pausa con ficha abierta aun después de salir foco y hover, y reanuda al cerrar', async () => {
    const originalTimeout = window.setTimeout.bind(window)
    const originalClear = window.clearTimeout.bind(window)
    const scheduled: Array<() => void> = []
    const cleared = vi.fn()
    vi.spyOn(window, 'setTimeout').mockImplementation(((handler: TimerHandler, delay?: number, ...args: unknown[]) => {
      if (delay === 10000) { scheduled.push(handler as () => void); return 765 }
      return originalTimeout(handler, delay, ...args)
    }) as typeof window.setTimeout)
    vi.spyOn(window, 'clearTimeout').mockImplementation((id?: number) => { if (id === 765) cleared(); else originalClear(id) })
    vi.stubGlobal('fetch', vi.fn(async () => json(page())))
    const { container } = render(<NetworkCanvas />)
    const node = await screen.findByRole('button', { name: 'Local seguro: Paseo vigente' })
    await waitFor(() => expect(scheduled).toHaveLength(1))
    fireEvent.click(node)
    expect(cleared).toHaveBeenCalledTimes(1)
    const section = container.querySelector('section')!
    fireEvent.mouseLeave(section)
    fireEvent.blur(document.activeElement!, { relatedTarget: document.body })
    expect(scheduled).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar vista previa' }))
    expect(document.activeElement).toBe(node)
    expect(scheduled).toHaveLength(1)
    fireEvent.blur(node, { relatedTarget: document.body })
    await waitFor(() => expect(scheduled).toHaveLength(2))
  })

  it('desmonta la ficha al cambiar carpeta o cuenta sin restaurarla al regresar', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(page())))
    const view = render(<NetworkCanvas folderId="carpeta-a" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Local seguro: Paseo vigente' }))
    view.rerender(<NetworkCanvas folderId="carpeta-b" />)
    expect(screen.queryByRole('region', { name: /Vista previa/ })).toBeNull()
    await screen.findByRole('button', { name: 'Local seguro: Paseo vigente' })
    view.rerender(<NetworkCanvas folderId="carpeta-a" />)
    await screen.findByRole('button', { name: 'Local seguro: Paseo vigente' })
    expect(screen.queryByRole('region', { name: /Vista previa/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Local seguro: Paseo vigente' }))
    invalidatePrivateState(); setAccessToken('sesion-b')
    view.rerender(<NetworkCanvas folderId="carpeta-a" />)
    expect(screen.queryByRole('region', { name: /Vista previa/ })).toBeNull()
    await screen.findByRole('button', { name: 'Local seguro: Paseo vigente' })
    expect(screen.queryByRole('region', { name: /Vista previa/ })).toBeNull()
  })

  it('revoca los blobs visibles y tardíos al cambiar página', async () => {
    let finishBlob!: (blob: Blob) => void
    const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:foto-segura')
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
    const withPhoto = { ...item, provider: { ...provider, image_url: '/api/v1/folders/carpeta-a/providers/p1/media/' } }
    let mediaCount = 0
    vi.stubGlobal('fetch', vi.fn(async (input: URL | RequestInfo) => {
      const url = String(input)
      if (url.includes('/media/')) {
        mediaCount++
        return mediaCount === 1 ? new Response('foto') : { ok: true, status: 200, blob: () => new Promise<Blob>(resolve => { finishBlob = resolve }) } as Response
      }
      return json(url.includes('page=2') ? page([], { next: null }) : page([withPhoto]))
    }))
    const { container } = render(<NetworkCanvas folderId="carpeta-a" />)
    const node = await screen.findByRole('button', { name: 'Local seguro: Paseo vigente' })
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1))
    fireEvent.click(node)
    await waitFor(() => expect(finishBlob).toBeTypeOf('function'))
    fireEvent.click(screen.getByRole('button', { name: 'Página siguiente' }))
    expect(revoke).toHaveBeenCalledWith('blob:foto-segura')
    await act(async () => finishBlob(new Blob(['foto tardía'])))
    expect(create).toHaveBeenCalledTimes(2)
    expect(revoke).toHaveBeenCalledTimes(2)
    expect(container.querySelector('img[src^="blob:"]')).toBeNull()
  })

  it.each([401, 403])('denegación vigente del medio %s retira toda la red y propaga una vez', async status => {
    const revoked = vi.fn()
    vi.stubGlobal('fetch', vi.fn(async (input: URL | RequestInfo) => {
      const url = String(input)
      return url.includes('/network/') ? json(page([{ ...item, provider: { ...provider, image_url: '/api/v1/folders/carpeta-a/providers/p1/media/' } }])) : json({}, status)
    }))
    render(<NetworkCanvas folderId="carpeta-a" onAccessRevoked={revoked} />)
    await waitFor(() => expect(revoked).toHaveBeenCalledTimes(1))
    expect(screen.queryByText('Local seguro')).toBeNull()
    expect(screen.queryByText('Paseo vigente')).toBeNull()
  })

})

describe('geometría de Red Llave Extra', () => {
  const shop = (id: string) => ({ ...item, provider: { ...provider, id, name: id } })
  it('mantiene dos centros, cierra el perímetro y excluye huecos de la última página', async () => {
    const centers = [shop('Sur'), shop('Norte')]
    vi.stubGlobal('fetch', vi.fn(async (url: RequestInfo | URL) => {
      const last = String(url).includes('page=2')
      return json(page(last ? [shop('Último')] : Array.from({length: 8}, (_, i) => shop('Local ' + i)),
        { count: 11, centers, next: last ? null : 'next' }))
    }))
    const { container } = render(<NetworkCanvas folderId="guia" />)
    await screen.findByText('Local 0')
    expect(container.querySelectorAll('.network-hub button')).toHaveLength(2)
    expect(container.querySelectorAll('.network-rim')).toHaveLength(8)
    expect(container.querySelectorAll('.network-spoke')).toHaveLength(8)
    fireEvent.click(screen.getByRole('button', { name: 'Página siguiente' }))
    await screen.findByText('Último')
    expect(container.querySelectorAll('.network-hub button')).toHaveLength(2)
    expect(container.querySelectorAll('.network-rim')).toHaveLength(0)
    expect(container.querySelectorAll('.network-spoke')).toHaveLength(1)
    expect(screen.getByText('Página 2 de 2 · 11 negocios')).toBeTruthy()
  })

  it('abre como lista móvil con el centro primero y permite explorar la red sin recargar', async () => {
    viewport(true)
    const fetcher = vi.fn(async () => json(page([shop('Café'), shop('Hotel')], { centers: [shop('Guía')], count: 3, next: null })))
    vi.stubGlobal('fetch', fetcher)
    const { container } = render(<NetworkCanvas folderId="guia" />)
    await screen.findByText('Hotel')
    expect(screen.getAllByRole('listitem')[0].textContent).toContain('Guía')
    fireEvent.click(screen.getByRole('button', { name: 'Ver red' }))
    expect(container.querySelectorAll('.network-rim')).toHaveLength(1)
    expect(container.querySelectorAll('.network-hub button')).toHaveLength(1)
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
})

it('consulta únicamente beneficios privados del negocio elegido y retira la red si pierde el permiso', async () => {
  let denied = false
  const revoke = vi.fn()
  const fetcher = vi.fn(async (input: URL | RequestInfo) => {
    const path = new URL(String(input)).pathname
    if (path === '/api/v1/folders/guia/network/') return json(page())
    if (path === '/api/v1/folders/guia/providers/p1/benefits/') {
      return denied ? json({}, 403) : json([{ id: 'b1', title: 'Paseo vigente', conditions: 'Viernes por la tarde' }])
    }
    throw new Error('Lectura inesperada')
  })
  vi.stubGlobal('fetch', fetcher)
  render(<NetworkCanvas folderId="guia" onAccessRevoked={revoke} />)
  for (const revoked of [false, true]) {
    denied = revoked
    fireEvent.click(await screen.findByRole('button', { name: 'Local seguro: Paseo vigente' }))
    fireEvent.click(screen.getByRole('button', { name: 'Ver beneficios de este negocio' }))
    if (!revoked) {
      await screen.findByText('Viernes por la tarde')
      fireEvent.click(screen.getByRole('button', { name: 'Cerrar vista previa' }))
    }
  }
  await waitFor(() => expect(revoke).toHaveBeenCalledTimes(1))
  expect(screen.queryByText('Local seguro')).toBeNull()
})

it('vuelve a la primera página si la última desaparece al fijar un centro, sin revocar el QR', async () => {
  let first = true
  const revoke = vi.fn()
  const center = { ...item, provider: { ...provider, id: 'centro', name: 'Puerto' } }
  let finish!: () => void
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    if (String(input).includes('page=2')) {
      first = false
      return new Promise<Response>(resolve => { finish = () => resolve(json({}, 404)) })
    }
    return json(page([item], { centers: [center], count: first ? 10 : 2, next: first ? 'next' : null }))
  }))
  render(<NetworkCanvas folderId="guia" heading="Red Llave Extra" onAccessRevoked={revoke} />)
  await screen.findByText('Puerto')
  fireEvent.click(screen.getByRole('button', { name: 'Página siguiente' }))
  await waitFor(() => expect(finish).toBeTypeOf('function'))
  expect(screen.getByText('Puerto')).toBeTruthy()
  expect(screen.queryByText('Local seguro')).toBeNull()
  await act(async () => finish())
  await screen.findByText('Página 1 de 1 · 2 negocios')
  expect(revoke).not.toHaveBeenCalled()
})

it('revalida la selección cuando se retiró un comercio sin bloquear al resto', async () => {
  const change = vi.fn()
  const revoke = vi.fn()
  vi.stubGlobal('fetch', vi.fn(async (input: URL | RequestInfo) =>
    String(input).includes('/network/') ? json(page()) : json({}, 404)))
  render(<NetworkCanvas folderId="guia" onSelectionChanged={change} onAccessRevoked={revoke} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Local seguro: Paseo vigente' }))
  fireEvent.click(screen.getByRole('button', { name: 'Ver beneficios de este negocio' }))
  await waitFor(() => expect(change).toHaveBeenCalledTimes(1))
  expect(revoke).not.toHaveBeenCalled()
  expect(screen.queryByRole('region', { name: /Vista previa/ })).toBeNull()
})
