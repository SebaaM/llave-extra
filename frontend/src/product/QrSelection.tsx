import { useCallback, useEffect, useRef, useState } from 'react'
import type { QrCoordinator } from './useQrContext'
import { privateSelectionMedia, selectionPageNumber } from './qr-context'
import { PrivatePhoto } from './PrivatePhoto'
import { ProductLink } from './navigation'
import { BenefitAction } from './BenefitAction'
import { NetworkCanvas } from './NetworkCanvas'
import { VisitResult } from './VisitResult'
import type { ConsumptionResult } from './api'

export function NetworkPage({ coordinator, receipt }: { coordinator?: QrCoordinator; receipt?: ConsumptionResult | null }) {
  return <main id="contenido">
    {receipt && <div className="content-width client-network-receipt"><VisitResult result={receipt} /></div>}
    {coordinator && coordinator.state.status !== 'none'
      ? <QrSelection coordinator={coordinator} />
      : <NetworkCanvas heading="Red Llave Extra" />}
  </main>
}

function SelectionPhoto({ path, name, coordinator }: { path: string | null; name: string; coordinator: QrCoordinator }) {
  const { missingMedia } = coordinator
  const missing = useCallback(() => { if (path) missingMedia(path) }, [path, missingMedia])
  return <PrivatePhoto path={path} alt={name} onDenied={coordinator.block} onMissing={missing} />
}

function QrSelection({ coordinator }: { coordinator: QrCoordinator }) {
  const { state } = coordinator
  const { collaborator, page } = state
  const ready = state.status === 'ready' && collaborator && page
  const previous = collaborator && page ? selectionPageNumber(page.previous, collaborator.id) : null
  const next = collaborator && page ? selectionPageNumber(page.next, collaborator.id) : null
  const content = useRef<HTMLElement>(null)
  const pageFocus = useRef(false)
  const [emptyNetwork, setEmptyNetwork] = useState<string | null>(null)
  useEffect(() => {
    if (!pageFocus.current || state.status === 'loading') return
    pageFocus.current = false
    const heading = content.current?.querySelector('h1')
    if (heading) { heading.tabIndex = -1; heading.focus() }
  }, [state.status, state.revision])
  const checkAvailability = (available: boolean) => {
    if (!collaborator || !page) return
    if (available || page.count === 0) {
      setEmptyNetwork(null)
    } else if (emptyNetwork !== collaborator.id) {
      // Si se retiró la última oferta entre ambas lecturas, ocultar y verificar una sola vez.
      setEmptyNetwork(collaborator.id)
      coordinator.loadPage(1)
    }
  }
  return <section ref={content} className="client-qr-selection">
    {ready ? <>
      <NetworkCanvas key={`${collaborator.id}:${state.revision}`} heading={`Recomendaciones de ${collaborator.name}`} folderId={collaborator.id} onSelectionChanged={() => coordinator.loadPage(1)} onAccessRevoked={coordinator.block} onAvailabilityChange={checkAvailability} />
      <div className="content-width client-network-benefits">
      <p>Esta selección se actualiza con los beneficios que elige quien te recomendó. Revisá las condiciones antes de visitar cada negocio.</p>
      {page.results.length && emptyNetwork !== collaborator.id ? <div className="product-provider-grid" key={state.revision}>{page.results.map(benefit => {
        const media = privateSelectionMedia(benefit.image_url, collaborator.id, benefit.provider.id, benefit.id) ?? privateSelectionMedia(benefit.provider.image_url, collaborator.id, benefit.provider.id)
        return <article className="product-provider-card" key={benefit.id}>
          <SelectionPhoto path={media && !state.missing.includes(media) ? media : null} name={`Imagen de ${benefit.provider.name}`} coordinator={coordinator} />
          <div><p className="eyebrow">{benefit.provider.name}</p><h2>{benefit.title}</h2>
            {benefit.description && <p>{benefit.description}</p>}{benefit.conditions && <p><strong>Condiciones:</strong> {benefit.conditions}</p>}
            {benefit.provider.address && <p><strong>Dirección:</strong> {benefit.provider.address}</p>}
            <BenefitAction folderId={collaborator.id} className="button button-dark benefit-card-action"
              item={{ provider: benefit.provider, benefit_id: benefit.id, benefit_title: benefit.title }}
              onDenied={coordinator.block} onSelectionChanged={() => coordinator.loadPage(state.pageNumber)} />
          </div>
        </article>
      })}</div> : <p role="status">Por ahora no hay beneficios disponibles en esta selección.</p>}
      {emptyNetwork !== collaborator.id && <nav className="catalog-pagination" aria-label="Páginas de recomendaciones">
        <button disabled={previous === null} onClick={() => { if (previous !== null) { pageFocus.current = true; coordinator.loadPage(previous) } }}>← Anterior</button>
        <span aria-live="polite">Página {state.pageNumber} · {page.count} beneficios</span>
        <button disabled={next === null} onClick={() => { if (next !== null) { pageFocus.current = true; coordinator.loadPage(next) } }}>Siguiente →</button>
      </nav>}
      </div>
    </> : <div className="content-width"><h1>{state.status === 'loading' || state.status === 'pending' ? 'Consultando tu selección…' : 'No pudimos mostrar esta selección.'}</h1>
      {state.error ? <p role="alert">{state.error}</p> : <p role="status">Comprobando los beneficios vigentes…</p>}
      {state.status !== 'loading' && <button className="button button-dark" onClick={coordinator.retry}>Reintentar selección</button>}
    </div>}
    <div className="content-width"><ProductLink className="inline-link" href="/beneficios">Explorar el catálogo general →</ProductLink></div>
  </section>
}
