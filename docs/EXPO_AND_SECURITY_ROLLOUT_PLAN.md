# Plan de adaptación Expo y cierre de seguridad

| Campo | Valor |
| --- | --- |
| Estado | P0 y P1 completadas; P2 es la siguiente fase |
| Fecha | 2026-07-15 |
| App objetivo | `D:\Joaquin\React-ts\tamal-jujuy` |
| Rama objetivo | `feature/update-structure` |

## 1. Alcance confirmado

- Adaptar la app Expo al esquema, RPC y auditoría ya desplegados.
- Mantener exactamente tres operadores activos con permisos equivalentes.
- El usuario creará las dos cuentas de Auth faltantes; este plan no crea cuentas ni contraseñas.
- Las reservas web no expiran automáticamente.
- La confirmación, rechazo y cancelación de reservas será manual.
- WhatsApp será manual asistido: la app prepara el mensaje y el operador confirma el envío.
- Mercado Pago y mensajes automáticos continúan fuera de alcance.

## 2. Principios de implementación

- Trabajar en la rama móvil `feature/update-structure` antes de modificar código.
- Preservar todos los cambios locales que ya existen en el repositorio Expo.
- No confiar en precios ni totales calculados en React Native.
- No atribuir autores desde el cliente: PostgreSQL utiliza `auth.uid()`.
- Mantener compatibilidad operativa hasta que las tres cuentas superen las pruebas.
- Retirar escrituras directas solo después de publicar la versión Expo basada en RPC.
- Cada fase debe terminar con lint, typecheck y sus pruebas correspondientes.

## 3. Orden de ejecución

### P0 — Baseline, rama y herramientas (completada 2026-07-15)

1. Crear `feature/update-structure` desde el estado actual de `master`, conservando el worktree sucio.
2. Registrar el estado inicial y separar cambios previos del usuario de los nuevos cambios.
3. Verificar la versión Node seleccionada mediante `fnm` y fijar el requisito en `package.json`.
4. Mantener npm como gestor del proyecto móvil antes de agregar dependencias nuevas.
5. Ejecutar la línea base de `expo lint` y `tsc --noEmit`.
6. Instalar, si hace falta, `jest-expo` y Testing Library para React Native usando npm.

Criterio de aceptación: la rama existe, los cambios previos se conservan y se conoce la línea base de errores.

### P1 — Contrato tipado, sesión y operadores (completada 2026-07-15)

1. Copiar o generar los tipos oficiales de Supabase para la app móvil.
2. Convertir el cliente Supabase de `.js` a `.ts` y tiparlo con `Database`.
3. Reemplazar `IDish`, `ISide` e `IOrder` manuales por aliases o modelos derivados.
4. Crear un guard de sesión reutilizable en Expo Router.
5. Consultar `staff_members` al iniciar y rechazar una cuenta ausente o inactiva.
6. Mostrar el nombre del operador activo y ofrecer cierre de sesión.
7. Manejar expiración/renovación de sesión sin dejar pantallas administrativas visibles.

Pruebas: sesión válida, sesión vencida, staff activo, staff inactivo y usuario autenticado no autorizado.

### P2 — Pedidos mediante RPC

1. Sustituir `createOrder` directo por `create_staff_order`.
2. Enviar solamente `idempotency_key`, cliente, IDs de platos, cantidades, IDs de guarniciones, notas y pago manual.
3. Generar una clave idempotente por intento y conservarla durante reintentos.
4. Bloquear el botón mientras se guarda, sin usarlo como única defensa contra duplicados.
5. Mostrar siempre el total oficial devuelto por PostgreSQL.
6. Sustituir cambios directos de estado por `transition_order_status`.
7. Sustituir cambios directos de pago por `set_manual_payment_status`.
8. Tratar errores de transición, precio o disponibilidad con mensajes accionables.

Pruebas: cálculo oficial, doble toque, reintento de red, rollback, pago manual y transiciones válidas/inválidas.

### P3 — Bandeja operativa y reservas web

1. Actualizar consultas para incluir `source`, teléfono, consentimiento, timestamps y campos de auditoría.
2. Identificar visualmente pedidos `WEB` y `MOBILE`.
3. Destacar `PENDIENTE_CONFIRMACION` como bandeja de entrada.
4. Soportar todos los estados: pendiente, confirmado, preparación, listo, entregado, cancelado, rechazado y expirado histórico.
5. Permitir confirmar o rechazar manualmente las reservas web.
6. Mantener reservas pendientes indefinidamente; no programar expiración.
7. Paginar el historial por fecha y evitar cargar todos los pedidos en memoria.
8. Refrescar desde servidor después de eventos Realtime.

Pruebas: una reserva web aparece, conserva teléfono privado, se confirma una sola vez y registra al operador.

### P4 — WhatsApp manual asistido

Agregar acciones por pedido:

- Contactar cliente.
- Avisar confirmación.
- Avisar que está listo.
- Avisar rechazo o cancelación.

Cada acción debe normalizar el teléfono, construir un texto con número de pedido y abrir `wa.me`. La app puede registrar que abrió WhatsApp, pero no afirmar que el mensaje fue enviado o entregado.

