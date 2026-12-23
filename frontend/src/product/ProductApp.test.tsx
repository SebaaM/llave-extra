import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import userEvent from '@testing-library/user-event'
import { StrictMode } from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

const json = (body: unknown, status = 200) => new Response(body === null ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const setUrl = (path: string, hash = '') => window.history.replaceState({}, '', `${path}${hash}`)
const tourist = { id: 804, email: 'viajera@example.test', role: 'TOURIST', email_verified: true }
const nativeLocks = Object.getOwnPropertyDescriptor(navigator, 'locks')

function mockTouristAuth(url: string) {
  if (url.endsWith('/auth/csrf/')) return json({ csrfToken: 'csrf-producto' })
  if (url.endsWith('/auth/refresh/')) return json({ access: 'access-demo' })
  if (url.endsWith('/auth/me/')) return json(tourist)
}

async function submitLogin(email: string) {
  fireEvent.change(await screen.findByLabelText('Email'), { target: { value: email } })
  fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: 'Clave-segura-987!' } })
  fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }))
}

beforeEach(() => {
  cleanup()
  sessionStorage.clear()
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: { request: (_name: string, _options: unknown, callback: () => Promise<unknown>) => Promise.resolve(callback()) },
  })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  if (nativeLocks) Object.defineProperty(navigator, 'locks', nativeLocks)
  else Reflect.deleteProperty(navigator, 'locks')
})

async function prepareApp(path: string, fragment = '') {
  setUrl(path, fragment)
  const intents = await import('./qr-intent')
  intents.setReferralToken(path === '/referencia' ? new URLSearchParams(fragment.slice(1)).get('token') : null)
  intents.setConsumptionToken(path === '/consumo' ? new URLSearchParams(fragment.slice(1)).get('token') : null)
  const apiClient = await import('./api')
  apiClient.invalidatePrivateState()
  const fragmentToken = new URLSearchParams(fragment.slice(1)).get('token')
  intents.setVerifyToken(path === '/verificar-email' ? fragmentToken : null)
  intents.setResetToken(path === '/restablecer-clave' ? fragmentToken : null)
  if (fragmentToken) window.history.replaceState(window.history.state, '', `${path}${window.location.search}`)
  const { default: ProductApp } = await import('./ProductApp')
  return ProductApp
}

it.each([
  [401, 'Correo o contraseña incorrectos'],
  [200, 'Tu sesión venció. Ingresá de nuevo para continuar.'],
])('distingue el rechazo de credenciales (%i) de una sesión inválida después del ingreso', async (status, message) => {
  vi.stubGlobal('fetch', vi.fn(async (input: URL | RequestInfo) => {
    const url = String(input)
    if (url.endsWith('/auth/csrf/')) return json({ csrfToken: 'csrf-producto' })
    if (url.endsWith('/auth/login/')) return json({ access: 'access-demo' }, status)
    if (url.endsWith('/auth/me/') || url.endsWith('/auth/refresh/')) return json({}, 401)
    return json({}, 404)
  }))
  const ProductApp = await prepareApp('/ingresar')
  render(<ProductApp />)
  await submitLogin('viajera@example.test')
  expect(await screen.findByText(message, { exact: true })).toBeTruthy()
})

describe('Enlace de comisión desde email', () => {
  it.each([
    ['PROVIDER', '/prestador/consumos-referidos', '/api/v1/provider/commissions/'],
    ['COLLABORATOR', '/colaborador/comisiones', '/api/v1/collaborator/commissions/'],
  ])('abre los mensajes de %s tras entrar', async (role, base, apiBase) => {
    const id = '550e8400-e29b-41d4-a716-446655440000'
    const path = `${base}/${id}/mensajes`
    const account = { ...tourist, role }
    const reads: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (input: URL | RequestInfo) => {
      const url = String(input)
      if (url.endsWith('/auth/csrf/')) return json({ csrfToken: 'csrf-producto' })
      if (url.endsWith('/auth/refresh/')) return json({}, 401)
      if (url.endsWith('/auth/login/')) return json({ access: 'access-role' })
      if (url.endsWith('/auth/me/')) return json(account)
      if (url.includes(`${apiBase}${id}/messages/?`)) {
        reads.push(url)
        return json({ count: 0, next: null, previous: null, results: [], can_write: true, unread_count: 0 })
      }
      return json({}, 404)
    }))
    const ProductApp = await prepareApp(path)
    render(<ProductApp />)
    const gate = await screen.findByRole('main', { name: '' })
    const loginLink = within(gate).getByRole('link', { name: 'Ingresar' })
    expect(reads).toHaveLength(0)
    setUrl(loginLink.getAttribute('href')!)
    window.dispatchEvent(new PopStateEvent('popstate'))
    await submitLogin(tourist.email)
    expect(await screen.findByRole('heading', { name: 'Mensajes de la comisión' })).toBeTruthy()
    expect(await screen.findByText('Todavía no hay mensajes en esta comisión.')).toBeTruthy()
    expect(window.location.pathname).toBe(path)
    expect(reads).toHaveLength(1)
  })
})

