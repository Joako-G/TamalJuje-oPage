// Regenera los tipos desde el proyecto enlazado de Supabase. Se escribe el archivo recién
// con la salida completa: con una redirección de la terminal, un fallo lo dejaba vacío.
import { spawnSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const target = fileURLToPath(new URL('../packages/shared/src/database.generated.ts', import.meta.url))
const command = 'pnpm dlx supabase@3 gen types typescript --remote'

// En Windows pnpm es un .cmd, que solo se ejecuta a través de la terminal.
const { status, stdout } = spawnSync(command, {
  shell: true, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['inherit', 'pipe', 'inherit'],
})

if (status !== 0 || !stdout.includes('export type Database')) {
  console.error('No se pudieron generar los tipos. El archivo quedó como estaba.')
  process.exit(1)
}

writeFileSync(target, stdout)
console.log('Tipos actualizados en packages/shared/src/database.generated.ts')
