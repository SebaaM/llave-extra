import { useEffect, useRef, useState } from 'react'
import { ApiError, api, currentSessionVersion, type Provider } from './api'
import { benefitContactHref } from './contactLinks'

type Channel = 'WHATSAPP' | 'EMAIL'
type Body = { folder_id: string; benefit_id: string; channel: Channel; contact_version: string }
type Pending = { body: Body; key: string }
type ContactResult = { recorded: true; contact_event_id: string }
type Props = {
  folderId: string
  benefitId: string
  title: string
  provider: Provider
  onDenied?: () => void
  onSelectionChanged?: () => void
  navigate?: (href: string) => void
}

// Operations survive an uncertain response and reopening the same detail in this session.
// No destination, title or contact result is retained here.
const pendingContacts = new Map<string, Pending>()
let pendingSession = -1

export function BenefitContact({ folderId, benefitId, title, provider, onDenied, onSelectionChanged,
  navigate = href => window.location.assign(href) }: Props) {
  const session = currentSessionVersion()
  const context = `${folderId}:${benefitId}`
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(() => pendingSession === session ? pendingContacts.get(context) : undefined)
  const inFlight = useRef(false)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    if (pendingSession !== session) {
      pendingContacts.clear()
      pendingSession = session
    }
    return () => { mounted.current = false }
  }, [session])

  const destinations = {
    WHATSAPP: provider.contact_whatsapp ?? '',
    EMAIL: provider.contact_email ?? '',
  }
  const version = provider.contact_version

  async function contact(channel: Channel) {
    if (inFlight.current || !version || currentSessionVersion() !== session) return
    inFlight.current = true
    const command = pendingContacts.get(context) ?? pending ?? {
      body: { folder_id: folderId, benefit_id: benefitId, channel, contact_version: version },
      key: crypto.randomUUID(),
    }
    pendingContacts.set(context, command)
    setPending(command)
    setBusy(true)
    setError('')
    const current = () => mounted.current && currentSessionVersion() === session
    try {
      const result = await api<ContactResult>('/api/v3/consumptions/contacts/', {
        method: 'POST', body: command.body, idempotencyKey: command.key,
      })
      if (currentSessionVersion() !== session) return
      if (!result.recorded || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(result.contact_event_id)) {
        throw new Error('Respuesta de contacto inválida')
      }
      if (!current() || pendingContacts.get(context)?.key !== command.key) return
      if (command.body.contact_version !== version) {
        pendingContacts.delete(context)
        setPending(undefined)
        setError('El contacto cambió. Volvé a consultar el beneficio.')
        onSelectionChanged?.()
        return
      }
      const href = benefitContactHref(command.body.channel, destinations[command.body.channel], title, result.contact_event_id)
      if (!href) {
        pendingContacts.delete(context)
        setPending(undefined)
        setError('El canal de contacto no está disponible.')
        onSelectionChanged?.()
        return
      }
      navigate(href)
      if (pendingContacts.get(context)?.key === command.key) pendingContacts.delete(context)
      setPending(undefined)
    } catch (caught) {
      if (currentSessionVersion() !== session) return
      const uncertain = !(caught instanceof ApiError) || caught.status >= 500 || [408, 429].includes(caught.status)
      if (!uncertain && pendingContacts.get(context)?.key === command.key) pendingContacts.delete(context)
      if (!current()) return
      if (!uncertain) setPending(undefined)
      if (caught instanceof ApiError && [401, 403].includes(caught.status)) onDenied?.()
      else if (caught instanceof ApiError && [400, 404, 409].includes(caught.status)) {
        setError('Volvé a consultar el beneficio y sus canales disponibles.')
        onSelectionChanged?.()
      } else setError('No pudimos confirmar el contacto. Reintentá para continuar.')
    } finally {
      inFlight.current = false
      if (current()) setBusy(false)
    }
  }

  if (!version || (!destinations.WHATSAPP && !destinations.EMAIL && !pending)) return null
  return <section aria-label="Contactar al negocio" className="benefit-contact">
    <h2>Contactar al negocio</h2>
    <p>Te preparamos un mensaje que podés editar antes de enviarlo.</p>
    <div className="client-location-links">
      {destinations.WHATSAPP && <button type="button" className="button button-dark" disabled={busy || !!pending}
        onClick={() => void contact('WHATSAPP')}>Contactar por WhatsApp</button>}
      {destinations.EMAIL && <button type="button" className="button button-dark" disabled={busy || !!pending}
        onClick={() => void contact('EMAIL')}>Contactar por correo</button>}
      {pending && !busy && <button type="button" className="button button-dark"
        onClick={() => void contact(pending.body.channel)}>Reintentar contacto</button>}
    </div>
    {busy && <p role="status">Confirmando contacto…</p>}
    {error && <p role="alert">{error}</p>}
  </section>
}
