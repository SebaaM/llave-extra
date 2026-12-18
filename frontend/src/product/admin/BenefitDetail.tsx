import { useCallback, useEffect, useRef, useState } from 'react'
import { BenefitCommissionRate } from '../workspace/BenefitCommissionRate'
import type { ReactNode } from 'react'
import { ProductLink } from '../navigation'
import { featuredPath, proposalsPath } from './benefitRoutes'
import { BenefitDates, BenefitPublication } from './BenefitTable'
import { formatValue } from './formatValue'
import type { Row } from './types'
import { Status } from './UI'

export function BenefitDetail({ row, editing, refreshing, refreshError, editor, media, onEdit, onRefresh }: {
  row: Row; editing: boolean; refreshing: boolean; refreshError: string; editor: ReactNode; media: ReactNode; onEdit: () => void; onRefresh: () => void
}) {
  const [showPolicy, setShowPolicy] = useState(false)
  const denyPolicy = useCallback(() => setShowPolicy(false), [])
  const title = useRef<HTMLHeadingElement>(null)
  const form = useRef<HTMLDivElement>(null)
  const editButton = useRef<HTMLButtonElement>(null)
  const wasEditing = useRef(editing)

  useEffect(() => {
    if (editing) {
      form.current?.focus({ preventScroll: true })
      form.current?.scrollIntoView?.({ block: 'nearest' })
    } else if (wasEditing.current) editButton.current?.focus()
    else {
      title.current?.focus({ preventScroll: true })
      title.current?.scrollIntoView?.({ block: 'nearest' })
    }
    wasEditing.current = editing
  }, [editing])

  const term = typeof row.title === 'string' ? new URLSearchParams({ search: row.title }) : null
  const editorialQuery = term ? `?${term}` : ''
  return <>
    <section className="admin-panel admin-benefit-overview" aria-labelledby="benefit-record-title">
      <div className="admin-directory-heading">
        <div><BenefitPublication status={row.status} /><h2 id="benefit-record-title" tabIndex={-1} ref={title}>{formatValue(row.title)}</h2><p>{typeof row.provider === 'string' ? <ProductLink href={`/gestion/prestadores/${encodeURIComponent(row.provider)}`}>{formatValue(row.provider_name)}</ProductLink> : formatValue(row.provider_name)}</p><small className="admin-directory-id">ID {row.id}</small></div>
        <div className="admin-actions">
          <button ref={editButton} className="button button-orange" type="button" disabled={refreshing} aria-expanded={editing} aria-controls={editing ? 'benefit-edit' : undefined} onClick={onEdit}>{editing ? 'Cerrar edición' : 'Editar beneficio'}</button>
          <button className="button button-ghost" disabled={editing || refreshing} onClick={onRefresh}>{refreshing ? 'Actualizando ficha…' : 'Actualizar ficha'}</button>
        </div>
      </div>
      <dl className="admin-directory-summary">
        <div><dt>Fechas de vigencia</dt><dd><BenefitDates row={row} /></dd></div>
        <div><dt>Selección para el carrusel</dt><dd>{row.featured === true ? 'Seleccionado' : row.featured === false ? 'Sin seleccionar' : '—'}</dd></div>
      </dl>
      <div className="admin-related-links admin-directory-index"><ProductLink href={`${featuredPath}${editorialQuery}`}>Gestionar destacados</ProductLink><ProductLink href={`${proposalsPath}${editorialQuery}`}>Editar propuestas del inicio</ProductLink></div>
    </section>
    {refreshError && <><Status error>{refreshError}</Status><button className="button button-ghost" disabled={refreshing || editing} onClick={onRefresh}>Reintentar actualización de ficha</button></>}
    {editing && <div id="benefit-edit" tabIndex={-1} aria-label="Formulario de edición del beneficio" ref={form}>{editor}</div>}
    <section className="admin-panel">
      <h2>Política de comisión comercial</h2>
      <button className="button button-ghost" type="button" aria-expanded={showPolicy} onClick={() => setShowPolicy(value => !value)}>{showPolicy ? 'Cerrar configuración de comisión' : 'Configurar comisión comercial'}</button>
      {showPolicy && <BenefitCommissionRate key={String(row.id)} admin title={String(row.title)} path={`commission-rules/benefits/${encodeURIComponent(String(row.id))}/`} onDenied={denyPolicy} />}
    </section>
    <section className="admin-panel admin-benefit-copy" aria-labelledby="benefit-description-title">
      <h2 id="benefit-description-title">Descripción y condiciones</h2>
      {typeof row.description === 'string' && row.description && <p>{row.description}</p>}
      {typeof row.conditions === 'string' && row.conditions && <><h3>Condiciones</h3><p>{row.conditions}</p></>}
      {!row.description && !row.conditions && <p className="admin-muted">Todavía no hay una descripción ni condiciones cargadas.</p>}
      {row.demo === true && <p className="admin-muted">Beneficio de demostración</p>}
      {typeof row.provenance === 'string' && row.provenance && <p className="admin-muted">Procedencia de la ficha · {row.provenance}</p>}
      {media}
    </section>
  </>
}
