import { useCallback, useState } from 'react'
import { api } from '../api'
import { ProductLink } from '../navigation'
import { messageOf } from '../shared'
import { useResource } from '../workspace/hooks'
import { adminApi, makeCommand } from './api'
import { useAdhesionCommand } from './useAdhesionCommand'

export type Plan = { id: string; name: string; months: number; price: string; active: boolean; version: string }
export type Terms = { id: string; version: string; text: string; published_at: string | null }
type Period = { id: string; plan_name: string; starts_on: string; ends_on: string; price: string; paid_on: string; reference: string }
export type Enrollment = { provider_name: string; version: string; enforced: boolean; eligible: boolean; accepted: boolean; terms: Terms | null; current: Period | null; periods: Period[] }
type Policy = { enforced: boolean; terms: Terms | null; excluded: { id: string; name: string }[]; published_providers: { id: string; name: string }[]; version: string }

export function ProviderMembershipPlans() {
  const load = useCallback(async (signal: AbortSignal) => {
    const [plans, terms, policy] = await Promise.all([
      adminApi<{ results: Plan[] }>('network-plans/', { signal }),
      adminApi<{ results: Terms[] }>('network-terms/', { signal }),
      adminApi<Policy>('network-policy/', { signal }),
    ])
    return { plans: plans.results, terms: terms.results, policy }
  }, [])
  const { data, loading, error, reload } = useResource(load)
  const command = useAdhesionCommand("plans", reload)
  const [editing, setEditing] = useState<Plan | null>(null)
  if (loading) return <p role="status">Cargando planes…</p>
  if (!data) return <p role="alert">{error}</p>
  const { plans, terms, policy } = data
  const locked = command.busy || !!command.pending
  return <div className="admin-panel">
    <h2>Planes de adhesión</h2>
    <ProductLink href="/gestion/prestadores">Elegir negocio para gestionar su adhesión</ProductLink>
    <p>Los precios aplican a las nuevas contrataciones. Los períodos cobrados conservan su precio.</p>
    <ul>{plans.map(plan => <li key={plan.id}>{plan.name} · {plan.months} meses · ARS {plan.price} · {plan.active ? 'Activo' : 'Archivado'} <button disabled={locked} onClick={() => setEditing(plan)}>Editar</button></li>)}</ul>
    <form key={editing?.id ?? 'new'} onSubmit={event => {
      event.preventDefault()
      const values = Object.fromEntries(new FormData(event.currentTarget))
      const body = { name: values.name, months: Number(values.months), price: values.price, active: values.active === 'on', ...(editing ? { version: editing.version } : {}) }
      void command.submit({ ...makeCommand(editing ? `network-plans/${editing.id}/` : 'network-plans/', body), method: editing ? 'PATCH' : 'POST' })
      setEditing(null)
    }}>
      <fieldset disabled={locked}>
        <legend>{editing ? 'Editar plan' : 'Nuevo plan'}</legend>
        <label>Nombre <input name="name" defaultValue={editing?.name} required maxLength={160} /></label>
        <label>Meses <select name="months" defaultValue={editing?.months ?? 1}>{[1, 3, 6, 12].map(n => <option key={n}>{n}</option>)}</select></label>
        <label>Precio ARS <input name="price" type="number" min="0.01" step="0.01" defaultValue={editing?.price} required /></label>
        <label><input name="active" type="checkbox" defaultChecked={editing?.active ?? true} /> Disponible</label>
        <button className="button button-dark" type="submit">Guardar plan</button>
      </fieldset>
    </form>
    <hr />
    <h2>Condiciones de adhesión</h2>
    <p>La versión vigente es {policy.terms?.version ?? 'pendiente de publicación'}.</p>
    <form onSubmit={event => {
      event.preventDefault()
      const values = Object.fromEntries(new FormData(event.currentTarget))
      void command.submit({ ...makeCommand('network-terms/', values), method: 'POST' })
    }}>
      <fieldset disabled={locked}>
        <legend>Registrar nueva versión</legend>
        <label>Versión <input name="version" required maxLength={80} /></label>
        <label>Texto exacto de las condiciones <textarea name="text" required rows={8} /></label>
        <button className="button button-dark">Registrar borrador</button>
      </fieldset>
    </form>
    {terms.map(term => <details key={term.id}><summary>{term.version} · {term.published_at ? 'Publicada' : 'Borrador'}</summary>
      <p style={{ whiteSpace: 'pre-wrap' }}>{term.text}</p>
      {policy.terms?.id !== term.id && !term.published_at && <button disabled={locked} onClick={() => {
        if (window.confirm(policy.enforced ? `La revisión requerirá aceptación de ${policy.published_providers.length} comercios publicados. ¿Confirmás el texto aprobado, el compromiso de pago y la revisión de los afectados?` : '¿Confirmás que este texto incluye el compromiso de pago de las comisiones elegibles y está aprobado para publicación?')) void command.submit({ ...makeCommand('network-policy/', { version: policy.version, terms_id: term.id, confirm_commission_commitment: true, confirm_exclusions: policy.enforced }), method: 'POST' })
      }}>Publicar versión</button>}
    </details>)}
    <h2>Entrada en vigor</h2>
    <details><summary>Comercios publicados afectados por una nueva versión de condiciones</summary><ul>{policy.published_providers.map(provider => <li key={provider.id}>{provider.name}</li>)}</ul></details>
    <p>Modo {policy.enforced ? 'exigido' : 'preparación'}.</p>
    <p>{policy.excluded.length} comercios publicados quedarían fuera de la red con la política vigente.</p>
    <ul>{policy.excluded.map(provider => <li key={provider.id}><ProductLink href={`/gestion/planes-de-adhesion/${provider.id}`}>{provider.name}</ProductLink></li>)}</ul>
    <button className="button button-dark" disabled={locked || !policy.terms} onClick={() => {
      if (window.confirm(policy.enforced ? '¿Volver al modo preparación?' : '¿Confirmás el corte y el conjunto de comercios excluidos?')) void command.submit({ ...makeCommand('network-policy/', { version: policy.version, enforced: !policy.enforced, confirm_exclusions: true }), method: 'POST' })
    }}>{policy.enforced ? 'Volver a preparación' : 'Exigir adhesión'}</button>
    {command.error && <p role="alert">{command.error}</p>}{command.error && !command.pending && <button onClick={command.refresh}>Recargar ficha</button>}
    {command.pending && <><button disabled={command.busy} onClick={() => void command.submit(command.pending!)}>Reintentar el mismo envío</button><button disabled={command.busy} onClick={command.refresh}>Recargar ficha</button></>}
  </div>
}

