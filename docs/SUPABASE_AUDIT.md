# Auditoría y documentación de Supabase — Menú Negocio

> Documento histórico del estado previo a las migraciones. La implementación vigente y sus pruebas están documentadas en [IMPLEMENTATION_STATUS.md](./IMPLEMENTATION_STATUS.md); no debe usarse esta auditoría inicial como descripción del esquema actual.

| Campo | Valor |
| --- | --- |
| Estado | Auditoría inicial, solo lectura |
| Fecha de corte | 2026-07-13 |
| Esquema auditado | `public`, Auth, Storage y Realtime |
| Proyecto | Supabase conectado mediante MCP `menu_negocio` |
| Cambios aplicados | Ninguno |

## 1. Propósito

Este documento registra el estado verificado de la base de datos usada por la web y la aplicación móvil de Tamal Jujeño. Su objetivo es conservar contexto técnico, identificar riesgos y servir como referencia para futuras mejoras, especialmente la incorporación de un backend y Mercado Pago.

La información fue obtenida mediante consultas de solo lectura y los asesores de seguridad y rendimiento de Supabase. No se consultaron ni documentaron nombres de clientes, correos, credenciales ni contenido personal de pedidos.

## 2. Resumen ejecutivo

La base contiene un modelo funcional para catálogo, guarniciones y pedidos básicos. Las relaciones existentes son coherentes y los datos actuales no presentan importes negativos, subtotales incorrectos, referencias nulas ni duplicados detectados.

Sin embargo, el estado actual **no es apto para incorporar pagos** sin una fase previa de seguridad y endurecimiento del modelo.

### 2.1 Resultado general

| Área | Estado | Observación |
| --- | --- | --- |
| Integridad actual de datos | Buena | No se detectaron anomalías en los registros existentes |
| Diseño del catálogo | Aceptable | Modelo simple y entendible |
| Modelo de pedidos | Inicial | Sirve para pruebas, pero no cubre el ciclo completo de pagos |
| Seguridad RLS | Crítica | Las políticas autenticadas permiten acceso total sin verificar propietario o rol |
| Storage | Crítica | Cualquier visitante puede intentar subir archivos al bucket público |
| Privacidad de pedidos | Alta | `order_items` tiene lectura pública |
| Rendimiento | Mejorable | Solo existen índices de claves primarias |
| Reproducibilidad | Deficiente | No existen migraciones registradas |
| Backend server-side | Ausente | No hay Edge Functions, funciones SQL ni triggers públicos |
| Preparación para Mercado Pago | Insuficiente | Faltan estados, idempotencia, reservas y webhook seguro |

### 2.2 Prioridades

1. Restringir subidas a Storage.
2. Reemplazar políticas RLS `ALL ... true` por autorización administrativa real.
3. Eliminar la lectura pública de `order_items`.
4. Incorporar migraciones y tipos TypeScript generados.
5. Añadir restricciones e índices de integridad.
6. Diseñar pedidos y pagos antes de integrar Mercado Pago.

## 3. Inventario verificado

### 3.1 Objetos principales

| Objeto | Cantidad |
| --- | ---: |
| Tablas públicas | 5 |
| Vistas públicas | 0 |
| Funciones SQL públicas | 0 |
| Triggers públicos | 0 |
| Edge Functions | 0 |
| Migraciones registradas | 0 |
| Enums públicos | 2 |
| Secuencias públicas | 1 |
| Buckets de Storage | 1 |
| Usuarios de Auth | 1 |

### 3.2 Volumen actual

| Tabla | Filas reales al auditar |
| --- | ---: |
| `dishes` | 12 |
| `sides` | 8 |
| `dish_sides` | 16 |
| `orders` | 2 |
| `order_items` | 5 |

Estado operativo observado:

- Los 12 platos estaban habilitados y marcados como menú del día.
- 2 platos permitían una guarnición adicional.
- 4 de las 8 guarniciones estaban disponibles.
- Los 2 pedidos estaban marcados como pagados.
- Un pedido estaba entregado y otro en preparación.

