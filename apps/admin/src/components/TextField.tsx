import { useId, useState, type ChangeEvent, type CompositionEvent, type HTMLInputTypeAttribute } from 'react'

interface Props {
  label: string
  value: string
  onChange: (value: string) => void
  /** Qué está mal ahora. Se muestra al salir del campo o, si se intentó enviar, enseguida. */
  error?: string
  showError?: boolean
  /** Descarta los caracteres que no van en este campo. */
  clean?: (value: string) => string
  type?: HTMLInputTypeAttribute
  inputMode?: 'decimal' | 'tel'
  maxLength: number
  /** Si está, es un texto de varias líneas. */
  rows?: number
}

/**
 * El aviso agranda el formulario. Si apareciera apenas se sale del campo, el botón que se
 * está tocando se correría y ese toque se perdería.
 */
const ERROR_DELAY_MS = 250

type TextElement = HTMLInputElement | HTMLTextAreaElement

export function TextField({ label, value, onChange, error, showError = false, clean, type, inputMode, maxLength, rows }: Props) {
  const id = useId()
  const [visited, setVisited] = useState(false)
  // Un campo que todavía está vacío no se marca hasta que se intenta enviar.
  const visible = error !== undefined && (showError || (visited && value.trim() !== ''))

  const props = {
    id, value, maxLength, autoComplete: 'off',
    'aria-invalid': visible || undefined,
    'aria-describedby': visible ? `${id}-error` : undefined,
    onBlur: () => { window.setTimeout(() => setVisited(true), ERROR_DELAY_MS) },
    onChange: (event: ChangeEvent<TextElement>) => {
      // Mientras se compone una letra con tilde llega el acento suelto: se limpia al terminar.
      const composing = (event.nativeEvent as InputEvent).isComposing
      onChange(clean && !composing ? clean(event.target.value) : event.target.value)
    },
    onCompositionEnd: (event: CompositionEvent<TextElement>) => {
      if (clean) onChange(clean(event.currentTarget.value))
    },
  }

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {rows ? <textarea rows={rows} {...props} /> : <input type={type} inputMode={inputMode} {...props} />}
      {visible && <p id={`${id}-error`} className="error">{error}</p>}
    </div>
  )
}
