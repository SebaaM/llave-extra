import { useCallback, useEffect, useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ApiError, currentSessionVersion } from '../api'
import { AdminCommissionActions, CommissionCommandFeedback, CommissionFacts, CommissionHistory } from '../CommissionList'
import { CommissionFollowUp, CommissionMessages, CommissionNotificationSettings } from '../CommissionCommunication'
import { commissionApi, commissionPath, isDenied, localDateTime, useCommissionCommand, useCommissionRead, commissionStateLabel, paymentProgressLabels } from '../commission-data'
import type { CommandControl, Commission, Rule, Rules } from '../commission-data'
import { ProductLink } from '../navigation'
import { messageOf } from '../shared'
import { CommissionWorklist } from './CommissionWorklist'
import { ErrorSummary, FieldError } from './ValidationErrors'
import { FieldLabel } from './FieldHelp'
import { emptyErrors, fieldErrorProps, formErrors } from './validation'

type BankDetails = { cbu: string; alias: string | null }

function BankDetailsPanel({ detail }: { detail: Commission }) {
  const prefix = useId()
  const request = useRef<AbortController | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const reasonInput = useRef<HTMLSelectElement>(null)
  const [bank, setBank] = useState<BankDetails | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => { if (bank) heading.current?.focus() }, [bank])
  const path = `${commissionPath(detail.id)}bank-details/`
  const allowed = detail.actions.includes('bank-details')

  function hide() {
    request.current?.abort()
    request.current = null
    setBank(null)
    setBusy(false)
    setError('')
    requestAnimationFrame(() => reasonInput.current?.focus())
  }

  async function reveal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (request.current || !allowed) return
    const reason = String(new FormData(event.currentTarget).get('reason') ?? '')
    const version = currentSessionVersion()
    const controller = new AbortController()
    request.current = controller
    const active = () => !controller.signal.aborted && version === currentSessionVersion()
    setError('')
    setBusy(true)
    try {
      const response = await commissionApi<BankDetails>('admin', path, { method: 'POST', body: { reason }, signal: controller.signal })
      if (active()) setBank(response)
    } catch (cause) {
      if (active()) setError(isDenied(cause) ? 'Tu cuenta ya no tiene acceso a los datos bancarios.' : messageOf(cause))
    } finally {
      if (active()) {
        request.current = null
        setBusy(false)
      }
    }
  }

  return <section className="commission-bank" aria-labelledby={`${prefix}-title`}>
    <h3 id={`${prefix}-title`} ref={heading} tabIndex={-1}>Datos bancarios del Colaborador</h3>
    <p>{detail.bank_configured ? 'Configurados' : 'Pendientes de configurar'}</p>
    {detail.bank_changed && <p role="status">Los datos bancarios cambiaron después de la aprobación.</p>}
    {allowed && (bank ? <>
      <dl className="commission-facts"><div><dt>CBU vigente</dt><dd>{bank.cbu}</dd></div>
        {bank.alias && <div><dt>Alias vigente</dt><dd>{bank.alias}</dd></div>}</dl>
      <button type="button" className="button button-dark" onClick={hide}>Ocultar datos bancarios</button>
    </> : <form onSubmit={reveal} className="commission-reveal">
      <div><FieldLabel id={`${prefix}-reason`} label="Motivo de consulta" help="La consulta de los datos bancarios queda registrada en el historial de auditoría." />
        <select id={`${prefix}-reason`} ref={reasonInput} required name="reason" defaultValue="" disabled={busy}>
        <option value="">Elegí un motivo</option><option value="prepare">Preparar transferencia</option>
        <option value="verify">Verificar transferencia</option><option value="incident">Revisar incidencia</option>
      </select></div>
      <button className="button button-ghost" type="submit" disabled={busy}>{busy ? 'Consultando…' : 'Revelar datos bancarios'}</button>
      {busy && <button className="button button-ghost" type="button" onClick={hide}>Cancelar consulta</button>}
    </form>)}
    {error && <p role="alert">{error}</p>}
  </section>
}

