import { Link } from 'react-router-dom'
export function NotFoundPage() { return <section className="container py-5 text-center"><h1>Página no encontrada</h1><p>La dirección que abriste no existe.</p><Link className="btn btn-warning" to="/">Volver al inicio</Link></section> }
