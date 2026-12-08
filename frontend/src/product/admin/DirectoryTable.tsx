import { ProductLink } from '../navigation'
import { clientIsActive, onboardingLink, personName } from './directory'
import type { DirectoryResource } from './directory'
import { formatValue } from './formatValue'
import type { Row } from './types'

export function DirectoryState({ value, positive, neutral, inactive }: { value: unknown; positive: string; neutral: string; inactive?: 'neutral' | 'attention' }) {
  if (typeof value !== 'boolean') return <>—</>
  return <span className="admin-state-label" data-tone={value ? 'positive' : inactive ?? 'neutral'}>{value ? positive : neutral}</span>
}

export function ProviderLocationState({ pending }: { pending: unknown }) {
  return <DirectoryState value={typeof pending === 'boolean' ? !pending : null} positive="Ubicación confirmada" neutral="Ubicación pendiente" inactive="attention" />
}

export function DirectoryTable({ kind, title, base, search, rows }: { kind: DirectoryResource; title: string; base: string; search: string; rows: Row[] }) {
  const users = kind === 'users'
  const providers = kind === 'providers'
  const identity = users ? 'Usuario' : providers ? 'Negocio' : 'Colaborador'
  const state = users ? 'Estado de la cuenta' : providers ? 'Publicación' : 'Estado de la carpeta'
  const detail = users ? 'Email verificado' : providers ? 'Usuarios asignados' : 'Beneficios seleccionados'
  return <div className="admin-table-scroll admin-directory-table">
    <table className="admin-table" role="table" aria-label={title}>
      <thead role="rowgroup"><tr role="row"><th scope="col">{identity}</th>{users && <th scope="col">Rol</th>}<th scope="col">{state}</th>{providers && <th scope="col">Ubicación</th>}<th scope="col">{detail}</th><th scope="col">Acción</th></tr></thead>
      <tbody role="rowgroup">{rows.map(row => {
        const id = encodeURIComponent(String(row.id))
        const record = `${base}/${id}${search}`
        const name = users ? personName(row) || String(row.email ?? 'Usuario') : providers ? String(row.name ?? 'Negocio') : String(row.user_email ?? 'Colaborador')
        const subtitle = users && name !== row.email ? row.email : providers ? row.category : !users && !providers ? row.network_title : null
        const associated = providers ? row.user_ids : row.benefit_ids
        const count = Array.isArray(associated) ? associated.length : null
        const action = users && clientIsActive(row) ? ['Incorporar a la red', onboardingLink(row.id, search)] : providers ? ['Gestionar acceso', `${record}#asignaciones`] : !users ? ['Ver carpeta', `${record}#carpeta`] : ['Ver ficha', record]
        return <tr key={id} role="row">
          <td className="admin-directory-identity" role="rowheader"><ProductLink id={`registro-${id}`} href={record}>{name}</ProductLink>{typeof subtitle === 'string' && subtitle && <small>{subtitle}</small>}</td>
          {users && <td role="cell" data-label="Rol">{formatValue(row.role)}</td>}
          <td role="cell" data-label={state}>{users ? <DirectoryState value={row.is_active} positive="Activa" neutral="Inactiva" /> : providers
            ? <DirectoryState value={typeof row.status === 'string' ? row.status === 'PUBLISHED' : null} positive="Publicado" neutral="Borrador" />
            : <DirectoryState value={row.enabled} positive="Habilitada" neutral="Deshabilitada" />}</td>
          {providers && <td role="cell" data-label="Ubicación"><ProviderLocationState pending={row.location_pending} /></td>}
          <td role="cell" data-label={detail}>{users ? <DirectoryState value={row.email_verified} positive="Verificado" neutral="Pendiente" inactive="attention" /> : formatValue(count)}</td>
          <td role="cell" className="admin-directory-row-action"><ProductLink href={action[1]} aria-label={`${action[0]} · ${name}`}>{action[0]}</ProductLink></td>
        </tr>
      })}</tbody>
    </table>
  </div>
}
