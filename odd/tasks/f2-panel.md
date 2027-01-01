# F2 — Panel de administración

**Objetivo**: la primera entrega usable del panel, según la F2 del
[SDD v2](../../docs/SDD_V2.md) sección 12: que el local pueda correr un día entero.
**Rama**: `feature/f2-panel`, apilada sobre `chore/f1-5-check-shared`. **Entrega**: una rama
con un commit por unidad de trabajo. **Tests**: `vitest` en `apps/admin` y
`packages/shared`; pgTAP con `supabase test db` para la base.

## Specs

Citas textuales del SDD v2, que el usuario aprobó, salvo donde dice *Derivado*.

### S1 — Alcance

> `apps/admin`: login, lista de pedidos en tiempo real, estados, "Yo lo preparo", liberar,
> confirmar pago, **carga manual de pedidos** y los **tres interruptores de catálogo**
> (plato activo, plato en el menú del día, guarnición disponible)

### S2 — Login y sesión

Solo entra personal activo de `staff_members`. *Derivado*: una sesión válida de alguien que
no es personal activo ve un mensaje claro y puede salir; no ve pedidos.

### S3 — Lista en tiempo real

> Los pedidos nuevos llegan en tiempo real por Supabase Realtime.

*Derivado*: se listan los pedidos sin terminar de cualquier fecha y los terminados de hoy.
Si se corta la conexión, el panel lo avisa y al volver se pone al día solo.

### S4 — Tarjeta

> Número, canal, quién lo tomó, quién lo prepara, estado de pago, y cada ítem con sus
> guarniciones, extras y opciones, incluidas las que el cliente rechazó.

Las opciones (`dish_options`) son de la F5 y todavía no existen.

### S5 — Estados

> CONFIRMADO ──"Yo lo preparo"──> EN_PREPARACION ──"Listo"──> LISTO ──"Entregado"──> ENTREGADO

> Quien toca "Yo lo preparo" queda en `prepared_by` y el pedido pasa a `EN_PREPARACION`.
> Para las demás personas aparece como tomado y no lo pueden agarrar.

> "Liberar" devuelve el pedido a `CONFIRMADO` y deja `prepared_by` en nulo.

Los pedidos web en `PENDIENTE_CONFIRMACION` se aceptan o se rechazan.

### S6 — Pago

> la persona tiene que confirmar el ingreso en la app del banco, no mirar la captura

> Un pedido con `payment_status = 'PENDIENTE'` no puede pasar a `ENTREGADO`, salvo que lo
> autorice un `ADMIN`.

Cobrar exige elegir el método.

### S7 — Carga manual

Canal `MOSTRADOR` o `WHATSAPP`. Usa `create_staff_order`; el precio lo decide la base. Un
doble toque o un reintento no duplica el pedido.

> El chuño sigue siendo una guarnición extra (`kind = 'EXTRA'`), como está hoy.

> Las guarniciones con `is_default` aparecen preseleccionadas.

### S8 — Interruptores de catálogo

`dishes.enabled`, `dishes.menu_day` y `sides.is_available`. Los usa `CATALOGO` y `ADMIN`;
`PEDIDOS` no. El de `menu_day` es descartable por diseño (SDD 12.2).

### S9 — PWA

> Se instala desde el navegador del celular con "Agregar a pantalla de inicio". Queda con
> ícono y pantalla completa, sin tienda ni APK.

> Conviene pedir `Wake Lock` para que la pantalla no se apague durante el servicio.

### S10 — El cliente nunca decide

El panel cambia pedidos únicamente por RPC, nunca escribiendo en las tablas.

## Supuestos

- **A1 — Marca de guarnición extra.** La app Expo reconoce el chuño por un `id` fijo en el
  código y la web lo excluye por nombre. Se agrega `sides.is_extra`, y la migración marca la
  que se llama "Chuño". No modifica el precio, porque eso sigue pendiente (SDD 13.3).
- **A2 — La web no ofrece el extra.** La Edge Function reenvía los ítems tal cual, así que
  la base rechaza el extra en pedidos `WEB`.
- **A3 — PWA sin service worker.** Con el manifiesto alcanza para instalarla, y al no haber
  caché propia siempre abre la última versión publicada.

## Tasks

| ID | Specs | Ruta | Estado | Evidencia |
| --- | --- | --- | --- | --- |
| T1 | S3, S4, S7 | inline | hecho | `21ef1d1`; `panel_support.test.sql`, 14 tests |
| T2 | S2, S9 | inline | hecho | `88b4c10`; `App.test.tsx` |
| T3 | S3, S4, S5, S6, S10 | inline | hecho | `e9d34e6`; `order.test.ts`, `OrdersPage.test.tsx` |
| T4 | S7, S10 | inline | hecho | `5bb55c8`, `0d10f06`; `draftOrder.test.ts`, `NewOrderPage.test.tsx` |
| T5 | S8 | inline | hecho | `5ed95a7`; `CatalogPage.test.tsx` |

- **T1** — Migración: `staff_directory`, `sides.is_extra`, extra en `create_order`, y
  `service_date` con la fecha de Jujuy.
