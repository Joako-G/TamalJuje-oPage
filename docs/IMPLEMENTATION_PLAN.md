# Plan de implementación prioritario — Web, Expo y Supabase

| Campo | Valor |
| --- | --- |
| Estado | Implementado parcialmente; ver `IMPLEMENTATION_STATUS.md` |
| Versión | 1.1 |
| Fecha | 2026-07-14 |
| Sistemas | Web React, app Expo y Supabase |
| Referencias | [SDD](./SDD.md) · [Auditoría de Supabase](./SUPABASE_AUDIT.md) |

## 1. Objetivo

Construir una base sólida, segura y coherente para la web pública, la aplicación móvil administrativa y Supabase. El resultado debe permitir administrar el menú y recibir pedidos web o presenciales sin confiar en precios calculados por los clientes, sin pedidos duplicados y sin exponer información privada.

## 2. Decisiones confirmadas

- Existirán exactamente tres operadores de la app móvil.
- Cada operador tendrá su propia cuenta de Supabase Auth.
- Los tres tendrán los mismos permisos operativos.
- Podrán administrar platos, imágenes, guarniciones, menú del día y pedidos.
- Podrán crear pedidos presenciales, verlos, confirmarlos y cambiar sus estados.
- La web permitirá crear reservas que aparecerán en la app móvil.
- El cliente web deberá ingresar nombre, apellido y número de celular.
- El celular se utilizará únicamente para comunicaciones relacionadas con el pedido.
- El carrito web mostrará precios y total como preview.
- El precio unitario, subtotal y total oficiales se calcularán en PostgreSQL.
- Cada plato admite hasta dos guarniciones estándar.
- Debe elegirse una guarnición cuando el plato requiera guarnición; la segunda será opcional.
- Los pedidos deberán ser idempotentes para resistir doble toque y reintentos.
- La confirmación del pedido será manual.
- Las notificaciones por WhatsApp serán manuales asistidas: la app prepara el mensaje y un operador confirma el envío.

## 3. Fuera de alcance

- Mercado Pago y cualquier otra pasarela de pagos.
- Cobros automáticos.
- WhatsApp Business Platform o Cloud API.
- Envío automático de mensajes.
- Un backend independiente en NestJS, Express u otra plataforma.
- Roles operativos diferentes entre los tres usuarios.
- Delivery o logística de reparto.

## 4. Arquitectura objetivo de esta etapa

```mermaid
flowchart LR
    W[Web pública] --> EF[Edge Function de reservas]
    EF --> RPC[RPC transaccional]
    M[App Expo] --> A[Supabase Auth]
    A --> RLS[CRUD protegido por RLS]
    A --> RPC
    RPC --> DB[(PostgreSQL)]
    RLS --> DB
    DB -. Realtime autorizado .-> M
    W --> WA1[WhatsApp al negocio]
    M --> WA2[WhatsApp manual al cliente]
```

Supabase será el backend principal. Las RPC garantizarán consistencia dentro de la base y una Edge Function pequeña protegerá la entrada pública de reservas.

## 5. Orden de implementación

### P0 — Gobierno, respaldo y contrato técnico

#### Objetivo

Poder cambiar la base de manera reproducible y reversible.

#### Tareas

1. Crear backup lógico o punto de recuperación antes de modificar el esquema.
2. Trabajar en una rama de Supabase o entorno de pruebas cuando esté disponible.
3. Inicializar Supabase CLI y capturar una migración base del esquema actual.
4. Versionar todas las migraciones futuras.
5. Generar los tipos TypeScript oficiales de Supabase.
6. Incorporar esos tipos en web y Expo.
7. Corregir la web para usar UUID como `string`, igual que el esquema y la app móvil.
8. Definir una matriz de permisos para `anon`, `staff activo`, `staff inactivo` y `service_role`.
9. Documentar datos de prueba que no incluyan información personal real.

#### Criterios de aceptación

- El esquema puede reconstruirse mediante migraciones.
- Web y Expo compilan usando UUID y tipos generados.
- Existe un procedimiento de reversión probado.
- Ninguna credencial privada queda versionada.

---

### P1 — Seguridad de usuarios, tablas y Storage

#### Objetivo

Cerrar los riesgos críticos detectados sin interrumpir a los tres operadores.

#### Modelo de personal

Crear `staff_members`:

