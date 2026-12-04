import { cleanup, createEvent, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ProductShell } from './Layout'
import { defaultSiteSettings } from './useSiteSettings'

const dialogMethods = ['showModal', 'close'].map(name => [name, Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, name)] as const)
afterEach(() => {
  cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals()
  for (const [name, descriptor] of dialogMethods) {
    if (descriptor) Object.defineProperty(HTMLDialogElement.prototype, name, descriptor)
    else Reflect.deleteProperty(HTMLDialogElement.prototype, name)
  }
})

function mockDialog() {
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value(this: HTMLDialogElement) { this.open = true } },
    close: { configurable: true, value(this: HTMLDialogElement) { this.open = false; this.dispatchEvent(new Event('close')) } },
  })
}

describe('configuración pública en el pie de página', () => {
  it.each([
    'contacto?cc=otro@example.test',
    'contacto#privado@example.test',
    'contacto%0D%0A@example.test',
    'contacto+alias@example.test',
    '"contacto@interno"@example.test',
  ])('conserva %s como una sola dirección de correo', contact_email => {
    render(<ProductShell user={null} path="/" settings={{ ...defaultSiteSettings, contact_email }}>Inicio</ProductShell>)

    const link = screen.getByRole('link', { name: contact_email })
    const url = new URL((link as HTMLAnchorElement).href)
    expect(url.protocol).toBe('mailto:')
    expect(url.search).toBe('')
    expect(url.hash).toBe('')
    expect(decodeURIComponent(url.pathname)).toBe(contact_email)
  })

  it('presenta los textos configurables como texto literal', () => {
    const footer_text = '<img src=x onerror=window.auditExecuted=true>'
    render(<ProductShell user={null} path="/" settings={{ ...defaultSiteSettings, footer_text }}>Inicio</ProductShell>)

    expect(screen.getByText(footer_text)).toBeTruthy()
    expect(document.querySelector('[onerror]')).toBeNull()
  })
})

describe('acciones de contacto y QR en la interfaz pública', () => {
  it('da a Contacto un botón propio en el pie del sitio', () => {
    render(<ProductShell user={null} path="/">Inicio</ProductShell>)
    const footer = screen.getByRole('contentinfo')
    const contact = within(footer).getByRole('link', { name: 'Contacto' })
    expect(contact.getAttribute('href')).toBe('/contacto')
    expect(contact.classList.contains('button')).toBe(true)
    expect(within(footer).getByRole('link', { name: 'Créditos de imágenes y mapa' })).toBeTruthy()
  })

  it('abre Contacto arriba y enfoca su título, incluso si ya estás en esa página', () => {
    const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    const app = (path: string, title: string) => <ProductShell user={null} path={path}><main id="contenido"><h1>{title}</h1></main></ProductShell>
    const { rerender } = render(app('/', 'Inicio'))
    const navigate = vi.fn()
    window.addEventListener('llave:navigate', navigate, { once: true })
    fireEvent.click(within(screen.getByRole('contentinfo')).getByRole('link', { name: 'Contacto' }))
    expect(navigate.mock.calls[0]?.[0].detail).toBe('/contacto')
    expect(scroll).not.toHaveBeenCalled()

    rerender(app('/contacto', 'Ponete en contacto'))
    expect(scroll).toHaveBeenCalledWith({ top: 0, left: 0, behavior: 'instant' })
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Ponete en contacto' }))

    const samePage = createEvent.click(within(screen.getByRole('contentinfo')).getByRole('link', { name: 'Contacto' }))
    fireEvent(within(screen.getByRole('contentinfo')).getByRole('link', { name: 'Contacto' }), samePage)
    expect(samePage.defaultPrevented).toBe(true)
    expect(scroll).toHaveBeenCalledTimes(2)
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Ponete en contacto' }))
  })

  it('reúne los dos flotantes cuando hay WhatsApp, sin inventar un enlace si falta', () => {
    const settings = { ...defaultSiteSettings, whatsapp_url: 'https://wa.me/10000000000' }
    const { rerender } = render(<ProductShell user={null} path="/contacto" settings={settings}>Contacto</ProductShell>)
    const whatsapp = screen.getByRole('link', { name: 'Contactar por WhatsApp' })
    expect(whatsapp.getAttribute('href')).toBe(settings.whatsapp_url)
    expect(whatsapp.getAttribute('rel')).toContain('noopener')
    expect(whatsapp.parentElement).toBe(screen.getByRole('button', { name: 'Usar un QR' }).parentElement)
    rerender(<ProductShell user={null} path="/contacto">Contacto</ProductShell>)
    expect(screen.queryByRole('link', { name: 'Contactar por WhatsApp' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Usar un QR' })).toBeTruthy()
  })

  it('ofrece registro e ingreso antes de la cámara y devuelve el foco al cerrar', () => {
    mockDialog()
    const getUserMedia = vi.fn()
    vi.stubGlobal('navigator', Object.create(navigator, { mediaDevices: { value: { getUserMedia } } }))
    render(<ProductShell user={null} path="/">Inicio</ProductShell>)

    const trigger = screen.getByRole('button', { name: 'Usar un QR' })
    expect(trigger.getAttribute('aria-haspopup')).toBe('dialog')
    fireEvent.click(trigger)
    const dialog = screen.getByRole('dialog', { name: 'Creá una cuenta para usar el QR' })
    expect(document.activeElement).toBe(within(dialog).getByRole('heading'))
    expect(within(dialog).getByRole('link', { name: 'Crear mi cuenta' }).getAttribute('href')).toBe('/registro')
    expect(within(dialog).getByRole('link', { name: 'Ya tengo cuenta' }).getAttribute('href')).toBe('/ingresar')
    expect(getUserMedia).not.toHaveBeenCalled()
    fireEvent(dialog, new Event('cancel', { cancelable: true }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(trigger)
  })

  it('navega al registro en la misma pestaña y enfoca el título de destino', () => {
    mockDialog()
    const app = (path: string, heading: string) => <ProductShell user={null} path={path}><main id="contenido"><h1>{heading}</h1></main></ProductShell>
    const { rerender } = render(app('/', 'Inicio'))
    const navigate = vi.fn()
    window.addEventListener('llave:navigate', navigate, { once: true })
    fireEvent.click(screen.getByRole('button', { name: 'Usar un QR' }))
    const dialog = screen.getByRole('dialog')
    fireEvent.click(within(dialog).getByRole('link', { name: 'Crear mi cuenta' }))
    expect(navigate.mock.calls[0]?.[0].detail).toBe('/registro')
    expect(screen.queryByRole('dialog')).toBeNull()
    rerender(app('/registro', 'Creá tu cuenta'))
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Creá tu cuenta' }))
  })

  it('no duplica el escáner del Cliente ni el acceso al registro en su propia página', () => {
    const { rerender } = render(<ProductShell user={null} path="/registro">Registro</ProductShell>)
    expect(screen.queryByRole('button', { name: 'Usar un QR' })).toBeNull()
    rerender(<ProductShell user={{ id: 41, email: 'cliente@example.test', role: 'TOURIST', email_verified: true }} path="/">Inicio</ProductShell>)
    expect(screen.queryByRole('button', { name: 'Usar un QR' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Escanear QR' })).toBeTruthy()
  })
})
