import { PublicPhoto } from './CatalogPages'
import type { PublicBenefit } from './catalog'
import { ProductLink } from './navigation'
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
  const saving = benefitSaving(benefit)
  const href = `/beneficios/${benefit.id}`
  const photo = {
    path: benefit.image_url ?? benefit.provider.image_url,
    alt: `Imagen de ${benefit.provider.name}`,
    name: benefit.provider.name,
  }
  const category = benefit.provider.category || 'Beneficio local'
  return <article className="benefit-tile">
    <ProductLink href={href} aria-label={`Ver beneficio: ${benefit.title}`} className="catalog-card client-benefit-card home-benefit-card">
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
        <strong className="catalog-card-link">Ver beneficio completo <span aria-hidden="true">→</span></strong>
      </div>
    </ProductLink>
  </article>
}
