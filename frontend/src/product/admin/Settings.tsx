import { useCallback, useId, useState } from 'react'
import type { FormEvent } from 'react'
import { ApiError, currentSessionVersion } from '../api'
import { ProductLink } from '../navigation'
import { messageOf } from '../shared'
import { saveSettings, settings } from './api'
import { useAdminLoad, useDirtyGuard } from './hooks'
import type { Field } from './types'
import { FieldLabel } from './FieldHelp'
import { LoadState, Status } from './UI'
import { emptyErrors, fieldErrorProps, formErrors } from './validation'
import { ErrorSummary, FieldError } from './ValidationErrors'

const general: Field[] = [
  { name: 'site_name', label: 'Nombre del sitio', help: 'Se usa como texto público de presentación. El logo gráfico se gestiona por separado.', required: true }, { name: 'home_title', label: 'Título de portada', help: 'Es el encabezado que las personas ven al abrir el sitio público.', required: true },
  { name: 'home_description', label: 'Descripción de portada', help: 'Este texto acompaña al título público de la portada.', kind: 'textarea', required: true },
  { name: 'footer_text', label: 'Texto del pie', help: 'Aparece en el pie del sitio público.', kind: 'textarea', required: true },
  { name: 'contact_email', label: 'Email de contacto', help: 'Esta dirección se publica como enlace de contacto.', kind: 'email' },
  { name: 'whatsapp_url', label: 'Enlace de WhatsApp', help: 'Usá la URL que abre el contacto público de WhatsApp.', kind: 'url' }, { name: 'instagram_url', label: 'Enlace de Instagram', help: 'Usá la URL del perfil público de Instagram.', kind: 'url' },
]
const catalog: Field[] = [
  { name: 'enabled', label: 'Catálogo público habilitado', help: 'Al cerrarlo, los beneficios dejan de verse en el catálogo público. Las carpetas con QR y las visitas elegibles siguen funcionando.', kind: 'boolean' },
  { name: 'network_title', label: 'Título de la red', help: 'Encabeza la red visual de negocios del catálogo.' },
  { name: 'network_layout', label: 'Distribución', help: 'Cambia la posición de los negocios en la red visual. Podés verla en la vista previa.', kind: 'select', options: [['RADIAL', 'Radial'], ['ORBIT', 'Órbita']] },
  { name: 'network_theme', label: 'Tema', help: 'Define los colores de la red visual.', kind: 'select', options: [['SAND', 'Arena'], ['OCEAN', 'Océano']] },
  { name: 'network_background', label: 'Fondo', help: 'Elige la imagen que acompaña al mapa de la red.', kind: 'select', options: [['HARBOR', 'Puerto'], ['BEAGLE', 'Canal Beagle']] },
  { name: 'network_page_size', label: 'Prestadores por página (10–15)', help: 'Cantidad de negocios visibles a la vez en la red. El listado sigue permitiendo ver todos.', kind: 'number' },
  { name: 'network_interval_seconds', label: 'Intervalo de la red (8–60 segundos)', help: 'Tiempo entre páginas cuando la red avanza automáticamente.', kind: 'number' },
]
const credits: Field[] = [{ name: 'base_reward', label: 'Créditos por primera visita', help: 'Se aplican a las nuevas visitas elegibles. Las ya registradas conservan su acreditación.', kind: 'number' }, { name: 'target_visits', label: 'Meta de visitas', help: 'Indica cuántas visitas necesita completar el Cliente para alcanzar la meta de Mi viaje.', kind: 'number' }]
const shop: Field[] = [{ name: 'pickup_name', label: 'Punto de retiro', help: 'Los pedidos nuevos toman los datos guardados. Los anteriores conservan el punto registrado al comprarse.' }, { name: 'pickup_address', label: 'Dirección de retiro', help: 'Ingresá la dirección que verá el Cliente para retirar su pedido.' }, { name: 'pickup_hours', label: 'Horarios de retiro', help: 'Indicá los días y horarios en los que el Cliente puede retirar su pedido.' }, { name: 'pickup_enabled', label: 'Retiro habilitado', help: 'Completá el nombre, la dirección y los horarios antes de habilitar el retiro.', kind: 'boolean' }, { name: 'low_stock_threshold', label: 'Umbral de stock bajo', help: 'Cantidad de unidades a partir de la cual la administración considera bajo el stock.', kind: 'number', required: true }]
const tabs = [
  { key: 'general', api: 'general', label: 'General', fields: general, note: 'Estos textos y contactos se muestran en el sitio público.' },
  { key: 'catalogo', api: 'catalog', label: 'Catálogo y red', fields: catalog, note: 'El interruptor solo afecta la visibilidad pública. Las carpetas privadas y los consumos elegibles siguen funcionando.' },
  { key: 'creditos', api: 'credits', label: 'Créditos', fields: credits, note: 'Las nuevas visitas usarán estos valores. Las visitas anteriores conservan los créditos registrados.' },
  { key: 'retiro', api: 'shop', label: 'Tienda y retiro', fields: shop, note: 'Los pedidos nuevos tomarán esta información. Los pedidos previos conservan su punto de retiro.' },
] as const
type Tab = typeof tabs[number]
const settingsSections: Record<Tab['key'], { title: string; fields: Field[] }[]> = {
  general: [{ title: 'Portada y pie', fields: general.slice(0, 4) }, { title: 'Contacto público', fields: general.slice(4) }],
  catalogo: [{ title: 'Visibilidad del catálogo', fields: catalog.slice(0, 1) }, { title: 'Red de negocios', fields: catalog.slice(1) }],
  creditos: [{ title: 'Acreditación y meta de visitas', fields: credits }],
  retiro: [{ title: 'Punto y horarios de retiro', fields: shop.slice(0, 4) }, { title: 'Inventario', fields: shop.slice(4) }],
}

