import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { ApiError, api, currentSessionVersion } from './api'
import { publicNetwork } from './catalog'
import type { NetworkItem, NetworkPage, Presentation } from './catalog'
import { BenefitAction } from './BenefitAction'
import { PublicPhoto } from './CatalogPages'
import { PrivatePhoto } from './PrivatePhoto'
import { NetworkPreview, PublicNetworkPreview } from './NetworkPreview'
import { networkGeometry } from './networkGeometry'
import './ui/network.css'
import { messageOf } from './shared'

function NetworkPhoto({ item, folderId, onDenied, onMissing }: { item: NetworkItem; folderId?: string; onDenied: () => void; onMissing: (path: string) => void }) {
  const path = item.provider.image_url
  const missing = useCallback(() => { if (path) onMissing(path) }, [path, onMissing])
  if (!path) {
    const initials = item.provider.name.trim().split(/\s+/).filter((word, i) => !i || !/^(del?|la|el|los|las|y)$/i.test(word)).slice(0, 2).map(word => word[0]).join('')
    return <div aria-hidden="true" className="network-node-photo network-monogram">{initials.toLocaleUpperCase('es')}</div>
  }
  return folderId
    ? <PrivatePhoto path={path} alt="" className="network-node-photo" onDenied={onDenied} onMissing={missing} />
    : <PublicPhoto path={path} alt="" name={item.provider.name} className="network-node-photo" />
}

const backgroundImage = { HARBOR: '/images/ushuaia-harbor.jpg', BEAGLE: '/images/ushuaia-beagle.jpg' }

