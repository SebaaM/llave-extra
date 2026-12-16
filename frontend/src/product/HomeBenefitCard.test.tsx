import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { HomeBenefitCard } from './HomeBenefitCard'
import type { PublicBenefit } from './catalog'

const benefit: PublicBenefit = {
  id: 'local-1', title: 'Una pausa en el canal', description: 'Mencioná el beneficio al reservar.',
  conditions: 'Hasta 10% de descuento en tu reserva.', valid_from: '2026-11-01', valid_until: null, demo: true, image_url: null,
  provider: { id: 'p1', slug: 'local', name: 'Mesa del Canal', category: 'Gastronomía', description: '', address: '', hours: '', contact: '', map_url: '', website: '', demo: true, image_url: null },
}

afterEach(cleanup)

it('abre la ficha completa desde toda la tarjeta y conserva el límite del descuento', () => {
  render(<HomeBenefitCard benefit={benefit} />)
  const link = screen.getByRole('link', { name: 'Ver beneficio: Una pausa en el canal' })
  expect(link.getAttribute('href')).toBe('/beneficios/local-1')
  for (const text of ['10%', 'Hasta', benefit.title, benefit.conditions, 'Ver beneficio completo']) {
    expect(screen.getByText(text).closest('a')).toBe(link)
  }
  expect(link.querySelector('.catalog-photo')).toBeTruthy()
})

it.each([
  ['Reservá con el 30% de seña.', ''],
  ['No aplica el 10% de descuento los feriados.', ''],
  ['10% de descuento no disponible.', ''],
  ['10% de descuento.', '20% de descuento.'],
  ['Hasta 100,5% de descuento.', ''],
  ['15% de comisión.', ''],
])('no anuncia porcentajes ambiguos: %s', (conditions, description) => {
  const { container } = render(<HomeBenefitCard benefit={{ ...benefit, conditions, description }} />)
  expect(container.querySelector('.home-benefit-saving')).toBeNull()
  expect(screen.getByRole('link', { name: /Ver beneficio/ })).toBeTruthy()
})
