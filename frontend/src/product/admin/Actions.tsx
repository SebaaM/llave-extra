import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ApiError, currentSessionVersion, privateImage } from '../api'
import { messageOf } from '../shared'
import { useDirtyGuard } from './hooks'
import { ReferencePicker } from './ReferencePicker'
import { authorizedDownload, makeCommand, permissionLost, sendCommand } from './api'
import type { PendingCommand } from './api'
import type { Row } from './types'
import { Status } from './UI'
import { FieldLabel } from './FieldHelp'
import { emptyErrors, fieldErrorProps, formErrors } from './validation'
import { ErrorSummary, FieldError } from './ValidationErrors'

type ActionField = { name: string; label: string; help?: string; type?: 'text' | 'number' | 'password' | 'select'; lookup?: 'users' | 'providers' | 'benefits'; lookupQuery?: string; options?: readonly (readonly [string, string])[]; required?: boolean }
type Action = { name: string; label: string; fields?: readonly ActionField[]; confirm: string }
const reason: ActionField = { name: 'reason', label: 'Motivo', required: true }
const versioned = (name: string, label: string, confirm: string, fields?: readonly ActionField[]): Action => ({ name, label, confirm, fields })
const actions: Record<string, Action[]> = {
  users: [versioned('invite', 'Enviar invitación', 'Se enviará una invitación por email a esta persona.')],
  providers: [
    versioned('assign-user', 'Asignar usuario', 'Este usuario podrá administrar el negocio asignado.', [{ name: 'user_id', label: 'Usuario Prestador', type: 'number', lookup: 'users', lookupQuery: 'role=PROVIDER&is_active=true', required: true }, { name: 'reassign', label: 'Reasignar si tiene otro negocio', help: 'Al reasignarlo, la persona deja de administrar su negocio anterior y pasa a gestionar este negocio.', type: 'select', options: [['false', 'No'], ['true', 'Sí']] }]),
    versioned('unassign-user', 'Quitar usuario', 'La persona perderá acceso a este negocio.', [{ name: 'user_id', label: 'Usuario asignado', type: 'number', lookup: 'users', required: true }]),
    versioned('set-pin', 'Actualizar PIN', 'El PIN anterior dejará de servir para nuevos consumos.', [{ name: 'pin', label: 'PIN de 6 a 12 dígitos', help: 'Se usa junto con el QR del negocio al validar una visita. El PIN anterior deja de ser válido.', type: 'password', required: true }]),
    versioned('rotate-qr', 'Renovar QR', 'Los códigos anteriores dejarán de autorizar nuevos consumos.'),
  ],
  collaborators: [
    versioned('enable', 'Habilitar', 'El colaborador podrá compartir su carpeta.'), versioned('disable', 'Deshabilitar', 'El acceso a su carpeta quedará revocado.'),
    versioned('rotate-qr', 'Renovar QR', 'Los códigos de referencia anteriores quedarán revocados.'),
    versioned('add-benefit', 'Agregar beneficio', 'Se agregará este beneficio concreto a la carpeta.', [{ name: 'benefit_id', label: 'Beneficio publicado y vigente', lookup: 'benefits', lookupQuery: 'current=true', required: true }]),
    versioned('remove-benefit', 'Quitar beneficio', 'Este beneficio dejará de estar disponible en la carpeta.', [{ name: 'benefit_id', label: 'Beneficio seleccionado', lookup: 'benefits', required: true }]),
  ],
  consumptions: [versioned('annul', 'Anular consumo', 'Si alcanza el saldo, se revierten los créditos. Si no alcanza, se abre un ajuste y se suspenden los canjes.', [{ ...reason, help: 'El motivo queda registrado en la ficha del consumo y en la auditoría.' }])],
  adjustments: [versioned('resolve', 'Resolver ajuste', 'Se registrará la resolución y se volverá a comprobar el estado de los canjes.', [{ name: 'resolution', label: 'Resolución', help: 'Revertí con el saldo disponible, aportá los créditos que falten o condoná el faltante. El saldo se comprueba al confirmar.', type: 'select', options: [['REVERSAL', 'Revertir con el saldo disponible'], ['FUNDED', 'Aportar el faltante y revertir'], ['FORGIVEN', 'Condonar el faltante']] }, { ...reason, help: 'El motivo queda registrado en la resolución y en la auditoría.' }])],
  products: [versioned('adjust-stock', 'Ajustar stock', 'La variación se registrará en el historial de stock.', [{ name: 'direction', label: 'Movimiento', type: 'select', options: [['in', 'Entrada'], ['out', 'Salida']] }, { name: 'quantity', label: 'Cantidad', help: 'Ingresá cuántas unidades entran o salen. El movimiento queda guardado en el historial.', type: 'number', required: true }, reason])],
  orders: [versioned('prepare', 'Marcar preparado', 'El pedido pasará a preparado.', [reason]), versioned('deliver', 'Registrar entrega', 'El pedido pasará a retirado.', [reason]), versioned('refund', 'Solicitar reintegro', 'Se solicitará el reintegro. Su resultado se confirmará posteriormente.', [reason])],
  cancellations: [versioned('approve', 'Aprobar cancelación', 'La cancelación afectará créditos y stock según el estado del pedido.', [reason]), versioned('reject', 'Rechazar cancelación', 'La solicitud quedará rechazada.', [reason])],
  'payment-operations': [versioned('retry', 'Reintentar operación', 'Se programará un nuevo intento de esta operación.', [reason])],
  'credit-rules': [versioned('remove', 'Eliminar regla', 'Los próximos consumos usarán la regla general; el historial conservará su valor.')],
}
const versions = new Set(['providers', 'collaborators', 'products', 'credit-rules', 'adjustments'])
export function RecordActions({ resource, data, onSuccess, separateSensitive = false }: { resource: string; data: Row; onSuccess: (result?: Record<string, unknown>) => Promise<void>; separateSensitive?: boolean }) {
  const [owner, setOwner] = useState<string | null>(null)
  const available = (actions[resource] ?? []).filter(action => {
    // Keep the recovery form mounted even when a refresh changes available actions.
    if (owner === action.name) return true
    if (resource === 'consumptions') return data.state === 'VALID'
    if (resource === 'adjustments') return !data.resolved_at
    if (resource === 'orders') return action.name === 'prepare' ? data.state === 'PAID' : action.name === 'deliver' ? data.state === 'READY' : data.mode === 'MONEY' && ['PAID', 'READY', 'PICKED_UP', 'PAYMENT_REVIEW'].includes(String(data.state))
    if (resource === 'cancellations') return data.state === 'OPEN'
    if (resource === 'payment-operations') return data.state === 'BLOCKED'
    if (separateSensitive && resource === 'users') return data.role !== 'ADMIN' && data.is_active !== false
    if (separateSensitive && resource === 'providers' && action.name === 'unassign-user') return !Array.isArray(data.user_ids) || data.user_ids.length > 0
    if (separateSensitive && resource === 'collaborators') {
      if (action.name === 'enable') return data.enabled !== true
      if (action.name === 'disable') return data.enabled !== false
      if (action.name === 'remove-benefit') return !Array.isArray(data.benefit_ids) || data.benefit_ids.length > 0
    }
    return true
  })
  const render = (action: Action) => <ActionForm key={`${data.id}:${action.name}`} resource={resource} data={data} action={action} onSuccess={onSuccess} blocked={owner !== null && owner !== action.name} claim={() => setOwner(action.name)} release={() => setOwner(null)} />
  if (!available.length) return separateSensitive && (resource === 'consumptions' || resource === 'adjustments') ? null : <p>No hay acciones disponibles para el estado actual.</p>
  if (separateSensitive && (resource === 'consumptions' || resource === 'credit-rules')) return <details className="admin-order-sensitive" id="acciones">
    <summary>{resource === 'credit-rules' ? 'Eliminar regla por prestador' : 'Anulación del consumo'}</summary>{available.map(render)}
  </details>
  if (separateSensitive && resource === 'orders') {
    const refund = available.find(action => action.name === 'refund')
    return <>
      {available.filter(action => action.name !== 'refund').map(render)}
      {refund && <details className="admin-order-sensitive"><summary>Reintegro del pedido</summary>{render(refund)}</details>}
    </>
  }
  if (separateSensitive && resource === 'cancellations') return <div className="admin-order-sensitive admin-cancellation-decision"><h3>Resolver solicitud</h3><div className="admin-action-grid">{available.map(render)}</div></div>
  if (separateSensitive && (resource === 'providers' || resource === 'collaborators')) {
    const routine = resource === 'providers' ? ['assign-user'] : ['enable', 'add-benefit']
    const restricted = available.filter(action => !routine.includes(action.name))
    return <>
      <div className="admin-action-grid">{available.filter(action => routine.includes(action.name)).map(render)}</div>
      {restricted.length > 0 && <details className="admin-directory-sensitive">
        <summary>{resource === 'providers' ? 'Cambios de acceso, PIN y QR' : 'Quitar acceso, beneficios o renovar el QR'}</summary>
        <div className="admin-action-grid">{restricted.map(render)}</div>
      </details>}
    </>
  }
  return <>{available.map(render)}</>
}
function ActionForm({ resource, data, action, onSuccess, blocked, claim, release }: { resource: string; data: Row; action: Action; onSuccess: (result?: Record<string, unknown>) => Promise<void>; blocked: boolean; claim: () => void; release: () => void }) {
  const [values, setValues] = useState<Record<string, string>>({})
  const [pending, setPending] = useState<PendingCommand | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [errors, setErrors] = useState(emptyErrors)
  const prefix = useId()
  const [result, setResult] = useState('')
  const [phase, setPhase] = useState<'idle' | 'uncertain' | 'delivery' | 'reload'>('idle')
  useDirtyGuard(phase !== 'idle' || Object.values(values).some(value => value !== ''))
  const refreshDetail = async (session: number) => {
    try {
      await onSuccess()
      if (session !== currentSessionVersion()) return
      setPending(null); setValues({}); setPhase('idle'); setError(''); release()
    } catch (cause) {
      if (session === currentSessionVersion()) setError(`No se pudo actualizar la ficha: ${messageOf(cause)}`)
    }
  }
  const recover = async (abandon: boolean) => {
    if (busy || blocked) return
    if (abandon && !window.confirm('El resultado anterior puede seguir pendiente. Se conservará su clave hasta cargar la ficha actual. ¿Querés dejar de seguir ese intento e iniciar otra operación?')) return
    const session = currentSessionVersion()
    setBusy(true); setError('')
    await refreshDetail(session)
    if (session === currentSessionVersion()) setBusy(false)
  }
  const confirmed = async (delivery: unknown, session: number) => {
    if (delivery === 'PENDING') {
      setPhase('delivery'); setResult('La invitación quedó pendiente de confirmación de envío.')
      return
    }
    setPhase('reload'); setPending(null); setValues({})
    setResult(delivery === 'SENT' ? 'La invitación fue enviada.' : delivery === 'FAILED' ? 'El envío de la invitación falló. Podés enviar otra invitación después de actualizar la ficha.' : 'La operación se registró.')
    await refreshDetail(session)
  }
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy || blocked || phase === 'reload') return
    const amount = Number(values.quantity)
    const delta = (values.direction === 'out' ? -1 : 1) * amount
    if (!pending && resource === 'products' && (!Number.isSafeInteger(amount) || amount <= 0 || Number(data.stock) + delta < 0)) { setError('Ingresá una cantidad entera positiva que no deje el stock negativo.'); return }
    if (!pending && !window.confirm(`${action.confirm}\n\nRegistro: ${String(data.name ?? data.title ?? data.email ?? data.id)}${resource === 'products' ? `\nExistencias actuales: ${data.stock}. Resultado previsto: ${Number(data.stock) + delta}.` : ''}\n¿Confirmás la acción?`)) return
    const body: Record<string, unknown> = pending ? structuredClone(pending.body) : {}
    if (!pending) {
      if (versions.has(resource)) body.version = data.version
      for (const field of action.fields ?? []) if (!(resource === 'products' && ['direction', 'quantity'].includes(field.name))) body[field.name] = field.type === 'number' ? Number(values[field.name]) : field.name === 'reassign' ? values[field.name] === 'true' : values[field.name] ?? field.options?.[0]?.[0] ?? ''
      if (resource === 'products') body.delta = delta
    }
    const command = pending ?? makeCommand(`${resource}/${data.id}/${action.name === 'invite' ? 'invite/' : `actions/${action.name}/`}`, body)
    claim(); setPending(command); setPhase('uncertain'); setBusy(true); setError(''); setErrors(emptyErrors()); setResult('')
    const version = currentSessionVersion()
    try {
      const response = await sendCommand<Record<string, unknown>>(command)
      if (version !== currentSessionVersion()) return
      if (response.removed === true) {
        setPending(null); setValues({}); setPhase('idle'); release()
        await onSuccess(response)
        return
      }
      await confirmed(response.delivery, version)
    } catch (cause) {
      if (version !== currentSessionVersion()) return
      if (action.name === 'invite' && cause instanceof ApiError && (cause.payload as { delivery?: string } | undefined)?.delivery === 'FAILED') await confirmed('FAILED', version)
      else if (cause instanceof ApiError && cause.status === 409) setError('El registro cambió o esta clave ya se usó con otros datos. Recargá la ficha antes de iniciar una operación nueva; si fue un reintento, conservá la carga original.')
      else {
        const parsed = formErrors(cause, [...(action.fields ?? []).map(field => field.name), ...(resource === 'products' ? ['delta'] : [])])
        if (resource === 'products' && parsed.fields.delta) { parsed.fields.quantity = parsed.fields.delta; delete parsed.fields.delta }
        setErrors(parsed)
        // A validation rejection has no effect to recover. Corrected data is a new command.
        if (cause instanceof ApiError && cause.status === 400) { setPending(null); setPhase('idle'); release() }
      }
    } finally { if (version === currentSessionVersion()) setBusy(false) }
  }
  return <form className={resource === 'products' ? 'admin-action admin-stock-action' : 'admin-action'} onSubmit={submit}><h3>{action.label}</h3><p>{action.confirm}</p>{resource === 'products' && <p className="admin-stock-preview">Existencias actuales: {String(data.stock)}. Resultado previsto: {String(Number(data.stock) + (values.direction === 'out' ? -1 : 1) * Number(values.quantity || 0))}.</p>}<div className="admin-action-fields">{action.fields?.map(field => <div key={field.name} className="admin-field">{field.lookup ? <><FieldLabel id={`${prefix}-${field.name}`} label={field.label} help={field.help} lookup /><ReferencePicker {...fieldErrorProps(errors, field.name, prefix, field.help ? `${prefix}-${field.name}-help` : undefined)} label={field.label} kind={field.lookup} query={field.lookupQuery} disabled={phase !== 'idle' || blocked || busy} selectedIds={action.name === 'unassign-user' && Array.isArray(data.user_ids) ? data.user_ids as number[] : action.name === 'remove-benefit' && Array.isArray(data.benefit_ids) ? data.benefit_ids as string[] : undefined} value={values[field.name] ?? ''} onChange={value => setValues(current => ({ ...current, [field.name]: value }))} /></> : <><FieldLabel id={`${prefix}-${field.name}`} label={field.label} help={field.help} />{field.type === 'select' ? <select {...fieldErrorProps(errors, field.name, prefix, field.help ? `${prefix}-${field.name}-help` : undefined)} id={`${prefix}-${field.name}`} disabled={phase !== 'idle' || blocked || busy} value={values[field.name] ?? field.options?.[0]?.[0]} onChange={event => setValues(current => ({ ...current, [field.name]: event.target.value }))}>{field.options?.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select> : <input {...fieldErrorProps(errors, field.name, prefix, field.help ? `${prefix}-${field.name}-help` : undefined)} id={`${prefix}-${field.name}`} disabled={phase !== 'idle' || blocked || busy} type={field.type ?? 'text'} required={field.required} min={field.name === 'quantity' ? 1 : undefined} step={field.name === 'quantity' ? 1 : undefined} minLength={field.name === 'pin' ? 6 : undefined} maxLength={field.name === 'pin' ? 12 : undefined} pattern={field.name === 'pin' ? '[0-9]{6,12}' : undefined} value={values[field.name] ?? ''} onChange={event => setValues(current => ({ ...current, [field.name]: event.target.value }))} />}</>}<FieldError errors={errors} name={field.name} prefix={prefix} /></div>)}</div><ErrorSummary errors={errors} />{error && <Status error>{error}</Status>}{result && <Status>{result}</Status>}
    <div className="admin-actions">{phase === 'reload' ? <button type="button" className="button button-dark" disabled={busy || blocked} onClick={() => void recover(false)}>{busy ? 'Actualizando…' : 'Reintentar actualización de ficha'}</button> : <button className="button button-dark" disabled={busy || blocked}>{busy ? 'Procesando…' : phase === 'delivery' ? 'Consultar estado del envío' : pending ? 'Reintentar operación anterior' : action.label}</button>}{pending && <button type="button" disabled={busy || blocked} className="button button-ghost" onClick={() => void recover(true)}>Iniciar nueva operación</button>}</div>
  </form>
}

