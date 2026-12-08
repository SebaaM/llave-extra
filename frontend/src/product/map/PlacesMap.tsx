import { useEffect, useRef, useState } from 'react'
import type { Map as LeafletMap, LatLngTuple, LeafletMouseEvent } from 'leaflet'
import './places-map.css'

export type MapPoint = { id: string; name: string; latitude: number; longitude: number }
type Leaflet = typeof import('leaflet')

const ushuaia: LatLngTuple = [-54.807, -68.319]
const attribution = '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'

function groupPoints(points: MapPoint[]) {
  const groups = new Map<string, MapPoint[]>()
  for (const point of points) {
    const key = `${point.latitude},${point.longitude}`
    const group = groups.get(key) ?? []
    group.push(point)
    groups.set(key, group)
  }
  return groups
}

export function PlacesMap({ points, onSelect, onPick }: {
  points: MapPoint[]
  onSelect?: (id: string) => void
  onPick?: (latitude: number, longitude: number) => void
}) {
  const [engine, setEngine] = useState<{ map: LeafletMap; leaflet: Leaflet } | null>(null)
  const [backgroundError, setBackgroundError] = useState(false)
  const [mapError, setMapError] = useState(false)
  const element = useRef<HTMLDivElement>(null)
  const editing = Boolean(onPick)
  const fitOnStart = useRef(true)

  useEffect(() => {
    let active = true
    let current: LeafletMap | undefined
    let resize: ResizeObserver | undefined
    import('./leaflet').then(({ default: leaflet }) => {
      if (!active || !element.current) return
      const map = current = leaflet.map(element.current, {
        scrollWheelZoom: false,
        zoomAnimation: false,
        fadeAnimation: false,
        markerZoomAnimation: false,
        attributionControl: true,
      }).setView(ushuaia, 13)
      map.attributionControl.setPrefix(false)
      const tiles = leaflet.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution, maxZoom: 19, referrerPolicy: 'strict-origin',
      })
      let failed = false
      tiles.on('loading', () => { failed = false })
      tiles.on('tileerror', () => { failed = true; setBackgroundError(true) })
      tiles.on('load', () => setBackgroundError(failed))
      tiles.addTo(map)
      if (typeof ResizeObserver !== 'undefined') {
        resize = new ResizeObserver(() => map.invalidateSize({ pan: false, animate: false }))
        resize.observe(element.current)
      }
      fitOnStart.current = true
      setEngine({ map, leaflet })
    }).catch(() => { if (active) setMapError(true) })
    return () => { active = false; resize?.disconnect(); current?.remove() }
  }, [])

  useEffect(() => {
    if (!engine || !onPick) return
    const { map } = engine
    const handlePick = (event: LeafletMouseEvent) => {
      const { lat, lng } = event.latlng.wrap()
      onPick(lat, lng)
    }
    map.on('click', handlePick)
    return () => { map.off('click', handlePick) }
  }, [engine, onPick])

  useEffect(() => {
    if (!engine) return
    const { map, leaflet } = engine
    const markers = leaflet.layerGroup().addTo(map)
    for (const group of groupPoints(points).values()) {
      const point = group[0]
      const label = group.map(place => place.name).join(', ')
      const marker = leaflet.marker([point.latitude, point.longitude], {
        icon: leaflet.divIcon({ className: 'places-marker', html: group.length > 1 ? String(group.length) : '', iconSize: [32, 32] }),
        title: label,
        alt: label,
        interactive: !editing,
        keyboard: !editing,
      }).addTo(markers)
      if (group.length > 1) {
        const choices = document.createElement('div')
        choices.className = 'places-marker-choices'
        for (const place of group) {
          const button = document.createElement('button')
          button.type = 'button'
          button.textContent = place.name
          button.onclick = () => onSelect?.(place.id)
          choices.append(button)
        }
        marker.bindPopup(choices)
      } else if (!editing) {
        marker.on('click', () => onSelect?.(point.id))
        marker.on('keydown', ({ originalEvent }) => {
          if (originalEvent.key !== 'Enter' && originalEvent.key !== ' ') return
          originalEvent.preventDefault()
          onSelect?.(point.id)
        })
      }
    }
    if (points.length && fitOnStart.current) {
      map.fitBounds(points.map(point => [point.latitude, point.longitude] as LatLngTuple), {
        animate: false, maxZoom: 16, padding: [24, 24],
      })
      fitOnStart.current = false
    }
    return () => { markers.remove() }
  }, [engine, points, editing, onSelect])

  return <div className="places-canvas">
    <div ref={element} className="places-map" role="region" aria-label={editing ? 'Mapa para elegir ubicación' : 'Mapa de comercios en Ushuaia'} hidden={mapError} />
    {!engine && !mapError && <p role="status" className="places-map-note">Cargando el mapa…</p>}
    {(mapError || backgroundError) && <p role="status" className="places-map-note">El fondo del mapa no está disponible. {editing ? 'Podés ingresar las coordenadas manualmente.' : 'Podés elegir un comercio desde la lista.'}</p>}
  </div>
}