export function NetworkCanvas({ heading, folderId, onSelectionChanged, onOpenProvider, onAccessRevoked, onAvailabilityChange }: { heading?: string; onSelectionChanged?: () => void; folderId?: string; onOpenProvider?: (id: string) => void; onAccessRevoked?: () => void; onAvailabilityChange?: (available: boolean) => void }) {
  const [page, setPage] = useState(1)
  const [response, setResponse] = useState<{ key: string; data: NetworkPage | null; error: string }>({ key: '', data: null, error: '' })
  const [paused, setPaused] = useState(false)
  const [hovered, setHovered] = useState(false)
  const [focusWithin, setFocusWithin] = useState(false)
  const [hidden, setHidden] = useState(document.visibilityState === 'hidden')
  const [reduced, setReduced] = useState(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false)
  const [revision, setRevision] = useState(0)
  const [mobile, setMobile] = useState(() => window.matchMedia?.('(max-width: 680px)').matches ?? false)
  const [view, setView] = useState<'network' | 'list'>(mobile ? 'list' : 'network')
  const section = useRef<HTMLElement>(null)
  const resizeFocus = useRef<string | null>(null)
  const [selection, setSelection] = useState<{ key: string; id: string } | null>(null)
  const [missingImages, setMissingImages] = useState<{ context: string; paths: string[] }>({ context: '', paths: [] })
  const sessionVersion = folderId ? currentSessionVersion() : 0
  const context = `${folderId ?? 'public'}:${sessionVersion}`
  const scope = `${context}:${revision}:`
  const key = `${scope}${page}`
  // Descartar la selección también si se vuelve luego a la página o carpeta anterior.
  if (selection && selection.key !== key) setSelection(null)
  const previewId = useId()
  const usePublicDialog = !folderId && typeof window.HTMLDialogElement?.prototype.showModal === 'function'
  const selectedButton = useRef<HTMLButtonElement | null>(null)
  const networkHeading = useRef<HTMLHeadingElement>(null)
  const Heading = heading ? 'h1' : 'h2'
  const wasPublicDialogOpen = useRef(false)
  const requestRef = useRef<AbortController | null>(null)
  const loading = response.key !== key
  const data = loading ? null : response.data
  const error = loading ? '' : response.error
  const revokedRef = useRef(onAccessRevoked)
  const availabilityRef = useRef(onAvailabilityChange)
  useEffect(() => { revokedRef.current = onAccessRevoked }, [onAccessRevoked])
  useEffect(() => { availabilityRef.current = onAvailabilityChange }, [onAvailabilityChange])

  useEffect(() => {
    const media = window.matchMedia?.('(max-width: 680px)')
    const change = () => {
      const focused = document.activeElement
      if (focused instanceof HTMLButtonElement && section.current?.contains(focused)) resizeFocus.current = focused.dataset.networkId ?? null
      setMobile(Boolean(media?.matches))
      setView(media?.matches ? 'list' : 'network')
    }
    media?.addEventListener('change', change)
    return () => media?.removeEventListener('change', change)
  }, [])
  useLayoutEffect(() => {
    const id = resizeFocus.current
    resizeFocus.current = null
    if (id) Array.from(section.current?.querySelectorAll<HTMLButtonElement>('button[data-network-id]') ?? []).find(button => button.dataset.networkId === id)?.focus()
  }, [view])

  useEffect(() => {
    const controller = new AbortController()
    requestRef.current = controller
    const availabilityChanged = availabilityRef.current
    // Las páginas públicas no envían JWT; la carpeta revalida su acceso privado.
    const request = folderId
      ? api<NetworkPage>(`/api/v1/folders/${encodeURIComponent(folderId)}/network/?page=${page}`, { signal: controller.signal })
      : publicNetwork(page, controller.signal)
    void request.then(result => {
      if (controller.signal.aborted || (folderId && sessionVersion !== currentSessionVersion())) return
      setResponse({ key, data: result, error: '' })
      // La ausencia de resultados en una página no prueba una selección vacía.
      if (folderId && (result.count === 0 || result.count > 0)) availabilityChanged?.(result.count > 0)
    }).catch(caught => {
      if (controller.signal.aborted || (folderId && sessionVersion !== currentSessionVersion())) return
      // Fijar centros o retirar ofertas puede hacer desaparecer la última página.
      if (page > 1 && caught instanceof ApiError && caught.status === 404) {
        setPage(1)
        setRevision(value => value + 1)
        return
      }
      setResponse({ key, data: null, error: messageOf(caught) })
      if (folderId && caught instanceof ApiError && [401, 403, 404].includes(caught.status)) revokedRef.current?.()
    })
    return () => controller.abort()
  }, [folderId, page, revision, key, sessionVersion])

  const denyMedia = useCallback(() => {
    if (!folderId || sessionVersion !== currentSessionVersion() || requestRef.current?.signal.aborted) return
    requestRef.current?.abort()
    setResponse({ key, data: null, error: 'El acceso a esta red ya no está disponible.' })
    revokedRef.current?.()
  }, [folderId, sessionVersion, key])
  const missingMedia = useCallback((path: string) => {
    if (!folderId || sessionVersion !== currentSessionVersion() || requestRef.current?.signal.aborted) return
    requestRef.current?.abort()
    // Un 404 puede ser un archivo ausente. Ocultar contenido y revalidar la red,
    // conservando ese archivo como ausente para no provocar reintentos en bucle.
    setMissingImages(previous => ({ context, paths: [...(previous.context === context ? previous.paths : []), path] }))
    setRevision(value => value + 1)
  }, [folderId, sessionVersion, context])
  const currentPage = response.key.startsWith(scope) ? response.data : null
  const centers = folderId ? currentPage?.centers ?? [] : []
  const nodes = [...centers, ...(data?.results ?? [])].map(item => missingImages.context === context && missingImages.paths.includes(item.provider.image_url ?? '')
    ? { ...item, provider: { ...item.provider, image_url: null } } : item)
  const selected = selection?.key === key ? nodes.find(item => item.provider.id === selection.id) : undefined
  const publicDialogOpen = usePublicDialog && Boolean(selected)
  useLayoutEffect(() => {
    const wasOpen = wasPublicDialogOpen.current
    wasPublicDialogOpen.current = publicDialogOpen
    if (!usePublicDialog || !wasOpen || publicDialogOpen) return
    // Public revalidation can remove both the dialog and its original button.
    const trigger = selectedButton.current
    if (trigger?.isConnected) trigger.focus({ preventScroll: true })
    else networkHeading.current?.focus()
  }, [publicDialogOpen, usePublicDialog])

  useEffect(() => {
    const visibility = () => { setHidden(document.visibilityState === 'hidden'); if (document.visibilityState === 'visible') setRevision(value => value + 1) }
    const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    const change = () => setReduced(motion?.matches ?? false)
    document.addEventListener('visibilitychange', visibility)
    motion?.addEventListener('change', change)
    return () => { document.removeEventListener('visibilitychange', visibility); motion?.removeEventListener('change', change) }
  }, [])
  // Mantener la presentación del servidor durante la carga, sin nodos anteriores.
  const presentation: Presentation = (response.key.startsWith(context + ':') ? response.data?.presentation : null) ?? { title: folderId ? 'Red de recomendaciones' : 'La red Llave Extra', layout: 'RADIAL', theme: 'SAND', background: 'BEAGLE', page_size: 12, interval_seconds: 10, city: 'Ushuaia' }
  const totalPages = data ? Math.max(1, Math.ceil((data.count - centers.length) / presentation.page_size)) : 1
  useEffect(() => {
    if (!data?.next || selected || paused || hovered || focusWithin || loading || hidden || reduced) return
    const timer = window.setTimeout(() => setPage(value => value + 1), presentation.interval_seconds * 1000)
    return () => window.clearTimeout(timer)
  }, [data, selected, paused, hovered, focusWithin, loading, hidden, reduced, presentation.interval_seconds])

  const perimeter = nodes.slice(centers.length)
  const { points, hubs, edges } = networkGeometry(perimeter.length, centers.length, mobile, presentation.layout)
  const slotCount = Math.min(presentation.page_size, (currentPage?.count ?? 0) - centers.length)
  const [highlight, setHighlight] = useState<string | null>(null)
  const activeIndex = nodes.findIndex(item => item.provider.id === highlight)
  const activePoint = activeIndex < centers.length ? hubs[activeIndex] : points[activeIndex - centers.length]
  const selectItem = (item: NetworkItem, button: HTMLButtonElement) => {
    selectedButton.current = button
    setSelection({ key, id: item.provider.id })
  }
  const closePreview = () => {
    wasPublicDialogOpen.current = false
    setSelection(null)
    // Restore focus in this event so the rotation stays paused until focus leaves.
    const trigger = selectedButton.current
    if (trigger?.isConnected) trigger.focus(usePublicDialog ? { preventScroll: true } : undefined)
    else if (usePublicDialog) networkHeading.current?.focus()
  }
  const refreshSelection = () => { setRevision(value => value + 1); onSelectionChanged?.() }
  const nodeButton = (item: NetworkItem) => {
    const isSelected = selected?.provider.id === item.provider.id
    return <button disabled={loading} data-network-id={item.provider.id}
      onMouseEnter={() => setHighlight(item.provider.id)} onMouseLeave={() => setHighlight(null)}
      onFocus={() => setHighlight(item.provider.id)} onBlur={() => setHighlight(null)} ref={button => { if (button && isSelected) selectedButton.current = button }} onClick={event => selectItem(item, event.currentTarget)} aria-label={`${item.provider.name}: ${item.benefit_title}`} aria-pressed={usePublicDialog ? undefined : isSelected} aria-haspopup={usePublicDialog ? 'dialog' : undefined} aria-controls={!usePublicDialog || isSelected ? previewId : undefined}>
      <NetworkPhoto key={`${key}:${item.provider.id}`} item={item} folderId={folderId} onDenied={denyMedia} onMissing={missingMedia} /><span>{item.provider.name}</span>
    </button>
  }
  return <section ref={section} className={`network-section network-${presentation.theme.toLowerCase()}`} aria-label={presentation.title} onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)} onFocusCapture={() => setFocusWithin(true)} onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocusWithin(false) }}>
    <div className="content-width network-heading">
      <div>
        <Heading ref={networkHeading} tabIndex={usePublicDialog ? -1 : undefined}>{heading ?? presentation.title}</Heading>
        {heading && currentPage && presentation.title !== heading && presentation.title !== 'Recomendaciones' &&
          <p className="network-subtitle">{presentation.title}</p>}
        <p>Elegí un comercio para ver su beneficio.{view === 'network' && ' Las conexiones no indican distancias.'}</p>
      </div>
      <button className="network-toggle" onClick={() => setView(view === 'network' ? 'list' : 'network')}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          {view === 'network' ? <path d="M3 5h3m3 0h12M3 12h3m3 0h12M3 19h3m3 0h12" /> : <>
            <path d="M7 10l9-5m-9 8 9 5m2-10v8" /><circle cx="5" cy="12" r="3" /><circle cx="18" cy="5" r="3" /><circle cx="18" cy="19" r="3" />
          </>}
        </svg>
        {view === 'network' ? 'Ver lista' : 'Ver red'}
      </button>
    </div>
    <div className="network-scene" hidden={view !== 'network' || (!loading && !nodes.length)}
      style={{ backgroundImage: `url(${backgroundImage[presentation.background]})` }}>
      <div className="network-board" data-compact={mobile} data-many={perimeter.length > 9}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" className="network-lines">
          {edges.map(({ from, to, kind }, index) =>
            <line key={index} className={`network-${kind}`} data-lit={from === activePoint || to === activePoint}
              vectorEffect="non-scaling-stroke" x1={from.x} y1={from.y} x2={to.x} y2={to.y} />)}
        </svg>
        {view === 'network' && (centers.length
          ? hubs.map(({ x, y }, index) => <div key={nodes[index].provider.id} className="network-hub" style={{ left: x + '%', top: y + '%' }}>
              {nodeButton(nodes[index])}
            </div>)
          : <div className="network-center"><img src="/logo-llave-extra.png" alt="Llave Extra" /></div>)}
        {Array.from({ length: slotCount }, (_, index) => {
          const point = points[index]
          return point
            ? <div key={index} className="network-slot" style={{ left: point.x + '%', top: point.y + '%' }}>
                {view === 'network' && nodeButton(perimeter[index])}
              </div>
            : <div key={index} className="network-slot" hidden />
        })}
      </div>
    </div>
    {view === 'list' && <ul className="content-width client-network-list" aria-label="Negocios de esta página">
      {nodes.map((item, index) => <li key={`${key}:${item.provider.id}`} data-center={index < centers.length}>
        {nodeButton(item)}
        {!loading && <BenefitAction item={item} folderId={folderId} className="benefit-title-link"
          onDenied={denyMedia} onSelectionChanged={refreshSelection}>{item.benefit_title}</BenefitAction>}
      </li>)}
    </ul>}
    <div className="content-width network-controls"><div>{loading ? <span role="status">Cargando red…</span> : error ? <span role="alert">{error} <button onClick={() => setRevision(value => value + 1)}>Reintentar</button></span> : data?.count === 0 ? <span>Pronto habrá negocios con beneficios para mostrar.</span> : <span>Página {page} de {totalPages} · {data?.count ?? 0} negocios</span>}</div><div hidden={!loading && totalPages <= 1}><button disabled={loading || page <= 1} onClick={() => setPage(value => value - 1)} aria-label="Página anterior">←</button><button onClick={() => setPaused(value => !value)} aria-pressed={paused}>{paused ? 'Reanudar' : 'Pausar'}</button><button disabled={loading || !data?.next} onClick={() => setPage(value => value + 1)} aria-label="Página siguiente">→</button></div></div>
    {usePublicDialog
      ? selected && <PublicNetworkPreview key={`${key}:${selected.provider.id}`} id={previewId} item={selected} onClose={closePreview} />
      : <div className="content-width" id={previewId}>{selected && <NetworkPreview key={`${key}:${selected.provider.id}`} item={selected} folderId={folderId}
        onSelectionChanged={refreshSelection}
        onOpenProvider={onOpenProvider ? id => { setSelection(null); onOpenProvider(id) } : undefined} onClose={closePreview} onDenied={denyMedia} onMissing={missingMedia} />}</div>}
  </section>
}
