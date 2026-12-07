import { useCallback, useEffect, useRef, useState } from 'react'
import { currentSessionVersion, privateImage } from '../api'
import { ProductLink } from '../navigation'
import { messageOf } from '../shared'
import { authorizedDownload, detail, permissionLost } from './api'
import { RecordActions } from './Actions'
import { benefitBack } from './benefitRoutes'
import { BenefitDetail } from './BenefitDetail'
import { CreditDetail } from './CreditDetail'
import { isCreditResource } from './creditOperations'
import { isDirectoryResource, onboardingPath, userListParams } from './directory'
import { DirectoryDetail } from './DirectoryDetail'
import { useAdminLoad } from './hooks'
import { InventoryDetail } from './InventoryDetail'
import { isOrderResource } from './orderOperations'
import { OrderOperationDetail } from './OrderOperationDetail'
import { RecordForm } from './RecordForm'
import { checkAdminNavigation } from './hooks'
import { isInventoryResource, routeFor } from './routes'
import type { Resource, Row } from './types'
import { BackLink, DetailFields, LoadState, Status } from './UI'

export function RecordDetail({ resource, id, search }: { resource: Resource; id: string; search: string }) {
  return <RecordDetailContent key={`${resource.key}:${id}:${currentSessionVersion()}`} resource={resource} id={id} search={search} />
}

