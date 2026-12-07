import { useCallback, useState } from 'react'
import type { FormEvent } from 'react'
import { ApiError } from '../api'
import { navigate } from '../navigate'
import { ProductLink } from '../navigation'
import { collection } from './api'
import { BenefitCatalog } from './BenefitCatalog'
import { creditLists, isCreditResource } from './creditOperations'
import { CreditTable } from './CreditTable'
import { fieldLabels } from './data'
import { directoryLists, isDirectoryResource, onboardingPath } from './directory'
import { DirectoryTable } from './DirectoryTable'
import { useAdminLoad, useListReturnFocus } from './hooks'
import { InventoryList } from './InventoryList'
import { isOrderResource, orderLists, orderPrimaryAction, orderTotal } from './orderOperations'
import { OrderState } from './OrderState'
import type { Resource } from './types'
import { LoadState } from './UI'
import { formatValue } from './formatValue'
import { isInventoryResource, routeFor } from './routes'

const extraFilters: Record<string, readonly [string, string, 'text' | 'number' | 'date'][]> = {
  consumptions: [['provider', 'ID del prestador', 'text'], ['tourist', 'ID del Cliente', 'number'], ['collaborator', 'ID del colaborador', 'text']],
  wallets: [['tourist', 'ID del Cliente', 'number']], adjustments: [['tourist', 'ID del Cliente', 'number']], orders: [['customer', 'ID del Cliente', 'number']],
  'credit-rules': [['provider', 'ID del prestador', 'text']],
}
const dated = new Set(['consumptions', 'adjustments'])

export function ResourceList({ resource, search }: { resource: Resource; search: string }) {
  if (resource.key === 'benefits') return <BenefitCatalog search={search} />
  return isInventoryResource(resource.key) ? <InventoryList resource={resource} kind={resource.key} search={search} /> : <GeneralResourceList resource={resource} search={search} />
}

