# Software Design Document — Menú y pedidos Tamal Jujeño

> **Superado en parte por [SDD_V2.md](./SDD_V2.md).** Las secciones de alcance,
> responsabilidades y operacion de este documento quedaron desactualizadas: el panel
> administrativo web paso a estar dentro del alcance, la app Expo se retira, y los
> operadores dejaron de tener permisos identicos. El resto sigue vigente.


| Campo | Valor |
| --- | --- |
| Estado | Propuesto |
| Versión | 1.0 |
| Fecha | 2026-07-13 |
| Aplicación | `menu-negocio` |
| Stack actual | React 19, TypeScript, Vite, Zustand, Supabase, Vercel |

> El orden de ejecución actualizado, que incorpora la app Expo, tres operadores, cálculo server-side, teléfono del cliente y WhatsApp manual asistido, se mantiene en [IMPLEMENTATION_PLAN.md](./IMPLEMENTATION_PLAN.md).

## 1. Propósito

Este documento define la evolución técnica y de experiencia de usuario de la aplicación web de Tamal Jujeño. La web permite consultar el menú vigente, personalizar platos, preparar un carrito y enviar el pedido por WhatsApp.

El objetivo es convertir la implementación actual en una experiencia confiable para producción, especialmente en dispositivos móviles, sin duplicar las capacidades administrativas existentes.

## 2. Contexto y responsabilidades

La solución está dividida en tres partes:

- **Aplicación móvil administrativa:** fuente de verdad para platos del día, precios, stock, disponibilidad, guarniciones y demás configuraciones operativas.
- **Supabase:** almacenamiento, seguridad, distribución de datos y eventos en tiempo real.
- **Aplicación web:** experiencia pública de consulta, selección, carrito y preparación del pedido para WhatsApp.

La web no será responsable de administrar el menú ni el inventario.

## 3. Alcance

### 3.1 Incluido

- Configuración centralizada de los datos públicos del negocio.
- Carga resiliente del menú.
- Estados de carga, vacío, error, desconexión y reintento.
- Carrito consistente y persistente.
- Validación de precio, stock y disponibilidad antes del envío.
- Checkout previo a WhatsApp.
- Experiencia responsive y accesible.
- Pruebas automatizadas y verificaciones de calidad.
- Optimización del bundle y de recursos multimedia.
- SEO local y medición del embudo de pedido.
- Revisión posterior de consultas, RLS, realtime e índices de Supabase.

### 3.2 Fuera de alcance

- Crear un panel administrativo web.
- Reemplazar la aplicación móvil administrativa.
- Procesar pagos dentro de la web.
- Integrar Mercado Pago durante esta etapa.
- Automatizar el envío de mensajes por WhatsApp.
- Confirmar automáticamente un pedido en WhatsApp.
- Crear inicialmente un sistema propio de entregas.
- Modificar el esquema de Supabase antes de poder inspeccionarlo mediante su MCP.

## 4. Objetivos de producto

1. Evitar que un pedido sea enviado a un número incorrecto.
2. Evitar pantallas vacías o errores técnicos visibles para el cliente.
3. Impedir el envío de productos agotados, deshabilitados o con precios obsoletos.
4. Reducir el trabajo manual necesario para completar el mensaje de WhatsApp.
5. Garantizar el uso correcto desde dispositivos móviles y mediante teclado.
6. Mantener responsabilidades claras entre la app móvil, Supabase y la web.
7. Disponer de pruebas para la lógica que afecta el contenido y el total de un pedido.

## 5. Arquitectura actual

```mermaid
flowchart LR
    U[Cliente] --> W[Web React]
    W --> S[Supabase]
    W --> Z[Carrito Zustand persistido]
    W --> WA[WhatsApp]
    M[App móvil administrativa] --> S
    S -. eventos realtime .-> W
```

### 5.1 Fortalezas actuales

- Separación entre componentes, servicios, interfaces y estado global.
- TypeScript configurado en modo estricto.
- Carrito persistido con Zustand.
- Skeletons e imágenes con carga diferida.
- Suscripción a cambios de Supabase con debounce.
- Diseño responsive basado en componentes reutilizables.

### 5.2 Limitaciones actuales

- Dos números distintos de WhatsApp.
- Errores técnicos expuestos en la interfaz.
- Carrito que cuenta líneas en lugar de unidades.
- Precios completos persistidos y potencialmente desactualizados.
- Varias consultas de Supabase para construir un único menú.
- Superposición de controles fijos en móvil.
- Errores de lint y ausencia de pruebas automatizadas.
- Accesibilidad y metadatos SEO incompletos.

## 6. Arquitectura objetivo

