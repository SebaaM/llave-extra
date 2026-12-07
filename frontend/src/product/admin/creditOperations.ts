export const creditLists = {
  consumptions: {
    search: 'Email del Cliente o nombre del prestador',
    all: 'Todos los consumos',
    related: [['/gestion/billeteras', 'Consultar billeteras'], ['/gestion/ajustes?resolved=false', 'Ver ajustes pendientes']],
  },
  wallets: {
    search: 'Email del Cliente',
    all: 'Todas las billeteras',
    related: [['/gestion/consumos', 'Consultar consumos'], ['/gestion/ajustes?resolved=false', 'Ver ajustes pendientes']],
  },
  adjustments: {
    search: 'Email del Cliente',
    all: 'Todos los ajustes',
    related: [['/gestion/billeteras', 'Consultar billeteras'], ['/gestion/consumos', 'Consultar consumos']],
  },
  'credit-rules': {
    search: 'Nombre del prestador',
    all: 'Todas las reglas',
    related: [['/gestion/configuracion?tab=creditos', 'Ver regla general de créditos']],
  },
} as const

export type CreditResource = keyof typeof creditLists

export function isCreditResource(key: string): key is CreditResource {
  return Object.hasOwn(creditLists, key)
}
