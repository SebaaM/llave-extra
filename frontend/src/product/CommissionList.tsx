import { useCallback, useId, useState } from 'react'
import type { FormEvent } from 'react'
import { ApiError } from './api'
import { ErrorSummary, FieldError } from './admin/ValidationErrors'
import { emptyErrors, fieldErrorProps, formErrors } from './admin/validation'
import { commissionApi, commissionPath, localDateTime, pesos, stateLabels, paymentProgressLabels, commissionStateLabel, useCommissionCommand, useCommissionRead } from './commission-data'
import type { CommandControl, Commission, CommissionEvent, CommissionPage, CommissionScope } from './commission-data'
import { CommissionMessages } from './CommissionCommunication'
import { ProductLink } from './navigation'
import './commissions.css'

const actionForms = {
  declare: { label: 'Declarar consumo', fields: ['outcome', 'amount'] },
  'report-payment': { label: 'Informar transferencia', fields: ['date', 'reference', 'amount'] },
  'request-correction': { label: 'Pedir corrección', fields: ['reason'] },
  approve: { label: 'Aprobar comisión', fields: ['amount', 'reason'] },
  'complete-no-commission': { label: 'Cerrar sin comisión', fields: ['reason'] },
  reconcile: { label: 'Confirmar pago', fields: ['receipt_checked', 'receipt_confirmed'] },
  reopen: { label: 'Devolver a revisión', fields: ['reason'] },
  'reject-report': { label: 'Rechazar informe de pago', fields: ['reason'] },
  'open-incident': { label: 'Abrir incidencia', fields: ['reason'] },
  'close-incident': { label: 'Cerrar incidencia', fields: ['reason'] },
} as const
type Action = keyof typeof actionForms
const providerActions = new Set(['declare', 'report-payment'])
const commissionRulesPath = '/gestion/reglas-comisiones'
const priorityActions = ['reconcile', 'approve', 'complete-no-commission'] as const
const fieldLabels: Record<string, string> = {
  outcome: 'Resultado del consumo',
  approval_id: 'Aprobación de la transferencia',
  date: 'Fecha de transferencia',
  transferred_at: 'Fecha y hora de transferencia (Ushuaia)',
  service_end_at: 'Finalización de la actividad o fecha de venta (Ushuaia)',
  deadline_choice: 'Plazo para pagar la comisión',
  reference: 'Referencia de transferencia',
  reason: 'Motivo',
  receipt_checked: 'Cotejé el comprobante externo.',
  receipt_confirmed: 'Confirmé la recepción con el Colaborador.',
}

export function CommissionCommandFeedback({ command }: { command: CommandControl }) {
  if (command.uncertain || command.busy) return <div className="commission-feedback">
    <p role="status">{command.busy ? 'Guardando cambios…' : 'No pudimos confirmar el resultado. Reintentá el mismo envío antes de iniciar otra acción.'}</p>
    {command.uncertain && !command.busy && <button type="button" className="button button-dark" onClick={command.retry}>Reintentar el envío</button>}
  </div>
  if (command.error instanceof ApiError && command.error.status === 409) return <div className="commission-feedback">
    <p role="alert">Los datos cambiaron o el envío ya se registró. Actualizá la ficha para verificar su estado.</p>
    <button type="button" className="button button-dark" onClick={() => command.reset()}>Actualizar datos</button>
  </div>
  return command.notice ? <p role="status">{command.notice}</p> : null
}

