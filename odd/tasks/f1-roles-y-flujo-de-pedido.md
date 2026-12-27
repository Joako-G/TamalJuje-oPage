# F1 — Roles y flujo del pedido

**Objetivo**: llevar a la base de datos la F1 del [SDD v2](../../docs/SDD_V2.md): roles de
personal con permisos reales en PostgreSQL, y el flujo de preparación del pedido con
asignación atómica y entrega condicionada al pago.
**Rama**: `feature/f1-roles-y-flujo-de-pedido` · **Entrega**: dos unidades de trabajo, una
migración versionada cada una · **Runner**: `pnpm dlx supabase@latest db test` (pgTAP sobre
el stack local en Docker).

## Specs

Los fragmentos entre comillas se citan textualmente del SDD v2; la numeración es de este
documento.

### S1 — Columna de rol en `staff_members`

SDD v2 §5.2 pide en `staff_members`:

> | `role` | `text not null default 'PEDIDOS'` | `ADMIN`, `CATALOGO` o `PEDIDOS` |

Y §4 fija la jerarquía:

> Los roles son acumulativos: `CATALOGO` puede todo lo de `PEDIDOS`, y `ADMIN` puede todo.

Valores admitidos (§5.5): `staff_members.role` → `ADMIN`, `CATALOGO`, `PEDIDOS`.

**Aceptación**: existe `public.staff_members.role`, `not null`, default `'PEDIDOS'`, con
check sobre los tres valores. Existe un helper que responde si el usuario actual alcanza un
rol mínimo, acumulativo, y que responde `false` ante un rol desconocido.

### S2 — Tabla de permisos

SDD v2 §4, textual:

> | Acción | `PEDIDOS` | `CATALOGO` | `ADMIN` |
> | Ver el menú y las guarniciones | sí | sí | sí |
> | Crear pedidos (mostrador y WhatsApp) | sí | sí | sí |
> | Tomar, preparar y entregar pedidos | sí | sí | sí |
> | Confirmar un pago | sí | sí | sí |
> | Crear y editar platos y guarniciones | no | sí | sí |
> | Cambiar precios | no | sí | sí |
> | Armar el menú del día y la plantilla | no | sí | sí |
> | Ver ventas del día y reportes | no | no | sí |
> | Cargar y ver gastos | no | no | sí |
> | Anular un pedido ya entregado | no | no | sí |
> | Entregar un pedido sin pago confirmado | no | no | sí |
> | Administrar usuarios y roles | no | no | sí |

**Alcance de esta F1**: las filas de catálogo, pedidos, pago, anulación, entrega sin pago y
administración de usuarios. Las filas de menú del día, reportes y gastos corresponden a F4 y
F6, porque sus tablas todavía no existen.

**Aceptación**: `PEDIDOS` no puede escribir en `dishes`, `sides` ni `dish_sides` ni cambiar
roles; `CATALOGO` sí puede escribir el catálogo pero no administrar usuarios; `ADMIN` puede
todo. Verificado contra la base, no contra la interfaz.

### S3 — Límite de ADMIN

SDD v2 §4.1:

> Se permiten **como máximo 3 usuarios `ADMIN` activos**. Los otros dos roles no tienen
> límite. Esto reemplaza el límite global actual de tres operadores.

**Aceptación**: el cuarto `ADMIN` activo es rechazado por la base. Un `PEDIDOS` o
`CATALOGO` número cuatro se acepta sin problema. El trigger `staff_active_limit` de
`202607140004_staff_limit.sql` deja de existir.

**Invariante agregada** (no está en el SDD, la agrego por seguridad): la base no permite
quedarse sin ningún `ADMIN` activo. Sin esta regla, una sola actualización desafortunada
deja el sistema sin nadie que pueda administrar roles, y solo se recupera con la clave
`service_role`.

### S4 — Dónde viven los permisos

SDD v2 §4.1:

