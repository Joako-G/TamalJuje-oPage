import { useNavigate } from 'react-router-dom'
import { useCartStore } from '../../../../store/useCartStore'
import styles from './WhatsAppButton.module.css'
export function WhatsAppButton() {
  const navigate = useNavigate()
  const hasItems = useCartStore((state) => state.cart.length > 0)
  return <button type="button" disabled={!hasItems} onClick={() => navigate('/checkout')} className={styles.btnSend}>Continuar reserva</button>
}