Estos valores son una fotografía del momento de la auditoría, no configuración permanente.

## 4. Modelo de datos

```mermaid
erDiagram
    DISHES ||--o{ DISH_SIDES : posee
    SIDES ||--o{ DISH_SIDES : asignada
    ORDERS ||--o{ ORDER_ITEMS : contiene
    DISHES ||--o{ ORDER_ITEMS : referencia
    SIDES ||--o{ ORDER_ITEMS : side_id_1
    SIDES ||--o{ ORDER_ITEMS : side_id_2
    SIDES ||--o{ ORDER_ITEMS : extra_side_id

    DISHES {
        uuid id PK
        text name
        text description
        numeric_10_2 price
        boolean enabled
        timestamp created_at
        text image_url
        boolean menu_day
        boolean allows_extra_side
    }

    SIDES {
        uuid id PK
        text name
        boolean is_available
    }

    DISH_SIDES {
        uuid id PK
        uuid dish_id FK
        uuid side_id FK
        timestamptz created_at
        boolean is_default
    }

    ORDERS {
        uuid id PK
        integer order_number
        text customer_name
        text customer_lastname
        numeric_10_2 total
        order_status status
        payment_status payment_status
        timestamp created_at
    }

    ORDER_ITEMS {
        uuid id PK
        uuid order_id FK
        uuid dish_id FK
        integer quantity
        numeric_10_2 price
        numeric_10_2 subtotal
        uuid side_id_1 FK
        uuid side_id_2 FK
        text side_name_1
        text side_name_2
        uuid extra_side_id FK
        text extra_side_name
    }
```

## 5. Diccionario de datos

### 5.1 `public.dishes`

Catálogo principal de platos.

| Columna | Tipo | Nulo | Default | Uso actual |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | No | `gen_random_uuid()` | Identificador del plato |
| `name` | `text` | No | — | Nombre público |
| `description` | `text` | Sí | — | Descripción pública |
| `price` | `numeric(10,2)` | No | — | Precio vigente |
| `enabled` | `boolean` | Sí | `true` | Habilitación general |
| `created_at` | `timestamp` sin zona | Sí | `now()` | Fecha de creación |
| `image_url` | `text` | Sí | URL fija del logo | Imagen pública |
| `menu_day` | `boolean` | Sí | `true` | Inclusión manual en el menú vigente |
| `allows_extra_side` | `boolean` | Sí | `false` | Permite guarnición adicional |

Observaciones:

- No existe una columna numérica de stock.
- `menu_day` indica inclusión mediante un booleano; no conserva fecha ni historial.
- `enabled`, `menu_day` y `allows_extra_side` aceptan `NULL` aunque funcionalmente representan estados binarios.
- No hay restricción que impida precios negativos.
- No hay unicidad para `name`.
- `created_at` no conserva zona horaria.

### 5.2 `public.sides`

Catálogo de guarniciones.

| Columna | Tipo | Nulo | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | No | `gen_random_uuid()` |
| `name` | `text` | No | — |
| `is_available` | `boolean` | Sí | `true` |

Observaciones:

- No hay unicidad para el nombre.
- La disponibilidad acepta `NULL`.
- No forma parte actualmente de la publicación realtime.

### 5.3 `public.dish_sides`

Tabla puente muchos-a-muchos entre platos y guarniciones.

| Columna | Tipo | Nulo | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | No | `gen_random_uuid()` |
| `dish_id` | `uuid` | Sí | — |
| `side_id` | `uuid` | Sí | — |
| `created_at` | `timestamptz` | Sí | `now()` |
| `is_default` | `boolean` | Sí | `false` |

Relaciones:

- `dish_id → dishes.id ON DELETE CASCADE`.
- `side_id → sides.id ON DELETE CASCADE`.

Observaciones:

- Las claves foráneas aceptan `NULL`.
- No existe `UNIQUE (dish_id, side_id)`.
- No hay índices independientes para las claves foráneas.