```text
user_id uuid PK → auth.users.id
display_name text NOT NULL
active boolean NOT NULL DEFAULT true
created_at timestamptz NOT NULL
updated_at timestamptz NOT NULL
```

No es necesario un sistema complejo de roles porque los tres usuarios tienen los mismos permisos. Las políticas comprobarán que `auth.uid()` pertenece a un `staff_members` activo.

#### Tareas de Auth

1. Crear una cuenta individual para cada operador.
2. Deshabilitar registro público de usuarios.
3. Insertar los tres usuarios autorizados en `staff_members`.
4. Activar protección contra contraseñas filtradas.
5. Evaluar MFA para las tres cuentas.
6. Verificar cierre de sesión y revocación de acceso al marcar `active=false`.

#### Tareas de RLS

1. Mantener lectura pública únicamente del catálogo necesario.
2. Permitir CRUD de platos, guarniciones y relaciones solo a staff activo.
3. Permitir lectura y operación de pedidos solamente a staff activo.
4. Eliminar lectura pública de `order_items`.
5. Impedir inserciones o modificaciones directas de importes en pedidos.
6. Restringir ejecución de cada RPC a los roles previstos.
7. Eliminar las políticas `ALL USING (true)` después de adaptar y probar Expo.

#### Tareas de Storage

1. Mantener lectura pública de las imágenes de platos.
2. Permitir subida, reemplazo y borrado solo a staff activo.
3. Limitar MIME types a JPEG, PNG y WebP.
4. Establecer un límite inicial de 3 MB por archivo, ajustable tras medir uso real.
5. Generar nombres UUID para evitar colisiones.
6. Comprimir y redimensionar imágenes en Expo antes de subirlas.
7. Definir cuándo eliminar imágenes antiguas que ya no estén referenciadas.

#### Estrategia segura de despliegue

1. Crear `staff_members` y nuevas políticas sin borrar las anteriores.
2. Probar las tres cuentas en un entorno controlado.
3. Desplegar la versión compatible de Expo.
4. Retirar las políticas permisivas antiguas.
5. Repetir pruebas de CRUD y acceso anónimo.

#### Criterios de aceptación

- Una persona anónima solo puede leer el menú público.
- Un staff activo puede realizar todas las operaciones administrativas previstas.
- Un staff inactivo no puede leer pedidos ni modificar datos.
- Nadie puede subir archivos sin ser staff activo.
- Los ítems y teléfonos de pedidos no son públicos.

---

### P2 — Modelo sólido de catálogo y pedidos

#### Objetivo

Representar correctamente el negocio y aplicar integridad desde PostgreSQL.

#### Catálogo

Mantener `dishes`, `sides` y `dish_sides`, incorporando:

- `price >= 0`.
- Flags booleanos `NOT NULL`.
- `created_by`, `updated_by` y `updated_at`.
- `UNIQUE (dish_id, side_id)` en `dish_sides`.
- Índices para todas las claves foráneas relevantes.
- Archivado lógico de platos y guarniciones utilizados en pedidos.
- Una regla explícita en el plato para selección de guarniciones.

Regla propuesta:

```text
side_selection: NONE | REQUIRED
max_standard_sides: 0 | 2
```

Para `REQUIRED`, debe existir exactamente una o dos guarniciones estándar diferentes. Los productos que legítimamente no llevan guarnición se configuran como `NONE`.

#### Pedidos

Extender `orders` con:

```text
order_number integer UNIQUE
source WEB | MOBILE
status PENDIENTE_CONFIRMACION | CONFIRMADO | EN_PREPARACION |
       LISTO | ENTREGADO | CANCELADO | RECHAZADO | EXPIRADO
payment_status PENDIENTE | PAGADO | ANULADO
customer_phone_e164 text
whatsapp_consent boolean
whatsapp_consent_at timestamptz
idempotency_key uuid UNIQUE
notes text nullable
service_date date
expires_at timestamptz nullable
created_by uuid nullable
confirmed_by uuid nullable
updated_by uuid nullable
created_at timestamptz
updated_at timestamptz
```

Reglas:

- `source=WEB` inicia en `PENDIENTE_CONFIRMACION`.
- `source=MOBILE` puede iniciar en `CONFIRMADO` o `EN_PREPARACION`.
- `created_by` puede ser nulo para una reserva web.
- El teléfono se guarda en formato E.164 y nunca se expone públicamente.
- El mismo teléfono puede pertenecer a varios pedidos.
- Una reserva web no confirmada expira después del tiempo definido por el negocio.