export function OwnEnrollment({ providerId }: { providerId: string }) {
  const path = `/api/v1/provider/network-enrollments/${providerId}/`
  const load = useCallback((signal: AbortSignal) => api<Enrollment>(path, { signal }), [path])
  const { data, loading, error, reload } = useResource(load)
  const [selectedTerms, setSelectedTerms] = useState<string | null>(null)
  const [acceptanceKey, setAcceptanceKey] = useState(() => crypto.randomUUID())
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  if (loading) return <p role="status">Cargando tu adhesión…</p>
  if (!data) return <p role="alert">{error}</p>
  return <section className="workspace-panel">
    <h2>Mi adhesión</h2>
    <p>{data.current ? `${data.current.plan_name} · vigente hasta el ${data.current.ends_on} (exclusivo)` : 'Sin período vigente.'}</p>
    <p>{data.eligible ? 'Habilitado para participar en la red' : 'Adhesión pendiente o vencida'}</p>
    {data.terms ? <><h3>Condiciones · {data.terms.version}</h3><p style={{ whiteSpace: 'pre-wrap' }}>{data.terms.text}</p>
      {data.accepted ? <p>Condiciones aceptadas.</p> : <form onSubmit={async event => {
        event.preventDefault(); setBusy(true); setFailure('')
        try { await api(path, { method: 'POST', body: { terms_id: data.terms!.id, accepted: true }, idempotencyKey: acceptanceKey }); setAcceptanceKey(crypto.randomUUID()); setSelectedTerms(null); reload() }
        catch (failure) { setFailure(messageOf(failure)) }
        finally { setBusy(false) }
      }}><label><input type="checkbox" checked={selectedTerms === data.terms.id} disabled={busy} onChange={event => { setSelectedTerms(event.target.checked ? data.terms!.id : null); setAcceptanceKey(crypto.randomUUID()) }} /> Acepto expresamente estas condiciones.</label><button className="button button-dark" disabled={selectedTerms !== data.terms.id || busy}>Aceptar condiciones</button></form>}
    </> : <p>Las condiciones todavía no están publicadas.</p>}
    {failure && <p role="alert">{failure}</p>}
  </section>
}
