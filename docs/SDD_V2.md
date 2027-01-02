# SDD v2 — Panel de administración y operación diaria

| Campo | Valor |
| --- | --- |
| Estado | Propuesto |
| Versión | 2.0 |
| Fecha | 2026-12-01 |
| Sistemas | `apps/web`, `apps/admin`, `packages/shared`, Supabase |
| Reemplaza | Las secciones de alcance, responsabilidades y operación de [SDD.md](./SDD.md) |

> Convención: los nombres de tablas y columnas se escriben en inglés, y los valores de
> las enumeraciones en español, tal como ya está el esquema vigente (`EN_PREPARACION`,
> `PENDIENTE`, `WEB`).

## 1. Problema que resuelve

El local recibe pedidos por WhatsApp y por mostrador, y los anota a mano. Eso produce
cuatro problemas concretos:

1. Atender el celular y anotar lleva tiempo mientras se atiende al público.
2. Dos empleadas preparan el mismo pedido sin darse cuenta.
3. Cuando el cliente retira, no se sabe si pagó, porque la persona que lo atendió no
   está.
4. No se conoce la venta ni el gasto del día, y un comprobante de transferencia se
   puede falsificar.

## 2. Qué cambia respecto del SDD v1

| Tema | SDD v1 | SDD v2 |
| --- | --- | --- |
| Panel administrativo web | Fuera de alcance | **Dentro del alcance**: es el producto principal de esta etapa |
| Aplicación Expo | Fuente de verdad de la administración | **Se retira** una vez que el panel la cubra |
| Operadores | Exactamente tres, con permisos idénticos | **Sin límite de usuarios**, con tres roles distintos |
| Repositorio | Proyecto único | **Monorepo** con `apps/web`, `apps/admin` y `packages/shared` |
| Menú del día | Un booleano por plato | **Menú por fecha**, con plantilla de fin de semana |
| Caja | No existía | Ventas por método de pago y gastos del día |

El motivo del cambio de la app móvil al panel web es el mantenimiento: una app nativa
hay que actualizarla celular por celular, y una web se actualiza una sola vez en el
servidor.

## 3. Arquitectura

```mermaid
flowchart LR
    C[Cliente] --> W[apps/web]
    P[Personal] --> A[apps/admin · PWA]
    W --> EF[Edge Function de reservas]
    EF --> RPC[Funciones RPC]
    A --> AU[Supabase Auth]
    AU --> RPC
    RPC --> DB[(PostgreSQL)]
    DB -. Realtime .-> A
    S[packages/shared] -. tipos y reglas .-> W
    S -. tipos y reglas .-> A
```

- **`apps/web`**: web pública. Menú del día, carrito y pedido.
- **`apps/admin`**: panel del personal. Es una PWA que se instala en el celular desde el
  navegador, sin tienda ni APK.
- **`packages/shared`**: tipos generados de Supabase y las reglas que las dos apps deben
  aplicar igual (selección de guarniciones, validación de teléfono, etiquetas de
  estados).
- **Supabase**: única fuente de verdad. No hay backend propio.

La validación definitiva siempre ocurre en PostgreSQL. Lo que hacen las apps es
anticipar el error para mejorar la experiencia, nunca decidir.

## 4. Roles y permisos

Se elimina el límite de tres operadores. En su lugar hay tres roles.

| Acción | `PEDIDOS` | `CATALOGO` | `ADMIN` |
| --- | :---: | :---: | :---: |
| Ver el menú y las guarniciones | sí | sí | sí |
| Crear pedidos (mostrador y WhatsApp) | sí | sí | sí |
| Tomar, preparar y entregar pedidos | sí | sí | sí |
| Confirmar un pago | sí | sí | sí |
| Crear y editar platos y guarniciones | no | sí | sí |
| Cambiar precios | no | sí | sí |
| Armar el menú del día y la plantilla | no | sí | sí |
| Ver ventas del día y reportes | no | no | sí |
| Cargar y ver gastos | no | no | sí |
| Anular un pedido ya entregado | no | no | sí |
| Revertir el pago de un pedido ya entregado, o cambiar su método | no | no | sí |
| Entregar un pedido sin pago confirmado | no | no | sí |
| Administrar usuarios y roles | no | no | sí |

