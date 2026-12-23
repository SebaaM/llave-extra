import { useEffect, useRef, useState } from 'react'
import type { User } from '../api'
import { ProductLink } from '../navigation'
import { Account } from './Account'
import { Activity } from './Activity'
import { isCreditResource } from './creditOperations'
import { Dashboard } from './Dashboard'
import { isDirectoryResource } from './directory'
import { Commissions } from './Commissions'
import { resourceByKey } from './data'
import { ProviderMembershipPlans } from './ProviderMembershipPlans'
import { ProviderMembershipDetail } from './ProviderMembershipDetail'
import { FeaturedBenefitsPage } from './FeaturedBenefitsPage'
import { FinanceAnalyticsPage } from './FinanceAnalyticsPage'
import { HomeProposalsPage } from './HomeProposalsPage'
import { RecordDetail, NewRecord } from './RecordDetail'
import { OnboardClient } from './OnboardClient'
import { isOrderResource } from './orderOperations'
import { ResourceList } from './ResourceList'
import { isInventoryResource, keyForRoute } from './routes'
import { Settings } from './Settings'
import { VisitAnalyticsPage } from './VisitAnalyticsPage'
import './admin.css'
import './order-operations.css'
import './inventory.css'
import './directory.css'
import './benefit-editorial.css'
import './management.css'

