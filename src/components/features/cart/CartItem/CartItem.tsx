import type { ISide } from '../../../../service/sidesService'
import styles from './CartItem.module.css'
interface Props { cartKey: string; name: string; quantity: number; price: number; selectedSides: ISide[]; subsAmount: (event: React.MouseEvent, key: string) => void; addAmount: (event: React.MouseEvent, key: string) => void; removeItem: (key: string) => void }
export function CartItem({ cartKey, name, quantity, price, selectedSides, subsAmount, addAmount, removeItem }: Props) {
  const sides = selectedSides.map((side) => side.name).join(', ')
  return <div className={styles.cartItem}><div className={styles.itemInfo}><span className={styles.itemName}>{name}</span>{sides && <small className={styles.sidesInfo}>{sides}</small>}</div><div className={styles.quantityControls}><button aria-label={`Restar ${name}`} onClick={(event) => subsAmount(event, cartKey)} type="button" className={styles.amountBtn}>−</button><span className={styles.quantityNum}>{quantity}</span><button aria-label={`Sumar ${name}`} onClick={(event) => addAmount(event, cartKey)} type="button" className={styles.amountBtn}>+</button></div><span className={styles.itemPrice}>${(price * quantity).toLocaleString('es-AR')}</span><button aria-label={`Eliminar ${name}`} onClick={() => removeItem(cartKey)} type="button" className={styles.amountBtn}>×</button></div>
}
