import { useCallback, useEffect, useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ApiError, currentSessionVersion } from '../api'
import { ProductLink } from '../navigation'
import { messageOf } from '../shared'
import { adminApi, makeCommand, sendCommand, settings } from './api'
import type { PendingCommand } from './api'
import { FieldLabel } from './FieldHelp'
import { useAdminLoad, useDirtyGuard } from './hooks'
import { LoadState } from './UI'
import './credit-settings.css'

type Milestone = { visits: number; credits: number }
type Job = { id: number; status: 'pending' | 'completed' | 'failed'; processed: number; grants: number; credits: number }
type CreditPolicy = { version: string; base_reward: number; target_visits: number; milestones?: Milestone[]; job?: Job | null }
type Estimate = { customers: number; credits: number }
type DraftRow = { key: number; visits: string; credits: string; published?: true }
type Publication = { version: string; base_reward: number; target_visits: number; milestones: Milestone[] }

const route = 'settings/credits/'
const minTarget = 1
const maxTarget = 1000
const maxReward = 1_000_000
const numberLabel = (value: number) => value.toLocaleString('es-AR')
const inputRows = (policy: CreditPolicy): DraftRow[] => (policy.milestones ?? []).map((item, key) => ({
  key, visits: String(item.visits), credits: String(item.credits), published: true,
}))

export function CreditSettings() {
  const load = useCallback((signal: AbortSignal) => settings<CreditPolicy>('credits', signal), [])
  const { data, loading, error, reload } = useAdminLoad(load)
  return <><LoadState loading={loading} error={error} retry={reload} />
    {data && <CreditPolicyForm initial={data} />}
  </>
}