> **Los permisos se aplican en la base de datos, con RLS y con verificaciones dentro de
> cada función RPC.** Ocultar un botón en la interfaz no alcanza: cualquier usuario con
> sesión puede llamar a la API directamente con su token.

> Las funciones `security definer` evitan las políticas RLS, así que cada una tiene que
> verificar el rol por su cuenta.

**Aceptación**: toda RPC nueva o modificada verifica el rol en su primera línea. Ninguna
política RLS queda como `for all ... using (is_active_staff())` en el catálogo.

### S5 — Columnas nuevas en `orders`

SDD v2 §5.2, textual:

> | `prepared_by` | `uuid null → auth.users(id)` | Quién tiene asignada la preparación |
> | `prepared_at` | `timestamptz null` | Cuándo la tomó |
> | `payment_method` | `text null` | `EFECTIVO`, `TRANSFERENCIA` o `MERCADOPAGO` |
> | `order_channel` | `text not null default 'MOSTRADOR'` | `MOSTRADOR`, `WHATSAPP` o `WEB` |

Y el motivo de `prepared_by`:

> `prepared_by` hace falta porque `last_status_changed_by` se sobreescribe con cada cambio
> de estado y no permite liberar ni reasignar un pedido sin ensuciar el historial.

**Aceptación**: las cuatro columnas existen con sus checks. `payment_method` admite nulo.

### S6 — `order_channel` no es `source`

SDD v2 §5.2:

> `order_channel` es distinto de `source`: `source` dice qué aplicación creó el registro
> (`WEB`, `MOBILE`, `SYSTEM`) y lo usan las tablas de historial; `order_channel` dice cómo
> pidió el cliente, que es un dato de negocio.

**Aceptación**: los pedidos existentes con `source = 'WEB'` quedan con
`order_channel = 'WEB'`; el resto, con `'MOSTRADOR'`. Las dos columnas conviven.

### S7 — El pedido nace en `CONFIRMADO`

SDD v2 §7:

> Un pedido nace en `CONFIRMADO`, sin nadie asignado. Hoy los pedidos del personal nacen
> directo en `EN_PREPARACION`; ese valor por defecto hay que cambiarlo.

> Los pedidos de la web entran en `PENDIENTE_CONFIRMACION` y pasan a `CONFIRMADO` cuando
> el personal los acepta.

**Aceptación**: `create_staff_order` produce un pedido en `CONFIRMADO` con `prepared_by`
nulo. El default de la columna `orders.status` pasa de `'EN_PREPARACION'` a `'CONFIRMADO'`.
`create_web_reservation` sigue produciendo `PENDIENTE_CONFIRMACION`.

### S8 — Tomar la preparación

SDD v2 §7:

> Quien toca "Yo lo preparo" queda en `prepared_by` y el pedido pasa a `EN_PREPARACION`.
> Para las demás personas aparece como tomado y no lo pueden agarrar.

**Aceptación**: una RPC toma el pedido y deja `prepared_by = auth.uid()` y `prepared_at`.
Sobre un pedido ya tomado, falla con un error distinguible.

### S9 — Liberar y reasignar

SDD v2 §7:

> "Liberar" devuelve el pedido a `CONFIRMADO` y deja `prepared_by` en nulo.

> Un `ADMIN` puede reasignar el pedido a otra persona.

**Aceptación**: quien tiene el pedido puede liberarlo; un tercero que no es `ADMIN` no
puede. Solo `ADMIN` puede reasignar a otra persona, y el destinatario tiene que ser
personal activo.

### S10 — Bloqueo contra tomas simultáneas

SDD v2 §7.1, textual y completo:

> Si dos personas tocan "Yo lo preparo" casi al mismo tiempo, el servidor tiene que aceptar
> solo a la primera. Se resuelve con una actualización condicional dentro de la función
> RPC, del estilo `update ... where id = ? and prepared_by is null`, y devolviendo un error
> claro si no afectó ninguna fila. **Controlarlo solo en la pantalla no sirve**: es
> exactamente el problema de los pedidos duplicados que el sistema viene a resolver.

