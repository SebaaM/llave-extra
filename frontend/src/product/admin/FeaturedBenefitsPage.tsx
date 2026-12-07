import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { currentSessionVersion } from '../api'
import { ProductLink } from '../navigation'
import { messageOf } from '../shared'
import { adminApi, collection } from './api'
import { benefitPath, benefitsPath, featuredPath, proposalsPath } from './benefitRoutes'
import { BenefitDates, BenefitPublication, BenefitTable } from './BenefitTable'
import { useAdminLoad, useListReturnFocus } from './hooks'
import type { Row } from './types'
import { LoadState, Status } from './UI'

const limit = 5

export function FeaturedBenefitsPage({ search }: { search: string }) {
  const query = new URLSearchParams(search)
  const requestedPage = Number(query.get('page'))
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1
  const term = query.get('search') ?? ''
  const load = useCallback(async (signal: AbortSignal) => {
    const listQuery = new URLSearchParams({ page: String(page), search: term })
    const [benefits, selected] = await Promise.all([
      collection('benefits', listQuery.toString(), signal),
      collection('benefits', 'featured=true&page_size=5', signal),
    ])
    return { benefits, selected }
  }, [page, term])
  const { data, loading, error, reload, setState } = useAdminLoad(load)
  const [pending, setPending] = useState(false)
  const [feedback, setFeedback] = useState<{ message: string; error?: boolean } | null>(null)
  const writing = useRef(false)
  const focusAfterChange = useRef<string | null>(null)
  useListReturnFocus(Boolean(data), search, 'featured-selected-')
  useEffect(() => {
    if ((!data && !error) || !focusAfterChange.current) return
    const button = document.getElementById(`featured-action-${focusAfterChange.current}`)
    const target = button instanceof HTMLButtonElement && !button.disabled ? button : document.getElementById('featured-selection') ?? document.getElementById('admin-list-title')
    focusAfterChange.current = null
    target?.focus()
  }, [data, error])

  function navigate(params: URLSearchParams) {
    window.dispatchEvent(new CustomEvent('llave:navigate', { detail: `${featuredPath}${params.size ? `?${params}` : ''}` }))
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const term = String(new FormData(event.currentTarget).get('search') ?? '').trim()
    navigate(new URLSearchParams(term ? { search: term } : {}))
  }

  async function changeSelection(row: Row, featured: boolean) {
    if (writing.current) return
    const session = currentSessionVersion()
    writing.current = true
    focusAfterChange.current = encodeURIComponent(String(row.id))
    setPending(true)
    setFeedback(null)
    try {
      await adminApi(`benefits/${encodeURIComponent(String(row.id))}/`, {
        method: 'PATCH',
        body: { featured, version: row.version },
      })
      if (session === currentSessionVersion()) setFeedback({ message: featured ? 'Beneficio agregado a los destacados.' : 'Quitaste el beneficio de los destacados.' })
    } catch (error) {
      if (session === currentSessionVersion()) setFeedback({ message: messageOf(error), error: true })
    } finally {
      writing.current = false
      if (session === currentSessionVersion()) {
        setState({ data: null, loading: true, error: '' })
        reload()
        setPending(false)
      }
    }
  }

  return <>
    <div className="admin-related-links"><ProductLink href={benefitsPath}>Gestionar beneficios</ProductLink><ProductLink href={proposalsPath}>Editar propuestas del inicio</ProductLink></div>
    {feedback && <Status error={feedback.error}>{feedback.message}</Status>}
    <LoadState loading={loading} error={error} retry={reload} />
    <div className="admin-editorial-layout">
    {data && <section className="admin-panel admin-featured-selection" aria-labelledby="featured-selection">
      <h2 id="featured-selection" tabIndex={-1}>{data.selected.count} de {limit} seleccionados</h2>
      <p className="admin-editorial-help">El carrusel muestra beneficios vigentes y publicados de prestadores publicados, con el catálogo público habilitado.</p>
      {data.selected.count === 0
        ? <p>Todavía no elegiste beneficios para el inicio.</p>
        : <ul>{data.selected.results.map(row => <li key={String(row.id)}>
          <div><ProductLink id={`featured-selected-${encodeURIComponent(String(row.id))}`} href={benefitPath(row.id, search, 'destacados')}>{String(row.title)}</ProductLink><span>{String(row.provider_name)}</span><BenefitPublication status={row.status} />{Boolean(row.valid_from || row.valid_until) && <BenefitDates row={row} />}</div>
          <button className="button button-ghost" type="button" disabled={pending}
            aria-label={`Quitar ${row.title} de destacados`} onClick={() => void changeSelection(row, false)}>Quitar</button>
        </li>)}</ul>}
    </section>}
    <section className="admin-editorial-catalog" aria-labelledby="featured-catalog">
      <h2 id="featured-catalog" tabIndex={-1}>Todos los beneficios</h2>
      {data && data.selected.count >= limit && <p className="admin-editorial-help">Quitá un beneficio de la selección para liberar un cupo.</p>}
      <form key={search} className="admin-filters admin-editorial-search" aria-label="Buscar beneficios para el carrusel" onSubmit={submit}>
        <label>Buscar<input name="search" type="search" defaultValue={term} maxLength={160} placeholder="Beneficio o prestador" /></label>
        <button className="button button-dark" type="submit">Buscar</button>
        {term && <ProductLink className="button button-ghost" href={featuredPath}>Limpiar búsqueda</ProductLink>}
      </form>
      {data && <>
        <p className="admin-result-count" role="status">{data.benefits.count.toLocaleString('es-AR')} {data.benefits.count === 1 ? 'beneficio' : 'beneficios'}</p>
        {data.benefits.results.length === 0 ? <p>{term ? 'No hay beneficios que coincidan con la búsqueda.' : 'Todavía no hay beneficios en el catálogo.'}</p>
          : <BenefitTable label="Beneficios para el carrusel" rows={data.benefits.results} href={row => benefitPath(row.id, search, 'destacados')} action={row => {
            const selected = data.selected.results.some(benefit => benefit.id === row.id)
            return <button id={`featured-action-${encodeURIComponent(String(row.id))}`} className={`button ${selected ? 'button-ghost' : 'button-dark'}`} type="button"
              disabled={pending || (!selected && data.selected.count >= limit)} aria-pressed={selected}
              aria-label={selected ? `Quitar destacado de ${row.title}` : `Destacar ${row.title}`}
              onClick={() => void changeSelection(row, !selected)}>{selected ? 'Quitar' : 'Destacar'}</button>
          }} />}
        {(data.benefits.previous || data.benefits.next) && <nav className="admin-pagination" aria-label="Páginas de beneficios">
          <button disabled={!data.benefits.previous} onClick={() => { query.set('page', String(page - 1)); navigate(query) }}>← Anterior</button>
          <span>Página {page}</span>
          <button disabled={!data.benefits.next} onClick={() => { query.set('page', String(page + 1)); navigate(query) }}>Siguiente →</button>
        </nav>}
      </>}
    </section>
    </div>
  </>
}
