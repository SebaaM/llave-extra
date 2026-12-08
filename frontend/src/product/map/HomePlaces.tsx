import { useEffect, useRef, useState } from 'react'
import { catalogMapPlaces, safeExternal } from '../catalog'
import type { PublicMapPlace } from '../catalog'
import { ButtonLink } from '../Layout'
import { PlacesMap } from './PlacesMap'

type PlacesState = { places: PublicMapPlace[]; loading: boolean; error: boolean }
const initialState: PlacesState = { places: [], loading: true, error: false }

function directions({ latitude, longitude }: PublicMapPlace) {
  return `https://www.google.com/maps/dir/?${new URLSearchParams({ api: '1', destination: `${latitude},${longitude}` })}`
}

export function HomePlaces() {
  const area = useRef<HTMLDivElement>(null)
  const detail = useRef<HTMLDivElement>(null)
  const [near, setNear] = useState(() => typeof IntersectionObserver === 'undefined')
  const [request, setRequest] = useState(0)
  const [state, setState] = useState(initialState)
  const [selectedId, setSelectedId] = useState('')

  useEffect(() => {
    if (near || !area.current) return
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) setNear(true)
    }, { rootMargin: '240px' })
    observer.observe(area.current)
    return () => observer.disconnect()
  }, [near])

  useEffect(() => {
    if (!near) return
    const controller = new AbortController()
    catalogMapPlaces(controller.signal).then(
      response => {
        if (controller.signal.aborted) return
        const results = response?.results
        const valid = Array.isArray(results) && results.every(place => {
          return Number.isFinite(place?.latitude) && Math.abs(place.latitude) <= 90
            && Number.isFinite(place.longitude) && Math.abs(place.longitude) <= 180
        })
        setState(valid ? { places: results, loading: false, error: false } : { places: [], loading: false, error: true })
      },
      () => { if (!controller.signal.aborted) setState({ places: [], loading: false, error: true }) },
    )
    return () => controller.abort()
  }, [near, request])

  useEffect(() => {
    if (!near) return
    const revalidate = () => {
      if (document.visibilityState === 'visible') setRequest(previous => previous + 1)
    }
    window.addEventListener('focus', revalidate)
    window.addEventListener('pageshow', revalidate)
    document.addEventListener('visibilitychange', revalidate)
    return () => {
      window.removeEventListener('focus', revalidate)
      window.removeEventListener('pageshow', revalidate)
      document.removeEventListener('visibilitychange', revalidate)
    }
  }, [near])

  const selected = state.places.find(place => place.id === selectedId)
  const website = safeExternal(selected?.website)
  return <div ref={area} className="home-places">
    {state.loading ? <p role={near ? 'status' : undefined}>Consultando comercios en el mapa…</p>
      : state.error ? <div className="places-empty"><p role="status">No pudimos cargar los comercios del mapa.</p><button type="button" className="button button-ghost" onClick={() => { setState(initialState); setRequest(previous => previous + 1) }}>Reintentar</button></div>
      : state.places.length === 0 ? <div className="places-empty"><p role="status">Por ahora no hay comercios disponibles en el mapa.</p><ButtonLink href="/beneficios">Explorar beneficios</ButtonLink></div>
      : <>
        <div className="home-places-layout">
          <PlacesMap points={state.places} onSelect={setSelectedId} />
          <div className="places-detail" aria-live="polite" tabIndex={-1} ref={detail}>
            {selected ? <>
              <h3>{selected.name}</h3>
              {selected.category && <p className="places-category">{selected.category}</p>}
              {selected.address && <p>{selected.address}</p>}
              {selected.hours && <p>{selected.hours}</p>}
              {selected.contact && <p>{selected.contact}</p>}
              {website && <p><a href={website} target="_blank" rel="noopener noreferrer">Sitio web</a></p>}
              <a className="button button-orange" href={directions(selected)} target="_blank" rel="noopener noreferrer">Cómo llegar</a>
            </> : <p>Elegí un punto para ver los datos del comercio y cómo llegar.</p>}
          </div>
        </div>
        <details className="places-list">
          <summary>Ver lugares en lista</summary>
          <ul>{state.places.map(place => <li key={place.id}>
            <button type="button" aria-pressed={selected?.id === place.id} onClick={() => { setSelectedId(place.id); detail.current?.focus() }}>
              <strong>{place.name}</strong>{place.address && <span>{place.address}</span>}
            </button>
          </li>)}</ul>
        </details>
      </>}
  </div>
}
