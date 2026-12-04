import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { invalidatePrivateState, setAccessToken } from '../api'
import { AdminWorkspace } from './AdminWorkspace'
import { checkAdminNavigation } from './hooks'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json' },
})
const user = { id: 1, email: 'admin@example.test', role: 'ADMIN' as const, email_verified: true }
const alpha = { id: 'a', title: 'Paseo A', provider_name: 'Bahía Uno', eligible: true }
const beta = { id: 'b', title: 'Paseo B', provider_name: 'Bahía Dos', eligible: false }
const gamma = { id: 'c', title: 'Paseo C', provider_name: 'Bahía Tres', eligible: true }
const replacement = { id: 'd', title: 'Paseo D', provider_name: 'Bahía Nueva', eligible: true }

const proposalsPath = '/api/v1/admin/home-proposals/'
const listPath = '/api/v1/admin/benefits/'
const selection = () => within(screen.getByRole('region', { name: /selección editorial/i }))
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name })
const click = (name: string) => fireEvent.click(button(name))
const renderPage = () => render(<AdminWorkspace user={user} path="/gestion/propuestas-inicio" search="" />)

beforeEach(() => { invalidatePrivateState(); setAccessToken('admin-test') })
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it('busca en el catálogo administrativo paginado, ordena, reemplaza y permite guardar una selección vacía', async () => {
  let current = { version: 'v1', selections: [alpha, beta, gamma] }
  const benefits = [alpha, beta, gamma, replacement]
  const searches: URLSearchParams[] = []
  const writes: unknown[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input))
    if (url.pathname === listPath) {
      searches.push(url.searchParams)
      const filtered = url.searchParams.get('search') === 'Bahía'
      const second = url.searchParams.get('page') === '2'
      const row = second ? replacement : alpha
      return json({
        count: filtered ? 26 : 4,
        next: filtered && !second ? '/?page=2' : null,
        previous: second ? '/?page=1' : null,
        results: [{ id: row.id, title: row.title, provider_name: row.provider_name, status: 'PUBLISHED' }],
      })
    }
    if (url.pathname !== proposalsPath) throw new Error('Unexpected request')
    if (init?.method === 'POST') {
      const body = JSON.parse(String(init.body)) as { version: string; benefit_ids: string[] }
      writes.push(body)
      current = { version: `v${writes.length + 1}`, selections: body.benefit_ids.map(id => benefits.find(offer => offer.id === id)!) }
    }
    return json(current)
  }))

  renderPage()
  const route = screen.getByRole('link', { name: 'Propuestas del inicio' })
  expect(route.getAttribute('href')).toBe('/gestion/propuestas-inicio')
  expect(route.getAttribute('aria-current')).toBe('page')
  await screen.findByText('No disponible ahora')
  expect(screen.getByText(/se completa automáticamente/i)).toBeTruthy()
  expect(button('Guardar selección').disabled).toBe(true)
  expect(button('Subir Paseo A').disabled).toBe(true)
  expect(button('Bajar Paseo C').disabled).toBe(true)

  click('Bajar Paseo A')
  click('Subir Paseo C')
  const confirm = vi.fn(() => false)
  vi.stubGlobal('confirm', confirm)
  expect(checkAdminNavigation()).toBe(false)
  expect(confirm).toHaveBeenCalledOnce()

  fireEvent.change(screen.getByLabelText('Buscar beneficios'), { target: { value: 'Bahía' } })
  click('Buscar')
  await waitFor(() => expect(button('Siguiente').disabled).toBe(false))
  click('Siguiente')
  const addReplacement = await screen.findByRole<HTMLButtonElement>('button', { name: 'Agregar Paseo D' })
  expect(addReplacement.disabled).toBe(true)
  expect(searches.map(query => [query.get('search'), query.get('page')])).toEqual([['', '1'], ['Bahía', '1'], ['Bahía', '2']])
  click('Quitar Paseo A')
  click('Agregar Paseo D')
  expect(button('Agregar Paseo D').disabled).toBe(true)
  expect(selection().getByText('Disponibilidad al guardar')).toBeTruthy()
  expect(writes).toHaveLength(0)

  click('Guardar selección')
  await screen.findByText('Selección guardada.')
  expect(writes).toEqual([{ version: 'v1', benefit_ids: ['b', 'c', 'd'] }])
  expect(checkAdminNavigation()).toBe(true)
  for (const offer of [beta, gamma, replacement]) click(`Quitar ${offer.title}`)
  click('Guardar selección')
  await screen.findByText('Selección guardada.')
  expect(writes[1]).toEqual({ version: 'v2', benefit_ids: [] })
  expect(selection().getByText('No hay propuestas seleccionadas.')).toBeTruthy()
})