### 5.4 `public.orders`

Cabecera de un pedido.

| Columna | Tipo | Nulo | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | No | `gen_random_uuid()` |
| `order_number` | `integer` | No | Secuencia automática |
| `customer_name` | `text` | No | — |
| `customer_lastname` | `text` | No | — |
| `total` | `numeric(10,2)` | No | — |
| `status` | `order_status` | Sí | `EN_PREPARACION` |
| `payment_status` | `payment_status` | Sí | `PENDIENTE` |
| `created_at` | `timestamp` sin zona | Sí | `now()` |

Observaciones:

- `order_number` usa `orders_order_number_seq`, pero no tiene restricción `UNIQUE`.
- El pedido comienza en preparación incluso si el pago todavía está pendiente.
- El total lo proporciona el cliente; no hay trigger o función que lo derive de los ítems.
- No existe restricción para impedir totales negativos.
- Faltan datos futuros como retiro, notas, expiración, referencia pública e idempotencia.

### 5.5 `public.order_items`

Detalle y snapshot parcial de cada línea del pedido.

| Columna | Tipo | Nulo | Descripción |
| --- | --- | --- | --- |
| `id` | `uuid` | No | Identificador |
| `order_id` | `uuid` | Sí | Pedido padre |
| `dish_id` | `uuid` | Sí | Plato vigente |
| `quantity` | `integer` | No | Cantidad |
| `price` | `numeric(10,2)` | No | Precio unitario registrado |
| `subtotal` | `numeric(10,2)` | No | Importe de la línea |
| `side_id_1` | `uuid` | Sí | Primera guarnición |
| `side_id_2` | `uuid` | Sí | Segunda guarnición |
| `side_name_1` | `text` | Sí | Snapshot de nombre |
| `side_name_2` | `text` | Sí | Snapshot de nombre |
| `extra_side_id` | `uuid` | Sí | Guarnición adicional |
| `extra_side_name` | `text` | Sí | Snapshot de nombre adicional |

Relaciones:

- `order_id → orders.id ON DELETE CASCADE`.
- `dish_id → dishes.id` sin acción de borrado explícita.
- Las tres referencias de guarnición apuntan a `sides.id` sin acción de borrado explícita.

Observaciones:

- `order_id` y `dish_id` aceptan `NULL`.
- No hay checks para `quantity > 0`, precios no negativos o `subtotal = price × quantity`.
- Guarda nombres de guarnición, pero no guarda `dish_name` como snapshot.
- Las claves foráneas no poseen índices de cobertura.

## 6. Enums

### `order_status`

- `EN_PREPARACION`
- `LISTO`
- `ENTREGADO`

### `payment_status`

- `PENDIENTE`
- `PAGADO`

Para Mercado Pago estos estados son insuficientes. Como mínimo habrá que representar creación, espera, aprobación, rechazo, cancelación, expiración y devolución, o mantener el estado crudo del proveedor separado del estado de negocio.

## 7. Seguridad

### 7.1 Estado de RLS

RLS está habilitado en las cinco tablas públicas. Esto es positivo, pero una política RLS solo es segura si su expresión limita correctamente las filas y operaciones.

### 7.2 Políticas públicas de lectura

| Tabla | Política | Operación | Condición |
| --- | --- | --- | --- |
| `dishes` | `Permitir a cualquiera ver los platos` | `SELECT` | `true` |
| `sides` | `Cualquier puede ver las guarniciones` | `SELECT` | `true` |
| `dish_sides` | `Permitir ver plato con guarnicion` | `SELECT` | `true` |
| `order_items` | `Permitir ver Orden con platos` | `SELECT` | `true` |

La lectura pública del catálogo es coherente con la web. La lectura pública de `order_items` no lo es: expone líneas, cantidades, precios, opciones y UUID del pedido a cualquier visitante con acceso a la API.

### 7.3 Políticas autenticadas

Las cinco tablas poseen una política para el rol `authenticated` con:

```sql
FOR ALL
USING (true)
WITH CHECK (true)
```

