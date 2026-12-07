import type { Row } from './types'

export const benefitsPath = '/gestion/beneficios'
export const featuredPath = '/gestion/beneficios-destacados'
export const proposalsPath = '/gestion/propuestas-inicio'

type BenefitOrigin = 'destacados' | 'propuestas'

function editorialParams(search: string) {
  const params = new URLSearchParams(search)
  return new URLSearchParams([...params].filter(([key]) => ['search', 'page'].includes(key)))
}

export function benefitPath(id: Row['id'], search: string, origin?: BenefitOrigin) {
  const params = origin ? editorialParams(search) : new URLSearchParams(search)
  if (origin) params.set('origen', origin)
  return `${benefitsPath}/${encodeURIComponent(String(id))}${params.size ? `?${params}` : ''}`
}

export function benefitBack(id: string, search: string) {
  const params = new URLSearchParams(search)
  const origin = params.get('origen')
  const editorial = origin === 'destacados' || origin === 'propuestas'
  const base = origin === 'destacados' ? featuredPath : origin === 'propuestas' ? proposalsPath : benefitsPath
  params.delete('origen')
  const query = editorial ? editorialParams(params.toString()) : params
  const label = origin === 'destacados' ? 'Volver a destacados' : origin === 'propuestas' ? 'Volver a propuestas' : 'Volver al listado de beneficios'
  return { href: `${base}${query.size ? `?${query}` : ''}#registro-${encodeURIComponent(id)}`, label }
}
