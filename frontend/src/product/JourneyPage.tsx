import { useMemo, useState } from 'react'
import type { Consumption, PersonalDetails, Progress, Wallet } from './api'
import { ProductLink } from './navigation'
import { Passport, VisitHistory } from './journey/Passport'
import { TripProgress } from './journey/TripProgress'

function visitTime(visit: Consumption) {
  const timestamp = Date.parse(visit.created_at)
  return Number.isFinite(timestamp) ? timestamp : -Infinity
}

type TripProps = {
  wallet: Wallet | null
  progress: Progress | null
  history: Consumption[]
  historyPending?: boolean
  personalDetails?: PersonalDetails | null
  onRefresh: () => void
}

export function Trip({ wallet, progress, history, historyPending = false, personalDetails, onRefresh }: TripProps) {
  const [mode, setMode] = useState<'passport' | 'history'>('passport')
  const orderedVisits = useMemo(
    () => [...history].sort((left, right) => (visitTime(right) - visitTime(left)) || right.id.localeCompare(left.id)),
    [history],
  )

  return <main id="contenido" className="trip-page client-trip"><div className="content-width">
    <div className="trip-heading">
      <div><p className="eyebrow">MI VIAJE / USHUAIA</p><h1>Tu pasaporte local.</h1><p>Los sellos de tus visitas verificadas, en un solo lugar.</p></div>
      <div className="trip-stamp" aria-hidden="true"><span>LLAVE EXTRA</span><strong>✳</strong><small>USHUAIA</small></div>
    </div>
    <div className="trip-stats">
      <section className="trip-balance" aria-label="Créditos disponibles">
        <span>CRÉDITOS DISPONIBLES</span><strong>{wallet?.balance.toLocaleString('es-AR') ?? '—'}</strong>
        <p>{!wallet ? 'Saldo todavía no disponible.' : wallet.redemptions_frozen ? 'El uso de créditos está pausado mientras se revisa tu cuenta.' : 'Créditos listos para usar.'}</p>
        <ProductLink href="/tienda" className="trip-shop-link">Explorar la tienda · Vista previa →</ProductLink>
      </section>
      <TripProgress progress={progress} />
    </div>
    <section aria-labelledby="client-trip-visits">
      <div className="trip-history-head">
        <div><h2 id="client-trip-visits">Sellos de tu viaje</h2><p>Solo las visitas válidas cuentan para el progreso.</p></div>
        <button type="button" className="button button-ghost" onClick={onRefresh}>Actualizar</button>
      </div>
      <div className="client-trip-modes" role="group" aria-label="Vista de tus visitas">
        <button type="button" aria-pressed={mode === 'passport'} aria-controls="client-trip-records" onClick={() => setMode('passport')}>Pasaporte</button>
        <button type="button" aria-pressed={mode === 'history'} aria-controls="client-trip-records" onClick={() => setMode('history')}>Historial</button>
      </div>
      {history.length > 0 && <p className="client-trip-name-note">Los nombres de los comercios son los actuales.</p>}
      <div id="client-trip-records">
        {mode === 'passport'
          ? <Passport history={orderedVisits} personalDetails={personalDetails} historyPending={historyPending} />
          : <VisitHistory history={orderedVisits} pending={historyPending} />}
      </div>
    </section>
  </div></main>
}
