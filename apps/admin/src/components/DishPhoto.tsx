import { Icon } from './Icon'
import styles from './DishPhoto.module.css'

/** Foto del plato. El nombre siempre está al lado, así que para el lector de pantalla es decorativa. */
export function DishPhoto({ url, className = '' }: { url: string | null; className?: string }) {
  return (
    <span className={`${styles.photo} ${className}`}>
      {url ? <img src={url} alt="" loading="lazy" /> : <Icon name="menu" />}
    </span>
  )
}