**Aceptación**: la toma es una sola sentencia `update ... where ... and prepared_by is null`.
No existe ningún camino (RPC ni escritura directa de tabla) que deje `EN_PREPARACION` con
`prepared_by` nulo.

### S11 — Entrega bloqueada sin pago confirmado

SDD v2 §8, nivel 3:

> **Entrega bloqueada sin pago confirmado.** Un pedido con `payment_status = 'PENDIENTE'`
> no puede pasar a `ENTREGADO`, salvo que lo autorice un `ADMIN`. Esto corta el "ya te
> transferí" en el mostrador.

**Aceptación**: `LISTO → ENTREGADO` con `payment_status = 'PENDIENTE'` falla para
`PEDIDOS` y `CATALOGO`, y funciona para `ADMIN`. Con `PAGADO` funciona para los tres.

### S12 — Anular un pedido ya entregado

De la tabla de S2: "Anular un pedido ya entregado | no | no | sí".

**Aceptación**: `ENTREGADO → CANCELADO` existe como transición y solo la puede hacer
`ADMIN`. Hoy esa transición no existe en `transition_order_status`.

### S13 — Método de pago al cobrar

Derivado de S5 y de §9 ("**Ventas**: salen de `daily_sales_summary`, separadas por método
de pago"): un pedido `PAGADO` sin `payment_method` rompería el corte de caja de la F6.

**Aceptación**: no se puede dejar un pedido en `PAGADO` sin `payment_method`. El error es
explícito, no un valor por defecto silencioso.

## Supuestos

- **A1 — Asignación inicial de roles.** El SDD no dice qué rol recibe el personal que ya
  existe. Hoy los operadores activos tienen permisos idénticos y totales, y el trigger
  vigente los limita a tres. Asumo que el personal activo pasa a `ADMIN` (preserva
  exactamente el acceso que ya tiene) y que las filas nuevas nacen `PEDIDOS`. Si hubiera
  más de tres activos —la carga masiva de `202607140001` insertó todos los `auth.users`—
  solo los tres más antiguos por `created_at` pasan a `ADMIN` y el resto queda `PEDIDOS`,
  para no crear administradores de más. **Hay que revisar los roles resultantes después de
  aplicar la migración.**
- **A2 — Compatibilidad con la app Expo.** Expo escribe hoy directo a las tablas
  (`IMPLEMENTATION_STATUS.md` deja "pedidos mediante RPC" como pendiente). Cambiar el
  default de `orders.status` a `CONFIRMADO` cambia el estado con que nacen sus pedidos.
  Es el cambio que pide S7 y es intencional, pero es un cambio de contrato observable.

## Tasks

| ID | Specs | Ruta | Estado | Evidencia |
| --- | --- | --- | --- | --- |
| T1 | S1, S3 | inline | hecho | `202612020001`; tests 1-13 y 27 de `staff_roles.test.sql` |
| T2 | S2, S4 | inline | hecho | `202612020001`; tests 14-26 de `staff_roles.test.sql` |
| T3 | S5, S6, S7 | inline | hecho | `202612020002`; tests 1-11 de `order_flow.test.sql` |
| T4 | S8, S9, S10 | inline | hecho | `202612020002`; tests 12-21 y 30-31, más la carrera real de L7 |
| T5 | S11, S12, S13 | inline | hecho | `202612020002`; tests 22-29 de `order_flow.test.sql` |

- **T1** — `staff_members.role`, helpers de rol acumulativo, trigger de cuota de `ADMIN` en
  reemplazo de `staff_active_limit`, backfill según A1.
- **T2** — RLS por rol en `dishes`, `sides`, `dish_sides`, `staff_members` y el bucket
  `dishes`; RPC `set_staff_role`.
- **T3** — `prepared_by`, `prepared_at`, `payment_method`, `order_channel` en `orders`;
  backfill de canal; default de `status` a `CONFIRMADO`.
- **T4** — `claim_order`, `release_order`, `assign_order`, con la toma condicional de S10
  compartida con `transition_order_status`.
- **T5** — `transition_order_status` con la entrega condicionada al pago y la anulación de
  entregados por `ADMIN`; `payment_method` obligatorio al dejar un pedido en `PAGADO`.

T1 y T2 son la unidad de trabajo 1 (migración `202612020001`). T3, T4 y T5 son la unidad 2
(migración `202612020002`). Los tests pgTAP de cada unidad van en su mismo commit.

Pronóstico de líneas: alrededor de 450 entre las dos migraciones y sus tests, por encima de
la guía de 400 por unidad entregable. Son dos commits revisables por separado; la decisión
de abrirlo como uno o dos PR queda para el cierre.

## Log

**L1 — Pedido original del usuario (verbatim)**

> analiza el proyecto y dime con que debemos empezar

Y tras el análisis:

> Sí, dale

sobre la propuesta de arrancar por la F1 partida en dos migraciones, con sus tests en
`supabase/tests/database/`.

**L2 — Contexto del análisis (2026-12-02)**

Verificado contra el repo: ninguna de las columnas ni de los roles de la F1 existe. La
autorización pasa por `private.is_active_staff()`, un booleano sin roles.
`transition_order_status` permite `LISTO → ENTREGADO` sin mirar `payment_status`.
`private.create_order` arranca los pedidos no-web en `EN_PREPARACION`.
`apps/admin` no existe y `packages/shared` es un `export {}` que ningún workspace importa.

**L3 — Entorno de verificación**

`node` no estaba en el PATH (fnm sin activar) y no había CLI de Supabase. Se activa fnm por
sesión y el CLI se usa con `pnpm dlx supabase@latest`, sin agregar dependencias al repo. El
usuario levantó Docker, así que los tests pgTAP se ejecutan contra el stack local.

**L4 — El set de migraciones no reconstruye la base desde cero**

Las migraciones empiezan con `alter table public.dishes`, pero ninguna crea `dishes`,
`sides`, `dish_sides`, `orders` ni `order_items`: el esquema original se creó a mano,
antes de que existieran migraciones. Por eso `supabase db reset` falla y el banco de
pruebas local necesita un baseline reconstruido desde
`apps/web/src/types/database.generated.ts`. Ese baseline vive en el scratchpad de la
sesión, **no** en el repositorio, para no commitear un esquema adivinado. Queda
pendiente decidir si se agrega una migración de baseline real.

**L5 — Hallazgo: RLS quedaba apagado al aplicar desde cero**

`202607140001` crea políticas para `dishes`, `sides`, `dish_sides`, `orders` y
`order_items`, pero nunca ejecuta `enable row level security` sobre ellas. Solo lo hace
sobre `staff_members`, `order_item_sides` y los historiales. En producción RLS está
activo porque se activó a mano antes de las migraciones, pero una aplicación desde cero
deja esas políticas inertes y cualquier token autenticado puede leer todos los pedidos.
El test `ordering.test.sql` ya lo detectaba: su aserción 15 fallaba en el banco de
pruebas. `202612020001` lo activa; donde ya está activo es una operación sin efecto.

**L6 — Hallazgo: `order_response` no devolvía las columnas nuevas**

Todas las RPC responden con `private.order_response`, que solo arma `id`,
`order_number`, `status`, `payment_status`, `total`, `source` e `items`. Sin extenderla,
el panel tendría que volver a consultar el pedido después de cada acción para saber
quién quedó a cargo. `202612020002` le agrega `prepared_by`, `prepared_at`,
`payment_method` y `order_channel`. Agregar claves no rompe a ningún lector existente.

**L7 — La carrera de S10 se verificó con concurrencia real**

Los tests pgTAP corren secuencialmente, así que no prueban la carrera. Se verificó
aparte con dos sesiones `psql` independientes, alineadas al mismo instante con
`pg_sleep`, compitiendo por el mismo pedido: una obtuvo el pedido y la otra el error
`55006` "El pedido ya lo tomó otra persona", y el pedido quedó con un único responsable.
El script está en el scratchpad de la sesión; no se commiteó porque necesita dos
procesos y no encaja en pgTAP.

**L8 — Cambios de contrato intencionales**

`create_staff_order` pasó de 8 a 10 parámetros (canal y método de pago, los dos con
default) y `set_manual_payment_status` de 2 a 3. Los clientes que llaman por nombre
—como hace supabase-js— siguen funcionando. La aserción 13 de `ordering.test.sql` fijaba
la firma vieja y se actualizó junto con el cambio. Además, dejar un pedido en `PAGADO`
ahora exige un método de pago: es un rechazo nuevo para cualquier llamador que antes
cobraba sin indicarlo.

**L9 — Decisión de diseño sobre la toma del pedido**

`claim_order` no reemplaza la transición `CONFIRMADO → EN_PREPARACION` de
`transition_order_status`: las dos comparten el mismo `update` condicional. Quitar la
transición habría sido más limpio, pero rompe cualquier cliente que ya la use (Expo), y
dejarla sin el candado reabriría exactamente el problema de S10.

**L10 — Revision RDD del candidato ampliado (2026-12-02)**

La persona concedio la revision del candidato `sha256:12c0837...` (lineage
`review-f18c95e9001ebef6`, riesgo medium, 9 archivos y 1746 lineas). Ese candidato toma
como base `c22651f0`, dos commits atras, asi que incluye `CLAUDE.md`, `docs/SDD.md` y
`docs/SDD_V2.md` del commit `55fe7ca`, que no son trabajo de esta feature.

Tres lentes quedaron admitidas con `admission_decision: completed`: `review-risk`,
`review-resilience` y `review-readability`. La cuarta, `review-reliability`, fallo dos
veces en `phase: preflight` con `code: invalid_request` y
`mutation_outcome: not_started`; la causa que devolvio el proveedor fue que sus
salvaguardas rechazaron la entrada del revisor. El slot se declaro inalcanzable con
`reason: provider_transport_refused_input` y el STATUS ligado paso a
`stop / unachievable_lens_slot`.

No hay recibo y no hay PASS. La revision no se completo. Las continuaciones que define el
contrato son reducir el alcance y abrir una revision nueva por el STATUS selectorless, o
apagar RDD a nivel de clone, que es decision de la persona.

**L11 — Hallazgos del entorno**

`claude auth status` reporta `loggedIn: false` y `authMethod: none`, pero el transporte
responde con codigo 0 cuando se lo invoca directo. El reporte de ese comando no sirve
para diagnosticar fallas del revisor en esta maquina.

El proyecto remoto de Supabase no esta vinculado: no existe `supabase/.temp` y el CLI no
esta en PATH. El script `types:supabase` de `package.json` usa `--linked`, asi que hoy
falla. Hay que vincular el proyecto antes de regenerar tipos.

**L12 — Inspeccion del proyecto remoto (2026-12-02)**

La persona vinculo el proyecto: ref `zlnmntihkqxpcnrjzqdo`, nombre TamalJujuy, PostgreSQL
17.6.1.104, que el CLI etiqueta `environment: production`. Es el mismo ref al que apunta
`apps/web/.env`.

Historial de migraciones vacio: las seis migraciones locales figuran con `remote: ""`. El
esquema existe pero nadie lo registro como migracion.

El esquema remoto corresponde a las migraciones 202607140001 a 202607140004 aplicadas.
Las dos nuevas NO estan: `staff_members` no tiene `role`, `orders` no tiene `prepared_by`,
`prepared_at`, `payment_method` ni `order_channel`, `create_staff_order` sigue con 8
parametros, `set_manual_payment_status` con 2, el trigger `staff_active_limit` sigue vivo
y no existen `has_staff_role`, `staff_role_rank`, `set_staff_role`, `claim_order`,
`release_order` ni `assign_order`. El default de `orders.status` sigue en
`EN_PREPARACION`.

Correccion a L5: ahi se anoto que la RLS quedaba apagada. Eso vale para los archivos de
migracion, no para la base real, donde esta encendida en las nueve tablas. Se activo
fuera de las migraciones. El `enable row level security` de 202612020001 es no-op ahi.

`supabase db push` fallaria con el historial vacio: reaplicaria las seis y
`202607140001_secure_ordering_foundation.sql` tiene 14 `create policy` sin un solo
`drop policy if exists`, mas 8 `add constraint`. Revienta en la primera con policy already
exists. La via correcta es `migration repair --status applied` para 202607140001 a
202607140004 y recien despues `db push` de las dos nuevas.

La base esta vacia: cero filas en las diez tablas y cero scans en todos los indices,
con tamanos de 8 a 16 kB. Salvedad: `estimated_row_count` sale de `reltuples` y puede dar
cero si nunca se corrio ANALYZE, pero sumado a los scans en cero la lectura es que el
proyecto nunca se uso.

Consecuencia para el supuesto A1: el backfill de roles no va a tocar ninguna fila, asi que
despues del push no habra ningun ADMIN. Alguien tiene que crearse como el primero. El
trigger `enforce_admin_quota` no dispara su guarda de cero en INSERT, justamente para no
dejar esa trampa cerrada.

**L13 — Baseline del esquema (2026-12-18)**

Se agrego `supabase/migrations/202607140000_baseline.sql`, 50.720 bytes: el dump real del
proyecto remoto mas la seccion de storage, que `supabase db dump` no vuelca. Esa seccion
crea el bucket `dishes` (publico, limite 3 MB, jpeg/png/webp) y sus tres politicas sobre
`storage.objects`.

Se eliminaron las migraciones 202607140001 a 202607140004, absorbidas por el baseline. Si
quedaran, correrian despues de el y fallarian: `202607140001` tiene 14 `create policy` sin
ningun `drop policy if exists`. Git las conserva en el commit 61c7cc0.

`supabase/config.toml` fija ahora los puertos locales en el rango 544xx, porque el rango
por defecto lo ocupa otro stack de Supabase en la misma maquina, y usa `[local_smtp]` en
lugar de `[inbucket]`, que esta CLI ya no acepta.

Verificacion: `supabase db reset` reconstruye la base desde vacia y aplica con salida 0
las tres migraciones de la cadena, en este orden: `202607140000_baseline`,
`202612020001_staff_roles` y `202612020002_order_preparation_flow`. Estado final **de la
cadena completa**, no del baseline solo: 10 tablas, 24 funciones, 18 triggers, 25 politicas
en public y 3 en storage, RLS en 9 tablas, bucket `dishes` publico, `staff_members.role`
de tipo text, `orders.prepared_by` uuid, default de `orders.status` en `CONFIRMADO`,
trigger `staff_active_limit` ausente y `claim_order` presente. Los ultimos tres son
justamente lo que cambian las dos migraciones de la F1: el baseline por su cuenta deja el
default en `EN_PREPARACION`, crea `staff_active_limit` y no define `claim_order`.

Los 76 asertos de pgTAP pasan contra ese esquema: `Files=3, Tests=76, Result: PASS`. Esto
cierra la deuda de L4: hasta ahora la verificacion de la F1 corria sobre una base de
referencia reconstruida a mano desde los tipos generados. Ya no.

Resguardo del catalogo tomado antes de tocar nada: 12 platos, 8 guarniciones, 16
relaciones y el bucket con 18 imagenes. El remoto no se modifico en ningun momento.

**L14 — Correccion: doble codificacion en el baseline (2026-12-18)**

La revision RDD (lineage `review-ac3bcde44561bdd3`) devolvio dos hallazgos CRITICAL de
clase deterministica, `R2-mojibake-error-messages` y `R3-mojibake-error-messages`, los dos
sobre la misma causa: el baseline comiteado en 45fb206 tenia los acentos de los mensajes
de error con doble codificacion UTF-8. Once secuencias. Decia `Nombre invAlido` en lugar
de `Nombre invalido` con tilde, y lo mismo en los otros ocho mensajes de
`private.create_order`, `public.set_manual_payment_status` y
`public.transition_order_status`.

Causa: el baseline se armo con `Get-Content -Raw` sin indicar codificacion. PowerShell 5.1
lee en la pagina de codigos ANSI del sistema, asi que interpreto bytes UTF-8 como Latin-1
y los reescribio como UTF-8. El dump de origen estaba sano: cero secuencias corruptas.

Lo que importa de este hallazgo no es el defecto sino el hueco que expone. El propio
reviewer lo dijo: "el registro de verificacion del candidato (reset exit 0, 76 asertos
PASS) no prueba nada sobre esto, porque ninguna asercion ejercita el texto del mensaje".
Es cierto. La evidencia que se reporto como garantia era ciega a esta clase entera de
defecto, y ninguna cantidad de asertos estructurales lo habria detectado.

