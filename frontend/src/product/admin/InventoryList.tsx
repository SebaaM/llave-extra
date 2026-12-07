import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { ApiError, privateImage } from '../api'
import { navigate } from '../navigate'
import { ProductLink } from '../navigation'
import { collection, settings } from './api'
import { formatValue } from './formatValue'
import { useAdminLoad, useListReturnFocus } from './hooks'
import { ProductPrice, Publication, StockDelta, StockValue } from './inventory'
import { ReferencePicker } from './ReferencePicker'
import { routeFor } from './routes'
import type { InventoryResource } from './routes'
import type { Resource } from './types'
import { LoadState } from './UI'

const productViews = [['', 'Todas las existencias'], ['low', 'Stock bajo'], ['out', 'Agotados'], ['in_stock', 'Con stock']] as const
const categoryViews = [['', 'Todas las categorías'], ['true', 'Activas'], ['false', 'Inactivas']] as const
const orderingOptions = [['name', 'Nombre'], ['category', 'Categoría'], ['active', 'Publicación'], ['stock', 'Existencias'], ['price_money', 'Precio en pesos'], ['price_credits', 'Precio en créditos']] as const
const loadStockSettings = (signal: AbortSignal) => settings<{ low_stock_threshold: number }>('shop', signal)

export function InventoryList({ resource, kind, search }: { resource: Resource; kind: InventoryResource; search: string }) {
  const query = new URLSearchParams(search)
  const base = `/gestion/${routeFor(kind)}`
  const products = kind === 'products'
  const categories = kind === 'product-categories'
  const movements = kind === 'stock-adjustments'
  const page = Math.max(1, Number(query.get('page')) || 1)
  const ordering = query.get('ordering') ?? 'name'
  const availability = query.get('stock') === '0' ? 'out' : query.get('availability') ?? ''
  const productId = movements ? query.get('product') : null
  const filters = [...query].some(([key, value]) => !['page', 'ordering'].includes(key) && value)
  const moreFilters = products ? ['category', 'price_mode', 'ordering'] : ['product', 'created_from', 'created_to']
  const [categoryInput, setCategoryInput] = useState({ source: search, value: query.get('category') ?? '' })
  const category = categoryInput.source === search ? categoryInput.value : query.get('category') ?? ''

  const href = useCallback((next: URLSearchParams) => `${base}${next.size ? `?${next}` : ''}`, [base])
  const load = useCallback(async (signal: AbortSignal) => {
    const next = new URLSearchParams(search)
    next.set('page', String(page))
    try { return await collection(kind, next.toString(), signal) }
    catch (error) {
      if (page === 1 || !(error instanceof ApiError) || error.status !== 404) throw error
      next.delete('page')
      const first = await collection(kind, next.toString(), signal)
      if (!signal.aborted) navigate(`${href(next)}${window.location.hash.startsWith('#registro-') ? window.location.hash : ''}`)
      return first
    }
  }, [kind, page, search, href])
  const { data, loading, error, reload } = useAdminLoad(load)
  const loadThreshold = useCallback((signal: AbortSignal) => products ? loadStockSettings(signal) : Promise.resolve(null), [products])
  const shop = useAdminLoad(loadThreshold)
  useListReturnFocus(Boolean(data), search)

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const next = new URLSearchParams(search)
    for (const [name, raw] of new FormData(event.currentTarget)) {
      const value = String(raw).trim()
      if (value) next.set(name, value); else next.delete(name)
    }
    next.delete('page')
    if (products && next.get('ordering') === 'name') next.delete('ordering')
    navigate(href(next))
  }
  const viewHref = (key: string, value: string) => {
    const next = new URLSearchParams(search)
    next.delete('page')
    if (key === 'availability') next.delete('stock')
    if (value) next.set(key, value); else next.delete(key)
    return href(next)
  }
  const goTo = (target: number) => {
    const next = new URLSearchParams(search)
    next.set('page', String(target))
    navigate(href(next))
  }
  const sort = (field: string) => navigate(viewHref('ordering', ordering === field ? `-${field}` : field))
  const newLabel = products ? 'Nuevo producto' : 'Nueva categoría'
  const newHref = `${base}/nuevo${search}`
  const advancedOpen = moreFilters.some(key => query.has(key))
  const productColumn = (field: string, label: string) => {
    const direction = ordering.replace(/^-/, '') === field ? ordering.startsWith('-') ? 'descending' : 'ascending' : undefined
    return <th scope="col" aria-sort={direction}><span className="admin-inventory-mobile-column">{label}</span><button className="admin-sort" type="button" onClick={() => sort(field)}>{label}<span aria-hidden="true">{direction === 'ascending' ? '↑' : direction === 'descending' ? '↓' : '↕'}</span></button></th>
  }
  return <>
    <div className="admin-list-tools">
      <div className="admin-related-links">
        {products ? <><ProductLink href="/gestion/categorias-tienda">Categorías de tienda</ProductLink><ProductLink href="/gestion/movimientos-stock">Movimientos de stock</ProductLink></> : <ProductLink href={productId ? `/gestion/productos/${encodeURIComponent(productId)}` : '/gestion/productos'}>{productId ? 'Ver producto de estos movimientos' : 'Ver productos'}</ProductLink>}
      </div>
      {!movements && <ProductLink className="button button-orange" href={newHref}>{newLabel}</ProductLink>}
    </div>
    {!movements && <nav className="admin-quick-views" aria-label={products ? 'Vistas de existencias' : 'Vistas de categorías'}>
      {(products ? productViews : categoryViews).map(([value, label]) => <ProductLink key={value} href={viewHref(products ? 'availability' : 'active', value)} aria-current={value === (products ? availability : query.get('active') ?? '') ? 'page' : undefined}>{label}</ProductLink>)}
    </nav>}
    <form key={search} className="admin-filters admin-inventory-filters" aria-label={`Filtrar ${resource.title.toLowerCase()}`} onSubmit={submit}>
      <label>Buscar<input name="search" type="search" maxLength={160} defaultValue={query.get('search') ?? ''} placeholder={movements ? 'Producto o motivo' : products ? 'Nombre o descripción' : 'Nombre de la categoría'} /></label>
      {products && <label>Publicación<select name="active" defaultValue={query.get('active') ?? ''}><option value="">Todos</option><option value="true">Publicado</option><option value="false">Borrador</option></select></label>}
      {!categories && <details className="admin-inventory-more" open={advancedOpen || undefined}>
        <summary>Más filtros{products && ' y orden'}</summary>
        <div className="admin-inventory-filter-fields">
          {products ? <>
            <div className="admin-field admin-inventory-category-filter"><span>Categoría</span><ReferencePicker kind="product-categories" label="Categoría" required={false} emptyLabel="Todas las categorías" value={category} onChange={value => setCategoryInput({ source: search, value })} /><input type="hidden" name="category" value={category} /></div>
            <label>Modalidad de precio<select name="price_mode" defaultValue={query.get('price_mode') ?? ''}><option value="">Todas</option><option value="money">Pesos</option><option value="credits">Créditos</option><option value="both">Ambas</option></select></label>
            <label>Ordenar por<select name="ordering" defaultValue={ordering}>{orderingOptions.flatMap(([value, label]) => [<option key={value} value={value}>{label} · ascendente</option>, <option key={`-${value}`} value={`-${value}`}>{label} · descendente</option>])}</select></label>
          </> : <>
            <label>ID del producto<input name="product" defaultValue={productId ?? ''} /></label>
            <label>Desde<input name="created_from" type="date" defaultValue={query.get('created_from') ?? ''} /></label>
            <label>Hasta<input name="created_to" type="date" defaultValue={query.get('created_to') ?? ''} /></label>
          </>}
        </div>
      </details>}
      <div className="admin-filter-actions"><button type="submit" className="button button-dark">Aplicar filtros</button>{(filters || ordering !== 'name') && <ProductLink className="button button-ghost" href={base}>Limpiar filtros</ProductLink>}</div>
    </form>
    <LoadState loading={loading} error={error} retry={reload} />
    {data && <>
      <p className="admin-result-count" role="status">{data.count.toLocaleString('es-AR')} {data.count === 1 ? resource.singular.toLowerCase() : products ? 'productos' : categories ? 'categorías' : 'movimientos'}</p>
      {data.results.length > 0 ? <div className="admin-table-scroll admin-inventory-table">
        <table className="admin-table" role="table" aria-label={resource.title}>
          <thead role="rowgroup"><tr role="row">
            {products ? <>{productColumn('name', 'Nombre')}{productColumn('active', 'Publicación')}{productColumn('stock', 'Existencias')}<th scope="col">Precios</th></>
              : categories ? <><th scope="col">Categoría</th><th scope="col">Estado</th><th scope="col">Productos publicados</th></>
                : <><th scope="col">Producto y fecha</th><th scope="col">Variación</th><th scope="col">Stock resultante</th><th scope="col">Motivo</th></>}
            <th scope="col">Acción</th>
          </tr></thead>
          <tbody role="rowgroup">{data.results.map(row => {
            const id = encodeURIComponent(String(row.id))
            const record = `${base}/${id}${search}`
            return <tr key={id} role="row">
              <td role="cell" className="admin-inventory-identity">
                <ProductLink id={`registro-${id}`} href={record}>{products && <ProductThumbnail key={String(row.image_url ?? '')} path={typeof row.image_url === 'string' ? row.image_url : null} />}<span>{formatValue(movements ? row.product_name : row.name)}</span></ProductLink>
                {products && <small>{String(row.category_name ?? 'Sin categoría')}</small>}
                {movements && <small>{formatValue(row.created_at)}</small>}
              </td>
              {movements ? <><td role="cell" data-label="Variación"><StockDelta value={row.delta} /></td><td role="cell" data-label="Stock resultante">{formatValue(row.resulting_stock)}</td><td role="cell" data-label="Motivo">{formatValue(row.reason)}</td></> : <>
                <td role="cell" data-label={categories ? 'Estado' : 'Publicación'}><Publication row={row} category={categories} /></td>
                <td role="cell" data-label={categories ? 'Productos publicados' : 'Existencias'}><span className="admin-inventory-values">{categories ? formatValue(row.published_products_count) : <StockValue value={row.stock} threshold={shop.data?.low_stock_threshold} />}</span></td>
                {products && <td role="cell" data-label="Precios"><span className="admin-inventory-values"><ProductPrice row={row} /></span></td>}
              </>}
              <td role="cell" className="admin-inventory-row-action">
                {products ? <ProductLink href={`${record}#stock`} aria-label={`Ajustar stock de ${row.name}`}>Ajustar stock</ProductLink>
                  : categories ? <ProductLink href={`/gestion/productos?category=${id}`} aria-label={`Ver productos de ${row.name}`}>Ver productos</ProductLink>
                    : typeof row.product === 'string' && <ProductLink href={`/gestion/productos/${encodeURIComponent(row.product)}`} aria-label={`Abrir ficha de ${row.product_name}`}>Ver producto</ProductLink>}
              </td>
            </tr>
          })}</tbody>
        </table>
      </div> : <section className="admin-panel"><h2>{filters ? 'Sin resultados' : `Todavía no hay ${products ? 'productos' : categories ? 'categorías' : 'movimientos'}`}</h2>{filters ? <ProductLink href={base}>Limpiar filtros</ProductLink> : movements ? <ProductLink href="/gestion/productos">Ir a productos</ProductLink> : <ProductLink href={newHref}>{newLabel}</ProductLink>}</section>}
      {(data.previous || data.next) && <nav className="admin-pagination" aria-label="Páginas"><button disabled={!data.previous} onClick={() => goTo(page - 1)}>← Anterior</button><span>Página {page}</span><button disabled={!data.next} onClick={() => goTo(page + 1)}>Siguiente →</button></nav>}
    </>}
  </>
}

function ProductThumbnail({ path }: { path: string | null }) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!path) return
    let disposed = false
    let blob: string | null = null
    privateImage(path).then(value => {
      if (disposed) { if (value) URL.revokeObjectURL(value); return }
      blob = value
      setUrl(value)
    }).catch(() => {})
    return () => { disposed = true; if (blob) URL.revokeObjectURL(blob) }
  }, [path])
  return url ? <img className="admin-product-thumb" src={url} alt="" /> : null
}
