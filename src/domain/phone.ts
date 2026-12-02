export function normalizeArgentineMobilePhone(input: string): string | null {
  let digits = input.replace(/\D/g, '')
  if (digits.startsWith('00')) digits = digits.slice(2)
  if (digits.startsWith('0')) digits = digits.slice(1)
  if (digits.startsWith('549') && digits.length === 13) return `+${digits}`
  if (digits.startsWith('54') && digits.length === 12) return `+549${digits.slice(2)}`
  if (digits.length === 10) return `+549${digits}`
  return null
}
