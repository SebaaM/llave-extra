import type { Row } from './types'

export type OrderResource = 'orders' | 'cancellations' | 'payment-operations'

export function isOrderResource(key: string): key is OrderResource {
  return key === 'orders' || key === 'cancellations' || key === 'payment-operations'
}

export const orderLists = {
  orders: {
    views: [['PAID', 'Por preparar'], ['READY', 'Por entregar'], ['PAYMENT_REVIEW', 'Pagos en revisión'], ['REFUND_PENDING', 'Reintegros pendientes']],
    related: [['cancelaciones?state=OPEN', 'Revisar cancelaciones'], ['operaciones-pago?state=BLOCKED', 'Ver operaciones bloqueadas']],
    search: 'Email del cliente',
  },
  cancellations: {
    views: [['OPEN', 'Abiertas'], ['APPROVED', 'Aprobadas'], ['REJECTED', 'Rechazadas']],
    related: [['pedidos', 'Consultar pedidos']],
    search: 'Email del cliente',
  },
  'payment-operations': {
    views: [['BLOCKED', 'Bloqueadas'], ['PENDING', 'Pendientes'], ['RUNNING', 'En proceso']],
    related: [['pedidos?state=PAYMENT_REVIEW', 'Ver pedidos con pagos en revisión']],
    search: null,
  },
} as const

export function orderPrimaryAction(resource: OrderResource, state: unknown) {
  if (resource === 'orders' && state === 'PAID') return 'Preparar pedido'
  if (resource === 'orders' && state === 'READY') return 'Registrar entrega'
  if (resource === 'cancellations' && state === 'OPEN') return 'Revisar solicitud'
  if (resource === 'payment-operations' && state === 'BLOCKED') return 'Revisar operación'
  return null
}

const money = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' })

export function orderTotal(row: Row) {
  if (row.mode === 'CREDITS' && typeof row.total_credits === 'number') return `${row.total_credits.toLocaleString('es-AR')} créditos`
  if (row.mode === 'MONEY' && typeof row.total_money === 'string' && row.total_money && Number.isFinite(Number(row.total_money))) return money.format(Number(row.total_money))
  return '—'
}
