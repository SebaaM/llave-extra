import { useCallback } from 'react'
import { ProductLink } from '../navigation'
import { auditActionLabel, auditResourceLabel } from './data'
import { dashboard } from './api'
import { useAdminLoad } from './hooks'
import { LoadState } from './UI'
import { formatValue } from './formatValue'
import { DashboardVisits } from './DashboardVisits'
import './dashboard.css'

const counters = [
  ['active_users', 'Usuarios activos', 'usuarios?is_active=true'],
  ['published_providers', 'Prestadores publicados', 'prestadores?status=PUBLISHED'],
  ['current_benefits', 'Beneficios vigentes', 'beneficios?current=true'],
  ['enabled_collaborators', 'Colaboradores habilitados', 'colaboradores?enabled=true&user_active=true'],
] as const
const queues = [
  ['payment_reviews', 'Revisar pagos', 'Pagos en revisión', 'pedidos?state=PAYMENT_REVIEW'],
  ['pending_refunds', 'Revisar reintegros', 'Reintegros pendientes', 'pedidos?state=REFUND_PENDING'],
  ['open_cancellations', 'Revisar cancelaciones', 'Cancelaciones abiertas', 'cancelaciones?state=OPEN'],
  ['unresolved_adjustments', 'Resolver ajustes de créditos', 'Ajustes de créditos pendientes', 'ajustes?resolved=false'],
  ['orders_to_prepare', 'Preparar pedidos', 'Pedidos por preparar', 'pedidos?state=PAID'],
  ['orders_to_deliver', 'Entregar pedidos', 'Pedidos por entregar', 'pedidos?state=READY'],
  ['out_of_stock_products', 'Revisar stock', 'Productos sin stock', 'productos?active=true&stock=0'],
  ['draft_benefits', 'Revisar beneficios', 'Beneficios por revisar', 'beneficios?status=DRAFT'],
  ['draft_providers', 'Revisar prestadores', 'Prestadores por revisar', 'prestadores?status=DRAFT'],
] as const
const count = (value = 0) => value.toLocaleString('es-AR')
const updatedAt = new Intl.DateTimeFormat('es-AR', {
  timeZone: 'America/Argentina/Ushuaia', dateStyle: 'short', timeStyle: 'short',
})

export function Dashboard() {
  const load = useCallback((signal: AbortSignal) => dashboard(signal), [])
  const { data, loading, error, reload } = useAdminLoad(load)
  const [primary, ...secondary] = queues.filter(([key]) => (data?.queues[key] ?? 0) > 0).slice(0, 3)
  return <div className="admin-dashboard">
    <div className="admin-dashboard-toolbar">
      <p>{data && <>Actualización operativa · <time dateTime={data.refreshed_at}>{updatedAt.format(new Date(data.refreshed_at))}</time></>}</p>
      <button className="button button-ghost" type="button" disabled={loading} onClick={reload}>Actualizar</button>
    </div>
    <div className="admin-dashboard-top">
      <section className="admin-dashboard-section admin-pending" aria-labelledby="admin-queues">
        <h2 id="admin-queues">Pendiente ahora</h2>
        <LoadState loading={loading} error={error} retry={reload} />
        {data && <>
          {primary ? <div className="admin-pending-primary">
            <div><strong>{count(data.queues[primary[0]])}</strong><span>{primary[2]}</span></div>
            <ProductLink className="button button-orange" href={`/gestion/${primary[3]}`}>{primary[1]}</ProductLink>
          </div> : <div className="admin-pending-clear"><strong>Todo al día</strong><p>Las bandejas de trabajo están al día.</p></div>}
          {secondary.length > 0 && <ul className="admin-pending-links">{secondary.map(([key, action, label, link]) =>
            <li key={key}><ProductLink href={`/gestion/${link}`}><span>{action}</span><strong aria-label={`${count(data.queues[key])} · ${label}`}>{count(data.queues[key])}</strong></ProductLink></li>)}</ul>}
          <details className="admin-all-queues">
            <summary>Ver las 9 bandejas</summary>
            <ul className="admin-pending-links">{queues.map(([key, , label, link]) =>
              <li key={key}><ProductLink href={`/gestion/${link}`}><span>{label}</span><strong>{count(data.queues[key])}</strong></ProductLink></li>)}</ul>
          </details>
        </>}
      </section>
      <DashboardVisits />
      {data && <section className="admin-dashboard-section admin-network-strip" aria-labelledby="admin-counts">
        <h2 id="admin-counts">Red activa</h2>
        <div>{counters.map(([key, label, link]) => <ProductLink href={`/gestion/${link}`} key={key}><strong>{count(data.counts[key])}</strong><span>{label}</span></ProductLink>)}</div>
      </section>}
    </div>
    {data &&
      <div className="admin-dashboard-lower">
        <section className="admin-dashboard-section"><h2>Configuración vigente</h2>
          <dl className="admin-details">
            <div><dt><ProductLink href="/gestion/configuracion?tab=catalogo">Catálogo público</ProductLink></dt><dd>{data.settings.catalog_enabled ? 'Abierto' : 'Cerrado'}</dd></div>
            <div><dt><ProductLink href="/gestion/configuracion?tab=retiro">Retiro</ProductLink></dt><dd>{data.settings.pickup_enabled ? 'Habilitado' : 'Deshabilitado'} · {data.settings.pickup_configured ? 'Datos completos' : 'Datos pendientes'}</dd></div>
            <div><dt><ProductLink href="/gestion/configuracion?tab=creditos">Recompensa base</ProductLink></dt><dd>{formatValue(data.settings.base_reward)} créditos</dd></div>
            <div><dt><ProductLink href="/gestion/configuracion?tab=creditos">Meta</ProductLink></dt><dd>{formatValue(data.settings.target_visits)} visitas</dd></div>
            <div><dt><ProductLink href="/gestion/configuracion?tab=retiro">Pagos</ProductLink></dt><dd>{data.settings.payment_provider === 'disabled' ? 'Deshabilitados' : data.settings.payment_provider === 'fake' ? 'Demostración' : 'Configurados'}</dd></div>
          </dl>
        </section>
        <section className="admin-dashboard-section"><h2>Últimos cambios</h2>
          {data.recent_activity.length ? <ol className="admin-timeline">{data.recent_activity.slice(0, 4).map(item =>
            <li key={String(item.id)}>
              <strong>{auditActionLabel(item.action)}</strong>
              <span>{auditResourceLabel(item.resource)} · {String(item.actor_email ?? 'Sistema')}</span>
              {typeof item.created_at === 'string' && <time dateTime={item.created_at}>{updatedAt.format(new Date(item.created_at))}</time>}
            </li>)}</ol> : <p>Todavía no hay actividad registrada.</p>}
          <ProductLink className="admin-dashboard-link" href="/gestion/actividad">Ver actividad</ProductLink>
        </section>
      </div>
    }
  </div>
}