Los roles son acumulativos: `CATALOGO` puede todo lo de `PEDIDOS`, y `ADMIN` puede todo.

### 4.1 Reglas de implementación

- **Los permisos se aplican en la base de datos, con RLS y con verificaciones dentro de
  cada función RPC.** Ocultar un botón en la interfaz no alcanza: cualquier usuario con
  sesión puede llamar a la API directamente con su token.
- Las funciones `security definer` evitan las políticas RLS, así que cada una tiene que
  verificar el rol por su cuenta.
- **Los pedidos solo cambian por las RPC.** El personal lee `orders`, `order_items`,
  `order_item_sides` y los historiales, pero nadie los escribe directo, tampoco un `ADMIN`:
  así ninguna acción saltea las reglas ni queda sin registrar. El catálogo sí se edita sobre
  las tablas, con políticas por rol.
- Se permiten **como máximo 3 usuarios `ADMIN` activos**. Los otros dos roles no tienen
  límite. Esto reemplaza el límite global actual de tres operadores.

### 4.2 Límite conocido

El rol `PEDIDOS` no puede ver reportes, pero sí ve el total de cada pedido que maneja,
porque lo necesita para cobrar. Es inevitable. Lo que queda oculto son los agregados: la
venta del día, los gastos y la ganancia.

## 5. Modelo de datos

### 5.1 Lo que ya existe y no hay que tocar

El esquema actual ya resuelve varias cosas que no hace falta volver a construir:

| Necesidad | Columna existente |
| --- | --- |
| Quién tomó el pedido | `orders.created_by` |
| Quién confirmó el pago | `orders.payment_updated_by` y `payment_updated_at` |
| Quién lo entregó | `orders.sale_completed_by` y `sale_completed_at` |
| Quién lo canceló | `orders.cancelled_by` y `cancelled_at` |
| Código corto para el concepto de una transferencia | `orders.order_number` |
| Historial completo de cambios | `order_status_history` y `order_payment_history` |
| Guarniciones del ítem vendido | `order_item_sides`, con `kind` y `side_name` |
| Cálculo de precios y totales | Se hace en PostgreSQL, no en el navegador |
| Idempotencia ante doble toque | `orders.idempotency_key` |

Un trigger completa las columnas de auditoría de forma automática.

### 5.2 Cambios en tablas existentes

**`staff_members`**

| Columna | Tipo | Detalle |
| --- | --- | --- |
| `role` | `text not null default 'PEDIDOS'` | `ADMIN`, `CATALOGO` o `PEDIDOS` |

Se elimina el trigger `staff_active_limit` y se reemplaza por uno que limite a 3 los
`ADMIN` activos.

**`orders`**

| Columna | Tipo | Detalle |
| --- | --- | --- |
| `prepared_by` | `uuid null → auth.users(id)` | Quién tiene asignada la preparación |
| `prepared_at` | `timestamptz null` | Cuándo la tomó |
| `payment_method` | `text null` | `EFECTIVO`, `TRANSFERENCIA` o `MERCADOPAGO` |
| `order_channel` | `text not null default 'MOSTRADOR'` | `MOSTRADOR`, `WHATSAPP` o `WEB` |

`prepared_by` hace falta porque `last_status_changed_by` se sobreescribe con cada cambio
de estado y no permite liberar ni reasignar un pedido sin ensuciar el historial.

`order_channel` es distinto de `source`: `source` dice qué aplicación creó el registro
(`WEB`, `MOBILE`, `SYSTEM`) y lo usan las tablas de historial; `order_channel` dice cómo
pidió el cliente, que es un dato de negocio.