Correccion: se rehizo el baseline leyendo con `System.IO.File::ReadAllText` y codificacion
explicita. Quedan cero secuencias corruptas y los nueve mensajes con sus acentos. Se
barrio ademas todo el repositorio buscando doble codificacion: no hay mas.

Se fija con dos asertos nuevos en `ordering.test.sql`, que pasa de 17 a 19: uno comprueba
que ninguna funcion de `public` ni `private` contiene texto con doble codificacion, y otro
que `create_order` conserva el mensaje con su tilde. RED verificado: el baseline de
45fb206 tiene 11 secuencias, asi que el primer aserto habria fallado sobre ese commit.

Verificacion: `supabase db reset` desde base vacia aplica las tres migraciones, y las
pruebas pasan con `Files=3, Tests=78, Result: PASS`.

**L15 — Revision aprobada y privilegios repuestos (2026-12-18)**

La revision del candidato corregido (linaje `review-6d58487f69a7fef2`, sucesor de
`review-ac3bcde44561bdd3` por `scope_changed`) cerro en `approved` y se reconocio con
`authority: burned`. Primer recibo terminal del proyecto: los dos intentos del 2 de
diciembre terminaron en `stop` sin recibo, y el primero de hoy fue rechazado por
`lens_context_budget_exceeded` antes de arrancar, porque el candidato de 3894 lineas no
entraba. Se redujo el alcance a un solo commit (2148 lineas) y ahi si entro.