```mermaid
flowchart LR
    U[Cliente] --> UI[Interfaz React accesible]
    UI --> Q[Capa de consulta y caché]
    Q --> S[API pública Supabase]
    UI --> C[Carrito normalizado]
    C --> V[Validación contra menú vigente]
    V --> CO[Checkout]
    CO --> WA[Mensaje de WhatsApp]
    M[App móvil administrativa] --> S
    S -. cambios relevantes .-> Q
```

### 6.1 Principios

- Supabase es la fuente de verdad; `localStorage` no lo es.
- El carrito conserva la intención del usuario, pero se valida contra datos vigentes.
- Los errores internos se registran; los clientes reciben mensajes accionables.
- Todo control interactivo debe funcionar con teclado.
- La experiencia principal debe estar optimizada para móvil.
- Los cambios de base de datos quedan separados de los cambios puramente frontend.

## 7. Requisitos funcionales

### RF-01 — Configuración del negocio

- Debe existir una única fuente frontend para teléfono, dirección, horarios y mensajes generales.
- Todos los enlaces de WhatsApp deben usar el mismo número configurado.
- Los datos sensibles no deben colocarse en esta configuración.

### RF-02 — Carga del menú

- La aplicación debe distinguir entre cargando, menú disponible, menú vacío, sin conexión y error remoto.
- Un error debe ofrecer reintento y contacto por WhatsApp.
- Un fallo remoto no debe mostrar excepciones técnicas.
- La interfaz puede mostrar datos almacenados temporalmente, siempre identificándolos como posiblemente desactualizados.

### RF-03 — Sincronización del menú

- Los cambios relevantes realizados desde la app móvil deben reflejarse en la web.
- Los eventos realtime deben invalidar o refrescar únicamente los datos afectados cuando el esquema lo permita.
- Una actualización no debe sobrescribir silenciosamente una selección que el cliente está editando.

### RF-04 — Carrito

- El contador debe representar la suma de cantidades.
- Dos platos con opciones diferentes deben mantenerse como líneas diferentes.
- El cliente debe poder incrementar, reducir, eliminar y vaciar el carrito.
- El estado persistido debe tener versión y estrategia de migración.
- Los totales deben calcularse a partir del estado vigente, sin duplicarlos en estado React.

### RF-05 — Revalidación

- Antes de enviar el pedido deben revalidarse disponibilidad, stock y precio.
- Los productos inválidos deben identificarse individualmente.
- El envío debe bloquearse hasta que el cliente acepte las correcciones necesarias.
- La estrategia exacta se definirá después de inspeccionar el esquema de Supabase.

### RF-06 — Checkout

- Debe solicitar nombre y horario deseado de retiro.
- Debe permitir notas opcionales.
- Debe comunicar que el servicio es solo para retiro.
- Debe mostrar el resumen y total antes de continuar.
- Debe indicar que el pedido requiere confirmación del negocio.

### RF-07 — WhatsApp

- El mensaje debe contener datos del cliente, productos, variantes, cantidades, notas y total.
- El mensaje debe generarse mediante una función pura y testeable.
- La apertura de WhatsApp no debe depender de un `alert()`.
- El carrito no debe vaciarse automáticamente antes de que el cliente pueda enviar el mensaje.

### RF-08 — Navegación y recuperación

- Toda ruta desconocida debe mostrar una página 404 útil.
- El usuario debe poder volver al inicio o al menú.
- Los estados de error deben permitir recuperarse sin recargar manualmente la página.

## 8. Requisitos no funcionales

### RNF-01 — Rendimiento

- JavaScript inicial objetivo: menos de 100 KB gzip, sujeto a medición y viabilidad.
- LCP objetivo: menos de 2,5 segundos en móvil.
- CLS objetivo: menor a 0,1.
- Lighthouse Performance móvil objetivo: 85 o superior.

### RNF-02 — Accesibilidad

- Objetivo WCAG 2.1 AA.
- Lighthouse Accessibility objetivo: 90 o superior.
- El flujo completo debe ser operable con teclado.
- Los mensajes dinámicos relevantes deben exponerse mediante `aria-live`.

### RNF-03 — Calidad

- TypeScript, ESLint, pruebas y build deben finalizar sin errores.
- La lógica crítica del carrito y del mensaje de WhatsApp debe tener pruebas automatizadas.
- Los cambios deben integrarse en unidades pequeñas y reversibles.

### RNF-04 — Seguridad y privacidad

- La web pública solo debe acceder a operaciones permitidas por RLS.
- El cliente no debe poder modificar precios, stock o disponibilidad.
- Los datos personales del checkout no deben persistirse sin una necesidad explícita.
- La analítica no debe guardar el contenido del pedido.

### RNF-05 — Compatibilidad