function CreditPolicyForm({ initial }: { initial: CreditPolicy }) {
  const [policy, setPolicy] = useState(initial)
  const [base, setBase] = useState(String(initial.base_reward))
  const [target, setTarget] = useState(String(initial.target_visits))
  const [rows, setRows] = useState<DraftRow[]>(() => inputRows(initial))
  const [review, setReview] = useState<{ body: Publication; estimate: Estimate } | null>(null)
  const [busy, setBusy] = useState(false)
  const [publication, setPublication] = useState<PendingCommand | null>(null)
  const [retry, setRetry] = useState<PendingCommand | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [compare, setCompare] = useState(false)
  const [outdated, setOutdated] = useState(false)
  const rowSequence = useRef(rows.length)
  const inFlight = useRef(false)
  const summary = useRef<HTMLHeadingElement>(null)
  const fieldsId = useId()
  const dirty = base !== String(policy.base_reward) || target !== String(policy.target_visits)
    || JSON.stringify(rows.map(({ visits, credits }) => ({ visits, credits })))
      !== JSON.stringify(inputRows(policy).map(({ visits, credits }) => ({ visits, credits })))
  useDirtyGuard(dirty || busy || !!publication || !!retry)

  const job = policy.job
  useEffect(() => {
    if (job?.status !== 'pending' || busy || publication || retry || outdated) return
    const controller = new AbortController()
    const session = currentSessionVersion()
    const timer = window.setTimeout(() => {
      void settings<CreditPolicy>('credits', controller.signal).then(current => {
        if (!controller.signal.aborted && session === currentSessionVersion()) {
          if (current.version === policy.version) setPolicy(previous => ({ ...previous, job: current.job }))
          else {
            setOutdated(true)
            setReview(null)
            setNotice('Hay una configuración más reciente. Cargá la versión vigente para ver su lote.')
          }
        }
      }).catch(() => {
        if (!controller.signal.aborted && session === currentSessionVersion()) {
          setNotice('No pudimos actualizar el avance. Podés recargarlo desde esta pantalla.')
        }
      })
    }, 3500)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [job, busy, publication, retry, outdated, policy.version])

  useEffect(() => { if (review) summary.current?.focus() }, [review])

  function updateForm(value: CreditPolicy) {
    setPolicy(value)
    setBase(String(value.base_reward))
    setTarget(String(value.target_visits))
    const next = inputRows(value)
    rowSequence.current = next.length
    setRows(next)
    setCompare(false)
    setOutdated(false)
  }

  async function run(operation: () => Promise<void>) {
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setError('')
    setNotice('')
    const session = currentSessionVersion()
    try { await operation() }
    catch (cause) {
      if (session === currentSessionVersion()) {
        if (cause instanceof ApiError && cause.status === 409) setOutdated(true)
        setError(cause instanceof ApiError && cause.status === 409
          ? 'La configuración cambió. Cargá la versión vigente para volver a revisar la publicación.'
          : messageOf(cause))
      }
    } finally {
      if (session === currentSessionVersion()) setBusy(false)
      inFlight.current = false
    }
  }

  function draftChanged() {
    setReview(null)
    setError('')
    if (!outdated) setNotice('')
  }

  function estimate(event: FormEvent) {
    event.preventDefault()
    const targetVisits = Number(target)
    const milestones = rows.map(item => ({ visits: Number(item.visits), credits: Number(item.credits) }))
      .sort((a, b) => a.visits - b.visits)
    const outsideTarget = milestones.find(item => item.visits > targetVisits)
    if (outsideTarget) {
      setError(`El hito de ${numberLabel(outsideTarget.visits)} visitas supera la meta. Ajustalo o retiralo.`)
      return
    }
    if (new Set(milestones.map(item => item.visits)).size !== milestones.length) {
      setError('Usá una cantidad de visitas distinta para cada hito.')
      return
    }
    const body = { version: policy.version, base_reward: Number(base), target_visits: targetVisits, milestones }
    const session = currentSessionVersion()
    void run(async () => {
      const value = await adminApi<Estimate>(`${route}estimate/`, { method: 'POST', body })
      if (session === currentSessionVersion()) setReview({ body, estimate: value })
    })
  }

  function publish() {
    if (!review || inFlight.current) return
    const command = publication ?? makeCommand(route, review.body)
    setPublication(command)
    const session = currentSessionVersion()
    void run(async () => {
      try {
        const value = await adminApi<CreditPolicy>(command.path, {
          method: 'PATCH', body: command.body, idempotencyKey: command.key,
        })
        if (session !== currentSessionVersion()) return
        updateForm(value)
        setReview(null)
        setPublication(null)
        setNotice('Configuración publicada.')
      } catch (cause) {
        if (session === currentSessionVersion() && cause instanceof ApiError && cause.status >= 400 && cause.status < 500 && cause.status !== 408 && cause.status !== 429) {
          setPublication(null)
          setReview(null)
        }
        throw cause
      }
    })
  }

  function retryJob() {
    if (inFlight.current || (!retry && !job)) return
    const command = retry ?? makeCommand(`${route}retry/`, { version: policy.version, job_id: job?.id })
    setRetry(command)
    const session = currentSessionVersion()
    void run(async () => {
      try {
        const value = await sendCommand<CreditPolicy>(command)
        if (session !== currentSessionVersion()) return
        setPolicy(previous => ({ ...previous, job: value.job }))
        setRetry(null)
        setNotice('Se reanudó la acreditación de bonos.')
      } catch (cause) {
        if (session === currentSessionVersion() && cause instanceof ApiError && cause.status >= 400 && cause.status < 500 && cause.status !== 408 && cause.status !== 429) {
          setRetry(null)
        }
        throw cause
      }
    })
  }

  function loadCurrent() {
    const session = currentSessionVersion()
    void run(async () => {
      const value = await settings<CreditPolicy>('credits', new AbortController().signal)
      if (session !== currentSessionVersion()) return
      if (dirty) {
        setPolicy(value)
        setReview(null)
        setCompare(true)
        setOutdated(false)
        setNotice('Versión vigente cargada. Tu borrador sigue en pantalla para que puedas revisarlo.')
      } else updateForm(value)
    })
  }

  const published = new Set((policy.milestones ?? []).map(item => item.visits))
  const proposed = new Set(review?.body.milestones.map(item => item.visits))
  const retiring = [...published].filter(visits => !proposed.has(visits))

  return <section className="admin-panel admin-credit-settings">
    <form className="admin-form admin-settings-form" onSubmit={estimate}>
      <div className="admin-form-heading">
        <div><h2>Créditos y metas de viaje</h2>
          <p>Definí cuántas visitas recomendar y cuándo sumar un bono al pasaporte.</p></div>
      </div>
      <fieldset className="admin-settings-group" disabled={busy || !!publication || !!retry}>
        <legend>Recompensa y meta</legend>
        <div className="admin-form-grid">
          <div className="admin-field">
            <FieldLabel id={`${fieldsId}-base`} label="Créditos por primera visita" help="Se aplican a las nuevas visitas elegibles. Las ya registradas conservan su acreditación." />
            <input id={`${fieldsId}-base`} aria-describedby={`${fieldsId}-base-help`} required type="number" step={1} min={0} max={maxReward} value={base}
              onChange={event => { setBase(event.target.value); draftChanged() }} />
          </div>
          <div className="admin-field">
            <FieldLabel id={`${fieldsId}-target`} label="Meta de visitas" help="Es el total recomendado que marca el final de la barra de Mi viaje." />
            <input id={`${fieldsId}-target`} aria-describedby={`${fieldsId}-target-help`} required type="number" step={1} min={minTarget} max={maxTarget} value={target}
              onChange={event => { setTarget(event.target.value); draftChanged() }} />
          </div>
        </div>
        <p className="admin-credit-note">La recompensa por visita también puede tener una <ProductLink href="/gestion/reglas-creditos">regla por prestador</ProductLink>.</p>
      </fieldset>
      <fieldset className="admin-settings-group" disabled={busy || !!publication || !!retry}>
        <legend>Hitos con bono</legend>
        <p className="admin-credit-note">Alcanzar un hito suma un premio adicional. También califica quien ya llegó al publicarlo.</p>
        {published.size > 0 && <p className="admin-credit-note">Para cambiar las visitas de un hito publicado, retiralo y agregá el nuevo. Los bonos anteriores quedan registrados.</p>}
        {rows.map((row, index) => <div className="admin-credit-row" key={row.key}>
          <div className="admin-field">
            <FieldLabel id={`${fieldsId}-visits-${row.key}`} label={`Visitas del hito ${index + 1}`} help="Es la cantidad de visitas válidas que habilita el bono. Debe quedar dentro de la meta." />
            <input id={`${fieldsId}-visits-${row.key}`} aria-describedby={`${fieldsId}-visits-${row.key}-help`} required type="number" step={1} min={1} max={maxTarget} value={row.visits}
              readOnly={row.published && published.has(Number(row.visits))}
              onChange={event => {
                setRows(current => current.map(item => item.key === row.key ? { ...item, visits: event.target.value } : item))
                draftChanged()
              }} />
          </div>
          <div className="admin-field">
            <FieldLabel id={`${fieldsId}-credits-${row.key}`} label={`Créditos extra del hito ${index + 1}`} help="Es el bono que se suma al alcanzar el hito. Si cambiás el importe, se aplica a futuras acreditaciones de ese bono." />
            <input id={`${fieldsId}-credits-${row.key}`} aria-describedby={`${fieldsId}-credits-${row.key}-help`} required type="number" step={1} min={1} max={maxReward} value={row.credits}
              onChange={event => {
                setRows(current => current.map(item => item.key === row.key ? { ...item, credits: event.target.value } : item))
                draftChanged()
              }} />
          </div>
          <button type="button" className="button button-ghost" aria-label={`Retirar hito ${index + 1}`}
            onClick={() => { setRows(current => current.filter(item => item.key !== row.key)); draftChanged() }}>
            Retirar
          </button>
        </div>)}
        <button type="button" className="button button-ghost" onClick={() => {
          const key = rowSequence.current++
          setRows(current => [...current, { key, visits: '', credits: '' }])
          draftChanged()
        }}>Agregar hito</button>
      </fieldset>
      <div className="admin-settings-save">
        {error && <p className="admin-field-error" role="alert">{error}</p>}
        <p className="admin-settings-state" role="status">{busy ? 'Consultando el servidor…' : notice || (dirty ? 'Hay cambios por publicar.' : 'Configuración al día.')}</p>
        <div className="admin-actions">
          <button type="submit" className={`button ${review ? 'button-ghost' : 'button-orange'}`} disabled={busy || !!publication || !!retry || outdated || !dirty}>Revisar publicación</button>
          <button type="button" className="button button-ghost" disabled={busy || !!publication || !!retry} onClick={loadCurrent}>Cargar versión vigente</button>
        </div>
      </div>
      {compare && <details open className="admin-credit-comparison">
        <summary>Comparar con la configuración vigente</summary>
        <p>Meta de {numberLabel(policy.target_visits)} visitas y {numberLabel(policy.base_reward)} créditos base.</p>
        {policy.milestones?.length ? <ul>{policy.milestones.map(item => <li key={item.visits}>
          {numberLabel(item.visits)} visitas · {numberLabel(item.credits)} créditos extra
        </li>)}</ul> : <p>La configuración vigente no tiene bonos.</p>}
        <button type="button" disabled={busy || !!publication || !!retry} className="button button-ghost" onClick={() => {
          updateForm(policy)
          draftChanged()
        }}>Usar estos valores en el formulario</button>
      </details>}
      {review && <section className="admin-credit-review" aria-labelledby={`${fieldsId}-review`}>
        <h3 id={`${fieldsId}-review`} tabIndex={-1} ref={summary}>Vista previa</h3>
        <p>La barra empieza en 0 y termina en {numberLabel(review.body.target_visits)} visitas.</p>
        <div className="admin-credit-scale" aria-hidden="true">
          {review.body.milestones.map(item => <span key={item.visits}
            style={{ insetInlineStart: `${item.visits / review.body.target_visits * 100}%` }} />)}
        </div>
        {review.body.milestones.length > 0 && <ol className="admin-credit-track" aria-label="Hitos que verá el turista">
          {review.body.milestones.map(item => <li key={item.visits}>
            <span>{numberLabel(item.visits)} {item.visits === 1 ? 'visita' : 'visitas'}</span>
            <b>+{numberLabel(item.credits)} créditos</b>
          </li>)}
        </ol>}
        {retiring.length > 0 && <p>Hitos que se retiran. {retiring.map(visits => `${numberLabel(visits)} ${visits === 1 ? 'visita' : 'visitas'}`).join(', ')}.</p>}
        <p>Impacto estimado al publicar. {numberLabel(review.estimate.customers)} clientes ya califican para {numberLabel(review.estimate.credits)} créditos en total.</p>
        <button type="button" className="button button-orange" disabled={busy} onClick={publish}>
          {publication && !busy ? 'Reintentar publicación' : 'Publicar configuración'}
        </button>
      </section>}
    </form>
    {!outdated && (job || retry) && <section className="admin-credit-job" aria-labelledby={`${fieldsId}-job`}>
      <h3 id={`${fieldsId}-job`}>Acreditación de bonos</h3>
      {job && <p role="status">
        {job.status === 'pending' ? 'En curso' : job.status === 'completed' ? 'Completada' : 'Interrumpida'} · {numberLabel(job.processed)} clientes revisados · {numberLabel(job.grants)} bonos · {numberLabel(job.credits)} créditos
      </p>}
      {(job?.status === 'failed' || retry) && <button type="button" className="button button-dark"
        disabled={busy || !!publication} onClick={retryJob}>Reanudar acreditación</button>}
    </section>}
  </section>
}
