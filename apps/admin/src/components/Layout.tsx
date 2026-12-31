import { useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { useStaff } from '../auth/sessionContext'
import { useWakeLock } from '../hooks/useWakeLock'
import { signOut } from '../services/authService'
import styles from './Layout.module.css'

export interface NavItem {
  to: string
  label: string
}

function linkClass({ isActive }: { isActive: boolean }) {
  return isActive ? `${styles.link} ${styles.active}` : styles.link
}

export function Layout({ items }: { items: NavItem[] }) {
  const staff = useStaff()
  const [signOutFailed, setSignOutFailed] = useState(false)
  useWakeLock()

  return (
    <>
      <header className={styles.header}>
        <div className={styles.bar}>
          <nav className={styles.nav} aria-label="Secciones">
            {items.map((item) => (
              <NavLink key={item.to} to={item.to} end className={linkClass}>{item.label}</NavLink>
            ))}
          </nav>
          <div className={styles.user}>
            <span className={`muted ${styles.name}`} title={staff.displayName}>{staff.displayName}</span>
            <button className="button" type="button"
              onClick={() => signOut().catch(() => setSignOutFailed(true))}>
              Salir
            </button>
          </div>
        </div>
        {signOutFailed && <p className="error" role="alert">No se pudo cerrar la sesión.</p>}
      </header>
      <main className={styles.main}>
        <Outlet />
      </main>
    </>
  )
}
