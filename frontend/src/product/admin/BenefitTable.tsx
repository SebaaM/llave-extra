import type { ReactNode } from 'react'
import { ProductLink } from '../navigation'
import { formatValue } from './formatValue'

export type BenefitRow = {
  id: string | number
  title?: unknown
  provider_name?: unknown
  status?: unknown
  valid_from?: unknown
  valid_until?: unknown
  featured?: unknown
}

const localDay = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeZone: 'America/Argentina/Ushuaia' })
const displayDay = new Intl.DateTimeFormat('es-AR', { dateStyle: 'short', timeZone: 'UTC' })
const isDate = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
const calendarDate = (value: string) => displayDay.format(new Date(`${value}T00:00:00Z`))

export function BenefitPublication({ status }: { status: unknown }) {
  return typeof status === 'string' ? <span className="admin-state-label" data-tone={status === 'PUBLISHED' ? 'positive' : 'neutral'}>{formatValue(status)}</span> : <>—</>
}

export function BenefitDates({ row }: { row: BenefitRow }) {
  const from = isDate(row.valid_from) ? row.valid_from : null
  const until = isDate(row.valid_until) ? row.valid_until : null
  const today = localDay.format()
  let status: ReactNode = null
  if (until && until < today) status = <span className="admin-state-label" data-tone="closed">Vencido</span>
  else if (from && from > today) status = <span className="admin-state-label" data-tone="attention">Programado</span>
  return <span className="admin-benefit-dates">
    {status}
    {from && <span>Desde <time dateTime={from}>{calendarDate(from)}</time></span>}
    {until && <span>Hasta <time dateTime={until}>{calendarDate(until)}</time></span>}
    {!from && !until && (row.valid_from === null && row.valid_until === null ? 'Sin fechas límite' : '—')}
  </span>
}

export function BenefitTable<T extends BenefitRow>({ label, rows, href, action, showFeatured = false }: {
  label: string; rows: T[]; href: (row: T) => string; action: (row: T) => ReactNode; showFeatured?: boolean
}) {
  return <div className="admin-table-scroll admin-benefit-table">
    <table className="admin-table" role="table" aria-label={label}>
      <thead role="rowgroup"><tr role="row"><th scope="col">Beneficio</th><th scope="col">Publicación</th><th scope="col">Vigencia</th><th scope="col">Acción</th></tr></thead>
      <tbody role="rowgroup">{rows.map(row => <tr key={row.id} role="row">
        <td className="admin-benefit-identity" role="rowheader"><ProductLink id={`registro-${encodeURIComponent(String(row.id))}`} href={href(row)}>{formatValue(row.title)}</ProductLink><span>{formatValue(row.provider_name)}</span></td>
        <td role="cell" data-label="Publicación"><span className="admin-benefit-status"><BenefitPublication status={row.status} />{showFeatured && row.featured === true && <small>Seleccionado para el carrusel</small>}</span></td>
        <td role="cell" data-label="Vigencia"><BenefitDates row={row} /></td>
        <td role="cell" className="admin-benefit-row-action">{action(row)}</td>
      </tr>)}</tbody>
    </table>
  </div>
}
