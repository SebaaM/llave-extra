import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { TripProgress } from './TripProgress'

afterEach(cleanup)

describe('Hitos del pasaporte', () => {
  it('muestra el próximo bono y permite consultar los estados del servidor', () => {
    render(<TripProgress progress={{ total: 5, target: 8, completed: false, milestones: [
      { visits: 2, credits: 50, status: 'review' },
      { visits: 3, credits: 100, status: 'awarded' },
      { visits: 5, credits: 150, status: 'pending' },
      { visits: 6, credits: 200, status: 'upcoming' },
    ] }} />)

    expect(screen.getByText('Te falta 1 visita para sumar 200 créditos.')).toBeTruthy()
    expect(screen.getByRole('progressbar').getAttribute('aria-valuetext')).toBe('5 visitas válidas de 8.')
    fireEvent.click(screen.getByLabelText('Ver el hito de 6 visitas'))
    expect(screen.getByText('Ver todos los hitos').closest('details')?.open).toBe(true)
    expect(document.activeElement).toBe(screen.getByText('+200 créditos').closest('li'))
    expect(screen.getByText('Acreditado')).toBeTruthy()
    expect(screen.getByText('Acreditación pendiente')).toBeTruthy()
    expect(screen.getByText('En revisión')).toBeTruthy()
  })

  it('mantiene el conteo real al pasar la meta y acepta respuestas sin hitos', () => {
    render(<TripProgress progress={{ total: 9, target: 8, completed: true }} />)
    expect(screen.getByText('Llegaste a la meta actual.')).toBeTruthy()
    expect(screen.getByRole('progressbar').getAttribute('aria-valuetext')).toBe('9 visitas válidas de 8.')
    expect(screen.queryByText('Ver todos los hitos')).toBeNull()
  })
})