Sin hallazgos severos, pero con 14 observaciones. Se verificaron contra la base local y se
actuo sobre las que resultaron defectos reales:

`R1-dump-acl-anon-execute-not-revoked` (WARNING, inferential). Confirmado por consulta
directa: `anon` conservaba execute sobre tres funciones `security definer` de public, con
ACL `anon=X/postgres`. La causa es estructural y conviene recordarla: pg_dump escribe los
privilegios como un diff contra lo predeterminado, asi que emite `revoke ... from PUBLIC`
pero nada contra los roles que ya tenian el permiso por default privileges, que es
exactamente como `anon` lo recibe en Supabase. Las migraciones borradas si los revocaban
de forma explicita.

El hallazgo acerto en la causa y erro en el alcance; la verificacion lo preciso:

- `consume_public_reservation_rate_limit`: agujero real. No verifica rol por su cuenta y
  acepta la huella por parametro, de modo que cualquiera con la clave anonima podia
  inflar el contador de una huella ajena hasta dejar a ese cliente sin poder reservar.
- `expire_pending_reservations` y `transition_order_status`: sin agujero. Las dos abren
  con `if not private.is_active_staff(auth.uid()) then raise 'Acceso denegado'`, asi que
  una llamada de anon se rechaza igual. Se perdio una capa de defensa, no el control.
