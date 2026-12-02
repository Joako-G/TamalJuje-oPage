import { useCartStore } from '../../../../store/useCartStore'
import { BagOrderSvg } from '../../../icons/BagOrderSvg'
import styles from './CartFloatingBar.module.css'
export function CartFloatingBar() {
  const cart = useCartStore((state) => state.cart)
  const count = cart.reduce((total, item) => total + item.quantity, 0)
  const total = cart.reduce((sum, item) => sum + item.price * item.quantity, 0)
  return <div className={`d-flex gap-5 px-5 px-md-3 align-items-center justify-content-between justify-content-md-center justify-content-lg-between mb-5 mb-md-0 rounded-pill ${styles.bgCart}`}><div className="d-flex gap-3 justify-content-center align-items-center"><div className="d-flex position-relative"><BagOrderSvg /><span className={`text-black text-center rounded-circle ${styles.totalItem}`}>{count}</span></div><span className={`align-self-center ${styles.order}`}>Orden</span></div><span className={styles.total}>${total.toLocaleString('es-AR')}</span></div>
}
