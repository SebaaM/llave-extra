import { useCallback, useEffect, useId, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { ApiError } from './api'
import { FieldLabel } from './admin/FieldHelp'
import { useDirtyGuard } from './admin/hooks'
import { commissionApi, commissionPath, useCommissionCommand, useCommissionRead } from './commission-data'
import type { CommandControl, CommissionAccessScope } from './commission-data'
import { messageOf } from './shared'
import './commission-communication.css'

type Pagination = { count: number; next: string | null; previous: string | null }
type Entry = { id: string; text: string; author_name: string; created_at: string }
type Message = Entry & { author_role: 'ADMIN' | 'PROVIDER' | 'COLLABORATOR'; mine: boolean }
type TimelineItem = Entry & { source: string; message_id: string | null; author_role?: Message['author_role'] }
type MessagePage = Pagination & { results: Message[]; timeline?: TimelineItem[]; timeline_next?: string | null; can_write: boolean; unread_count: number }
type FollowUp = Pagination & { notes: Entry[]; review_on: string | null; version: string }
type Preferences = { enabled: boolean; version: string; globally_enabled: boolean }

const roles = { ADMIN: 'Administración', PROVIDER: 'Prestador', COLLABORATOR: 'Colaborador' }
const limit = 2000
const blocked = () => undefined
const timestamp = new Intl.DateTimeFormat('es-AR', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Argentina/Ushuaia',
})

function TimelineEntry({ entry, role }: { entry: Entry; role?: string }) {
  return <li>
    <div className="commission-entry-meta"><strong>{entry.author_name}</strong>{role && <span>{role}</span>}
      <time dateTime={entry.created_at}>{timestamp.format(new Date(entry.created_at))}</time>
    </div>
    <p>{entry.text}</p>
  </li>
}

function Feedback({ command, success }: { command: CommandControl; success: string }) {
  return <>
    {command.notice && <p className="commission-feedback" role="status">{success}</p>}
    {command.error != null && <p className="commission-feedback" role="alert">{
      command.uncertain ? 'No pudimos confirmar el guardado. Podés reintentar la misma operación.' : messageOf(command.error)
    }</p>}
    {command.uncertain && <button className="button button-dark" type="button" disabled={command.busy} onClick={command.retry}>Reintentar guardado</button>}
  </>
}

function PageControls({ label, data, page, go }: { label: string; data: Pagination; page: number; go: (page: number) => void }) {
  if (!data.previous && !data.next) return null
  return <nav className="commission-pagination" aria-label={label}>
    <button className="button button-ghost" type="button" disabled={!data.previous} onClick={() => go(page - 1)}>Más recientes</button>
    <span>Página {page}</span>
    <button className="button button-ghost" type="button" disabled={!data.next} onClick={() => go(page + 1)}>Más antiguos</button>
  </nav>
}

function ReadingStatus({ loading, error, retry }: { loading: boolean; error: string; retry: () => void }) {
  if (error) return <div className="commission-feedback"><p role="alert">{error}</p><button className="button button-dark" type="button" onClick={retry}>Volver a intentar</button></div>
  return loading ? <p className="commission-muted" role="status">Cargando…</p> : null
}

