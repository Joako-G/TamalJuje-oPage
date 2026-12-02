import { useCartStore, getCartKey } from '../../../../store/useCartStore'
import { CartItem } from '../CartItem/CartItem'
import { WhatsAppButton } from '../WhatsAppButton/WhatsAppButton'
import styles from './CartDrawer.module.css'
export function CartDrawer() {
  const { cart, updateQuantity, removeFromCart, clearCart, getTotalItems, getTotalPrice } = useCartStore()
  const count = getTotalItems()
  return <div onClick={(event) => event.stopPropagation()} className={`d-flex flex-column align-items-center p-3 gap-2 ${styles.bgCart}`}><h2 className={styles.cartTitle}>Tu pedido</h2><div className={`d-flex gap-1 flex-column align-items-center w-100 ${styles.cartScrollArea}`}>{count ? cart.map((item) => { const key = getCartKey(item); return <CartItem key={key} cartKey={key} name={item.name} price={item.price} quantity={item.quantity} selectedSides={item.selectedSides} subsAmount={(event, value) => { event.stopPropagation(); updateQuantity(value, -1) }} addAmount={(event, value) => { event.stopPropagation(); updateQuantity(value, 1) }} removeItem={removeFromCart} /> }) : <p className={styles.emptyMsg}>No hay platos en tu pedido</p>}</div>{count > 0 && <><button type="button" onClick={clearCart} className="btn btn-sm btn-outline-light align-self-end">Vaciar carrito</button><div className="d-flex justify-content-between w-100 px-1 pt-2"><span>Total estimado</span><strong>${getTotalPrice().toLocaleString('es-AR')}</strong></div></>}<WhatsAppButton /></div>
}
