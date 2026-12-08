import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { HomePlaces } from './HomePlaces'

type MarkerKeyHandler = (event: { originalEvent: KeyboardEvent }) => void

const places = [
  { id: 'a', name: 'Café Bahía', address: 'San Martín 10', category: 'Café', hours: 'De 9 a 18', contact: '+54 2901 000001', website: '', latitude: -54.807, longitude: -68.319 },
  { id: 'b', name: 'Paseos Bahía', address: 'San Martín 10', category: 'Paseos', hours: '', contact: '', website: '', latitude: -54.807, longitude: -68.319 },
]
const mapEngine = vi.hoisted(() => {
  const fitBounds = vi.fn()
  const popups: HTMLElement[] = []
  const tiles: Record<string, () => void> = {}
  const markerKey = vi.fn<MarkerKeyHandler>()
  return { fitBounds, popups, tiles, markerKey }
})
vi.mock('./leaflet', () => {
  const tileLayer = {
    on: (event: string, listener: () => void) => { mapEngine.tiles[event] = listener },
    addTo: vi.fn(),
  }
  const map = {
    setView: () => map,
    attributionControl: { setPrefix: vi.fn() },
    fitBounds: mapEngine.fitBounds,
    remove: vi.fn(),
  }
  const markers = { addTo: () => markers, remove: vi.fn() }
  const marker = {
    addTo: () => marker,
    on: (event: string, listener: MarkerKeyHandler) => {
      if (event === 'keydown') mapEngine.markerKey.mockImplementation(listener)
    },
    bindPopup: (node: HTMLElement) => mapEngine.popups.push(node),
  }
  return { default: { map: () => map, tileLayer: () => tileLayer, marker: () => marker, divIcon: vi.fn(), layerGroup: () => markers } }
})

const json = (results = places) => new Response(JSON.stringify({ results }), { headers: { 'Content-Type': 'application/json' } })

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
  mapEngine.markerKey.mockReset()
  mapEngine.popups.length = 0
})

describe('mapa público', () => {
  it('permite elegir comercios coincidentes desde el marcador y desde la lista, incluso ante un fallo del fondo', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json()))
    render(<HomePlaces />)
    await screen.findByText('Elegí un punto para ver los datos del comercio y cómo llegar.')
    await vi.waitFor(() => expect(mapEngine.popups).toHaveLength(1))
    fireEvent.click(within(mapEngine.popups[0]).getByRole('button', { name: 'Paseos Bahía' }))
    expect(screen.getByRole('heading', { name: 'Paseos Bahía' })).toBeTruthy()

    act(() => mapEngine.tiles.tileerror())
    expect(await screen.findByText(/El fondo del mapa no está disponible/)).toBeTruthy()
    fireEvent.click(screen.getByText('Ver lugares en lista'))
    fireEvent.click(screen.getByRole('button', { name: /Café Bahía/ }))
    expect(screen.getByRole('heading', { name: 'Café Bahía' })).toBeTruthy()
    expect(screen.getByText('De 9 a 18')).toBeTruthy()
    expect(screen.getByText('+54 2901 000001')).toBeTruthy()

    const url = new URL(screen.getByRole<HTMLAnchorElement>('link', { name: 'Cómo llegar' }).href)
    expect(url.searchParams.get('destination')).toBe('-54.807,-68.319')
    expect(url.searchParams.has('origin')).toBe(false)
  })

  it('espera que la sección se acerque, ofrece reintento y muestra el estado sin comercios', async () => {
    let approach: () => void = () => {}
    class Observer {
      constructor(onIntersect: (entries: { isIntersecting: boolean }[]) => void) {
        approach = () => onIntersect([{ isIntersecting: true }])
      }
      observe() {}
      disconnect() {}
    }
    const fetcher = vi.fn().mockResolvedValueOnce(new Response(null, { status: 503 })).mockResolvedValueOnce(json([]))
    vi.stubGlobal('IntersectionObserver', Observer)
    vi.stubGlobal('fetch', fetcher)
    render(<HomePlaces />)
    expect(fetcher).not.toHaveBeenCalled()

    act(approach)
    fireEvent.click(await screen.findByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByText('Por ahora no hay comercios disponibles en el mapa.')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Explorar beneficios' }).getAttribute('href')).toBe('/beneficios')
  })

  it('abre la ficha de un marcador individual con el teclado', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json([places[0]])))
    render(<HomePlaces />)
    await vi.waitFor(() => expect(mapEngine.fitBounds).toHaveBeenCalledOnce())
    const enter = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true })
    act(() => mapEngine.markerKey({ originalEvent: enter }))
    expect(enter.defaultPrevented).toBe(true)
    expect(screen.getByRole('heading', { name: 'Café Bahía' })).toBeTruthy()
  })

  it('retira la ficha seleccionada si el comercio ya no es público al volver a la pestaña', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(json()).mockResolvedValueOnce(json([places[1]])))
    render(<HomePlaces />)
    fireEvent.click(await screen.findByText('Ver lugares en lista'))
    fireEvent.click(screen.getByRole('button', { name: /Café Bahía/ }))
    expect(screen.getByRole('heading', { name: 'Café Bahía' })).toBeTruthy()

    fireEvent(document, new Event('visibilitychange'))
    await screen.findByText('Elegí un punto para ver los datos del comercio y cómo llegar.')
    expect(screen.queryByRole('button', { name: /Café Bahía/ })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Cómo llegar' })).toBeNull()
    expect(mapEngine.fitBounds).toHaveBeenCalledOnce()
  })
})
