import { useLayoutEffect, useRef } from 'react'
import type { MouseEventHandler, ReactNode } from 'react'
import { ClientNavigation } from './navigation/ClientNavigation'
import './ui/client.css'
import type { User } from './api'
import type { SiteSettings } from './admin/types'
import { defaultSiteSettings } from './useSiteSettings'
import { ProductLink } from './navigation'
import { contactEmailHref } from './contactLinks'
import { WhatsAppIcon } from './WhatsAppIcon'
import { isPublicShowcase } from './public-showcase'
import { GuestQrAction } from './GuestQrAction'
import type { GuestAccessPath } from './GuestQrAction'

import './ui/contact.css'
import './ui/tourist-edition.css'
import './ui/footer.css'
import './ui/network-page.css'
export function Brand({ name = 'Llave Extra' }: { name?: string }) { return <a href="/" className="product-brand"><img src="/logo-llave-extra.png" alt={name} width="145" height="81" /></a> }

function Header({ user, settings, path }: { user: User | null; settings: SiteSettings; path: string }) {
  const guestHeader = path === '/ingresar' ? 'guest-header' : 'product-header--public'
  return <header className={user ? 'product-header' : `product-header ${guestHeader}`}>
    <a className="skip-link" href="#contenido">Saltar al contenido</a>
    <div className="product-header-inner">
      <Brand name={settings.site_name} />
      {user?.role === 'TOURIST'
        ? <ClientNavigation key={user.id} user={user} path={path} />
        : <nav aria-label="Navegación principal">
          <a href="/beneficios">Beneficios</a>
          <ProductLink href="/red" aria-current={path === '/red' ? 'page' : undefined}>Red Llave Extra</ProductLink>
          <a href="/tienda">Tienda</a>
          <a href="/#como-funciona">Cómo funciona</a>
          {user?.role === 'ADMIN' && <a href="/gestion">Administrar</a>}
          {(user?.role === 'PROVIDER' || user?.role === 'COLLABORATOR') && <a href="/espacio">Mi espacio</a>}
        </nav>}
      <div className="product-header-actions">
        {user ? <>
          <span className="product-user-email">{user.email}</span>
          <button className="button button-ghost" onClick={() => window.dispatchEvent(new Event('llave:logout'))}>Salir</button>
        </> : <>
          <ProductLink className="button button-ghost" href="/ingresar">Ya tengo cuenta</ProductLink>
          <ProductLink className="button button-orange" href="/registro">Crear mi cuenta</ProductLink>
        </>}
      </div>
    </div>
  </header>
}

function Footer({ settings, onContact }: { settings: SiteSettings; onContact: MouseEventHandler<HTMLAnchorElement> }) {
  const emailHref = contactEmailHref(settings.contact_email)
  return <footer className="product-footer">
    <div className="content-width product-footer-inner">
      <div className="product-footer-main">
        <div className="product-footer-brand">
          <Brand name={settings.site_name} />
          <p>{settings.footer_text}</p>
        </div>
        <div className="product-footer-contact-group">
          <h2>Hablemos</h2>
          <ProductLink href="/contacto" onClick={onContact} className="button product-footer-contact">
            Contacto <span aria-hidden="true">→</span>
          </ProductLink>
          {(emailHref || settings.whatsapp_url || settings.instagram_url) && <ul className="product-footer-links">
            {emailHref && <li><a href={emailHref}>{settings.contact_email}</a></li>}
            {settings.whatsapp_url && <li><a href={settings.whatsapp_url} target="_blank" rel="noopener noreferrer">WhatsApp</a></li>}
            {settings.instagram_url && <li><a href={settings.instagram_url} target="_blank" rel="noopener noreferrer">Instagram</a></li>}
          </ul>}
        </div>
      </div>
      <div className="product-footer-meta">
        <a href="/creditos-imagenes">Créditos de imágenes y mapa</a>
      </div>
    </div>
  </footer>
}

function focusContent(content: HTMLElement | null, goToTop = false) {
  const heading = content?.querySelector<HTMLElement>('h1')
  if (heading) heading.tabIndex = -1
  const target = heading ?? content
  if (goToTop) {
    target?.focus({ preventScroll: true })
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
  } else {
    target?.focus()
  }
}

export function ProductShell({ user, path, children, settings = defaultSiteSettings, settingsError = false, retrySettings }: { user: User | null; path: string; children: ReactNode; settings?: SiteSettings; settingsError?: boolean; retrySettings?: () => void }) {
  const content = useRef<HTMLDivElement>(null)
  const pendingAccess = useRef<GuestAccessPath | '/contacto' | null>(null)
  const route = path.replace(/\/+$/, '') || '/'
  const guestQr = !user && route !== '/registro'

  useLayoutEffect(() => {
    if (pendingAccess.current !== route) return
    pendingAccess.current = null
    focusContent(content.current, route === '/contacto')
  }, [route])

  const onContact: MouseEventHandler<HTMLAnchorElement> = event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    if (route === '/contacto') {
      event.preventDefault()
      focusContent(content.current, true)
    } else {
      pendingAccess.current = '/contacto'
    }
  }

  const useRedesign = isPublicShowcase(path) || ((!user || user.role === 'TOURIST') && !/^\/(?:tienda|gestion|prestador|colaborador|admin)(?:\/|$)/.test(path))
  return <div className={useRedesign ? 'product-shell tourist-edition' : 'product-shell'}>
    <Header user={user} path={path} settings={settings} />
    {settingsError && <div className="product-notice" role="status">No pudimos actualizar los textos y contactos del sitio. <button onClick={retrySettings}>Volver a intentar</button></div>}
    <div ref={content} className="client-page-content" role="region" aria-label="Contenido de la página" tabIndex={-1}>{children}</div>
    <Footer settings={settings} onContact={onContact} />
    {(guestQr || settings.whatsapp_url) && <div className="product-quick-actions">
      {guestQr && <GuestQrAction key={route} onAccess={destination => { pendingAccess.current = destination }} onLoginPage={route === '/ingresar'} />}
      {settings.whatsapp_url && <a className="product-quick-action contact-whatsapp-fab" aria-label="Contactar por WhatsApp" href={settings.whatsapp_url} target="_blank" rel="noopener noreferrer"><WhatsAppIcon /></a>}
    </div>}
  </div>
}

export function ButtonLink({ href, children, tone = 'orange' }: { href: string; children: ReactNode; tone?: 'orange' | 'dark' | 'white' }) { return <a href={href} className={`button button-${tone}`}>{children}</a> }
