import { HowItWorks } from './HowItWorks'
import { ProductLink } from './navigation'
import './ui/home-journey.css'

export function HomeJourney() {
  return <div className="home-journey">
    <HowItWorks />
    <section className="home-journey-passport" aria-label="Pasaporte">
      <div className="home-journey-passport-art" aria-hidden="true">
        <span className="home-journey-passport-label">MI VIAJE</span>
        <span className="home-journey-passport-engraving" />
        <span className="home-journey-passport-mark">LE</span>
        <span className="home-journey-passport-place">USHUAIA · ARGENTINA</span>
        <span className="home-journey-passport-stamp">54° S</span>
      </div>
      <div className="home-journey-passport-copy">
        <p className="eyebrow">TU PASAPORTE, A TU RITMO</p>
        <h2>Un viaje que deja huella.</h2>
        <p>En Mi viaje encontrás tus visitas verificadas, tu meta actual y los créditos disponibles. Usar créditos no borra tus visitas.</p>
        <ProductLink className="inline-link" href="/mi-viaje">Entrar a Mi viaje →</ProductLink>
      </div>
    </section>
  </div>
}
