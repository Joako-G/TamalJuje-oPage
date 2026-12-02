# Tamal Jujeño — web de menú y reservas

Aplicación pública React/Vite conectada a Supabase. Los clientes consultan el menú, eligen hasta dos guarniciones, preparan un carrito y registran una reserva. PostgreSQL valida disponibilidad y calcula el total oficial; WhatsApp se abre después para una confirmación manual.

## Requisitos

- Node.js 20.19 o superior, administrado localmente con `fnm`.
- pnpm.
- Variables `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` en `.env`.

## Comandos

```bash
pnpm install
pnpm dev
pnpm check
pnpm test:coverage
pnpm build
```

`pnpm check` ejecuta ESLint, Vitest y el build TypeScript/Vite.

## Arquitectura

- `src/`: web pública, carrito y checkout.
- `supabase/migrations/`: esquema, RLS, RPC, auditoría e índices versionados.
- `supabase/functions/create-web-reservation/`: entrada HTTP pública con CORS, rate limiting y validación.
- `supabase/tests/database/`: pruebas estructurales pgTAP.
- `docs/`: SDD, auditoría y trazabilidad comercial.

## Seguridad del pedido

La web solo envía IDs, cantidades y guarniciones. No se confía en precios, subtotales ni totales del navegador. La Edge Function llama una RPC transaccional que consulta precios vigentes, aplica idempotencia y devuelve el total oficial. Los pedidos y teléfonos solo son visibles para operadores activos.

## Operación

Existen hasta tres operadores activos con cuentas individuales de Supabase Auth. Los mensajes de WhatsApp son manuales asistidos: el sistema prepara el texto y una persona confirma el envío. Mercado Pago no forma parte de esta etapa.
