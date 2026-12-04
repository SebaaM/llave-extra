import { afterEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { setAccessToken } from './api'
import { HomeBenefitPreview } from './HomeBenefitPreview'
import type { PublicBenefit } from './catalog'

const endpoint = '/api/v1/catalog/home-proposals/'
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } })
const benefit = (index: number): PublicBenefit => ({
  id: `benefit-${index}`, title: `Propuesta ${index}`, description: '', conditions: '', valid_from: null, valid_until: null, demo: index === 2,
  image_url: null,
  provider: { id: `provider-${index}`, slug: `local-${index}`, name: `Local ${index}`, category: 'Gastronomía', description: '', address: '', hours: '', contact: '', map_url: '', website: '', demo: false, image_url: null },
})
afterEach(() => { cleanup(); setAccessToken(null); vi.unstubAllGlobals() })

it('uses the public proposal endpoint without a JWT and preserves server order and modal controls', async () => {
  const calls: Array<{ path: string; auth: string | null; credentials: RequestCredentials | undefined }> = []
  setAccessToken('not-for-public-proposals')
  vi.stubGlobal('fetch', vi.fn(async (input: URL | RequestInfo, init?: RequestInit) => {
    calls.push({ path: new URL(String(input)).pathname, auth: new Headers(init?.headers).get('Authorization'), credentials: init?.credentials })
    if (String(input).endsWith('/config/')) return json({ enabled: true })
    return json({ results: [benefit(3), benefit(1), benefit(2)] })
  }))

  render(<HomeBenefitPreview />)

  const cards = await screen.findAllByRole('article')
  expect(calls).toEqual([{ path: endpoint, auth: null, credentials: 'omit' }])
  expect(cards.map(card => within(card).getByRole('heading').textContent)).toEqual(['Propuesta 3', 'Propuesta 1', 'Propuesta 2'])
  expect(cards.map(card => within(card).getByRole('button', { name: /Ver beneficio:/ }).getAttribute('aria-label'))).toEqual(['Ver beneficio: Propuesta 3', 'Ver beneficio: Propuesta 1', 'Ver beneficio: Propuesta 2'])
  expect(within(cards[2]).getByText(/Ejemplo/)).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Ver todos los beneficios' }).getAttribute('href')).toBe('/beneficios')
})

it('shows the disabled state on public 404 without falling back to a different catalog request', async () => {
  const calls: string[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: URL | RequestInfo) => {
    calls.push(new URL(String(input)).pathname)
    return json({}, 404)
  }))
  render(<HomeBenefitPreview />)

  expect(await screen.findByText('El catálogo general no está disponible ahora.')).toBeTruthy()
  expect(screen.queryByRole('article')).toBeNull()
  expect(calls).toEqual([endpoint])
})

it('removes stale offers on refocus, exposes a real error and accepts a changed selection on retry', async () => {
  let failing = false
  let results = [benefit(1)]
  const calls: string[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: URL | RequestInfo) => {
    calls.push(new URL(String(input)).pathname)
    if (String(input).endsWith('/config/')) return json({ enabled: true })
    return failing ? json({ detail: 'Servicio no disponible' }, 503) : json({ results })
  }))
  render(<HomeBenefitPreview />)
  expect((await screen.findByRole('article')).textContent).toContain('Propuesta 1')

  failing = true
  act(() => window.dispatchEvent(new Event('focus')))
  expect(screen.queryByRole('article')).toBeNull()
  await screen.findByRole('alert')
  expect(screen.queryByRole('article')).toBeNull()
  failing = false
  results = [benefit(2)]
  fireEvent.click(screen.getByRole('button', { name: 'Volver a intentar' }))
  expect((await screen.findByRole('article')).textContent).toContain('Propuesta 2')
  await waitFor(() => expect(calls).toEqual([endpoint, endpoint, endpoint]))
})

it('shows an empty state when the server has no eligible offers', async () => {
  const fetcher = vi.fn(async (input: URL | RequestInfo) => String(input).endsWith('/config/')
    ? json({ enabled: true })
    : json({ results: [] }))
  vi.stubGlobal('fetch', fetcher)
  render(<HomeBenefitPreview />)
  expect(await screen.findByText('Todavía no hay beneficios publicados.')).toBeTruthy()
  expect(screen.queryByRole('article')).toBeNull()
  expect(fetcher).toHaveBeenCalledTimes(1)
})
