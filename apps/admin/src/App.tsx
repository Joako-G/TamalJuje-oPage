import { Navigate, Route, Routes } from 'react-router-dom'
import { useSession } from './auth/sessionContext'
import { Layout } from './components/Layout'
import { LoginPage } from './pages/LoginPage'
import { OrdersPage } from './pages/OrdersPage'
import { signOut } from './services/authService'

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
    case 'ready':
      return (
        <Routes>
          <Route element={<Layout items={[{ to: '/', label: 'Pedidos' }]} />}>
            <Route index element={<OrdersPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      )
  }
}
