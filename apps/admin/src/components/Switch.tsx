import styles from './Switch.module.css'

interface Props {
  checked: boolean
  label: string
  /** De qué es el interruptor, para lectores de pantalla. */
  subject: string
  disabled: boolean
  onChange: (checked: boolean) => void
}

export function Switch({ checked, label, subject, disabled, onChange }: Props) {
  return (
    <button className={styles.switch} type="button" role="switch" aria-checked={checked}
      aria-label={`${subject}: ${label}`} disabled={disabled} onClick={() => onChange(!checked)}>
      <span className={styles.track} aria-hidden="true" />
      <span>{label}</span>
    </button>
  )
}
