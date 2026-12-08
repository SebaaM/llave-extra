import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { KeyboardEvent } from 'react'
import type { Consumption, PersonalDetails } from '../api'
import { ProductLink } from '../navigation'
import './passport.css'

const stampsPerPage = 3
const spreadQuery = '(min-width: 681px)'
const dateFormatter = new Intl.DateTimeFormat('es-AR', { dateStyle: 'long', timeZone: 'America/Argentina/Ushuaia' })
const stampMotifs = [
  { shape: 'round', path: 'M2 10 8 3l3 4 3-2 5 5M7 5l2 1 1-1' },
  { shape: 'shield', path: 'M2 4q3-3 6 0t6 0 5 0M2 8q3-3 6 0t6 0 5 0' },
  { shape: 'ticket', path: 'M10 1v10M5 3l10 6M5 9l10-6' },
] as const

function subscribeToSpread(onChange: () => void) {
  const media = window.matchMedia?.(spreadQuery)
  media?.addEventListener('change', onChange)
  return () => media?.removeEventListener('change', onChange)
}

function isSpread() {
  return window.matchMedia?.(spreadQuery).matches ?? true
}

function initials(name: string | null | undefined) {
  const words = name?.match(/[\p{L}\p{N}]+/gu) ?? []
  const significant = words.filter(word => !/^(de|del|el|la|los|las|y|un|una)$/i.test(word))
  const parts = significant.length ? significant : words
  return parts.length ? [parts[0], ...(parts.length > 1 ? [parts[parts.length - 1]] : [])].map(word => Array.from(word)[0]).join('').toLocaleUpperCase('es-AR') : '—'
}

function visitStatus(item: Consumption) {
  if (item.state === 'VALID') return 'Visita verificada'
  if (item.state === 'ANNULLED') return 'Visita anulada'
  return 'Estado de visita no disponible'
}

function visitName(item: Consumption) {
  return item.provider_name?.trim() || visitStatus(item)
}

function VisitDate({ value }: { value: string }) {
  const timestamp = Date.parse(value)
  return Number.isFinite(timestamp) ? <time dateTime={value}>{dateFormatter.format(timestamp)}</time> : 'Fecha no disponible'
}

function VisitAward({ item }: { item: Consumption }) {
  if (item.award <= 0) return 'Sin créditos acreditados'
  return `${item.award.toLocaleString('es-AR')} créditos ${item.state === 'VALID' ? 'acreditados' : 'al registrar la visita'}`
}

function visitClass(item: Consumption) {
  if (item.state === 'VALID') return 'valid'
  if (item.state === 'ANNULLED') return 'annulled'
  return 'unknown'
}

function FirstStamp() {
  return <div className="passport-first-stamp">
    <h3>Tu primer sello todavía no llegó.</h3>
    <p>Cuando registres una visita que cumpla las condiciones del beneficio, vas a encontrarla acá.</p>
    <ProductLink className="inline-link" href="/beneficios">Ver mis beneficios</ProductLink>
  </div>
}

export function VisitHistory({ history, pending }: { history: Consumption[]; pending: boolean }) {
  if (pending) return <p role="status">Cargando tus visitas…</p>
  if (!history.length) return <FirstStamp />
  return <div className="client-trip-history">
    <ul className="client-passport" aria-label="Visitas registradas">
      {history.map(item => <li key={item.id} className={`client-visit client-visit-${visitClass(item)}`}>
        <span className="client-visit-mark" aria-hidden="true">{initials(item.provider_name)}</span>
        <div className="client-visit-details">
          <h3>{visitName(item)}</h3>
          {item.provider_name?.trim() && <p className="client-visit-status">{visitStatus(item)}</p>}
          <p><VisitDate value={item.created_at} /></p>
          {item.state === 'ANNULLED' && <p>Esta visita ya no forma parte de tu progreso.</p>}
        </div>
        <p className="client-visit-award"><VisitAward item={item} /></p>
      </li>)}
    </ul>
  </div>
}

function StampMark({ item }: { item: Consumption }) {
  const hash = Array.from(item.provider_id).reduce((value, character) => (value * 31 + character.charCodeAt(0)) >>> 0, 0)
  const motif = stampMotifs[hash % stampMotifs.length]
  return <span aria-hidden="true" className={`passport-impression passport-impression-${motif.shape}`}>
    <svg viewBox="0 0 21 12" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"><path d={motif.path} /></svg>
    <span>{initials(item.provider_name)}</span>
  </span>
}

type PassportProps = {
  history: Consumption[]
  personalDetails: PersonalDetails | null | undefined
  historyPending: boolean
}