export function CommissionMessages({ scope, id, onRead }: { scope: CommissionAccessScope; id: string; onRead?: (unreadCount: number) => void }) {
  const title = useId()
  const path = `${commissionPath(id)}messages/`
  const [cursors, setCursors] = useState<string[]>([])
  const [text, setText] = useState('')
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const [permissionLost, setPermissionLost] = useState(false)
  const listHeading = useRef<HTMLHeadingElement>(null)
  const readPages = useRef(new Set<string>())
  const reload = useCallback(() => setRevision(value => value + 1), [])
  const done = useCallback(() => { setText(''); setPage(1); setCursors([]); reload() }, [reload])
  const cursor = cursors[page - 2]
  const load = useCallback((signal: AbortSignal) => commissionApi<MessagePage>(scope, `${path}?page=${cursor ? 1 : page}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`, { signal }), [scope, path, page, cursor])
  const deny = useCallback(() => { setPermissionLost(true); setText('') }, [])
  const { data, error, loading } = useCommissionRead(load, revision, deny)
  const command = useCommissionCommand(scope, done, deny, path)
  const hasTimeline = Boolean(data?.timeline)
  const readBody = data?.timeline ? { message_ids: data.timeline.flatMap(entry => entry.message_id ? [entry.message_id] : []) } : { message_id: data?.results[0]?.id }
  const readKey = (hasTimeline ? readBody.message_ids?.length : readBody.message_id) ? JSON.stringify(readBody) : ''

  useEffect(() => {
    if (page !== 1 || permissionLost) return
    const refresh = () => { if (document.visibilityState === 'visible') reload() }
    const interval = window.setInterval(refresh, 30000)
    window.addEventListener('focus', refresh)
    return () => { window.clearInterval(interval); window.removeEventListener('focus', refresh) }
  }, [page, permissionLost, reload])

  useEffect(() => {
    if ((!hasTimeline && page !== 1) || permissionLost || loading || !readKey || !data?.unread_count || readPages.current.has(readKey)) return
    const controller = new AbortController()
    const mark = () => {
      if (document.visibilityState === 'hidden' || readPages.current.has(readKey)) return
      readPages.current.add(readKey)
      void commissionApi<{ unread_count: number }>(scope, `${path}read/`, { method: 'POST', body: JSON.parse(readKey), signal: controller.signal })
        .then(result => { if (!controller.signal.aborted) onRead?.(result.unread_count) })
        .catch(() => { readPages.current.delete(readKey) })
    }
    mark()
    document.addEventListener('visibilitychange', mark)
    return () => { document.removeEventListener('visibilitychange', mark); controller.abort() }
  }, [data?.unread_count, hasTimeline, readKey, loading, onRead, page, path, permissionLost, scope])

  function go(next: number) {
    if (next > page && data?.timeline_next) setCursors(previous => [...previous.slice(0, page - 1), data.timeline_next!])
    setPage(next)
    listHeading.current?.focus()
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (text.trim() && data?.can_write && !command.uncertain) command.submit(path, { text: text.trim() })
  }

  if (permissionLost) return <p className="commission-feedback" role="alert">Ya no tenés acceso a esta conversación.</p>
  return <section className="commission-communication" aria-labelledby={title}>
    <header className="commission-communication-heading"><div>
      <h2 id={title} ref={listHeading} tabIndex={-1}>Conversación de la comisión</h2>
      <p>Compartida con Prestador, Colaborador y Administración.</p>
    </div><button className="button button-ghost" type="button" disabled={loading} onClick={() => { setPage(1); setCursors([]); reload() }}>Actualizar mensajes</button></header>
    <ReadingStatus loading={loading && !data} error={error} retry={reload} />
    {data && <>
      {(data.timeline ?? data.results).length ? <ol className="commission-thread">{[...(data.timeline ?? data.results)].reverse().map(entry => <TimelineEntry entry={entry} role={entry.author_role ? roles[entry.author_role] : 'Actualización'} key={entry.id} />)}</ol> : <p className="commission-communication-empty">Todavía no hay mensajes en esta comisión.</p>}
      <PageControls label="Páginas de la conversación" data={data.timeline ? { ...data, previous: page > 1 ? 'previous' : null, next: data.timeline_next ?? null } : data} page={page} go={go} />
      {data.can_write ? <form className="commission-communication-form" onSubmit={submit}>
        <FieldLabel id={`${title}-text`} label="Mensaje" help="Usá este espacio para coordinar la revisión. Los datos bancarios se consultan en su sección autorizada." />
        <textarea id={`${title}-text`} aria-describedby={`${title}-text-help`} rows={3} maxLength={limit} required disabled={command.busy || command.uncertain} value={text} onChange={event => setText(event.target.value)} />
        <div><button className="button button-dark" type="submit" disabled={!text.trim() || command.busy || command.uncertain}>{command.busy ? 'Enviando…' : 'Enviar mensaje'}</button></div>
      </form> : <p className="commission-muted">Esta conversación está disponible para consulta.</p>}
    </>}
    <Feedback command={command} success="Mensaje enviado." />
  </section>
}

