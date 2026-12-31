import { defineConfig } from 'vitest/config'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import babel from '@rolldown/plugin-babel'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    babel({ presets: [reactCompilerPreset()] })
  ],
  // La web pública usa el 5173; así las dos apps se pueden levantar a la vez.
  server: { port: 5174 },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    // Valores falsos: los tests nunca llegan a una base real.
    env: { VITE_SUPABASE_URL: 'http://supabase.test', VITE_SUPABASE_ANON_KEY: 'test' },
  },
})