export function Passport({ history, personalDetails, historyPending }: PassportProps) {
  const wide = useSyncExternalStore(subscribeToSpread, isSpread)
  const [page, setPage] = useState(0)
  const [opened, setOpened] = useState<string | null>(null)
  const book = useRef<HTMLDivElement>(null)
  const detailHeading = useRef<HTMLHeadingElement>(null)
  const trigger = useRef<HTMLButtonElement | null>(null)
  const focusPage = useRef(false)
  const folio = useRef<HTMLElement>(null)
  const activeStamp = history.find(item => item.id === opened)
  const pageCount = 1 + Math.ceil(history.length / stampsPerPage)
  const currentPage = Math.min(page, pageCount - 1)
  const first = wide ? currentPage - currentPage % 2 : currentPage
  const shown = wide && first + 1 < pageCount ? [first, first + 1] : [first]
  const fullName = [personalDetails?.first_name?.trim(), personalDetails?.last_name?.trim()]
  const holder = fullName.every(Boolean) ? fullName.join(' ') : null
  const visits = new Set(history.filter(item => item.state === 'VALID').map(item => item.provider_id)).size

  useLayoutEffect(() => {
    detailHeading.current?.focus()
  }, [activeStamp?.id])

  useLayoutEffect(() => {
    if (!focusPage.current) return
    focusPage.current = false
    folio.current?.focus()
  }, [first])

  function turnPage(target: number) {
    if (target < 0 || target >= pageCount) return
    setOpened(null)
    setPage(target)
  }

  function closeDetail() {
    setOpened(null)
    if (trigger.current?.isConnected) trigger.current.focus()
    else book.current?.focus()
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    if (event.key === 'Escape' && activeStamp) {
      event.preventDefault()
      closeDetail()
    }
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault()
      const target = first + (event.key === 'ArrowLeft' ? -1 : 1) * (wide ? 2 : 1)
      if (target < 0 || target >= pageCount) return
      focusPage.current = true
      turnPage(target)
    }
  }

  return <div className="passport-reader" onKeyDown={onKeyDown}>
    <div className="passport-binding" ref={book} tabIndex={-1} role="group" aria-label="Libreta de tu viaje abierta" data-spread={wide}>
      {shown.map(index => <section className="passport-folio" key={index} tabIndex={-1} ref={index === first ? folio : undefined} aria-label={index === 0 ? 'Página del titular' : `Hoja de sellos ${index}`}>
        {index === 0 ? <>
          <div className="passport-identity">
            <p className="passport-identity-title">Pasaporte local de Ushuaia</p>
            <h3>{holder ?? 'Tu pasaporte'}</h3>
            {!holder && personalDetails && <ProductLink className="inline-link" href="/perfil">Completar mi perfil</ProductLink>}
            {holder && <ProductLink className="inline-link" href="/perfil">Editar mi nombre</ProductLink>}
            {personalDetails === null && <p>No pudimos cargar tu nombre. Podés volver a intentar con Actualizar.</p>}
            {personalDetails === undefined && <p role="status">Cargando tu perfil…</p>}
            {!historyPending && <p className="passport-identity-count">{visits.toLocaleString('es-AR')} {visits === 1 ? 'comercio visitado' : 'comercios visitados'}</p>}
          </div>
          {historyPending ? <p role="status">Cargando tus visitas…</p> : history.length === 0 ? <FirstStamp /> : !wide && <button type="button" className="button button-dark" onClick={() => {
            focusPage.current = true
            turnPage(1)
          }}>Ver mis sellos</button>}
        </> : <>
          <h3 className="passport-folio-title">Sellos de visita</h3>
          <ul className="passport-stamps">
            {history.slice((index - 1) * stampsPerPage, index * stampsPerPage).map(item => <li key={item.id}>
              <button type="button" aria-expanded={activeStamp?.id === item.id} aria-controls={activeStamp?.id === item.id ? 'passport-visit-detail' : undefined} className={`passport-stamp passport-stamp-${visitClass(item)}`} onClick={event => {
                trigger.current = event.currentTarget
                setOpened(item.id)
                setPage(index)
              }}>
                <StampMark item={item} />
                <span className="passport-stamp-caption">
                  <strong>{visitName(item)}</strong>
                  <span><VisitDate value={item.created_at} /></span>
                </span>
                {item.state === 'ANNULLED' && <span className="passport-overprint">Anulada</span>}
              </button>
            </li>)}
          </ul>
        </>}
        <span className="passport-folio-number" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
      </section>)}
      {wide && shown.length === 1 && <div className="passport-folio passport-folio-reverse" aria-hidden="true" />}
    </div>
    {pageCount > 1 && <div className="passport-pagination" role="group" aria-label="Páginas del pasaporte">
      <button type="button" className="button button-ghost" aria-disabled={first === 0} onClick={() => turnPage(first - (wide ? 2 : 1))}>Anterior</button>
      <p aria-live="polite" aria-atomic="true">{shown.length > 1 ? `Páginas ${first + 1} y ${first + 2} de ${pageCount}` : `Página ${first + 1} de ${pageCount}`}</p>
      <button type="button" className="button button-ghost" aria-disabled={shown.at(-1) === pageCount - 1} onClick={() => turnPage(first + (wide ? 2 : 1))}>Siguiente</button>
    </div>}
    {activeStamp && <section className="passport-visit-detail" id="passport-visit-detail" aria-labelledby="passport-visit-title">
      <div>
        <h3 id="passport-visit-title" ref={detailHeading} tabIndex={-1}>{visitName(activeStamp)}</h3>
        <dl>
          <div><dt>Fecha</dt><dd><VisitDate value={activeStamp.created_at} /></dd></div>
          <div><dt>Estado</dt><dd>{visitStatus(activeStamp)}</dd></div>
          <div><dt>Créditos</dt><dd><VisitAward item={activeStamp} /></dd></div>
        </dl>
        {activeStamp.state === 'ANNULLED' && <p>Esta visita ya no forma parte de tu progreso.</p>}
      </div>
      <button type="button" className="button button-ghost" onClick={closeDetail}>Volver al sello</button>
    </section>}
  </div>
}
