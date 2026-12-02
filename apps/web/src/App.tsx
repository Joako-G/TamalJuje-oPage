import { lazy, Suspense } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import './App.css'
import { HomePage } from './pages/HomePage'
import { Header } from './components/layout/Header/Header'
import { Nav } from './components/layout/Nav/Nav'
import { WhatsAppButton } from './components/layout/WhatsAppButton/WhatsAppButton'
import { ScrollTop } from './components/utils/ScrollTop'

const MenuPage = lazy(() => import('./pages/MenuPage').then((module) => ({ default: module.MenuPage })))
const OrderPage = lazy(() => import('./pages/OrderPage').then((module) => ({ default: module.OrederPage })))
const CheckoutPage = lazy(() => import('./pages/CheckoutPage').then((module) => ({ default: module.CheckoutPage })))
const NotFoundPage = lazy(() => import('./pages/NotFoundPage').then((module) => ({ default: module.NotFoundPage })))

function App() {

  return (
    <BrowserRouter>
      <ScrollTop />
      <div className='container-fluid d-flex flex-column p-0 m-0 min-vh-100 '>
        <Header />
        <main className='container-fluid w-100 px-0 content'>
          <Suspense fallback={<p className="container py-5" role="status">Cargando…</p>}><Routes>
            <Route path='/' element={<HomePage />} />
            <Route path='/menu' element={<MenuPage />} />
            <Route path='/order' element={<OrderPage />} />
            <Route path='/checkout' element={<CheckoutPage />} />
            <Route path='*' element={<NotFoundPage />} />
          </Routes></Suspense>
        </main>
        <WhatsAppButton />
        <div className='d-block d-md-none fixed-bottom'>
          <Nav />
        </div>
      </div>

    </BrowserRouter>
  )
}

export default App