function RecordDetailContent({ resource, id, search }: { resource: Resource; id: string; search: string }) {
  const [editing, setEditing] = useState(() => (resource.key === 'benefits' || resource.key === 'credit-rules') && window.location.hash === '#editar')
  const [removed, setRemoved] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [refreshError, setRefreshError] = useState('')
  const request = useRef(0)
  useEffect(() => () => { request.current += 1 }, [])
  useEffect(() => {
    if (removed && resource.key === 'credit-rules') document.getElementById('credit-rule-removed')?.focus()
  }, [removed, resource.key])
  const base = `/gestion/${routeFor(resource.key)}`
  const orderResource = isOrderResource(resource.key) ? resource.key : null
  const inventory = isInventoryResource(resource.key) ? resource.key : null
  const directory = isDirectoryResource(resource.key) ? resource.key : null
  const detailQuery = resource.key === 'wallets' ? `page=${Math.max(1, Number(new URLSearchParams(search).get('page')) || 1)}` : ''
  const backQuery = new URLSearchParams(search)
  if (resource.key === 'wallets') {
    backQuery.delete('page')
    if (backQuery.has('list_page')) backQuery.set('page', backQuery.get('list_page')!)
    backQuery.delete('list_page')
  }
  const load = useCallback((signal: AbortSignal) => detail(resource.key, id, signal, detailQuery), [resource.key, id, detailQuery])
  const { data, loading, error, reload, setState } = useAdminLoad(load)
  const refresh = async () => {
    const sequence = ++request.current
    const version = currentSessionVersion()
    const next = await detail(resource.key, id, new AbortController().signal, detailQuery)
    if (sequence !== request.current || version !== currentSessionVersion()) throw new DOMException('Ficha reemplazada', 'AbortError')
    setState({ data: next, loading: false, error: '' })
    return next
  }
  const manualRefresh = async () => {
    if (refreshing || editing) return
    const session = currentSessionVersion()
    setRefreshing(true); setRefreshError('')
    try { await refresh() }
    catch (cause) { if (session === currentSessionVersion() && !(cause instanceof DOMException && cause.name === 'AbortError')) setRefreshError(`No se pudo actualizar la ficha: ${messageOf(cause)}`) }
    finally { if (session === currentSessionVersion()) setRefreshing(false) }
  }
  const back = `${base}${backQuery.size ? `?${backQuery}` : ''}`
  const editor = editing && data && resource.fields ? <RecordForm key={`${resource.key}:${id}`} resource={resource} data={data} back={`${base}/${id}${search}`} onCancel={() => { if (checkAdminNavigation()) setEditing(false) }} onReload={refresh} onSaved={row => { setState({ data: row, loading: false, error: '' }); setEditing(false) }} /> : null
  const media = typeof data?.image_url === 'string' ? <PrivateMedia key={data.image_url} path={data.image_url} /> : null
  const toggleEdit = () => { if (!editing || checkAdminNavigation()) setEditing(value => !value) }
  if (resource.key === 'benefits') {
    const destination = benefitBack(id, search)
    return <>
      <BackLink href={destination.href}>{destination.label}</BackLink>
      <LoadState loading={loading} error={error} retry={reload} />
      {data && <BenefitDetail row={data} editor={editor} media={media} editing={editing} refreshing={refreshing} refreshError={refreshError} onEdit={toggleEdit} onRefresh={() => void manualRefresh()} />}
    </>
  }
  if (orderResource) return <>
    <BackLink href={`${back}#registro-${encodeURIComponent(id)}`}>Volver al listado de {resource.title.toLowerCase()}</BackLink>
    <LoadState loading={loading} error={error} retry={reload} />
    {data && <OrderOperationDetail resource={orderResource} data={data} refreshing={refreshing} refreshError={refreshError} onRefresh={() => void manualRefresh()} onSuccess={async () => { await refresh() }} />}
  </>
  if (inventory) return <>
    <BackLink href={`${back}#registro-${encodeURIComponent(id)}`}>Volver al listado de {resource.title.toLowerCase()}</BackLink>
    <LoadState loading={loading} error={error} retry={reload} />
    {data && <InventoryDetail kind={inventory} data={data} editor={editor} media={media} editing={editing} refreshing={refreshing} refreshError={refreshError} onEdit={toggleEdit} onRefresh={() => void manualRefresh()} onStockSaved={async () => { await refresh() }} />}
  </>
  if (directory) return <>
    <BackLink href={`${back}#registro-${encodeURIComponent(id)}`}>Volver al listado de {resource.title.toLowerCase()}</BackLink>
    <LoadState loading={loading} error={error} retry={reload} />
    {data && <DirectoryDetail kind={directory} id={id} data={data} search={search} editor={editor} media={media} editing={editing} refreshing={refreshing} refreshError={refreshError} onEdit={toggleEdit} onRefresh={() => void manualRefresh()} onAction={async () => { await refresh() }} />}
  </>
  if (isCreditResource(resource.key)) return <>
    <BackLink href={`${back}#registro-${encodeURIComponent(id)}`}>Volver al listado de {resource.title.toLowerCase()}</BackLink>
    {removed ? <section id="credit-rule-removed" tabIndex={-1} className="admin-panel" aria-label="Resultado de la eliminación"><Status>El registro fue eliminado.</Status><p>Las próximas visitas elegibles de este prestador usarán la regla general.</p></section> : <>
      <LoadState loading={loading} error={error} retry={reload} />
      {data && <CreditDetail kind={resource.key} data={data} base={base} search={search} editor={editor} editing={editing} refreshing={refreshing} refreshError={refreshError} onEdit={toggleEdit} onRefresh={() => void manualRefresh()} onAction={async result => { if (result?.removed === true) setRemoved(true); else await refresh() }} />}
    </>}
  </>
  return <>
    <BackLink href={back} />
    {removed ? <section className="admin-panel"><Status>El registro fue eliminado.</Status></section> : <>
    <LoadState loading={loading} error={error} retry={reload} />
    {data && <>
      <div className="admin-record-heading"><div><p className="eyebrow">FICHA DE {resource.singular.toUpperCase()}</p><h2>{String(data.name ?? data.title ?? data.email ?? data.user_email ?? data.customer_email ?? data.id)}</h2><span className="admin-id">ID {data.id}</span></div><div className="admin-actions"><button className="button button-ghost" disabled={editing || refreshing} onClick={() => void manualRefresh()}>{refreshing ? 'Actualizando ficha…' : 'Actualizar ficha'}</button>{resource.fields && <button className="button button-dark" disabled={refreshing} onClick={toggleEdit}>{editing ? 'Cerrar edición' : 'Editar'}</button>}</div></div>
      {refreshError && <><Status error>{refreshError}</Status><button className="button button-ghost" disabled={refreshing || editing} onClick={() => void manualRefresh()}>Reintentar actualización de ficha</button></>}
      {editor}
      <section className="admin-panel"><h2>Información</h2><DetailFields data={data} names={[...new Set([...resource.columns, ...(resource.detail ?? [])])].filter(name => name !== 'image_url' && name !== 'movements')} />{media}</section>
      <section className="admin-panel">
        <h2>Acciones</h2><p className="admin-muted">Cada operación comprueba el estado actual. Después de un cambio, la ficha se actualiza para la próxima acción.</p>
        <div className="admin-action-grid"><RecordActions resource={resource.key} data={data} onSuccess={async result => { if (result?.removed === true) setRemoved(true); else await refresh() }} /></div>
      </section>
    </>}</>}
  </>
}