describe('Navegación del Cliente', () => {
  it.each([false, true])('abre la red general sin leer información privada (sesión: %s)', async signedIn => {
    const calls: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (input: URL | RequestInfo) => {
      const url = String(input)
      calls.push(url)
      if (!signedIn && url.endsWith('/auth/refresh/')) return json({}, 401)
      if (url.includes('/catalog/network/')) return json({
        count: 0, results: [], next: null, previous: null,
        presentation: { title: 'Comercios de Ushuaia', theme: 'SAND', background: 'BEAGLE', page_size: 12, city: 'Ushuaia' },
      })
      return mockTouristAuth(url) ?? json({}, 404)
    }))
    const ProductApp = await prepareApp('/red')
    render(<ProductApp />)
    await screen.findByRole('heading', { name: 'Red Llave Extra', level: 1 })
    await waitFor(() => expect(calls.some(url => url.includes('/catalog/network/'))).toBe(true))
    const link = within(screen.getByRole('banner')).getByRole('link', { name: 'Red Llave Extra' })
    expect(link.getAttribute('aria-current')).toBe('page')
    expect(link.getAttribute('href')).toBe('/red')
    expect(calls.some(url => /\/folders\/|\/v1\/me\//.test(url))).toBe(false)
  })

  it('mantiene un único escáner como acción primaria de la navegación de escritorio', async () => {
    vi.stubGlobal('matchMedia', vi.fn((media: string) => ({
      media, matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn(),
    })))
    vi.stubGlobal('fetch', vi.fn(async (input: URL | RequestInfo) => mockTouristAuth(String(input)) ?? json({}, 404)))
    const ProductApp = await prepareApp('/beneficios')
    render(<ProductApp />)
    const scan = await screen.findByRole('button', { name: 'Escanear QR' }, { timeout: 5000 })
    const nav = screen.getByRole('navigation', { name: 'Navegación principal' })
    expect(nav.classList.contains('client-navigation-desktop')).toBe(true)
    expect(within(nav).getByRole('button', { name: 'Escanear QR' })).toBe(scan)
    expect(screen.getAllByRole('button', { name: 'Escanear QR' })).toHaveLength(1)
    fireEvent.click(scan)
    expect(screen.getByRole('dialog', { name: 'Escanear QR' })).toBeTruthy()
  })

  it.each(['/consumo', '/referencia'])('abre el recorrido existente desde el escáner: %s', async path => {
    vi.stubGlobal('fetch', vi.fn(async (input: URL | RequestInfo) => {
      const url = String(input)
      const auth = mockTouristAuth(url)
      if (auth) return auth
      if (url.endsWith('/me/folders/')) return json({ folders: [] })
      return json({}, 404)
    }))
    const ProductApp = await prepareApp('/tienda')
    render(<ProductApp />)
    fireEvent.click(await screen.findByRole('button', { name: 'Escanear QR' }))
    const dialog = screen.getByRole('dialog', { name: 'Escanear QR' })
    fireEvent.change(within(dialog).getByLabelText('Enlace del QR'), { target: { value: `${window.location.origin}${path}#token=qr-de-prueba` } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Abrir enlace' }))
    expect(window.location.pathname).toBe(path)
    expect(window.location.hash).toBe('')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement?.tagName).toBe('H1')
    const intents = await import('./qr-intent')
    if (path === '/consumo') {
      expect(intents.consumptionToken).toBe('qr-de-prueba')
      expect(screen.getByLabelText(/PIN/)).toBeTruthy()
    }
  })

  it.each([false, true])('abre la tienda pública sin consultar saldo ni operaciones (sesión: %s)', async signedIn => {
    const calls: string[] = []
    const id = '550e8400-e29b-41d4-a716-446655440000'
    const product = { id, name: 'Faro del Beagle', description: '', category: null, stock: 1, price_money: '100.00', price_credits: null, image_url: null }
    vi.stubGlobal('fetch', vi.fn(async (input: URL | RequestInfo) => {
      const url = String(input)
      calls.push(url)
      if (url.endsWith('/shop/catalog/')) return json({ categories: [], pickup: null })
      if (url.includes('/shop/products/?')) return json({ count: 1, next: null, previous: null, results: [product] })
      if (url.endsWith(`/shop/products/${id}/`)) return json(product)
      if (url.endsWith('/auth/csrf/')) return json({ csrfToken: 'csrf-producto' })
      if (url.endsWith('/auth/refresh/')) return signedIn ? json({ access: 'access-demo' }) : json({}, 401)
      if (url.endsWith('/auth/me/')) return json(tourist)
      if (url.endsWith('/me/folders/')) return json({ folders: [] })
      return json({}, 404)
    }))
    const ProductApp = await prepareApp('/tienda')
    render(<ProductApp />)
    expect(screen.getByRole('heading', { name: /Un pedacito del fin/ })).toBeTruthy()
    if (signedIn) await screen.findByText(tourist.email)
    else await waitFor(() => expect(calls.some(url => url.endsWith('/auth/refresh/'))).toBe(true))
    expect(calls.filter(url => /\/me\/(wallet|progress|consumptions)\//.test(url))).toEqual([])
    fireEvent.click(await screen.findByRole('link', { name: 'Ver Faro del Beagle' }))
    await screen.findByRole('heading', { name: 'Faro del Beagle' })
    expect(window.location.pathname).toBe(`/tienda/${id}`)
    expect(calls.filter(url => /\/me\/(wallet|progress|consumptions)\//.test(url))).toEqual([])
  })

  it('anuncia el contenido de Cuenta después de navegar desde el menú con teclado', async () => {
    const keyboard = userEvent.setup()
    vi.stubGlobal('fetch', vi.fn(async (input: URL | RequestInfo) => {
      const url = String(input)
      const auth = mockTouristAuth(url)
      if (auth) return auth
      if (url.endsWith('/me/folders/')) return json({ folders: [] })
      return json({}, 404)
    }))
    const ProductApp = await prepareApp('/tienda')
    render(<ProductApp />)
    await screen.findByText(tourist.email)
    const titlesAtFocus: Array<string | null | undefined> = []
    const listener = (event: FocusEvent) => {
      if ((event.target as HTMLElement).tagName === 'H1') {
        titlesAtFocus.push((event.target as HTMLElement).textContent)
      }
    }
    document.addEventListener('focusin', listener)
    try {
      screen.getByText('Menú').focus()
      await keyboard.keyboard('{Enter}')
      await keyboard.tab()
      await keyboard.tab()
      await keyboard.keyboard('{Enter}')
      expect(window.location.pathname).toBe('/perfil')
      expect(screen.getByRole('heading', { name: tourist.email })).toBeTruthy()
      expect(document.activeElement).toBe(screen.getByRole('heading', { name: tourist.email }))
      expect(titlesAtFocus).toEqual([tourist.email])
    } finally { document.removeEventListener('focusin', listener) }
  })
})

describe('Sesión y cuenta del Cliente', () => {
  it('carga Mi viaje una vez al restaurar y vuelve a consultar al regresar', async () => {
    let finishMe!: (response: Response) => void
    const reads: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (input: URL | RequestInfo) => {
      const url = new URL(String(input), window.location.origin).pathname
      if (url === '/api/v1/auth/me/') return new Promise<Response>(resolve => { finishMe = resolve })
      const auth = mockTouristAuth(url)
      if (auth) return auth
      if (url === '/api/v1/me/folders/') return json({ folders: [] })
      if (/^\/api\/v1\/me\/(wallet|progress|consumptions)\/$/.test(url) || url === '/api/v1/auth/profile/') reads.push(url)
      if (url === '/api/v1/me/wallet/') return json({ balance: 777, redemptions_frozen: false })
      if (url === '/api/v1/me/progress/') return json({ total: 2, target: 5, completed: false })
      if (url === '/api/v1/me/consumptions/') return json([])
      if (url === '/api/v1/auth/profile/') return json({ first_name: 'Ana', last_name: 'López', complete: true })
      return json({}, 404)
    }))

    const ProductApp = await prepareApp('/mi-viaje')
    render(<ProductApp />)
    await waitFor(() => expect(finishMe).toBeTypeOf('function'))
    await act(async () => finishMe(json(tourist)))
    expect(within(await screen.findByRole('region', { name: 'Créditos disponibles' })).getByText('777')).toBeTruthy()
    expect(await screen.findByRole('heading', { name: 'Ana López' })).toBeTruthy()
    const paths = [...['wallet', 'progress', 'consumptions'].map(resource => `/api/v1/me/${resource}/`), '/api/v1/auth/profile/']
    expect([...reads].sort()).toEqual([...paths].sort())

    await act(async () => { setUrl('/tienda'); window.dispatchEvent(new PopStateEvent('popstate')) })
    expect([...reads].sort()).toEqual([...paths].sort())
    await act(async () => { setUrl('/mi-viaje'); window.dispatchEvent(new PopStateEvent('popstate')) })
    expect([...reads].sort()).toEqual([...paths, ...paths].sort())
  })

  it('vacía el estado de A al entrar con B y antes de esperar el logout remoto', async () => {
    let accountB = false
    let finishLogin!: (response: Response) => void
    let finishLogout!: (response: Response) => void
    const calls: string[] = []
    vi.stubGlobal('fetch', vi.fn((input: URL | RequestInfo) => {
      const url = String(input)
      calls.push(url)
      if (url.endsWith('/auth/csrf/')) return Promise.resolve(json({ csrfToken: 'csrf-producto' }))
      if (url.endsWith('/auth/refresh/')) return Promise.resolve(json({ access: 'access-a' }))
      if (url.endsWith('/auth/me/')) return Promise.resolve(json(accountB
        ? { ...tourist, id: 805, email: 'b@example.test' }
        : { ...tourist, id: 804, email: 'a@example.test' }))
      if (url.endsWith('/auth/login/')) {
        accountB = true
        return new Promise<Response>(resolve => { finishLogin = resolve })
      }
      if (url.endsWith('/auth/logout/')) return new Promise<Response>(resolve => { finishLogout = resolve })
      if (url.endsWith('/me/folders/')) return Promise.resolve(json({ folders: accountB ? [] : [{ collaborator_id: 'folder-a-private', granted_at: '2026-10-18T00:00:00Z' }] }))
      if (url.endsWith('/me/wallet/')) return Promise.resolve(json({ balance: accountB ? 22 : 777, redemptions_frozen: false }))
      if (url.endsWith('/me/progress/')) return Promise.resolve(json({ total: accountB ? 0 : 2, target: 5, completed: false }))
      if (url.endsWith('/me/consumptions/')) return Promise.resolve(json([]))
      return Promise.resolve(json({}, 404))
    }))

    const ProductApp = await prepareApp('/tienda')
    render(<ProductApp />)
    await screen.findByText('a@example.test')
    expect(calls.filter(url => /\/me\/(wallet|progress|consumptions)\//.test(url))).toHaveLength(0)
    await act(async () => {
      setUrl('/mi-viaje')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    await screen.findByRole('heading', { name: 'Tu pasaporte local.' })
    const creditsA = await screen.findByRole('region', { name: 'Créditos disponibles' })
    await waitFor(() => expect(within(creditsA).getByText('777')).toBeTruthy())
    for (const resource of ['wallet', 'progress', 'consumptions']) {
      expect(calls.filter(url => url.endsWith(`/me/${resource}/`))).toHaveLength(1)
    }
    expect(calls.some(url => /\/folders\/[^/]+\/(providers|network)\//.test(url))).toBe(false)
    expect(screen.getByRole('navigation', { name: 'Tu viaje' })).toBeTruthy()

    const tripCallsBeforeHome = calls.filter(url => /\/me\/(wallet|progress|consumptions)\//.test(url)).length
    setUrl('/')
    window.dispatchEvent(new PopStateEvent('popstate'))
    await screen.findByRole('heading', { name: 'Un viaje que deja huella.' })
    expect(screen.queryByRole('region', { name: 'Resumen de Mi viaje' })).toBeNull()
    expect(screen.queryByText('777')).toBeNull()
    expect(calls.filter(url => /\/me\/(wallet|progress|consumptions)\//.test(url))).toHaveLength(tripCallsBeforeHome)

    setUrl('/ingresar')
    window.dispatchEvent(new PopStateEvent('popstate'))
    await screen.findByRole('heading', { name: 'Qué bueno verte' })
    expect(screen.queryByRole('navigation', { name: 'Tu viaje' })).toBeNull()
    const qr = await import('./qr-intent')
    qr.setConsumptionToken('qr-de-prueba')
    await submitLogin('b@example.test')
    await waitFor(() => expect(finishLogin).toBeTypeOf('function'))
    expect(screen.queryByText('a@example.test')).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Prestador privado de A' })).toBeNull()
    finishLogin(json({ access: 'access-b' }))
    await screen.findByText('Lo descubrí por mi cuenta')
    expect(screen.queryByRole('navigation', { name: 'Tu viaje' })).toBeNull()
    expect(screen.queryByText('Carpeta · folder-a')).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Prestador privado de A' })).toBeNull()

    setUrl('/')
    window.dispatchEvent(new PopStateEvent('popstate'))
    await screen.findByRole('heading', { name: 'Un viaje que deja huella.' })
    expect(screen.queryByRole('region', { name: 'Resumen de Mi viaje' })).toBeNull()
    expect(screen.queryByText('777')).toBeNull()

    setUrl('/mi-viaje')
    window.dispatchEvent(new PopStateEvent('popstate'))
    await screen.findByRole('heading', { name: 'Tu pasaporte local.' })
    const creditsB = await screen.findByRole('region', { name: 'Créditos disponibles' })
    await waitFor(() => expect(within(creditsB).getByText('22')).toBeTruthy())
    expect(screen.queryByText('777')).toBeNull()
    expect(screen.getByRole('navigation', { name: 'Tu viaje' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Salir' }))
    expect(screen.queryByText('777')).toBeNull()
    expect(screen.queryByText('b@example.test')).toBeNull()
    expect(screen.queryByRole('navigation', { name: 'Tu viaje' })).toBeNull()
    await waitFor(() => expect(calls.some(url => url.endsWith('/auth/logout/'))).toBe(true))
    expect(finishLogout).toBeTypeOf('function')
    finishLogout(json(null, 204))
  })

  it('retira los sellos de A y descarta su historial tardío después de entrar con B', async () => {
    let accountB = false
    let historyReadsA = 0
    let profileReadsA = 0
    let profileSignalA: AbortSignal | null | undefined
    let finishHistoryA!: (response: Response) => void
    let finishProfileA!: (response: Response) => void
    const visitA = { id: 'visit-a', provider_id: 'p-a', provider_name: 'Comercio de la cuenta A', collaborator_id: null, award: 777, state: 'VALID', created_at: '2026-10-18T12:00:00Z' }
    const visitB = { ...visitA, id: 'visit-b', provider_id: 'p-b', provider_name: 'Comercio de la cuenta B', award: 22 }
    vi.stubGlobal('fetch', vi.fn((input: URL | RequestInfo, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/auth/csrf/')) return Promise.resolve(json({ csrfToken: 'csrf-producto' }))
      if (url.endsWith('/auth/refresh/')) return Promise.resolve(json({ access: 'access-a' }))
      if (url.endsWith('/auth/me/')) return Promise.resolve(json(accountB ? { ...tourist, id: 805, email: 'b@example.test' } : tourist))
      if (url.endsWith('/auth/login/')) { accountB = true; return Promise.resolve(json({ access: 'access-b' })) }
      if (url.endsWith('/me/folders/')) return Promise.resolve(json({ folders: [] }))
      if (url.endsWith('/me/wallet/')) return Promise.resolve(json({ balance: accountB ? 22 : 777, redemptions_frozen: false }))
      if (url.endsWith('/me/progress/')) return Promise.resolve(json({ total: accountB ? 1 : 2, target: 5, completed: false }))
      if (url.endsWith('/auth/profile/')) {
        if (accountB) return Promise.resolve(json({ first_name: 'Nombre', last_name: 'de B', complete: true }))
        profileReadsA += 1
        if (profileReadsA === 1) return Promise.resolve(json({ first_name: 'Nombre', last_name: 'de A', complete: true }))
        profileSignalA = init?.signal
        return new Promise<Response>(resolve => { finishProfileA = resolve })
      }
      if (url.endsWith('/me/consumptions/')) {
        if (accountB) return Promise.resolve(json([visitB]))
        historyReadsA += 1
        if (historyReadsA === 1) return Promise.resolve(json([visitA]))
        return new Promise<Response>(resolve => { finishHistoryA = resolve })
      }
      return Promise.resolve(json({}, 404))
    }))
    const ProductApp = await prepareApp('/mi-viaje')
    render(<ProductApp />)
    await screen.findByRole('button', { name: new RegExp(visitA.provider_name) })
    await screen.findByRole('heading', { name: 'Nombre de A' })
    fireEvent.click(screen.getByRole('button', { name: 'Historial' }))
    fireEvent.click(screen.getByRole('button', { name: 'Actualizar' }))
    await waitFor(() => expect(finishHistoryA).toBeTypeOf('function'))
    await waitFor(() => expect(finishProfileA).toBeTypeOf('function'))
    await act(async () => { setUrl('/ingresar'); window.dispatchEvent(new PopStateEvent('popstate')) })
    expect(profileSignalA?.aborted).toBe(true)
    await screen.findByRole('heading', { name: 'Qué bueno verte' })
    await submitLogin('b@example.test')
    await screen.findByRole('button', { name: new RegExp(visitB.provider_name) })
    await screen.findByRole('heading', { name: 'Nombre de B' })
    await act(async () => finishProfileA(json({ first_name: 'Nombre tardío', last_name: 'de A', complete: true })))
    expect(screen.queryByText('Nombre tardío de A')).toBeNull()
    expect(screen.queryByText('Nombre de A')).toBeNull()
    expect(screen.queryByText(visitA.provider_name)).toBeNull()
    expect(screen.queryByText('777')).toBeNull()
    expect(screen.getByRole('button', { name: 'Pasaporte' }).getAttribute('aria-pressed')).toBe('true')
    await act(async () => finishHistoryA(json([{ ...visitA, provider_name: 'Respuesta tardía privada de A' }])))
    fireEvent.click(screen.getByRole('button', { name: 'Historial' }))
    expect(screen.getByRole('heading', { name: visitB.provider_name })).toBeTruthy()
    expect(screen.queryByText('Respuesta tardía privada de A')).toBeNull()
    expect(screen.queryByText(visitA.provider_name)).toBeNull()
    expect(screen.queryByText('777')).toBeNull()
  })

  it('conserva los sellos propios y el progreso si falla el perfil aunque el catálogo esté cerrado', async () => {
    let finishProfile!: (response: Response) => void
    const calls: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (input: URL | RequestInfo) => {
      const path = new URL(String(input), window.location.origin).pathname
      calls.push(path)
      const auth = mockTouristAuth(path)
      if (auth) return auth
      if (path === '/api/v1/auth/profile/') return new Promise<Response>(resolve => { finishProfile = resolve })
      if (path === '/api/v1/me/wallet/') return json({ balance: 17, redemptions_frozen: false })
      if (path === '/api/v1/me/progress/') return json({ total: 1, target: 5, completed: false })
      if (path === '/api/v1/me/consumptions/') return json([{ id: 'visit', provider_id: 'shop', provider_name: 'Comercio despublicado', collaborator_id: null, award: 17, state: 'VALID', created_at: '2026-10-18T12:00:00Z' }])
      if (path.startsWith('/api/v1/catalog/')) return json({ detail: 'Catálogo cerrado' }, 403)
      return json({}, 404)
    }))
    const ProductApp = await prepareApp('/mi-viaje')
    render(<ProductApp />)
    const stamp = await screen.findByRole('button', { name: /Comercio despublicado/ })
    expect(screen.getByRole('progressbar', { name: 'Progreso de visitas válidas' }).getAttribute('value')).toBe('1')
    await waitFor(() => expect(finishProfile).toBeTypeOf('function'))
    await act(async () => finishProfile(json({ detail: 'Error en el perfil' }, 503)))
    expect(screen.getByText(/No pudimos cargar tu nombre/)).toBeTruthy()
    expect(screen.getByRole('button', { name: /Comercio despublicado/ })).toBe(stamp)
    expect(calls.some(path => path.startsWith('/api/v1/catalog/'))).toBe(false)
  })

  it('envía una sola verificación de email con un token de un solo uso bajo StrictMode', async () => {
    const calls: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (input: URL | RequestInfo) => {
      const url = String(input); calls.push(url)
      if (url.endsWith('/auth/csrf/')) return json({ csrfToken: 'csrf-producto' })
      if (url.endsWith('/auth/refresh/')) return json({ detail: 'Sin sesión' }, 401)
      if (url.endsWith('/auth/verify-email/')) return json({ detail: 'Email verificado' })
      return json({ detail: 'No encontrado' }, 404)
    }))
    const ProductApp = await prepareApp('/verificar-email', '#token=token-unico-de-prueba')
    render(<StrictMode><ProductApp /></StrictMode>)
    await screen.findByRole('status')
    expect(calls.filter(url => url.endsWith('/auth/verify-email/'))).toHaveLength(1)
  })

  it('conserva el QR privado durante el paso a registro y crea solo una cuenta TOURIST', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = []
    vi.stubGlobal('fetch', vi.fn(async (input: URL | RequestInfo, init?: RequestInit) => {
      const url = String(input); calls.push({ url, init })
      if (url.endsWith('/auth/csrf/')) return json({ csrfToken: 'csrf-producto' })
      if (url.endsWith('/auth/refresh/')) return json({ detail: 'Sin sesión' }, 401)
      if (url.endsWith('/auth/register/')) return json({ id: 45, email: 'viajera@example.test', role: 'TOURIST' }, 201)
      return json({ detail: 'No encontrado' }, 404)
    }))
    const ProductApp = await prepareApp('/referencia', '#token=qr-privado-de-prueba')
    expect(window.location.hash).toBe('')
    render(<ProductApp />)
    await screen.findByRole('heading', { name: 'Recibí nuevas recomendaciones.' })
    fireEvent.click(screen.getByRole('link', { name: 'Crear cuenta con este QR' }))
    const registrationHeading = await screen.findByRole('heading', { name: 'Creá tu cuenta' })
    expect(document.activeElement).toBe(registrationHeading)
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'viajera@example.test' } })
    fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: 'Clave-segura-987!' } })
    fireEvent.click(screen.getByRole('button', { name: 'Crear mi cuenta' }))
    await screen.findByText(/Cuenta creada para viajera@example.test/)
    const submission = calls.find(call => call.url.endsWith('/auth/register/'))
    expect(JSON.parse(String(submission?.init?.body))).toEqual({ email: 'viajera@example.test', password: 'Clave-segura-987!', referral_token: 'qr-privado-de-prueba' })
    expect(JSON.parse(String(submission?.init?.body))).not.toHaveProperty('role')
    expect(new Headers(submission?.init?.headers).get('X-CSRFToken')).toBe('csrf-producto')
    expect(window.location.pathname).toBe('/ingresar')
  })

  it.each(['pasted', 'scanned'] as const)('retoma el QR de recomendaciones tras ingresar: %s', async source => {
    const token = 'qr-recomendaciones-de-prueba'
    const redemptions: Array<RequestInit | undefined> = []
    vi.stubGlobal('fetch', vi.fn(async (input: URL | RequestInfo, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/auth/csrf/')) return json({ csrfToken: 'csrf-producto' })
      if (url.endsWith('/auth/refresh/')) return json({}, 401)
      if (url.endsWith('/auth/login/')) return json({ access: 'access-demo' })
      if (url.endsWith('/auth/me/')) return json(tourist)
      if (url.endsWith('/referrals/redeem/')) {
        redemptions.push(init)
        return json({ collaborator_id: 'folder-a', collaborator_name: 'Ana' })
      }
      if (url.includes('/folders/folder-a/benefits/')) return json({ count: 0, next: null, previous: null, collaborator: { id: 'folder-a', name: 'Ana' }, results: [] })
      if (url.endsWith('/me/wallet/')) return json({ balance: 0, redemptions_frozen: false })
      if (url.endsWith('/me/progress/')) return json({ total: 0, target: 6, completed: false })
      if (url.endsWith('/me/consumptions/')) return json([])
      return json({}, 404)
    }))
    const ProductApp = await prepareApp('/referencia')
    render(<ProductApp />)
    await screen.findByRole('heading', { name: 'Recibí nuevas recomendaciones.' })
    expect(screen.queryByText(/El código se conserva/)).toBeNull()
    const code = screen.getByLabelText('Código de recomendaciones') as HTMLInputElement
    expect(code.placeholder).not.toMatch(/escane/i)
    if (source === 'pasted') {
      fireEvent.change(code, { target: { value: '  ' + token + '  ' } })
    } else {
      const { navigate } = await import('./navigate')
      act(() => navigate('/referencia#token=' + token))
      expect(code.value).toBe(token)
      expect(window.location.hash).toBe('')
    }
    expect(screen.getByText(/El código se conserva/)).toBeTruthy()
    const signIn = screen.getByRole('link', { name: 'Iniciá sesión para continuar' })
    expect(signIn.getAttribute('href')).toBe('/ingresar')
    fireEvent.click(signIn)
    const signInHeading = await screen.findByRole('heading', { name: 'Qué bueno verte' })
    expect(document.activeElement).toBe(signInHeading)
    expect(redemptions).toHaveLength(0)
    expect(window.location.pathname + window.location.search + window.location.hash).toBe('/ingresar')
    expect(JSON.stringify([sessionStorage, localStorage])).not.toContain(token)
    await submitLogin(tourist.email)
    await screen.findByRole('heading', { name: /Recomendaciones de Ana/ })
    expect(window.location.pathname).toBe('/red')
    expect(redemptions).toHaveLength(1)
    expect(redemptions[0]?.method).toBe('POST')
    expect(new Headers(redemptions[0]?.headers).get('Authorization')).toBe('Bearer access-demo')
    expect(JSON.parse(String(redemptions[0]?.body))).toEqual({ token, event_key: expect.any(String) })
    expect(JSON.stringify([sessionStorage, localStorage])).not.toContain(token)
  })

  it('explica el requisito de Web Locks al enviar login sin hacer solicitudes', async () => {
    Reflect.deleteProperty(navigator, 'locks')
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const ProductApp = await prepareApp('/ingresar')
    render(<ProductApp />)
    await screen.findByRole('heading', { name: 'Qué bueno verte' })
    expect(screen.queryByRole('navigation', { name: 'Tu viaje' })).toBeNull()

    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'viajera@example.test' } })
    fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: 'Clave-segura-987!' } })
    fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }))

    expect((await screen.findByRole('alert')).textContent).toMatch(/navegador actualizado en una conexión segura/)
    expect(fetch.mock.calls.every(([url]) => String(url).endsWith('/site-settings/'))).toBe(true)
  })
})

