import { useCallback, useState } from 'react'
import { ProductLink } from '../navigation'
import { adminApi, collection } from './api'
import { useAdminLoad } from './hooks'
import { LoadState } from './UI'
import { visitReportPath } from './visit-report'

const labels = {
  benefit_views: 'Vistas de beneficios',
  contact_clicks: 'Clics de contacto',
  whatsapp_clicks: 'Clics en WhatsApp',
  email_clicks: 'Clics en correo',
  collaborator_qr_opens: 'Aperturas QR de colaboradores',
  provider_qr_scans: 'Escaneos QR de negocios',
  verified_visits: 'Visitas válidas',
  repeat_visits: 'Visitas adicionales sin créditos',
  declared_sales: 'Ventas declaradas',
}
type Totals = Record<keyof typeof labels, number>
type Activity = { totals: Totals; businesses: { count: number; page: number; page_size: number; results: (Totals & { provider_id: string; provider_name: string })[] } }
const number = (value: number) => value.toLocaleString('es-AR')

export function BenefitActivity({ from, to, collaborator, compact = false }: { from: string; to: string; collaborator?: string; compact?: boolean }) {
  const [page, setPage] = useState(1)
  const [provider, setProvider] = useState('')
  const [benefit, setBenefit] = useState('')
  const load = useCallback((signal: AbortSignal) => {
    const params = new URLSearchParams({ from, to, page: String(page), ...(collaborator ? { collaborator_id: collaborator } : {}),
      ...(provider ? { provider_id: provider } : {}), ...(benefit ? { benefit_id: benefit } : {}) })
    return adminApi<Activity>('analytics/benefit-activity/?' + params, { signal })
  }, [from, to, collaborator, page, provider, benefit])
  const { data, loading, error, reload } = useAdminLoad(load)
  const available = data?.totals && data.businesses ? data : null
  if (compact && !available) return <LoadState loading={loading} error={error} retry={reload} />
  return <section className={compact ? "admin-panel admin-benefit-activity is-compact" : "admin-panel admin-benefit-activity"} aria-label="Actividad de beneficios">
    {compact && available ? <>
      <h3>Visitas adicionales sin créditos</h3>
      <p><strong>{number(available.totals.repeat_visits)}</strong> visitas en el período seleccionado, incluidas las directas.</p>
      <ProductLink className="admin-dashboard-link" href={visitReportPath + '?' + new URLSearchParams({ from, to })}>Ver desglose por comercio</ProductLink>
    </> : <>
      <h3 id="actividad-beneficios">Actividad de beneficios</h3>
      <p>Las visitas adicionales permiten estudiar la frecuencia de uso. Se muestran visitas válidas y actividad real.</p>
      <div className="admin-filters">
        <ActivityFilter resource="providers" label="Prestador" value={provider} onChange={id => { setProvider(id); setPage(1) }} />
        <ActivityFilter resource="benefits" label="Beneficio" value={benefit} onChange={id => { setBenefit(id); setPage(1) }} />
      </div>
      {!available && <LoadState loading={loading} error={error} retry={reload} />}
      {available && <>
      <dl className="admin-visit-totals">{Object.entries(labels).map(([key, title]) =>
        <div key={key}><dt>{title}</dt><dd>{number(available.totals[key as keyof Totals])}</dd></div>)}</dl>
      <div className="admin-report-table"><table aria-label="Actividad por comercio"><thead><tr><th>Comercio</th><th>Vistas</th><th>Contactos</th><th>Escaneos</th><th>Visitas adicionales sin créditos</th><th>Visitas válidas</th><th>Ventas declaradas</th></tr></thead>
        <tbody>{available.businesses.results.map(row => <tr key={row.provider_id}><td>{row.provider_name}</td><td>{number(row.benefit_views)}</td><td>{number(row.contact_clicks)}</td><td>{number(row.provider_qr_scans)}</td><td>{number(row.repeat_visits)}</td><td>{number(row.verified_visits)}</td><td>{number(row.declared_sales)}</td></tr>)}</tbody>
      </table></div>
      <nav className="admin-pagination" aria-label="Páginas de actividad"><button disabled={page <= 1} onClick={() => setPage(page - 1)}>Anterior</button>
        <span> Página {page} </span><button disabled={page * available.businesses.page_size >= available.businesses.count} onClick={() => setPage(page + 1)}>Siguiente</button></nav>
      </>}
    </>}
  </section>
}


function ActivityFilter({ resource, label, value, onChange }: { resource: string; label: string; value: string; onChange: (id: string) => void }) {
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<{ id: string; label: string } | null>(null)
  const [page, setPage] = useState(1)
  const load = useCallback((signal: AbortSignal) => collection(resource, new URLSearchParams({ search: query, page: String(page), page_size: '25' }).toString(), signal), [resource, query, page])
  const { data, loading } = useAdminLoad(load)
  const options = Array.isArray(data?.results) ? data.results.map(row => ({ id: String(row.id), label: String(row.name ?? row.title ?? row.id) })) : []
  if (selected && !options.some(option => option.id === selected.id)) options.push(selected)
  return <div>
    <label>Buscar {label.toLowerCase()}<input value={search} onChange={event => setSearch(event.target.value)} /></label>
    <button className="button button-ghost" type="button" onClick={() => { setPage(1); setQuery(search) }}>Buscar</button>
    <label>{label}<select value={value} onChange={event => {
      setSelected(options.find(option => option.id === event.target.value) ?? null)
      onChange(event.target.value)
    }}><option value="">Todos</option>
      {options.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
    </select></label>
    {!!data?.previous && <button type="button" disabled={loading} onClick={() => setPage(page - 1)}>Anterior</button>}
    {!!data?.next && <button type="button" disabled={loading} onClick={() => setPage(page + 1)}>Siguiente</button>}
  </div>
}
