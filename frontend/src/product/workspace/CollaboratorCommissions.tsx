import { useCallback, useState } from 'react'
import { api, ApiError } from '../api'
import { localDateTime, pesos, paymentProgressLabels, useCommissionCommand } from '../commission-data'
import { participantMessagePath } from '../commissionRoutes'
import { CommissionCommandFeedback } from '../CommissionList'
import type { PaymentProgress } from '../commission-data'
import { messageOf } from '../shared'
import { ProductLink } from '../navigation'
import { useResource } from './hooks'
import '../commissions.css'
import './collaborator-commissions.css'

type Item = {
  id: string
  created_at: string
  provider_name: string
  benefit_title: string | null
  state: string
  rate: string | null
  rate_fixed_at_origin?: boolean
  approved_amount: string | null
  payment_reported: boolean
  payment_status?: PaymentProgress | null
  due_at?: string | null
  overdue?: boolean
  paid_late?: boolean | null
  receipt_confirmed_at?: string | null
  can_confirm_receipt?: boolean
  outcome?: string | null
  contact_open?: boolean
  first_contact_channel?: string | null
  deadline_choice?: string | null
  deadline_days?: number | null
  service_end_at?: string | null
  payment?: { date: string; transferred_at?: string | null; reference: string; amount: string } | null
  visit_verified_at?: string | null
  visit_annulled_at?: string | null
  payment_id?: string | null
  version?: string | null
  unread_count?: number
  can_message?: boolean
}
type Page = { count: number; next: string | null; previous: string | null; pending_total: string; results: Item[] }
const labels: Record<string, string> = {
  AWAITING_PROVIDER: 'A la espera del Prestador', TO_PAY: 'Pendiente de pago', COMPLETED: 'Cerrada',
  NO_COMMISSION: 'Sin comisión', ANNULLED: 'Anulada', HISTORICAL: 'Histórica', DEMO: 'Demostración',
}

