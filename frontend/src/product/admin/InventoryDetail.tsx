import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { ProductLink } from '../navigation'
import { RecordActions } from './Actions'
import { formatValue } from './formatValue'
import { ProductPrice, Publication, StockDelta, StockValue } from './inventory'
import type { InventoryResource } from './routes'
import type { Row } from './types'
import { Status } from './UI'

type Props = {
  kind: InventoryResource
  data: Row
  editing: boolean
  refreshing: boolean
  refreshError: string
  editor: ReactNode
  media: ReactNode
  onEdit: () => void
  onRefresh: () => void
  onStockSaved: () => Promise<void>
}

export function InventoryDetail({ kind, data, editing, refreshing, refreshError, editor, media, onEdit, onRefresh, onStockSaved }: Props) {
  const product = kind === 'products'
  const category = kind === 'product-categories'
  const record = useRef<HTMLHeadingElement>(null)
  const editorPanel = useRef<HTMLDivElement>(null)
  const edit = useRef<HTMLButtonElement>(null)
  const previouslyEditing = useRef(false)
  const id = encodeURIComponent(String(data.id))

  useEffect(() => {
    const stock = product && window.location.hash === '#stock'
    const target = stock ? document.getElementById('stock') : record.current
    target?.focus({ preventScroll: true })
    target?.scrollIntoView?.({ block: stock ? 'start' : 'nearest' })
  }, [product])

  useEffect(() => {
    if (editing) {
      editorPanel.current?.focus({ preventScroll: true })
      editorPanel.current?.scrollIntoView?.({ block: 'nearest' })
    } else if (previouslyEditing.current) edit.current?.focus()
    previouslyEditing.current = editing
  }, [editing])

  return <>
    <section className="admin-panel admin-inventory-overview" aria-labelledby="inventory-title">
      <div className="admin-inventory-heading">
        <div>
          {(product || category) && <Publication row={data} category={category} />}
          <h2 id="inventory-title" tabIndex={-1} ref={record}>{formatValue(product || category ? data.name : data.product_name)}</h2>
          {!product && !category && <p className="admin-muted">Movimiento {data.id} · {formatValue(data.created_at)}</p>}
        </div>
        <div className="admin-actions">
          {product && !editing && <a className="button button-orange" href="#stock">Ajustar stock</a>}
          {(product || category) && <button ref={edit} className="button button-ghost" disabled={refreshing} aria-expanded={editing} aria-controls={editing ? 'inventory-edit' : undefined} onClick={onEdit}>{editing ? 'Cerrar edición' : 'Editar'}</button>}
          <button className="button button-ghost" disabled={editing || refreshing} onClick={onRefresh}>{refreshing ? 'Actualizando ficha…' : 'Actualizar ficha'}</button>
        </div>
      </div>
      <dl className="admin-inventory-summary">
        {product && <>
          <div><dt>Categoría</dt><dd>{typeof data.category === 'string' && typeof data.category_name === 'string' ? <ProductLink href={`/gestion/categorias-tienda/${encodeURIComponent(data.category)}`}>{data.category_name}</ProductLink> : 'Sin categoría'}</dd></div>
          <div><dt>Existencias</dt><dd className="admin-inventory-values" role="status"><StockValue value={data.stock} /></dd></div>
          <div><dt>Precios</dt><dd className="admin-inventory-values"><ProductPrice row={data} /></dd></div>
        </>}
        {category && <>
          <div><dt>Productos publicados</dt><dd>{formatValue(data.published_products_count)}</dd></div>
          <div><dt>Productos de la categoría</dt><dd><ProductLink href={`/gestion/productos?category=${id}`}>Ver productos de esta categoría</ProductLink></dd></div>
        </>}
        {!product && !category && <>
          <div><dt>Variación</dt><dd><StockDelta value={data.delta} /></dd></div>
          <div><dt>Stock resultante</dt><dd><StockValue value={data.resulting_stock} /></dd></div>
          <div><dt>Registrado por</dt><dd>{formatValue(data.actor_email)}</dd></div>
        </>}
      </dl>
      {category && data.active === false && <p className="admin-inventory-note">Los productos publicados de esta categoría están ocultos en la tienda.</p>}
      {typeof data.product === 'string' && <div className="admin-related-links admin-inventory-detail-links"><ProductLink href={`/gestion/productos/${encodeURIComponent(data.product)}`}>Abrir ficha del producto</ProductLink><ProductLink href={`/gestion/productos/${encodeURIComponent(data.product)}#stock`}>Ir a inventario</ProductLink></div>}
    </section>
    {refreshError && <><Status error>{refreshError}</Status><button className="button button-ghost" disabled={refreshing} onClick={onRefresh}>Reintentar actualización de ficha</button></>}
    {editing && <div id="inventory-edit" tabIndex={-1} aria-label="Formulario de edición" ref={editorPanel}>{editor}</div>}
    {product && <>
      <section id="stock" tabIndex={-1} className="admin-panel admin-inventory-stock" aria-labelledby="inventory-stock-title">
        <div className="admin-inventory-heading"><h2 id="inventory-stock-title">Inventario</h2><ProductLink href={`/gestion/movimientos-stock?product=${id}`}>Ver historial de movimientos</ProductLink></div>
        <RecordActions resource="products" data={data} onSuccess={onStockSaved} />
      </section>
      {(Boolean(data.description) || media || data.demo === true) && <section className="admin-panel admin-inventory-description" aria-labelledby="inventory-info-title">
        <h2 id="inventory-info-title">Información del producto</h2>
        {typeof data.description === 'string' && data.description && <p>{data.description}</p>}
        {data.demo === true && <p className="admin-muted">Producto de demostración</p>}
        {media}
      </section>}
    </>}
    {!product && !category && <section className="admin-panel admin-inventory-description" aria-labelledby="inventory-reason-title">
      <h2 id="inventory-reason-title">Motivo del movimiento</h2><p>{formatValue(data.reason)}</p>
    </section>}
  </>
}
