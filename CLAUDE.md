# TamalJujuy

Sistema de pedidos de un local de comidas para llevar en Jujuy. Monorepo con la web
pública para clientes, el panel de administración para el personal y el esquema de
Supabase que comparten.

Respondé siempre en español.

## Estructura

```
apps/web/        Web pública: menú del día, carrito y pedido (React + Vite)
apps/admin/      Panel de administración, PWA para el celular del local
packages/shared/ Tipos de Supabase y reglas compartidas por las dos apps
supabase/        Migraciones, Edge Functions y tests de base de datos
docs/            Diseño y planes
```

Hay **una sola base de datos**. Las migraciones viven únicamente en `supabase/`, nunca
dentro de una app.

## Documentación

- **[docs/SDD_V2.md](docs/SDD_V2.md)** es el documento vigente: roles, modelo de datos,
  reglas de negocio y plan por fases. Leelo antes de tocar el esquema.
- `docs/SDD.md` y `docs/IMPLEMENTATION_PLAN.md` son de la etapa anterior y quedaron
  superados en varias secciones.
- `docs/SUPABASE_AUDIT.md` tiene el diccionario de datos y los hallazgos de seguridad.

## Stack

React 19, TypeScript estricto, Vite, Zustand, Supabase (PostgreSQL, Auth, Realtime,
Edge Functions), Vercel. Gestor de paquetes: **pnpm** con workspaces. Node 20.19 o
superior.

## Comandos

```bash
pnpm install              # desde la raíz, instala todos los workspaces
pnpm dev:web              # web pública
pnpm dev:admin            # panel
pnpm check                # lint, tests y build de todo
pnpm --filter @tamal/web check
pnpm types:supabase       # regenera los tipos en packages/shared
```

Después de cualquier cambio en `supabase/migrations/`, regenerá los tipos.

## Convenciones

### Base de datos

- **Tablas y columnas en inglés. Valores de enumeración en español** (`EN_PREPARACION`,
  `PENDIENTE`, `MOSTRADOR`). Es la convención del esquema existente; respetala.
- Un cambio de esquema es siempre una migración versionada nueva en
  `supabase/migrations/`. Nunca editar una migración ya aplicada.
- El precio y el nombre de lo vendido se copian a `order_items` al momento de la venta,
  para que un cambio posterior en el catálogo no altere los pedidos viejos.

### Seguridad

Estas reglas no son negociables, porque el sistema maneja dinero del local:

- **El cliente nunca decide.** Precios, subtotales, totales, disponibilidad, cantidad de
  guarniciones y transiciones de estado se calculan y validan en PostgreSQL. Lo que hace
  el frontend es anticipar el error, no resolverlo.
- **Los permisos viven en la base**, con RLS. Ocultar un botón no alcanza: cualquier
  usuario con sesión puede llamar a la API con su token.
- Las funciones `security definer` evitan RLS, así que cada una verifica el rol por su
  cuenta.
- Ninguna app del frontend puede contener la clave `service_role`.
- Las acciones sobre pedidos y pagos quedan registradas en `order_status_history` y
  `order_payment_history`.

### Código

- TypeScript estricto. Nada de `any`.
- Lo que las dos apps tienen que entender igual va en `packages/shared`, no duplicado.
- Antes de dar algo por terminado: `pnpm check` tiene que pasar.

### Git

- Mensajes de commit con Conventional Commits (`feat:`, `fix:`, `refactor:`, `chore:`).
- Ramas cortas por cambio y PR contra `main`. No hay rama `dev`.
- No commitear `.env`, `node_modules`, `.pnpm-store` ni `dist`.
- Los finales de línea los fija `.gitattributes`: LF en el repositorio.

## Advertencias del entorno

- **No instalar dependencias desde un entorno Linux sobre las carpetas de Windows.** Se
  escriben binarios de la plataforma equivocada (esbuild, rollup) y la app deja de
  arrancar. `pnpm install` lo corre la persona en su máquina.
- En Vercel hay un proyecto por app, cada uno con su *Root Directory* (`apps/web`,
  `apps/admin`) y con la opción *Include source files outside of the Root Directory*
  activada, porque el lockfile y `packages/shared` están en la raíz.
- La app Expo en `tamal-jujuy` es la administración vieja. Queda fuera del monorepo y se
  retira cuando el panel la reemplace.