- `create_web_reservation`: el hallazgo lo daba por expuesto y no lo estaba.
- Las funciones de `private` figuran con execute para anon, pero `anon` no tiene USAGE
  sobre ese esquema, asi que son inalcanzables.

Se repusieron los revokes en una seccion escrita a mano al final del baseline, con el
motivo anotado. Se fija con un aserto que cubre la clase entera y no solo estos tres
casos: ninguna funcion `security definer` de public puede ser ejecutada por `anon`.
RED verificado contra la base construida sin los revokes: devolvia 3 donde se exige 0.

`R3-storage-bucket-config-not-applied` (WARNING, inferential). El bucket se insertaba con
`on conflict (id) do nothing`, asi que sobre una base que ya tiene `dishes` la
configuracion no se aplicaba y la migracion informaba exito igual. Pasa a `do update`.

`R2-mojibake-guard-self-referential` (WARNING, inferential). Correcto y agudo: la guarda
contra doble codificacion estaba escrita con los mismos dos caracteres que vigila, dentro
de un archivo del mismo tipo que protege. Ahora la clase se arma con `chr(195)` y
`chr(194)`, y el mensaje declara su alcance real. El aserto de acentos pasa a `bool_and`
para que una sobrecarga futura falle en un aserto en vez de abortar el archivo entero.