export function Settings({ search }: { search: string }) {
  const chosen = new URLSearchParams(search).get('tab')
  const tab = tabs.find(item => item.key === chosen) ?? tabs[0]
  return <><nav className="admin-tabs" aria-label="Grupos de configuración">{tabs.map(item => <ProductLink key={item.key} href={`/gestion/configuracion?tab=${item.key}`} aria-current={tab.key === item.key ? 'page' : undefined}>{item.label}</ProductLink>)}</nav><SettingsGroup key={tab.key} tab={tab} /></>
}
function SettingsGroup({ tab }: { tab: Tab }) {
  const load = useCallback((signal: AbortSignal) => settings<Record<string, unknown>>(tab.api, signal), [tab.api])
  const { data, loading, error, reload, setState } = useAdminLoad(load)
  return <><LoadState loading={loading} error={error} retry={reload} />{data && <SettingsForm key={tab.key} tab={tab} data={data} onSaved={next => setState({ data: next, loading: false, error: '' })} />}</>
}
function formValues(tab: Tab, data: Record<string, unknown>) { return Object.fromEntries(tab.fields.map(field => [field.name, data[field.name] ?? (field.kind === 'boolean' ? false : '')])) }
function SettingsForm({ tab, data, onSaved }: { tab: Tab; data: Record<string, unknown>; onSaved: (next: Record<string, unknown>) => void }) {
  const [values, setValues] = useState<Record<string, unknown>>(() => formValues(tab, data))
  const [baseline, setBaseline] = useState<Record<string, unknown>>(() => formValues(tab, data))
  const [version, setVersion] = useState(data.version)
  const [saveError, setSaveError] = useState('')
  const [errors, setErrors] = useState(emptyErrors)
  const prefix = useId()
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)
  const dirty = JSON.stringify(values) !== JSON.stringify(baseline)
  useDirtyGuard(dirty || saving)
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (saving) return
    const body: Record<string, unknown> = { version }
    for (const field of tab.fields) if (JSON.stringify(values[field.name]) !== JSON.stringify(baseline[field.name])) body[field.name] = values[field.name]
    setSaving(true); setSaved(false); setSaveError(''); setErrors(emptyErrors())
    const session = currentSessionVersion()
    try {
      const next = await saveSettings<Record<string, unknown>>(tab.api, body)
      if (session !== currentSessionVersion()) return
      const form = formValues(tab, next)
      setValues(form); setBaseline(form); setVersion(next.version); onSaved(next); setSaved(true)
      if (tab.key === 'general') window.dispatchEvent(new Event('llave:site-settings-changed'))
    } catch (cause) {
      if (session !== currentSessionVersion()) return
      if (cause instanceof ApiError && cause.status === 409) setSaveError('Esta configuración cambió desde que la abriste. Tus datos siguen aquí; compará con la versión actual antes de guardar.')
      else setErrors(formErrors(cause, tab.fields.map(field => field.name)))
    }
    finally { if (session === currentSessionVersion()) setSaving(false) }
  }
  const replaceWithCurrent = async () => {
    if (saving) return
    if (dirty && !window.confirm('Se perderán tus cambios. ¿Querés cargar la configuración actual?')) return
    setSaving(true); setSaved(false); setSaveError(''); setErrors(emptyErrors())
    const session = currentSessionVersion()
    try { const next = await settings<Record<string, unknown>>(tab.api, new AbortController().signal); if (session !== currentSessionVersion()) return; const form = formValues(tab, next); setValues(form); setBaseline(form); setVersion(next.version); onSaved(next) }
    catch (cause) { if (session === currentSessionVersion()) setSaveError(messageOf(cause)) }
    finally { if (session === currentSessionVersion()) setSaving(false) }
  }
  const renderField = (field: Field) => {
    const id = `${prefix}-${field.name}`
    const attrs = { ...fieldErrorProps(errors, field.name, prefix, field.help ? `${id}-help` : undefined), id, disabled: saving }
    const value = String(values[field.name] ?? '')
    const setValue = (next: boolean | number | string) => {
      setSaved(false)
      setValues(current => ({ ...current, [field.name]: next }))
    }
    return <div key={field.name} className={field.kind === 'textarea' ? 'admin-field admin-wide' : 'admin-field'}>
      <FieldLabel id={id} label={field.label} help={field.help} />
      {field.kind === 'textarea' ? <textarea {...attrs} rows={3} value={value} onChange={event => setValue(event.target.value)} /> :
        field.kind === 'select' ? <select {...attrs} value={value} onChange={event => setValue(event.target.value)}>{field.options?.map(([code, label]) => <option value={code} key={code}>{label}</option>)}</select> :
        field.kind === 'boolean' ? <span className="admin-check"><input {...attrs} type="checkbox" checked={Boolean(values[field.name])} onChange={event => setValue(event.target.checked)} />{values[field.name] ? 'Habilitado' : 'Deshabilitado'}</span> :
        <input {...attrs} type={field.kind ?? 'text'} required={field.required} value={value} onChange={event => setValue(field.kind === 'number' ? Number(event.target.value) : event.target.value)} />}
      <FieldError errors={errors} name={field.name} prefix={prefix} />
    </div>
  }
  return <form className="admin-panel admin-form admin-settings-form" onSubmit={submit}>
      <div className="admin-form-heading"><div><h2>{tab.label}</h2><p>{tab.note}</p></div></div>
      {settingsSections[tab.key].map(section => <fieldset className="admin-settings-group" key={section.title}>
        <legend>{section.title}</legend><div className="admin-form-grid">{section.fields.map(renderField)}</div>
      </fieldset>)}
      {tab.key === 'catalogo' && <NetworkPreview values={values} />}
      {tab.key === 'creditos' && <p>Las reglas por prestador se administran en <ProductLink href="/gestion/reglas-creditos">Reglas de créditos →</ProductLink></p>}
      {tab.key === 'retiro' && <dl className="admin-settings-payment"><dt>Modo de pagos</dt><dd>{data.payment_provider === 'disabled' ? 'Deshabilitado' : data.payment_provider === 'fake' ? 'Demostración' : data.payment_provider ? String(data.payment_provider) : 'Sin información'}</dd></dl>}
      <div className="admin-settings-save">
        <ErrorSummary errors={errors} />{saveError && <Status error>{saveError}</Status>}
        {saved ? <Status>Configuración guardada.</Status> : <p className="admin-settings-state" role="status">{saving ? 'Actualizando configuración…' : dirty ? 'Hay cambios por guardar.' : 'Configuración al día.'}</p>}
        <div className="admin-actions"><button className="button button-orange" disabled={!dirty || saving}>{saving ? 'Guardando…' : 'Guardar este grupo'}</button><button type="button" disabled={saving} className="button button-ghost" onClick={() => void replaceWithCurrent()}>{dirty ? 'Descartar cambios y cargar versión actual' : 'Actualizar desde el servidor'}</button></div>
      </div>
    </form>
}

function NetworkPreview({ values }: { values: Record<string, unknown> }) {
  return <section className={`admin-network-preview theme-${String(values.network_theme).toLowerCase()} background-${String(values.network_background).toLowerCase()} layout-${String(values.network_layout).toLowerCase()}`} aria-label="Vista previa de la red"><p className="eyebrow">VISTA PREVIA LOCAL</p><h3>{String(values.network_title || 'La red local')}</h3><div className="admin-network-dots" aria-hidden="true"><span /><span /><span /><span /><span /></div><p>{values.enabled ? 'Catálogo público visible' : 'Catálogo público cerrado'} · {String(values.network_page_size || '—')} prestadores por página</p></section>
}