Pruebas: número E.164 correcto, texto correcto por estado, pedido correcto y teléfono ausente.

### P5 — Catálogo, platos y guarniciones

1. Mantener CRUD administrativo protegido por staff durante la transición.
2. Agregar RPC transaccional `save_dish_with_sides` para guardar plato y relaciones juntos.
3. Evitar borrado físico de platos o guarniciones usados; utilizar archivado lógico.
4. Configurar explícitamente `side_selection` y `max_standard_sides`.
5. Validar una guarnición obligatoria y segunda opcional donde corresponda.
6. Refrescar el registro completo después de Realtime.
7. Registrar automáticamente quién creó o modificó catálogo mediante los triggers existentes.

Pruebas: crear, editar, archivar, cambiar menú del día y guardar relaciones sin estados parciales.

### P6 — Imágenes seguras

1. Validar tipo JPEG, PNG o WebP.
2. Rechazar archivos que no puedan procesarse como imagen.
3. Redimensionar a un máximo inicial de 1600 px.
4. Comprimir antes de subir y comprobar que el resultado no supera 3 MB.
5. Generar nombres UUID y no reutilizar el nombre original.
6. Eliminar imágenes sustituidas únicamente después de guardar la nueva referencia.
7. Informar permisos denegados, compresión fallida y subida fallida.

Pruebas: imagen grande, MIME no permitido, permisos denegados, reemplazo y rollback ante error.

### P7 — UX, NativeWind y rendimiento

1. Sustituir clases NativeWind dinámicas no detectables por combinaciones estáticas con `clsx`.
2. Revisar formularios de plato, guarnición y pedido con validación inline.
3. Agregar estados de carga, vacío, error, reintento y sin conexión.
4. Mantener actualizaciones optimistas solo donde exista rollback confiable.
5. Conservar `React.memo` y estabilizar callbacks de listas.
6. Paginar pedidos y limitar refrescos completos por eventos Realtime.
7. Mejorar accesibilidad: labels, tamaño táctil, contraste y anuncios de estado.

Pruebas: Android, navegación por teclado/web cuando aplique, listas grandes y reconexión.

### P8 — Pruebas automatizadas

Cobertura mínima:

- Normalización y mensajes de WhatsApp.
- Construcción de payload RPC sin importes confiables.
- Idempotencia en la interfaz.
- Validación de una o dos guarniciones.
- Reducer/contexto del carrito móvil.
- Servicios de pedidos, estados y pago con Supabase simulado.
- Componentes de pedido y estados principales.
- Paginación y agrupación de historial.
- Validación y compresión de imágenes.

Comandos de cierre: `npm run lint`, `npm run typecheck`, `npm test` y `npm run doctor`.

### P9 — Migraciones finales y endurecimiento

Después de publicar y probar Expo con las tres cuentas:

1. Crear una migración que establezca `expires_at = null` en reservas pendientes y deje de asignar 30 minutos a reservas nuevas.
2. Mantener `EXPIRADO` únicamente para compatibilidad histórica; no ejecutar `expire_pending_reservations`.
3. Revocar escrituras directas en `orders`, `order_items` y columnas monetarias.
4. Si catálogo y relaciones ya usan RPC, revocar también sus escrituras directas innecesarias.
5. Confirmar que solo las RPC previstas tienen `EXECUTE` para `authenticated`.
6. Ejecutar asesores de seguridad y rendimiento.
7. Configurar el dominio definitivo en `ALLOWED_ORIGINS`.
8. Verificar en Dashboard que el registro público esté deshabilitado y la protección de contraseñas filtradas esté activa.

### P10 — Despliegue gradual

1. Probar primero con la cuenta existente.
2. Incorporar las dos cuentas creadas por el usuario a `staff_members`.
3. Ejecutar la misma matriz operativa con los tres operadores.
4. Publicar un build interno de Expo.
5. Verificar reservas web, pedidos presenciales, catálogo, imágenes, estados, cobro y WhatsApp.
6. Aplicar P9 solo cuando el build aprobado esté instalado.
7. Monitorear logs de Auth, Postgres, Storage, Realtime y Edge Function.

## 4. Matriz mínima por operador

Cada una de las tres cuentas debe poder:

- Iniciar y cerrar sesión.
- Crear y editar platos y guarniciones.
- Configurar menú del día.
- Crear un pedido presencial.
- Ver y confirmar una reserva web.
- Cambiar preparación, listo y entregado.
- Cambiar pago manual.
- Abrir el mensaje correcto de WhatsApp.

Una cuenta marcada `active=false` no debe poder leer pedidos ni modificar catálogo.

## 5. Definición de terminado

- Expo usa contratos tipados y RPC para toda lógica crítica.
- Ningún frontend decide importes oficiales ni autores de auditoría.
- Los tres operadores tienen trazabilidad individual.
- Las reservas no expiran automáticamente.
- Los mensajes de WhatsApp requieren confirmación humana.
- Las imágenes respetan formato, dimensión y límite de 3 MB.
- Historial paginado y Realtime estable.
- Lint, TypeScript, tests y Expo Doctor finalizan correctamente.
- Las escrituras directas temporales quedan revocadas después del despliegue móvil.
- Mercado Pago continúa fuera del alcance.