Consecuencia: cualquier cuenta autenticada puede leer, crear, modificar y eliminar cualquier fila de catálogo o pedidos. No se comprueba que sea el propietario, administrador o usuario creado para la app móvil.

Actualmente existe un solo usuario de Auth, pero la seguridad no debe depender de que nunca aparezca otra cuenta.

### 7.4 Grants

Los roles `anon` y `authenticated` tienen grants de tabla para `SELECT`, `INSERT`, `UPDATE` y `DELETE` sobre las cinco tablas. RLS bloquea las operaciones sin una política aplicable, pero los grants amplios aumentan la superficie y hacen que un error futuro de políticas tenga mayor impacto.

### 7.5 Storage

Existe un bucket público llamado `dishes`:

- 18 objetos.
- Aproximadamente 15,4 MB almacenados.
- Sin límite de tamaño configurado.
- Sin lista permitida de MIME types.
- Política pública de lectura/listado.
- Política pública de inserción.

La política pública de inserción permite que cualquier visitante intente subir archivos al bucket. Esto presenta riesgo de abuso, consumo de cuota y contenido no deseado.

### 7.6 Auth

El asesor de Supabase indicó que la protección contra contraseñas filtradas está deshabilitada. Antes de usar Auth para administración sensible se debe revisar además:

- Si el registro público está habilitado.
- Requisitos de contraseña.
- MFA para la cuenta administradora.
- Recuperación y rotación de credenciales.

## 8. Realtime

Tablas incluidas en `supabase_realtime`:

- `dishes`
- `dish_sides`
- `orders`
- `order_items`

`sides` no está publicada. Por lo tanto, un cambio en `is_available` no genera por sí mismo un evento realtime de esa tabla.

La combinación de `order_items` en realtime y una política pública de lectura puede permitir a clientes anónimos suscribirse a cambios de líneas de pedido. Debe retirarse la lectura pública y revisarse si pedidos e ítems necesitan realtime público.

### 8.1 Observación operativa de logs

La ventana reciente de logs mostró un reinicio o restauración de la instancia de PostgreSQL, acompañado por respuestas HTTP `521` transitorias y fallos temporales del servicio Realtime al crear o aplicar sus migraciones internas por falta de conexión disponible.

Después del reinicio, los endpoints de salud de Auth y REST volvieron a responder `200` y la base aceptó las consultas de esta auditoría. Esto parece un evento de recuperación transitorio, no evidencia suficiente de un fallo permanente. Aun así, antes de depender de Realtime o procesar pagos se recomienda:

- Confirmar que no continúan los errores de migración interna de Realtime.
- Verificar durante varios días la estabilidad de conexiones y respuestas `5xx`.
- Configurar alertas para indisponibilidad de API, base y webhooks.
- Diseñar el flujo de pagos para tolerar reintentos y caídas temporales.
- No asumir que un evento realtime reemplaza un webhook o una consulta de confirmación.

## 9. Índices y rendimiento

Solo existen los cinco índices creados por las claves primarias.

El asesor de Supabase detectó siete claves foráneas sin índice:

- `dish_sides.dish_id`
- `dish_sides.side_id`
- `order_items.order_id`
- `order_items.dish_id`
- `order_items.side_id_1`
- `order_items.side_id_2`
- `order_items.extra_side_id`

También se detectaron políticas permisivas duplicadas para `SELECT` del rol autenticado, porque la política pública y la política `ALL` se evalúan simultáneamente.

Con el volumen actual el impacto es pequeño, pero los índices de `order_items.order_id` y de la tabla puente serán necesarios al crecer los pedidos.

## 10. Integridad de datos

En la fotografía auditada no se detectaron:

- Precios de platos negativos.
- Flags de platos nulos.
- Nombres duplicados de platos.
- Disponibilidad nula en guarniciones.
- Nombres duplicados de guarniciones.
- Relaciones plato-guarnición nulas o duplicadas.
- Totales de pedido negativos.
- Números de pedido duplicados.
- Ítems sin pedido o plato.
- Cantidades no positivas.
- Precios o subtotales negativos.
- Diferencias entre `subtotal` y `price × quantity`.