#### Ítems y snapshots

`order_items` guardará:

- `dish_id`.
- `dish_name` como snapshot.
- `unit_price` oficial.
- `quantity` con `CHECK (quantity > 0)`.
- `subtotal` oficial.

Normalizar guarniciones mediante `order_item_sides`:

```text
order_item_id uuid FK
side_id uuid FK
side_name text
kind STANDARD | EXTRA
position smallint
UNIQUE (order_item_id, kind, position)
```

La base validará un máximo de dos guarniciones `STANDARD`, sin repetición, y respetará la regla configurada en el plato.

#### Historial operativo

Crear `order_status_history`:

```text
order_id uuid
from_status
to_status
changed_by uuid
created_at timestamptz
```

Esto permite saber quién confirmó, preparó o entregó cada pedido.

#### Criterios de aceptación

- La base rechaza cantidades, precios y relaciones inválidas.
- Los pedidos históricos conservan nombres y precios originales.
- Los estados solo siguen transiciones permitidas.
- Los teléfonos y datos de clientes solo son visibles para staff activo.

---

### P3 — RPC transaccionales y cálculo server-side

#### Objetivo

Evitar pedidos parciales, duplicados y manipulación de importes.

#### RPC prioritarias

1. `create_staff_order`
2. `create_web_reservation`
3. `save_dish_with_sides`
4. `transition_order_status`
5. `set_manual_payment_status`
6. `expire_pending_reservations`

#### Contrato de creación

Web y Expo enviarán únicamente:

```text
idempotency_key
cliente
plato_id
cantidad
guarnicion_ids
notas
pagado, solo para staff
```

No enviarán como valores confiables:

- Precio unitario.
- Subtotal.
- Total.
- Nombre del plato.
- Disponibilidad.

#### Validaciones server-side

La RPC deberá:

1. Validar identidad y origen de la solicitud.
2. Validar que el plato está habilitado y disponible en el menú.
3. Validar cantidad positiva.
4. Validar una o dos guarniciones cuando el plato las requiera.
5. Validar que las guarniciones existen, están disponibles y pertenecen al plato.
6. Obtener el precio vigente directamente de `dishes`.
7. Calcular `subtotal = unit_price × quantity`.
8. Calcular el total como suma de subtotales.
9. Guardar snapshots de nombres y precios.
10. Crear pedido, ítems y guarniciones dentro de una sola transacción.
11. Registrar historial inicial.
12. Devolver número de pedido, total oficial y detalle oficial.

#### Idempotencia

La restricción única de `idempotency_key` debe garantizar:

```text
Primer intento        → crea pedido
Doble toque           → devuelve el mismo pedido
Reintento de red      → devuelve el mismo pedido
Clave nueva           → crea otro pedido
```

La interfaz también bloqueará el botón mientras la solicitud esté en curso, pero la garantía final pertenece a PostgreSQL.

#### Protección de columnas monetarias

- Revocar inserción directa en `orders` y `order_items` para clientes.
- Revocar actualización directa de `total`, `unit_price` y `subtotal`.
- Crear pedidos exclusivamente mediante RPC.
- Cambiar estados y pago exclusivamente mediante RPC específicas.
- Usar `security invoker` cuando sea posible.
- Si una función requiere `security definer`, fijar `search_path`, calificar esquemas y restringir `EXECUTE` explícitamente.

#### Criterios de aceptación

- Alterar precios o totales desde DevTools no cambia el importe guardado.
- Un error al insertar un ítem revierte el pedido completo.
- Dos solicitudes concurrentes con la misma clave producen un solo pedido.
- Web y Expo reciben siempre el total calculado por PostgreSQL.

---

### P4 — Adaptación de la aplicación Expo

#### Objetivo

Convertir Expo en el panel operativo seguro para los tres usuarios.

#### Tareas