function GeneralResourceList({ resource, search }: { resource: Resource; search: string }) {
  const query = new URLSearchParams(search)
  const orderResource = isOrderResource(resource.key) ? resource.key : null
  const directoryResource = isDirectoryResource(resource.key) ? resource.key : null
  const creditResource = isCreditResource(resource.key) ? resource.key : null
  const [searchInput, setSearchInput] = useState({ source: search, value: query.get('search') ?? '' })
  const term = searchInput.source === search ? searchInput.value : query.get('search') ?? ''
  const page = Math.max(1, Number(query.get('page') ?? '1') || 1)
  const base = `/gestion/${routeFor(resource.key)}`
  const load = useCallback(async (signal: AbortSignal) => {
    const params = new URLSearchParams(search)
    params.set('page', String(page))
    try { return await collection(resource.key, params.toString(), signal) }
    catch (error) {
      if ((!directoryResource && !creditResource) || page === 1 || !(error instanceof ApiError) || error.status !== 404) throw error
      params.delete('page')
      const first = await collection(resource.key, params.toString(), signal)
      if (!signal.aborted) navigate(`${base}${params.size ? `?${params}` : ''}${window.location.hash.startsWith('#registro-') ? window.location.hash : ''}`)
      return first
    }
  }, [base, directoryResource, creditResource, resource.key, search, page])
  const { data, loading, error, reload } = useAdminLoad(load)
  useListReturnFocus(Boolean(data && (orderResource || directoryResource || creditResource)), search)
  const detailQuery = new URLSearchParams(search)
  if (resource.key === 'wallets') {
    if (detailQuery.has('page')) detailQuery.set('list_page', detailQuery.get('page')!)
    detailQuery.delete('page')
  }
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const next = new URLSearchParams(search)
    const form = new FormData(event.currentTarget)
    for (const [name, raw] of form) { const value = String(raw).trim(); if (value) next.set(name, value); else next.delete(name) }
    if (orderResource === 'payment-operations') next.delete('search')
    next.delete('page')
    window.dispatchEvent(new CustomEvent('llave:navigate', { detail: `${base}?${next}` }))
  }
  const goto = (target: number) => {
    const next = new URLSearchParams(search)
    next.set('page', String(target))
    window.dispatchEvent(new CustomEvent('llave:navigate', { detail: `${base}?${next}` }))
  }
  if (orderResource || directoryResource || creditResource) {
    const order = orderResource ? orderLists[orderResource] : null
    const directory = directoryResource ? directoryLists[directoryResource] : null
    const credits = creditResource ? creditLists[creditResource] : null
    const quickFilter = directory?.filter ?? (creditResource === 'adjustments' ? 'resolved' : 'state')
    const currentView = query.get(quickFilter) ?? ''
    const views = directory?.views ?? order?.views ?? resource.filters?.find(filter => filter.name === quickFilter)?.options ?? []
    const placeholder = directory?.search ?? order?.search ?? credits?.search
    const hasDates = order || dated.has(resource.key)
    const advancedInputs = extraFilters[resource.key] ?? []
    const filtered = [...query].some(([key, value]) => key !== 'page' && value)
    const advancedFields = resource.filters?.filter(filter => directory ? filter.name !== quickFilter : filter.name === 'mode') ?? []
    const advancedFilters = (extraFilters[resource.key] ?? []).some(([key]) => query.has(key)) || ['created_from', 'created_to', ...advancedFields.map(field => field.name)].some(key => query.has(key))
    const selectFilter = (filter: NonNullable<Resource['filters']>[number]) => <label key={filter.name}>{filter.label}<select name={filter.name} defaultValue={query.get(filter.name) ?? ''}><option value="">Todos</option>{filter.options.map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
    return <>
      {directoryResource && <div className="admin-list-tools">
        <div className="admin-related-links">
          <ProductLink href={directoryResource === 'collaborators' ? '/gestion/analitica/visitas' : directoryResource === 'providers' ? `${onboardingPath}?rol=prestador` : onboardingPath}>{directoryResource === 'collaborators' ? 'Ver informe de visitas' : 'Incorporar cliente a la red'}</ProductLink>
        </div>
        <ProductLink className="button button-orange" href={`${base}/nuevo${search}`}>Nuevo {resource.singular.toLowerCase()}</ProductLink>
      </div>}
      {order && <div className="admin-related-links">{order.related.map(([path, label]) => <ProductLink key={path} href={`/gestion/${path}`}>{label}</ProductLink>)}</div>}
      {credits && <div className="admin-list-tools">
        <div className="admin-related-links">{credits.related.map(([path, label]) => <ProductLink key={path} href={path}>{label}</ProductLink>)}</div>
        {creditResource === 'credit-rules' && <ProductLink className="button button-orange" href={`${base}/nuevo${search}`}>Nueva regla por prestador</ProductLink>}
      </div>}
      {views.length > 0 && <nav className="admin-quick-views" aria-label={`Vistas rápidas de ${resource.title.toLowerCase()}`}>
        {[['', directory?.all ?? credits?.all ?? 'Todos los estados'] as const, ...views].map(([value, label]) => {
          const next = new URLSearchParams(search)
          next.delete('page')
          if (value) next.set(quickFilter, value); else next.delete(quickFilter)
          return <ProductLink key={label} href={`${base}${next.size ? `?${next}` : ''}`} aria-current={value === currentView ? 'page' : undefined}>{label}</ProductLink>
        })}
      </nav>}
      <form key={search} className="admin-filters admin-order-filters" aria-label={`Filtrar ${resource.title.toLowerCase()}`} onSubmit={submit}>
        {placeholder && <label>Buscar<input name="search" type="search" maxLength={160} value={term} onChange={event => setSearchInput({ source: search, value: event.target.value })} placeholder={placeholder} /></label>}
        {resource.filters?.filter(filter => !advancedFields.includes(filter) && (!creditResource || filter.name !== quickFilter)).map(selectFilter)}
        {(hasDates || advancedInputs.length > 0 || advancedFields.length > 0) && <details className="admin-order-extra-filters" open={advancedFilters || undefined}>
          <summary>Más filtros</summary>
          <div>{advancedFields.map(selectFilter)}
            {advancedInputs.map(([name, label, kind]) => <label key={name}>{label}<input name={name} type={kind} defaultValue={query.get(name) ?? ''} /></label>)}
            {hasDates && <><label>Desde<input name="created_from" type="date" defaultValue={query.get('created_from') ?? ''} /></label>
              <label>Hasta<input name="created_to" type="date" defaultValue={query.get('created_to') ?? ''} /></label></>}
          </div>
        </details>}
        <div className="admin-filter-actions"><button className="button button-dark" type="submit">Aplicar filtros</button>{filtered && <ProductLink className="button button-ghost" href={base}>Limpiar filtros</ProductLink>}</div>
      </form>
      <LoadState loading={loading} error={error} retry={reload} />
      {data && <>
        <p className="admin-result-count" role="status">{data.count.toLocaleString('es-AR')} {data.count === 1 ? 'registro' : 'registros'}</p>
        {data.results.length ? directoryResource ? <DirectoryTable kind={directoryResource} title={resource.title} base={base} search={search} rows={data.results} /> : creditResource ? <CreditTable kind={creditResource} title={resource.title} base={base} search={detailQuery.size ? `?${detailQuery}` : ''} rows={data.results} /> : orderResource && <div className="admin-table-scroll"><table className="admin-table admin-order-table" role="table" aria-label={resource.title}>
          <thead role="rowgroup"><tr role="row"><th scope="col">{orderResource === 'payment-operations' ? 'Tipo de operación' : 'Cliente'}</th><th scope="col">Estado</th>
            <th scope="col">{orderResource === 'orders' ? 'Total' : orderResource === 'cancellations' ? 'Motivo' : 'Intentos'}</th>
            <th scope="col">Fecha</th><th scope="col">Acción</th></tr></thead>
          <tbody role="rowgroup">{data.results.map(row => {
            const id = encodeURIComponent(String(row.id))
            const href = `${base}/${id}${detailQuery.size ? `?${detailQuery}` : ''}`
            const action = orderPrimaryAction(orderResource, row.state)
            const identity = orderResource === 'payment-operations' ? formatValue(row.kind) : formatValue(row.customer_email)
            return <tr role="row" key={id}>
              <td className="admin-order-identity" role="cell"><ProductLink className="admin-order-row-link" id={`registro-${id}`} href={href}>{identity}</ProductLink><span className="admin-order-reference">{resource.singular} {String(row.id).slice(0, 8)}</span></td>
              <td role="cell" data-label="Estado"><OrderState value={row.state} /></td>
              <td role="cell" data-label={orderResource === 'orders' ? 'Total' : orderResource === 'cancellations' ? 'Motivo' : 'Intentos'}>{orderResource === 'orders' ? orderTotal(row) : formatValue(orderResource === 'cancellations' ? row.reason : row.attempts)}</td>
              <td role="cell" data-label="Fecha">{formatValue(row.created_at)}</td>
              <td role="cell" className="admin-order-row-action"><ProductLink href={action ? `${href}#acciones` : href} aria-label={`${action ?? 'Ver ficha'} · ${resource.singular.toLowerCase()} ${String(row.id).slice(0, 8)}`}>{action ?? 'Ver ficha'}</ProductLink></td>
            </tr>
          })}</tbody>
        </table></div> : <section className="admin-panel"><h2>{filtered ? 'Sin resultados' : creditResource === 'credit-rules' ? 'Se aplica la regla general' : 'Todavía no hay registros'}</h2>{filtered ? <p>Probá con otros criterios o <ProductLink href={base}>limpiá los filtros</ProductLink>.</p> : creditResource === 'credit-rules' && <p>Creá una regla por prestador si querés cambiar los créditos de sus próximas visitas elegibles.</p>}</section>}
        {(data.previous || data.next) && <nav className="admin-pagination" aria-label="Páginas"><button disabled={!data.previous} onClick={() => goto(page - 1)}>← Anterior</button><span>Página {page}</span><button disabled={!data.next} onClick={() => goto(page + 1)}>Siguiente →</button></nav>}
      </>}
    </>
  }
  const columnLabel = (name: string) => fieldLabels[name] ?? name.replaceAll('_', ' ')
  return <>
    <div className="admin-section-lead"><p>{resource.description ?? `Consultá y gestioná ${resource.title.toLowerCase()} de la red.`}</p>{resource.fields && <ProductLink className="button button-orange" href={`${base}/nuevo${search}`}>{`+ Nuevo ${resource.singular.toLowerCase()}`}</ProductLink>}</div>
    <form key={search} className="admin-filters" onSubmit={submit}>
      <label>Buscar<input name="search" value={term} onChange={event => setSearchInput({ source: search, value: event.target.value })} placeholder={`Buscar ${resource.title.toLowerCase()}`} /></label>
      {(extraFilters[resource.key] ?? []).map(([name, label, kind]) => <label key={name}>{label}<input name={name} type={kind} defaultValue={query.get(name) ?? ''} /></label>)}
      {dated.has(resource.key) && <><label>Desde<input name="created_from" type="date" defaultValue={query.get('created_from') ?? ''} /></label><label>Hasta<input name="created_to" type="date" defaultValue={query.get('created_to') ?? ''} /></label></>}
      {resource.filters?.map(filter => <label key={filter.name}>{filter.label}<select name={filter.name} defaultValue={query.get(filter.name) ?? ''}><option value="">Todos</option>{filter.options.map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>)}
      <button className="button button-dark" type="submit">Aplicar filtros</button>
    </form>
    <LoadState loading={loading} error={error} retry={reload} />
    {data && <><p className="admin-result-count">{data.count.toLocaleString('es-AR')} {data.count === 1 ? 'registro' : 'registros'}</p>
      {data.results.length === 0 ? <section className="admin-panel"><h2>Sin resultados</h2><p>No hay registros que coincidan con estos filtros.</p></section> : <>
        <div className="admin-table-scroll">
          <table className="admin-table">
            <thead><tr>{resource.columns.map(name => <th key={name} scope="col">{columnLabel(name)}</th>)}<th scope="col">Ficha</th></tr></thead>
            <tbody>{data.results.map(row => <tr key={String(row.id)}>{resource.columns.map(name => <td data-label={columnLabel(name)} key={name}>
              {formatValue(row[name])}
            </td>)}<td data-label="Ficha"><ProductLink href={`${base}/${row.id}${detailQuery.size ? `?${detailQuery}` : ''}`}>Ver detalle →</ProductLink></td></tr>)}</tbody>
          </table>
        </div>
      </>}
      <nav className="admin-pagination" aria-label="Páginas"><button disabled={!data.previous} onClick={() => goto(page - 1)}>← Anterior</button><span>Página {page}</span><button disabled={!data.next} onClick={() => goto(page + 1)}>Siguiente →</button></nav></>}
  </>
}