`R2-log-verification-attribution` (SUGGESTION, deterministic). Tambien correcto: L13
atribuia al conjunto un estado final cuyos tres datos distintivos los aportan las dos
migraciones de la F1, no el baseline. Corregido en su lugar, nombrando las tres.

Queda anotado sin accion, por si molesta mas adelante: dos tipos enum vestigiales
(`public.order_status`, `public.payment_status`) que ninguna columna usa y cuyos valores
son un subconjunto de los CHECK; el preambulo del volcado fija GUC de sesion, no de
transaccion, incluido `search_path` vacio; y `config.toml` quedo atado a esta maquina y a
esta version de la CLI, sin minimo declarado.

Verificacion: `supabase db reset` desde base vacia aplica la cadena y las pruebas pasan
con `Files=3, Tests=79, Result: PASS`. `anon` cuenta 0 funciones ejecutables.

**L16 — Los tipos generados no compilaban (2026-12-26)**

El commit 6efb156 dejo `packages/shared/src/database.generated.ts` con ocho lineas de
texto de PowerShell encabezando el archivo: el aviso de `--linked` deprecado, el rastro
de `npx.ps1` y la linea `Target: project ... production`. El archivo no compila. `tsc`
sobre esa version falla desde la linea 1 con `TS1005: ';' expected`.

