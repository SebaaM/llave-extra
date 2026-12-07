import type { Row } from './types'

export type DirectoryResource = 'users' | 'providers' | 'collaborators'

export function isDirectoryResource(key: string): key is DirectoryResource {
  return key === 'users' || key === 'providers' || key === 'collaborators'
}

export const directoryLists = {
  users: { filter: 'role', all: 'Todos los roles', views: [['TOURIST', 'Clientes'], ['PROVIDER', 'Prestadores'], ['COLLABORATOR', 'Colaboradores']], search: 'Nombre, apellido o email' },
  providers: { filter: 'status', all: 'Todos los estados', views: [['DRAFT', 'Borradores'], ['PUBLISHED', 'Publicados']], search: 'Nombre, categoría o contacto' },
  collaborators: { filter: 'enabled', all: 'Todas las carpetas', views: [['true', 'Habilitadas'], ['false', 'Deshabilitadas']], search: 'Email o título de la red' },
} as const

export const onboardingPath = '/gestion/incorporar-cliente'

export function clientIsActive(row: Row) {
  return row.role === 'TOURIST' && row.is_active === true
}

export function personName(row: Row) {
  return [row.first_name, row.last_name].filter(value => typeof value === 'string' && value.trim()).join(' ')
}

export function userListParams(search: string) {
  const input = new URLSearchParams(search)
  return new URLSearchParams([...input].filter(([key]) => ['search', 'role', 'is_active', 'email_verified', 'page', 'page_size'].includes(key)))
}

export function onboardingLink(id: Row['id'], search: string) {
  const context = userListParams(search)
  context.set('cliente', String(id))
  return `${onboardingPath}?${context}`
}
