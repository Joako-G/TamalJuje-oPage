import { useState } from 'react'

interface Props {
  label: string
  question: string
  disabled?: boolean
  danger?: boolean
  onConfirm: () => void
}

/** Botón en dos pasos, para lo que no se deshace con otro toque. */
export function ConfirmButton({ label, question, disabled, danger, onConfirm }: Props) {
  const [asking, setAsking] = useState(false)
  const className = danger ? 'button button-danger' : 'button'

  if (!asking) {
    return <button className={className} type="button" disabled={disabled} onClick={() => setAsking(true)}>{label}</button>
  }
  return (
    <span role="group" aria-label={question} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem' }}>
      <span>{question}</span>
      <button className={className} type="button" autoFocus disabled={disabled}
        onClick={() => { setAsking(false); onConfirm() }}>
        Sí
      </button>
      <button className="button" type="button" onClick={() => setAsking(false)}>No</button>
    </span>
  )
}
