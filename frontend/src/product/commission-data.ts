import { useCallback, useEffect, useRef, useState } from 'react'
import { api, ApiError, currentSessionVersion } from './api'
import { adminApi } from './admin/api'
import { messageOf } from './shared'
import { useCurrent } from './workspace/hooks'

export const stateLabels = {
  AWAITING_PROVIDER: 'Falta verificación del Prestador',
  TO_PAY: 'A pagar comisión',
  COMPLETED: 'Completado',
  NO_COMMISSION: 'Sin comisión',
  ANNULLED: 'Anulado',
  HISTORICAL: 'Histórico',
  DEMO: 'Demostración',
}

export type CommissionScope = 'admin' | 'provider'
export type CommissionAccessScope = CommissionScope | 'collaborator'
export type CommissionEvent = {
  id?: string | null
  basis_id?: string | null
  kind: string
  label: string
  created_at: string
  actor: string | null
  reason: string | null
  outcome?: 'CONSUMED' | 'NOT_CONSUMED' | 'NOT_RECEIVED' | 'NO_RESPONSE' | null
  amount?: string | null
  base_amount?: string | null
  rate?: string | null
  reference?: string | null
  date?: string | null
  receipt_checked?: boolean | null
  receipt_confirmed?: boolean | null
}
type DeadlineSnapshot = { deadline_choice?: string; deadline_days?: number | null; service_end_at?: string | null }
type Approval = DeadlineSnapshot & { base_amount: string; rate: string; amount: string; created_at: string }
export type PaymentProgress = 'UNPAID' | 'REPORTED_MISMATCH' | 'PAID_PENDING_RECEIPT' | 'RECEIPT_CONFIRMED' | 'RECONCILED'
export const paymentProgressLabels: Record<PaymentProgress, string> = {
  UNPAID: 'Sin transferencia informada',
  REPORTED_MISMATCH: 'Importe informado discrepante',
  PAID_PENDING_RECEIPT: 'Pagada · pendiente de confirmación',
  RECEIPT_CONFIRMED: 'Recepción confirmada',
  RECONCILED: 'Pago conciliado',
}
export function commissionStateLabel(state: keyof typeof stateLabels, payment?: PaymentProgress | null, origin?: Commission['origin']) {
  if (state === 'AWAITING_PROVIDER' && origin === 'CONTACT') return 'Falta declaración del Prestador'
  if (state === 'TO_PAY' && (payment === 'PAID_PENDING_RECEIPT' || payment === 'RECEIPT_CONFIRMED')) return 'Comisión en seguimiento'
  return stateLabels[state]
}
export type Commission = {
  origin?: 'CONTACT' | 'LEGACY'
  contact_open?: boolean
  first_contact_channel?: string | null
  visit_verified_at?: string | null
  visit_annulled_at?: string | null
  maximum_due_days?: number
  payment_policy_version?: string
  due_at?: string | null
  overdue?: boolean
  paid_late?: boolean | null
  payment_status?: PaymentProgress | null
  receipt_confirmed_at?: string | null
  id: string
  created_at: string
  tourist_name?: string | null
  provider_id: string
  provider_name: string
  collaborator_id: string
  collaborator_name: string
  benefit_title: string | null
  state: keyof typeof stateLabels
  next_step: string | null
  version: string
  declaration: (DeadlineSnapshot & { outcome: 'CONSUMED' | 'NOT_CONSUMED' | 'NOT_RECEIVED' | 'NO_RESPONSE'; amount: string | null; created_at: string }) | null
  approval: Approval | null
  payment_approvals: (Approval & { id: string })[]
  payment: { approval_id: string; date: string; transferred_at?: string | null; reference: string; amount: string; created_at: string } | null
  events: CommissionEvent[]
  actions: string[]
  incident: boolean
  current_rate: string | null
  rate_fixed_at_validation?: boolean
  rate_fixed_at_origin?: boolean
  rate_origin?: string | null
  contact_references?: string[]
  bank_configured?: boolean
  bank_changed?: boolean
  unread_count?: number
  review_on?: string | null
}
export type Rule = { provider_id: string | null; provider_name: string | null; rate: string | null; version: string | null }
export type Rules = { global: Rule; providers: Rule[] }
export type CommissionPage = { count: number; next: string | null; previous: string | null; results: Commission[] }

export function commissionApi<T>(scope: CommissionAccessScope, path: string, options?: Parameters<typeof api>[1]) {
  return scope === 'admin' ? adminApi<T>(path, options) : api<T>(`/api/v1/${scope}/${path}`, options)
}

export function commissionPath(id: string) {
  return `commissions/${encodeURIComponent(id)}/`
}

export const pesos = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' })
const dateTime = new Intl.DateTimeFormat('es-AR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Argentina/Ushuaia' })
export function localDateTime(value: string) {
  const timestamp = new Date(value)
  return Number.isNaN(timestamp.valueOf()) ? value : dateTime.format(timestamp)
}

