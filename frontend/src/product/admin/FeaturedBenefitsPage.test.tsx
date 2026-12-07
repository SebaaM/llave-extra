import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { invalidatePrivateState, setAccessToken } from '../api'
import { AdminWorkspace } from './AdminWorkspace'

const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } })
beforeEach(() => { invalidatePrivateState(); setAccessToken('admin-test') })
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it('vuelve de la ficha a la búsqueda y página del carrusel', async () => {
  const user = { id: 1, email: 'admin@example.test', role: 'ADMIN' as const, email_verified: true }
  const benefit = { id: 'b1', title: 'Oferta del canal', provider_name: 'Bahía Local', status: 'DRAFT', version: 'v1' }
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input), window.location.origin)
    if (url.pathname.endsWith('/b1/')) return json(benefit)
    const rows = url.searchParams.has('featured') ? [] : [benefit]
    return json({ count: rows.length, previous: null, next: null, results: rows })
  }))
  const view = render(<AdminWorkspace user={user} path="/gestion/beneficios-destacados" search="?search=canal&page=2" />)
  expect((await screen.findByRole('link', { name: 'Oferta del canal' })).getAttribute('href')).toBe('/gestion/beneficios/b1?search=canal&page=2&origen=destacados')
  view.rerender(<AdminWorkspace user={user} path="/gestion/beneficios/b1" search="?search=canal&page=2&origen=destacados" />)
  expect(screen.getByRole('link', { name: /Volver a destacados/ }).getAttribute('href')).toBe('/gestion/beneficios-destacados?search=canal&page=2#registro-b1')
  expect(await screen.findByRole('heading', { name: 'Oferta del canal' })).toBeTruthy()
})

it('gestiona hasta cinco destacados desde su propia sección, incluso fuera de la página actual', async () => {
  const user = { id: 1, email: 'admin@example.test', role: 'ADMIN' as const, email_verified: true }
  const offers = Array.from({ length: 6 }, (_, index) => ({
    id: `b${index}`, title: `Oferta ${index}`, provider_name: 'Bahía Local', version: 'v1',
    featured: index < 5, status: index === 5 ? 'DRAFT' : 'PUBLISHED',
  }))
  const changes: unknown[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), window.location.origin)
    if (init?.method === 'PATCH') {
      const body = JSON.parse(String(init.body))
      changes.push(body)
      const row = offers.find(offer => url.pathname.endsWith(`/${offer.id}/`))!
      Object.assign(row, { featured: body.featured, version: 'v2' })
      return json(row)
    }
    const selected = url.searchParams.get('featured') === 'true'
    const results = selected ? offers.filter(offer => offer.featured) : offers.slice(5)
    return json({ count: selected ? results.length : offers.length, previous: null, next: null, results })
  }))
  render(<AdminWorkspace user={user} path="/gestion/beneficios-destacados" search="?search=Oferta+5" />)
  expect(screen.getByRole('link', { name: 'Beneficios destacados' }).getAttribute('aria-current')).toBe('page')
  await screen.findByRole('heading', { name: '5 de 5 seleccionados' })
  expect(screen.getByText('Borrador')).toBeTruthy()
  expect((screen.getByRole('button', { name: 'Destacar Oferta 5' }) as HTMLButtonElement).disabled).toBe(true)

  fireEvent.click(screen.getByRole('button', { name: 'Quitar Oferta 0 de destacados' }))
  await screen.findByRole('heading', { name: '4 de 5 seleccionados' })
  fireEvent.click(screen.getByRole('button', { name: 'Destacar Oferta 5' }))
  await screen.findByRole('button', { name: 'Quitar Oferta 5 de destacados' })
  expect(changes).toEqual([{ featured: false, version: 'v1' }, { featured: true, version: 'v1' }])
  expect(screen.getByRole('heading', { name: '5 de 5 seleccionados' })).toBeTruthy()

  const removeInList = screen.getByRole('button', { name: 'Quitar destacado de Oferta 5' })
  expect((removeInList as HTMLButtonElement).disabled).toBe(false)
  expect(removeInList.getAttribute('aria-pressed')).toBe('true')
  fireEvent.click(removeInList)
  await screen.findByRole('heading', { name: '4 de 5 seleccionados' })
  expect(changes).toEqual([
    { featured: false, version: 'v1' },
    { featured: true, version: 'v1' },
    { featured: false, version: 'v2' },
  ])
  expect((screen.getByRole('button', { name: 'Destacar Oferta 5' }) as HTMLButtonElement).disabled).toBe(false)
})
