import { useState, type FormEvent } from 'react'
import { errorMessage } from '../lib/errors'
import { signIn } from '../services/authService'
import styles from './LoginPage.module.css'

function loginError(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'invalid_credentials') {
    return 'Email o contraseña incorrectos.'
  }
  return errorMessage(error, 'No se pudo iniciar sesión. Volver a intentar.')
}

export function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await signIn(email.trim(), password)
    } catch (cause) {
      setError(loginError(cause))
    }
    setBusy(false)
  }

  return (
    <main className="centered">
      <img className={styles.logo} src="/icons/icon-192.png" alt="El Tamal Jujeño" />
      <h1>Panel del local</h1>
      <form className={styles.form} onSubmit={handleSubmit}>
        <label className="field">
          <span>Email</span>
          <input type="email" autoComplete="username" required value={email}
            onChange={(event) => setEmail(event.target.value)} />
        </label>
        <label className="field">
          <span>Contraseña</span>
          <input type="password" autoComplete="current-password" required value={password}
            onChange={(event) => setPassword(event.target.value)} />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="button button-primary" type="submit" disabled={busy}>
          {busy ? 'Ingresando…' : 'Ingresar'}
        </button>
      </form>
    </main>
  )
}
