import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ApiError, AuthCoordinationError, api, currentSessionVersion, hasPendingLogout, invalidatePrivateState, restoreSession, signOut, verifyEmailToken } from './api'
import type { Consumption, ConsumptionResult, User } from './api'
import { messageOf } from './shared'
import { consumptionToken, captureQrIntent, verifyToken, setVerifyToken } from './qr-intent'
import { ProductShell, ButtonLink } from './Layout'
import { Auth } from './PublicPages'
import { ProfileSettings } from './ProfileSettings'
import { HomePage } from './HomePage'
import { ShopPage, ShopDetail } from './shop/ShopPage'
import { BenefitDetail, CatalogPage } from './CatalogPages'
import { CreditsPage } from './CreditsPage'
import { ContactPage } from './ContactPage'
import { QrPage } from './ReferencePage'
import { NetworkPage } from './QrSelection'
import { Trip } from './JourneyPage'
import { ConsumePage } from './ConsumptionPage'
import { ProductLink } from './navigation'
import { Workspace } from './workspace/Workspace'
import { workspaceHome } from './workspace/data'
import { AdminWorkspace } from './admin/AdminWorkspace'
import { checkAdminNavigation } from './admin/hooks'
import { useSiteSettings } from './useSiteSettings'
import { useQrContext } from './useQrContext'
import { useVisitCommand } from './useVisitCommand'
import { isPublicHome, isPublicShowcase } from './public-showcase'
import { participantMessageRoute } from './commissionRoutes'
import { useJourneyData } from './journey/useJourneyData'

const clientPath = (path: string) => {
  const normalized = path.replace(/\/+$/, '')
  if (normalized === '/recomendaciones') return '/beneficios'
  return normalized === '/red' ? '/red' : path
}

const publicJourneyDestinations: Record<string, readonly string[]> = {
  '/': ['/referencia', '/consumo'],
  '/index.html': ['/referencia', '/consumo'],
  '/referencia': ['/ingresar', '/registro'],
  '/consumo': ['/ingresar'],
  '/restablecer-clave': ['/recuperar', '/ingresar'],
}

const logoutNotice = 'La sesión se quitó de este dispositivo, pero no pudimos confirmar su cierre completo. Iniciá sesión de nuevo solo si querés continuar.'
const emptyHistory: Consumption[] = []

function openNetwork() {
  window.history.replaceState({}, '', '/red')
  window.dispatchEvent(new PopStateEvent('popstate'))
  document.scrollingElement?.scrollTo({ top: 0, left: 0, behavior: 'instant' })
}