1. Sustituir tipos manuales por tipos generados.
2. Adaptar el login y la sesión para cuentas individuales.
3. Verificar `staff_members.active` y manejar acceso revocado.
4. Reemplazar creación directa de pedidos por `create_staff_order`.
5. Reemplazar el guardado de plato y guarniciones por `save_dish_with_sides`.
6. Usar RPC para estados y pago manual.
7. Mostrar reservas web pendientes separadas o claramente identificadas.
8. Mostrar `source`, teléfono, consentimiento, total oficial y auditoría.
9. Incorporar acciones manuales de WhatsApp por pedido.
10. Comprimir y validar imágenes antes de subirlas.
11. Mejorar errores, reintentos y estados offline.
12. Refrescar el registro después de eventos realtime en lugar de confiar únicamente en el payload.

#### Acciones manuales de WhatsApp

La app incluirá botones como:

- `Contactar cliente`.
- `Avisar confirmación`.
- `Avisar que está listo`.
- `Avisar rechazo o cancelación`.

Cada botón abrirá `wa.me` con teléfono y mensaje precargado. El operador revisará el texto y presionará Enviar manualmente.

La app puede registrar que WhatsApp fue abierto, pero no debe afirmar que el mensaje fue enviado o entregado porque un deep link no permite comprobarlo.

#### Criterios de aceptación

- Las tres cuentas pueden realizar las mismas tareas.
- Una cuenta desactivada pierde acceso al renovar su sesión.
- Una reserva web aparece en la app sin exponerla públicamente.
- Confirmar o cambiar un pedido registra al operador responsable.
- Los botones abren el chat correcto con un mensaje y número de pedido correctos.

---

### P5 — Entrada pública y checkout web

#### Objetivo

Permitir reservas web seguras, trazables y fáciles de confirmar.

#### Edge Function `create-web-reservation`

Responsabilidades:

- Aceptar únicamente `POST`.
- Limitar tamaño y forma del payload.
- Validar nombre, apellido, teléfono, consentimiento e idempotency key.
- Aplicar rate limiting.
- Incorporar CAPTCHA si aparece abuso.
- Llamar a la operación transaccional de creación.
- No aceptar ni confiar en totales enviados por la web.
- Devolver únicamente la información pública necesaria del pedido creado.
- No registrar el teléfono en logs.

#### Checkout web

1. Solicitar nombre y apellido.
2. Solicitar teléfono con Argentina `+54` por defecto.
3. Normalizar a E.164.
4. Solicitar consentimiento para mensajes operativos por WhatsApp.
5. Mostrar el carrito como preview.
6. Crear una idempotency key estable para el intento.
7. Bloquear confirmación durante el envío.
8. Enviar IDs, cantidades y guarniciones; nunca importes confiables.
9. Mostrar el total oficial devuelto por el servidor.
10. Informar si el catálogo o precio cambió durante la compra.
11. Mostrar número de reserva y estado pendiente.
12. Abrir WhatsApp del negocio con número de reserva y resumen.

#### Reservas abandonadas

- Las reservas web nacen en `PENDIENTE_CONFIRMACION`.
- El mensaje de WhatsApp debe incluir el número de reserva.
- Si no se confirma dentro del plazo definido, pasa a `EXPIRADO`.
- La app debe permitir rechazar o expirar manualmente si fuera necesario.

#### Privacidad

- El teléfono no se guarda en Zustand ni `localStorage` más allá de lo necesario para el intento.
- Los datos personales no aparecen en URLs, logs, analítica o errores.
- No se permite consultar pedidos públicos por UUID interno.

#### Criterios de aceptación

- Manipular el preview no modifica el total oficial.
- Doble toque o reintento no duplica el pedido.
- Una reserva creada aparece en Expo en tiempo razonable.
- El WhatsApp del negocio recibe un mensaje con el número correcto.
- Una persona anónima no puede leer teléfonos ni pedidos de terceros.

---

### P6 — Carrito, UX y resiliencia web

#### Objetivo

Corregir la experiencia actual y preparar el frontend para el nuevo flujo.

#### Tareas prioritarias

1. Corregir el contador para sumar unidades.
2. Reconciliar carrito persistido con platos vigentes.
3. Marcar productos deshabilitados o modificados.
4. Calcular preview sin duplicar estado derivado.
5. Agregar eliminar línea y vaciar carrito.
6. Manejar carga, vacío, offline, error y reintento.
7. Corregir el número único del WhatsApp del negocio.
8. Eliminar `alert()` y el target incorrecto.
9. Resolver superposiciones entre navegación, carrito y WhatsApp.
10. Crear ruta 404.
11. Corregir textos, horarios y metadatos del negocio.
12. Mejorar semántica, foco, contraste, teclado y `aria-live`.

