import { useCallback, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ApiError, currentSessionVersion } from '../api'
import { messageOf } from '../shared'
import { adminApi, makeCommand, sendCommand } from './api'
import type { PendingCommand } from './api'
import { formatValue } from './formatValue'
import { useAdminLoad, useDirtyGuard } from './hooks'
import type { Page } from './types'
import { LoadState, Status } from './UI'
import { formErrors } from './validation'

type Benefit = { id: string; title: string; provider_name: string }
type Selection = Benefit & { eligible: boolean }
type DraftSelection = Benefit & { eligible: boolean | null }
type Proposals = { version: string; selections: Selection[] }
type SearchResult = Benefit & { status: string }
type SaveState = { kind: 'ready' } | { kind: 'uncertain'; command: PendingCommand } | { kind: 'stale' } | { kind: 'refresh' }
type Feedback = { text: string; error?: boolean }

const limit = 3
const proposalsPath = 'home-proposals/'
const loadProposals = (signal: AbortSignal) => adminApi<Proposals>(proposalsPath, { signal })

export function HomeProposalsPage() {
  const { data, loading, error, reload } = useAdminLoad(loadProposals)
  return <>
    <p>Elegí hasta tres beneficios para «Propuestas para descubrir». Esta selección no cambia el carrusel de destacados.</p>
    <LoadState loading={loading} error={error} retry={reload} />
    {data && <ProposalsEditor initial={data} />}
  </>
}