describe('Validación de visitas del Cliente', () => {
  it('explica cómo iniciar una visita sin afirmar que recibió un QR', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: URL | RequestInfo) => {
      const url = String(input)
      if (url.endsWith('/auth/csrf/')) return json({ csrfToken: 'csrf-producto' })
      return json({}, 401)
    }))
    const ProductApp = await prepareApp('/consumo')
    render(<ProductApp />)
    await screen.findByRole('heading', { name: 'Escaneá el QR del negocio' })
    expect(screen.queryByText(/quedó disponible/)).toBeNull()
    expect(screen.queryByLabelText('PIN del negocio')).toBeNull()
  })

  it.each(['contenido', 'cabecera'])('retoma el QR del negocio después de ingresar desde %s', async source => {
    vi.stubGlobal('fetch', vi.fn(async (input: URL | RequestInfo) => {
      const url = String(input)
      if (url.endsWith('/auth/csrf/')) return json({ csrfToken: 'csrf-producto' })
      if (url.endsWith('/auth/refresh/')) return json({}, 401)
      if (url.endsWith('/auth/login/')) return json({ access: 'access-demo' })
      if (url.endsWith('/auth/me/')) return json(tourist)
      if (url.endsWith('/me/wallet/')) return json({ balance: 0, redemptions_frozen: false })
      if (url.endsWith('/me/progress/')) return json({ total: 0, target: 6, completed: false })
      if (url.endsWith('/me/consumptions/')) return json([])
      return json({}, 404)
    }))
    const ProductApp = await prepareApp('/consumo', '#token=qr-negocio-de-prueba')
    render(<ProductApp />)
    await screen.findByRole('heading', { name: 'Ingresá para validar tu visita.' })
    expect(screen.getByText(/El QR del negocio quedó disponible/)).toBeTruthy()
    const signIn = source === 'cabecera'
      ? within(screen.getByRole('banner')).getByRole('link', { name: 'Ya tengo cuenta' })
      : within(screen.getByRole('main')).getByRole('link', { name: 'Ingresar' })
    fireEvent.click(signIn)
    expect(window.location.pathname + window.location.search + window.location.hash).toBe('/ingresar')
    await submitLogin(tourist.email)
    await screen.findByLabelText('PIN del negocio')
    expect(window.location.pathname).toBe('/consumo')
    expect(window.location.hash).toBe('')
    expect((await import('./qr-intent')).consumptionToken).toBe('qr-negocio-de-prueba')
  })

  it('conserva la confirmación de consumo cuando falla la lectura posterior de Mi viaje', async () => {
    let confirmed = false
    let posts = 0
    vi.stubGlobal('fetch', vi.fn(async (input: URL | RequestInfo) => {
      const url = String(input)
      const auth = mockTouristAuth(url)
      if (auth) return auth
      if (url.endsWith('/me/wallet/')) return confirmed ? json({}, 503) : json({ balance: 10, redemptions_frozen: false })
      if (url.endsWith('/me/progress/')) return json({ total: 0, target: 5, completed: false })
      if (url.endsWith('/me/consumptions/')) return json([])
      if (url.endsWith('/consumptions/')) {
        confirmed = true; posts += 1
        return json({ id: 'visit', provider_id: 'provider', collaborator_id: null, award: 7, balance: 17, state: 'VALID', created_at: '2026-10-28T12:00:00Z' }, 201)
      }
      return json({}, 404)
    }))
    const ProductApp = await prepareApp('/consumo', '#token=synthetic-provider-qr')
    render(<ProductApp />)
    fireEvent.change(await screen.findByLabelText('PIN del negocio'), { target: { value: '000123' } })
    fireEvent.click(screen.getByRole('button', { name: 'Validar visita' }))
    await screen.findByRole('heading', { name: 'Visita verificada' })
    await screen.findByText(/El resultado del consumo ya fue confirmado/)
    expect(window.location.pathname).toBe('/red')
    expect(screen.getByText('7 créditos acreditados')).toBeTruthy()
    expect(screen.getByText('17 créditos')).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'No pudimos cargar esta información.' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Validar visita' })).toBeNull()
    expect(posts).toBe(1)
  })

  it('descarta el POST de A al ingresar B sin recargar ni publicar el resultado viejo', async () => {
    let accountB = false
    let finishPost!: (response: Response) => void
    let tripReadsB = 0
    vi.stubGlobal('fetch', vi.fn((input: URL | RequestInfo) => {
      const url = String(input)
      if (url.endsWith('/auth/csrf/')) return Promise.resolve(json({ csrfToken: 'csrf-producto' }))
      if (url.endsWith('/auth/refresh/')) return Promise.resolve(json({ access: 'access-a' }))
      if (url.endsWith('/auth/me/')) return Promise.resolve(json(accountB ? { ...tourist, id: 805, email: 'b@example.test' } : tourist))
      if (url.endsWith('/auth/login/')) { accountB = true; return Promise.resolve(json({ access: 'access-b' })) }
      if (url.endsWith('/me/folders/')) return Promise.resolve(json({ folders: [] }))
      if (url.endsWith('/me/wallet/')) { if (accountB) tripReadsB += 1; return Promise.resolve(json({ balance: accountB ? 22 : 777, redemptions_frozen: false })) }
      if (url.endsWith('/me/progress/')) return Promise.resolve(json({ total: 0, target: 5, completed: false }))
      if (url.endsWith('/me/consumptions/')) return Promise.resolve(json([]))
      if (url.endsWith('/consumptions/')) return new Promise<Response>(resolve => { finishPost = resolve })
      return Promise.resolve(json({}, 404))
    }))
    const ProductApp = await prepareApp('/consumo', '#token=synthetic-account-a-qr')
    render(<ProductApp />)
    fireEvent.change(await screen.findByLabelText('PIN del negocio'), { target: { value: '000123' } })
    fireEvent.click(screen.getByRole('button', { name: 'Validar visita' }))
    await waitFor(() => expect(finishPost).toBeTypeOf('function'))
    await act(async () => { setUrl('/ingresar'); window.dispatchEvent(new PopStateEvent('popstate')) })
    await submitLogin('b@example.test')
    await screen.findByText('Lo descubrí por mi cuenta')
    await waitFor(() => expect(tripReadsB).toBeGreaterThan(0))
    const readsBeforeLatePost = tripReadsB
    await act(async () => finishPost(json({ id: 'late-a', provider_id: 'provider', collaborator_id: null, award: 777, balance: 1554, state: 'VALID', created_at: '' }, 201)))
    expect(screen.queryByRole('heading', { name: 'Visita verificada' })).toBeNull()
    expect(screen.queryByText(/1554|1.554/)).toBeNull()
    expect((screen.getByLabelText('PIN del negocio') as HTMLInputElement).value).toBe('')
    expect(tripReadsB).toBe(readsBeforeLatePost)
  })

  it.each(['503', 'timeout'])('reintenta la validación tras %s con su clave y cuerpo originales y actualiza Mi viaje desde la API', async failure => {
    const consumptionCalls: Array<{ url: string; init?: RequestInit }> = []
    const tripReadsAfterConfirmation = new Set<string>()
    const visit = { id: 'visit-1', provider_id: 'provider-1', collaborator_id: 'folder-a', award: 450, state: 'VALID', created_at: '2026-10-18T12:00:00Z' }
    let confirmed = false
    vi.stubGlobal('fetch', vi.fn(async (input: URL | RequestInfo, init?: RequestInit) => {
      const url = String(input)
      const path = new URL(url, window.location.origin).pathname
      const auth = mockTouristAuth(path)
      if (auth) return auth
      if (url.includes('/folders/folder-a/benefits/')) return json({ count: 0, next: null, previous: null, collaborator: { id: 'folder-a', name: 'Ana' }, results: [] })
      if (path === '/api/v2/consumptions/options/' && init?.method === 'POST') return json({ benefits: [{ id: 'benefit-a', title: 'Oferta de Ana' }] })
      if (confirmed && /^\/api\/v1\/me\/(wallet|progress|consumptions)\/$/.test(path)) tripReadsAfterConfirmation.add(path)
      if (path.endsWith('/me/wallet/')) return json({ balance: confirmed ? 450 : 0, redemptions_frozen: false })
      if (path.endsWith('/me/progress/')) return json({ total: confirmed ? 1 : 0, target: 6, completed: false })
      if (path.endsWith('/me/consumptions/')) return json(confirmed ? [visit] : [])
      if (path === '/api/v2/consumptions/' && init?.method === 'POST') {
        consumptionCalls.push({ url, init })
        if (consumptionCalls.length === 1) {
          if (failure === 'timeout') throw new DOMException('Timeout sintético del transporte', 'TimeoutError')
          return json({ detail: 'Servicio no disponible' }, 503)
        }
        confirmed = true
        return json({ ...visit, balance: 450 }, 201)
      }
      return json({ detail: 'No encontrado' }, 404)
    }))
    sessionStorage.setItem('llave-extra.qr-context', JSON.stringify({ accountId: tourist.id, collaboratorId: 'folder-a' }))
    const ProductApp = await prepareApp('/consumo', '#token=qr-consumo-prueba')
    render(<ProductApp />)
    await screen.findByLabelText('PIN del negocio')
    await screen.findByText('Visita recomendada por Ana')
    await screen.findByText('Oferta de Ana')
    fireEvent.change(screen.getByLabelText('PIN del negocio'), { target: { value: '123456' } })
    fireEvent.click(screen.getByRole('button', { name: 'Validar visita' }))
    await screen.findByRole('alert')
    fireEvent.click(screen.getByRole('button', { name: 'Validar visita' }))
    await screen.findByRole('heading', { name: 'Visita verificada' })
    expect(consumptionCalls).toHaveLength(2)
    const keys = consumptionCalls.map(call => new Headers(call.init?.headers).get('Idempotency-Key'))
    expect(keys[0]).toBeTruthy()
    expect(keys[1]).toBe(keys[0])
    expect(consumptionCalls[1].init?.body).toBe(consumptionCalls[0].init?.body)
    expect(JSON.parse(String(consumptionCalls[0].init?.body))).toEqual({ folder_id: 'folder-a', benefit_id: 'benefit-a', qr_token: 'qr-consumo-prueba', pin: '123456' })
    await waitFor(() => expect(tripReadsAfterConfirmation).toEqual(new Set([
      '/api/v1/me/wallet/', '/api/v1/me/progress/', '/api/v1/me/consumptions/',
    ])))
    setUrl('/mi-viaje')
    window.dispatchEvent(new PopStateEvent('popstate'))
    await waitFor(() => expect(window.location.pathname).toBe('/mi-viaje'))
    await screen.findByRole('heading', { name: 'Tu pasaporte local.' })
    expect(screen.getByText('450')).toBeTruthy()
    expect(screen.getByRole('progressbar', { name: 'Progreso de visitas válidas' }).getAttribute('max')).toBe('6')
    expect(screen.getByRole('button', { name: /Visita verificada/ })).toBeTruthy()
  })

  it('acredita en modo directo sin carpeta y muestra historial con colaborador nulo', async () => {
    let body: Record<string, unknown> | null = null
    vi.stubGlobal('fetch', vi.fn(async (input: URL | RequestInfo, init?: RequestInit) => {
      const url = String(input)
      const auth = mockTouristAuth(url)
      if (auth) return auth
      if (url.endsWith('/me/folders/')) return json({ folders: [] })
      if (url.endsWith('/me/wallet/')) return json({ balance: 450, redemptions_frozen: false })
      if (url.endsWith('/me/progress/')) return json({ total: 1, target: 6, completed: false })
      if (url.endsWith('/me/consumptions/')) return json([{ id: 'visit-direct', provider_id: 'provider-1', collaborator_id: null, award: 450, state: 'VALID', created_at: '2026-10-18T12:00:00Z' }])
      if (url.endsWith('/consumptions/')) { body = JSON.parse(String(init?.body)); return json({ id: 'visit-direct', provider_id: 'provider-1', collaborator_id: null, award: 450, balance: 450, state: 'VALID', created_at: '2026-10-18T12:00:00Z' }, 201) }
      return json({ detail: 'No encontrado' }, 404)
    }))
    const ProductApp = await prepareApp('/consumo', '#token=qr-directo-prueba')
    render(<ProductApp />)
    await screen.findByLabelText('PIN del negocio')
    expect(await screen.findByText('Lo descubrí por mi cuenta')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('PIN del negocio'), { target: { value: '123456' } })
    fireEvent.click(screen.getByRole('button', { name: 'Validar visita' }))
    await screen.findByRole('heading', { name: 'Visita verificada' })
    expect(body).toEqual({ qr_token: 'qr-directo-prueba', pin: '123456' })
    setUrl('/mi-viaje')
    window.dispatchEvent(new PopStateEvent('popstate'))
    await screen.findByText('Visita verificada')
  })
})

