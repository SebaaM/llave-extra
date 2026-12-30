import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ProductLink } from '../navigation'
import { PrivateQr, RecordActions } from './Actions'
import { adminApi } from './api'
import { clientIsActive, onboardingLink, personName } from './directory'
import type { DirectoryResource } from './directory'
import { DirectoryState, ProviderLocationState } from './DirectoryTable'
import { formatValue } from './formatValue'
import { useAdminLoad } from './hooks'
import type { Row } from './types'
import { DetailFields, Status } from './UI'

type Props = {
  kind: DirectoryResource
  id: string
  data: Row
  search: string
  editor: ReactNode
  media: ReactNode
  editing: boolean
  refreshing: boolean
  refreshError: string
  onEdit: () => void
  onRefresh: () => void
  onAction: () => Promise<void>
}

const sectionIds = new Set(['asignaciones', 'carpeta', 'qr-vigente', 'visitas-colaborador'])

export function DirectoryDetail({ kind, id, data, search, editor, media, editing, refreshing, refreshError, onEdit, onRefresh, onAction }: Props) {
  const user = kind === 'users'
  const provider = kind === 'providers'
  const collaborator = kind === 'collaborators'
  const record = useRef<HTMLHeadingElement>(null)
  const editorPanel = useRef<HTMLDivElement>(null)
  const edit = useRef<HTMLButtonElement>(null)
  const wasEditing = useRef(false)
  const fullName = user ? personName(data) : ''
  const title = user ? fullName || data.email : provider ? data.name : data.user_email
  const assigned = Array.isArray(data.user_ids) ? data.user_ids : null
  const benefits = Array.isArray(data.benefit_ids) ? data.benefit_ids.length : null
  const editable = !user || data.role !== 'ADMIN'

  useEffect(() => {
    const targetId = window.location.hash.slice(1)
    const target = (sectionIds.has(targetId) ? document.getElementById(targetId) : null) ?? record.current
    target?.focus({ preventScroll: true })
    target?.scrollIntoView?.({ block: target === record.current ? 'nearest' : 'start' })
  }, [])

  useEffect(() => {
    if (editing) {
      editorPanel.current?.focus({ preventScroll: true })
      editorPanel.current?.scrollIntoView?.({ block: 'nearest' })
    } else if (wasEditing.current) edit.current?.focus()
    wasEditing.current = editing
  }, [editing])

  return <>
    <section className="admin-panel admin-directory-overview" aria-labelledby="directory-record-title">
      {provider && <ProductLink href={`/gestion/planes-de-adhesion/${id}`}>Gestionar adhesión</ProductLink>}
      <div className="admin-directory-heading">
        <div>
          {user ? <DirectoryState value={data.is_active} positive="Cuenta activa" neutral="Cuenta inactiva" /> : provider
            ? <DirectoryState value={typeof data.status === 'string' ? data.status === 'PUBLISHED' : null} positive="Publicado" neutral="Borrador" />
            : <DirectoryState value={data.enabled} positive="Carpeta habilitada" neutral="Carpeta deshabilitada" />}
          <h2 id="directory-record-title" tabIndex={-1} ref={record}>{formatValue(title)}</h2>
          {fullName && <p>{formatValue(data.email)}</p>}
          <small className="admin-directory-id">ID {data.id}</small>
        </div>
        <div className="admin-actions">
          {user && clientIsActive(data) && !editing && <ProductLink className="button button-orange" href={onboardingLink(data.id, search)}>Incorporar cliente a la red</ProductLink>}
          {!editing && provider && <a className="button button-orange" href="#asignaciones">Gestionar acceso</a>}
          {!editing && collaborator && <a className="button button-orange" href="#carpeta">Gestionar carpeta</a>}
          {editable && <button ref={edit} type="button" className="button button-ghost" disabled={refreshing} aria-expanded={editing} aria-controls={editing ? 'directory-edit' : undefined} onClick={onEdit}>{editing ? 'Cerrar edición' : 'Editar'}</button>}
          <button type="button" className="button button-ghost" disabled={editing || refreshing} onClick={onRefresh}>{refreshing ? 'Actualizando ficha…' : 'Actualizar ficha'}</button>
        </div>
      </div>
      <dl className="admin-directory-summary">
        {user && <><div><dt>Rol</dt><dd>{formatValue(data.role)}</dd></div><div><dt>Email</dt><dd><DirectoryState value={data.email_verified} positive="Verificado" neutral="Pendiente de verificación" inactive="attention" /></dd></div></>}
        {provider && <>
          <div><dt>Categoría</dt><dd>{formatValue(data.category)}</dd></div>
          <div><dt>Ubicación en el mapa</dt><dd><ProviderLocationState pending={data.location_pending} /></dd></div>
          <div><dt>Usuarios asignados</dt><dd>{formatValue(assigned?.length)}</dd></div>
        </>}
        {collaborator && <><div><dt>Título de la red</dt><dd>{formatValue(data.network_title)}</dd></div><div><dt>Beneficios seleccionados</dt><dd>{formatValue(benefits)}</dd></div></>}
      </dl>
      {!user && <nav className="admin-related-links admin-directory-index" aria-label="Partes de la ficha">
        {provider && <ProductLink href={`/gestion/beneficios?provider=${encodeURIComponent(id)}`}>Ver beneficios del negocio</ProductLink>}
        {collaborator && <a href="#visitas-colaborador">Ingresos y visitas</a>}
        <a href="#qr-vigente">QR vigente</a>
      </nav>}
    </section>
    {refreshError && <><Status error>{refreshError}</Status><button className="button button-ghost" disabled={refreshing || editing} onClick={onRefresh}>Reintentar actualización de ficha</button></>}
    {editing && <div id="directory-edit" tabIndex={-1} aria-label="Formulario de edición" ref={editorPanel}>{editor}</div>}
    {user && editable && <section className="admin-panel" aria-labelledby="directory-invitation"><h2 id="directory-invitation">Invitación de acceso</h2><RecordActions resource={kind} data={data} separateSensitive onSuccess={onAction} /></section>}
    {provider && <section id="asignaciones" className="admin-panel admin-directory-action-panel" tabIndex={-1} aria-labelledby="directory-access-title">
      <h2 id="directory-access-title">Acceso al negocio</h2>
      {assigned && (assigned.length ? <ul className="admin-directory-accounts">{assigned.map(userId => <li key={String(userId)}><ProductLink href={`/gestion/usuarios/${encodeURIComponent(String(userId))}`}>Usuario {String(userId)}</ProductLink></li>)}</ul> : <p>Este negocio todavía no tiene usuarios asignados.</p>)}
      <RecordActions resource={kind} data={data} separateSensitive onSuccess={onAction} />
    </section>}
    {collaborator && String(data.id) === id && <>
      <section id="carpeta" className="admin-panel admin-directory-action-panel" tabIndex={-1} aria-labelledby="directory-folder-title">
        <h2 id="directory-folder-title">Carpeta de beneficios</h2>
        <CollaboratorSelection key={String(data.version ?? '')} id={id} />
        <RecordActions resource={kind} data={data} separateSensitive onSuccess={onAction} />
      </section>
      <CollaboratorSummary key={String(data.version ?? '')} id={id} />
    </>}
    {kind !== 'users' && <PrivateQr key={`${data.id}:${data.version}`} resource={kind} id={data.id} />}
    {!user && <section className="admin-panel admin-directory-information" aria-labelledby="directory-information-title">
      <h2 id="directory-information-title">{provider ? 'Datos del negocio' : 'Presentación de la red'}</h2>
      {typeof data.description === 'string' && data.description && <p>{data.description}</p>}
      <DetailFields data={data} names={provider ? ['address', 'latitude', 'longitude', 'hours', 'contact', 'contact_whatsapp', 'contact_email', 'map_url', 'website', 'provenance', 'demo'] : ['network_layout', 'network_theme', 'network_background', 'network_page_size', 'network_interval_seconds']} />
      {media}
    </section>}
  </>
}

