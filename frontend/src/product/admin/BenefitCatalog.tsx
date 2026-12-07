import { useCallback } from 'react'
import type { FormEvent } from 'react'
import { ApiError } from '../api'
import { navigate } from '../navigate'
import { ProductLink } from '../navigation'
import { collection } from './api'
import { benefitPath, benefitsPath, featuredPath, proposalsPath } from './benefitRoutes'
import { BenefitTable } from './BenefitTable'
import { useAdminLoad, useListReturnFocus } from './hooks'
import { LoadState } from './UI'

const views = [
  ['', '', 'Todos'],
  ['current', 'true', 'Vigentes del catálogo'],
  ['status', 'DRAFT', 'Borradores'],
  ['featured', 'true', 'Elegidos para el carrusel'],
] as const
const viewFields = ['current', 'status', 'featured']
const route = (params: URLSearchParams) => `${benefitsPath}${params.size ? `?${params}` : ''}`

export function BenefitCatalog({ search }: { search: string }) {
  const params = new URLSearchParams(search)
  const pageValue = Number(params.get('page'))
  const page = Number.isSafeInteger(pageValue) && pageValue > 0 ? pageValue : 1
  const more = params.has('provider') || params.get('featured') === 'false' || viewFields.filter(key => params.has(key)).length > 1
  const filtered = [...params].some(([key, value]) => key !== 'page' && value)
  const load = useCallback(async (signal: AbortSignal) => {
    const query = new URLSearchParams(search)
    query.set('page', String(page))
    try { return await collection('benefits', query.toString(), signal) }
    catch (cause) {
      if (page === 1 || !(cause instanceof ApiError) || cause.status !== 404) throw cause
      query.delete('page')
      const first = await collection('benefits', query.toString(), signal)
      if (!signal.aborted) navigate(`${route(query)}${window.location.hash.startsWith('#registro-') ? window.location.hash : ''}`)
      return first
    }
  }, [search, page])
  const { data, loading, error, reload } = useAdminLoad(load)
  useListReturnFocus(Boolean(data), search)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const next = new URLSearchParams(search)
    for (const [name, raw] of new FormData(event.currentTarget)) {
      const value = String(raw).trim()
      if (value) next.set(name, value); else next.delete(name)
    }
    next.delete('page')
    navigate(route(next))
  }

  function goTo(target: number) {
    const next = new URLSearchParams(search)
    next.set('page', String(target))
    navigate(route(next))
  }

  return <>
    <div className="admin-list-tools"><div className="admin-related-links"><ProductLink href={featuredPath}>Gestionar destacados</ProductLink><ProductLink href={proposalsPath}>Editar propuestas del inicio</ProductLink></div><ProductLink className="button button-orange" href={`${benefitsPath}/nuevo${search}`}>Nuevo beneficio</ProductLink></div>
    <nav className="admin-quick-views" aria-label="Vistas rápidas de beneficios">
      {views.map(([key, value, label]) => {
        const next = new URLSearchParams(search)
        for (const name of viewFields) next.delete(name)
        next.delete('page')
        if (key) next.set(key, value)
        const active = viewFields.every(name => params.get(name) === (key === name ? value : null))
        return <ProductLink key={label} href={route(next)} aria-current={active ? 'page' : undefined}>{label}</ProductLink>
      })}
    </nav>
    <form key={search} className="admin-filters admin-order-filters admin-benefit-filters" aria-label="Filtrar beneficios" onSubmit={submit}>
      <label>Buscar<input name="search" type="search" maxLength={160} defaultValue={params.get('search') ?? ''} placeholder="Beneficio o prestador" /></label>
      <label>Publicación<select name="status" defaultValue={params.get('status') ?? ''}><option value="">Todas</option><option value="PUBLISHED">Publicado</option><option value="DRAFT">Borrador</option></select></label>
      <details className="admin-order-extra-filters" open={more || undefined}>
        <summary>Más filtros</summary>
        <div>
          <label>ID del prestador<input name="provider" defaultValue={params.get('provider') ?? ''} /></label>
          <label>Vigencia<select name="current" defaultValue={params.get('current') ?? ''}><option value="">Todas</option><option value="true">Vigentes del catálogo</option></select></label>
          <label>Carrusel<select name="featured" defaultValue={params.get('featured') ?? ''}><option value="">Todos</option><option value="true">Seleccionados</option><option value="false">Sin seleccionar</option></select></label>
        </div>
      </details>
      <div className="admin-filter-actions"><button className="button button-dark" type="submit">Aplicar filtros</button>{filtered && <ProductLink className="button button-ghost" href={benefitsPath}>Limpiar filtros</ProductLink>}</div>
    </form>
    <LoadState loading={loading} error={error} retry={reload} />
    {data && <>
      <p className="admin-result-count" role="status">{data.count.toLocaleString('es-AR')} {data.count === 1 ? 'beneficio' : 'beneficios'}</p>
      {data.results.length ? <BenefitTable label="Beneficios" rows={data.results} showFeatured href={row => benefitPath(row.id, search)} action={row => <ProductLink href={`${benefitPath(row.id, search)}#editar`} aria-label={`Editar ${String(row.title)}`}>Editar beneficio</ProductLink>} /> : <section className="admin-panel"><h2>{filtered ? 'Sin resultados' : 'Todavía no hay beneficios'}</h2>{filtered ? <ProductLink href={benefitsPath}>Limpiar filtros</ProductLink> : <ProductLink href={`${benefitsPath}/nuevo`}>Nuevo beneficio</ProductLink>}</section>}
      {(data.next || data.previous) && <nav className="admin-pagination" aria-label="Páginas de beneficios"><button disabled={!data.previous} onClick={() => goTo(page - 1)}>← Anterior</button><span>Página {page}</span><button disabled={!data.next} onClick={() => goTo(page + 1)}>Siguiente →</button></nav>}
    </>}
  </>
}
