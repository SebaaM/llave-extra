export function contactEmailHref(email: string) {
  const separator = email.lastIndexOf('@')
  if (separator < 1 || separator === email.length - 1) return undefined

  const localPart = encodeURIComponent(email.slice(0, separator))
  const domain = encodeURIComponent(email.slice(separator + 1))
  return `mailto:${localPart}@${domain}`
}

export function benefitContactHref(channel: 'WHATSAPP' | 'EMAIL', destination: string, title: string, reference: string) {
  const message = `Hola, me interesa el beneficio "${title}". Referencia de contacto: ${reference}.`
  if (channel === 'WHATSAPP') {
    return /^\+[1-9][0-9]{6,14}$/.test(destination)
      ? `https://wa.me/${destination.slice(1)}?text=${encodeURIComponent(message)}`
      : undefined
  }
  const mailto = contactEmailHref(destination)
  return mailto ? `${mailto}?subject=${encodeURIComponent('Consulta por beneficio')}&body=${encodeURIComponent(message)}` : undefined
}