**`dishes`**

| Columna | Tipo | Detalle |
| --- | --- | --- |
| `sides_mode` | `text not null default 'ALL'` | `ALL` ofrece todas las guarniciones del día; `RESTRICTED` ofrece solo las de `dish_sides` |

**`sides`**

| Columna | Tipo | Detalle |
| --- | --- | --- |
| `is_extra` | `boolean not null default false` | Marca la guarnición que se agrega como extra, hoy el chuño |

**`dish_sides`**

| Columna | Tipo | Detalle |
| --- | --- | --- |
| `replaces_side_id` | `uuid null → sides(id)` | Si está, esta guarnición solo se ofrece cuando la indicada no está disponible |

Los dos picantes usan `sides_mode = 'RESTRICTED'` con arroz y papa hervida como
`is_default`, más una fila de papas fritas con `replaces_side_id` apuntando a la papa
hervida.

### 5.3 Tablas nuevas

**`daily_menu_dishes`** — los platos del menú de una fecha.

| Columna | Tipo |
| --- | --- |
| `id` | `uuid pk` |
| `service_date` | `date not null` |
| `dish_id` | `uuid not null → dishes(id)` |
| `price_override` | `numeric null` |
| `sold_out` | `boolean not null default false` |
| `created_by`, `created_at`, `updated_by`, `updated_at` | auditoría |

Índice único sobre `(service_date, dish_id)`.

**`daily_menu_sides`** — las guarniciones disponibles en una fecha.

| Columna | Tipo |
| --- | --- |
| `id` | `uuid pk` |
| `service_date` | `date not null` |
| `side_id` | `uuid not null → sides(id)` |
| `sold_out` | `boolean not null default false` |
| auditoría | igual que arriba |

Índice único sobre `(service_date, side_id)`.

**`menu_template_dishes`** y **`menu_template_sides`** — la plantilla por día de la
semana.

| Columna | Tipo |
| --- | --- |
| `id` | `uuid pk` |
| `weekday` | `smallint not null check (weekday between 0 and 6)` |
| `dish_id` o `side_id` | `uuid not null` |

Hoy solo se usan el 0 (domingo) y el 6 (sábado). La columna admite los siete días por si
más adelante hace falta, sin costo adicional.

**`dish_options`** — opciones de sí o no de un plato, como el adorno.

| Columna | Tipo | Detalle |
| --- | --- | --- |
| `id` | `uuid pk` | |
| `dish_id` | `uuid not null → dishes(id)` | |
| `name` | `text not null` | "Con adorno (cebolla, tomate y perejil)" |
| `price_delta` | `numeric not null default 0` | |
| `checked_by_default` | `boolean not null default false` | |
| `position` | `smallint not null default 1` | orden de aparición |

**`order_item_options`** — qué eligió el cliente en esas opciones.

| Columna | Tipo | Detalle |
| --- | --- | --- |
| `id` | `uuid pk` | |
| `order_item_id` | `uuid not null → order_items(id) on delete cascade` | |
| `option_name` | `text not null` | copia del nombre al momento de la venta |
| `selected` | `boolean not null` | |

Se guarda también cuando el cliente **no** la eligió, para que la cocina vea "Sin adorno"
de forma explícita y no se lo agregue por costumbre.

**`expenses`** — los gastos del día.

| Columna | Tipo | Detalle |
| --- | --- | --- |
| `id` | `uuid pk` | |
| `service_date` | `date not null default current_date` | |
| `category` | `text not null` | `MERCADERIA`, `SERVICIOS`, `SUELDOS`, `OTROS` |
| `description` | `text null` | |
| `amount` | `numeric not null check (amount > 0)` | |
| `payment_method` | `text not null` | mismos valores que en `orders` |
| auditoría | | |

### 5.4 Vistas