- **T2** — `apps/admin`: esqueleto, manifiesto, login y control de acceso.
- **T3** — Lista en tiempo real, tarjeta, acciones de estado y de pago.
- **T4** — Carga manual de pedidos.
- **T5** — Interruptores de catálogo.

## Log

**L1 — Pedido original del usuario (verbatim, 2026-12-30)**

> listo, ya esta el merge y estoy en main actualizado. Podes implementar el plan completo? y
> por cada tarea que termines hacer commit o crear una nueva rama si corresponde?

**L2 — Qué le faltaba a la base para el panel (2026-12-30)**

1. Un `PEDIDOS` solo puede leer su propia fila de `staff_members`, así que no podía ver el
   nombre de quien prepara un pedido, que es lo que pide S4.
2. `private.create_order` no acepta la guarnición extra, y la app Expo sí la cargaba.
3. `orders.service_date` usa `CURRENT_DATE` y la base corre en UTC: un pedido tomado en
   Jujuy desde las 21:00 quedaba con la fecha del día siguiente.
4. `orders`, `order_items` y `order_item_sides` siguen con políticas `for all` para todo el
   personal. Un `PEDIDOS` puede saltearse las RPC con su token. No se cierra acá porque
   rompe la app Expo, que el SDD 12.4 conserva como respaldo hasta la F8.

**L3 — Cómo se verificó sin instalar dependencias (2026-12-30)**

`pnpm install` lo corre la persona. Hasta entonces, lint, tests y build se corrieron en una
copia fuera del repo enlazada a las dependencias ya instaladas de `apps/web`. Falta repetir
`pnpm check` en el repo después de instalar, y comitear `pnpm-lock.yaml`.

**L4 — Prueba en el navegador contra la base local (2026-12-30)**

- Login: clave incorrecta, cuenta que no es del personal, y los roles `PEDIDOS` y `CATALOGO`.
- Un doble clic en "Crear pedido" dejó un solo pedido, con sus guarniciones y el extra.
- Otra persona tomó y liberó el pedido, y la pantalla abierta cambió sin recargar.
- Recorrido completo hasta `ENTREGADO`, cobrado por transferencia.
- Con Realtime detenido, el panel avisó; al volver apareció el pedido creado en el corte.
- Un `PEDIDOS` no puede cambiar una guarnición ni siquiera llamando a la API.

Esa prueba encontró un error que los tests no veían: `orders.created_at` es `timestamp` sin
zona y la tarjeta mostraba la hora UTC como si fuera local.

**L5 — Tipos (2026-12-30)**

`database.generated.ts` se completó a mano para conservar el formato del remoto, y el
compilador confirmó que es idéntico al generado desde la base local. Después de aplicar la
migración en el remoto, `pnpm types:supabase` no debería producir diferencias.

**L6 — Pendiente**

La migración `202612300001` no está aplicada en el proyecto remoto. Sin ella el panel no
carga el menú, porque lee `sides.is_extra`.

**L7 — Verificación independiente y correcciones (2026-12-30)**

Un verificador independiente revisó S1–S10 y comparó `private.create_order` con la versión
anterior: 14 entradas, sin cambios de comportamiento fuera de `extra_side_id`. Encontró un
bloqueante en S7: ante una clave repetida la base devuelve el pedido original, así que lo
que se agregaba después de un corte, o durante el envío, se perdía con un mensaje de éxito.

- El borrador queda bloqueado mientras se envía. Si no se sabe si se guardó, solo se puede
  reintentar igual o vaciar. Probado en el navegador perdiendo la respuesta a propósito: un
  solo pedido en la base.
- Una lectura vieja del catálogo ya no pisa un cambio más nuevo.
- Safari informa los cortes como "Load failed": ahora también se muestra "Sin conexión".
- Al salir se borra el pedido a medio cargar.

**L8 — Observaciones abiertas (2026-12-30)**

- Un pedido pagado que se cancela queda `PAGADO`, y el panel no permite registrar la
  devolución. Falta definir la regla.
- En la imagen local `supabase/postgres:17.6.1.104`, llamar desde `psql` a
  `staff_directory()` con `set local role anon` cerró el servidor con una falla de
  segmentación. Por la API, la misma llamada y la de `claim_order` responden 401 sin caída.
  La causa no está determinada y no se probó en el remoto.

**L9 — Revisión de Gentle AI y correcciones (2026-12-30)**

La revisión aprobó `3431206` sin bloqueantes. El usuario pidió corregir cuatro observaciones:

- Todo pedido al servidor se cancela a los 15 segundos, y una acción que tarda bloquea solo
  su tarjeta. Probado en el navegador con una acción colgada: otra tarjeta siguió funcionando.
- Un pedido enviado sin confirmar queda en el celular hasta saber si se guardó. Probado
  recargando a mitad del envío: se recuperó y quedó uno solo en la base. Además, un rechazo
  de permisos al reintentar ya no lo desbloquea, porque no aclara si el primero se guardó.
- `private.create_order` rechaza una guarnición extra enviada como común. La web ya no la
  ofrecía. Se corrigió en `202612300001`, que solo estaba aplicada en la base local.
