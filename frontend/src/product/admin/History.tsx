import { ProductLink } from '../navigation'
import { auditActionLabel, fieldLabels, orderHistories } from './data'
import { formatValue } from './formatValue'
import type { Page, Row } from './types'

export function HistoryTable({ rows, columns }: { rows: readonly Row[]; columns: readonly string[] }) {
  if (!rows.length) return <p>Sin registros.</p>
  return <div className="admin-table-scroll"><table className="admin-table"><thead><tr>{columns.map(name => <th scope="col" key={name}>{fieldLabels[name]}</th>)}</tr></thead><tbody>{rows.map((row, index) => <tr key={String(row.id ?? index)}>{columns.map(name => <td key={name} data-label={fieldLabels[name]}>{name === 'action' ? auditActionLabel(row[name]) : formatValue(row[name])}</td>)}</tr>)}</tbody></table></div>
}

export function WalletMovements({ movements, search, base }: { movements: Page<Row>; search: string; base: string }) {
  const query = new URLSearchParams(search)
  const page = Math.max(1, Number(query.get('page')) || 1)
  const go = (target: number) => {
    const next = new URLSearchParams(search)
    next.set('page', String(target))
    window.dispatchEvent(new CustomEvent('llave:navigate', { detail: `${base}?${next}` }))
  }
  return <section className="admin-panel" id="movimientos" tabIndex={-1} aria-labelledby="wallet-movements-title">
    <h2 id="wallet-movements-title">Movimientos de billetera</h2>
    {movements.results.length === 0 ? <p className="admin-muted">Todavía no hay movimientos en esta billetera.</p> : <>
      <p className="admin-result-count" role="status">{movements.count.toLocaleString('es-AR')} {movements.count === 1 ? 'movimiento' : 'movimientos'}</p>
      <div className="admin-table-scroll"><table className="admin-table admin-credit-movements" role="table" aria-label="Historial de movimientos">
        <thead role="rowgroup"><tr role="row"><th scope="col">Movimiento</th><th scope="col">Variación</th><th scope="col">Fecha</th><th scope="col">Referencia</th><th scope="col">Movimiento de origen</th></tr></thead>
        <tbody role="rowgroup">{movements.results.map(row => <tr role="row" key={row.id}>
          <td role="cell" data-label="Movimiento">{row.kind === 'REVERSAL' ? 'Anulación' : formatValue(row.kind)}</td>
          <td role="cell" data-label="Variación">{typeof row.delta === 'number' ? <span className="admin-credit-amount" data-tone={row.delta > 0 ? 'positive' : undefined}>{row.delta.toLocaleString('es-AR', { signDisplay: 'exceptZero' })} {Math.abs(row.delta) === 1 ? 'crédito' : 'créditos'}</span> : formatValue(row.delta)}</td>
          <td role="cell" data-label="Fecha">{formatValue(row.created_at)}</td>
          <td role="cell" data-label="Referencia"><MovementReference value={row.reference} /></td>
          <td role="cell" data-label="Movimiento de origen">{formatValue(row.source_entry)}</td>
        </tr>)}</tbody>
      </table></div>
    </>}
    {(movements.previous || movements.next) && <nav className="admin-pagination" aria-label="Páginas de movimientos"><button disabled={!movements.previous} onClick={() => go(page - 1)}>← Anterior</button><span>Página {page}</span><button disabled={!movements.next} onClick={() => go(page + 1)}>Siguiente →</button></nav>}
  </section>
}

const movementDestinations: Record<string, { path: string; label: string }> = {
  consumption: { path: 'consumos', label: 'Consumo' },
  adjustment: { path: 'ajustes', label: 'Ajuste' },
  shop: { path: 'pedidos', label: 'Pedido' },
}

function MovementReference({ value }: { value: unknown }) {
  if (typeof value !== 'string') return formatValue(value)
  const [kind, id] = value.split(':')
  if (!id || !Object.hasOwn(movementDestinations, kind)) return formatValue(value)
  const destination = movementDestinations[kind]
  return <ProductLink href={`/gestion/${destination.path}/${encodeURIComponent(id)}`} title={value}>{destination.label} {id.slice(0, 8)}</ProductLink>
}

export function OrderHistory({ name, value, hideHeading = false }: { name: string; value: unknown; hideHeading?: boolean }) {
  const rows = Array.isArray(value) ? value as Row[] : []
  return <div>{!hideHeading && <h3>{fieldLabels[name]}</h3>}<HistoryTable rows={rows} columns={orderHistories[name]} />{name === 'payment_operations' && rows.length > 0 && <p><ProductLink href="/gestion/operaciones-pago">Gestionar operaciones de pago →</ProductLink></p>}</div>
}