Las ventas no se guardan en una tabla aparte: se calculan desde `orders`, que ya es la
fuente de verdad. Duplicarlas solo generaría dos números distintos.

- **`daily_sales_summary`**: por `service_date` y `payment_method`, cantidad de pedidos y
  total vendido, contando solo los pedidos entregados y pagados.
- **`daily_cash_summary`**: por `service_date`, total vendido, total gastado y la
  diferencia.

Ambas vistas quedan restringidas al rol `ADMIN`.

### 5.5 Valores de enumeración

| Campo | Valores |
| --- | --- |
| `orders.status` | `PENDIENTE_CONFIRMACION`, `CONFIRMADO`, `EN_PREPARACION`, `LISTO`, `ENTREGADO`, `CANCELADO`, `RECHAZADO`, `EXPIRADO` |
| `orders.payment_status` | `PENDIENTE`, `PAGADO`, `ANULADO` |
| `orders.payment_method` | `EFECTIVO`, `TRANSFERENCIA`, `MERCADOPAGO` |
| `orders.order_channel` | `MOSTRADOR`, `WHATSAPP`, `WEB` |
| `orders.source` | `WEB`, `MOBILE` |
| `staff_members.role` | `ADMIN`, `CATALOGO`, `PEDIDOS` |
| `dishes.sides_mode` | `ALL`, `RESTRICTED` |

Ningún estado nuevo hace falta: los que se usan ya existen.

## 6. Reglas de negocio

### 6.1 Menú del día

De lunes a viernes el menú cambia todos los días, así que no hay plantilla: se arma
tildando platos del catálogo, con un buscador por nombre.

Los sábados y domingos el menú es casi fijo, así que se genera desde la plantilla al
abrir el panel, y después se corrige lo que haya cambiado.

El buscador tiene que:

- Ignorar tildes y mayúsculas, de modo que "ñoquis", "NOQUIS" y "noquis" encuentren el
  mismo plato. En PostgreSQL se resuelve con la extensión `unaccent`.
- Buscar por cualquier parte del nombre, para que "queso" encuentre "papas con queso".
- Esperar unos 300 ms desde la última tecla antes de consultar.
- Mostrar primero los platos más usados cuando la caja está vacía.

### 6.2 Guarniciones

- Todo plato con guarniciones admite **1 o 2**, nunca más.
- Las guarniciones disponibles se definen **por día**, en `daily_menu_sides`, igual que
  los platos.
- Un plato con `sides_mode = 'ALL'` ofrece todas las guarniciones del día.
- Un plato con `sides_mode = 'RESTRICTED'` ofrece solo las de `dish_sides` cuyo
  `replaces_side_id` sea nulo, más las de reemplazo cuya guarnición original no esté
  disponible o esté agotada ese día.
- Las guarniciones con `is_default` aparecen preseleccionadas.
- Si una guarnición por defecto está agotada, el plato se carga con las que sí hay.
- Si no queda ninguna guarnición disponible, el plato no se puede pedir.

### 6.3 Opciones del plato

El chuño sigue siendo una guarnición extra (`kind = 'EXTRA'`), como está hoy. El adorno
es una `dish_option` marcada por defecto, que el cliente puede destildar.

### 6.4 Agotados

Tanto un plato como una guarnición se pueden marcar agotados a mitad del día desde el
panel. Dejan de ofrecerse al instante en la web.

Si un plato o una guarnición se agota mientras el cliente arma su pedido, el servidor
rechaza el pedido al confirmarlo y le avisa. Esta verificación va en la base de datos, no
en la pantalla.

### 6.5 Precios

El precio vigente es el del catálogo, salvo que el menú del día tenga un
`price_override` para esa fecha. El precio que se cobra se copia a `order_items` al
momento de la venta, así un cambio posterior no altera los pedidos ya hechos.

## 7. Flujo del pedido