function ProposalsEditor({ initial }: { initial: Proposals }) {
  const [baseline, setBaseline] = useState(initial)
  const [selections, setSelections] = useState<DraftSelection[]>(initial.selections)
  const [state, setState] = useState<SaveState>({ kind: 'ready' })
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const [busy, setBusy] = useState(false)
  const [query, setQuery] = useState({ term: '', page: 1 })
  const inFlight = useRef(false)
  const session = useRef(currentSessionVersion())
  const dirty = selections.length !== baseline.selections.length
    || selections.some((item, index) => item.id !== baseline.selections[index]?.id)
  const locked = busy || state.kind !== 'ready'

  useDirtyGuard(dirty || busy || state.kind === 'uncertain' || state.kind === 'refresh')

  function move(index: number, delta: -1 | 1) {
    const target = index + delta
    if (locked || target < 0 || target >= selections.length) return
    const next = [...selections]
    next[target] = selections[index]
    next[index] = selections[target]
    setSelections(next)
    setFeedback(null)
  }

  function remove(id: string) {
    if (locked) return
    setSelections(items => items.filter(item => item.id !== id))
    setFeedback(null)
  }

  function add(benefit: Benefit) {
    if (locked || selections.length >= limit || selections.some(item => item.id === benefit.id)) return
    setSelections(items => [...items, baseline.selections.find(item => item.id === benefit.id) ?? { ...benefit, eligible: null }])
    setFeedback(null)
  }

  function apply(next: Proposals) {
    setBaseline(next)
    setSelections(next.selections)
    setState({ kind: 'ready' })
  }

  async function refreshCurrent(afterRetry: boolean) {
    try {
      const next = await adminApi<Proposals>(proposalsPath)
      if (session.current !== currentSessionVersion()) return
      apply(next)
      if (afterRetry) setFeedback({ text: 'Se confirmó el guardado. Estás viendo la selección actual.' })
    } catch (cause) {
      if (session.current === currentSessionVersion()) {
        setFeedback({ text: `No se pudo cargar la selección: ${messageOf(cause)}`, error: true })
      }
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (inFlight.current || !dirty || state.kind === 'stale' || state.kind === 'refresh'
      || session.current !== currentSessionVersion()) return
    const command = state.kind === 'uncertain' ? state.command : makeCommand(proposalsPath, {
      version: baseline.version, benefit_ids: selections.map(item => item.id),
    })
    inFlight.current = true
    setBusy(true)
    setFeedback(null)
    try {
      const next = await sendCommand<Proposals>(command)
      if (session.current !== currentSessionVersion()) return
      if (state.kind === 'uncertain') {
        // A replay confirms the write but may return a superseded selection.
        setState({ kind: 'refresh' })
        await refreshCurrent(true)
      } else {
        apply(next)
        setFeedback({ text: 'Selección guardada.' })
      }
    } catch (cause) {
      if (session.current !== currentSessionVersion()) return
      if (cause instanceof ApiError && cause.status === 409) {
        setState({ kind: 'stale' })
        setFeedback({ text: 'La selección cambió. Cargá la versión actual antes de volver a editar.', error: true })
      } else if (cause instanceof ApiError && cause.status === 400) {
        const errors = formErrors(cause, ['benefit_ids'])
        setState({ kind: 'ready' })
        setFeedback({ text: [...errors.global, ...(errors.fields.benefit_ids ?? [])].join(' '), error: true })
      } else {
        setState({ kind: 'uncertain', command })
        setFeedback({ text: 'No pudimos confirmar el guardado. Reintentá para enviar la misma selección sin duplicar la operación.', error: true })
      }
    } finally {
      inFlight.current = false
      if (session.current === currentSessionVersion()) setBusy(false)
    }
  }

  async function loadCurrent() {
    if (inFlight.current || (state.kind !== 'stale' && state.kind !== 'refresh')
      || session.current !== currentSessionVersion()) return
    if (state.kind === 'stale' && !window.confirm('Se descartarán tus cambios sin guardar. ¿Querés cargar la versión actual?')) return
    inFlight.current = true
    setBusy(true)
    setFeedback(null)
    try {
      await refreshCurrent(state.kind === 'refresh')
    } finally {
      inFlight.current = false
      if (session.current === currentSessionVersion()) setBusy(false)
    }
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const term = String(new FormData(event.currentTarget).get('search') ?? '').trim()
    setQuery({ term, page: 1 })
  }

  return <>
    <section className="admin-panel admin-home-proposals" aria-labelledby="home-proposals-selection">
      <h2 id="home-proposals-selection">Selección editorial</h2>
      <p>El inicio se completa automáticamente con beneficios del catálogo público si faltan propuestas o alguna no está disponible. Si el catálogo está deshabilitado, no se muestra esta sección en el inicio.</p>
      <p className="admin-muted" aria-live="polite">{selections.length} de {limit} seleccionados</p>
      {selections.length === 0 ? <p>No hay propuestas seleccionadas.</p> : <ol className="admin-home-proposals-list">
        {selections.map((item, index) => <li key={item.id}>
          <div>
            <strong>{item.title}</strong>
            <p>{item.provider_name}</p>
            <small>{item.eligible === null ? 'Disponibilidad al guardar' : item.eligible ? 'Disponible con el catálogo habilitado' : 'No disponible ahora'}</small>
          </div>
          <div className="admin-actions">
            <button className="button button-ghost" type="button" disabled={locked || index === 0} aria-label={`Subir ${item.title}`} onClick={() => move(index, -1)}>Subir</button>
            <button className="button button-ghost" type="button" disabled={locked || index === selections.length - 1} aria-label={`Bajar ${item.title}`} onClick={() => move(index, 1)}>Bajar</button>
            <button className="button button-ghost" type="button" disabled={locked} aria-label={`Quitar ${item.title}`} onClick={() => remove(item.id)}>Quitar</button>
          </div>
        </li>)}
      </ol>}
      {state.kind === 'refresh' && <Status>Se confirmó el guardado. Falta cargar la selección actual.</Status>}
      {feedback && <Status error={feedback.error}>{feedback.text}</Status>}
      <form className="admin-actions" onSubmit={save}>
        {state.kind === 'stale' || state.kind === 'refresh'
          ? <button className="button button-dark" type="button" disabled={busy} onClick={() => void loadCurrent()}>
            {busy ? 'Cargando versión…' : state.kind === 'refresh' ? 'Reintentar actualización' : 'Cargar versión actual'}
          </button>
          : <button className="button button-orange" type="submit" disabled={!dirty || busy}>{busy ? 'Guardando…' : state.kind === 'uncertain' ? 'Reintentar guardado' : 'Guardar selección'}</button>}
      </form>
    </section>

    <section aria-labelledby="home-proposals-catalog">
      <h2 id="home-proposals-catalog">Catálogo de beneficios</h2>
      {selections.length === limit && <p>Quitá una propuesta de la selección para agregar otra.</p>}
      <form className="admin-filters" role="search" onSubmit={search}>
        <label>Buscar beneficios<input name="search" type="search" maxLength={160} placeholder="Beneficio o prestador" /></label>
        <button className="button button-dark" type="submit">Buscar</button>
      </form>
      <BenefitSearch key={JSON.stringify(query)} {...query} selections={selections} locked={locked} add={add}
        goToPage={page => setQuery(current => ({ ...current, page }))} />
    </section>
  </>
}

function BenefitSearch({ term, page, selections, locked, add, goToPage }: {
  term: string
  page: number
  selections: DraftSelection[]
  locked: boolean
  add: (item: Benefit) => void
  goToPage: (page: number) => void
}) {
  const load = useCallback((signal: AbortSignal) => {
    const params = new URLSearchParams({ search: term, page: String(page) })
    return adminApi<Page<SearchResult>>(`benefits/?${params}`, { signal })
  }, [term, page])
  const { data, loading, error, reload } = useAdminLoad(load)

  return <>
    <LoadState loading={loading} error={error} retry={reload} />
    {data && <>
      {data.results.length === 0 ? <p>{term ? 'No hay beneficios que coincidan con la búsqueda.' : 'No hay beneficios en el catálogo administrativo.'}</p> : <div className="admin-table-scroll">
        <table className="admin-table">
          <thead><tr><th scope="col">Beneficio</th><th scope="col">Prestador</th><th scope="col">Estado</th><th scope="col">Selección</th></tr></thead>
          <tbody>{data.results.map(item => {
            const selected = selections.some(row => row.id === item.id)
            return <tr key={item.id}>
              <td data-label="Beneficio">{item.title}</td>
              <td data-label="Prestador">{item.provider_name}</td>
              <td data-label="Estado">{formatValue(item.status)}</td>
              <td data-label="Selección">
                <button className={`button ${selected ? 'button-ghost' : 'button-dark'}`} type="button"
                  disabled={locked || selected || selections.length >= limit}
                  aria-label={`Agregar ${item.title}`} onClick={() => add(item)}>{selected ? 'Agregado' : 'Agregar'}</button>
              </td>
            </tr>
          })}</tbody>
        </table>
      </div>}
      {(data.previous || data.next) && <nav className="admin-pagination" aria-label="Páginas de beneficios">
        <button type="button" disabled={!data.previous} onClick={() => goToPage(page - 1)}>Anterior</button>
        <span>Página {page}</span>
        <button type="button" disabled={!data.next} onClick={() => goToPage(page + 1)}>Siguiente</button>
      </nav>}
    </>}
  </>
}
