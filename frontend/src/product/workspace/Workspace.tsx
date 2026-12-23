import { Empty } from './UI'
import { useState } from 'react'
import type { User } from '../api'
import { ProductLink } from '../navigation'
import { ProfileSettings } from '../ProfileSettings'
import { ProviderWorkspace } from './ProviderWorkspace'
import { CollaboratorWorkspace } from './CollaboratorWorkspace'
import { ReferredConsumptions } from './ReferredConsumptions'
import { CollaboratorCommissions } from './CollaboratorCommissions'
import { CommissionMessages, CommissionNotificationSettings } from '../CommissionCommunication'
import { participantMessageRoute } from '../commissionRoutes'
import './workspace.css'
import { workspaceHome } from './data'
import { QRIcon } from './QRIcon'

export function Workspace({ user, path, notice, onResend }: { user: User; path: string; notice: string; onResend: () => Promise<void> }) {
  const [open, setOpen] = useState(false)
  const provider = user.role === 'PROVIDER'
  const base = workspaceHome(user)
  const thread = participantMessageRoute(path, user.role)
  const links = provider ? [['', 'Resumen', '◫'], ['/negocio', 'Mi negocio', '⌂'], ['/adhesion', 'Mi adhesión', '▤'], ['/beneficios', 'Mis beneficios', '✳'], ['/consumos-referidos', 'Consumos referidos', '◫'], ['/qr', 'QR y PIN', '▦'], ['/cuenta', 'Mi cuenta', '○']] : [['', 'Resumen', '◫'], ['/recomendaciones', 'Mis recomendaciones', '♡'], ['/catalogo', 'Explorar catálogo', '✳'], ['/comisiones', 'Mis comisiones', '◎'], ['/qr', 'Mi QR', '▦'], ['/cuenta', 'Mi cuenta', '○']]
  const selected = links.find(([suffix]) => `${base}${suffix}` === (thread?.base ?? path))
  const summary = selected?.[0] === ''
  const title = summary ? (provider ? 'Resultados del prestador' : 'Resultados del colaborador') : thread ? 'Mensajes de la comisión' : selected?.[1] ?? 'Sección no disponible'
  let content
  if (!selected) content = <Empty title="Esta sección no está disponible" text="Usá el menú para volver a tu panel." />
  else if (thread) content = <>
    <ProductLink className="commission-participant-messages commission-message-link" href={thread.base}>← {provider ? 'Volver a consumos referidos' : 'Volver a mis comisiones'}</ProductLink>
    <CommissionMessages scope={provider ? 'provider' : 'collaborator'} id={thread.id} />
  </>
  else if (selected[0] === '/cuenta') content = <>
    {provider ? <Account user={user} /> : <ProfileSettings user={user} notice={notice} onResend={onResend} />}
    <CommissionNotificationSettings scope={provider ? 'provider' : 'collaborator'} />
  </>
  else if (selected[0] === '/consumos-referidos') content = <ReferredConsumptions />
  else if (selected[0] === '/comisiones') content = <CollaboratorCommissions />
  else content = provider ? <ProviderWorkspace section={selected[0]} /> : <CollaboratorWorkspace section={selected[0]} />
  return <div className={summary ? 'workspace workspace-operational' : 'workspace'}>
    <a className="skip-link" href="#contenido">Saltar al contenido</a>
    <aside className="workspace-sidebar">
      <a className="workspace-brand" href="/"><img src="/logo-llave-extra.png" width="145" height="81" alt="Llave Extra" /></a>
      <div className="workspace-role"><span className="workspace-dot" />Espacio {provider ? 'Prestador' : 'Colaborador'}</div>
      <button className="workspace-menu" aria-controls="workspace-nav" aria-expanded={open} onClick={() => setOpen(!open)}>Menú <span aria-hidden="true">{open ? '−' : '+'}</span></button>
      <nav id="workspace-nav" aria-label="Panel de gestión" className={open ? 'is-open' : ''}>{links.map(([suffix, label, icon]) => <ProductLink key={suffix} href={`${base}${suffix}`} aria-current={(thread?.base ?? path) === `${base}${suffix}` ? 'page' : undefined} onClick={() => setOpen(false)}><span aria-hidden="true">{icon}</span>{label}</ProductLink>)}</nav>
      <div className="workspace-sidebar-bottom"><p>Tu lugar en la red.<br /><strong>Más experiencias locales.</strong></p><a href="/">↗ Volver al sitio</a></div>
    </aside>
    <div className="workspace-body"><header className="workspace-header"><span>USHUAIA · RED LOCAL</span><div><span className="workspace-email">{user.email}</span><button className="button button-ghost" onClick={() => window.dispatchEvent(new Event('llave:logout'))}>Salir</button></div></header>
      <main id="contenido" className={summary ? 'workspace-main workspace-summary' : 'workspace-main'}><div className="workspace-heading">{!summary && <p className="eyebrow">TU ESPACIO, TU COMUNIDAD</p>}<h1>{title}</h1></div>
        {!provider && !summary && !thread && selected?.[0] !== '/qr' && <ProductLink className="button button-dark workspace-quick-qr" href={`${base}/qr`}><QRIcon /> Mostrar mi QR</ProductLink>}
        {content}
        <footer className="workspace-footer">LLAVE EXTRA <span>Conectamos lo mejor de Ushuaia.</span></footer>
      </main>
    </div>
  </div>
}

function Account({ user }: { user: User }) { return <section className="workspace-panel"><p className="eyebrow">DATOS DE TU SESIÓN</p><h2>Tu cuenta</h2><dl className="workspace-details"><dt>Email</dt><dd>{user.email}</dd><dt>Rol</dt><dd>{user.role === 'PROVIDER' ? 'Prestador' : 'Colaborador'}</dd><dt>Verificación</dt><dd>{user.email_verified ? 'Email verificado' : 'Email pendiente de verificación'}</dd></dl><p>Las asignaciones y habilitaciones se gestionan con el administrador de la red.</p><button className="button button-dark" onClick={() => window.dispatchEvent(new Event('llave:logout'))}>Cerrar sesión</button></section> }