```
CONFIRMADO ──"Yo lo preparo"──> EN_PREPARACION ──"Marcar listo"──> LISTO ──"Entregar"──> ENTREGADO
     ^                                  │
     └─────"Dejar de prepararlo"────────┘
```

- Un pedido nace en `CONFIRMADO`, sin nadie asignado. Hoy los pedidos del personal nacen
  directo en `EN_PREPARACION`; ese valor por defecto hay que cambiarlo.
- Los pedidos de la web entran en `PENDIENTE_CONFIRMACION` y pasan a `CONFIRMADO` cuando
  el personal los acepta.
- Quien toca "Yo lo preparo" queda en `prepared_by` y el pedido pasa a `EN_PREPARACION`.
  Para las demás personas aparece como tomado y no lo pueden agarrar.
- "Dejar de prepararlo" devuelve el pedido a `CONFIRMADO` y deja `prepared_by` en nulo.
- Un `ADMIN` puede reasignar el pedido a otra persona.

### 7.1 Bloqueo contra tomas simultáneas

Si dos personas tocan "Yo lo preparo" casi al mismo tiempo, el servidor tiene que aceptar
solo a la primera. Se resuelve con una actualización condicional dentro de la función
RPC, del estilo `update ... where id = ? and prepared_by is null`, y devolviendo un error
claro si no afectó ninguna fila. **Controlarlo solo en la pantalla no sirve**: es
exactamente el problema de los pedidos duplicados que el sistema viene a resolver.

### 7.2 Qué muestra la tarjeta del pedido

Número, canal, quién lo tomó, quién lo prepara, estado de pago, y cada ítem con sus
guarniciones, extras y opciones, incluidas las que el cliente rechazó.

### 7.3 Editar un pedido

Cualquier persona del personal edita platos, cantidades y datos del cliente mientras el pedido
no llegó a `LISTO` y **no está cobrado**. Si ya se cobró, primero se corrige el cobro: así el
total nunca queda distinto de lo que pagó el cliente.

- Lo que ya estaba pedido conserva su precio y sus guarniciones; solo cambia la cantidad. Lo
  nuevo sigue las mismas reglas que al crear un pedido y toma el precio del catálogo.
- Un plato agotado que ya estaba se puede dejar o reducir, pero no sumar.
- `orders.revision` cuenta las ediciones. Si dos personas editan a la vez, la segunda recibe
  un aviso en vez de pisar a la primera.
- Al cobrar, el panel informa el total que se vio en pantalla. Si alguien editó el pedido
  mientras tanto, la base rechaza el cobro.
- Cada edición queda en `order_edit_history`, con el pedido antes y después.

## 8. Pagos y control de transferencias

Un comprobante en captura de pantalla se puede falsificar. Hay tres niveles de
protección, de menor a mayor:

1. **Mercado Pago como método principal.** El pedido pasa a `PAGADO` solo cuando llega el
   webhook y se verifica contra la API. Nadie puede mentir con una captura.
2. **Transferencia con verificación obligatoria.** El cliente pone el `order_number` en
   el concepto. Para marcar el pago, la persona tiene que confirmar el ingreso en la app
   del banco, no mirar la captura. Queda registrado quién lo hizo y cuándo, en
   `payment_updated_by` y en `order_payment_history`.
3. **Entrega bloqueada sin pago confirmado.** Un pedido con `payment_status = 'PENDIENTE'`
   no puede pasar a `ENTREGADO`, salvo que lo autorice un `ADMIN`. Esto corta el "ya te
   transferí" en el mostrador. Una vez entregado, solo un `ADMIN` puede volver el pago a
   `PENDIENTE` o pasarlo a `ANULADO`; si no, alcanzaba con cobrar, entregar y deshacer.
   Tampoco se cambia el método de un pedido entregado y pagado sin ser `ADMIN`, porque la
   caja suma por método. Uno entregado sin pagar lo cobra cualquiera. Todo cambio de estado
   o de método queda en `order_payment_history`.

