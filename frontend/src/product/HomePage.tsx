import { ButtonLink } from './Layout'
import { ProductLink } from './navigation'
import { CatalogState } from './CatalogPages'
import { FeaturedBenefits } from './FeaturedBenefits'
import { useFeaturedCatalog } from './useFeaturedCatalog'
import { NetworkCanvas } from './NetworkCanvas'
import type { SiteSettings } from './admin/types'
import { defaultSiteSettings } from './useSiteSettings'
import { HomeBenefitPreview } from './HomeBenefitPreview'
import { HomeJourney } from './HomeJourney'
import { useCatalogCategories } from './useCatalogCategories'
import { CategoryChips } from './ui/CategoryChips'
import { EmptyState } from './ui/EmptyState'
import { catalogHref } from './catalog-query'
import { navigate } from './navigate'
import './ui/home.css'
import './ui/home-discover.css'

export function HomePage({ settings = defaultSiteSettings }: { settings?: SiteSettings }) {
  const { enabled, benefit, count, index, select, loading, error, retry } = useFeaturedCatalog()
  const categories = useCatalogCategories(enabled)
  return <main id="contenido" className="product-home">
    <section className="home-hero" aria-label="Inicio">
      <div className="content-width home-hero-grid">
        <div className="home-hero-copy">
          <p className="eyebrow">{settings.site_name.toUpperCase()} · DESCUBRÍ USHUAIA</p>
          <h1>{settings.home_title}</h1><p>{settings.home_description}</p>
          <div className="product-hero-actions">
            <ButtonLink href="/beneficios">Explorar beneficios <span aria-hidden="true">→</span></ButtonLink>
            <div className="home-hero-qr-links" role="group" aria-label="Opciones de QR">
              <ProductLink href="/referencia" className="button button-white">QR de recomendaciones</ProductLink>
              <ProductLink href="/consumo" className="button button-white">QR para validar una visita</ProductLink>
            </div>
          </div>
          <p className="home-hero-location">Ushuaia · Argentina</p>
        </div>
        <div className="home-hero-feature client-home-postcard">
          <span>BENEFICIO DESTACADO</span>
          <FeaturedBenefits benefit={enabled && !loading && !error ? benefit : undefined} count={count} index={index} onSelect={select}>
            <CatalogState enabled={enabled} loading={loading} error={error} retry={retry} />
            {enabled && !loading && !error && count === 0 && <EmptyState title="Pronto habrá nuevas ideas para tu visita." description="Mientras tanto, explorá las propuestas disponibles en el catálogo."><ButtonLink href="/beneficios">Explorar el catálogo</ButtonLink></EmptyState>}
          </FeaturedBenefits>
        </div>
      </div>
    </section>
    <section className="content-width home-category-bar" aria-label="Próxima parada">
      <h2>¿Qué te gustaría descubrir?</h2>
      {enabled ? <>
        <CategoryChips categories={categories.categories} value="" onChange={category => navigate(catalogHref({ category, search: '', page: 1 }))} />
        {categories.loading && <p role="status">Consultando categorías…</p>}
        {categories.error && <div role="status"><p>No pudimos cargar las categorías.</p><button type="button" onClick={categories.retry}>Reintentar categorías</button></div>}
      </> : <p>Las categorías estarán disponibles cuando puedas explorar el catálogo.</p>}
    </section>
    {enabled === true && <HomeBenefitPreview />}
    <HomeJourney />
    {enabled && <NetworkCanvas />}
    <section className="home-explore content-width" aria-label="Mapa">
      <div><p className="eyebrow">LA CIUDAD EN TU VIAJE</p><h2>Ushuaia, una parada a la vez.</h2><p>Explorá la ciudad y encontrá ideas para tu próxima visita. Podés usar beneficios sin recibir recomendaciones.</p><ButtonLink href="/beneficios">Ver catálogo completo ↗</ButtonLink></div>
      <div className="home-map"><iframe title="Mapa de Ushuaia" src="https://www.openstreetmap.org/export/embed.html?bbox=-68.36%2C-54.84%2C-68.25%2C-54.77&layer=mapnik" loading="lazy" referrerPolicy="no-referrer" /><p>Mapa general de Ushuaia © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a>. No indica la ubicación de los negocios.</p></div>
    </section>
  </main>
}