function RuleEditor({ rule, command }: { rule: Rule; command: CommandControl }) {
  const prefix = useId()
  const path = rule.provider_id ? `commission-rules/providers/${encodeURIComponent(rule.provider_id)}/` : 'commission-rules/global/'
  const cause = command.command?.path === path && !command.uncertain && !(command.error instanceof ApiError && command.error.status === 409) ? command.error : null
  const errors = cause ? formErrors(cause, ['rate']) : emptyErrors()
  const rateLabel = rule.provider_id ? 'Porcentaje del Prestador' : 'Porcentaje global'
  const help = rule.provider_id
    ? 'La excepción se aplica a casos anteriores que no tienen una tasa registrada.'
    : 'Se aplica al validar una nueva visita cuando el beneficio usa la tasa global.'
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const rate = String(new FormData(event.currentTarget).get('rate') ?? '').trim()
    command.submit(path, { rate: rate || null, version: rule.version }, 'PUT')
  }
  return <form onSubmit={save} className="commission-form">
    <ErrorSummary errors={errors} />
    <fieldset disabled={command.busy || command.uncertain || (command.error instanceof ApiError && command.error.status === 409)}>
      <div><FieldLabel id={`${prefix}-rate`} label={rateLabel} help={help} />
        <input id={`${prefix}-rate`} name="rate" type="number" min="0" max="100" step="0.01" inputMode="decimal" defaultValue={rule.rate ?? ''} {...fieldErrorProps(errors, 'rate', prefix, `${prefix}-rate-help`)} />
      <FieldError name="rate" prefix={prefix} errors={errors} /></div>
      <p className="commission-muted">{rule.provider_id ? 'Dejá el porcentaje vacío para aplicar la regla global a los casos anteriores.' : 'Sin regla global explícita, las nuevas validaciones usan el 5 % cuando el beneficio no tiene una tasa propia.'}</p>
      <button className="button button-dark" type="submit">{rule.provider_id ? 'Guardar excepción' : 'Guardar regla global'}</button>
    </fieldset>
  </form>
}

function PaymentPolicy() {
  const [revision, setRevision] = useState(0)
  const path = 'commission-payment-policy/'
  const load = useCallback((signal: AbortSignal) => commissionApi<{version: string; due_days: number}>('admin', path, { signal }), [path])
  const reload = useCallback(() => setRevision(value => value + 1), [])
  const deny = useCallback(() => undefined, [])
  const { data, loading, error } = useCommissionRead(load, revision, deny)
  const command = useCommissionCommand('admin', reload, deny, path)
  return <section className="commission-card commission-expanded">
    <h3>Plazo máximo de comisión</h3>
    <p>Se aplica a nuevas declaraciones de ventas. Los plazos ya elegidos se conservan.</p>
    {error && <p role="alert">{error}</p>}
    {data && <form className="commission-form" key={data.version} onSubmit={event => {
      event.preventDefault()
      const dueDays = String(new FormData(event.currentTarget).get('due_days'))
      command.submit(path, { due_days: dueDays, version: data.version }, 'PUT')
    }}>
      <label>Máximo en días<input name="due_days" type="number" min="1" max="32767" defaultValue={data.due_days} required /></label>
      <button type="submit" className="button button-dark" disabled={loading || command.busy || command.uncertain}>Guardar plazo máximo</button>
    </form>}
    <CommissionCommandFeedback command={command} />
    {command.error instanceof ApiError && command.error.status !== 409 && <p role="alert">{messageOf(command.error)}</p>}
  </section>
}

function CommissionRules() {
  const [revision, setRevision] = useState(0)
  const [providerId, setProviderId] = useState('')
  const [providerSearch, setProviderSearch] = useState('')
  const [denied, setDenied] = useState(false)
  const load = useCallback((signal: AbortSignal) => commissionApi<Rules>('admin', 'commission-rules/', { signal }), [])
  const reload = useCallback(() => setRevision(value => value + 1), [])
  const deny = useCallback(() => setDenied(true), [])
  const { data, loading, error } = useCommissionRead(load, revision, deny)
  const command = useCommissionCommand('admin', reload, deny)
  const provider = data?.providers.find(item => item.provider_id === providerId)
  const term = providerSearch.trim().toLocaleLowerCase('es-AR')
  const matchingProviders = data?.providers.filter(item => item.provider_name?.toLocaleLowerCase('es-AR').includes(term)) ?? []
  const options = provider && !matchingProviders.includes(provider) ? [provider, ...matchingProviders] : matchingProviders
  if (denied) return <p role="alert">Tu cuenta ya no tiene acceso a las reglas de comisión.</p>
  return <section className="commission-page commission-admin commission-admin-rules">
    <CommissionCommandFeedback command={command} />
    {loading && <p role="status">Cargando porcentajes…</p>}
    {error && <><p role="alert">{error}</p><button className="button button-dark" onClick={reload}>Volver a intentar</button></>}
    {!loading && data && <div className="commission-rules">
      <PaymentPolicy />
      <section className="commission-card commission-expanded">
        <h3>Regla global</h3>
        <p className="commission-muted">Para nuevas visitas cuando el beneficio usa la tasa global.</p>
        <p>Porcentaje vigente <strong className="commission-rate">{data.global.rate ?? '5'} %</strong>{data.global.rate == null && <span className="commission-muted"> · Valor predeterminado</span>}</p>
        <RuleEditor rule={data.global} key={data.global.version ?? 'global-empty'} command={command} />
      </section>
      <section className="commission-card commission-expanded">
        <h3>Excepción por Prestador</h3>
        <p className="commission-muted">Para casos anteriores sin tasa registrada al validar.</p>
        {data.providers.length ? <>
          <label>Buscar prestador<input type="search" value={providerSearch} onChange={event => setProviderSearch(event.target.value)} placeholder="Nombre del negocio" /></label>
          <label>Prestador<select value={providerId} onChange={event => setProviderId(event.target.value)}>
            <option value="">Elegí un prestador</option>{options.map(item => <option key={item.provider_id} value={item.provider_id ?? ''}>{item.provider_name}{item.rate == null ? '' : ` · ${item.rate} %`}</option>)}
          </select></label>
          {term && matchingProviders.length === 0 && <p role="status">Ningún prestador coincide con la búsqueda.</p>}
          {provider && <p>{provider.rate == null ? 'Sin excepción guardada' : <>Excepción guardada <strong className="commission-rate">{provider.rate} %</strong></>}</p>}
          {provider && <RuleEditor rule={provider} key={`${provider.provider_id}-${provider.version}`} command={command} />}
        </> : <p>No hay prestadores disponibles.</p>}
      </section>
    </div>}
  </section>
}

