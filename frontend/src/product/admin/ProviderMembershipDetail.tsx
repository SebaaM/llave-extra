import { useCallback } from 'react'
import { ProductLink } from '../navigation'
import { useResource } from '../workspace/hooks'
import { adminApi, makeCommand } from './api'
import { useAdhesionCommand } from './useAdhesionCommand'
import type { Enrollment, Plan } from './ProviderMembershipPlans'

export function ProviderMembershipDetail({ providerId }: { providerId: string }) {
  const path = `network-enrollments/${providerId}/`
  const load = useCallback(async (signal: AbortSignal) => {
    const [enrollment, plans] = await Promise.all([adminApi<Enrollment>(path, { signal }), adminApi<{ results: Plan[] }>('network-plans/', { signal })])
    return { enrollment, plans: plans.results.filter(p => p.active) }
  }, [path])
  const { data, loading, error, reload } = useResource(load)
  const command = useAdhesionCommand(path, reload)
  if (loading) return <p role="status">Cargando adhesión…</p>
  if (!data) return <p role="alert">{error}</p>
  const { enrollment, plans } = data
  return <section className="admin-panel">
    <ProductLink href={`/gestion/prestadores/${providerId}`}>Volver al negocio</ProductLink>
    <h2>{enrollment.provider_name}</h2>
    <p>{enrollment.current ? `Plan vigente: ${enrollment.current.plan_name} hasta ${enrollment.current.ends_on} (exclusivo)` : 'Sin período vigente'}</p>
    <p>{enrollment.accepted ? 'Condiciones aceptadas' : 'Aceptación pendiente'} · {!enrollment.enforced ? 'Modo preparación: todavía no se exige adhesión' : enrollment.eligible ? 'Adhesión habilitada' : 'Adhesión no habilitada'}</p>
    <p>Próximo vencimiento: {enrollment.next_expires_on ?? 'sin períodos futuros'} {enrollment.next_expires_on && '(fin exclusivo)'}</p>
    <h3>Historial de períodos</h3>
    <ul>{enrollment.periods.map(period => <li key={period.id}>{period.plan_name} · {period.starts_on} a {period.ends_on} · ARS {period.price} · Cobrado el {period.paid_on} · {period.reference}</li>)}</ul>
    <form onSubmit={event => {
      event.preventDefault()
      const values = Object.fromEntries(new FormData(event.currentTarget))
      const plan = plans.find(p => p.id === values.plan_id)
      if (!plan) return
      void command.submit({ ...makeCommand(`${path}periods/`, { ...values, plan_version: plan.version, version: enrollment.version }), method: 'POST' })
    }}>
      <fieldset disabled={command.busy || !!command.pending || !plans.length}>
        <legend>Registrar cobro manual</legend>
        <label>Plan <select name="plan_id" required>{plans.map(plan => <option key={plan.id} value={plan.id}>{plan.name} · ARS {plan.price}</option>)}</select></label>
        {enrollment.renewal_starts_on ? <label>Inicio efectivo de la renovación <input name="starts_on" type="date" readOnly value={enrollment.renewal_starts_on} /></label> : <label>Inicio contratado <input name="starts_on" type="date" required /></label>}
        <label>Fecha de cobro <input name="paid_on" type="date" required /></label>
        <label>Referencia de cobro <input name="reference" required maxLength={160} /></label>
        {enrollment.renewal_starts_on && <p>La renovación comienza al terminar la última cobertura contratada.</p>}
        <button className="button button-dark">Registrar cobro</button>
      </fieldset>
    </form>
    {command.error && <p role="alert">{command.error}</p>}{command.error && !command.pending && <button onClick={command.refresh}>Recargar ficha</button>}
    {command.pending && <><button disabled={command.busy} onClick={() => void command.submit(command.pending!)}>Reintentar el mismo envío</button><button disabled={command.busy} onClick={command.refresh}>Recargar ficha</button></>}
  </section>
}
