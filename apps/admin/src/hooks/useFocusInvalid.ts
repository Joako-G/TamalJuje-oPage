import { useEffect, type RefObject } from 'react'

/** Cuando el envío se rechaza, lleva el foco al primer campo marcado con error. */
export function useFocusInvalid(form: RefObject<HTMLFormElement | null>, error: string | null) {
  useEffect(() => {
    if (error) form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }, [form, error])
}