Cuando se cancela un pedido ya pagado, cualquier persona del personal registra la devolución
y el pago pasa a `ANULADO`. Mientras falte devolver, el pedido sigue en el panel aunque sea de
otro día.

## 9. Caja

- **Ventas**: salen de `daily_sales_summary`, separadas por método de pago.
- **Gastos**: se cargan a mano en `expenses`, con categoría e importe.
- **Resultado del día**: la diferencia, en `daily_cash_summary`.
- Toda esta sección es visible únicamente para el rol `ADMIN`.

## 10. El panel como PWA

- Se instala desde el navegador del celular con "Agregar a pantalla de inicio". Queda con
  ícono y pantalla completa, sin tienda ni APK.
- Se actualiza sola: al publicar una versión nueva, la próxima vez que la abran ya la
  tienen.
- Los pedidos nuevos llegan en tiempo real por Supabase Realtime.
- **Limitación conocida**: una web solo puede sonar de forma confiable mientras está
  abierta. Las notificaciones con la pantalla apagada funcionan en Android, y en iPhone
  solo si la PWA está instalada y el sistema es iOS 16.4 o superior, con menos
  fiabilidad que una app nativa. En un local donde el celular está en el mostrador con la
  pantalla encendida, el impacto es bajo.
- Conviene pedir `Wake Lock` para que la pantalla no se apague durante el servicio.

## 11. Seguridad

- Toda regla de permisos vive en la base de datos. La interfaz solo la refleja.
- Toda validación de negocio (cantidad de guarniciones, disponibilidad, precios, totales,
  transiciones de estado) se verifica en PostgreSQL. El cliente nunca decide.
- Las funciones `security definer` verifican el rol explícitamente, porque evitan RLS.
- Ninguna app del frontend puede contener la clave `service_role`.
- Cada acción sensible queda en las tablas de historial, con quién y cuándo.

## 12. Plan de implementación

Las fases están ordenadas por el alivio que dan en el día a día, no por comodidad
técnica.

| Fase | Contenido | Resultado |
| --- | --- | --- |
| ~~**F1**~~ | ~~Migración de roles, `prepared_by`, `payment_method`, `order_channel`. RLS y RPC por rol. Quitar el límite de tres operadores.~~ | **Hecha.** Aplicada y verificada contra el proyecto |
| ~~**F1.5**~~ | ~~`packages/shared`: `tsconfig.json`, script `check` y typescript como devDependency~~ | **Hecha** |
| **F2** | **Implementada, falta usarla en el local.** `apps/admin`: login, lista de pedidos en tiempo real, estados, "Yo lo preparo", liberar, confirmar pago, **carga manual de pedidos** y los **tres interruptores de catálogo** (plato activo, plato en el menú del día, guarnición disponible) | El local puede correr un día entero |
| ~~**F3**~~ | ~~Carga manual de pedidos en el panel~~ | **Absorbida por la F2** |
| **F4** | Menú del día por fecha, guarniciones por día, buscador, plantilla de fin de semana y agotados. El alta y edición de platos y guarniciones con foto **ya está hecha** (12.5) | Se reemplaza el booleano `menu_day` |
| **F5** | `sides_mode`, `replaces_side_id` y `dish_options`. Adaptar la web pública | Los picantes y el adorno funcionan bien |
| **F6** | Caja: `expenses`, vistas y pantalla de cierre del día | Venta y gasto del día |
| **F7** | Mercado Pago, aviso sonoro, WhatsApp manual para "tu pedido está listo", estadísticas | Mejoras |
| **F8** | Retirar la app Expo, una vez que el panel sobrevivió una semana real de uso | Un solo cliente administrativo |

### 12.1 Por qué la F2 absorbe a la F3

La carga manual no es una fase aparte: es lo que vuelve usable al panel. Sin ella la
pantalla de pedidos está vacía, no hay nada que probar y se pierden las semanas de uso
real con pedidos de verdad.