Este buen estado depende de los clientes actuales, porque la base todavía no contiene restricciones que impidan varias de esas anomalías.

## 11. Diferencias con el frontend web

### 11.1 Tipos de identificadores

El esquema real usa `uuid` para platos, guarniciones y pedidos. El frontend declara actualmente identificadores como `number` en `IDish`, `ISide` y tipos internos de servicios.

El cast manual de resultados de Supabase oculta la incompatibilidad al compilador. Deben reemplazarse los tipos manuales por tipos generados desde Supabase y usar `string` para UUID.

### 11.2 Contrato parcial

La web consulta `dishes`, `dish_sides` y `sides`, pero no utiliza actualmente `orders` ni `order_items`. El pedido web vive solo en Zustand y se envía por WhatsApp.

### 11.3 Realtime incompleto

La web escucha cambios de `dishes` y `dish_sides`, pero no escucha `sides`. Además, `sides` no está publicada en realtime. Un cambio de disponibilidad de guarnición desde la app móvil puede no reflejarse hasta recargar o hasta que ocurra otro evento.

## 12. Hallazgos priorizados

### P0 — Críticos

#### SEC-01 — Subida pública a Storage

**Riesgo:** cualquier visitante puede subir archivos al bucket `dishes`.

**Recomendación:** permitir inserción, actualización y borrado solo al rol administrativo; limitar MIME a imágenes y definir tamaño máximo.

#### SEC-02 — Administración global para cualquier autenticado

**Riesgo:** una segunda cuenta autenticada tendría control total del catálogo y los pedidos.

**Recomendación:** crear autorización administrativa explícita mediante claim, tabla de perfiles/roles o UID permitido. Separar políticas por operación.

#### SEC-03 — Lectura pública de `order_items`

**Riesgo:** exposición pública de información operativa de pedidos y eventos realtime relacionados.

**Recomendación:** eliminar la política pública y exponer únicamente los datos necesarios mediante backend o una consulta pública limitada.

### P1 — Altos

#### DB-01 — Sin migraciones

**Riesgo:** el esquema no puede reproducirse ni revisarse correctamente entre entornos.

**Recomendación:** establecer Supabase CLI, capturar una migración base y aplicar todo cambio futuro mediante migraciones versionadas.

#### DB-02 — Integridad dependiente del cliente

**Riesgo:** cantidades, subtotales, totales y relaciones pueden ser manipulados o quedar inconsistentes.

**Recomendación:** agregar `NOT NULL`, `CHECK`, `UNIQUE` y cálculo server-side dentro de una transacción.

#### PAY-01 — Modelo de estados insuficiente

**Riesgo:** no se pueden representar correctamente rechazos, cancelaciones, expiraciones, devoluciones ni reintentos de Mercado Pago.

**Recomendación:** separar estado de pedido, estado de pago y estado original del proveedor.

#### PAY-02 — Sin modelo de stock o reserva

**Riesgo:** dos clientes pueden intentar pagar el mismo stock y no existe expiración de reserva.

**Recomendación:** confirmar si `enabled/menu_day` sustituyen al stock o agregar inventario/reservas con operaciones atómicas.

### P2 — Medios

#### PERF-01 — Claves foráneas sin índice

Agregar índices basados en consultas reales, priorizando `order_items.order_id`, `dish_sides.dish_id` y `dish_sides.side_id`.

#### DATA-01 — Timestamps sin zona horaria

Migrar fechas operativas a `timestamptz` y definir la zona horaria del negocio para retiros y expiraciones.

#### DATA-02 — Snapshot histórico incompleto

Agregar `dish_name` y, si corresponde, nombres/precios de adicionales al snapshot del ítem.

#### AUTH-01 — Protección de contraseñas filtradas deshabilitada

Activarla y evaluar MFA para administración.

