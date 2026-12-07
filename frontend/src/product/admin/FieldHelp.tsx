import { useEffect, useRef, useState } from 'react'

export function FieldHelp({ id, label, text }: { id: string; label: string; text: string }) {
  const [open, setOpen] = useState(false)
  const [pinned, setPinned] = useState(false)
  const container = useRef<HTMLSpanElement>(null)
  const button = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const close = () => { setOpen(false); setPinned(false) }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !container.current?.contains(event.target)) close()
    }
    document.addEventListener('keydown', escape)
    document.addEventListener('pointerdown', outside)
    return () => {
      document.removeEventListener('keydown', escape)
      document.removeEventListener('pointerdown', outside)
    }
  }, [open])

  return <span ref={container} className="admin-field-help"
    onPointerEnter={event => { if (event.pointerType === 'mouse') setOpen(true) }}
    onPointerLeave={() => { if (!pinned && document.activeElement !== button.current) setOpen(false) }}>
    <button ref={button} type="button" aria-label={`Ayuda sobre ${label}`} aria-describedby={id}
      onFocus={() => setOpen(true)}
      onBlur={() => { setOpen(false); setPinned(false) }}
      onClick={() => { setOpen(!pinned); setPinned(!pinned) }}>?</button>
    <span id={id} role="tooltip" hidden={!open}>{text}</span>
  </span>
}

export function FieldLabel({ id, label, help, lookup }: { id: string; label: string; help?: string; lookup?: boolean }) {
  return <span className="admin-field-label">
    {lookup ? <span>{label}</span> : <label htmlFor={id}>{label}</label>}
    {help && <FieldHelp id={`${id}-help`} label={label} text={help} />}
  </span>
}
