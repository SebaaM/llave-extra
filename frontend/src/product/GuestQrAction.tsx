import { useEffect, useId, useRef } from 'react'
import type { MouseEvent } from 'react'
import { ProductLink } from './navigation'
import { navigate } from './navigate'
import { ScanIcon } from './navigation/ScanIcon'

export type GuestAccessPath = '/registro' | '/ingresar'

export function GuestQrAction({ onAccess, onLoginPage }: { onAccess: (path: GuestAccessPath) => void; onLoginPage: boolean }) {
  const dialogId = useId()
  const titleId = useId()
  const descriptionId = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const continuing = useRef(false)
  const close = () => dialog.current?.close()

  useEffect(() => {
    const media = window.matchMedia?.('(max-width: 680px)')
    const closeOnDesktop = () => {
      if (media && !media.matches && dialog.current?.open) dialog.current.close()
    }
    media?.addEventListener?.('change', closeOnDesktop)
    return () => media?.removeEventListener?.('change', closeOnDesktop)
  }, [])

  const open = () => {
    const element = dialog.current
    if (!element || typeof element.showModal !== 'function') {
      onAccess('/registro')
      navigate('/registro')
      return
    }
    if (element.open) return
    trigger.current?.focus({ preventScroll: true })
    element.showModal()
    title.current?.focus({ preventScroll: true })
  }

  const follow = (event: MouseEvent<HTMLAnchorElement>, path: GuestAccessPath) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    continuing.current = true
    onAccess(path)
    close()
  }

  return <>
    <button ref={trigger} type="button" className="product-quick-action guest-qr-fab" aria-label="Usar un QR" aria-haspopup="dialog" aria-controls={dialogId} onClick={open}>
      <ScanIcon /><span aria-hidden="true">QR</span>
    </button>
    <dialog ref={dialog} id={dialogId} className="guest-qr-dialog" aria-labelledby={titleId} aria-describedby={descriptionId}
      onCancel={event => { event.preventDefault(); close() }}
      onClose={() => {
        if (!continuing.current) trigger.current?.focus({ preventScroll: true })
        continuing.current = false
      }}>
      <button type="button" className="guest-qr-dialog-close" aria-label="Cerrar" onClick={close}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M6 18 18 6" /></svg>
      </button>
      <span className="guest-qr-dialog-icon"><ScanIcon /></span>
      <h2 ref={title} id={titleId} tabIndex={-1}>Creá una cuenta para usar el QR</h2>
      <p id={descriptionId}>Con una cuenta de Cliente podés escanear un QR de recomendaciones o validar una visita.</p>
      <div className="guest-qr-dialog-actions">
        <ProductLink className="button button-dark" href="/registro" onClick={event => follow(event, '/registro')}>Crear mi cuenta</ProductLink>
        {!onLoginPage && <ProductLink className="button button-ghost" href="/ingresar" onClick={event => follow(event, '/ingresar')}>Ya tengo cuenta</ProductLink>}
      </div>
    </dialog>
  </>
}
