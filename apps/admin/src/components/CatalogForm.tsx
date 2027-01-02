import { useRef, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useFocusInvalid } from '../hooks/useFocusInvalid'
import { ConfirmButton } from './ConfirmButton'
import styles from './CatalogForm.module.css'

interface Props {
  busy: boolean
  error: string | null
  children: ReactNode
  onSave: () => void
  /** Solo al editar. */
  archive?: { label: string; question: string; onConfirm: () => void }
}

/** Marco común de los formularios de platos y guarniciones. */
export function CatalogForm({ busy, error, children, onSave, archive }: Props) {
  const formRef = useRef<HTMLFormElement>(null)
  useFocusInvalid(formRef, error)

  return (
    <form ref={formRef} className={styles.form} noValidate aria-busy={busy}
      onSubmit={(event) => { event.preventDefault(); onSave() }}>
      <fieldset className={styles.fields} disabled={busy}>
        {children}
        {error && <p className="error" role="alert">{error}</p>}
        <div className={styles.actions}>
          <button className="button button-primary" type="submit">Guardar</button>
          <Link className="button" to="/menu">Cancelar</Link>
        </div>
        {archive && (
          <div className={styles.archive}>
            <ConfirmButton label={archive.label} question={archive.question} danger onConfirm={archive.onConfirm} />
          </div>
        )}
      </fieldset>
    </form>
  )
}