describe('revocación del acceso administrativo', () => {
  it('retira el panel y descarta el informe que responde después de revocar la sesión', async () => {
    let finishReport: ((response: Response) => void) | undefined
    const lateReport = {
      period: { from: '2026-11-01', to: '2026-11-07', timezone: 'America/Argentina/Ushuaia' },
      linked_clients: { status: 'available', value: 999 },
      valid_attributed_visits: 999,
      businesses: {
        count: 1,
        page: 1,
        page_size: 25,
        results: [{ provider_id: 'late-provider', provider_name: 'Visita tardía privada', visits: 999 }],
      },
    }
    const admin = { id: 805, email: 'admin@example.test', role: 'ADMIN', email_verified: true }

    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input), window.location.origin)
      if (url.pathname.endsWith('/auth/csrf/')) return json({ csrfToken: 'csrf-admin' })
      if (url.pathname.endsWith('/auth/refresh/')) return json({ access: 'admin-access' })
      if (url.pathname.endsWith('/auth/me/')) return json(admin)
      if (url.pathname.endsWith('/admin/analytics/visits/')) {
        return new Promise<Response>(resolve => { finishReport = resolve })
      }
      if (url.pathname.endsWith('/admin/collaborators/')) return json({ detail: 'Acceso revocado' }, 403)
      return json({}, 404)
    }))

    const ProductApp = await prepareApp('/gestion/analitica/visitas')
    render(<ProductApp />)
    await waitFor(() => expect(finishReport).toBeTypeOf('function'))
    await screen.findByRole('heading', { name: 'Qué bueno verte' })
    expect(window.location.pathname).toBe('/ingresar')

    await act(async () => finishReport?.(json(lateReport)))

    expect(screen.queryByRole('heading', { name: 'Visitas atribuidas' })).toBeNull()
    expect(screen.queryByText('Visita tardía privada')).toBeNull()
    expect(screen.queryByText('999')).toBeNull()
  })
})

