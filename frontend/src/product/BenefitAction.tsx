import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { api, ApiError, currentSessionVersion, type PrivateBenefitDetail } from './api'
import type { NetworkItem } from './catalog'
import { BenefitSheet } from './CatalogPages'
import { ProductLink } from './navigation'
import { PrivatePhoto } from './PrivatePhoto'
import { privateSelectionMedia } from './qr-context'
import { BenefitContact } from './BenefitContact'

type Props = {
  item: NetworkItem
  folderId?: string
  onDenied?: () => void
  onSelectionChanged?: () => void
  className?: string
  children?: string
}

export function BenefitAction({ item, folderId, children = 'Ver beneficio completo', className = 'button button-dark', ...callbacks }: Props) {
  if (!folderId) return <ProductLink className={className} href={`/beneficios/${encodeURIComponent(item.benefit_id)}`}>{children}</ProductLink>
  return <PrivateAction key={`${folderId}:${item.provider.id}:${item.benefit_id}:${currentSessionVersion()}`}
    {...callbacks} item={item} folderId={folderId} className={className}>{children}</PrivateAction>
}

function PrivateAction({ item, folderId, className, children, onDenied, onSelectionChanged }: Props & { folderId: string }) {
  const { provider, benefit_id: id } = item
  const button = useRef<HTMLButtonElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const request = useRef<AbortController | null>(null)
  const [detail, setDetail] = useState<PrivateBenefitDetail | 'loading' | 'error' | null>(null)
  const open = detail !== null

  useEffect(() => () => request.current?.abort(), [])
  useLayoutEffect(() => {
    const node = dialog.current
    if (!open || !node || node.open) return
    if (typeof node.showModal === 'function') node.showModal()
    else node.open = true
    node.querySelector('button')?.focus({ preventScroll: true })
  }, [open])

  function close() {
    request.current?.abort()
    if (dialog.current?.open && typeof dialog.current.close === 'function') dialog.current.close()
    setDetail(null)
    button.current?.focus({ preventScroll: true })
  }

  async function load() {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    const version = currentSessionVersion()
    const current = () => !controller.signal.aborted && version === currentSessionVersion()
    setDetail('loading')
    try {
      const benefit = await api<PrivateBenefitDetail>(
        `/api/v1/folders/${encodeURIComponent(folderId)}/providers/${encodeURIComponent(provider.id)}/benefits/${encodeURIComponent(id)}/`,
        { signal: controller.signal },
      )
      if (current()) setDetail(benefit.id === id ? benefit : 'error')
    } catch (error) {
      if (!current()) return
      if (error instanceof ApiError && [401, 403, 404].includes(error.status)) {
        close()
        if (error.status === 404) onSelectionChanged?.()
        else onDenied?.()
      } else setDetail('error')
    }
  }

  const benefit = detail && typeof detail === 'object' ? detail : null
  const recorded = useRef(false)
  useEffect(() => {
    if (!open) recorded.current = false
    if (!benefit || recorded.current) return
    recorded.current = true
    void api("/api/v3/consumptions/activity/view/", { method: "POST", body: { event_key: crypto.randomUUID(), benefit_id: benefit.id, folder_id: folderId } }).catch(() => {})
  }, [benefit, folderId, open])
  const photo = benefit && (privateSelectionMedia(benefit.image_url, folderId, provider.id, id)
    ?? privateSelectionMedia(provider.image_url, folderId, provider.id))
  return <>
    <button type="button" ref={button} className={className} aria-haspopup="dialog" onClick={load}>{children}</button>
    {open && <dialog ref={dialog} className="benefit-dialog" aria-label={benefit?.title ?? item.benefit_title}
      onCancel={event => { event.preventDefault(); close() }}
      onClick={event => { if (event.target === event.currentTarget) close() }}>
      <div className="benefit-dialog-body">
        <button type="button" className="benefit-dialog-close" aria-label="Cerrar detalle" onClick={close}>×</button>
        {detail === 'loading' && <p role="status">Consultando beneficio…</p>}
        {detail === 'error' && <div role="alert"><p>No pudimos cargar el beneficio.</p>
          <button type="button" className="button button-dark" onClick={load}>Volver a intentar</button></div>}
        {benefit && <BenefitSheet benefit={{ ...benefit, provider: benefit.provider ?? provider }} photo={<PrivatePhoto path={photo}
          alt={`Imagen de ${provider.name}`} className="client-detail-photo" onDenied={onDenied} onMissing={onSelectionChanged} />} />}
        {benefit?.contact_enabled && benefit.provider && <BenefitContact folderId={folderId} benefitId={benefit.id}
          title={benefit.title} provider={benefit.provider} onDenied={() => { close(); onDenied?.() }}
          onSelectionChanged={() => { close(); onSelectionChanged?.() }} />}
      </div>
    </dialog>}
  </>
}
