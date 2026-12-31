# TamalJujuy

Monorepo del sistema de pedidos del local. Contiene la web pública para clientes, el
panel web de administración y el esquema de Supabase compartido por ambos.

## Estructura

```
TamalJujuy/
├── apps/
│   ├── web/        Web pública: menú del día, carrito y pedido
│   └── admin/      Panel de administración (PWA para el celular del local)
├── packages/
│   └── shared/     Tipos de Supabase y reglas de negocio compartidas
├── supabase/       Migraciones, Edge Functions y tests de base de datos
└── docs/           SDD, plan de implementación y auditorías
```

Hay una sola base de datos, así que las migraciones viven únicamente en `supabase/`.
Los tipos de TypeScript se generan desde ese esquema hacia `packages/shared` y las dos
apps los importan de ahí.

`packages/shared` también guarda las reglas que las dos apps deben aplicar igual:
selección de guarniciones, platos con guarniciones restringidas, validación de teléfono
y etiquetas de estados de pedido. La validación definitiva siempre ocurre en PostgreSQL.

## Requisitos

- Node.js 20.19 o superior.
- pnpm.

## Comandos

Desde la raíz del monorepo:

```bash
pnpm install        # instala las dependencias de todos los paquetes
pnpm dev:web        # levanta la web pública
pnpm dev:admin      # levanta el panel de administración
pnpm check          # lint, tests y build de todo el monorepo
```

## Variables de entorno

Cada app tiene su propio archivo `.env`, que no se versiona. El del panel se arma copiando
`apps/admin/.env.example`, con los mismos valores que usa la web pública. Ninguna app del frontend
debe contener la clave `service_role` de Supabase.

## Despliegue

Cada app es un proyecto separado en Vercel, apuntando al mismo repositorio y
configurando su *Root Directory*: `apps/web` para la web pública y `apps/admin` para
el panel.
