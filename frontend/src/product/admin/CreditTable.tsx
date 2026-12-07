import { ProductLink } from '../navigation'
import type { CreditResource } from './creditOperations'
import { formatValue } from './formatValue'
import type { Row } from './types'

const columns: Record<CreditResource, readonly string[]> = {
  consumptions: ['Cliente', 'Estado', 'Créditos otorgados', 'Fecha'],
  wallets: ['Cliente', 'Canjes', 'Saldo'],
  adjustments: ['Cliente', 'Estado', 'Faltante inicial', 'Fecha de apertura'],
  'credit-rules': ['Prestador', 'Créditos por visita'],
}

export function CreditAmount({ value }: { value: unknown }) {
  return typeof value === 'number' ? <span className="admin-credit-amount">{formatValue(value)} {value === 1 ? 'crédito' : 'créditos'}</span> : formatValue(value)
}

export function CreditState({ kind, row }: { kind: Exclude<CreditResource, 'credit-rules'>; row: Row }) {
  const [label, tone] = kind === 'consumptions'
    ? row.state === 'VALID' ? ['Válido', 'positive'] : row.state === 'ANNULLED' ? ['Anulado', 'closed'] : ['Estado sin informar', undefined]
    : kind === 'adjustments'
      ? row.resolved_at ? ['Resuelto', 'positive'] : ['Pendiente', 'attention']
      : row.redemptions_frozen === true ? ['Suspendidos', 'attention'] : row.redemptions_frozen === false ? ['Habilitados', 'positive'] : ['Estado sin informar', undefined]
  return <span className="admin-state-label" data-tone={tone}>{label}</span>
}

export function CreditTable({ kind, title, base, search, rows }: { kind: CreditResource; title: string; base: string; search: string; rows: Row[] }) {
  return <div className="admin-table-scroll">
    <table className="admin-table admin-order-table admin-credit-table" role="table" aria-label={title}>
      <thead role="rowgroup"><tr role="row">{columns[kind].map(label => <th scope="col" key={label}>{label}</th>)}<th scope="col">Acción</th></tr></thead>
      <tbody role="rowgroup">{rows.map(row => {
        const id = encodeURIComponent(String(row.id))
        const href = `${base}/${id}${search}`
        const identity = kind === 'credit-rules' ? row.provider_name : row.tourist_email
        const action = kind === 'wallets' ? 'Ver movimientos' : kind === 'credit-rules' ? 'Editar regla' : kind === 'adjustments' && !row.resolved_at ? 'Resolver ajuste' : 'Ver ficha'
        const target = kind === 'wallets' ? '#movimientos' : kind === 'credit-rules' ? '#editar' : kind === 'adjustments' && !row.resolved_at ? '#acciones' : ''
        return <tr role="row" key={id}>
          <td role="cell" className="admin-order-identity">
            <ProductLink className="admin-order-row-link" id={`registro-${id}`} href={href}>{formatValue(identity)}</ProductLink>
            {kind === 'consumptions' && <span className="admin-order-reference">{formatValue(row.provider_name)}</span>}
            {kind === 'credit-rules' && <span className="admin-order-reference">Regla por prestador</span>}
          </td>
          {kind !== 'credit-rules' && <td role="cell" data-label={kind === 'wallets' ? 'Canjes' : 'Estado'}><CreditState kind={kind} row={row} />{kind === 'adjustments' && Boolean(row.resolved_at) && <span className="admin-credit-resolution">{formatValue(row.resolution)}</span>}</td>}
          <td role="cell" data-label={columns[kind][kind === 'credit-rules' ? 1 : 2]}><CreditAmount value={kind === 'credit-rules' ? row.reward : kind === 'wallets' ? row.balance : kind === 'adjustments' ? row.shortfall : row.award} /></td>
          {(kind === 'consumptions' || kind === 'adjustments') && <td role="cell" data-label={columns[kind][3]}>{formatValue(row.created_at)}</td>}
          <td role="cell" className="admin-order-row-action"><ProductLink href={`${href}${target}`} aria-label={`${action} · ${identity ?? row.id} (${String(row.id).slice(0, 8)})`}>{action}</ProductLink></td>
        </tr>
      })}</tbody>
    </table>
  </div>
}