function CommissionAction({ detail, action, command }: { detail: Commission; action: Action; command: CommandControl }) {
  const prefix = useId()
  const [outcome, setOutcome] = useState('')
  const [declaredAmount, setDeclaredAmount] = useState('')
  const { label, fields: baseFields } = actionForms[action]
  const lateApprovals = action === 'report-payment' && detail.state === 'ANNULLED' ? detail.payment_approvals : []
  const needsApproval = lateApprovals.length > 1
  const paymentApproval = needsApproval ? null : lateApprovals[0] ?? detail.approval
  const commercialFields = detail.origin === 'CONTACT' && action === 'declare' && outcome === 'CONSUMED' && Number(declaredAmount) > 0
    ? [...baseFields, 'service_end_at', 'deadline_choice']
    : detail.origin === 'CONTACT' && action === 'report-payment'
      ? ['transferred_at', 'reference', 'amount'] : baseFields
  const fields: string[] = needsApproval ? ['approval_id', ...commercialFields] : [...commercialFields]
  const path = `${commissionPath(detail.id)}actions/${action}/`
  const cause = command.command?.path === path && !command.uncertain && !(command.error instanceof ApiError && command.error.status === 409) ? command.error : null
  const errors = cause ? formErrors(cause, fields) : emptyErrors()
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const body: Record<string, string | boolean | null> = { version: detail.version }
    for (const name of fields) {
      if (name === 'receipt_checked' || name === 'receipt_confirmed') body[name] = data.has(name)
      else if (name === 'amount' && action === 'declare' && outcome !== 'CONSUMED') body[name] = null
      else if (name === 'service_end_at' || name === 'transferred_at') body[name] = String(data.get(name)) + ':00-03:00'
      else body[name] = String(data.get(name) ?? '').trim()
    }
    if (fields.includes('deadline_choice') && detail.payment_policy_version) body.payment_policy_version = detail.payment_policy_version
    command.submit(path, body)
  }
  return <form className="commission-form" onSubmit={submit}>
    <ErrorSummary errors={errors} />
    {action === 'report-payment' && <p>Informá una transferencia que ya hiciste al Colaborador por fuera de Llave Extra.</p>}
    {action === 'reject-report' && <p>Usá esta acción si verificaste que la transferencia informada no se realizó.</p>}
    {action === 'reopen' && <p>Confirmá que todavía no se efectuó la transferencia.</p>}
    <fieldset disabled={command.busy || command.uncertain || (command.error instanceof ApiError && command.error.status === 409)}>
      {fields.map(name => {
        const props = fieldErrorProps(errors, name, prefix)
        const amountLabel = action === 'declare' ? 'Importe aproximado (ARS)' : action === 'approve' ? 'Base aprobada (ARS)' : 'Importe transferido (ARS)'
        return <div key={name}><label className={name.startsWith('receipt_') ? 'commission-check' : undefined}>
          {name.startsWith('receipt_') ? <><input type="checkbox" name={name} required {...props} />{fieldLabels[name]}</> : <>
            {name === 'amount' ? amountLabel : fieldLabels[name]}
            {name === 'approval_id' ? <select name={name} defaultValue="" required {...props}>
              <option value="">Elegí la aprobación que originó la transferencia</option>
              {lateApprovals.map(approval => <option key={approval.id} value={approval.id}>
                {localDateTime(approval.created_at)} · {pesos.format(Number(approval.amount))}
              </option>)}
            </select> : name === 'deadline_choice' ? <select name={name} required {...props}>
              <option value="">Elegí un plazo</option>
              {(detail.maximum_due_days ?? 30) >= 2 && <option value="AFTER_48H">48 horas</option>}
              {(detail.maximum_due_days ?? 30) >= 7 && <option value="AFTER_7D">7 días</option>}
              <option value="MAXIMUM">Máximo de {detail.maximum_due_days ?? 30} días</option>
            </select> : name === 'outcome' ? <select name={name} value={outcome} onChange={event => setOutcome(event.target.value)} required {...props}>
              <option value="">Elegí un resultado</option><option value="CONSUMED">Se concretó</option><option value="NOT_CONSUMED">No consumió</option><option value="NOT_RECEIVED">No fue recibido</option><option value="NO_RESPONSE">Sin respuesta</option>
            </select> : name === 'reason' ? <textarea name={name} required={action !== 'approve'} rows={2} {...props} />
              : name === 'amount' ? <input name={name} inputMode="decimal" type="number" step="0.01" min="0" disabled={action === 'declare' && outcome !== 'CONSUMED'} required={action !== 'declare' || outcome === 'CONSUMED'} key={outcome} onChange={event => { if (action === 'declare') setDeclaredAmount(event.target.value) }}
                defaultValue={action === 'approve' ? detail.declaration?.amount ?? '' : action === 'report-payment' ? paymentApproval?.amount ?? '' : ''} {...props} />
                : <input name={name} type={name === 'date' ? 'date' : name === 'service_end_at' || name === 'transferred_at' ? 'datetime-local' : 'text'} required {...props} />}
          </>}
        </label><FieldError name={name} prefix={prefix} errors={errors} /></div>
      })}
      {action === 'approve' && <p className="commission-muted">Si cambiás la base declarada, indicá el motivo.</p>}
      <button type="submit" className="button button-dark">{label}</button>
    </fieldset>
  </form>
}

