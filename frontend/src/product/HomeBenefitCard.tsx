import { useId, useLayoutEffect, useRef, useState } from 'react'
import { PublicPhoto } from './CatalogPages'
import { calendarDate } from './catalog'
import type { PublicBenefit } from './catalog'
import { ProductLink } from './navigation'
import { navigate } from './navigate'
import './ui/home-benefit-card.css'

const explicitSaving = /^(?:(hasta)\s+)?(\d{1,3}(?:[.,]\d{1,2})?)\s*%\s+de\s+(descuento|bonificaci[oó]n)(?=\s|[.,;:!?]|$)/iu

function benefitSaving(benefit: PublicBenefit) {
  const published = [benefit.title, benefit.description, benefit.conditions].filter(text => text.includes('%'))
  const savings = published.map(text => {
    const trimmed = text.trim()
    const match = explicitSaving.exec(trimmed)
    if (!match) return null
    const remainder = trimmed.slice(match[0].length)
    const rate = Number(match[2].replace(',', '.'))
    if (rate <= 0 || rate > 100 || remainder.includes('%') || /^\s+no\b/iu.test(remainder)) return null
    return { rate, amount: `${match[2]}%`, upTo: Boolean(match[1]), label: /^descuento$/iu.test(match[3]) ? 'de descuento' : 'de bonificación' }
  })
  const first = savings[0]
  return first && savings.every(saving => saving?.rate === first.rate && saving.upTo === first.upTo) ? first : null
}

export function HomeBenefitCard({ benefit }: { benefit: PublicBenefit }) {
  const dialogId = useId()
  const titleId = useId()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const saving = benefitSaving(benefit)
  const href = `/beneficios/${benefit.id}`
  const photo = {
    path: benefit.image_url ?? benefit.provider.image_url,
    alt: `Imagen de ${benefit.provider.name}`,
    name: benefit.provider.name,
  }
  const category = benefit.provider.category || 'Beneficio local'
  const close = () => dialogRef.current?.close()
  useLayoutEffect(() => {
    const dialog = dialogRef.current
    if (open && dialog && !dialog.open) dialog.showModal()
  }, [open])

  return <article className="catalog-card client-benefit-card home-benefit-card">
    <PublicPhoto {...photo} />
    <div className="catalog-card-copy">
      <span>{category}{benefit.demo && ' · Ejemplo'}</span>
      <div className={saving ? 'home-benefit-lead has-saving' : 'home-benefit-lead'}>
        {saving && <p className="home-benefit-saving">
          {saving.upTo && <span>Hasta</span>}
          <strong>{saving.amount}</strong>
          <span>{saving.label}</span>
        </p>}
        <div><h3>{benefit.title}</h3><p className="client-benefit-provider">{benefit.provider.name}</p></div>
      </div>
      {benefit.conditions && <p className="catalog-card-conditions">{benefit.conditions}</p>}
      <button ref={triggerRef} type="button" className="catalog-card-link home-benefit-action" aria-label={`Ver beneficio: ${benefit.title}`} aria-haspopup="dialog" aria-controls={dialogId} onClick={() => {
        const dialog = dialogRef.current
        if (!dialog || typeof dialog.showModal !== 'function') { navigate(href); return }
        setOpen(true)
      }}>Ver beneficio <span aria-hidden="true">→</span></button>
    </div>
    <dialog ref={dialogRef} id={dialogId} className="home-benefit-dialog" aria-labelledby={titleId}
      onClick={event => { if (event.target === event.currentTarget) close() }}
      onClose={() => { setOpen(false); triggerRef.current?.focus({ preventScroll: true }) }}>
      {open && <div className="home-benefit-dialog-inner">
        <button type="button" className="home-benefit-dialog-close" aria-label="Cerrar detalle" onClick={close}>
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d="m6 6 12 12M6 18 18 6" /></svg>
        </button>
        {photo.path && <PublicPhoto {...photo} className="home-benefit-dialog-photo" />}
        <div className="home-benefit-dialog-copy">
          <p className="eyebrow">{category}{benefit.demo && ' · Ejemplo'}</p>
          <h2 id={titleId}>{benefit.title}</h2>
          <p className="home-benefit-dialog-provider">{benefit.provider.name}</p>
          {benefit.description.trim() && benefit.description.trim() !== benefit.conditions.trim() && <p>{benefit.description}</p>}
          {benefit.conditions && <div className="home-benefit-dialog-terms"><h3>Condiciones</h3><p>{benefit.conditions}</p></div>}
          {(benefit.valid_from || benefit.valid_until) && <p>Vigencia: {calendarDate(benefit.valid_from) ?? 'sin inicio definido'} — {calendarDate(benefit.valid_until) ?? 'sin cierre definido'}</p>}
          <ProductLink className="button button-dark" href={href}>Ver ficha completa <span aria-hidden="true">→</span></ProductLink>
        </div>
      </div>}
    </dialog>
  </article>
}
