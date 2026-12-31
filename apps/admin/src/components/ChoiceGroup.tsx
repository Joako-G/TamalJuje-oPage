import { useId } from 'react'
import styles from './ChoiceGroup.module.css'

interface Props<T extends string> {
  legend: string
  options: { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
}

export function ChoiceGroup<T extends string>({ legend, options, value, onChange }: Props<T>) {
  const name = useId()
  return (
    <fieldset className={styles.group}>
      <legend>{legend}</legend>
      {options.map((option) => (
        <label key={option.value} className={styles.choice}>
          <input type="radio" name={name} checked={value === option.value} onChange={() => onChange(option.value)} />
          {option.label}
        </label>
      ))}
    </fieldset>
  )
}
