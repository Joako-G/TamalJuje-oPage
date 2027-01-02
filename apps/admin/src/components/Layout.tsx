import { useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { useStaff } from '../auth/sessionContext'
import { useWakeLock } from '../hooks/useWakeLock'
import { signOut } from '../services/authService'
import { Icon, type IconName } from './Icon'
import styles from './Layout.module.css'

export interface NavItem {
  to: string
  label: string
  icon: IconName
}

function linkClass({ isActive }: { isActive: boolean }) {
  return isActive ? `${styles.link} ${styles.active}` : styles.link
}

export function Layout({ items }: { items: NavItem[] }) {
  const staff = useStaff()
  const [signOutFailed, setSignOutFailed] = useState(false)
  useWakeLock()

  return (
    <div className={styles.shell}>
      <header className={styles.side}>
        <p className={styles.brand}><img src="/icons/icon-192.png" alt="" /><span>El Tamal Jujeño</span></p>
        <nav className={styles.nav} aria-label="Secciones">
          {items.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.to === '/'} className={linkClass}>
              <Icon name={item.icon} />{item.label}
            </NavLink>
          ))}
        </nav>
        <div className={styles.user}>
          <span className={`muted ${styles.name}`} title={staff.displayName}>{staff.displayName}</span>
          <button className="button" type="button"
            onClick={() => signOut().catch(() => setSignOutFailed(true))}>
            <Icon name="signOut" />Salir
          </button>
        </div>
        {signOutFailed && <p className="error" role="alert">No se pudo cerrar la sesión.</p>}
      </header>
      <main className={styles.main}>
        <Outlet />
      </main>
    </div>
  )
}