Los tres interruptores de catálogo se adelantan por el mismo motivo. Un día de servicio
necesita poder decir "se acabó la papa" y "hoy va este plato"; sin eso hay que entrar a
la consola de Supabase a mano. Son tres booleanos sobre tablas que ya existen y con las
políticas RLS ya puestas, así que el costo es bajo frente a lo que habilitan.

Lo caro de la F2 es el login, el tiempo real, la lista de pedidos y el formulario de
carga. El alta y edición de platos con foto no entra, porque no es una tarea de todos los
días, y se hace en la F4 junto con el resto del catálogo.

**Después de la F2 conviene usar el sistema una o dos semanas en el local** y corregir lo
que moleste antes de seguir. Esa pausa es el objetivo de la fase, no una interrupción.

### 12.2 Lo que la F4 descarta de la F2

El interruptor de "menú del día" de la F2 opera sobre el booleano `dishes.menu_day`, que
la F4 reemplaza por `daily_menu_dishes` con fecha. Esa parte de la interfaz es
**descartable por diseño**: se escribe sabiendo que la F4 la tira.

Se acepta a propósito. Son unas pocas líneas sobre una columna que ya existe, y evitan
que la primera semana de uso dependa de entrar a la consola de Supabase para armar el
menú. Los otros dos interruptores, `dishes.enabled` y `sides.is_available`, operan sobre
columnas que la F4 no toca, así que esos quedan.

### 12.3 Por qué la F1.5 va antes del panel

`packages/shared` no define script `check`, de modo que `pnpm -r check` saltea el paquete
y su TypeScript no se verifica. El panel va a importar esos tipos, así que conviene
cerrarlo antes: hecho ahora, el panel nace cubierto; hecho después, hay que volver sobre
él. Es la única fase que exige correr `pnpm install`.

### 12.4 Por qué la F8 espera

La app Expo ya no se usa y desde `202612300002_orders_rpc_only.sql` tampoco puede cambiar
pedidos, porque escribe directo en las tablas. Se decidió así porque mantener ese permiso
dejaba que un `PEDIDOS` entregara sin pago o borrara pedidos con el token de su sesión.

Ya no sirve de respaldo para operar. La carpeta queda como referencia hasta que el panel
aguante una semana real, y no cuesta nada que siga ahí.

### 12.5 El alta y edición del catálogo se adelantó

Se sacó de la F4 porque no depende del menú por fecha, y sin ella el único lugar para editar
el catálogo era la app Expo. Lo usan `CATALOGO` y `ADMIN`.

- **Borrar es archivar** (`archived_at`): los pedidos hechos apuntan al plato y la base no deja
  borrarlo.
- Un plato nuevo nace fuera del menú del día, para no salir a la venta a medio cargar.
- Las guarniciones marcadas nunca superan `max_standard_sides`, porque la web las agrega todas
  al carrito.

## 13. Decisiones pendientes

1. Definir si hace falta un segundo proyecto de Supabase como entorno de prueba, para
   probar migraciones sin tocar los datos del local. Recomendado antes de la F6. Desde la
   F1 esto es posible: el baseline permite levantar el esquema completo desde una base
   vacía, que es lo que antes faltaba.
2. Confirmar las categorías de gasto definitivas.
3. Definir si el chuño y el adorno modifican el precio. Hoy el modelo lo permite con
   `price_delta`, pero está en cero.
4. Decidir si la web pública deja de usar `src/data/dihses.json`, que hoy tiene datos de
   platos que ya vienen de Supabase.
5. Definir qué pasa con un pedido web que nadie confirma: hoy existe
   `expire_pending_reservations`, pero quedó pendiente dejar `expires_at` en nulo.

## 14. Fuera de alcance

- Delivery y logística de reparto.
- Envío automático de mensajes por WhatsApp.
- Facturación electrónica.
- Control de stock de insumos.
- Roles distintos a los tres definidos.
