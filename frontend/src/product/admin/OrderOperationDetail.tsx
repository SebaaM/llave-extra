import { useEffect, useRef } from 'react'
import { ProductLink } from '../navigation'
import { RecordActions } from './Actions'
import { orderHistories } from './data'
import { formatValue } from './formatValue'
import { OrderHistory } from './History'
import { orderPrimaryAction, orderTotal } from './orderOperations'
import type { OrderResource } from './orderOperations'
import { OrderState } from './OrderState'
import type { Row } from './types'
import { DetailFields, Status } from './UI'

type Props = {
  resource: OrderResource
  data: Row
  refreshing: boolean
  refreshError: string
  onRefresh: () => void
  onSuccess: () => Promise<void>
}

export function OrderOperationDetail({ resource, data, refreshing, refreshError, onRefresh, onSuccess }: Props) {
  const isOrder = resource === 'orders'
  const isCancellation = resource === 'cancellations'
  const title = isOrder ? 'Pedido' : isCancellation ? 'Solicitud de cancelación' : 'Operación de pago'
  const primary = orderPrimaryAction(resource, data.state)
  const previousState = useRef(data.state)
  const info = isOrder ? ['pickup_snapshot', 'reserved_until', 'payment_provider', 'payment_confirmed']
    : isCancellation ? ['resolved_at', 'resolved_by', 'resolution_reason'] : ['available_at', 'last_code']

  useEffect(() => {
    const action = window.location.hash === '#acciones'
    const target = document.getElementById(action ? 'acciones' : 'order-record-title')
    target?.focus({ preventScroll: true })
    target?.scrollIntoView?.({ block: action ? 'start' : 'nearest' })
  }, [])
  useEffect(() => {
    if (previousState.current === data.state) return
    previousState.current = data.state
    if (document.activeElement === document.body || document.getElementById('acciones')?.contains(document.activeElement)) {
      document.getElementById('order-record-title')?.focus()
    }
  }, [data.state])

  return <>
    <section className="admin-panel admin-order-overview" aria-labelledby="order-record-title">
      <div className="admin-order-heading">
        <div>
          <div role="status"><OrderState value={data.state} /></div>
          <h2 id="order-record-title" tabIndex={-1}>{title} <span>{String(data.id).slice(0, 8)}</span></h2>
          <p className="admin-order-id">ID {data.id}</p>
        </div>
        <div className="admin-actions">
          {primary && <a href="#acciones" className="button button-orange">{primary}</a>}
          <button className="button button-ghost" disabled={refreshing} onClick={onRefresh}>{refreshing ? 'Actualizando ficha…' : 'Actualizar ficha'}</button>
        </div>
      </div>
      <dl className="admin-order-summary">
        {resource !== 'payment-operations' && <div><dt>Cliente</dt><dd>{formatValue(data.customer_email)}</dd></div>}
        {isOrder && <div><dt>Total del pedido</dt><dd>{orderTotal(data)}</dd></div>}
        {resource === 'payment-operations' && <><div><dt>Tipo</dt><dd>{formatValue(data.kind)}</dd></div><div><dt>Intentos</dt><dd>{formatValue(data.attempts)}</dd></div></>}
        <div><dt>{isCancellation ? 'Solicitada el' : 'Fecha de creación'}</dt><dd>{formatValue(data.created_at)}</dd></div>
        {typeof data.order === 'string' && <div><dt>Pedido</dt><dd><ProductLink href={`/gestion/pedidos/${encodeURIComponent(data.order)}`}>{data.order}</ProductLink></dd></div>}
      </dl>
      {isCancellation && <div className="admin-order-reason"><h3>Motivo de la solicitud</h3><p>{formatValue(data.reason)}</p></div>}
      <nav className="admin-order-index" aria-label="Partes de la ficha"><a href="#informacion">Información</a>{isOrder && <><a href="#articulos">Artículos</a><a href="#historial">Historial</a></>}</nav>
    </section>
    {refreshError && <><Status error>{refreshError}</Status><button className="button button-ghost" disabled={refreshing} onClick={onRefresh}>Reintentar actualización de ficha</button></>}
    {isOrder && <section id="articulos" tabIndex={-1} className="admin-panel" aria-labelledby="order-items-title"><h2 id="order-items-title">Artículos del pedido</h2><OrderHistory name="lines" value={data.lines} hideHeading /></section>}
    <section id="acciones" tabIndex={-1} className="admin-panel admin-order-actions" aria-labelledby="order-actions-title">
      <div className="admin-order-action-heading"><h2 id="order-actions-title">{isCancellation ? 'Decisión sobre la solicitud' : 'Acciones'}</h2>{isOrder && <a href="#articulos">Ver artículos del pedido</a>}</div>
      <RecordActions resource={resource} data={data} separateSensitive onSuccess={onSuccess} />
    </section>
    <section id="informacion" tabIndex={-1} className="admin-panel admin-order-information" aria-labelledby="order-information-title">
      <h2 id="order-information-title">Información</h2><DetailFields data={data} names={info} />
    </section>
    {isOrder && <section id="historial" tabIndex={-1} className="admin-panel admin-order-history" aria-labelledby="order-history-title">
      <h2 id="order-history-title">Historial del pedido</h2>
      {Object.keys(orderHistories).filter(name => name !== 'lines').map(name => <OrderHistory key={name} name={name} value={data[name]} />)}
    </section>}
  </>
}