function PaymentDate({ value }: { value: string }) {
  return <time dateTime={value}>{value.split('-').reverse().join('/')}</time>
}

function EventFacts({ event, approval }: { event: CommissionEvent; approval?: CommissionEvent }) {
  return <div className="commission-event-facts">
    {event.outcome && <span>{outcomeLabel(event.outcome)}</span>}
    {event.base_amount != null && <span>Base {pesos.format(Number(event.base_amount))}</span>}
    {event.rate != null && <span>Porcentaje {event.rate} %</span>}
    {event.amount != null && <span>Importe {pesos.format(Number(event.amount))}</span>}
    {event.date && <span>Transferencia del <PaymentDate value={event.date} /></span>}
    {event.reference && <span>Referencia {event.reference}</span>}
    {approval?.rate != null && <span>Aprobación del {localDateTime(approval.created_at)}</span>}
    {event.receipt_checked && <span>Comprobante cotejado</span>}
    {event.receipt_confirmed && <span>Recepción confirmada</span>}
  </div>
}

function primaryAdminAction(detail: Commission) {
  return priorityActions.find(action =>
    detail.actions.includes(action) && (action !== 'approve' || detail.current_rate != null)
    && (action !== 'complete-no-commission' || detail.state === 'NO_COMMISSION'))
}

export function CommissionAdminRowAction({ row, href, onClick }: {
  row: Commission
  href: string
  onClick?: React.ComponentProps<typeof ProductLink>['onClick']
}) {
  const action = primaryAdminAction(row)
  const needsRate = row.next_step === 'Configurar porcentaje'
  const canReviewIncident = row.actions.includes('close-incident')
  const label = action ? actionForms[action].label : canReviewIncident ? 'Revisar incidencia' : needsRate ? 'Configurar porcentaje' : 'Ver ficha'
  return <ProductLink className="commission-row-action" href={`${href}${action || needsRate || canReviewIncident ? '#acciones' : ''}`} onClick={onClick}
    aria-label={`${label}: ${row.benefit_title || 'Beneficio no registrado'}`}>{label}</ProductLink>
}

export function AdminCommissionActions({ detail, command, openSecondary }: { detail: Commission; command: CommandControl; openSecondary?: boolean }) {
  const [selected, setSelected] = useState<Action | ''>('')
  const actions = detail.actions.filter((action): action is Action =>
    Object.hasOwn(actionForms, action) && !providerActions.has(action))
  const needsRate = detail.next_step === 'Configurar porcentaje' || (actions.includes('approve') && detail.current_rate == null)
  const primary = primaryAdminAction(detail)
  const secondary = actions.filter(action => action !== primary && !(action === 'approve' && needsRate))
  const action = secondary.includes(selected as Action) ? selected as Action : secondary.length === 1 ? secondary[0] : ''
  return <>
    {(primary || needsRate) && <section className="commission-actions commission-admin-primary" aria-label="Acción principal">
      <h3>{primary ? actionForms[primary].label : 'Configurar porcentaje'}</h3>
      {primary === 'reconcile' && <p>Cotejá el comprobante de la transferencia y verificá la recepción con el Colaborador.</p>}
      {primary && <CommissionAction key={`${detail.version}-${primary}`} detail={detail} action={primary} command={command} />}
      {needsRate && <p>Asigná el porcentaje antes de aprobar esta ficha. <ProductLink href={commissionRulesPath}>Abrir reglas de comisión</ProductLink></p>}
    </section>}
    {secondary.length > 0 && <details className="commission-admin-secondary" open={openSecondary}>
      <summary>Correcciones, rechazos e incidencias</summary>
      <div className="commission-actions">
        {secondary.length > 1 && <label>Acción<select value={action} onChange={event => setSelected(event.target.value as Action | '')} disabled={command.busy || command.uncertain}>
          <option value="">Elegí una acción</option>{secondary.map(name => <option key={name} value={name}>{actionForms[name].label}</option>)}
        </select></label>}
        {action && <CommissionAction key={`${detail.version}-${action}`} detail={detail} action={action} command={command} />}
      </div>
    </details>}
  </>
}

