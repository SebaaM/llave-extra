import { useId, useRef } from 'react'
import type { Progress, ProgressMilestone } from '../api'
import './trip-progress.css'

const statusLabel: Record<ProgressMilestone['status'], string> = {
  upcoming: 'Por alcanzar',
  pending: 'Acreditación pendiente',
  awarded: 'Acreditado',
  review: 'En revisión',
}

const count = (value: number) => value.toLocaleString('es-AR')

function remainingLabel(visits: number) {
  return visits === 1 ? 'Te falta 1 visita' : `Te faltan ${count(visits)} visitas`
}

export function TripProgress({ progress }: { progress: Progress | null }) {
  const detailId = useId()
  const detail = useRef<HTMLDetailsElement>(null)
  if (!progress || !Number.isInteger(progress.total) || progress.total < 0
    || !Number.isInteger(progress.target) || progress.target <= 0) {
    return <section className="trip-progress" aria-label="Visitas válidas">
      <h2>Tu próxima meta</h2>
      <p>Progreso todavía no disponible.</p>
    </section>
  }

  const milestones = progress.milestones ?? []
  const next = milestones.find(item => item.status === 'upcoming' && item.visits > progress.total)
  const reachedPending = milestones.some(item => item.status === 'pending')
  const inReview = milestones.some(item => item.status === 'review')
  const remaining = Math.max(0, progress.target - progress.total)
  const marks = milestones.filter(item => item.visits <= progress.target && item.visits > 0)
  const spacedMarks = marks.length <= 6 && marks.every((item, index) =>
    index === 0 || (item.visits - marks[index - 1].visits) / progress.target >= 0.12,
  )

  return <section className="trip-progress trip-milestone-progress" aria-label="Visitas válidas">
    <h2>Tu próxima meta</h2>
    <p className="trip-milestone-count"><b>{count(progress.total)}</b> de {count(progress.target)} visitas</p>
    {next ? <p className="trip-milestone-next">{remainingLabel(next.visits - progress.total)} para sumar {count(next.credits)} créditos.</p>
      : remaining === 0 ? <p className="trip-milestone-next">Llegaste a la meta actual.</p>
        : <p className="trip-milestone-next">{remainingLabel(remaining)} para la meta actual.</p>}
    <div className="trip-milestone-track">
      <progress aria-label="Progreso de visitas válidas"
        aria-valuetext={`${count(progress.total)} visitas válidas de ${count(progress.target)}.`}
        value={progress.total} max={progress.target} />
      {marks.map(item => <span key={item.visits} data-state={item.status} className="trip-milestone-mark"
        style={{ insetInlineStart: `${item.visits / progress.target * 100}%` }}>
        {spacedMarks && <button type="button" aria-controls={detailId}
          aria-label={`Ver el hito de ${count(item.visits)} ${item.visits === 1 ? 'visita' : 'visitas'}`}
          onClick={() => {
            if (!detail.current) return
            detail.current.open = true
            document.getElementById(`${detailId}-${item.visits}`)?.focus()
          }} />}
      </span>)}
    </div>
    {(reachedPending || inReview) && <p className="trip-milestone-notice">
      {reachedPending && 'Tenés bonos pendientes de acreditación. '}
      {inReview && 'Tenés un ajuste de bonos en revisión.'}
    </p>}
    {milestones.length > 0 && <details className="trip-milestone-detail" id={detailId} ref={detail}>
      <summary>Ver todos los hitos</summary>
      <ul>{milestones.map(item => <li key={item.visits} id={`${detailId}-${item.visits}`} tabIndex={-1}>
        <span>{count(item.visits)} {item.visits === 1 ? 'visita' : 'visitas'}</span>
        <span>+{count(item.credits)} créditos</span>
        <span>{statusLabel[item.status]}</span>
      </li>)}</ul>
    </details>}
    <p className="trip-milestone-note">Cada negocio suma una sola visita al progreso. Las visitas adicionales se registran sin sumar créditos.</p>
    <p className="trip-milestone-note">Gastar créditos no borra tus visitas.</p>
  </section>
}
