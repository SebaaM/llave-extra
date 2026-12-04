import { CatalogState } from './CatalogPages'
import { HomeBenefitCard } from './HomeBenefitCard'
import { EmptyState } from './ui/EmptyState'
import { ProductLink } from './navigation'
import { useHomeProposals } from './useHomeProposals'
import './ui/home-preview.css'

export function HomeBenefitPreview() {
  const { enabled, benefits, loading, error, retry } = useHomeProposals()

  return <section className="content-width home-preview" aria-labelledby="home-preview-title">
    <div className="home-preview-heading">
      <div>
        <p className="eyebrow">PROPUESTAS PARA DESCUBRIR</p>
        <h2 id="home-preview-title">Beneficios para disfrutar Ushuaia</h2>
      </div>
      <ProductLink className="home-preview-all" href="/beneficios">Ver todos los beneficios <span aria-hidden="true">↗</span></ProductLink>
    </div>

    <CatalogState enabled={enabled} loading={loading} error={error} retry={retry} />
    {enabled && !loading && !error && (benefits.length
      ? <div className="home-preview-grid">{benefits.map(benefit => <HomeBenefitCard key={benefit.id} benefit={benefit} />)}</div>
      : <EmptyState title="Todavía no hay beneficios publicados." description="Volvé pronto para descubrir nuevas propuestas de la ciudad." />)}
  </section>
}
