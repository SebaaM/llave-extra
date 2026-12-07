import { formatValue } from './formatValue'
import type { Row } from './types'

const pesos = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' })

export function ProductPrice({ row }: { row: Row }) {
  const money = typeof row.price_money === 'string' && row.price_money && Number.isFinite(Number(row.price_money)) ? pesos.format(Number(row.price_money)) : null
  const credits = typeof row.price_credits === 'number' ? `${row.price_credits.toLocaleString('es-AR')} créditos` : null
  return <>{money && <span>{money}</span>}{credits && <span>{credits}</span>}{!money && !credits && '—'}</>
}

export function Publication({ row, category = false }: { row: Row; category?: boolean }) {
  if (typeof row.active !== 'boolean') return <>—</>
  if (category) return <span className="admin-state-label" data-tone={row.active ? 'positive' : 'neutral'}>{row.active ? 'Activa' : 'Inactiva'}</span>
  if (row.active && row.category_active === false) return <span className="admin-state-label" data-tone="attention">Oculto por categoría inactiva</span>
  return <span className="admin-state-label" data-tone={row.active ? 'positive' : 'neutral'}>{row.active ? 'Publicado' : 'Borrador'}</span>
}

export function StockValue({ value, threshold }: { value: unknown; threshold?: number }) {
  if (typeof value !== 'number') return <>—</>
  const low = threshold !== undefined && value <= threshold && value > 0
  return <><strong className="admin-stock-number">{value.toLocaleString('es-AR')} {value === 1 ? 'unidad' : 'unidades'}</strong>{(value === 0 || low) && <span className="admin-state-label" data-tone={low ? 'attention' : 'closed'}>{low ? 'Stock bajo' : 'Agotado'}</span>}</>
}

export function StockDelta({ value }: { value: unknown }) {
  return <strong className="admin-stock-delta" data-direction={typeof value === 'number' && value > 0 ? 'in' : 'out'}>{typeof value === 'number' && value > 0 ? '+' : ''}{formatValue(value)}</strong>
}