const mainLinks = [['', 'Inicio', '⌂'], ['usuarios', 'Usuarios', '◉'], ['prestadores', 'Prestadores', '▣'], ['planes-de-adhesion', 'Planes de adhesión', '▤'], ['beneficios', 'Beneficios', '✳'], ['beneficios-destacados', 'Beneficios destacados', '★'], ['propuestas-inicio', 'Propuestas del inicio', '✳'], ['colaboradores', 'Colaboradores', '♡'], ['incorporar-cliente', 'Incorporar cliente a la red', '＋'], ['consumos', 'Consumos', '◫'], ['comisiones', 'Comisiones', '◎'], ['reglas-comisiones', 'Reglas de comisión', '▤'], ['billeteras', 'Billeteras', '▤'], ['ajustes', 'Ajustes de créditos', '↗'], ['productos', 'Productos', '◈'], ['categorias-tienda', 'Categorías de tienda', '▣'], ['pedidos', 'Pedidos', '▦'], ['cancelaciones', 'Cancelaciones', '⊘'], ['reglas-creditos', 'Reglas de créditos', '✦'], ['movimientos-stock', 'Movimientos de stock', '⇅'], ['operaciones-pago', 'Operaciones de pago', '◎'], ['actividad', 'Actividad', '◷'], ['configuracion', 'Configuración', '⚙'], ['cuenta', 'Mi cuenta', '○']] as const
const analyticsLink = ['analitica/visitas', 'Analítica de visitas', '◷'] as const
const financeLink = ['analitica/actividad', 'Actividad financiera', '↗'] as const
export function AdminWorkspace({ user, path, search }: { user: User; path: string; search: string }) {
  const [menu, setMenu] = useState(false)
  const parts = path.replace(/^\/gestion\/?/, '').split('/').filter(Boolean)
  const section = parts[0] ?? ''
  const activeGroup = navGroups.find(group => group.routes.includes(section))?.id
  const [groupChoice, setGroupChoice] = useState({ section, id: activeGroup })
  if (groupChoice.section !== section) setGroupChoice({ section, id: activeGroup })
  const resource = resourceByKey.get(keyForRoute(section) ?? '')
  const inventory = Boolean(resource && isInventoryResource(resource.key))
  const directory = section === 'incorporar-cliente' || Boolean(resource && isDirectoryResource(resource.key))
  const benefits = ['beneficios', 'beneficios-destacados', 'propuestas-inicio'].includes(section)
  const management = ['actividad', 'configuracion', 'cuenta'].includes(section)
  const routePath = parts.join('/')
  const isAnalyticsRoute = routePath === analyticsLink[0]
  const isFinanceRoute = routePath === financeLink[0]
  const commissions = section === 'comisiones' || section === 'reglas-comisiones'
  const operational = inventory || directory || benefits || management || commissions || isAnalyticsRoute || isFinanceRoute || Boolean(resource && (isOrderResource(resource.key) || isCreditResource(resource.key)))
  const sidebarNav = useRef<HTMLElement>(null)
  const menuToggle = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!operational || window.innerWidth <= 800) return
    const nav = sidebarNav.current
    const current = nav?.querySelector<HTMLAnchorElement>('[aria-current="page"]')
    if (!nav || !current || !current.offsetHeight) return
    const bounds = nav.getBoundingClientRect()
    const link = current.getBoundingClientRect()
    if (link.bottom > bounds.bottom) nav.scrollTop += link.bottom - bounds.bottom + 4
    if (link.top < bounds.top) nav.scrollTop -= bounds.top - link.top + 4
  }, [operational, routePath, groupChoice.id])
  const title = !section ? 'Inicio de gestión' : (isAnalyticsRoute ? analyticsLink[1] : isFinanceRoute ? financeLink[1] : mainLinks.find(([route]) => route === section)?.[1]) ?? resource?.title ?? 'Sección no disponible'
  const renderLink = ([route, label, icon]: readonly [string, string, string]) => {
    const href = route ? `/gestion/${route}` : '/gestion'
    const active = (route.includes('/') ? routePath === route : section === route)
    return <ProductLink key={route} href={href} aria-current={active ? 'page' : undefined} onClick={event => {
      if (!menu || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      setMenu(false)
      window.requestAnimationFrame(() => {
        if (window.location.pathname === href) document.querySelector<HTMLElement>('.admin-main h1')?.focus()
        else menuToggle.current?.focus()
      })
    }}><span aria-hidden="true">{icon}</span>{label}</ProductLink>
  }
  let content
  if (!section) content = <Dashboard />
  else if (section === 'incorporar-cliente' && parts.length === 1) content = <OnboardClient search={search} />
  else if (section === 'configuracion') content = <Settings search={search} />
  else if (section === 'cuenta') content = <Account user={user} />
  else if (section === 'actividad') content = <Activity search={search} />
  else if (commissions) content = <Commissions section={section === 'comisiones' ? 'commissions' : 'commission-rules'} search={search}
    id={section === 'comisiones' && parts[1] !== 'avisos' ? parts[1] : undefined}
    tab={section === 'comisiones' ? parts[1] === 'avisos' ? 'avisos' : parts[2] : undefined} />
  else if (section === 'planes-de-adhesion') content = parts[1] ? <ProviderMembershipDetail key={parts[1]} providerId={parts[1]} /> : <ProviderMembershipPlans />
  else if (section === 'beneficios-destacados') content = <FeaturedBenefitsPage search={search} />
  else if (routePath === 'propuestas-inicio') content = <HomeProposalsPage search={search} />
  else if (isAnalyticsRoute) content = <VisitAnalyticsPage search={search} />
  else if (isFinanceRoute) content = <FinanceAnalyticsPage search={search} />
  else if (resource) content = parts[1] === 'nuevo' && resource.fields ? <NewRecord key={`${resource.key}:nuevo`} resource={resource} search={search} /> : parts[1] ? <RecordDetail key={`${resource.key}:${parts[1]}`} resource={resource} id={parts[1]} search={search} /> : <ResourceList key={resource.key} resource={resource} search={search} />
  else content = <section className="admin-panel"><h2>Sección no disponible</h2><ProductLink href="/gestion">Volver al inicio</ProductLink></section>
  return <div className={`workspace admin-workspace${operational ? ' admin-operational' : ''}${inventory ? ' admin-inventory' : ''}${directory ? ' admin-directory' : ''}${benefits ? ' admin-benefits' : ''}${management ? ' admin-management' : ''}`}>
    <a className="skip-link" href="#contenido">Saltar al contenido</a>
    <aside className="workspace-sidebar admin-sidebar">
      <a className="workspace-brand" href="/"><img src="/logo-llave-extra.png" width="145" height="81" alt="Llave Extra" /></a>
      <div className="workspace-role"><span className="workspace-dot" />Espacio Administrador</div>
      <button ref={menuToggle} type="button" className="workspace-menu" aria-controls="admin-nav" aria-expanded={menu} onClick={() => setMenu(value => !value)}>Menú <span aria-hidden="true">{menu ? '−' : '+'}</span></button>
      <nav id="admin-nav" ref={sidebarNav} aria-label="Panel de administración" className={menu ? 'is-open' : ''} onKeyDown={event => {
        if (event.key !== 'Escape' || !menu) return
        setMenu(false)
        menuToggle.current?.focus()
      }}>
        <div className="admin-nav-primary">{primaryLinks.map(renderLink)}</div>
        {navGroups.map(group => {
          const expanded = groupChoice.id === group.id
          const id = `admin-nav-${group.id}`
          return <div key={group.id}>
            <button type="button" className="admin-nav-toggle" data-current={activeGroup === group.id} aria-expanded={expanded} aria-controls={id} onClick={() => setGroupChoice({ section, id: expanded ? undefined : group.id })}>
              <span className="admin-nav-icon" aria-hidden="true">{group.icon}</span>{group.label}<span className="admin-nav-chevron" aria-hidden="true">⌄</span>
            </button>
            <div id={id} className="admin-nav-group" hidden={!expanded}>{linksFor(group.routes).map(renderLink)}{group.id === 'creditos' && [analyticsLink, financeLink].map(renderLink)}</div>
          </div>
        })}
      </nav>
      <div className="workspace-sidebar-bottom admin-sidebar-bottom"><ProductLink href="/"><span aria-hidden="true">↗</span> Volver al sitio</ProductLink></div>
    </aside>
    <div className="workspace-body">
      <header className="workspace-header"><span>USHUAIA · RED LOCAL</span><div><ProductLink className="admin-account-link" href="/gestion/cuenta" aria-current={section === 'cuenta' ? 'page' : undefined}><strong>Mi cuenta</strong><span className="workspace-email">{user.email}</span></ProductLink><button className="button button-ghost" onClick={() => window.dispatchEvent(new Event('llave:logout'))}>Salir</button></div></header>
      <main id="contenido" tabIndex={-1} className="workspace-main admin-main"><div className="workspace-heading">{section && !operational && <p className="eyebrow">GESTIÓN DE LLAVE EXTRA</p>}<h1 id={operational ? 'admin-list-title' : undefined} tabIndex={-1}>{title}</h1></div>{content}<footer className="workspace-footer">LLAVE EXTRA <span>Conectamos lo mejor de Ushuaia.</span></footer></main>
    </div>
  </div>
}

const primaryRoutes: readonly string[] = ['', 'pedidos', 'productos', 'beneficios', 'comisiones']
const navGroups: readonly { id: string; label: string; icon: string; routes: readonly string[] }[] = [
  { id: 'red', label: 'Red y usuarios', icon: '◉', routes: ['usuarios', 'prestadores', 'planes-de-adhesion', 'colaboradores', 'incorporar-cliente'] },
  { id: 'tienda', label: 'Tienda', icon: '▦', routes: ['categorias-tienda', 'movimientos-stock', 'cancelaciones', 'operaciones-pago'] },
  { id: 'creditos', label: 'Créditos y visitas', icon: '✦', routes: ['consumos', 'billeteras', 'ajustes', 'reglas-creditos', 'reglas-comisiones', 'analitica'] },
  { id: 'administracion', label: 'Administración', icon: '⚙', routes: ['actividad', 'configuracion'] },
]

const linksFor = (routes: readonly string[]) => routes.flatMap(route => mainLinks.filter(link => link[0] === route))
const primaryLinks = [...linksFor(primaryRoutes), ...mainLinks.filter(([route]) =>
  route !== 'cuenta' && !primaryRoutes.includes(route) && !navGroups.some(group => group.routes.includes(route))
)]