export function useCommissionRead<T>(load: (signal: AbortSignal) => Promise<T>, revision: number, onDenied: () => void) {
  const [result, setResult] = useState<{ load: typeof load; revision: number; data: T | null; error: string } | null>(null)
  useEffect(() => {
    const version = currentSessionVersion()
    const controller = new AbortController()
    const active = () => version === currentSessionVersion() && !controller.signal.aborted
    load(controller.signal).then(data => {
      if (active()) setResult({ load, revision, data, error: '' })
    }).catch(cause => {
      if (!active()) return
      if (isDenied(cause)) onDenied()
      setResult({ load, revision, data: null, error: messageOf(cause) })
    })
    return () => controller.abort()
  }, [load, revision, onDenied])
  return {
    data: result?.load === load ? result.data : null,
    error: result?.load === load && result.revision === revision ? result.error : '',
    loading: result?.load !== load || result.revision !== revision,
  }
}

export function isDenied(cause: unknown) {
  return cause instanceof ApiError && (cause.status === 401 || cause.status === 403)
}

type CommandBody = Record<string, string | boolean | null>
type Command = { path: string; body: CommandBody; key: string; method: 'POST' | 'PUT' | 'PATCH' }
type InFlight = { version: number; command: Command; request?: Promise<void> }
type CommandState = { command: Command | null; busy: boolean; uncertain: boolean; error: unknown; notice: string }

const pendingByScope = new Map<string, InFlight>()
if (typeof window !== 'undefined') {
  window.addEventListener('llave:private-state-invalidated', () => pendingByScope.clear())
}
const emptyCommand: CommandState = { command: null, busy: false, uncertain: false, error: null, notice: '' }

function pendingFor(scope: string) {
  const version = currentSessionVersion()
  for (const [role, attempt] of pendingByScope) {
    if (attempt.version !== version) pendingByScope.delete(role)
  }
  return pendingByScope.get(scope)
}

export function useCommissionCommand(scope: CommissionAccessScope, onSaved: () => void, onDenied: () => void, operation?: string) {
  const commandScope = operation ? `${scope}:${operation}` : scope
  const current = useCurrent()
  const [state, setState] = useState<CommandState>(() => {
    const attempt = pendingFor(commandScope)
    return attempt ? { ...emptyCommand, command: attempt.command, busy: !!attempt.request, uncertain: true } : emptyCommand
  })
  const stateRef = useRef(state)
  const set = useCallback((next: CommandState) => { stateRef.current = next; setState(next) }, [])

  const send = useCallback(async (attempt: InFlight) => {
    if (!current() || attempt.version !== currentSessionVersion() || attempt.request) return
    const { command } = attempt
    set({ ...emptyCommand, command, busy: true })
    attempt.request = commissionApi(scope, command.path, { method: command.method, body: command.body, idempotencyKey: command.key })
      .then(() => {
        if (pendingByScope.get(commandScope) === attempt) pendingByScope.delete(commandScope)
        if (!current()) return
        set({ ...emptyCommand, notice: 'Cambios guardados.' })
        onSaved()
      })
      .catch(cause => {
        const uncertain = !(cause instanceof ApiError) || cause.status >= 500 || cause.status === 408 || cause.status === 429
        if (!uncertain && pendingByScope.get(commandScope) === attempt) pendingByScope.delete(commandScope)
        if (!current()) return
        set({ ...emptyCommand, command, uncertain, error: cause })
        if (isDenied(cause)) onDenied()
      })
      .finally(() => { delete attempt.request })
    await attempt.request
  }, [scope, commandScope, current, set, onSaved, onDenied])

  useEffect(() => {
    const attempt = pendingFor(commandScope)
    if (!attempt?.request) return
    let active = true
    void attempt.request.then(() => {
      if (!active || !current()) return
      const pending = pendingFor(commandScope)
      set(pending ? { ...emptyCommand, command: pending.command, uncertain: true } : emptyCommand)
      if (!pending) onSaved()
    })
    return () => { active = false }
  }, [commandScope, current, onSaved, set])

  return {
    ...state,
    submit(path: string, body: CommandBody, method: Command['method'] = 'POST') {
      if (!current() || pendingFor(commandScope) || stateRef.current.busy) return
      const attempt = { version: currentSessionVersion(), command: { path, body: { ...body }, key: crypto.randomUUID(), method } }
      pendingByScope.set(commandScope, attempt)
      void send(attempt)
    },
    retry() {
      const attempt = pendingFor(commandScope)
      if (attempt) void send(attempt)
    },
    clearFeedback() {
      if (pendingFor(commandScope)) return
      set(emptyCommand)
    },
    reset() {
      if (pendingFor(commandScope)) return
      set(emptyCommand)
      onSaved()
    },
  }
}

export type CommandControl = ReturnType<typeof useCommissionCommand>