Causa: se capturo la salida del generador con `2>&1`. En PowerShell 5.1 eso envuelve el
stderr de un ejecutable nativo en registros de error y lo mezcla con la salida real.

Lo relevante no es el archivo sino por que nadie lo detuvo. `pnpm check` paso igual, por
dos motivos que se tapan entre si: ninguna app importa todavia ese archivo, y
`packages/shared` **no tiene script `check`**, asi que `pnpm -r check` lo saltea entero.
Hoy no hay ninguna verificacion sobre el TypeScript de ese paquete.

Correccion: se regenero sin capturar stderr, descartando todo lo anterior a
`export type Json`. Verificado con el `tsc` del repositorio en modo estricto: salida 0.
RED verificado contra 6efb156: salida 2 con errores de sintaxis. Se actualizo ademas el
script `types:supabase` de `--linked`, que la CLI anuncia como deprecado y que se elimina
en la v4, a `--remote`.

Pendiente, para decidir: darle a `packages/shared` su propio `tsconfig.json` y un script
`check` con `tsc --noEmit`, para que `pnpm -r check` cubra el paquete. Requiere agregar
typescript como devDependency ahi y correr `pnpm install`, que segun CLAUDE.md lo hace la
persona en su maquina. Sin eso, el porton sigue ciego a este paquete.

Verificacion remota del hallazgo de privilegios de L15: ejecutada por el usuario en el
SQL Editor del proyecto. Las diez funciones `security definer` de `public` devuelven
`false` para `anon`. Queda confirmado por observacion directa, no por deduccion.