const basePath = '/gestion/comisiones'
const detailTabs = [
  ['', 'Resumen'],
  ['historial', 'Historial'],
  ['mensajes', 'Mensajes'],
  ['seguimiento', 'Seguimiento interno'],
] as const

function CommissionRecord({ id, tab, search }: { id: string; tab: string; search: string }) {
  const [revision, setRevision] = useState(0)
  const [denied, setDenied] = useState(false)
  const [messagesUnread, setMessagesUnread] = useState<number | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const actions = useRef<HTMLDivElement>(null)
  const initialFocus = useRef<string | null>(null)
  const load = useCallback((signal: AbortSignal) => commissionApi<Commission>('admin', commissionPath(id), { signal }), [id])
  const reload = useCallback(() => setRevision(value => value + 1), [])
  const deny = useCallback(() => setDenied(true), [])
  const { data, loading, error } = useCommissionRead(load, revision, deny)
  const command = useCommissionCommand('admin', reload, deny)
  const readMessages = useCallback((unreadCount: number) => setMessagesUnread(unreadCount), [])
  const path = `${basePath}/${encodeURIComponent(id)}`
  const back = `${basePath}${search}#registro-${encodeURIComponent(id)}`
  const selectedTab = detailTabs.some(([key]) => key === tab) ? tab : ''
  const authorizedTabs = data && ['HISTORICAL', 'DEMO'].includes(data.state) ? detailTabs.slice(0, 2) : detailTabs
  const actualTab = authorizedTabs.some(([key]) => key === selectedTab) ? selectedTab : ''
  const differentAmounts = Boolean(data?.approval && data.payment && Number(data.approval.amount) !== Number(data.payment.amount))
  const focusKey = !loading && data ? `${id}:${actualTab}:${revision}` : null
  useEffect(() => {
    if (!focusKey || initialFocus.current === focusKey) return
    const first = initialFocus.current === null
    initialFocus.current = focusKey
    const goToAction = first && !actualTab && window.location.hash === '#acciones'
    const target = goToAction ? actions.current : actualTab ? content.current : heading.current
    target?.focus({ preventScroll: true })
    target?.scrollIntoView?.({ block: 'nearest' })
  }, [actualTab, focusKey])

  if (denied) return <p role="alert">El acceso a esta comisión ya no está habilitado.</p>
  return <article className="commission-page commission-admin commission-record" aria-busy={loading}>
    <ProductLink className="commission-back" href={back}>Volver a la bandeja</ProductLink>
    <CommissionCommandFeedback command={command} />
    {loading && <p role="status">Cargando ficha…</p>}
    {error && <><p role="alert">{error}</p><button type="button" className="button button-ghost commission-back" onClick={reload}>Volver a cargar la ficha</button></>}
    {!loading && data && <>
      <header className="commission-record-head">
        <div>
          <h2 ref={heading} tabIndex={-1}>{data.benefit_title || 'Beneficio no registrado'}</h2>
          <p className="commission-muted">Folio {data.id} · {data.rate_fixed_at_origin ? "Contactado el" : "Validado el"} <time dateTime={data.created_at}>{localDateTime(data.created_at)}</time></p>
        </div>
        <div className="commission-record-status">
          {data.incident && <strong className="admin-state-label" data-tone="closed">Incidencia abierta</strong>}
          <strong className="admin-state-label" data-tone={data.state === 'COMPLETED' ? 'positive' : undefined}>{commissionStateLabel(data.state, data.payment_status, data.origin)}</strong>
          {data.payment_status && <p>{paymentProgressLabels[data.payment_status]}</p>}
          {data.next_step && <p>{data.next_step}</p>}
        </div>
        <dl className="commission-facts">
          <div><dt>Prestador</dt><dd><ProductLink href={`/gestion/prestadores/${encodeURIComponent(data.provider_id)}`}>{data.provider_name}</ProductLink></dd></div>
          <div><dt>Colaborador</dt><dd><ProductLink href={`/gestion/colaboradores/${encodeURIComponent(data.collaborator_id)}`}>{data.collaborator_name}</ProductLink></dd></div>
          {data.tourist_name && <div><dt>Cliente</dt><dd>{data.tourist_name}</dd></div>}
          <div><dt>Origen</dt><dd><ProductLink href={`/gestion/consumos/${encodeURIComponent(data.id)}`}>Ver consumo referido</ProductLink></dd></div>
        </dl>
      </header>
      <nav className="commission-local-nav" aria-label="Información de la comisión">
        {authorizedTabs.map(([key, label]) => <ProductLink key={key} href={`${path}${key ? `/${key}` : ''}${search}`} aria-current={actualTab === key ? 'page' : undefined}>
          {data.origin === 'CONTACT' && key === 'historial' ? 'Auditoría bancaria' : data.origin === 'CONTACT' && key === 'mensajes' ? 'Conversación' : label}{key === 'mensajes' && !!(messagesUnread ?? data.unread_count) && <small>{messagesUnread ?? data.unread_count} sin leer</small>}
        </ProductLink>)}
      </nav>
      <div ref={content} tabIndex={-1} className="commission-card commission-expanded commission-record-content" role="group" aria-label={detailTabs.find(([key]) => key === actualTab)?.[1]}>
        {actualTab === 'historial' ? <CommissionHistory detail={data.origin === 'CONTACT' ? { ...data, events: data.events.filter(event => event.kind === 'BANK_REVEALED') } : data} title={data.origin === 'CONTACT' ? 'Auditoría bancaria' : undefined} />
          : actualTab === 'mensajes' ? <CommissionMessages scope="admin" id={id} onRead={readMessages} />
          : actualTab === 'seguimiento' ? <CommissionFollowUp id={id} />
          : <>
            <h3>Resumen de la comisión</h3>
            <CommissionFacts detail={data} comparePayment={differentAmounts} />
            {differentAmounts &&
              <p className="commission-mismatch" role="status">El importe informado difiere del importe aprobado. Revisá el comprobante antes de confirmar.</p>}
            <div id="acciones" ref={actions} tabIndex={-1} className="commission-record-actions" role="group" aria-label="Acciones de la comisión">
              <AdminCommissionActions detail={data} command={command} openSecondary={data.incident && window.location.hash === '#acciones' ? true : undefined} />
            </div>
            <BankDetailsPanel key={`${data.id}-${data.version}`} detail={data} />
          </>}
      </div>
    </>}
  </article>
}