export function CommissionFacts({ detail, comparePayment }: { detail: Commission; comparePayment?: boolean }) {
  const paymentApproval = detail.payment ? detail.events.find(event => event.id === detail.payment?.approval_id) : undefined
  const marked = comparePayment ? 'commission-different-amount' : undefined
  return <dl className="commission-facts">
      {detail.origin === 'CONTACT' && <div><dt>Contacto</dt><dd>{detail.contact_open ? 'Abierto' : 'Cerrado'}{detail.first_contact_channel && ` · ${detail.first_contact_channel === 'EMAIL' ? 'Correo electrónico' : 'WhatsApp'}`}</dd></div>}
      {detail.origin === 'CONTACT' && <div><dt>Visita</dt><dd>{detail.visit_verified_at ? localDateTime(detail.visit_verified_at) : 'Sin visita verificada'}{detail.visit_annulled_at && ' · Anulada'}</dd></div>}
      <div><dt>Declaración</dt><dd>{detail.declaration ? (outcomeLabel(detail.declaration.outcome)) : 'Pendiente'}</dd></div>
      {detail.declaration?.amount != null && <div><dt>Importe declarado</dt><dd>{pesos.format(Number(detail.declaration.amount))}</dd></div>}
      {detail.approval && <div><dt>Base aprobada</dt><dd>{pesos.format(Number(detail.approval.base_amount))}</dd></div>}
      <div><dt>{detail.approval ? 'Porcentaje aplicado' : detail.rate_fixed_at_origin ? 'Porcentaje fijado al contactar' : detail.rate_fixed_at_validation ? 'Porcentaje fijado al validar' : 'Porcentaje vigente'}</dt><dd>{detail.approval ? `${detail.approval.rate} %` : detail.current_rate == null ? 'Sin configurar' : `${detail.current_rate} %`}</dd></div>
      {detail.approval && <div className={marked}><dt>Comisión aprobada</dt><dd>{pesos.format(Number(detail.approval.amount))}</dd></div>}
      {detail.declaration?.service_end_at && <div><dt>Finalización de actividad</dt><dd>{localDateTime(detail.declaration.service_end_at)}</dd></div>}
      {detail.declaration?.deadline_days && <div><dt>Plazo elegido</dt><dd>{detail.declaration.deadline_choice === 'AFTER_48H' ? '48 horas' : `${detail.declaration.deadline_days} días`}</dd></div>}
      {detail.approval && <div><dt>Vencimiento</dt><dd>{detail.due_at ? localDateTime(detail.due_at) : 'Sin vencimiento registrado'}{detail.overdue && ' · Vencido'}</dd></div>}
      {detail.payment_status && paymentProgressLabels[detail.payment_status] && <div><dt>Pago</dt><dd>{paymentProgressLabels[detail.payment_status]}{detail.paid_late && ' · Transferencia tardía'}</dd></div>}
      {detail.receipt_confirmed_at && <div><dt>Recepción confirmada</dt><dd>{localDateTime(detail.receipt_confirmed_at)}</dd></div>}
      {detail.payment && <>
        <div><dt>Fecha de transferencia</dt><dd>{detail.payment.transferred_at ? localDateTime(detail.payment.transferred_at) : <PaymentDate value={detail.payment.date} />}</dd></div>
        <div><dt>Referencia</dt><dd>{detail.payment.reference}</dd></div>
        <div className={marked}><dt>Importe informado</dt><dd>{pesos.format(Number(detail.payment.amount))}</dd></div>
        {paymentApproval && <div><dt>Aprobación de la transferencia</dt><dd>{localDateTime(paymentApproval.created_at)}</dd></div>}
      </>}
    </dl>
}

