# Estado de implementación

Fecha de verificación: 2026-07-15.

## Implementado y desplegado

- Cuatro migraciones versionadas aplicadas en Supabase.
- RLS cerrado para pedidos, ítems, teléfonos e historiales.
- Catálogo público limitado a platos y guarniciones disponibles.
- `staff_members` con límite de tres operadores activos.
- Cálculo de precio, subtotal y total en PostgreSQL.
- Idempotencia para doble toque y reintentos.
- RPC de pedido staff, reserva web, estados, pago y expiración.
- Auditoría de creación, confirmación, cobro, entrega, cancelación y cambios de catálogo.
- Bucket `dishes` limitado a JPEG, PNG y WebP de hasta 3 MB; escritura solo para staff.
- Edge Function `create-web-reservation` desplegada y activa.
- Checkout web con teléfono E.164, consentimiento y WhatsApp manual.
- Tipos TypeScript generados desde Supabase e integrados en la web.
- Carrito por UUID y variante, contador por unidades, eliminar y vaciar.
- Ruta 404, estados de error seguros y rutas divididas.
- Vitest, Testing Library, pruebas SQL y comando `pnpm check`.

## Expo: P0 y P1 completadas

- Rama móvil `feature/update-structure` preservando el worktree previo del usuario.
- npm mantenido como gestor, con Node `24.14.0` seleccionado mediante `.node-version` para fnm y requisito mínimo `>=20.19.4` documentado.
- Jest Expo, Testing Library y scripts `test`, `typecheck`, `lint` y `doctor` configurados.
- Tipos TypeScript oficiales del esquema vivo de Supabase copiados a Expo y cliente convertido de JavaScript a TypeScript.
- Modelos de platos, guarniciones y pedidos derivados del contrato generado.
- Guard global de Expo Router: ninguna pantalla administrativa se renderiza sin una sesión autorizada.
- Validación de cada sesión contra `staff_members`; cuentas ausentes, inactivas o con sesión vencida se rechazan.
- Renovación/cambio de sesión escuchado desde Supabase Auth y almacenamiento mediante SecureStore.
- Nombre del operador activo y cierre de sesión disponibles en la pantalla principal.
- Icono adaptativo Android corregido y dependencias alineadas con Expo SDK 54.
- Verificación móvil: 5 pruebas aprobadas, TypeScript limpio, lint limpio y Expo Doctor 18/18.
- `npm audit fix` compatible eliminó vulnerabilidades críticas y altas corregibles; permanecen 15 moderadas transitivas cuya corrección automática exige actualizar a Expo 57 y se pospone para evitar un cambio mayor fuera de alcance.

## Verificaciones aprobadas

- Idempotencia: dos solicitudes con la misma clave producen el mismo pedido.
- Importes manipulados: PostgreSQL reemplaza precio y total enviados por el cliente.
- Transacción web: estado inicial `PENDIENTE_CONFIRMACION` y origen `WEB`.
- Privacidad: `anon` ve catálogo y cero pedidos o ítems.
- Auditoría: cada pedido registra historial inicial de estado y pago.
- Compatibilidad Expo: las escrituras directas actuales reciben cálculo y auditoría server-side.
- Edge HTTP: preflight `204`, payload inválido `400`, origen prohibido `403`.
- Web: ESLint, 10 pruebas, TypeScript y build aprobados.
- Navegador: menú, carrito, checkout, validación y viewport de 320 px aprobados.
- Bundle inicial: aproximadamente 66 KB gzip.

## Pendiente por dependencia externa

1. Crear las otras dos cuentas reales en Supabase Auth y agregarlas a `staff_members`; no se inventaron emails ni contraseñas.
2. Deshabilitar registro público y activar protección contra contraseñas filtradas desde Auth Dashboard.
3. Ejecutar P2-P8 en Expo: pedidos mediante RPC, bandeja de reservas, WhatsApp manual, catálogo, imágenes, UX y cobertura automatizada.
4. Configurar `ALLOWED_ORIGINS` con el dominio definitivo cuando deje de usarse el dominio/previews de Vercel.
5. Aplicar, después de adaptar Expo, la migración que deje `expires_at` en `null`; las reservas no expirarán automáticamente.

Mercado Pago y WhatsApp automático continúan fuera de alcance.