- Ancho mínimo soportado: 320 px.
- Breakpoints de verificación: 320, 375, 390, 768, 1024 y 1440 px.
- Deben respetarse áreas seguras en dispositivos iOS.

## 9. Diseño técnico por prioridad

### P0 — Integridad del pedido y configuración

#### Cambios

- Crear una configuración centralizada del negocio.
- Unificar el teléfono de WhatsApp.
- Corregir el destino de nueva pestaña y la seguridad de enlaces externos.
- Reemplazar alertas por feedback integrado.
- Unificar horarios, dirección y textos.

#### Criterios de aceptación

- Todos los accesos de WhatsApp utilizan el mismo teléfono.
- Los mensajes generados contienen productos, cantidades, variantes y total correctos.
- No se utiliza `alert()` en el flujo de pedido.

### P1 — Resiliencia del menú

#### Cambios

- Modelar explícitamente los estados de consulta.
- Crear componentes de error, vacío, offline y reintento.
- Limpiar errores cuando una operación posterior sea exitosa.
- Controlar correctamente suscripciones, timeouts y desmontajes.
- Evaluar una caché temporal del último menú válido.

#### Criterios de aceptación

- Ningún estado produce una pantalla vacía.
- Los mensajes visibles son comprensibles y accionables.
- Error remoto y ausencia real de platos se muestran de manera diferente.

### P2 — Carrito consistente

#### Cambios

- Corregir el contador de unidades.
- Eliminar estados derivados de subtotal y cantidad.
- Añadir eliminar producto y vaciar carrito.
- Normalizar o reconciliar los productos persistidos con el menú actual.
- Marcar y bloquear líneas no disponibles.
- Definir el tratamiento de adicionales y su precio.

#### Criterios de aceptación

- Tres unidades de una misma variante muestran una cantidad total de tres.
- Un producto deshabilitado no puede enviarse.
- Los precios utilizados coinciden con los datos vigentes.

### P3 — Checkout previo a WhatsApp

#### Cambios

- Crear formulario de nombre, retiro y notas.
- Presentar un resumen final.
- Validar datos y productos antes de habilitar el envío.
- Extraer la construcción del mensaje a una función independiente.

#### Criterios de aceptación

- El mensaje no contiene campos que el cliente deba completar manualmente.
- Los datos no se pierden al volver al carrito.
- La generación del mensaje tiene pruebas unitarias.

### P4 — UX responsive

#### Cambios

- Reorganizar navegación inferior, carrito y WhatsApp flotante.
- Incorporar `safe-area-inset-bottom`.
- Garantizar objetivos táctiles mínimos de 44 por 44 px.
- Crear página 404 y mejorar estados agotados.
- Revisar densidad y extensión del contenido de la portada.

#### Criterios de aceptación

- No existen superposiciones que bloqueen contenido.
- El flujo funciona correctamente desde 320 px.
- Las acciones principales se alcanzan cómodamente desde móvil.

### P5 — Accesibilidad

#### Cambios

- Configurar el documento en español.
- Usar elementos semánticos para todas las acciones.
- Añadir nombres accesibles, foco visible y jerarquía correcta de títulos.
- Corregir textos alternativos.
- Verificar contraste y reducción de movimiento.
- Anunciar cambios relevantes del carrito y del menú.

#### Criterios de aceptación

- El pedido puede prepararse usando únicamente teclado.
- Todos los controles poseen un nombre accesible.
- Lighthouse Accessibility alcanza 90 o más.

### P6 — Calidad y pruebas

#### Cambios

- Resolver todos los errores y advertencias de lint.
- Corregir tipos, `catch` vacíos, nombres incorrectos y código muerto.
- Añadir Vitest y React Testing Library.
- Crear `.env.example` y documentación real del proyecto.
- Automatizar typecheck, lint, test y build.

#### Casos mínimos

- Variantes con guarniciones diferentes.
- Incremento, reducción, eliminación y total.
- Persistencia y migración del carrito.
- Precio o disponibilidad modificados.
- Mensaje de WhatsApp.
- Error, reintento y menú vacío.
- Checkout y navegación 404.

#### Criterios de aceptación

- Todos los controles de calidad finalizan correctamente.
- Los flujos que afectan el pedido están cubiertos por pruebas.

### P7 — Rendimiento

#### Cambios

- Convertir imágenes a WebP o AVIF y generar variantes responsive.
- Reducir el tamaño del logo.
- Definir dimensiones para prevenir saltos de layout.
- Dividir páginas con `React.lazy`.
- Eliminar Bootstrap JS y Popper si no son necesarios.
- Evaluar el costo de Bootstrap CSS y React Compiler.
- Eliminar imports CSS redundantes y reducir filtros visuales costosos en móvil.
- Incorporar análisis de bundle.

#### Criterios de aceptación