function PrivateMedia({ path }: { path: string }) {
  const [url, setUrl] = useState<string | null>(null)
  const [error, setError] = useState('')
  const request = useRef(0)
  useEffect(() => () => { request.current += 1; if (url) URL.revokeObjectURL(url) }, [url])
  const load = async () => {
    const sequence = ++request.current
    const version = currentSessionVersion()
    try {
      const next = await privateImage(path)
      if (sequence !== request.current || version !== currentSessionVersion()) { if (next) URL.revokeObjectURL(next); return }
      setUrl(next)
    } catch (cause) { permissionLost(cause); if (sequence === request.current && version === currentSessionVersion()) setError(cause instanceof Error ? cause.message : 'No se pudo cargar la imagen.') }
  }
  return <div className="admin-media">{error && <Status error>{error}</Status>}{url && <img src={url} alt="Imagen del registro" />}<div className="admin-actions"><button className="button button-ghost" onClick={() => void load()}>Mostrar imagen</button><button className="button button-ghost" onClick={() => void authorizedDownload(path, 'imagen.png').catch(cause => setError(cause instanceof Error ? cause.message : 'No se pudo descargar.'))}>Descargar imagen</button></div></div>
}

export function NewRecord({ resource, search }: { resource: Resource; search: string }) {
  const base = `/gestion/${routeFor(resource.key)}`
  const [saved, setSaved] = useState<Row | null>(null)
  const clientId = resource.key === 'providers' ? new URLSearchParams(search).get('incorporar') : null
  const context = userListParams(search)
  if (clientId) { context.set('cliente', clientId); context.set('rol', 'prestador') }
  const back = clientId ? `${onboardingPath}?${context}` : `${base}${search}`
  if (resource.key === 'credit-rules') return <>
    <BackLink href={back}>Volver al listado de reglas de créditos</BackLink>
    {saved ? <section className="admin-panel"><Status>Se creó la regla por prestador.</Status><ProductLink className="button button-orange" href={`${base}/${saved.id}${search}`}>Ver regla</ProductLink></section>
      : <><p className="admin-muted">Definí cuántos créditos otorga la primera visita elegible a un prestador. Las acreditaciones anteriores conservan sus valores.</p><RecordForm resource={resource} data={null} back={back} onSaved={setSaved} /></>}
  </>
  return <><BackLink href={back}>{clientId ? 'Volver a incorporación' : 'Volver al listado'}</BackLink>{saved ? <section className="admin-panel"><Status>El registro fue creado.{resource.key === 'products' && ' Está en borrador y sin existencias.'}</Status><ProductLink className="button button-orange" href={clientId ? `${back}&negocio=${encodeURIComponent(String(saved.id))}` : `${base}/${saved.id}${search}${resource.key === 'products' ? '#stock' : ''}`}>{clientId ? 'Retomar incorporación' : resource.key === 'products' ? 'Abrir ficha y cargar existencias →' : 'Abrir ficha →'}</ProductLink></section> : <RecordForm resource={resource} data={null} back={back} onSaved={setSaved} />}</>
}
