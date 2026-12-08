import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { ProductLink } from '../navigation'
import { RecordActions } from './Actions'
import type { CreditResource } from './creditOperations'
import { CreditAmount, CreditState } from './CreditTable'
import { formatValue } from './formatValue'
import { WalletMovements } from './History'
import type { Page, Row } from './types'
import { DetailFields, Status } from './UI'
import './credit-operations.css'

type Props = {
  kind: CreditResource
  data: Row
  base: string
  search: string
  editing: boolean
  refreshing: boolean
  refreshError: string
  editor: ReactNode
  onEdit: () => void
  onRefresh: () => void
  onAction: (result?: Record<string, unknown>) => Promise<void>
}

export function CreditDetail({ kind, data, base, search, editing, refreshing, refreshError, editor, onEdit, onRefresh, onAction }: Props) {
  const wallet = kind === 'wallets'
  const consumption = kind === 'consumptions'
  const adjustment = kind === 'adjustments'
  const rule = kind === 'credit-rules'
  const pending = adjustment && !data.resolved_at
  const hasMovements = wallet && Boolean(data.movements)
  const record = useRef<HTMLHeadingElement>(null)
  const editControl = useRef<HTMLButtonElement>(null)
  const form = useRef<HTMLDivElement>(null)
  const wasEditing = useRef(false)
  const actionState = adjustment ? data.resolved_at : data.state
  const previousActionState = useRef(actionState)
  const title = rule ? data.provider_name : data.tourist_email
  const pageOfMovements = wallet && new URLSearchParams(search).has('page')

  useEffect(() => {
    const hash = window.location.hash
    const sectionId = wallet && (hash === '#movimientos' || pageOfMovements) ? 'movimientos'
      : adjustment && hash === '#acciones' ? 'acciones' : null
    const target = sectionId ? document.getElementById(sectionId) ?? record.current : record.current
    target?.focus({ preventScroll: true })
    target?.scrollIntoView?.({ block: sectionId ? 'start' : 'nearest' })
  }, [wallet, adjustment, pageOfMovements])

  useEffect(() => {
    if (editing) {
      form.current?.focus({ preventScroll: true })
      form.current?.scrollIntoView?.({ block: 'nearest' })
    } else if (wasEditing.current) editControl.current?.focus()
    wasEditing.current = editing
  }, [editing])

  useEffect(() => {
    if (previousActionState.current === actionState) return
    previousActionState.current = actionState
    const active = document.activeElement
    if (active === document.body || document.getElementById('acciones')?.contains(active)) record.current?.focus()
  }, [actionState])

  const clientQuery = new URLSearchParams()
  if (typeof data.tourist === 'number') clientQuery.set('tourist', String(data.tourist))
  else if (typeof data.tourist_email === 'string') clientQuery.set('search', data.tourist_email)
  const clientWallet = `/gestion/billeteras${clientQuery.size ? `?${clientQuery}` : ''}`
  const clientConsumptions = `/gestion/consumos${clientQuery.size ? `?${clientQuery}` : ''}`
  clientQuery.set('resolved', 'false')

  return <>
    <section className="admin-panel admin-credit-overview" aria-labelledby="credit-record-title">
      <div className="admin-order-heading">
        <div>
          {!rule && <div role="status"><CreditState kind={kind} row={data} /></div>}
          <h2 id="credit-record-title" tabIndex={-1} ref={record}>{formatValue(title ?? data.id)}</h2>
          <p className="admin-order-id">ID {data.id}</p>
        </div>
        <div className="admin-actions">
          {consumption && <ProductLink className="button button-orange" href={clientWallet}>Consultar billetera</ProductLink>}
          {pending && <a className="button button-orange" href="#acciones">Ir a la resolución</a>}
          {hasMovements && <a className="button button-orange" href="#movimientos">Ver movimientos</a>}
          {rule && <button ref={editControl} className="button button-orange" type="button" disabled={refreshing} aria-expanded={editing} aria-controls={editing ? 'credit-edit' : undefined} onClick={onEdit}>{editing ? 'Cerrar edición' : 'Editar regla'}</button>}
          <button className="button button-ghost" type="button" disabled={editing || refreshing} onClick={onRefresh}>{refreshing ? 'Actualizando ficha…' : 'Actualizar ficha'}</button>
        </div>
      </div>
      <dl className="admin-order-summary">
        {consumption && <>
          <div><dt>Prestador</dt><dd>{typeof data.provider === 'string' ? <ProductLink href={`/gestion/prestadores/${encodeURIComponent(data.provider)}`}>{formatValue(data.provider_name)}</ProductLink> : formatValue(data.provider_name)}</dd></div>
          <div><dt>Créditos otorgados</dt><dd><CreditAmount value={data.award} /></dd></div>
          <div><dt>Fecha de la visita</dt><dd>{formatValue(data.created_at)}</dd></div>
          <div><dt>Origen</dt><dd>{data.collaborator === null ? 'Directo' : typeof data.collaborator === 'string' ? 'Referido' : '—'}</dd></div>
        </>}
        {wallet && <div><dt>Saldo actual</dt><dd><CreditAmount value={data.balance} /></dd></div>}
        {adjustment && <>
          <div><dt>Faltante inicial</dt><dd><CreditAmount value={data.shortfall} /></dd></div>
          {pending && typeof data.available_balance === 'number' && <div><dt>Saldo actual</dt><dd><CreditAmount value={data.available_balance} /></dd></div>}
          <div><dt>Fecha de apertura</dt><dd>{formatValue(data.created_at)}</dd></div>
          {!pending && <div><dt>Resolución</dt><dd>{formatValue(data.resolution)}</dd></div>}
        </>}
        {rule && <div><dt>Créditos por visita elegible</dt><dd><CreditAmount value={data.reward} /></dd></div>}
      </dl>
      {wallet && <nav className="admin-related-links" aria-label="Registros del cliente">
        <ProductLink href={clientConsumptions}>Ver consumos del cliente</ProductLink>
        {data.redemptions_frozen === true && <ProductLink href={`/gestion/ajustes?${clientQuery}`}>Ver ajustes pendientes del cliente</ProductLink>}
      </nav>}
      {consumption && data.state === 'ANNULLED' && <nav className="admin-related-links" aria-label="Registros del cliente"><ProductLink href={`/gestion/ajustes?${clientQuery}`}>Consultar ajustes pendientes del cliente</ProductLink></nav>}
      {adjustment && <nav className="admin-related-links" aria-label="Registros del ajuste">
        {typeof data.consumption === 'string' && <ProductLink href={`/gestion/consumos/${encodeURIComponent(data.consumption)}`}>Abrir consumo de origen</ProductLink>}
        <ProductLink href={clientWallet}>Consultar saldo en billetera</ProductLink>
      </nav>}
      {rule && <><p className="admin-muted">Esta regla se aplica a próximas visitas elegibles. Las acreditaciones anteriores conservan sus valores.</p><nav className="admin-related-links" aria-label="Configuración de créditos">
        {typeof data.provider === 'string' && <ProductLink href={`/gestion/prestadores/${encodeURIComponent(data.provider)}`}>Abrir ficha del prestador</ProductLink>}
        <ProductLink href="/gestion/configuracion?tab=creditos">Ver regla general de créditos</ProductLink>
      </nav></>}
    </section>
    {refreshError && <><Status error>{refreshError}</Status><button className="button button-ghost" type="button" disabled={editing || refreshing} onClick={onRefresh}>Reintentar actualización de ficha</button></>}
    {editing && <div id="credit-edit" tabIndex={-1} aria-label="Formulario de edición de regla de créditos" ref={form}>{editor}</div>}
    {hasMovements && <WalletMovements movements={data.movements as Page<Row>} search={search} base={`${base}/${encodeURIComponent(String(data.id))}`} />}
    {consumption && <section className="admin-panel" aria-labelledby="credit-visit-title">
      <h2 id="credit-visit-title">Acreditación de la visita</h2>
      <DetailFields data={data} names={[
        ...(data.collaborator_email ? ['collaborator_email'] : []),
        'rule_snapshot',
        ...(data.state === 'ANNULLED' ? ['annulled_at', 'annul_reason'] : []),
      ]} />
    </section>}
    {adjustment && <section className="admin-panel admin-order-actions" id="acciones" tabIndex={-1} aria-labelledby="credit-adjustment-title">
      <h2 id="credit-adjustment-title">{pending ? 'Resolución del ajuste' : 'Detalle de la resolución'}</h2>
      {pending && <p>El faltante corresponde a la fecha de apertura. Al resolver se comprueba el saldo vigente del Cliente.</p>}
      <DetailFields data={data} names={pending
        ? ['base_amount', 'bonus_amount', 'pending_bonus']
        : ['base_amount', 'bonus_amount', 'resolved_at', 'funded_amount', 'forgiven_amount', 'resolution_reason', 'resolved_by']} />
      <RecordActions resource={kind} data={data} onSuccess={onAction} separateSensitive />
    </section>}
    {(rule || consumption) && <RecordActions resource={kind} data={data} onSuccess={onAction} separateSensitive />}
  </>
}