- Al salir se descarta el resultado del acceso: antes se veía el anterior hasta que
  terminaba la consulta nueva.

La observación sobre guarniciones opcionales no aplica: `dishes_side_selection_valid` solo
admite `NONE` o `REQUIRED`.

**L10 — Verificación independiente de L9 (2026-12-30)**

Confirmó los cuatro puntos y encontró un bloqueante: con el panel abierto en dos ventanas,
editar en una borraba el pedido sin confirmar que había guardado la otra. Corregido:

- Cada pedido sin confirmar se guarda por separado, así que una ventana no toca el de otra
  aunque envíe el suyo. Al salir se borran todos. La primera corrección usaba un único lugar
  de guardado y la segunda comprobación mostró que no alcanzaba.
- Después de un rechazo que confirma que no se guardó, el pedido sigue con otra clave.
- Sin sesión, el cliente de Supabase consultaba como anónimo y la lista habría quedado vacía.
  Ahora no consulta y avisa que no hay conexión.
- Salir y entrar en el mismo instante ya no puede dejar la pantalla cargando, y un ingreso
  que agota el tiempo dice "Sin conexión".

Probado en el navegador con dos ventanas reales y una respuesta perdida: un solo pedido.

Límites conocidos:

- Si hay dos pedidos sin confirmar, al abrir aparece el más viejo; el otro, la próxima vez.
- Si además hay que renovar la sesión, una acción puede tardar unos 30 segundos en avisar.
- Con el mismo pedido sin confirmar en dos ventanas, si la base lo rechaza en una, se corrige y
  se envía, y después se reintenta en la otra, quedan dos pedidos.

**L11 — Segunda revisión y cierre de dependencias (2026-12-30)**

La revisión de Gentle AI aprobó `3431206..cff42ab` sin bloqueantes. Con las dependencias ya
instaladas, `pnpm check` pasa en el repo (104 tests del panel, 6 de `shared`, 4 de la web) y
se comiteó `pnpm-lock.yaml`. Esto cierra lo pendiente de L3.

Observaciones abiertas, no bloqueantes:

- Un pedido sin confirmar no vence ni muestra de cuándo es: puede reaparecer otro día, y al
  reintentarlo se crearía con la fecha de ese día.
- Si la sesión se pierde sin tocar "Salir", el siguiente en entrar en ese celular ve el pedido
  sin confirmar. Si la sesión se revoca, en cambio, ese pedido guardado se borra.

**L12 — Migración aplicada y permisos de pedidos cerrados (2026-12-30)**

`202612300001` se aplicó en el proyecto remoto, y los tipos generados desde ahí son idénticos
a los del repo. Cierra L6.

`202612300002_orders_rpc_only.sql` deja a los pedidos con lectura para el personal activo y
escritura solo por las RPC. Antes, un test con el token de un `PEDIDOS` pudo entregar sin
pago, marcar un cobro y borrar pedidos. Falta aplicarla en el remoto.

La caída de Postgres de L8 es de la imagen `supabase/postgres:17.6.1.104`: se reproduce en una
base vacía al llamar desde `psql`, con `set local role`, a cualquier función sin permiso de
ejecución. Denegar una tabla no la provoca. Los tests usan `has_function_privilege` para eso.

**L13 — Migración de permisos aplicada y pago de pedidos entregados (2027-01-01)**

`202612300002` se aplicó en el proyecto remoto. Las cinco tablas de pedidos quedaron con RLS
activo, solo políticas de lectura y sin privilegios de escritura. Cierra lo pendiente de L12.

`202701010001_delivered_payment_admin_only.sql` cierra otro hueco: un `PEDIDOS` podía
marcar el pago, entregar y volver el pago a `PENDIENTE`. Ahora, con el pedido entregado, eso
es solo de `ADMIN`. El panel ya no ofrecía esa acción. Falta aplicarla en el remoto.

**L14 — Método de pago en el historial (2027-01-01)**

El historial de pagos solo anotaba cambios de estado, así que pasar un pedido pagado de
`EFECTIVO` a `TRANSFERENCIA` no dejaba registro. `202701010002_payment_method_history.sql`
guarda el método anterior y el nuevo, y con el pedido entregado y pagado reserva ese cambio
a `ADMIN`. El panel no ofrecía esa acción. `payment_history.test.sql` también cubre que la
reversión de un `ADMIN` quede a su nombre. Falta aplicarla en el remoto.

**L15 — Migraciones de pagos aplicadas y regla de devolución (2027-01-01)**

`202701010001` y `202701010002` se aplicaron en el proyecto remoto, y sus funciones son
idénticas a las probadas en la base local. Cierra lo pendiente de L13 y L14.

Decisión del usuario sobre el pedido pagado que se cancela, abierta en L8: la devolución la
puede registrar cualquier persona del personal. La base ya lo permitía. El panel suma el botón
"Registrar devolución", que pasa el pago a `ANULADO`, y sigue mostrando el pedido de otro día
mientras falte devolver.

Los pedidos cargados hasta hoy en el remoto son de prueba. Los platos y las guarniciones son
reales.
