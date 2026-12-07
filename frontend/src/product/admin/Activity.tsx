import { useCallback, useState } from 'react'
import { navigate } from '../navigate'
import { ProductLink } from '../navigation'
import { adminApi } from './api'
import { auditActionLabel, auditResourceLabel } from './data'
import { formatValue } from './formatValue'
import { useAdminLoad } from './hooks'
import type { Page, Row } from './types'
import { LoadState } from './UI'

const activityPath = '/gestion/actividad'
const filters = ['search', 'action', 'resource'] as const
const commonActions = ['users.onboard', 'settings.update', 'consumptions.annul', 'adjustments.resolve', 'products.adjust-stock', 'orders.prepare', 'orders.deliver', 'orders.refund']
const commonResources = ['users', 'providers', 'collaborators', 'benefits', 'consumptions', 'adjustments', 'products', 'orders', 'cancellations', 'payment-operations', 'settings.general', 'settings.catalog', 'settings.credits', 'settings.shop']

const readFilters = (query: URLSearchParams) => ({ search: query.get('search') ?? '', action: query.get('action') ?? '', resource: query.get('resource') ?? '' })
const activityUrl = (query: URLSearchParams) => query.size ? `${activityPath}?${query}` : activityPath

export function Activity({ search }: { search: string }) {
  const query = new URLSearchParams(search)
  const active = readFilters(query)
  const [draft, setDraft] = useState({ source: search, values: active })
  const values = draft.source === search ? draft.values : active
  const filtering = filters.some(key => active[key]) || Boolean(query.get('actor'))
  const setFilter = (key: typeof filters[number], value: string) => setDraft({ source: search, values: { ...values, [key]: value } })
  const clear = () => setDraft({ source: '', values: readFilters(new URLSearchParams()) })

  return <>
    <p className="admin-management-intro">Buscá quién hizo un cambio y abrí el registro para consultar su motivo y los campos afectados.</p>
    <form className="admin-filters admin-order-filters admin-activity-filters" onSubmit={event => {
      event.preventDefault()
      for (const key of filters) {
        const value = values[key].trim()
        if (value) query.set(key, value)
        else query.delete(key)
      }
      query.delete('page')
      const url = activityUrl(query)
      setDraft({ source: query.size ? `?${query}` : '', values: readFilters(query) })
      navigate(url)
    }}>
      <label>Buscar en actividad<input type="search" value={values.search} placeholder="Email, acción o motivo" onChange={event => setFilter('search', event.target.value)} /></label>
      <label>Acción<input list="admin-activity-actions" value={values.action} onChange={event => setFilter('action', event.target.value)} placeholder="Todas las acciones" /></label>
      <datalist id="admin-activity-actions">{commonActions.map(code => <option key={code} value={code} label={auditActionLabel(code)} />)}</datalist>
      <label>Recurso<input list="admin-activity-resources" value={values.resource} onChange={event => setFilter('resource', event.target.value)} placeholder="Todos los recursos" /></label>
      <datalist id="admin-activity-resources">{commonResources.map(code => <option key={code} value={code} label={auditResourceLabel(code)} />)}</datalist>
      <div className="admin-actions admin-filter-actions"><button className="button button-dark">Buscar</button>{(filtering || filters.some(key => values[key])) && <ProductLink className="button button-ghost" href={activityPath} onClick={clear}>Limpiar filtros</ProductLink>}</div>
    </form>
    <ActivityResults key={search} search={search} filtering={filtering} />
  </>
}

function ActivityResults({ search, filtering }: { search: string; filtering: boolean }) {
  const query = new URLSearchParams(search)
  const page = Math.max(1, Number(query.get('page') ?? '1') || 1)
  const load = useCallback((signal: AbortSignal) => adminApi<Page<Row>>(`activity/${search || '?page=1'}`, { signal }), [search])
  const { data, loading, error, reload } = useAdminLoad(load)
  const pageUrl = (value: number) => {
    const next = new URLSearchParams(query)
    if (value > 1) next.set('page', String(value))
    else next.delete('page')
    return activityUrl(next)
  }

  if (!data) return <LoadState loading={loading} error={error} retry={reload} />
  if (!data.results.length) return <section className="admin-panel">
    <h2>{filtering ? 'No hay cambios con estos filtros' : 'Todavía no hay actividad registrada'}</h2>
    {filtering && <p>Probá con un email o elegí otra acción o recurso.</p>}
  </section>

  return <section aria-labelledby="admin-activity-results">
    <p id="admin-activity-results" className="admin-list-count" role="status">{data.count.toLocaleString('es-AR')} {data.count === 1 ? 'registro' : 'registros'}</p>
    <div className="admin-table-scroll"><table className="admin-table admin-activity-table" role="table" aria-label="Cambios registrados">
      <thead role="rowgroup"><tr role="row"><th scope="col">Cambio</th><th scope="col">Responsable</th><th scope="col">Fecha</th><th scope="col">Detalle</th></tr></thead>
      <tbody role="rowgroup">{data.results.map(row => <ActivityRow key={`${String(row.source)}:${row.id}`} row={row} />)}</tbody>
    </table></div>
    {(data.previous || data.next) && <nav className="admin-pagination" aria-label="Páginas de actividad">
      {data.previous ? <ProductLink href={pageUrl(page - 1)}>← Anterior</ProductLink> : <span />}
      <span>Página {page}</span>
      {data.next ? <ProductLink href={pageUrl(page + 1)}>Siguiente →</ProductLink> : <span />}
    </nav>}
  </section>
}

function ActivityRow({ row }: { row: Row }) {
  const action = auditActionLabel(row.action)
  const resource = auditResourceLabel(row.resource)
  const fields = Array.isArray(row.changed_fields) ? row.changed_fields.filter((field): field is string => typeof field === 'string') : []
  return <tr role="row">
    <td className="admin-order-identity" role="cell"><strong>{action}</strong><span>{resource}</span></td>
    <td data-label="Responsable" role="cell">{row.actor_email ? String(row.actor_email) : 'Sin responsable registrado'}</td>
    <td data-label="Fecha" role="cell">{formatValue(row.created_at, 'created_at')}</td>
    <td className="admin-activity-detail" role="cell"><details><summary aria-label={`Ver detalle de ${action}`}>Ver detalle</summary>
      <dl><div><dt>Motivo</dt><dd>{row.reason ? String(row.reason) : 'Sin motivo registrado'}</dd></div>
        {fields.length > 0 && <div><dt>Campos modificados</dt><dd>{formatValue(fields, 'changed_fields')}</dd></div>}
        {row.object_id != null && row.object_id !== '' && <div><dt>Identificador del registro</dt><dd>{String(row.object_id)}</dd></div>}
      </dl>
    </details></td>
  </tr>
}
