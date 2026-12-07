import { CommissionList } from '../CommissionList'
import { participantMessagePath } from '../commissionRoutes'

export function ReferredConsumptions() {
  return <CommissionList scope="provider" messageHref={id => participantMessagePath('PROVIDER', id)} />
}
