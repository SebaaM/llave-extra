import { useEffect, useId, useState } from 'react'
import type { FormEvent } from 'react'
import { ApiError, currentSessionVersion, privateImage } from '../api'
import { ProviderLocation } from './ProviderLocation'
import { ProductLink } from '../navigation'
import { messageOf } from '../shared'
import { adminApi } from './api'
import { FieldLabel } from './FieldHelp'
import { isDirectoryResource } from './directory'
import { useDirtyGuard } from './hooks'
import { ReferencePicker } from './ReferencePicker'
import { isInventoryResource } from './routes'
import type { Field, Resource, Row } from './types'
import { Status } from './UI'
import { emptyErrors, fieldErrorProps, formErrors } from './validation'
import { ErrorSummary, FieldError } from './ValidationErrors'

function initial(fields: readonly Field[], data: Row | null) {
  return Object.fromEntries(fields.filter(field => field.kind !== 'file').map(field => [field.name, data?.[field.name] ?? (field.kind === 'boolean' ? false : field.kind === 'select' ? field.options?.[0]?.[0] ?? '' : '')])) as Record<string, unknown>
}
export function RecordForm({ resource, data, back, onSaved, onReload, onCancel }: { resource: Resource; data: Row | null; back: string; onSaved: (row: Row) => void; onReload?: () => Promise<Row>; onCancel?: () => void }) {
  const fields = (resource.fields ?? []).filter(field => data ? !field.createOnly : !field.editOnly)
  const identityFields = ['name', 'category', 'description']
  const groups: { title: string; fields: readonly Field[]; note?: string; location?: boolean }[] | null = resource.key === 'products' ? [
    { title: 'Datos del producto', fields: identityFields.flatMap(name => fields.filter(field => field.name === name)) },
    { title: 'Imagen', fields: fields.filter(field => field.name === 'image') },
    { title: 'Precios y publicación', fields: fields.filter(field => ['price_money', 'price_credits', 'active'].includes(field.name)) },
  ] : resource.key === 'benefits' ? [
    { title: 'Beneficio y prestador', fields: fields.filter(field => ['provider', 'title', 'description', 'conditions'].includes(field.name)) },
    { title: 'Publicación y vigencia', fields: fields.filter(field => ['status', 'valid_from', 'valid_until'].includes(field.name)) },
    { title: 'Carrusel del inicio', fields: fields.filter(field => field.name === 'featured') },
    { title: 'Imagen del beneficio', fields: fields.filter(field => field.name === 'image') },
  ] : resource.key === 'product-categories' && data ? [
    { title: 'Datos de la categoría', fields: fields.filter(field => field.name !== 'active') },
    { title: 'Visibilidad en la tienda', fields: fields.filter(field => field.name === 'active'), note: 'Desactivar la categoría oculta sus productos publicados en la tienda.' },
  ] : resource.key === 'users' && data ? [
    { title: 'Datos personales', fields: fields.filter(field => field.name !== 'is_active') },
    { title: 'Acceso de la cuenta', fields: fields.filter(field => field.name === 'is_active'), note: 'Desactivar la cuenta cierra sus sesiones y suspende el acceso.' },
  ] : resource.key === 'providers' ? [
    { title: 'Datos del negocio', fields: fields.filter(field => ['name', 'slug', 'category', 'description'].includes(field.name)) },
    { title: 'Ubicación y contacto', fields: fields.filter(field => ['address', 'hours', 'contact', 'contact_whatsapp', 'contact_email', 'map_url', 'website'].includes(field.name)), location: true },
    { title: 'Publicación e imagen', fields: fields.filter(field => ['status', 'image'].includes(field.name)) },
  ] : null
  const [values, setValues] = useState(() => initial(fields, data))
  const [baseline, setBaseline] = useState(() => initial(fields, data))
  const [baselineVersion, setBaselineVersion] = useState(data?.version)
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [removeImage, setRemoveImage] = useState(false)
  const [fileReset, setFileReset] = useState(0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [errors, setErrors] = useState(emptyErrors)
  const prefix = useId()
  const [conflict, setConflict] = useState(false)
  const [saved, setSaved] = useState(false)
  const dirty = JSON.stringify(values) !== JSON.stringify(baseline) || file !== null || removeImage
  const stale = Boolean(data && data.version !== baselineVersion)
  useEffect(() => {
    let cancelled = false
    let url: string | null = null
    if (!['products', 'providers', 'benefits'].includes(resource.key)) return
    if (file) { url = URL.createObjectURL(file); const next = url; queueMicrotask(() => { if (!cancelled) setPreview(next) }) }
    else if (!removeImage && typeof data?.image_url === 'string') {
      privateImage(data.image_url).then(next => { if (cancelled) { if (next) URL.revokeObjectURL(next) } else { url = next; setPreview(next) } }).catch(() => { if (!cancelled) setPreview(null) })
    } else queueMicrotask(() => { if (!cancelled) setPreview(null) })
    return () => { cancelled = true; if (url) URL.revokeObjectURL(url) }
  }, [file, removeImage, data?.image_url, resource.key])
  useDirtyGuard(dirty || saving)
  const reloadCurrent = async () => {
    if (saving || !onReload || !window.confirm('Se perderán los cambios del formulario. ¿Querés cargar la ficha actual?')) return
    const version = currentSessionVersion()
    setSaving(true)
    try {
      const row = await onReload()
      if (version !== currentSessionVersion()) return
      const next = initial(fields, row)
      setValues(next); setBaseline(next); setBaselineVersion(row.version); setFile(null); setRemoveImage(false); setFileReset(value => value + 1); setConflict(false); setError(''); setErrors(emptyErrors())
    } catch (cause) { if (version === currentSessionVersion()) setError(messageOf(cause)) }
    finally { if (version === currentSessionVersion()) setSaving(false) }
  }
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (saving || stale) return
    if (resource.key === 'product-categories' && data?.active && values.active === false && !window.confirm(`Desactivar esta categoría ocultará ${Number(data.published_products_count ?? 0)} productos publicados. ¿Continuar?`)) return
    const body: Record<string, unknown> = data ? { version: baselineVersion } : {}
    for (const field of fields) {
      if (field.kind === 'file') continue
      if (data && JSON.stringify(values[field.name]) === JSON.stringify(baseline[field.name])) continue
      if (!data && values[field.name] === '' && !field.required) continue
      body[field.name] = values[field.name] === '' && (field.kind === 'date' || field.kind === 'number' || field.kind === 'lookup' || field.kind === 'coordinate') ? null : values[field.name]
    }
    if (file) body.image = file
    else if (removeImage) body.image = null
    const multipart = Boolean(file)
    const payload = multipart ? new FormData() : body
    if (multipart) for (const [key, value] of Object.entries(body)) {
      if (value instanceof File) (payload as FormData).append(key, value)
      else if (value !== undefined && value !== null) (payload as FormData).append(key, String(value))
      else (payload as FormData).append(key, '')
    }
    const version = currentSessionVersion()
    setSaving(true); setError(''); setErrors(emptyErrors()); setConflict(false); setSaved(false)
    try {
      const row = await adminApi<Row>(data ? `${resource.key}/${data.id}/` : `${resource.key}/`, { method: data ? 'PATCH' : 'POST', body: payload })
      if (version !== currentSessionVersion()) return
      const next = initial(fields, row)
      setBaseline(next); setValues(next); setBaselineVersion(row.version); setFile(null); setRemoveImage(false); setFileReset(value => value + 1); setSaved(true)
      onSaved(row)
    } catch (cause) {
      if (version !== currentSessionVersion()) return
      setConflict(cause instanceof ApiError && cause.status === 409)
      if (cause instanceof ApiError && cause.status === 409) setError('Otra persona cambió este registro. Tus datos siguen en el formulario; recargá la ficha y compará antes de guardar.')
      else setErrors(formErrors(cause, fields.map(field => field.name)))
    } finally { if (version === currentSessionVersion()) setSaving(false) }
  }
  const renderFields = (groupFields: readonly Field[]) => <div className="admin-form-grid">{groupFields.map(field => {
      const id = `${prefix}-${field.name}`
      const accessibility = fieldErrorProps(errors, field.name, prefix,
        field.help ? `${id}-help` : undefined, field.kind === 'file' ? `${id}-formats` : undefined)
      const label = <FieldLabel id={id} label={field.label} help={field.help} lookup={field.kind === 'lookup'} />
      const feedback = <FieldError errors={errors} name={field.name} prefix={prefix} />
      if (field.kind === 'lookup' && field.lookup) return <div key={field.name} className="admin-field">{label}<ReferencePicker {...accessibility} disabled={saving} required={Boolean(field.required)} label={field.label} kind={field.lookup} query={field.lookupQuery} value={String(values[field.name] ?? '')} onChange={value => setValues(current => ({ ...current, [field.name]: field.lookup === 'users' ? Number(value) : value }))} />{feedback}</div>
      if (field.kind === 'file') return <div key={field.name} className="admin-field">{label}{preview && <img className="admin-image-preview" src={preview} alt="Vista previa de imagen" />}<input {...accessibility} id={`${prefix}-${field.name}`} key={fileReset} type="file" accept="image/png,image/jpeg,image/webp" disabled={saving || removeImage} onChange={event => { setFile(event.target.files?.[0] ?? null); setRemoveImage(false) }} /><small className="admin-field-hint" id={`${id}-formats`}>Formatos admitidos. JPG, PNG y WebP.</small>{Boolean(data?.image_url) && <label className="admin-check"><input disabled={saving} type="checkbox" checked={removeImage} onChange={event => { setRemoveImage(event.target.checked); if (event.target.checked) { setFile(null); setFileReset(value => value + 1) } }} />Quitar imagen actual</label>}{feedback}</div>
      return <div key={field.name} className={field.kind === 'textarea' ? 'admin-field admin-wide' : 'admin-field'}>{label}
      {field.kind === 'textarea' ? <textarea {...accessibility} id={`${prefix}-${field.name}`} disabled={saving} rows={4} value={String(values[field.name] ?? '')} onChange={event => setValues(current => ({ ...current, [field.name]: event.target.value }))} />
        : field.kind === 'select' ? <select {...accessibility} id={`${prefix}-${field.name}`} disabled={saving} value={String(values[field.name] ?? field.options?.[0]?.[0] ?? '')} onChange={event => setValues(current => ({ ...current, [field.name]: event.target.value }))}>{field.options?.map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select>
          : field.kind === 'boolean' ? <span className="admin-check"><input {...accessibility} id={`${prefix}-${field.name}`} disabled={saving} type="checkbox" checked={Boolean(values[field.name])} onChange={event => setValues(current => ({ ...current, [field.name]: event.target.checked }))} />{values[field.name] ? 'Sí' : 'No'}</span>
            : <input {...accessibility} id={`${prefix}-${field.name}`} disabled={saving} type={field.kind === 'coordinate' ? 'text' : field.kind ?? 'text'} inputMode={field.kind === 'coordinate' ? 'decimal' : undefined} step={field.kind === 'number' ? field.precision === 2 ? '0.01' : '1' : undefined} min={field.kind === 'number' ? 0 : undefined} required={field.required} value={String(values[field.name] ?? '')} onChange={event => setValues(current => ({ ...current, [field.name]: field.kind === 'number' && field.precision !== 2 ? (event.target.value === '' ? '' : Number(event.target.value)) : event.target.value }))} />}{feedback}
    </div>})}</div>
  const title = data ? `Editar ${resource.singular.toLowerCase()}` : resource.key === 'product-categories' ? 'Nueva categoría' : `Nuevo ${resource.singular.toLowerCase()}`
  return <form className="admin-panel admin-form" onSubmit={submit}>
    <div className="admin-form-heading"><div>{resource.key !== 'benefits' && !isInventoryResource(resource.key) && !isDirectoryResource(resource.key) && <p className="eyebrow">{data ? 'EDITAR REGISTRO' : 'NUEVO REGISTRO'}</p>}<h2>{title}</h2></div>{onCancel ? <button type="button" className="button button-ghost" disabled={saving} onClick={onCancel}>Cancelar</button> : <ProductLink href={back}>Cancelar</ProductLink>}</div>
    {groups ? groups.map(group => <fieldset className={`admin-form-section${group.note ? ' admin-sensitive-fieldset' : ''}`} key={group.title}>
      <legend>{group.title}</legend>
      {group.note && <p>{group.note}</p>}
      {renderFields(group.fields)}
      {group.location && <ProviderLocation latitude={String(values.latitude ?? '')} longitude={String(values.longitude ?? '')}
        address={String(values.address ?? '')} addressChanged={Boolean(data && values.address !== baseline.address)} disabled={saving}
        onChange={(latitude, longitude) => setValues(current => ({ ...current, latitude, longitude }))}>
        {renderFields(fields.filter(field => field.kind === 'coordinate'))}
      </ProviderLocation>}
    </fieldset>) : renderFields(fields)}
    {stale && <Status error>La ficha cambió mientras editabas. Tus datos siguen aquí; compará con la versión actual antes de guardar.</Status>}{stale && <button type="button" disabled={saving} className="button button-ghost" onClick={() => void reloadCurrent()}>Descartar cambios y cargar ficha actual</button>}
    <ErrorSummary errors={errors} />{error && <Status error>{error}</Status>}{conflict && !stale && <button type="button" disabled={saving} className="button button-ghost" onClick={() => void reloadCurrent()}>Descartar cambios y cargar ficha actual</button>}{saved && <Status>Los cambios se guardaron.</Status>}
    <div className="admin-actions"><button className="button button-orange" disabled={saving || stale || (Boolean(data) && !dirty)}>{saving ? 'Guardando…' : 'Guardar cambios'}</button>{data && !dirty && <span className="admin-muted">No hay cambios sin guardar.</span>}</div>
  </form>
}