export function CollaboratorCommissions() {
  const [page, setPage] = useState(1)
  const [overdue, setOverdue] = useState(false)
  const [state, setState] = useState('')
  const [payment, setPayment] = useState('')
  const load = useCallback((signal: AbortSignal) => api<Page>(`/api/v1/collaborator/commissions/?page=${page}${overdue ? '&overdue=true' : ''}${state ? `&state=${state}` : ''}${payment ? `&payment_status=${payment}` : ''}`, { signal }), [page, overdue, state, payment])
  const { data, error, loading, reload } = useResource(load)
  const deny = useCallback(() => reload(), [reload])
  const command = useCommissionCommand('collaborator', reload, deny, 'confirm-receipt')
  return <section className="commission-page collaborator-commissions">
    <CommissionCommandFeedback command={command} />
    {command.error && !command.uncertain && !(command.error instanceof ApiError && command.error.status === 409) ? <div role="alert"><p>{messageOf(command.error)}</p><button type="button" onClick={command.reset}>Actualizar ficha</button></div> : null}
    <p className="commission-muted">Consultá las comisiones generadas por los consumos que llegaron desde tus recomendaciones.</p>
    <div className="commission-filters"><label>Estado<select value={state} onChange={event => { setState(event.target.value); setPage(1) }}><option value="">Todos</option>{Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><label>Progreso de pago<select value={payment} onChange={event => { setPayment(event.target.value); setPage(1) }}><option value="">Todos</option>{Object.entries(paymentProgressLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><label><input type="checkbox" checked={overdue} onChange={event => { setOverdue(event.target.checked); setPage(1) }} /> Solo vencidas</label></div>
    {loading && <p role="status">Cargando tus comisiones…</p>}
    {error && <div role="alert" className="commission-feedback"><p>{error}</p><button className="button button-dark" onClick={reload}>Volver a intentar</button></div>}
    {data && <>
      <section className="commission-card collaborator-pending-total" aria-label="Total pendiente">
        <div><h2>Pendiente de cobro</h2><p>Comisiones aprobadas que todavía no se conciliaron.</p></div>
        <strong>{pesos.format(Number(data.pending_total))}</strong>
      </section>
      {data.results.length === 0 ? <p>No hay consumos referidos en tu historial.</p> : <div className="commission-list">
        {data.results.map(item => <article className="commission-card collaborator-commission-row" key={item.id}>
          <div className="collaborator-commission-title"><strong>{item.benefit_title || 'Beneficio no registrado'}</strong><span>{item.provider_name}</span></div>
          <div className="collaborator-commission-meta"><span>{item.rate_fixed_at_origin ? "Contactado el" : "Validado el"} <time dateTime={item.created_at}>{localDateTime(item.created_at)}</time></span>
            <strong className={`commission-state state-${item.state.toLowerCase()}`}>{item.state === 'TO_PAY' && item.approved_amount == null ? 'Pendiente de aprobación' : item.state === 'TO_PAY' && (item.payment_status === 'PAID_PENDING_RECEIPT' || item.payment_status === 'RECEIPT_CONFIRMED') ? 'Comisión en seguimiento' : labels[item.state] || item.state}</strong></div>
          <dl className="commission-facts">
            {item.rate_fixed_at_origin && <><div><dt>Contacto</dt><dd>{item.contact_open ? 'Abierto' : 'Cerrado'}{item.first_contact_channel && ` · ${item.first_contact_channel === 'EMAIL' ? 'Correo electrónico' : 'WhatsApp'}`}</dd></div><div><dt>Visita</dt><dd>{item.visit_verified_at ? localDateTime(item.visit_verified_at) : 'Sin visita verificada'}{item.visit_annulled_at && ' · Anulada'}</dd></div></>}
            <div><dt>Resultado</dt><dd>{({ CONSUMED: 'Se concretó', NOT_CONSUMED: 'No consumió', NOT_RECEIVED: 'No fue recibido', NO_RESPONSE: 'Sin respuesta' } as Record<string, string>)[item.outcome ?? ''] ?? 'Pendiente'}</dd></div>
            {item.service_end_at && <div><dt>Finalización de actividad</dt><dd>{localDateTime(item.service_end_at)}</dd></div>}
            {item.deadline_days != null && <div><dt>Plazo elegido</dt><dd>{item.deadline_choice === 'AFTER_48H' ? '48 horas' : `${item.deadline_days} días`}</dd></div>}
            {item.payment_status && <div><dt>Pago</dt><dd>{paymentProgressLabels[item.payment_status]}</dd></div>}
            {item.payment && <><div><dt>Fecha de transferencia</dt><dd>{item.payment.transferred_at ? localDateTime(item.payment.transferred_at) : item.payment.date.split('-').reverse().join('/')}</dd></div><div><dt>Importe informado</dt><dd>{pesos.format(Number(item.payment.amount))}</dd></div><div><dt>Referencia</dt><dd>{item.payment.reference}</dd></div></>}
            <div><dt>Comisión aprobada</dt><dd>{item.approved_amount == null ? 'Aún sin aprobar' : pesos.format(Number(item.approved_amount))}</dd></div>
            <div><dt>Tasa aplicada</dt><dd>{item.rate == null ? 'Sin dato histórico' : `${item.rate} %`}</dd></div>
            {item.approved_amount != null && <div><dt>Vencimiento</dt><dd>{item.due_at ? localDateTime(item.due_at) : 'Sin vencimiento registrado'}{item.overdue && ' · Vencido'}</dd></div>}
            {item.paid_late && <div><dt>Pago</dt><dd>Transferencia tardía</dd></div>}
            {item.receipt_confirmed_at && <div><dt>Recepción confirmada</dt><dd>{localDateTime(item.receipt_confirmed_at)}</dd></div>}
            {!item.payment_status && item.state === 'TO_PAY' && item.payment_reported && <div><dt>Pago</dt><dd>Informado, pendiente de conciliación</dd></div>}
          </dl>
          {item.can_confirm_receipt && item.version && item.payment_id && <button type="button" className="button button-dark" disabled={command.busy || command.uncertain} onClick={() => command.submit(`commissions/${item.id}/actions/confirm-receipt/`, { version: item.version!, payment_id: item.payment_id! })}>Confirmar recepción de transferencia</button>}
          {item.can_message && <ProductLink className="commission-message-link" href={participantMessagePath('COLLABORATOR', item.id)}>
            Mensajes {Boolean(item.unread_count) && <span className="commission-unread">{item.unread_count} sin leer</span>}
          </ProductLink>}
        </article>)}
      </div>}
      <nav className="commission-pagination" aria-label="Paginación de comisiones">
        <span>{data.count} {data.count === 1 ? 'consumo' : 'consumos'}</span>
        <button type="button" className="button button-ghost" disabled={loading || !data.previous} onClick={() => setPage(value => Math.max(1, value - 1))}>Anterior</button>
        <span>Página {page}</span>
        <button type="button" className="button button-ghost" disabled={loading || !data.next} onClick={() => setPage(value => value + 1)}>Siguiente</button>
      </nav>
    </>}
  </section>
}