it('actualiza una sesión LEGACY al entrar en consumo desde la SPA y envía v3 después del corte', async () => {
  let mode = 'LEGACY', authReads = 0
  const submissions: string[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: URL | RequestInfo, init?: RequestInit) => {
    const url = String(input)
    if (url.endsWith('/auth/me/')) { authReads += 1; return json({ ...tourist, commercial_consumptions_mode: mode }) }
    if (mockTouristAuth(url)) return mockTouristAuth(url)!
    if (url.endsWith('/me/wallet/')) return json({ balance: 0, redemptions_frozen: false })
    if (url.endsWith('/me/progress/')) return json({ total: 0, target: 5 })
    if (url.endsWith('/me/consumptions/')) return json([])
    if (url.includes('/consumptions/') && init?.method === 'POST' && !url.endsWith('/activity/scan/')) {
      submissions.push(new URL(url, window.location.origin).pathname)
      return json({ verification_id: 'verified', provider_id: 'provider', collaborator_id: null, award: 0, balance: 0, repeat_visit: true, case_id: null, created_at: '2026-12-22T12:00:00Z' }, 201)
    }
    return json({}, 404)
  }))
  const ProductApp = await prepareApp('/mi-viaje')
  render(<ProductApp />)
  await waitFor(() => expect(authReads).toBe(1))
  await screen.findByRole('navigation', { name: 'Tu viaje' })
  mode = 'ACTIVE'
  const { navigate } = await import('./navigate')
  act(() => navigate('/consumo#token=business-qr'))
  await waitFor(() => expect(authReads).toBe(2))
  fireEvent.change(await screen.findByLabelText('PIN del negocio'), { target: { value: '123456' } })
  await waitFor(() => expect((screen.getByRole('button', { name: 'Validar visita' }) as HTMLButtonElement).disabled).toBe(false))
  fireEvent.click(screen.getByRole('button', { name: 'Validar visita' }))
  await waitFor(() => expect(submissions).toEqual(['/api/v3/consumptions/verify/']))
})