#### Criterios de aceptación

- La web nunca deja una pantalla vacía ante errores.
- El flujo completo funciona desde 320 px y con teclado.
- El carrito distingue variantes de guarniciones correctamente.
- El total visible está identificado como preview hasta recibir el oficial.

---

### P7 — Calidad, rendimiento y observabilidad

#### Pruebas de base de datos

- Matriz de permisos para anónimo, staff activo e inactivo.
- Escritura pública bloqueada en tablas y Storage.
- Cálculo correcto de subtotal y total.
- Manipulación de precio ignorada.
- Idempotencia secuencial y concurrente.
- Rollback completo ante un ítem inválido.
- Una o dos guarniciones válidas y sin duplicados.
- Transiciones de estado válidas e inválidas.
- Privacidad de teléfonos y pedidos.

#### Pruebas web

- Carrito y variantes.
- Preview y total oficial.
- Validación y normalización de teléfono.
- Consentimiento.
- Reintentos sin duplicación.
- Cambios de precio o disponibilidad.
- Estados de error, offline y expiración.

#### Pruebas Expo

- Login de cada operador.
- Revocación de operador.
- CRUD administrativo.
- Creación de pedido presencial.
- Recepción y confirmación de reserva web.
- Actualización de estados y pago manual.
- Deep links de WhatsApp.
- Restricciones de imagen.

#### Rendimiento

- Agregar índices señalados por el asesor de Supabase.
- Consolidar consultas relacionadas cuando aporte valor.
- Optimizar imágenes a WebP/AVIF en web.
- Eliminar Bootstrap JS y Popper si continúan sin uso.
- Dividir rutas y medir bundle.
- Paginar historial de pedidos.
- Limitar refrescos completos por eventos realtime.

#### Observabilidad

- Registrar errores sin datos personales.
- Monitorear fallos de RPC y Edge Function.
- Registrar transiciones de estado.
- Alertar sobre errores repetidos, reservas duplicadas y respuestas `5xx`.
- Ejecutar asesores de seguridad y rendimiento después de cada migración relevante.

#### Criterios de aceptación

- TypeScript, lint, tests y build finalizan correctamente en ambos proyectos.
- Las pruebas de permisos y concurrencia pasan.
- No quedan advertencias críticas de los asesores de Supabase.

---

### P8 — Despliegue gradual y cierre

#### Orden de despliegue

1. Migraciones aditivas y tipos nuevos.
2. `staff_members` y cuentas individuales.
3. Nuevas políticas en modo compatible.
4. RPC transaccionales.
5. Nueva versión de Expo.
6. Pruebas operativas con los tres usuarios.
7. Edge Function de reservas.
8. Nueva versión web.
9. Retiro de políticas y escrituras directas antiguas.
10. Monitoreo y verificación posterior.

#### Plan de reversión

- No eliminar columnas antiguas durante el primer despliegue.
- Mantener migraciones de rollback para políticas críticas.
- Poder desactivar temporalmente la creación web sin afectar Expo.
- Conservar backup previo y procedimiento de restauración.

#### Definición de terminado

- Los tres operadores trabajan con cuentas independientes.
- Catálogo, guarniciones, pedidos y Storage están protegidos por RLS.
- Web y Expo utilizan contratos tipados coherentes.
- Todo pedido se crea de forma transaccional e idempotente.
- PostgreSQL calcula y guarda todos los importes oficiales.
- Las reservas web aparecen y pueden confirmarse desde Expo.
- Los avisos por WhatsApp se preparan en Expo y se envían manualmente.
- Los datos personales no son públicos.
- La documentación coincide con el sistema desplegado.

## 6. Dependencias entre fases

```text
P0 Gobierno y migraciones
 └─ P1 Seguridad
     └─ P2 Modelo de datos
         └─ P3 RPC y cálculo oficial
             ├─ P4 Adaptación Expo
             └─ P5 Checkout web y Edge Function
                 └─ P6 UX web
                     └─ P7 Calidad y rendimiento
                         └─ P8 Despliegue y cierre
```

P4 y P5 pueden desarrollarse en paralelo únicamente después de estabilizar los contratos de P2 y P3.