- Se cumplen o justifican las metas de RNF-01.
- No se producen regresiones visuales en los breakpoints definidos.

### P8 — SEO y observabilidad

#### Cambios

- Añadir descripción, canonical, Open Graph y una imagen social optimizada.
- Incorporar datos estructurados `Restaurant` o `LocalBusiness`.
- Crear `robots.txt`, sitemap y manifest.
- Medir menú abierto, producto agregado, checkout iniciado, pedido enviado y error de carga.
- No recopilar el contenido del pedido.

#### Criterios de aceptación

- Los datos estructurados validan correctamente.
- El embudo puede medirse sin almacenar información personal innecesaria.

## 10. Trabajo de Supabase

El MCP de Supabase ya fue conectado y se realizó una auditoría inicial de solo lectura. El estado verificado, el diccionario de datos y los hallazgos de seguridad se mantienen en [SUPABASE_AUDIT.md](./SUPABASE_AUDIT.md). Las modificaciones siguen diferidas hasta aprobar un plan de remediación que no interrumpa la aplicación móvil.

### 10.1 Descubrimiento

- Inspeccionar tablas, vistas, funciones, relaciones, índices y políticas RLS.
- Confirmar la representación de fecha, stock, disponibilidad, precios y guarniciones.
- Confirmar el contrato utilizado por la aplicación móvil.
- Verificar la zona horaria operativa del negocio.

### 10.2 Diseño esperado

- Generar tipos TypeScript desde el esquema real.
- Evitar `select('*')` y solicitar solo las columnas públicas necesarias.
- Evaluar una consulta relacional, vista o RPC que entregue el menú público completo.
- Filtrar fecha, disponibilidad y stock del lado de Supabase.
- Añadir o corregir índices basándose en consultas reales.
- Limitar realtime a cambios relevantes.
- Definir una operación de revalidación inmediatamente anterior al envío.

### 10.3 Seguridad

- Verificar que el rol anónimo tenga acceso público de solo lectura.
- Impedir modificaciones de platos, stock y precios desde la web.
- Revisar que vistas o funciones no omitan accidentalmente las políticas previstas.

### 10.4 Criterios de aceptación

- La app móvil continúa administrando el menú sin cambios de responsabilidad.
- La web recibe únicamente información pública y vigente.
- Las consultas necesarias para mostrar el menú se reducen y documentan.
- Un cambio operativo relevante se refleja en la web y se valida antes del pedido.

## 11. Estrategia de entrega

La implementación se dividirá en cambios independientes:

1. Configuración y WhatsApp.
2. Estados del menú.
3. Carrito y reconciliación.
4. Checkout.
5. Responsive y accesibilidad.
6. Calidad, documentación y pruebas.
7. Rendimiento.
8. SEO y observabilidad.
9. Integración optimizada de Supabase.

Cada entrega debe incluir:

- Cambio funcional acotado.
- Pruebas proporcionales al riesgo.
- Verificación manual responsive cuando corresponda.
- Typecheck, lint y build correctos.
- Notas sobre decisiones o cambios del contrato de datos.

## 12. Riesgos y mitigaciones

| Riesgo | Impacto | Mitigación |
| --- | --- | --- |
| Número de WhatsApp incorrecto | Pedido enviado a destino equivocado | Fuente única de configuración y prueba del enlace |
| Precio persistido obsoleto | Total incorrecto | Reconciliación y revalidación antes de enviar |
| Producto agotado dentro del carrito | Pedido imposible de cumplir | Marcar línea inválida y bloquear confirmación |
| Caída de Supabase | Menú inutilizable | Estados claros, reintento, caché opcional y contacto alternativo |
| Contrato desconocido con la app móvil | Regresión operativa | Inspección mediante MCP antes de modificar el esquema |
| Controles fijos superpuestos | Acción principal inaccesible | Diseño responsive y pruebas en anchos definidos |
| RLS incorrecto | Exposición o modificación de datos | Auditoría de políticas con MCP |

## 13. Decisiones pendientes

- Confirmar el número oficial de WhatsApp.
- Confirmar el horario oficial que debe mostrarse.
- Definir si el chuño u otros adicionales modifican el precio.
- Definir horarios válidos para retiro.
- Elegir si se conservará el último menú para modo offline.
- Decidir la herramienta de analítica, si se incorpora.
- Tras conectar el MCP, decidir entre consulta relacional, vista o RPC.

## 14. Definición global de terminado

Una fase se considera terminada cuando:

- Cumple sus criterios de aceptación.
- No introduce errores de TypeScript ni ESLint.
- Incluye las pruebas necesarias para su nivel de riesgo.
- El build de producción finaliza correctamente.
- Se verificó visualmente en los breakpoints afectados.
- La documentación refleja cualquier decisión nueva.
