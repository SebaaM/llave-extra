import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { setAccessToken, invalidatePrivateState } from '../api'
import { AdminWorkspace } from './AdminWorkspace'
import { OnboardClient } from './OnboardClient'

const account = { id: 7, first_name: 'Ana', last_name: 'Paz', email: 'ana@example.test', role: 'TOURIST', is_active: true, version: 'client-version' }
const provider = { id: 'test-negocio', name: 'Café del Canal', version: 'provider-version' }
const admin = { id: 1, email: 'admin@example.test', role: 'ADMIN' as const, email_verified: true }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json' },
})

beforeEach(() => { invalidatePrivateState(); setAccessToken('admin-test') })
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it('mantiene el contexto de usuarios al abrir la incorporación y cargar un negocio', async () => {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const path = new URL(String(input), 'http://localhost').pathname
    if (path.endsWith('/users/7/')) return json(account)
    return json({ count: 1, next: null, previous: null, results: path.endsWith('/users/') ? [account] : [] })
  }))
  const filters = 'search=ana&role=TOURIST&is_active=true&page=2'
  const view = render(<AdminWorkspace path="/gestion/usuarios" search={`?${filters}`} user={admin} />)
  expect((await screen.findByRole('link', { name: 'Incorporar a la red · Ana Paz' })).getAttribute('href')).toBe(`/gestion/incorporar-cliente?${filters}&cliente=7`)
  view.rerender(<AdminWorkspace path="/gestion/incorporar-cliente" search={`?${filters}&cliente=7`} user={admin} />)
  expect(screen.getByRole('link', { name: /Volver a usuarios/ }).getAttribute('href')).toBe(`/gestion/usuarios?${filters}#registro-7`)
  await screen.findByRole('heading', { name: 'Elegí su rol en la red' })
  fireEvent.click(screen.getByRole('radio', { name: /^Prestador/ }))
  expect(screen.getByRole('link', { name: 'Cargar un negocio nuevo' }).getAttribute('href')).toBe(`/gestion/prestadores/nuevo?${filters}&incorporar=7`)
  view.rerender(<AdminWorkspace path="/gestion/prestadores/nuevo" search={`?${filters}&incorporar=7`} user={admin} />)
  expect(screen.getByRole('link', { name: /Volver a incorporación/ }).getAttribute('href')).toBe(`/gestion/incorporar-cliente?${filters}&cliente=7&rol=prestador`)
})

it('accede desde la ficha con el cliente precargado y reintenta con la misma clave y cuerpo', async () => {
  const commands: { body: string; key: string | null }[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url.includes('actions/onboard/')) {
      commands.push({ body: String(init?.body), key: new Headers(init?.headers).get('Idempotency-Key') })
      return commands.length === 1 ? json({ detail: 'Error temporal' }, 503)
        : json({ user_id: account.id, role: 'COLLABORATOR', provider_id: null, collaborator_id: 'perfil-prueba' })
    }
    return json(account)
  }))

  const view = render(<AdminWorkspace path="/gestion/usuarios/7" search="" user={admin} />)
  expect((await within(screen.getByRole('main')).findByRole('link', { name: 'Incorporar cliente a la red' })).getAttribute('href'))
    .toBe('/gestion/incorporar-cliente?cliente=7')
  view.rerender(<AdminWorkspace path="/gestion/incorporar-cliente" search="?cliente=7" user={admin} />)
  await screen.findByRole('heading', { name: 'Elegí su rol en la red' })
  fireEvent.click(screen.getByRole('radio', { name: /^Colaborador/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Revisar incorporación' }))
  expect(screen.getByText('Carpeta propia habilitada, sin beneficios seleccionados')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar como Colaborador' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Reintentar incorporación' }))
  expect((await screen.findByRole('link', { name: 'Ver colaborador' })).getAttribute('href')).toBe('/gestion/colaboradores/perfil-prueba')
  expect(commands).toHaveLength(2)
  expect(commands[0]).toEqual(commands[1])
  expect(commands[0].key).toBeTruthy()
  expect(JSON.parse(commands[0].body)).toEqual({ role: 'COLLABORATOR', version: 'client-version' })
})

it('busca entre clientes activos y pide un negocio con una versión vigente para el Prestador', async () => {
  const searches: URLSearchParams[] = []
  const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost')
    if (url.pathname.endsWith('/actions/onboard/')) {
      expect(JSON.parse(String(init?.body))).toMatchObject({ role: 'PROVIDER', provider_id: provider.id, provider_version: provider.version })
      return json({ user_id: account.id, role: 'PROVIDER', provider_id: provider.id, collaborator_id: null })
    }
    if (url.pathname.endsWith('/admin/users/')) searches.push(url.searchParams)
    return json({ count: 1, results: url.pathname.endsWith('/admin/users/') ? [account] : [provider] })
  })
  vi.stubGlobal('fetch', fetch)
  render(<OnboardClient search="" />)
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: account.email } })
  fireEvent.click(screen.getByRole('button', { name: 'Buscar' }))
  fireEvent.click(await screen.findByRole('button', { name: `Elegir ${account.email}` }))
  expect(searches.at(-1)?.get('search')).toBe(account.email)
  expect(searches.at(-1)?.get('role')).toBe('TOURIST')
  expect(searches.at(-1)?.get('is_active')).toBe('true')
  fireEvent.click(screen.getByRole('radio', { name: /^Prestador/ }))
  expect((screen.getByRole('button', { name: 'Revisar incorporación' }) as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(await screen.findByRole('button', { name: 'Elegir Café del Canal' }))
  fireEvent.click(screen.getByRole('button', { name: 'Revisar incorporación' }))
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar como Prestador' }))
  expect((await screen.findByRole('link', { name: 'Ver negocio' })).getAttribute('href')).toBe('/gestion/prestadores/test-negocio')
})