export function Commissions({ section, search = '', id, tab = '' }: { section: 'commissions' | 'commission-rules'; search?: string; id?: string; tab?: string }) {
  const selected = section === 'commission-rules' ? 'rules' : tab === 'avisos' ? 'notifications' : 'inbox'
  const listHref = `${basePath}${search}${id ? `#registro-${encodeURIComponent(id)}` : ''}`
  return <div className="commission-page commission-admin commission-center">
    <nav className="commission-local-nav commission-center-nav" aria-label="Accesos de comisiones">
      <ProductLink href={listHref} aria-current={selected === 'inbox' && !id ? 'page' : undefined}>Bandeja</ProductLink>
      <ProductLink href={`/gestion/reglas-comisiones${search}`} aria-current={selected === 'rules' ? 'page' : undefined}>Reglas de comisión</ProductLink>
      <ProductLink href={`${basePath}/avisos${search}`} aria-current={selected === 'notifications' ? 'page' : undefined}>Avisos por email</ProductLink>
      <ProductLink href="/gestion/analitica/visitas">Analítica de visitas</ProductLink>
    </nav>
    {selected === 'rules' ? <CommissionRules />
      : selected === 'notifications' ? <CommissionNotificationSettings scope="admin" />
      : id ? <CommissionRecord key={id} id={id} tab={tab} search={search} />
      : <CommissionWorklist search={search} />}
  </div>
}
