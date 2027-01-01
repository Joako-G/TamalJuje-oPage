# Trazabilidad comercial y operativa

## Objetivo

Conservar evidencia suficiente para responder quién tomó un pedido, quién lo confirmó, quién cambió el pago y quién entregó o cerró la venta. La auditoría no depende de nombres escritos por el cliente: todos los operadores se identifican mediante su UUID de Supabase Auth y `staff_members`.

## Campos principales de `orders`

| Campo | Significado |
| --- | --- |
| `created_by` | Operador que tomó el pedido presencial. Es nulo en reservas web. |
| `confirmed_by` | Operador que confirmó una reserva web. |
| `updated_by` | Último operador que modificó el pedido. |
| `last_status_changed_by` | Operador responsable del último cambio de estado. |
| `last_status_changed_at` | Momento del último cambio de estado. |
| `payment_updated_by` | Operador responsable del último cambio de pago. |
| `payment_updated_at` | Momento del último cambio de pago. |
| `sale_completed_by` | Operador que marcó el pedido como entregado y cerró la venta. |
| `sale_completed_at` | Momento en que se cerró la venta. |
| `cancelled_by` | Operador que canceló o rechazó el pedido; puede ser nulo para expiraciones automáticas. |
| `cancelled_at` | Momento de cancelación, rechazo o expiración. |

## Historiales inmutables

- `order_status_history`: conserva cada transición, estado anterior, estado nuevo, operador, origen, motivo y fecha.
- `order_payment_history`: conserva cada modificación de pago, valor anterior, valor nuevo, operador, origen, motivo y fecha. Incluye el método anterior y el nuevo (`from_method`, `to_method`); en las filas previas a `202701010002` están en nulo porque no se registraba.
- `order_edit_history`: conserva cada edición de un pedido, con los platos, el total y los datos del cliente antes y después (`before`, `after`), operador y fecha. Empieza en `202701020001`.
- Los historiales son de solo lectura para los tres operadores. Se escriben mediante triggers y RPC, evitando que el frontend pueda atribuir un cambio a otra persona.

## Catálogo e ítems

`dishes`, `sides`, `dish_sides` y `order_items` incorporan `created_by`, `updated_by` y timestamps. Los triggers toman el operador desde `auth.uid()`; la aplicación no decide quién figura como autor.

## Criterio de venta

En esta etapa una venta queda completada cuando el pedido pasa a `ENTREGADO`. El responsable queda en `sale_completed_by`. El cobro se audita por separado porque un pedido puede pagarse antes o después de prepararse.

## Consultas futuras

La estructura permite obtener ventas por operador, importes cobrados, cancelaciones, tiempos entre estados y discrepancias entre quien tomó, cobró y entregó cada pedido. Los reportes deben ejecutarse con acceso administrativo; nunca se expondrán al cliente web.

## Alta y baja de operadores

Cada una de las tres personas debe usar una cuenta individual de Supabase Auth. Después de crear una cuenta, se agrega su `user_id` a `staff_members`. Un trigger impide tener más de tres operadores activos. Para reemplazar a una persona primero se establece `active=false` en su registro y después se da de alta la cuenta nueva; no se reutilizan cuentas ni contraseñas.
