import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { PlacesMap } from '../map/PlacesMap'

export function ProviderLocation({ latitude, longitude, address, addressChanged, disabled, onChange, children }: {
  latitude: string
  longitude: string
  address: string
  addressChanged: boolean
  disabled: boolean
  onChange: (latitude: string, longitude: string) => void
  children: ReactNode
}) {
  const [showMap, setShowMap] = useState(false)
  const points = useMemo(() => {
    const lat = Number(latitude)
    const lng = Number(longitude)
    if (!latitude.trim() || !longitude.trim() || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return []
    return [{ id: 'provider', name: 'Ubicación del prestador', latitude: lat, longitude: lng }]
  }, [latitude, longitude])
  return <fieldset className="admin-form-section admin-location" disabled={disabled}>
    <legend>Ubicación en el mapa público</legend>
    <p>{address.trim() ? <>Revisá que el punto corresponda a <strong>{address}</strong>.</> : 'Cargá la dirección comercial y ubicá el punto en el mapa.'}</p>
    <p>Elegí el punto en el mapa o escribí latitud y longitud con punto decimal.</p>
    {addressChanged && <p>Si guardás la dirección con las coordenadas anteriores, la ubicación quedará pendiente.</p>}
    {children}
    <div className="admin-actions">
      <button type="button" className="button button-ghost" aria-expanded={showMap} onClick={() => setShowMap(previous => !previous)}>
        {showMap ? 'Cerrar mapa' : 'Elegir punto en el mapa'}
      </button>
      {(latitude !== '' || longitude !== '') && <button type="button" className="button button-ghost" onClick={() => onChange('', '')}>Quitar ubicación</button>}
    </div>
    {showMap && !disabled && <PlacesMap points={points} onPick={(lat, lng) => onChange(lat.toFixed(5), lng.toFixed(5))} />}
  </fieldset>
}
