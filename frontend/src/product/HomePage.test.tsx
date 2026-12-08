import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { HomePage } from './HomePage'
import { defaultSiteSettings } from './useSiteSettings'

const catalog = vi.hoisted(() => ({ enabled: true as boolean | null, data: { results: [{ id: 'b1', title: 'Una pausa local', description: '', conditions: 'Presentar el beneficio antes de pedir.', valid_from: null, valid_until: null, demo: true, image_url: null, provider: { id: 'p1', slug: 'local', name: 'Local de ejemplo', category: 'Café', description: '', address: '', hours: '', contact: '', map_url: '', website: '', demo: true, image_url: null } }] }, loading: false, error: '', retry: vi.fn() }))
vi.mock('./useFeaturedCatalog', () => ({ useFeaturedCatalog: () => ({ ...catalog, benefit: catalog.data.results[0], count: catalog.data.results.length, index: 0, select: vi.fn() }) }))
vi.mock('./useCatalogCategories', () => ({ useCatalogCategories: () => ({ categories: [' Café ', 'Paseos'], error: '', loading: false, retry: vi.fn() }) }))
vi.mock('./NetworkCanvas', () => ({ NetworkCanvas: () => <section aria-label="Red">Red de negocios</section> }))
vi.mock('./HomeBenefitPreview', () => ({ HomeBenefitPreview: () => <section aria-label="Propuestas del catálogo"><a href="/beneficios">Ver todos los beneficios</a></section> }))
vi.mock('./map/HomePlaces', () => ({ HomePlaces: () => <div>Comercios en el mapa</div> }))
const firstBenefit = catalog.data.results[0]
afterEach(() => { cleanup(); catalog.enabled = true; catalog.loading = false; catalog.data.results = [firstBenefit] })

describe('Inicio', () => {
  it('lleva del hero y las categorías al catálogo, el recorrido y el pasaporte antes de la red y el mapa', () => {
    render(<HomePage />)
    expect(screen.getAllByRole('region').map(section => section.getAttribute('aria-label')).filter(label => label !== 'Beneficios destacados')).toEqual(['Inicio', 'Próxima parada', 'Propuestas del catálogo', 'En tu recorrido', 'Pasaporte', 'Red', 'Mapa'])
    expect(screen.getByRole('link', { name: /Explorar beneficios/ }).getAttribute('href')).toBe('/beneficios')
    expect(screen.getByRole('link', { name: 'QR de recomendaciones' }).getAttribute('href')).toBe('/referencia')
    const hero = screen.getByRole('region', { name: 'Inicio' })
    const note = within(hero).getByText('Para validar tu visita, escaneá el QR del negocio y usá el PIN que te dan en el local.')
    expect(note.closest('a, button')).toBeNull()
    expect(hero.querySelector('a[href="/consumo"]')).toBeNull()
    expect(screen.getByRole('region', { name: 'En tu recorrido' }).id).toBe('como-funciona')
  })
  it('limpia las tarjetas mientras recarga o se desactiva el catálogo', () => {
    const { rerender } = render(<HomePage />)
    expect(screen.getByRole('heading', { name: firstBenefit.title })).toBeTruthy()
    catalog.loading = true
    rerender(<HomePage />)
    expect(screen.queryByRole('article')).toBeNull()
    catalog.loading = false
    rerender(<HomePage />)
    expect(screen.getByRole('heading', { name: firstBenefit.title })).toBeTruthy()
    catalog.enabled = false
    rerender(<HomePage />)
    expect(screen.queryByRole('article')).toBeNull()
  })
  it('explica visitas con o sin recomendaciones y evita lenguaje técnico', () => {
    const { container } = render(<HomePage />)
    expect(container.textContent).not.toMatch(/colaborador|prestador|carpeta|servidor|referencia técnica/i)
    expect(screen.getByText(/Podés usar beneficios sin recibir recomendaciones/)).toBeTruthy()
  })
  it('abre el catálogo con la categoría exacta, incluso sus espacios', () => {
    const navigate = vi.fn()
    window.addEventListener('llave:navigate', navigate)
    render(<HomePage />)
    fireEvent.click(screen.getByRole('button', { name: 'Café' }))
    const event = navigate.mock.calls[0][0] as CustomEvent<string>
    expect(new URL(event.detail, window.location.origin).searchParams.get('category')).toBe(' Café ')
    fireEvent.click(screen.getByRole('button', { name: 'Todas las categorías' }))
    expect((navigate.mock.calls[1][0] as CustomEvent<string>).detail).toBe('/beneficios')
    window.removeEventListener('llave:navigate', navigate)
  })
  it('presenta la postal demo, condiciones y datos configurables', () => {
    render(<HomePage settings={{ ...defaultSiteSettings, home_title: 'Tu portada configurada', home_description: 'Un recorrido a tu ritmo.' }} />)
    expect(screen.getByRole('heading', { name: 'Una pausa local' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Tu portada configurada' })).toBeTruthy()
    expect(screen.getByText('Un recorrido a tu ritmo.')).toBeTruthy()
    expect(screen.getAllByText(/Ejemplo/).length).toBeGreaterThan(0)
    expect(screen.getAllByText('Presentar el beneficio antes de pedir.').length).toBeGreaterThan(0)
  })
  it.each([false, null])('retira selector y destacado si el catálogo no está vigente: %s', enabled => {
    catalog.enabled = enabled
    render(<HomePage />)
    expect(screen.queryByRole('group', { name: 'Categorías de beneficios' })).toBeNull()
    expect(screen.queryByRole('region', { name: 'Propuestas del catálogo' })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Una pausa local' })).toBeNull()
    if (enabled === false) expect(screen.getByRole('link', { name: 'Ingresar con QR' })).toBeTruthy()
  })
  it('conserva categorías completas sin destacados y ofrece el catálogo', () => {
    const previous = catalog.data.results
    catalog.data.results = []
    render(<HomePage />)
    expect(screen.getByRole('group', { name: 'Categorías de beneficios' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Ver todos los beneficios' })).toBeTruthy()
    catalog.data.results = previous
  })
})