it('reintenta el mismo comando y carga la versión actual antes de editar', async () => {
  const writes: Array<{ body: string; key: string | null }> = []
  let loads = 0
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    if (new URL(String(input)).pathname === listPath) return json({ results: [], next: null, previous: null, count: 0 })
    if (init?.method !== 'POST') {
      loads++
      if (loads === 1) return json({ version: 'v1', selections: [alpha, beta] })
      if (loads === 2) return json({ detail: 'No disponible' }, 503)
      return json({ version: 'v3', selections: [gamma] })
    }
    writes.push({ body: String(init.body), key: new Headers(init.headers).get('Idempotency-Key') })
    if (writes.length === 1) throw new TypeError('Se perdió la respuesta de la escritura')
    if (writes.length === 2) return json({ version: 'v2', selections: [beta] })
    return json({ version: 'v4', selections: [] })
  }))

  renderPage()
  fireEvent.click(await screen.findByRole('button', { name: 'Quitar Paseo A' }))
  click('Guardar selección')
  await screen.findByRole('alert')
  expect(button('Quitar Paseo B').disabled).toBe(true)
  click('Reintentar guardado')
  await screen.findByText(/no se pudo cargar la selección/i)
  expect(screen.getByText(/se confirmó el guardado/i)).toBeTruthy()
  expect(writes).toHaveLength(2)
  expect(writes[0].key).toBeTruthy()
  expect(writes[1]).toEqual(writes[0])
  expect(button('Quitar Paseo B').disabled).toBe(true)
  expect(screen.queryByRole('button', { name: 'Reintentar guardado' })).toBeNull()

  click('Reintentar actualización')
  await screen.findByRole('button', { name: 'Quitar Paseo C' })
  expect(loads).toBe(3)
  expect(writes).toHaveLength(2)
  expect(selection().queryByText(beta.title)).toBeNull()
  click('Quitar Paseo C')
  click('Guardar selección')
  await screen.findByText('Selección guardada.')
  expect(JSON.parse(writes[2].body)).toEqual({ version: 'v3', benefit_ids: [] })
  expect(writes[2].key).not.toBe(writes[0].key)
})

it('bloquea un guardado obsoleto y solo acepta otra edición después de cargar la versión actual', async () => {
  const writes: Array<{ body: unknown; key: string | null }> = []
  let loads = 0
  vi.stubGlobal('confirm', vi.fn(() => true))
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    if (new URL(String(input)).pathname === listPath) return json({ results: [], next: null, previous: null, count: 0 })
    if (init?.method !== 'POST') {
      loads++
      if (loads === 1) return json({ version: 'v1', selections: [alpha, beta] })
      if (loads === 2) return json({ detail: 'No disponible' }, 503)
      return json({ version: 'v2', selections: [gamma] })
    }
    writes.push({ body: JSON.parse(String(init.body)), key: new Headers(init.headers).get('Idempotency-Key') })
    if (writes.length === 1) return json({ detail: 'Versión obsoleta' }, 409)
    return json({ version: 'v3', selections: [] })
  }))

  renderPage()
  fireEvent.click(await screen.findByRole('button', { name: 'Quitar Paseo A' }))
  click('Guardar selección')
  await screen.findByText(/la selección cambió/i)
  expect(selection().getByText(beta.title)).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Reintentar guardado' })).toBeNull()
  click('Cargar versión actual')
  await screen.findByText(/no se pudo cargar la selección/i)
  expect(selection().getByText(beta.title)).toBeTruthy()
  expect(button('Quitar Paseo B').disabled).toBe(true)
  click('Cargar versión actual')
  await screen.findByText(gamma.title)
  click('Quitar Paseo C')
  click('Guardar selección')
  await screen.findByText('Selección guardada.')
  expect(writes.map(write => write.body)).toEqual([
    { version: 'v1', benefit_ids: ['b'] },
    { version: 'v2', benefit_ids: [] },
  ])
  expect(writes[1].key).not.toBe(writes[0].key)
})

it('usa la guarda de administración al ingresar por la URL y al perder el permiso durante el guardado', async () => {
  window.history.replaceState({}, '', '/gestion/propuestas-inicio')
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const { pathname } = new URL(String(input))
    if (pathname.endsWith('/auth/me/')) return json(user)
    if (pathname === listPath) return json({ results: [], next: null, previous: null, count: 0 })
    if (pathname === proposalsPath) {
      if (init?.method === 'POST') return json({ detail: 'Acceso revocado' }, 403)
      return json({ version: 'v1', selections: [alpha] })
    }
    return json({}, 404)
  }))

  const { default: ProductApp } = await import('../ProductApp')
  const view = render(<ProductApp />)
  try {
    await screen.findByRole('heading', { name: 'Propuestas del inicio' })
    fireEvent.click(await screen.findByRole('button', { name: 'Quitar Paseo A' }))
    click('Guardar selección')
    await waitFor(() => expect(window.location.pathname).toBe('/ingresar'))
    expect(screen.queryByRole('heading', { name: 'Propuestas del inicio' })).toBeNull()
  } finally {
    view.unmount()
    window.history.replaceState({}, '', '/')
  }
})
