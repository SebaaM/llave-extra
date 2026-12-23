import { ButtonLink } from './Layout'
import './ui/how-it-works.css'

export function HowItWorks({ variant = 'home' }: { variant?: 'home' | 'catalog' }) {
  const isCatalog = variant === 'catalog'

  return <section id="como-funciona" className="how-it-works client-how-it-works" aria-label={isCatalog ? 'Cómo funciona' : 'En tu recorrido'}>
    <div className="content-width">
      <h2>{isCatalog ? 'Cómo funciona' : 'Tu próxima parada, paso a paso.'}</h2>
      <ol className="client-journey-steps" aria-label="Pasos de tu recorrido">
        <li><div className="client-journey-step">
          <h3>Explorá beneficios</h3>
          <p>Consultá los beneficios sin crear una cuenta. El QR de recomendaciones es opcional: después de iniciar sesión, muestra lo que eligieron para vos, pero no valida una visita.</p>
        </div></li>
        <li><div className="client-journey-step">
          <h3>Visitá y validá</h3>
          <p>Si cumplís las condiciones del beneficio, validá la visita con el QR y el PIN del negocio desde una cuenta con email verificado. No necesitás una recomendación.</p>
        </div></li>
        <li><div className="client-journey-step">
          <h3>Sumá créditos</h3>
          <div>
            <p>Cada negocio suma una visita a tu progreso y acredita créditos una sola vez. Las visitas adicionales pueden quedar registradas sin nuevos créditos. Los créditos sirven para canjear en la tienda, pero el canje aún no está habilitado.</p>
            <ButtonLink href="/tienda" tone="dark">Conocer la tienda</ButtonLink>
          </div>
        </div></li>
      </ol>
    </div>
  </section>
}