export function CommissionHistory({ detail, title = 'Historial del consumo' }: { detail: Commission; title?: string }) {
  const events = [...detail.events].sort((first, second) => first.created_at.localeCompare(second.created_at))
  const eventsById = new Map(events.flatMap(event => event.id ? [[event.id, event] as const] : []))
  return <section className="commission-history">
      <h3>{title}</h3>
      {events.length ? <ol>{events.map((event, index) => <li key={event.id ?? `${event.created_at}-${event.kind}-${index}`}>
        <strong>{event.label}</strong>
        <span><time dateTime={event.created_at}>{localDateTime(event.created_at)}</time>{event.actor ? ` · ${event.actor}` : ''}</span>
        <EventFacts event={event} approval={event.basis_id ? eventsById.get(event.basis_id) : undefined} />
        {event.reason && <p>{event.reason}</p>}
      </li>)}</ol> : <p>El historial de esta ficha está vacío.</p>}
    </section>
}

function CommissionDetail({ detail, command, loading }: {
  detail: Commission; command: CommandControl; loading: boolean
}) {
  const [selected, setSelected] = useState<Action | ''>('')
  const actions = detail.actions.filter((action): action is Action => Object.hasOwn(actionForms, action) && providerActions.has(action))
  const action = actions.includes(selected as Action) ? selected as Action : actions.length === 1 ? actions[0] : ''
  return <>
    <CommissionFacts detail={detail} />
    {Boolean(detail.contact_references?.length) && <p>Referencias de contacto: {detail.contact_references?.join(", ")}</p>}
    {detail.origin === 'CONTACT' ? <CommissionMessages key={detail.version} scope="provider" id={detail.id} /> : <CommissionHistory detail={detail} />}
    {!loading && actions.length > 0 && <section className="commission-actions">
      <h3>Qué podés hacer</h3>
      {actions.length > 1 && <label>Acción<select value={action} onChange={event => setSelected(event.target.value as Action | '')} disabled={command.busy || command.uncertain}>
        <option value="">Elegí una acción</option>{actions.map(name => <option key={name} value={name}>{actionForms[name].label}</option>)}
      </select></label>}
      {action && <CommissionAction key={`${detail.version}-${action}`} detail={detail} action={action} command={command} />}
    </section>}
  </>
}

function ExpandedCommission({ scope, row, command, revision, onDenied }: {
  scope: CommissionScope; row: Commission; command: CommandControl; revision: number; onDenied: () => void
}) {
  const [retry, setRetry] = useState(0)
  const load = useCallback((signal: AbortSignal) => commissionApi<Commission>(scope, commissionPath(row.id), { signal }), [scope, row.id])
  const { data, error, loading } = useCommissionRead(load, revision + retry, onDenied)
  return <div className="commission-expanded">
    {loading && <p role="status">Cargando ficha…</p>}
    {error && <><p role="alert">{error}</p><button type="button" className="button button-dark" onClick={() => setRetry(value => value + 1)}>Volver a cargar la ficha</button></>}
    {data && <CommissionDetail detail={data} command={command} loading={loading} />}
  </div>
}

