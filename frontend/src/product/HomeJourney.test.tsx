import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { HomeJourney } from './HomeJourney'

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('recorrido de la portada', () => {
  it('conserva el ancla y las rutas reales sin solicitar datos del viaje', () => {
    const fetcher = vi.fn()
    vi.stubGlobal('fetch', fetcher)

    render(<HomeJourney />)

    expect(document.getElementById('como-funciona')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Conocer la tienda' }).getAttribute('href')).toBe('/tienda')
    expect(screen.getByRole('link', { name: 'Entrar a Mi viaje →' }).getAttribute('href')).toBe('/mi-viaje')
    expect(screen.getByText(/el canje aún no está habilitado/)).toBeTruthy()
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('ofrece el enlace a Mi viaje sin mostrar datos de la cuenta y oculta la ilustración del árbol accesible', () => {
    render(<HomeJourney />)

    expect(screen.queryByRole('definition')).toBeNull()
    expect(screen.getByRole('link', { name: 'Entrar a Mi viaje →' })).toBeTruthy()
    expect(document.querySelector('.home-journey-passport-art')?.getAttribute('aria-hidden')).toBe('true')
    expect(document.querySelector('[aria-hidden="true"] .home-journey-passport-stamp')).toBeTruthy()
  })
})