function CollaboratorSelection({ id }: { id: string }) {
  const [requested, setRequested] = useState(window.location.hash === '#carpeta')
  const load = useCallback(async (signal: AbortSignal) => {
    if (!requested) return null
    const result = await adminApi<{ recommendations: Row[] }>(`collaborators/${encodeURIComponent(id)}/recommendations/`, { signal })
    if (!Array.isArray(result.recommendations)) throw new Error('No se pudo consultar la selección.')
    return result.recommendations
  }, [id, requested])
  const { data, loading, error, reload } = useAdminLoad(load)
  return <div className="admin-directory-selection">
    <p>La carpeta incluye los beneficios que eligió el colaborador o que se agregaron desde Administración.</p>
    <button className="button button-ghost" type="button" disabled={requested && loading} onClick={() => { if (requested) reload(); else setRequested(true) }}>{data ? 'Actualizar selección' : 'Consultar selección actual'}</button>
    {requested && loading && <p role="status">Cargando selección…</p>}
    {error && <Status error>{error}</Status>}
    {data && (data.length ? <ul className="admin-directory-selection-list">{data.map(item => {
      const benefit = item.benefit && typeof item.benefit === 'object' ? item.benefit as Row : null
      const id = String(item.benefit_id)
      return <li key={id}><ProductLink href={`/gestion/beneficios/${encodeURIComponent(id)}`}>{formatValue(benefit?.title ?? id)}</ProductLink><DirectoryState value={item.available} positive="Disponible" neutral="No disponible" /></li>
    })}</ul> : <p role="status">No hay beneficios seleccionados.</p>)}
  </div>
}

type Summary = { collaborator_id: string; linked_clients: number; valid_attributed_consumptions: number }
function CollaboratorSummary({ id }: { id: string }) {
  const load = useCallback(async (signal: AbortSignal) => {
    const result = await adminApi<Summary>(`collaborators/${encodeURIComponent(id)}/summary/`, { signal })
    if (result.collaborator_id !== id) throw new Error('El resumen no corresponde a esta ficha.')
    return result
  }, [id])
  const { data, loading, error, reload } = useAdminLoad(load)
  return <section id="visitas-colaborador" className="admin-panel" tabIndex={-1} aria-label="Ingresos y visitas">
    <div className="admin-directory-heading"><h2>Ingresos y visitas</h2><ProductLink href={`/gestion/analitica/visitas?collaborator_id=${encodeURIComponent(id)}`}>Ver informe de este colaborador</ProductLink></div>
    <p>Clientes vinculados históricamente y visitas válidas atribuidas a este colaborador. La vinculación y las visitas se contabilizan por separado.</p>
    {loading ? <p role="status">Cargando resumen…</p> : error ? <><Status error>{error}</Status><button className="button button-ghost" onClick={reload}>Reintentar resumen</button></> : data && <dl className="admin-directory-summary"><div><dt>Clientes que ingresaron por QR</dt><dd>{data.linked_clients}</dd></div><div><dt>Visitas válidas atribuidas</dt><dd>{data.valid_attributed_consumptions}</dd></div></dl>}
  </section>
}