export function CommissionList({ scope, messageHref }: {
  scope: 'provider'
  messageHref?: (id: string) => string
}) {
  const [view, setView] = useState({ filters: '', page: 1 })
  const [expanded, setExpanded] = useState<string | null>(null)
  const [revision, setRevision] = useState(0)
  const [denied, setDenied] = useState(false)
  const { filters, page } = view
  const reload = useCallback(() => setRevision(value => value + 1), [])
  const deny = useCallback(() => setDenied(true), [])
  const load = useCallback((signal: AbortSignal) => {
    const params = new URLSearchParams(filters)
    params.set('page', String(page))
    return commissionApi<CommissionPage>(scope, `commissions/?${params}`, { signal })
  }, [scope, filters, page])
  const { data, loading, error } = useCommissionRead(load, revision, deny)
  const command = useCommissionCommand(scope, reload, deny)

  function filter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const state = String(data.get('state') ?? '')
    const contact_reference = String(data.get('contact_reference') ?? '').trim()
    const params = new URLSearchParams()
    if (state) params.set('state', state)
    if (data.get('overdue')) params.set('overdue', 'true')
    if (data.get('payment_status')) params.set('payment_status', String(data.get('payment_status')))
    if (data.get('outcome')) params.set('outcome', String(data.get('outcome')))
    if (contact_reference) params.set('contact_reference', contact_reference)
    setExpanded(null)
    setView({ filters: params.toString(), page: 1 })
  }
  function goTo(page: number) {
    setExpanded(null)
    setView({ filters, page })
  }
  if (denied) return <p role="alert">El acceso a estos consumos ya no está habilitado.</p>
  return <section className="commission-page">
    <form className="commission-filters" onSubmit={filter}>
      <label>Estado<select name="state"><option value="">Todos los estados</option>
        {Object.entries(stateLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></label>
      <label>Progreso de pago<select name="payment_status"><option value="">Todos</option>{Object.entries(paymentProgressLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label><input type="checkbox" name="overdue" /> Solo vencidas</label>
      <label>Resultado<select name="outcome"><option value="">Todos</option><option value="CONSUMED">Se concretó</option><option value="NOT_CONSUMED">No consumió</option><option value="NOT_RECEIVED">No fue recibido</option><option value="NO_RESPONSE">Sin respuesta</option></select></label>
      <label>Referencia de contacto<input name="contact_reference" type="text" /></label>
      <button type="submit" className="button button-dark">Filtrar</button>
    </form>
    <CommissionCommandFeedback command={command} />
    {loading && <p role="status">Cargando consumos…</p>}
    {error && <><p role="alert">{error}</p><button className="button button-dark" onClick={reload}>Volver a intentar</button>{page > 1 && <button className="button button-ghost" onClick={() => goTo(1)}>Volver a la primera página</button>}</>}
    {data && <>
      {data.results.length === 0 ? <p>No hay consumos referidos para estos filtros.</p> : <div className="commission-list">{data.results.map(row => {
        const open = expanded === row.id
        const panelId = `commission-${row.id}`
        return <article className="commission-card" key={row.id}>
          <h2><button className="commission-summary" id={`${panelId}-toggle`} type="button" aria-expanded={open} aria-controls={panelId} onClick={() => setExpanded(open ? null : row.id)}>
            <span className="commission-identification"><strong>{row.benefit_title || 'Beneficio no registrado'}</strong>
              <span>{row.rate_fixed_at_origin ? "Contactado el" : "Validado el"} <time dateTime={row.created_at}>{localDateTime(row.created_at)}</time></span>
              <span className="commission-folio">Folio {row.id}</span></span>
            <span className="commission-parties"><span>Colaborador <strong>{row.collaborator_name}</strong></span></span>
            <span className="commission-summary-state"><strong className={`commission-state state-${row.state.toLowerCase()}`}>{commissionStateLabel(row.state, row.payment_status, row.origin)}{row.state === 'COMPLETED' && (!row.approval || Number(row.approval.amount) === 0) ? ' · Sin comisión' : ''}</strong>
              {row.payment_status && <span>{paymentProgressLabels[row.payment_status]}</span>}
              {row.next_step && <span>{row.next_step}</span>}
              {row.incident && <span className="commission-incident">Incidencia abierta</span>}</span>
            <span aria-hidden="true" className="commission-chevron">⌄</span>
          </button></h2>
          {messageHref && row.state !== 'HISTORICAL' && row.state !== 'DEMO' && <ProductLink className="commission-provider-message" href={messageHref(row.id)}>
            Mensajes{row.unread_count ? ` · ${row.unread_count} sin leer` : ''}
          </ProductLink>}
          <div id={panelId} role="region" aria-labelledby={`${panelId}-toggle`} hidden={!open}>
            {open && <ExpandedCommission scope={scope} row={row} command={command} revision={revision} onDenied={deny} />}
          </div>
        </article>
      })}</div>}
      <nav aria-label="Paginación de consumos" className="commission-pagination">
        <span>Página {page} · {data.count} {data.count === 1 ? 'consumo' : 'consumos'}</span>
        <button type="button" className="button button-ghost" disabled={loading || !data.previous} onClick={() => goTo(page - 1)}>Anterior</button>
        <button type="button" className="button button-ghost" disabled={loading || !data.next} onClick={() => goTo(page + 1)}>Siguiente</button>
      </nav>
    </>}
  </section>
}

function outcomeLabel(outcome: string) {
  return ({ CONSUMED: "Se concretó", NOT_CONSUMED: "No consumió", NOT_RECEIVED: "No fue recibido", NO_RESPONSE: "Sin respuesta" } as Record<string, string>)[outcome]
}
