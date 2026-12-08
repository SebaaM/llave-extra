import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Trip } from './JourneyPage'
import type { Consumption } from './api'

const history = [
  { id: 'visit-1', provider_id: 'p1', provider_name: 'Café del canal', collaborator_id: null, award: 1200, state: 'VALID', created_at: '2026-10-20T15:00:00Z' },
  { id: 'visit-2', provider_id: 'p2', provider_name: 'Paseos del sur', collaborator_id: 'folder', award: 500, state: 'ANNULLED', created_at: '2026-10-21T15:00:00Z' },
  { id: 'visit-3', provider_id: 'p3', collaborator_id: null, award: 0, state: 'VALID', created_at: '2026-10-22T15:00:00Z' },
  { id: 'visit-4', provider_id: 'p4', collaborator_id: null, award: 0, state: 'ANNULLED', created_at: '2026-10-23T15:00:00Z' },
] satisfies Consumption[]

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('Mi viaje', () => {
  it('abre la libreta en escritorio con el nombre y los tres sellos más recientes', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch')
    const keyboard = userEvent.setup()
    const { container } = render(<Trip wallet={null} progress={null} history={history} personalDetails={{ first_name: 'Ana', last_name: 'López', complete: true }} onRefresh={vi.fn()} />)
    const book = screen.getByRole('group', { name: 'Libreta de tu viaje abierta' })
    expect(within(book).getByRole('heading', { name: 'Ana López' })).toBeTruthy()
    expect(within(book).getByText('2 comercios visitados')).toBeTruthy()
    expect(within(book).getByRole('link', { name: 'Editar mi nombre' }).getAttribute('href')).toBe('/perfil')
    expect(screen.getByText('Páginas 1 y 2 de 3')).toBeTruthy()
    expect(within(book).getAllByRole('listitem')).toHaveLength(3)
    expect(within(book).queryByRole('button', { name: /Café del canal/ })).toBeNull()
    expect(within(book).getAllByText('Anulada')).toHaveLength(2)

    await keyboard.click(screen.getByRole('button', { name: 'Siguiente' }))
    expect(screen.getByText('Página 3 de 3')).toBeTruthy()
    const fourth = within(book).getByRole('button', { name: /Café del canal/ })
    expect(within(fourth).getByText('CC').closest('[aria-hidden]')).toBeTruthy()
    await keyboard.click(fourth)
    const detail = screen.getByRole('region', { name: 'Café del canal' })
    expect(within(detail).getByText('1.200 créditos acreditados')).toBeTruthy()
    expect(document.activeElement).toBe(within(detail).getByRole('heading'))
    await keyboard.keyboard('{Escape}')
    expect(document.activeElement).toBe(fourth)
    expect(screen.queryByRole('region', { name: 'Café del canal' })).toBeNull()
    expect(container.querySelectorAll('img')).toHaveLength(0)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('muestra una página en móvil y conserva el folio al pasar a escritorio', async () => {
    let wide = false
    const changes = new Set<() => void>()
    vi.stubGlobal('matchMedia', vi.fn(() => ({
      get matches() { return wide },
      addEventListener: (_event: string, callback: () => void) => { changes.add(callback) },
      removeEventListener: (_event: string, callback: () => void) => { changes.delete(callback) },
    })))
    const keyboard = userEvent.setup()
    render(<Trip wallet={null} progress={null} history={history} personalDetails={{ first_name: '', last_name: '', complete: false }} onRefresh={vi.fn()} />)
    const book = screen.getByRole('group', { name: 'Libreta de tu viaje abierta' })
    expect(within(book).getByRole('heading', { name: 'Tu pasaporte' })).toBeTruthy()
    expect(within(book).getByRole('link', { name: 'Completar mi perfil' }).getAttribute('href')).toBe('/perfil')
    expect(screen.getByText('Página 1 de 3')).toBeTruthy()
    expect(within(book).queryByRole('list')).toBeNull()
    await keyboard.click(screen.getByRole('button', { name: 'Ver mis sellos' }))
    expect(screen.getByText('Página 2 de 3')).toBeTruthy()
    expect(document.activeElement).toBe(within(book).getByRole('region', { name: 'Hoja de sellos 1' }))
    await keyboard.keyboard('{ArrowRight}')
    expect(screen.getByText('Página 3 de 3')).toBeTruthy()
    act(() => { wide = true; changes.forEach(callback => callback()) })
    expect(screen.getByText('Página 3 de 3')).toBeTruthy()
    await keyboard.click(within(book).getByRole('button', { name: /Café del canal/ }))
    await keyboard.click(screen.getByRole('button', { name: 'Volver al sello' }))
    expect(document.activeElement).toBe(within(book).getByRole('button', { name: /Café del canal/ }))
    await keyboard.click(screen.getByRole('button', { name: 'Historial' }))
    expect(within(screen.getByRole('list', { name: 'Visitas registradas' })).getAllByRole('listitem')).toHaveLength(4)
  })

  it.each([0, 1, 3, 4, 19])('pagina %i visitas sin omitir sellos', count => {
    const visits = Array.from({ length: count }, (_, index) => ({ ...history[0], id: String(index).padStart(2, '0'), provider_name: 'Comercio ' + String(index) }))
    render(<Trip wallet={null} progress={null} history={visits} onRefresh={vi.fn()} />)
    const book = screen.getByRole('group', { name: 'Libreta de tu viaje abierta' })
    if (count === 0) {
      expect(within(book).getByRole('heading', { name: 'Tu primer sello todavía no llegó.' })).toBeTruthy()
      expect(screen.queryByRole('button', { name: 'Siguiente' })).toBeNull()
      return
    }
    const seen: string[] = []
    const next = screen.getByRole('button', { name: 'Siguiente' })
    for (let spread = 0; spread < Math.ceil((1 + Math.ceil(count / 3)) / 2); spread += 1) {
      seen.push(...Array.from(book.querySelectorAll('.passport-stamp-caption strong'), node => node.textContent ?? ''))
      fireEvent.click(next)
    }
    expect(next.getAttribute('aria-disabled')).toBe('true')
    expect(seen).toEqual(visits.map(visit => visit.provider_name).reverse())
  })

  it('conserva las fechas, estados y créditos de todas las visitas en el historial reciente', async () => {
    const keyboard = userEvent.setup()
    render(<Trip wallet={null} progress={null} history={history} onRefresh={vi.fn()} />)
    const compact = screen.getByRole('button', { name: 'Historial' })
    compact.focus()
    await keyboard.keyboard('{Enter}')
    expect(compact.getAttribute('aria-pressed')).toBe('true')
    expect(document.activeElement).toBe(compact)
    const visits = within(screen.getByRole('list', { name: 'Visitas registradas' })).getAllByRole('listitem')
    expect(visits).toHaveLength(4)
    expect(within(visits[0]).getByRole('heading', { name: 'Visita anulada' })).toBeTruthy()
    expect(within(visits[1]).getByRole('heading', { name: 'Visita verificada' })).toBeTruthy()
    expect(within(visits[1]).getByText('Sin créditos acreditados')).toBeTruthy()
    expect(within(visits[2]).getByText('500 créditos al registrar la visita')).toBeTruthy()
    expect(within(visits[2]).getByText('Esta visita ya no forma parte de tu progreso.')).toBeTruthy()
    expect(within(visits[3]).getByRole('heading', { name: 'Café del canal' })).toBeTruthy()
    expect(within(visits[3]).getByText('1.200 créditos acreditados')).toBeTruthy()
    expect(visits[3].querySelector('time')?.getAttribute('datetime')).toBe(history[0].created_at)
  })
  it('mantiene saldo, progreso y meta del servidor aunque el historial sea parcial o el saldo esté congelado', () => {
    const refresh = vi.fn()
    render(<Trip wallet={{ balance: 9, redemptions_frozen: true }} progress={{ total: 8, target: 12, completed: false }} history={history.slice(0, 1)} onRefresh={refresh} />)
    const progress = screen.getByRole('progressbar', { name: 'Progreso de visitas válidas' })
    expect(progress.getAttribute('value')).toBe('8')
    expect(progress.getAttribute('max')).toBe('12')
    expect(screen.getByText('Te faltan 4 visitas para la meta actual.')).toBeTruthy()
    expect(screen.getByText('9')).toBeTruthy()
    expect(screen.getByText('El uso de créditos está pausado mientras se revisa tu cuenta.')).toBeTruthy()
    expect(screen.getByText('Gastar créditos no borra tus visitas.')).toBeTruthy()
    expect(screen.getByRole('link', { name: /Explorar la tienda · Vista previa/ }).getAttribute('href')).toBe('/tienda')
    fireEvent.click(screen.getByRole('button', { name: 'Actualizar' }))
    expect(refresh).toHaveBeenCalledOnce()
  })

  it('distingue datos todavía nulos de saldo y progreso cero, también en Historial', () => {
    const { rerender } = render(<Trip wallet={null} progress={null} history={[]} onRefresh={vi.fn()} />)
    expect(screen.getByText('Saldo todavía no disponible.')).toBeTruthy()
    expect(screen.getByText('Progreso todavía no disponible.')).toBeTruthy()
    expect(screen.queryByRole('progressbar')).toBeNull()
    expect(screen.queryByText(/Te faltan/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Historial' }))
    expect(screen.getByRole('heading', { name: 'Tu primer sello todavía no llegó.' })).toBeTruthy()
    rerender(<Trip wallet={{ balance: 0, redemptions_frozen: false }} progress={{ total: 0, target: 5, completed: false }} history={[]} onRefresh={vi.fn()} />)
    expect(screen.queryByText('Saldo todavía no disponible.')).toBeNull()
    expect(screen.queryByText('Progreso todavía no disponible.')).toBeNull()
    expect(screen.getByRole('progressbar').getAttribute('value')).toBe('0')
    expect(screen.getByText('Te faltan 5 visitas para la meta actual.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Historial' }).getAttribute('aria-pressed')).toBe('true')
  })

  it.each([['8', { total: 8, target: 5, completed: true }, 'Llegaste a la meta actual.'], ['4', { total: 4, target: 5, completed: false }, 'Te falta 1 visita para la meta actual.']] as const)('indica cuándo alcanza la meta y conserva el total %s', (_label, progress, remaining) => {
    render(<Trip wallet={null} progress={progress} history={[]} onRefresh={vi.fn()} />)
    expect(screen.getByRole('progressbar').getAttribute('value')).toBe(String(progress.total))
    expect(screen.getByText(remaining)).toBeTruthy()
  })

  it('preserva texto largo y trata nombre vacío como ausente en ambas vistas', () => {
    const longName = 'Un comercio con un nombre muy extenso '.repeat(12)
    const { container } = render(<Trip wallet={null} progress={null} history={[{ ...history[0], provider_name: longName }, { ...history[1], provider_name: '   ' }]} onRefresh={vi.fn()} />)
    expect(screen.getByRole('button', { name: new RegExp(longName.trim()) }).textContent).toContain(longName.trim())
    expect(Array.from(container.querySelectorAll('.passport-impression > span')).map(mark => mark.textContent)).toEqual(['—', 'CE'])
    expect(screen.getByRole('button', { name: /Visita anulada/ })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Historial' }))
    expect(screen.getByRole('heading', { name: longName.trim() }).textContent).toBe(longName.trim())
    expect(screen.queryByRole('link', { name: longName })).toBeNull()
  })

  it('no inventa restantes ni barra cuando las cifras de progreso son inválidas', () => {
    render(<Trip wallet={null} progress={{ total: -1, target: 0, completed: false }} history={[]} onRefresh={vi.fn()} />)
    expect(screen.queryByRole('progressbar')).toBeNull()
    expect(screen.queryByText(/Te faltan/)).toBeNull()
    expect(screen.getByText('Progreso todavía no disponible.')).toBeTruthy()
  })

  it('tolera nombre nulo y fecha ausente sin convertir un estado desconocido en visita válida', () => {
    render(<Trip wallet={null} progress={null} history={[{ ...history[0], provider_name: null, state: 'UNKNOWN', created_at: '' }]} onRefresh={vi.fn()} />)
    expect(screen.getByRole('button', { name: /Estado de visita no disponible/ })).toBeTruthy()
    expect(screen.getByText('Fecha no disponible')).toBeTruthy()
    expect(screen.queryByText('Visita verificada')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Historial' }))
    expect(screen.getByRole('heading', { name: 'Estado de visita no disponible' })).toBeTruthy()
  })
})
