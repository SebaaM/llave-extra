import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { HomeBenefitCard } from './HomeBenefitCard'
import type { PublicBenefit } from './catalog'

const benefit: PublicBenefit = {
  id: 'local-1', title: 'Una pausa en el canal', description: 'Mencioná el beneficio al reservar.',
  conditions: 'Hasta 10% de descuento en tu reserva.', valid_from: '2026-11-01', valid_until: null, demo: true, image_url: null,
  provider: { id: 'p1', slug: 'local', name: 'Mesa del Canal', category: 'Gastronomía', description: '', address: '', hours: '', contact: '', map_url: '', website: '', demo: true, image_url: null },
}

const dialogPrototype = HTMLDialogElement.prototype
const originalMethods = ['showModal', 'close'].map(name => [name, Object.getOwnPropertyDescriptor(dialogPrototype, name)] as const)
beforeEach(() => {
  Object.defineProperties(dialogPrototype, {
    showModal: { configurable: true, value(this: HTMLDialogElement) { this.open = true; this.querySelector('button')?.focus() } },
    close: { configurable: true, value(this: HTMLDialogElement) { this.open = false; this.dispatchEvent(new Event('close')) } },
  })
})
afterEach(() => {
  cleanup()
  for (const [name, descriptor] of originalMethods) {
    if (descriptor) Object.defineProperty(dialogPrototype, name, descriptor)
    else Reflect.deleteProperty(dialogPrototype, name)
  }
})

it('resalta el descuento explícito sin perder el límite y conserva las condiciones completas al abrir la tarjeta', () => {
  render(<HomeBenefitCard benefit={benefit} />)
  expect(screen.getByText('10%')).toBeTruthy()
  expect(screen.getByText('Hasta')).toBeTruthy()
  const trigger = screen.getByRole('button', { name: 'Ver beneficio: Una pausa en el canal' })
  fireEvent.click(trigger)
  const dialog = screen.getByRole('dialog', { name: benefit.title })
  expect(within(dialog).getByText(benefit.description)).toBeTruthy()
  expect(within(dialog).getByText(benefit.conditions)).toBeTruthy()
  expect(within(dialog).getByText(/Vigencia/)).toBeTruthy()
  expect(within(dialog).getByRole('link', { name: 'Ver ficha completa' }).getAttribute('href')).toBe('/beneficios/local-1')
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cerrar detalle' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(document.activeElement).toBe(trigger)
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
  expect(screen.getByRole('button', { name: /Ver beneficio/ })).toBeTruthy()
})