export function CommissionFollowUp({ id }: { id: string }) {
  const title = useId()
  const path = `${commissionPath(id)}follow-up/`
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const [note, setNote] = useState('')
  const [date, setDate] = useState<string | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const reload = useCallback(() => setRevision(value => value + 1), [])
  const done = useCallback(() => { setNote(''); setDate(null); setPage(1); reload() }, [reload])
  const load = useCallback((signal: AbortSignal) => commissionApi<FollowUp>('admin', `${path}?page=${page}`, { signal }), [path, page])
  const { data, loading, error } = useCommissionRead(load, revision, blocked)
  const command = useCommissionCommand('admin', done, blocked, path)
  const reviewOn = date ?? data?.review_on ?? ''
  const changed = Boolean(note.trim()) || (date !== null && reviewOn !== (data?.review_on ?? ''))
  const conflict = command.error instanceof ApiError && command.error.status === 409
  useDirtyGuard(changed || command.busy || command.uncertain)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!data || loading || !changed || command.uncertain || conflict) return
    command.submit(path, {
      version: data.version,
      ...(date !== null && reviewOn !== (data.review_on ?? '') ? { review_on: reviewOn || null } : {}),
      ...(note.trim() ? { note: note.trim() } : {}),
    }, 'PATCH')
  }

  return <section className="commission-communication" aria-labelledby={title}>
    <header className="commission-communication-heading"><div>
      <h2 id={title} ref={heading} tabIndex={-1}>Seguimiento interno</h2>
      <p>Las notas y la fecha de revisión solo son visibles para Administración.</p>
    </div></header>
    <ReadingStatus loading={loading && !data} error={error} retry={reload} />
    {data && <>
      <form className="commission-communication-form" onSubmit={submit}>
        <FieldLabel id={`${title}-date`} label="Próxima revisión" help="Elegí una fecha para incluir la ficha en la bandeja de seguimiento. Dejá el campo vacío para quitarla." />
        <input id={`${title}-date`} aria-describedby={`${title}-date-help`} type="date" value={reviewOn} disabled={command.busy || command.uncertain} onChange={event => setDate(event.target.value)} />
        <FieldLabel id={`${title}-note`} label="Agregar nota privada" />
        <textarea id={`${title}-note`} rows={3} maxLength={limit} disabled={command.busy || command.uncertain} value={note} onChange={event => setNote(event.target.value)} />
        <div><button className="button button-dark" type="submit" disabled={!changed || loading || conflict || command.busy || command.uncertain}>{command.busy ? 'Guardando…' : 'Guardar seguimiento'}</button></div>
      </form>
      <Feedback command={command} success="Seguimiento guardado." />
      {conflict && <button type="button" className="button button-ghost" onClick={() => { command.clearFeedback(); reload() }}>Cargar la versión actual</button>}
      <h3>Notas anteriores</h3>
      {data.notes.length ? <ol className="commission-thread">{data.notes.map(entry => <TimelineEntry entry={entry} key={entry.id} />)}</ol> : <p className="commission-communication-empty">Todavía no hay notas internas.</p>}
      <PageControls label="Páginas de notas internas" data={data} page={page} go={next => { setPage(next); heading.current?.focus() }} />
    </>}
  </section>
}

export function CommissionNotificationSettings({ scope, heading }: { scope: CommissionAccessScope; heading?: ReactNode }) {
  const title = useId()
  const global = scope === 'admin'
  const path = `commissions/${global ? 'notification-settings' : 'notification-preferences'}/`
  const [draft, setDraft] = useState<boolean | null>(null)
  const [revision, setRevision] = useState(0)
  const reload = useCallback(() => setRevision(value => value + 1), [])
  const done = useCallback(() => { setDraft(null); reload() }, [reload])
  const load = useCallback((signal: AbortSignal) => commissionApi<Preferences>(scope, path, { signal }), [scope, path])
  const { data, loading, error } = useCommissionRead(load, revision, blocked)
  const command = useCommissionCommand(scope, done, blocked, path)
  const conflict = command.error instanceof ApiError && command.error.status === 409
  const changed = data && draft !== null && draft !== data.enabled
  useDirtyGuard(global && Boolean(changed || command.busy || command.uncertain))

  return <section className="commission-communication" aria-labelledby={title}>
    <header className="commission-communication-heading"><div><h2 id={title}>{heading ?? 'Avisos de comisiones por email'}</h2>
      <p>{global ? 'Controlá el envío de avisos para Prestadores y Colaboradores. Cada persona elige si quiere recibirlos.' : 'Elegí si querés recibir un correo cuando te escriban sobre una comisión.'}</p>
    </div></header>
    <ReadingStatus loading={loading && !data} error={error} retry={reload} />
    {data && <form className="commission-communication-form" onSubmit={event => {
      event.preventDefault()
      if (changed && !loading && !conflict && !command.uncertain) command.submit(path, { enabled: draft, version: data.version }, 'PATCH')
    }}>
      <label className="commission-notification-switch"><input type="checkbox" checked={draft ?? data.enabled} disabled={command.busy || command.uncertain} onChange={event => setDraft(event.target.checked)} />{global ? 'Habilitar avisos de mensajes por email' : 'Recibir avisos de mensajes por email'}</label>
      {!global && !data.globally_enabled && <p className="commission-muted">Administración pausó los correos. Tu preferencia se conserva para cuando se habiliten.</p>}
      <p className="commission-muted">Los mensajes y los avisos dentro del panel siguen disponibles.</p>
      <div><button className="button button-dark" type="submit" disabled={!changed || loading || conflict || command.busy || command.uncertain}>{command.busy ? 'Guardando…' : 'Guardar preferencia'}</button></div>
      <Feedback command={command} success="Preferencia guardada." />
      {conflict && <div><button type="button" className="button button-ghost" onClick={() => { command.clearFeedback(); reload() }}>Cargar la versión actual</button></div>}
    </form>}
  </section>
}
