const participantPaths = {
  PROVIDER: '/prestador/consumos-referidos',
  COLLABORATOR: '/colaborador/comisiones',
} as const

type ParticipantRole = keyof typeof participantPaths
const messageRoute = /^(\/prestador\/consumos-referidos|\/colaborador\/comisiones)\/([\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12})\/mensajes$/i

export function participantMessagePath(role: ParticipantRole, id: string) {
  return `${participantPaths[role]}/${encodeURIComponent(id)}/mensajes`
}

export function participantMessageRoute(path: string, role?: string) {
  const match = messageRoute.exec(path)
  if (!match) return null
  const [, base, id] = match
  const routeRole = base === participantPaths.PROVIDER ? 'PROVIDER' : base === participantPaths.COLLABORATOR ? 'COLLABORATOR' : null
  if (!routeRole || (role && role !== routeRole)) return null
  return { base, id, role: routeRole }
}