#### STORAGE-01 — Sin límites de archivos

Definir tamaño máximo, MIME types y estrategia de optimización de imágenes.

## 13. Modelo recomendado para pagos

La estructura definitiva debe diseñarse junto con el backend, pero conceptualmente se recomienda:

```mermaid
erDiagram
    ORDERS ||--|{ ORDER_ITEMS : contiene
    ORDERS ||--o{ PAYMENT_ATTEMPTS : intenta
    PAYMENT_ATTEMPTS ||--o{ PAYMENT_EVENTS : recibe
    ORDERS ||--o{ STOCK_RESERVATIONS : reserva

    ORDERS {
        uuid id PK
        text public_id UK
        text status
        numeric total
        timestamptz created_at
        timestamptz expires_at
        text pickup_time
        text notes
    }

    PAYMENT_ATTEMPTS {
        uuid id PK
        uuid order_id FK
        text provider
        text preference_id
        text payment_id
        text status
        text idempotency_key UK
        numeric expected_amount
    }

    PAYMENT_EVENTS {
        uuid id PK
        uuid payment_attempt_id FK
        text provider_event_id UK
        text event_type
        jsonb payload
        timestamptz processed_at
    }

    STOCK_RESERVATIONS {
        uuid id PK
        uuid order_id FK
        uuid dish_id FK
        integer quantity
        timestamptz expires_at
        text status
    }
```

Reglas fundamentales:

- El frontend nunca define el total definitivo.
- El backend vuelve a consultar precios y disponibilidad.
- La creación del pedido y la reserva deben ser atómicas.
- El webhook debe validarse y procesarse con idempotencia.
- Una URL de retorno exitosa no confirma por sí sola el pago.

## 14. Plan de remediación propuesto

### Fase A — Seguridad inmediata

- Restringir escritura de Storage.
- Eliminar lectura pública de `order_items`.
- Diseñar rol administrativo real.
- Sustituir políticas autenticadas universales.
- Revisar registro público y activar protección de contraseñas.

### Fase B — Gobierno del esquema

- Inicializar migraciones locales.
- Capturar el esquema base.
- Generar y versionar tipos TypeScript.
- Documentar ambientes de desarrollo y producción.

### Fase C — Integridad y rendimiento

- Añadir checks, not-null y unicidades.
- Añadir índices de claves foráneas.
- Corregir timestamps.
- Revisar publicación realtime.
- Consolidar la lectura pública del menú.

### Fase D — Backend de pedidos

- Crear Edge Functions o API dedicada.
- Calcular totales en servidor.
- Crear pedidos mediante operación transaccional.
- Implementar reservas y expiración.
- Evitar acceso directo del frontend a tablas sensibles.

### Fase E — Mercado Pago

- Crear preferencias en backend.
- Guardar intentos de pago.
- Validar webhooks y montos.
- Procesar eventos con idempotencia.
- Incorporar cancelaciones, expiraciones y devoluciones.

## 15. Decisiones pendientes

- Confirmar si existe stock numérico en otra fuente o si se representa mediante `enabled/menu_day`.
- Confirmar si la app móvil permite crear usuarios o solo utiliza una cuenta fija.
- Definir el rol administrativo y su mecanismo de autorización.
- Definir si los pedidos seguirán enviándose por WhatsApp después de incorporar pagos.
- Definir duración y reglas de reserva de stock.
- Definir cuándo un pedido pasa a preparación.
- Definir zona horaria operativa.
- Definir límites y formatos permitidos para imágenes.

## 16. Comprobaciones futuras

Después de cada cambio de seguridad o esquema se debe:

1. Ejecutar asesores de seguridad y rendimiento.
2. Probar acceso como `anon`, `authenticated` administrativo y usuario no administrativo.
3. Verificar que la app móvil mantiene sus operaciones permitidas.
4. Verificar que la web solo puede leer el catálogo público.
5. Ejecutar pruebas de integridad de pedidos.
6. Regenerar tipos TypeScript.
7. Actualizar este documento y el SDD.
