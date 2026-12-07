import { formatValue } from './formatValue'

const positive = new Set(['PAID', 'PICKED_UP', 'APPROVED', 'DONE', 'REFUNDED'])
const attention = new Set(['OPEN', 'PENDING', 'PENDING_PAYMENT', 'READY', 'PAYMENT_REVIEW', 'REFUND_PENDING', 'BLOCKED'])
const closed = new Set(['CANCELED', 'EXPIRED', 'REJECTED'])

export function OrderState({ value }: { value: unknown }) {
  const state = typeof value === 'string' ? value : ''
  const tone = positive.has(state) ? 'positive' : attention.has(state) ? 'attention' : closed.has(state) ? 'closed' : 'neutral'
  return <span className="admin-order-state" data-tone={tone}>{formatValue(value)}</span>
}
