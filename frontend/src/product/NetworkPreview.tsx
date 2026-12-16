import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { MouseEvent } from 'react'
import type { NetworkItem } from './catalog'
import { PublicPhoto } from './CatalogPages'
import { PrivatePhoto } from './PrivatePhoto'
import { api, ApiError, currentSessionVersion } from './api'
import { ProductLink } from './navigation'
import './ui/network-preview-dialog.css'

function PublicBenefitLink({ id }: { id: string }) {
  return <ProductLink className="button button-dark" href={`/beneficios/${encodeURIComponent(id)}`}>Ver beneficio y condiciones</ProductLink>
}

function isBackdrop(event: MouseEvent<HTMLDialogElement>) {
  if (event.target !== event.currentTarget) return false
  const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect()
  return event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom
}

export function PublicNetworkPreview({ id, item, onClose }: { id: string; item: NetworkItem; onClose: () => void }) {
  const titleId = useId()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const startedOnBackdrop = useRef(false)
  const { provider } = item
  const close = () => dialogRef.current?.close()

  useLayoutEffect(() => {
    const dialog = dialogRef.current
    if (!dialog || dialog.open) return
    dialog.showModal()
    heading.current?.focus({ preventScroll: true })
  }, [])

  return <dialog ref={dialogRef} id={id} className="network-preview-dialog" aria-labelledby={titleId}
    onPointerDown={event => { startedOnBackdrop.current = event.button === 0 && isBackdrop(event) }}
    onClick={event => {
      if (startedOnBackdrop.current && isBackdrop(event)) close()
      startedOnBackdrop.current = false
    }}
    onCancel={event => { event.preventDefault(); close() }}
    onClose={onClose}>
    <div className="network-preview-dialog-inner">
      <button type="button" className="network-preview-dialog-close" aria-label="Cerrar vista previa" onClick={close}>
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d="m6 6 12 12M6 18 18 6" /></svg>
      </button>
      {provider.image_url && <PublicPhoto path={provider.image_url} alt={`Imagen de ${provider.name}`} name={provider.name} className="network-preview-dialog-photo" />}
      <div className="network-preview-dialog-copy">
        <h3 ref={heading} tabIndex={-1} id={titleId}>{provider.name}</h3>
        <p className="network-preview-dialog-category">{provider.category || 'Beneficio local'}{provider.demo && ' · Ejemplo'}</p>
        <p>{item.benefit_title}</p>
        <PublicBenefitLink id={item.benefit_id} />
      </div>
    </div>
  </dialog>
}

type PrivateBenefit = { id: string; title: string; description: string; conditions: string }

function PrivateBenefits({ folderId, providerId, onDenied, onSelectionChanged }: { folderId: string; providerId: string; onSelectionChanged?: () => void; onDenied?: () => void }) {
  const [benefits, setBenefits] = useState<PrivateBenefit[] | null>(null)
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>('idle')
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])

  async function load() {
    const version = currentSessionVersion()
    const controller = new AbortController()
    request.current = controller
    const current = () => !controller.signal.aborted && version === currentSessionVersion()
    setStatus('loading')
    try {
      const results = await api<PrivateBenefit[]>(
        `/api/v1/folders/${encodeURIComponent(folderId)}/providers/${encodeURIComponent(providerId)}/benefits/`,
        { signal: controller.signal },
      )
      if (current()) setBenefits(results)
    } catch (error) {
      if (!current()) return
      if (error instanceof ApiError && error.status === 404) onSelectionChanged?.()
      else if (error instanceof ApiError && [401, 403].includes(error.status)) onDenied?.()
      else setStatus('error')
    }
  }

  return benefits ? <div aria-live="polite">
    {benefits.length ? benefits.map(benefit => <div key={benefit.id}>
      <strong>{benefit.title}</strong>
      {benefit.description && <p>{benefit.description}</p>}
      {benefit.conditions && <p>{benefit.conditions}</p>}
    </div>) : <p>Este negocio ya no tiene beneficios vigentes en la selección.</p>}
  </div> : <>
    {status === 'error' && <p role="alert">No pudimos cargar los beneficios. Volvé a intentarlo.</p>}
    <button className="button button-dark" disabled={status === 'loading'} onClick={load}>
      {status === 'loading' ? 'Consultando beneficios…' : 'Ver beneficios de este negocio'}
    </button>
  </>
}

export function NetworkPreview({ item, folderId, onOpenProvider, onClose, onDenied, onMissing, onSelectionChanged }: {
  item: NetworkItem; folderId?: string; onOpenProvider?: (id: string) => void; onClose: () => void
  onSelectionChanged?: () => void; onDenied?: () => void; onMissing?: (path: string) => void
}) {
  const titleId = useId()
  const heading = useRef<HTMLHeadingElement>(null)
  const path = item.provider.image_url
  const missingMedia = useCallback(() => { if (path) onMissing?.(path) }, [path, onMissing])
  useEffect(() => { heading.current?.focus() }, [item.provider.id])
  return <section className="client-network-preview" aria-label={`Vista previa de ${item.provider.name}`} aria-describedby={titleId}>
    {folderId
      ? <PrivatePhoto path={path} alt={`Imagen de ${item.provider.name}`} onDenied={onDenied} onMissing={missingMedia} />
      : <PublicPhoto path={item.provider.image_url} alt={`Imagen de ${item.provider.name}`} name={item.provider.name} />}
    <div className="client-network-preview-copy">
      <p className="eyebrow">{item.provider.category || 'BENEFICIO LOCAL'}{item.provider.demo && ' · DATO DEMO'}</p>
      <h3 ref={heading} tabIndex={-1} id={titleId}>{item.provider.name}</h3>
      <p>{item.benefit_title}</p>
      <div className="client-network-preview-actions">
        {folderId
          ? onOpenProvider
            ? <button className="button button-dark" onClick={() => onOpenProvider(item.provider.id)}>Ver beneficios de este negocio</button>
            : <PrivateBenefits folderId={folderId} providerId={item.provider.id} onDenied={onDenied} onSelectionChanged={onSelectionChanged} />
          : <PublicBenefitLink id={item.benefit_id} />}
        <button onClick={onClose}>Cerrar vista previa</button>
      </div>
    </div>
  </section>
}