export function PrivateQr({ resource, id }: { resource: 'providers' | 'collaborators'; id: string | number }) {
  const [url, setUrl] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const request = useRef(0)
  useEffect(() => () => { request.current += 1; if (url) URL.revokeObjectURL(url) }, [url])
  const load = async () => {
    const sequence = ++request.current
    const version = currentSessionVersion()
    setBusy(true); setError('')
    try {
      const blobUrl = await privateImage(`/api/v1/admin/${resource}/${id}/qr.png`)
      if (sequence !== request.current || version !== currentSessionVersion()) { if (blobUrl) URL.revokeObjectURL(blobUrl); return }
      setUrl(blobUrl)
    } catch (cause) { permissionLost(cause); if (sequence === request.current && version === currentSessionVersion()) setError(messageOf(cause)) }
    finally { if (sequence === request.current && version === currentSessionVersion()) setBusy(false) }
  }
  return <section className="admin-panel" id="qr-vigente" tabIndex={-1} aria-labelledby="qr-vigente-title"><h2 id="qr-vigente-title">QR vigente</h2><p>Se consulta con autorización actual. Descargá el código solo cuando lo necesites.</p>{error && <Status error>{error}</Status>}{url && <img className="admin-qr" src={url} alt="Código QR vigente" />}<div className="admin-actions"><button className="button button-dark" onClick={() => void load()} disabled={busy}>{busy ? 'Cargando…' : 'Mostrar QR actual'}</button><button className="button button-ghost" onClick={() => void authorizedDownload(`/api/v1/admin/${resource}/${id}/qr.png`, `qr-${resource}.png`).catch(cause => setError(messageOf(cause)))}>Descargar QR actual</button></div></section>
}
