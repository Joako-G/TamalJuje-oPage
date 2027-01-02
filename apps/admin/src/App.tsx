import { hasStaffRole } from '@tamal/shared'
import { Navigate, Route, Routes } from 'react-router-dom'
import { useSession } from './auth/sessionContext'
import { Layout, type NavItem } from './components/Layout'
import { CatalogPage } from './pages/CatalogPage'
import { DishFormPage } from './pages/DishFormPage'
import { EditOrderPage } from './pages/EditOrderPage'
import { LoginPage } from './pages/LoginPage'
import { NewOrderPage } from './pages/NewOrderPage'
import { OrdersPage } from './pages/OrdersPage'
import { SideFormPage } from './pages/SideFormPage'
import { signOut } from './services/authService'

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Pedidos', icon: 'orders' },
  { to: '/nuevo', label: 'Nuevo pedido', icon: 'plus' },
]
const CATALOG_ITEM: NavItem = { to: '/menu', label: 'Menú', icon: 'menu' }

export default function App() {
  const session = useSession()

  switch (session.status) {
    case 'loading':
      return <main className="centered"><p role="status">Cargando…</p></main>
    case 'signedOut':
      return <LoginPage />
    case 'denied':
      return (
        <main className="centered">
          <h1>Sin acceso al panel</h1>
          <p>Esta cuenta no figura como personal activo del local.</p>
          <button className="button" type="button" onClick={() => void signOut()}>Salir</button>
        </main>
      )
    case 'error':
      return (
        <main className="centered">
          <h1>No se pudo validar el acceso</h1>
          <p>Revisar la conexión a internet.</p>
          <button className="button button-primary" type="button" onClick={session.retry}>Reintentar</button>
        </main>
      )
    case 'ready': {
      const canEditCatalog = hasStaffRole(session.staff.role, 'CATALOGO')
      return (
        <Routes>
          <Route element={<Layout items={canEditCatalog ? [...NAV_ITEMS, CATALOG_ITEM] : NAV_ITEMS} />}>
            <Route index element={<OrdersPage />} />
            <Route path="nuevo" element={<NewOrderPage />} />
            <Route path="pedidos/:id/editar" element={<EditOrderPage />} />
            {canEditCatalog && (
              <Route path="menu">
                <Route index element={<CatalogPage />} />
                {/* La clave arma un formulario limpio al pasar de un elemento a otro. */}
                <Route path="platos/nuevo" element={<DishFormPage key="nuevo" />} />
                <Route path="platos/:id" element={<DishFormPage key="editar" />} />
                <Route path="guarniciones/nueva" element={<SideFormPage key="nueva" />} />
                <Route path="guarniciones/:id" element={<SideFormPage key="editar" />} />
              </Route>
            )}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      )
    }
  }
}
