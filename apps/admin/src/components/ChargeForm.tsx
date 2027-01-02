import { PAYMENT_METHOD_LABELS, type PaymentMethod } from '@tamal/shared'
import { useState } from 'react'
import { TransferNotice } from './TransferNotice'
import styles from './ChargeForm.module.css'

const METHODS = Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]

interface Props {
  disabled: boolean
  onCharge: (method: PaymentMethod) => void
  onClose: () => void
}

export function ChargeForm({ disabled, onCharge, onClose }: Props) {
  const [transfer, setTransfer] = useState(false)

  if (transfer) {
    return (
      <div role="group" aria-label="Confirmar transferencia" className={styles.transfer}>
        <TransferNotice />
        <button className="button button-primary" type="button" disabled={disabled} onClick={() => onCharge('TRANSFERENCIA')}>
          El dinero ya ingresó
        </button>
        <button className="button" type="button" onClick={() => setTransfer(false)}>Volver</button>
      </div>
    )
  }
  return (
    <div role="group" aria-label="Método de pago" className={styles.methods}>
      <p className={styles.question}>¿Cómo paga?</p>
      {METHODS.map((method) => (
        <button key={method} className="button" type="button" disabled={disabled}
          onClick={() => (method === 'TRANSFERENCIA' ? setTransfer(true) : onCharge(method))}>
          {PAYMENT_METHOD_LABELS[method]}
        </button>
      ))}
      <button className="button" type="button" onClick={onClose}>Volver</button>
    </div>
  )
}