export default function ProductApp() {
  const [path, setPath] = useState(() => clientPath(window.location.pathname))
  const [search, setSearch] = useState(window.location.search)
  const [user, setUser] = useState<User | null>(null)
  const [authReady, setAuthReady] = useState(false)
  const [notice, setNotice] = useState(() => hasPendingLogout() ? logoutNotice : '')
  const [pageError, setPageError] = useState('')
  const [receipt, setReceipt] = useState<ConsumptionResult | null>(null)
  const [verifiedLink, setVerifiedLink] = useState(false)
  const identityRef = useRef<number | null>(null)
  const locationRef = useRef(`${window.location.pathname}${window.location.search}`)
  const pendingPublicFocus = useRef<string | null>(null)
  const site = useSiteSettings()
  const renderedSessionVersion = currentSessionVersion()
  const qr = useQrContext(user, path)
  const clearQrContext = qr.clear
  const visit = useVisitCommand()
  const resetVisit = visit.reset

  const stillCurrent = useCallback(
    (version: number, identity: number | null) => version === currentSessionVersion()
      && identity !== null
      && identityRef.current === identity,
    [],
  )
  const showPageError = useCallback((error: unknown) => setPageError(messageOf(error)), [])
  const { journey, personalDetails, refreshProfile, clear: clearJourney, load: loadTrip, preload: preloadTrip } = useJourneyData(
    user?.role === 'TOURIST' ? user.id : undefined, path, stillCurrent, showPageError,
  )

  const accountRefreshSequence = useRef(0)
  const refreshAccount = useCallback(async () => {
    const sequence = ++accountRefreshSequence.current
    const version = currentSessionVersion(), identity = identityRef.current
    if (identity === null) return
    const account = await api<User>('/api/v1/auth/me/')
    if (sequence !== accountRefreshSequence.current || !stillCurrent(version, identity) || account.id !== identity) return
    setUser(current => current?.email === account.email && current.role === account.role
      && current.email_verified === account.email_verified
      && current.commercial_consumptions_mode === account.commercial_consumptions_mode ? current : account)
    return account
  }, [stillCurrent])

  async function resendVerification(account: User) {
    const version = currentSessionVersion()
    await api('/api/v1/auth/resend-verification/', { method: 'POST', auth: false, body: { email: account.email } })
    if (stillCurrent(version, account.id)) setNotice('Si corresponde, recibirás un email para verificar tu cuenta.')
  }

  const clearPrivateData = useCallback(() => {
    resetVisit()
    setReceipt(null)
    clearJourney()
  }, [resetVisit, clearJourney])

  const clearAccount = useCallback((keepIntent = false) => {
    clearQrContext(keepIntent)
    identityRef.current = null
    setUser(null)
    clearPrivateData()
  }, [clearPrivateData, clearQrContext])

  useEffect(() => {
    const applyLocation = () => {
      setReceipt(null)
      captureQrIntent()
      const normalized = clientPath(window.location.pathname)
      if (normalized !== window.location.pathname) window.history.replaceState({}, '', `${normalized}${window.location.search}`)
      const next = `${window.location.pathname}${window.location.search}`
      locationRef.current = next
      setPath(window.location.pathname)
      setSearch(window.location.search)
      setPageError('')
    }
    const onPopState = () => {
      const next = `${window.location.pathname}${window.location.search}`
      if (locationRef.current.startsWith('/gestion') && next !== locationRef.current && !checkAdminNavigation()) {
        window.history.pushState({}, '', locationRef.current)
        return
      }
      pendingPublicFocus.current = null
      applyLocation()
    }
    const route = (event: Event) => {
      const target = (event as CustomEvent<string>).detail
      if (locationRef.current.startsWith('/gestion') && target !== locationRef.current && !checkAdminNavigation()) return
      const from = locationRef.current.split('?', 1)[0]
      pendingPublicFocus.current = publicJourneyDestinations[from]?.includes(target) ? target : null
      window.history.pushState({}, '', target)
      applyLocation()
    }
    applyLocation()
    window.addEventListener('popstate', onPopState)
    window.addEventListener('llave:navigate', route)
    return () => {
      window.removeEventListener('popstate', onPopState)
      window.removeEventListener('llave:navigate', route)
    }
  }, [])

  useLayoutEffect(() => {
    if (authReady && user?.role === 'TOURIST' && path === '/referencia' && window.location.pathname === path && qr.state.status === 'ready') {
      openNetwork()
    }
  }, [authReady, user, path, qr.state.status])

  useLayoutEffect(() => {
    if (!authReady || pendingPublicFocus.current !== path) return
    pendingPublicFocus.current = null
    if (user) return
    const heading = document.querySelector<HTMLHeadingElement>('#contenido h1')
    if (!heading) return
    heading.tabIndex = -1
    heading.focus({ preventScroll: true })
    document.scrollingElement?.scrollTo({ top: 0, left: 0, behavior: 'instant' })
  }, [authReady, path, user])

  useEffect(() => {
    const heading = document.querySelector<HTMLElement>('#contenido h1')
    const title = heading?.textContent?.replace(/\s+/g, ' ').trim() || 'Beneficios para tu viaje'
    document.title = `${title} · ${site.settings.site_name}`
  }, [path, authReady, user, site.settings.site_name, site.settings.home_title, qr.state.status, qr.state.collaborator?.name])

  useEffect(() => {
    const handler = () => {
      clearAccount()
      setPageError('')
      setNotice('Tu sesión cambió. Volvé a ingresar para continuar.')
    }
    window.addEventListener('llave:session-replaced', handler)
    return () => window.removeEventListener('llave:session-replaced', handler)
  }, [clearAccount])

  useEffect(() => {
    let active = true
    restoreSession().then(async current => {
      if (!active) return
      identityRef.current = current?.id ?? null
      setUser(current)
      const openingPath = clientPath(window.location.pathname)
      const openingShop = openingPath === '/tienda' || openingPath.startsWith('/tienda/')
      if (current?.role === 'TOURIST' && !openingShop && !isPublicShowcase(openingPath)) {
        const version = currentSessionVersion()
        await preloadTrip(current.id, openingPath).catch(error => {
          if (active && stillCurrent(version, current.id)) showPageError(error)
        })
      }
    }).catch(error => {
      if (!active) return
      if (error instanceof AuthCoordinationError) setNotice(error.message)
      else if (!(error instanceof ApiError && error.status === 401)) setPageError(messageOf(error))
    }).finally(() => {
      if (active) setAuthReady(true)
    })
    return () => { active = false }
  }, [preloadTrip, showPageError, stillCurrent])

  useEffect(() => {
    const handler = () => {
      if (path.startsWith('/gestion') && !checkAdminNavigation()) return
      // Hide the current account's private state before starting network I/O.
      clearAccount()
      setPageError('')
      setNotice(logoutNotice)
      void signOut().then(() => {
        setNotice('')
        window.history.pushState({}, '', '/')
        setPath('/')
      }).catch(() => {
        setNotice(`${logoutNotice} Para volver a entrar, usá un navegador actualizado en una conexión segura (HTTPS).`)
        window.history.pushState({}, '', '/')
        setPath('/')
      })
    }
    window.addEventListener('llave:logout', handler)
    return () => window.removeEventListener('llave:logout', handler)
  }, [clearAccount, path])

  useEffect(() => {
    const handler = () => {
      invalidatePrivateState()
      clearAccount()
      setNotice('Tu acceso administrativo cambió. Ingresá de nuevo si necesitás continuar.')
      window.history.replaceState({}, '', '/ingresar')
      locationRef.current = '/ingresar'
      setPath('/ingresar')
      setSearch('')
    }
    window.addEventListener('llave:admin-revoked', handler)
    return () => window.removeEventListener('llave:admin-revoked', handler)
  }, [clearAccount])

  useEffect(() => {
    if (!verifyToken) return
    let active = true
    verifyEmailToken(verifyToken).then(() => {
      if (!active) return
      setVerifyToken(null)
      setVerifiedLink(true)
      setNotice('Email verificado. Ya podés volver a tu cuenta.')
    }).catch(error => { if (active) setPageError(messageOf(error)) })
    return () => { active = false }
  }, [])

  const accountId = user?.id
  useEffect(() => {
    if (!authReady || accountId === undefined) return
    const inAccount = path === '/perfil' || path === '/colaborador/cuenta'
    if (!inAccount && !(path === '/verificar-email' && verifiedLink)) return
    const refresh = () => { void refreshAccount().catch(() => { /* La cuenta conserva el último estado confirmado. */ }) }
    const visible = () => { if (document.visibilityState === 'visible') refresh() }
    refresh()
    if (!inAccount) return
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', visible)
    return () => {
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [authReady, accountId, path, refreshAccount, verifiedLink])

  useEffect(() => {
    if (!authReady || !user) return
    if (path === '/espacio' || (user.role === 'ADMIN' && path === '/admin')) {
      const target = workspaceHome(user)
      window.history.replaceState({}, '', target)
      window.dispatchEvent(new PopStateEvent('popstate'))
    }
  }, [authReady, user, path])

  useEffect(() => {
    window.addEventListener('llave:referral-intent', visit.newIntent)
    window.addEventListener('llave:consumption-intent', visit.newIntent)
    window.addEventListener('llave:qr-context-changed', visit.newIntent)
    return () => {
      window.removeEventListener('llave:referral-intent', visit.newIntent)
      window.removeEventListener('llave:consumption-intent', visit.newIntent)
      window.removeEventListener('llave:qr-context-changed', visit.newIntent)
    }
  }, [visit.newIntent])

  const isProductPublic = isPublicHome(path)
  const isAuth = ['/registro', '/ingresar', '/recuperar', '/restablecer-clave'].includes(path)
  const redirectToRole = user && user.role !== 'TOURIST'
  const shellUser = authReady ? user : null
  const onLogin = (current: User) => {
    clearPrivateData()
    identityRef.current = current.id
    setUser(current)
    setNotice('')
    setPageError('')
    const next = path === '/ingresar' ? new URLSearchParams(search).get('next') ?? '' : ''
    const target = current.role === 'TOURIST'
      ? consumptionToken ? '/consumo' : qr.hasPendingIntent() ? '/referencia' : '/mi-viaje'
      : participantMessageRoute(next, current.role) ? next : workspaceHome(current)
    if (current.role === 'TOURIST') void preloadTrip(current.id, target).catch(showPageError)
    window.history.pushState({}, '', target)
    locationRef.current = target
    setPath(target)
    setSearch('')
  }

  const retry = (identity: number) => {
    setPageError('')
    void loadTrip(identity).catch(showPageError)
  }

  const renderContent = () => {
    if (isProductPublic) return <HomePage settings={site.settings} />
    if (path === '/tienda' || path === '/tienda/') return <ShopPage />
    if (path.startsWith('/tienda/')) return <ShopDetail slug={path.slice('/tienda/'.length).replace(/\/$/, '')} />
    if (path === '/beneficios') return <CatalogPage search={search} />
    if (path.startsWith('/beneficios/')) return <BenefitDetail id={path.slice('/beneficios/'.length)} tourist={user?.role === "TOURIST"} />
    if (path === '/creditos-imagenes') return <CreditsPage />
    if (path === '/contacto' || path === '/contacto/') return <ContactPage settings={site.settings} />
    if (!authReady) return <main id="contenido" className="product-loading" role="status">Preparando tu viaje…</main>
    if (path === '/verificar-email') {
      return <main id="contenido" className="product-empty content-width"><h1>Verificá tu email</h1><p>{pageError || notice || 'Usá el enlace que enviamos a tu correo para confirmar tu cuenta.'}</p><ProductLink href="/ingresar">Ir a ingresar</ProductLink></main>
    }
    if (isAuth) {
      return <Auth
        key={path}
        mode={path === '/registro' ? 'register' : path === '/ingresar' ? 'login' : path === '/recuperar' ? 'forgot' : 'reset'}
        referral={qr.draftToken || null}
        onLogin={onLogin}
        onLoginStart={() => clearAccount(true)}
        onRegistered={email => {
          setNotice(`Cuenta creada para ${email}. Verificá el email para habilitar consumos.`)
          window.history.pushState({}, '', '/ingresar')
          setPath('/ingresar')
        }}
      />
    }
    const customer = user?.role === 'TOURIST'
    if (path === '/red' || (path === '/referencia' && customer && (qr.state.collaborator || qr.state.status === 'loading'))) {
      return <NetworkPage coordinator={customer ? qr : undefined} receipt={customer && receipt === visit.result ? receipt : null} />
    }
    if (path === '/referencia') return <QrPage signedIn={!!user} canRedeem={!user || customer} coordinator={qr} />
    if (!user && path === '/consumo') {
      return <main id="contenido" className="product-gate content-width">
        {consumptionToken ? <>
          <h1>Ingresá para validar tu visita.</h1>
          <p>El QR del negocio quedó disponible mientras iniciás sesión en esta pestaña.</p>
          <ProductLink className="button button-orange" href="/ingresar">Ingresar</ProductLink>
        </> : <>
          <h1>Escaneá el QR del negocio</h1>
          <p>Para validar tu visita, escaneá con la cámara del teléfono el QR que te muestra el negocio en el local.</p>
          <ProductLink className="button button-orange" href="/beneficios">Explorar beneficios</ProductLink>
        </>}
      </main>
    }
    if (!user && participantMessageRoute(path)) {
      const login = `/ingresar?${new URLSearchParams({ next: path })}`
      return <main id="contenido" className="product-gate content-width"><h1>Ingresá para ver los mensajes</h1><ButtonLink href={login}>Ingresar</ButtonLink></main>
    }
    if (!user) {
      return <main id="contenido" className="product-gate content-width"><h1>Ingresá para continuar</h1><p>Así podés consultar tu viaje y validar tus visitas.</p><div className="product-hero-actions"><ButtonLink href="/ingresar">Ingresar</ButtonLink><ButtonLink href="/registro" tone="dark">Crear mi cuenta</ButtonLink></div></main>
    }
    if (redirectToRole || path.startsWith('/prestador') || path.startsWith('/colaborador')) return <main id="contenido" className="product-gate content-width"><h1>Esta sección no corresponde a tu rol.</h1><ProductLink href={workspaceHome(user)} className="button button-dark">Ir a mi espacio</ProductLink></main>
    if (pageError) {
      return <main id="contenido" className="product-gate content-width"><h1>No pudimos cargar esta información.</h1><p role="alert">{pageError}</p><button className="button button-orange" onClick={() => retry(user.id)}>Volver a intentar</button></main>
    }
    if (path === '/mi-viaje') return <Trip key={`${user.id}:${renderedSessionVersion}`} wallet={journey?.wallet ?? null} progress={journey?.progress ?? null} history={journey?.history ?? emptyHistory} historyPending={!journey} personalDetails={personalDetails} onRefresh={() => {
      refreshProfile()
      retry(user.id)
    }} />
    if (path === '/consumo') return <ConsumePage key={`${user.id}:${renderedSessionVersion}`} context={qr.state} mode={user.commercial_consumptions_mode} refreshMode={refreshAccount} command={visit} onReferenceDenied={qr.block} onDirect={() => qr.clear()} onComplete={result => {
      const version = currentSessionVersion(), identity = user.id
      if (!stillCurrent(renderedSessionVersion, identity)) return
      if (result?.state === 'VALID' && window.location.pathname === '/consumo') {
        openNetwork()
        setReceipt(result)
      }
      void loadTrip(identity).catch(() => {
        if (stillCurrent(version, identity)) setNotice('El resultado del consumo ya fue confirmado. No pudimos actualizar Mi viaje; abrí Mi viaje y usá Actualizar. No hace falta volver a validar la visita.')
      })
    }} />
    if (path === '/perfil') {
      return <main id="contenido" className="content-width client-account-page">
        <section className="client-account-passport">
          <h1>{user.email}</h1>
          <ProfileSettings key={`${user.id}:${renderedSessionVersion}`} user={user} notice={notice} onResend={() => resendVerification(user)} />
          <ProductLink className="button button-dark" href="/mi-viaje">Ver Mi viaje</ProductLink>
        </section>
      </main>
    }
    return <main id="contenido" className="product-gate content-width"><h1>Esta sección no está disponible.</h1><a href="/">Volver a inicio</a></main>
  }

  const inAdmin = user && authReady && user.role === 'ADMIN' && (path === '/gestion' || path.startsWith('/gestion/'))
  if (inAdmin) return <AdminWorkspace key={`${user.id}:${currentSessionVersion()}:${path}`} user={user} path={path} search={search} />
  const inWorkspace = user && authReady && ((user.role === 'PROVIDER' && (path === '/prestador' || path.startsWith('/prestador/'))) || (user.role === 'COLLABORATOR' && (path === '/colaborador' || path.startsWith('/colaborador/'))))
  if (inWorkspace) return <Workspace key={`${user.id}:${currentSessionVersion()}:${path}`} user={user} path={path} notice={notice} onResend={() => resendVerification(user)} />
  return <ProductShell path={path} user={shellUser} settings={site.settings} settingsError={site.error} retrySettings={site.retry}>{notice && path !== '/verificar' && path !== '/perfil' && <div className="product-notice" role="status">{notice}</div>}{renderContent()}</ProductShell>
}
