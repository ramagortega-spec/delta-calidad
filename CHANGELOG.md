# Changelog — Grapalia

Registro cronológico de cambios técnicos en `R:\Proyectos\Delta`.

## 2026-12-17 (página de inicio: quién está detrás y tres preguntas)
- **[Claude]** Pedido de Ramiro: que la página de inicio de la app sea la web de Grapalia y sume lo que tenía la web local.
  - `public/landing/index.html`: sección "Quién está detrás de Grapalia" (`#quien`, antes de Preguntas) con formación y experiencia de Ramiro, sin foto ni LinkedIn por ahora. Enlace en el pie.
  - Preguntas: la de procedimientos impresos suma la versión de los POE y el QR de vigencia; nuevas "¿Y si un puesto sigue con planillas en papel?" (foto archivada con PIN) y "¿Hace falta pagar inteligencia artificial?" (opcional, con la clave de la planta).
  - Solo usa clases que ya tiene el kit. Sin migración.

## 2026-12-14 (sistema visual de la skill "taste" en el panel)
- **[Claude]** Pedido de Ramiro: llevar al panel el sistema visual de la nueva página de inicio, sin cambiar funciones ni datos.
  - `src/app/layout.tsx`: Instrument Sans pasa a fuente variable (peso y ancho), y DM Mono se usa en `font-mono` (PIN, lotes, códigos, hashes).
  - `src/app/globals.css`:
    - Títulos en peso 500, ancho 96% e interletra cerrada; semibold baja a 560 y bold a 600, nunca 700.
    - Radios suaves (8, 12 y 20 px) y sombras casi planas.
    - Cifras tabulares en tablas, foco verde visible con teclado y micro-interacciones en botones y enlaces (paso al pasar el mouse, presión al tocar). Se apagan con "reducir movimiento".
  - Barra lateral: el ítem activo va en tinta sobre gris claro, porque el verde queda solo para las acciones. El violeta sale del sistema: la etiqueta SENSOR de Auditoría y "Lo que se repite" de Autoinspección pasan a celeste.
  - Revisado en local con sesión: Tablero, Pendientes, Carpeta de auditoría, Autoinspección y Ajustes a 1440 px, y el Tablero en el celular. Sin migración.

## 2026-12-14 (nueva página de inicio con la skill "taste")
- **[Claude]** Pedido de Ramiro: rediseñar la página pública de inicio con la skill design-taste-frontend (tasteskill 2.5.1, instalada en `~/.claude/skills/design-taste-frontend`).
  - `/inicio` ahora es HTML estático armado con el kit de la skill: `public/landing/index.html`, `public/landing/inicio.css` y `public/landing/assets/` (copia sin cambios del kit). Así su CSS no se mezcla con el Tailwind del panel.
  - `src/app/inicio/route.ts` reemplaza a `page.tsx`. Sirve el HTML y completa lo que depende del entorno: la acción principal (prueba gratis de `PRUEBA_DIAS` días, "Pedí una demostración" si hay contacto, o "Sumá tu planta"), con el mismo texto en la barra, la portada y el cierre, y el enlace de contacto (`CONTACTO_*`), que no se muestra si no está configurado.
  - Middleware: `/landing/` pasa a ser público, porque sin eso los .css y .js del kit redirigían a /login. `next.config.ts`: `outputFileTracingIncludes` para que la ruta encuentre el HTML en Vercel.
  - Secciones: portada con el tablero del DT (un desvío de cámara de frío), carga en planta (POES, desvíos, frecuencias, sin señal), correcciones (nada se borra), carpeta verificable por QR, precio con los 3 pasos, preguntas con las descargas y cierre. Los colores y la letra son los de la marca: blanco, tinta #0f172a, verde #047857 e Instrument Sans.
  - Chequeos de la skill: copy-lint sin FAIL ni WARN. Gate en la ronda 3: queda abierto 1 FAIL de espaciado en el celular (500 px entre Preguntas y el pie). Sin migración.

## 2026-12-14 (planillas por tipo de registro y termómetros Shelly)
- **[Claude]** Mejoras aprobadas por Ramiro sobre la integración con planillas y los sensores:
  - `/api/planilla/[token]?tipo=` trae una sola parte: `temperaturas` (fecha ISO, hora, punto, temperatura, mínimo y máximo como números, origen y si se corrigió), `resumen` (un renglón por día y punto: registros, fuera de rango o no conformes, temp. mínima, máxima y promedio), `poes`, `recepciones`, `bpm`, `capas` y `bitacora`. Sin `tipo`, igual que antes.
  - Ajustes > Planillas en vivo: fórmula por pestaña `=IMPORTDATA(enlace?tipo=...; ","; "en_US")` (el "en_US" hace que una planilla en español lea números y fechas para graficar) y, si se define `NEXT_PUBLIC_PLANILLA_MODELO_URL`, un enlace para copiar la planilla modelo.
  - `GET /api/sensores/shelly?t=<token>&temp=<°C>`: ingreso para Shelly H&T (Gen1 "Report sensor values" y webhooks de Gen2/Gen3 con `${ev.tC}`), que solo saben llamar a una URL. Usa el mismo token, límites, desvío automático y bandera `SENSORES_HABILITADOS` que `/api/sensores/lecturas`. Ajustes > Sensores muestra la dirección para pegar en el Shelly.
  - Sin migración.

## 2026-12-14 (corrección del operario dentro de 15 minutos)
- **[Claude]** Pedido de Ramiro: un tiempo corto para corregir errores humanos sin permitir falsificar registros.
  - En la pantalla "Registro guardado" del QR aparece "¿Te equivocaste? Corregir" con cuenta regresiva de 15 minutos (`VENTANA_CORRECCION_MIN`, `src/lib/correccion-operario.ts`). Pide el PIN de nuevo.
  - `/api/registros/corregir` valida QR y PIN, que el registro sea del mismo operario y punto de control y que no hayan pasado los 15 minutos (hora del servidor), con un máximo de 3 correcciones. No edita nada: temperaturas y POES se corrigen con una enmienda que apunta al original, recepciones con una corrección (antes → después) y recepciones o registros BPM se pueden anular para cargarlos de nuevo. El motivo queda con el prefijo "Corrección del operario". Si la corrección deja una temperatura fuera de rango, se abre el desvío.
  - `/api/registros` devuelve el id del registro guardado y hasta cuándo se puede corregir.
  - Textos de /inicio y Términos actualizados. Sin migración.
  - Barra lateral: el nombre de la empresa se ve completo, en varias líneas si hace falta.

## 2026-12-14 (feedback de Ramiro: marca, menú lateral, COAs por mail, HACCP y autoinspección)
- **[Claude]** Cambios pedidos por Ramiro después de probar producción:
  - **Marca**: el logo elegido el 12/12 (la palabra "grapalia" con una grapa como punto de la i y el ícono de la g con la grapa, `src/components/Logo.tsx`, `src/app/icon.svg`, `public/grapalia-*.svg`), tipografía Instrument Sans en toda la app (`next/font`, servida desde el propio sitio) y el verde #047857 de la web como tono principal.
  - **Menú**: la fila de pestañas con scroll horizontal pasa a una barra lateral fija agrupada (Día a día, Registros, Sistema de calidad, Inspección) y, en el celular, a un botón "Menú" que abre el mismo panel.
  - "Qué falta" pasa a llamarse **Pendientes**. P2 del árbol HACCP: "¿Esta etapa está hecha para eliminar el peligro / bajarlo a un nivel aceptable?".
  - **Especificaciones y COAs**: la planta sube los COAs que le llegan por mail (PDF o foto) y el operario los elige en la recepción igual que los del portal (`/api/coas-recibidos`, `CoasRecibidos.tsx`). Cada especificación puede llevar su ficha técnica adjunta con SHA-256 (`/api/especificaciones/archivo`).
  - **HACCP**: 8 plantillas nuevas (viandas y catering, helados, conservas, fraccionado de secos, vegetales IV gama, jugos, chacinados secos, repostería), 12 en total. Antes de agregar se ve la lista y se eligen los peligros; después se editan como cualquier otro.
  - **Autoinspección BPM**: opción "cumple parcialmente" (suma la fracción que defina la planta), observación, oportunidad de mejora y mejora observada por ítem y en general, límites de aceptación definidos por el responsable (umbrales, valor del parcial, si un crítico impide el verde, criterio por ítem; cada recorrida guarda los que usó), contador de repeticiones por ítem y sección "Lo que se repite", y elección de qué hallazgos van a la CAPA (con atajo "solo lo que se repite").
  - Migración sin aplicar: `20261230_mejoras_feedback.sql` (idempotente). Sin ella todo sigue andando como antes y cada pantalla avisa qué falta.

## 2026-12-14 (permisos del service role)
- **[Claude]** Arreglo tras publicar un POE en producción (Ramiro: la pantalla decía que faltaba la migración 20261225 aunque estaba aplicada):
  - Causa: en esta base `service_role` no recibe permisos por defecto. `20261212_fase_a`, `20261224_planillas_papel` y `20261225_poe_versiones` no se los daban, y las rutas del servidor recibían "permission denied" en `poe_documentos`, `planillas_papel`, `issued_documents`, `dt_activities`, `reception_logs` y `publicar_poe`.
  - Migración `20261229_grants_service_role.sql` con esos permisos. Las migraciones 20261224 y 20261225 ahora también los dan, para instalaciones nuevas.
  - `faltaTablaPoe` y `faltaTablaPapel` ya no confunden un "permission denied" (42501) con una migración sin aplicar.

## 2026-12-13 (plan HACCP, saldo por lote y autoinspección BPM)
- **[Claude]** Tres funciones nuevas, todas sin IA ni APIs pagas (pedido de Ramiro: "ok programemos las 3"):
  - **Plan HACCP liviano** (`/haccp`, `src/lib/haccp.ts`, `/api/haccp`): análisis de peligros por etapa (biológico, químico, físico, alérgeno) con severidad × probabilidad, árbol de decisión del Codex en cuatro preguntas sí/no y, para cada PCC, límite crítico, monitoreo, acción correctiva, verificación y el punto de control con QR que lo monitorea. Plantillas por rubro (lácteos, cárnicos, panificados, pastas) como punto de partida que revisa el DT. Aprobación por versiones con SHA-256 y quién aprobó. Tarjeta por PCC con los registros, desvíos y CAPAs abiertas de los últimos 30 días.
  - **CAPA del PCC**: un desvío de temperatura, POES o BPM en un punto vinculado a un PCC abre la CAPA como crítica, con el código del PCC y su límite (`src/lib/registros.ts`). Sin plan o sin la migración, la CAPA queda como antes.
  - **Saldo y vencimiento por lote** (en Lotes, `src/lib/saldos.ts`, `src/components/SaldosLotes.tsx`, `/api/lotes/bajas`): producido − despachado y recibido − usado en producción, menos descartes y mermas. Lee las cantidades escritas como texto ("120 kg", "1.500 u", "30 cajas", g→kg, ml→l); si las unidades no coinciden, el lote queda "sin dato" y avisa igual por vencimiento. Avisa lo vencido o por vencer en 7 días con saldo. Bajas (descarte, merma, cierre) que no se borran: se anulan con motivo.
  - **Autoinspección BPM** (`/autoinspeccion`, `src/lib/autoinspeccion.ts`, `/api/autoinspeccion`): 34 ítems en 8 secciones, 8 críticos. Puntaje = cumple / (cumple + no cumple); verde desde 85, amarillo desde 70, rojo debajo; un crítico que no cumple impide el verde. El servidor calcula el puntaje. Opción de abrir una CAPA con los ítems que no cumplen. Historial con detalle imprimible.
  - **Qué falta** suma, por planta: lotes vencidos o por vencer con saldo, autoinspección del mes sin hacer, plan HACCP con cambios sin aprobar y PCC sin punto de control. Menú con HACCP y Autoinspección. Exportación con las tablas nuevas.
  - Migraciones sin aplicar: `20261226_plan_haccp.sql`, `20261227_saldos_lotes.sql`, `20261228_autoinspeccion_bpm.sql` (idempotentes, RLS de solo lectura para miembros, escritura solo del servidor). El código funciona sin ellas: cada pantalla avisa qué migración falta y el saldo se calcula igual sin bajas.

## 2026-12-13 (nombre Grapalia y precio USD 45)
- **[Claude]** Pedido de Ramiro ("Corregí esos restos"):
  - El nombre visible pasa de "Delta" a "Grapalia" en pantallas, títulos, manifiesto, términos, privacidad, correos de avisos y de comentarios, y la descripción de la suscripción de Mercado Pago. No cambian el repositorio, las tablas, las variables de entorno ni los nombres internos.
  - `PRECIO_USD` pasa de 30 a 45. `/inicio` y `/registro` dejan de hablar de instalación sin cargo para las primeras plantas: la configuración a distancia va incluida, sin costo de instalación.
  - README con el nombre Grapalia, el modelo comercial vigente y lo que falta fuera del código (`PRECIO_PLANTA_ARS`, remitente de correo, plantillas de WhatsApp, dominio).

## 2026-12-13 (POE con versión y QR de vigencia)
- **[Claude]** Segunda función del plan para la primera planta (pedido de Ramiro: "Programalas"):
  - Nueva pantalla **POE** (`/poe`): publicar un POE (PDF o foto) con código, título y fecha desde la que rige; nueva versión con qué cambió (la anterior deja de regir sola); baja con motivo; historial con archivo y SHA-256 de cada versión.
  - Carátula imprimible (`/poe/[id]/caratula`) con QR a la página pública `/vp/[token]`, que dice si esa copia es la vigente sin mostrar el contenido.
  - Carpeta de inspección y link del inspector con la lista maestra de POE vigentes y los cambios del período. Huella de documentos versión 6 (los documentos anteriores se verifican con su versión).
  - API `POST /api/poe`, `GET /api/poe/[id]/archivo`, `POST /api/poe/[id]/baja`. Exportación completa incluye la tabla y los archivos.
  - Migración `20261225_poe_versiones.sql` (tabla `poe_documentos`, función `publicar_poe`, bucket `poe`), probada en Postgres 16 local, sin aplicar. Va después de `20261224_planillas_papel.sql` (PR #23), que este PR incluye.

## 2026-12-13 (planillas en papel archivadas por foto, sin IA)
- **[Claude]** Primera de las dos funciones del plan para la primera planta (pedido de Ramiro: "Programalas"):
  - El operario archiva la foto de la planilla en papel desde el QR del punto con su PIN, eligiendo los días que cubre (`/c/[plantSlug]/[qrCode]/papel`). Sin IA y sin transcribir: la foto queda con su SHA-256.
  - Nueva pantalla **Papel** (`/papel`): días con la hoja archivada por punto en el mes, listado, subida desde el panel y anulación con motivo.
  - Carpeta de inspección y link del inspector con la sección "7. Planillas en papel archivadas". Huella de documentos versión 5 (los documentos anteriores se verifican con su versión).
  - API `POST /api/papel`, `GET /api/papel/[id]/foto`, `POST /api/papel/[id]/anular`. Exportación completa incluye la tabla y las fotos.
  - Migración `20261224_planillas_papel.sql` (tabla `planillas_papel`, solo agregar y anular una vez, RLS de lectura para miembros), probada en Postgres 16 local, sin aplicar. Usa `20261224` porque `20261223` es del PR #22.

## 2026-12-12 (enlace privado para planillas)
- **[Claude]** Registros sincronizados con Google Sheets y Excel (pedido de Ramiro: "me gustaria que implementes la opcion que sincronice los datos lo mas rapido posible"):
  - Nueva sección **Ajustes > Planillas en vivo** (solo DT o dueño): generar, copiar, renovar y desactivar un enlace privado por planta, con la fórmula `=IMPORTDATA("...")` lista para Sheets e instrucciones para Excel (Datos > Desde la web). Aviso de que cualquiera con el enlace ve los datos.
  - Nuevo endpoint público `/api/planilla/<token>.csv`: mismo contenido que el CSV de Auditoría (últimos 90 días, `?dias=N` hasta 365), separado por comas, sin caché. Token desconocido o renovado → 404. Límite de 120 pedidos por hora por planta (429).
  - Las filas del CSV salen de una sola función (`src/lib/auditoria-csv.ts`) que usan la descarga de Auditoría y el enlace.
  - El token se guarda solo como SHA-256 y se muestra una vez. Migración `20261223_enlace_planillas.sql` (tabla `plant_planilla_links`, función `usar_enlace_planilla`, RLS con permiso de columnas), sin aplicar. Sin variables nuevas.

## 2026-12-12 (IA con la clave de cada planta)
- **[Claude]** La IA deja de ser un gasto de Delta (decisión de Ramiro: "no tenemos que poner cosas con IA si nos va a suponer un gasto extra, o a lo sumo que dejemos soporte para APIs pero que la paguen ellos su propia API"):
  - Nueva sección **Ajustes > IA de la planta** (solo DT o dueño): clave de API de Anthropic propia, comprobada al guardar, cifrada (AES-256-GCM, `IA_CLAVES_SECRETO`) y mostrada solo por sus últimos 4 caracteres. Interruptores por planta para leer COAs y para cargar planillas por foto, apagados por defecto.
  - La lectura de COAs (`/api/coa/leer`) y la carga por foto (`/api/planillas/extraer`) usan solo la clave de la planta. Se quitó toda lectura de `ANTHROPIC_API_KEY` y los interruptores globales `COA_IA_HABILITADA` y `CARGA_FOTO_HABILITADA`.
  - Errores de la cuenta de IA de la planta (clave inválida, sin saldo, límite) con aviso en español; los logs no muestran claves.
  - Migración `20261222_ia_clave_propia.sql` (tabla `plant_ia`, función `is_plant_admin`, RLS con permiso de columnas), sin aplicar.

## 2026-12-11 (plan gratis de Supabase)
- **[Claude]** Arrancar sin cobrar sin perder dinero ni datos (pedido de Ramiro: "hay que buscar formas de no perder dinero"):
  - **Fotos livianas** (`src/lib/comprimir-foto.ts`): evidencias de POES y CAPAs a ~100 KB (1280 px), COAs y planillas a ~150 KB (1600 px), con piso de resolución y calidad para que se lean. La foto de evidencia de CAPA desde el tablero antes subía sin comprimir. Interruptor `NEXT_PUBLIC_FOTOS_LIVIANAS=false`.
  - **Base siempre activa**: consulta liviana al principio del cron diario para que Supabase no pause el proyecto.
  - **Copia semanal fuera de Supabase** (`src/lib/respaldo-externo.ts`): con `RESPALDO_GITHUB_REPO` y `RESPALDO_GITHUB_TOKEN`, la copia del domingo también va comprimida a un repositorio privado de GitHub. Apagada sin esas variables.

## 2026-12-11 (prueba en producción)
- **[Claude]** Arreglos tras recorrer las páginas públicas en producción:
  - Títulos sin "Delta" repetido en el link del inspector (`/i`) y el portal de proveedores (`/p`); títulos propios en la carga por QR (`/c`, además sin indexar) y en la verificación (`/v`).
  - Con la prueba gratis apagada, el pie dice "Sumá tu planta" y `/registro` se titula igual, en lugar de prometer una prueba gratis que no está abierta.
  - El login enlaza a la página de inicio ("Conocé cómo funciona") en lugar de "Probala gratis".
  - Sin migraciones.

## 2026-12-11 (fase A)
- **[Claude]** Fase A de la hoja de ruta comercial (pedido de Ramiro: "ok sigamos"):
  - Migración `supabase/migrations/20261212_fase_a.sql` (idempotente): `checkpoints.frequency` (`diaria` / `semanal` / `mensual`; `daily_target` pasa a ser la meta por período) y nuevo `control_type` `reception`; tabla `reception_logs` (append-only, hora del servidor); CAPAs con `source` `reception_alert`; tabla `dt_activities` (bitácora del DT, append-only); tabla `issued_documents` (documentos emitidos con hash SHA-256 de los registros que cubren, inmutable). Probada en Postgres 16 local con `checklist_items` jsonb y text[].
  - **Informe mensual del DT** (`/informe`): cumplimiento por punto de control (el período en curso no penaliza), desvíos, recepciones, CAPAs pendientes y vencidas, bitácora del DT (CAA art. 17, Res. Conj. 6/2025). "Emitir y firmar" guarda el documento y le agrega un QR de verificación.
  - **Recepción de materias primas**: formulario QR + PIN (proveedor, producto, lote, vencimiento, cantidad, temperatura, transporte, envase, rótulo, aceptada o rechazada con motivo). Si algo no es conforme abre CAPA. Pestaña "Recepciones" en el tablero y sección en la carpeta. No se carga por foto.
  - **Agenda y "Qué falta"** (`/pendientes`): pendientes del día, semana o mes en todas las plantas del usuario, con CAPAs abiertas y vencidas. El semáforo del tablero usa la frecuencia de cada punto.
  - **Carpeta de inspección** (`/auditoria`): índice por requisito legal (CAA, GMC 80/96, SENASA 233/98), secciones de recepción y bitácora del DT, "Emitir carpeta verificable" con QR, y exportación a Excel (CSV con `;` y BOM).
  - **Verificación pública** `/v/[id]` + `GET /api/verificar/[id]`: recalcula el hash con el mismo corte de la emisión y muestra si los registros siguen intactos, sin exponer su contenido.
  - **Planta de demo** `supabase/seed/demo_planta.sql`: "Pastas La Demo" con 60 días de historia (temperaturas, POES, recepciones, CAPAs cerradas y abiertas, bitácora del DT). Para fechar en el pasado apaga los triggers de hora del servidor solo durante la carga, dentro de una transacción.
  - Sin aplicar en Supabase ni desplegar: requiere OK de Ramiro.

## 2026-12-11
- **[Claude]** Login del DT y aislamiento por planta:
  - Migración `supabase/migrations/20261211_login_dt.sql`: tabla `plant_members` (usuario ↔ planta, roles `dt` / `dueno` / `lectura`; un DT puede tener varias plantas), función `is_plant_member` y políticas RLS de lectura solo para miembros en `plants`, `checkpoints`, `temperature_logs`, `poes_logs` y `capas`. Se borran las políticas abiertas del MVP y se revoca todo acceso de `anon`. Funciones `add_plant_member` / `remove_plant_member` (solo SQL editor). Columna `amended_by` y trigger que valida que la enmienda sea de un registro original de la misma planta y punto de control. Probada contra Postgres 16 local (con las tablas equivalentes y un esquema `auth` simulado).
  - `@supabase/ssr` (sesión en cookies) y `@supabase/supabase-js` 2.120.0. `src/middleware.ts` exige login para `/`, `/qr` y `/auditoria`; nueva pantalla `/login`.
  - Panel bajo `src/app/(panel)` con selector de planta y botón Salir. `GET /api/qr-tokens`, `POST /api/capas/[id]/estado` y el nuevo `POST /api/enmiendas` verifican membresía y rol en el servidor.
  - La pantalla del operario lee planta y punto de control por `GET /api/qr-context` (valida la firma del QR), porque la clave pública ya no lee tablas.
  - Enmiendas desde el tablero (temperaturas y POES) con motivo obligatorio y firma; el PDF de auditoría las muestra junto al original e indica quién emitió el informe.
  - Sin aplicar en Supabase ni desplegar: requiere OK de Ramiro.

## 2026-12-11 (COAs en recepción)
- **[Claude]** Recepciones orientadas a COAs (pedido de Ramiro: "me parece mejor que sea de coas"):
  - Migración `supabase/migrations/20261213_coa.sql` (idempotente): tabla `material_specs` (especificación por producto con parámetros y límites, si exige COA; no se borra, se desactiva); columnas en `reception_logs` (`spec_id`, `coa_status` adjunto/falta/no_aplica, `coa_path`, `coa_sha256`, `coa_media_type`, `coa_values` con copia de los límites usados, `coa_out_of_spec`, `expired_on_arrival`); bucket privado `coas`. Las recepciones existentes quedan en `no_aplica`.
  - Pantalla **COAs** (`/especificaciones`) para que el DT o el dueño carguen especificaciones.
  - Formulario de recepción: elegir producto de la lista (o escribir otro), adjuntar COA (foto o PDF, máx. 4 MB), "el proveedor no lo entregó" o "no corresponde", y valores del certificado contra la especificación. Desvío automático si falta un COA obligatorio, hay valores fuera de especificación o el producto llega vencido. Sin IA.
  - `GET /api/coa/[id]`: link firmado de 2 minutos al archivo, solo para miembros de la planta.
  - Tablero, carpeta, CSV e informe muestran el estado del COA. Hash de documentos versión 2 (incluye COA); los emitidos antes se verifican con la versión 1.
  - Seed opcional `supabase/seed/demo_coa.sql` con especificaciones para `demo-pastas`.

## 2026-12-11 (ajustes sin SQL y detalles de producción)
- **[Claude]** Pedido de Ramiro: "seguí mejorando el prod todo lo que puedas". Sin migración.
  - **Ajustes** (`/configuracion`): alta y edición de puntos de control (temperatura, POES con ítems sugeridos, recepción, desvíos; rango, meta y frecuencia; activar o desactivar) y de operarios con PIN (rechaza PIN obvios como 1234 o 1111; solo se guarda el hash). El código del QR se genera solo y no cambia. Los operarios se desactivan sin reactivación, para que dos activos no compartan PIN. APIs `POST /api/configuracion/puntos` y `GET/POST /api/configuracion/operarios` (rol DT o dueño).
  - Fechas y "hoy" siempre en hora argentina, aunque la compu tenga otra zona horaria (antes una recepción de las 18:24 figuraba a las 21:24 y fuera de "hoy" en un navegador en UTC).
  - Cumplimiento: un punto creado a mitad de período no suma esperados de antes de su alta (si hay registros anteriores, cuenta desde el primero).
  - Tablero: puntos ordenados temperatura, POES, recepción, desvíos (también en Ajustes y QR); "Controles hoy" suma recepciones; se quitó "MVP" del encabezado y el texto de "simular".
  - "Qué falta" cuenta registros y puntos por separado (antes decía "4 controles" con 3 puntos). La carpeta suma recepciones (y rechazadas) al resumen.
  - Límites de COA fuera de especificación se escriben "máx. 100 UFC/g" en vez de "— a 100". Un COA no obligatorio que no se entregó ya no cuenta como observación en el informe.
  - Probado con Playwright contra un Supabase simulado: Ajustes (alta de POES y de operario), tablero, carpeta, informe y recepción con COA desde el teléfono (se guarda el archivo con su SHA-256 y se abre el desvío).

## 2026-12-11 (usuarios y datos de planta sin SQL)
- **[Claude]** Pedido de Ramiro: "Seguí". Sin migración.
  - Ajustes > **Datos de la planta**: nombre, ubicación, RNE y DT editables (el slug de los QR no cambia). `POST /api/configuracion/planta`.
  - Ajustes > **Usuarios del panel**: dar acceso por email con rol (DT, dueño o solo lectura) y quitarlo. Si el email no tiene usuario se crea con contraseña temporal que se muestra una sola vez; si ya existe (DT con otras plantas) solo se suma la planta. Nadie puede quitarse el acceso a sí mismo. `GET/POST /api/configuracion/usuarios` (usa `auth.admin` y `add_plant_member`).
  - **Mi contraseña** (`/cuenta`): cambio de contraseña (mínimo 10 caracteres). Quien entra con clave temporal ve un aviso en todas las pantallas hasta cambiarla.
  - Probado con Playwright contra el Supabase simulado: edición de RNE, alta de usuario nuevo, alta de usuario existente, quitar acceso, aviso y cambio de contraseña.
- **[Claude]** Gestión de desvíos (CAPAs) en el tablero: "Gestionar" edita responsable, fecha límite, severidad, causa raíz y acción correctiva, y cambia el estado. Para cerrar se exigen causa raíz y acción correctiva (también en `POST /api/capas/[id]/estado`). Cada cierre deja una entrada en la bitácora del DT (append-only). Las vencidas se marcan en rojo y las abiertas van primero. La carpeta y el CSV muestran causa raíz y fecha de cierre. `POST /api/capas/[id]`.

## 2026-12-11 (avisos por correo y WhatsApp)
- **[Claude]** Pedido de Ramiro: "Empezá por los avisos". Primer paso de la Fase 2 (WhatsApp), apagado por defecto (`AVISOS_WHATSAPP_HABILITADOS`).
  - Migración `supabase/migrations/20261214_avisos_whatsapp.sql` (idempotente): `avisos_destinatarios` (nombre, número, desvíos con severidad mínima, recordatorio) y `avisos_whatsapp` (cola y registro de cada mensaje, clave única por tipo, referencia y destinatario). Lectura para miembros de la planta; escritura solo con service role. Probada en Postgres 16 local.
  - `src/lib/whatsapp.ts`: envío de plantillas por la Cloud API (`POST /{version}/{phone-number-id}/messages`), limpieza de parámetros y normalización de números.
  - `src/lib/avisos.ts`: aviso de desvío al abrirse cualquier CAPA (los 4 casos de `guardarLectura`), enviado con `after()` para no demorar al operario; tope de 20 por hora por planta; recordatorio diario de lo que falta cargar; reintentos.
  - `GET /api/cron/avisos` con `CRON_SECRET` y `vercel.json` (todos los días a las 16:00 de Argentina).
  - Ajustes > **Avisos por WhatsApp**: alta, edición y baja de destinatarios, botón Probar y últimos avisos. `GET/POST /api/configuracion/avisos` (rol DT o dueño para escribir).
  - Sin aplicar en Supabase ni desplegar: requiere OK de Ramiro, la cuenta de Meta y las dos plantillas aprobadas (ver README).
- **[Claude]** Pedido de Ramiro: avisos "por correo por lo menos hasta que tenga un ingreso para la api de wpp". Los mismos avisos salen también por correo, con su propio interruptor (`AVISOS_CORREO_HABILITADOS`); WhatsApp queda listo para encender después.
  - `src/lib/correo.ts`: envío por la API de Resend con `fetch` (sin dependencias nuevas), con clave de idempotencia por aviso.
  - La migración pasa a `20261214_avisos.sql`: los destinatarios tienen correo, WhatsApp o los dos, y la cola se llama `avisos_enviados`, con una fila por destinatario y canal. Como no estaba aplicada, se reescribió en lugar de agregar otra.
  - Ajustes > **Avisos por correo y WhatsApp**: campo de correo, Probar manda por cada canal encendido, y los últimos avisos muestran el canal.
  - Sin aplicar ni desplegar: requiere OK de Ramiro, la cuenta de Resend y un dominio verificado para mandar a clientes (ver README).

## 2026-12-11 (fase 1 para las primeras plantas)
- **[Claude]** Pedido de Ramiro: "Programar fase 1" (sección 3 del informe de puntos flojos y mejoras). Precio decidido por Ramiro el mismo día: USD 30 por planta por mes.
  - Migración `supabase/migrations/20261216_fase_1.sql` (idempotente, probada en Postgres 16 local): seis tipos BPM nuevos en `checkpoints` y tabla `bpm_logs` (append-only, hora del servidor, valida planta y tipo); CAPAs con `source` `bpm_alert`; plan en `plants` (`rubro`, `plan_estado`, `prueba_hasta`, `mp_preapproval_id`); tablas `plan_eventos` (inmutable), `altas_intentos`, `inspection_links` y `inspection_link_views`.
  - **Registros BPM**: plagas, agua, calibración de termómetros, capacitaciones con firma por PIN de cada asistente, cambio de línea con alérgenos y carnets de manipulador. Formulario del operario, tablero, "Qué falta", informe, carpeta (sección 6) y documentos verificables (hash versión 3; los documentos anteriores se siguen verificando con su versión).
  - **Link temporal para el inspector** (`/i/<token>`): solo lectura, vence (48 h por defecto, 7 días como máximo), revocable, registra cada apertura.
  - **Prueba gratis** (`/registro`, `POST /api/registro`) con plantillas por rubro, límites por IP y por día, y planta de ejemplo opcional en solo lectura. Los usuarios de solo lectura ya no ven los emails de otros usuarios.
  - **Cobro con Mercado Pago** (`/plan`, `/api/suscripcion`, `/api/mercadopago/webhook`): suscripción mensual en pesos con verificación de firma del webhook. Franja en el panel con los días de prueba o el estado del pago.
  - Sin aplicar en Supabase ni desplegar: requiere OK de Ramiro.

## 2026-12-11 (fase 2: trazabilidad, sin conexión, fotos y exportación)
- **[Claude]** Pedido de Ramiro ("cuando termines seguí con lo siguiente"): fase 2 del informe de puntos flojos y mejoras.
  - Migración `supabase/migrations/20261217_fase_2.sql` (idempotente): tablas `lotes_produccion`, `lote_insumos`, `despachos` y `simulacros_retiro` (sin borrados; lotes y despachos solo se anulan con motivo, trigger `anulable_guard`); `envio_id` y `hora_telefono` en las cuatro tablas de registros; foto de evidencia en `poes_logs`; tabla `capa_evidencias`; bucket privado `evidencias`. Probada en Postgres 16 local, incluida la segunda corrida.
  - `/trazabilidad` (menú "Lotes") y `POST /api/trazabilidad`: lotes con insumos, despachos, anulaciones y simulacro de retiro con borrador de aviso para el DT.
  - Modo sin conexión en la pantalla del operario: service worker, cola en el teléfono y envíos sin duplicados.
  - Fotos de evidencia en POES y en desvíos; `GET /api/evidencia/[tipo]/[id]`.
  - `GET /api/exportar` y botón en Ajustes.
  - Sin aplicar en Supabase ni desplegar: requiere OK de Ramiro.

## 2026-12-11 (fase 3: portal de proveedores, sensores y lectura de COAs)
- **[Claude]** Pedido de Ramiro ("cuando termines seguí con lo siguiente y luego con lo siguiente"): fase 3 del informe de puntos flojos y mejoras.
  - Migración `supabase/migrations/20261218_fase_3.sql` (idempotente): tablas `proveedor_links` y `sensores` (solo se pueden revocar, trigger `solo_revocar_guard`), `coas_previos` (inmutable, con SHA-256) y `coa_lecturas_ia`; `reception_logs.coa_previo_id` (un COA del proveedor por recepción) y `temperature_logs.sensor_id` con origen `sensor`. Probada en Postgres 16 local, incluida la segunda corrida.
  - Portal del proveedor `/p/[token]` y `GET/POST /api/proveedores/portal`; enlaces y COAs recibidos en Especificaciones (`/api/proveedores/links`, `/api/coa-previo/[id]`). La recepción del operario puede usar un COA ya enviado.
  - API de sensores `POST /api/sensores/lecturas` y alta en Ajustes (`/api/sensores`); desvío y aviso automáticos fuera de rango.
  - Lectura de COAs con IA `POST /api/coa/leer`, en la recepción y en el portal.
  - La exportación incluye las tablas y archivos nuevos.
  - Variables nuevas, apagadas por defecto: `PORTAL_PROVEEDORES_HABILITADO`, `SENSORES_HABILITADOS`, `COA_IA_HABILITADA`.
  - Sin aplicar en Supabase ni desplegar: requiere OK de Ramiro.

## 2026-12-11 (terminación profesional)
- **[Claude]** Pulido para que una planta que prueba Delta por primera vez la vea terminada (pedido de Ramiro: "seguí trabajando en el programa, que sea profesional"):
  - **Página de inicio pública** (`/inicio`): quien entra a `/` sin sesión ve qué es Delta, cómo funciona, funciones, carpeta verificable, precio (USD 30 por planta por mes), preguntas frecuentes y el botón de prueba gratis o de contacto. Con sesión, `/` sigue siendo el tablero. Sin testimonios ni logos de clientes.
  - **Términos y Privacidad** (`/terminos`, `/privacidad`): borradores según Ley 25.326 y Ley 24.240, con los proveedores que usa Delta. El alta de prueba exige aceptarlos y guarda la versión y la hora (`user_metadata` y `plan_eventos`). Versión en `src/lib/legal.ts`. Faltan los datos del titular y la revisión de un abogado.
  - **Recuperar contraseña** (`/restablecer`) y enlace "¿La olvidaste?" en el login; el login enlaza también a la prueba gratis.
  - **Contacto comercial** por variables `CONTACTO_EMAIL` y `CONTACTO_WHATSAPP`: aparece en el inicio, en el alta cerrada y en el pie. Sin variables, no se muestra.
  - **Primeros pasos** en el tablero para plantas nuevas (puntos, operarios, carteles QR, primer registro) y estado vacío sin puntos de control. Errores del tablero en lenguaje claro; "Sin token" pasa a "QR no disponible".
  - Páginas de error 404 y de error inesperado en español; ícono, manifiesto para agregar Delta a la pantalla de inicio del celular, títulos de pestaña por sección y vista previa al compartir el enlace.
  - Encabezados de seguridad (HSTS, nosniff, sin iframes de terceros, cámara solo para el propio sitio).
  - Barra del panel con etiquetas accesibles, acceso a "Mi cuenta" y desplazamiento horizontal en el celular. El atajo "Tablero" de la pantalla del QR solo aparece con sesión iniciada.
  - Sin migraciones.

## 2026-12-11 (problemas de uso diario)
- **[Claude]** Pedido de Ramiro: "Pensemos problemas que podrían ocurrirle a los usuarios, posibles soluciones y apliquemos las mejores".
  - Migración `supabase/migrations/20261219_pin_por_telefono.sql` (idempotente, probada en Postgres 16 local, incluida la segunda corrida): `pin_attempts.origen`, función `verificar_pin_operario` (bloqueo por teléfono con 5 fallos y por planta con 20, en 15 minutos) y `cambiar_pin_operario` (mismo operario, guarda `pin_changed_at` y `pin_changed_by`). Solo `service_role` las ejecuta.
  - `src/lib/pin.ts`: verificación compartida por la carga QR, la carga por foto y las firmas de capacitación. Si la migración no está aplicada, usa `verify_operator_pin`.
  - Ajustes > Operarios: "Cambiar PIN".
  - Pantalla del operario: reintento con PIN de registros sin señal rechazados, sin "Ver tablero" para operarios, aviso de temperatura sospechosa y mensajes de error más claros.
  - Sin aplicar en Supabase ni desplegar: requiere OK de Ramiro.

## 2026-12-11 (mejora continua)
- **[Claude]** Segunda tanda de mejoras de uso diario (depende de la tanda "problemas de uso diario"):
  - Migración `supabase/migrations/20261220_mejoras_continuas.sql` (idempotente): tabla `record_corrections` (correcciones y anulaciones de recepciones y BPM, solo agregar, hora del servidor, valida que el registro sea de la misma planta), tipo de aviso `capas_vencidas`, `checkpoints.qr_anteriores`, tabla `colas_telefonos` y bucket privado `respaldos`. Probada dos veces seguidas en Postgres 16 local.
  - Corregir o anular recepciones y registros BPM con motivo y firma; el tablero, la carpeta, el CSV, el enlace del inspector, "Qué falta" y los documentos usan el valor vigente. Hash de documentos versión 4.
  - Aviso de CAPAs vencidas en el cron diario (al día siguiente del vencimiento y los lunes); WhatsApp con `WHATSAPP_PLANTILLA_CAPAS`.
  - "Reemplazar cartel" en Ajustes > Puntos: código nuevo, el viejo responde 410 con un mensaje claro.
  - Tarjeta de registros pendientes en los teléfonos (`POST /api/cola-estado`, guarda una huella del teléfono, no el id); reintento cada minuto y al volver a la pantalla.
  - Copia semanal automática (`RESPALDO_SEMANAL=true`), lista y descarga en Ajustes (`GET /api/respaldos`). La exportación pasa a `src/lib/exportar.ts`.
  - Sin aplicar en Supabase ni desplegar: requiere OK de Ramiro.

## 2026-12-11 (fin de la prueba y comentarios)
- **[Claude]** Decisión de Ramiro sobre el fin de la prueba y pedido de comentarios:
  - Migración `supabase/migrations/20261221_fin_prueba_y_comentarios.sql` (idempotente, probada dos veces en Postgres 16 local): `plan_eventos` acepta origen `aviso`; tabla `comentarios` (solo agregar, solo service role).
  - 7 días de gracia y después solo lectura (`src/lib/plan-acceso.ts` y `plan-acceso-servidor.ts`); bloqueo 402 en las APIs que cargan o cambian registros; franja ámbar y texto en Plan. `PRUEBA_SOLO_LECTURA=false` lo apaga.
  - Correo al DT y al dueño 7 días y 1 día antes del fin de la prueba (`src/lib/aviso-prueba.ts`, en el cron diario).
  - Comentarios desde el panel y la pantalla del operario (`POST /api/comentarios`), lista en `/comentarios` para `COMENTARIOS_ADMIN_EMAILS`, aviso a `COMENTARIOS_CORREO`.
  - Sin aplicar en Supabase ni desplegar: requiere OK de Ramiro.

## 2026-12-10 (activación en producción)
- **[Antigravity]** Activación en producción completada (pasos 0–5 de `handoff-antigravity-activacion.md`):
  - Aplicadas migraciones en Supabase (`wklfomnnmpgnqdbhfsul`): seguridad QR+PIN, tablas de carga por foto (apagada por defecto) y login del DT con aislamiento RLS por planta.
  - Desactivado el registro público en Supabase Auth; alta del DT (`Ramiro Ortega`) y de 2 operarios iniciales en `pastas-san-martin` (solo hash bcrypt en Postgres).
  - Configuradas variables de producción en Vercel (`SUPABASE_SERVICE_ROLE_KEY`, `QR_SIGNING_SECRET`, sin `CARGA_FOTO_HABILITADA` ni `ANTHROPIC_API_KEY`).
  - Conectado repo GitHub `ramagortega-spec/delta-calidad` (`main`) y desplegado a producción en https://delta-calidad.vercel.app (`dpl_AA1QY6c3CqHX4vnnmaYQg68XK5tk`, commit `5e57553`).
  - Verificado en producción: `/` y `/auditoria` redirigen (`307`) a `/login`, lectura anónima en Supabase bloqueada (`401`).

## 2026-12-10
- **[Antigravity]** Inicialización de la carpeta del proyecto (`AGENTS.md`, `README.md`, `CHANGELOG.md`) siguiendo las reglas de aislamiento de la bóveda.
- **[Antigravity]** Confirmado stack técnico del MVP en `AGENTS.md`: Next.js + TypeScript + Tailwind + Supabase + Vercel, con carga web móvil por QR por sector/equipo.
- **[Antigravity]** Construido MVP v0.1 completo conectado a Supabase (`wklfomnnmpgnqdbhfsul`): esquema Postgres + datos demo (`plants`, `checkpoints`, `temperature_logs`, `poes_logs`, `capas`), tablero semáforo (`/`), carga móvil por QR (`/c/[plantSlug]/[qrCode]`), generador de carteles QR imprimibles (`/qr`) y paquete de auditoría PDF (`/auditoria`).
- **[Antigravity]** Desplegado a producción en Vercel: https://delta-calidad.vercel.app (`dpl_2phy5CV3UGcBA3YGncsYtzReyMxK`).
- **[Claude]** Seguridad e integridad de la carga por QR (punto 1 del acuerdo de factibilidad, `R:\Proyectos\Discusiones\discussion-delta.md`):
  - Migración `supabase/migrations/20261210_seguridad_carga.sql`: tabla `operators` con PIN (bcrypt) y bloqueo tras 10 fallos en 15 min; se revoca toda escritura anónima en `temperature_logs`, `poes_logs` y `capas`; registros append-only (trigger impide UPDATE/DELETE) con hora del servidor; columnas `operator_id`, `amends_id` y `amendment_reason` para enmiendas; CAPAs con reporte original inmutable (solo cambia el seguimiento). Probada contra Postgres 16 local con tablas equivalentes.
  - Nuevo `POST /api/registros`: valida firma HMAC del QR y PIN en el servidor, recalcula fuera de rango con los datos del punto de control y escribe con service role.
  - `GET /api/qr-tokens` firma los carteles; `/qr` imprime URLs con `?t=`. Los carteles viejos dejan de funcionar: hay que reimprimir.
  - Formulario móvil pide PIN en lugar de nombre libre. Tablero cambia estado de CAPA vía `POST /api/capas/[id]/estado`.
  - Nuevas variables de servidor: `SUPABASE_SERVICE_ROLE_KEY`, `QR_SIGNING_SECRET`. Pendiente: lectura sigue pública hasta tener login de DT; UI de enmiendas.
  - Sin aplicar en Supabase ni desplegar: requiere OK de Ramiro.

## 2026-12-10 (carga por foto)
- **[Claude]** Primera función de IA: foto de planilla en papel → registros (temperaturas, POES y desvíos/CAPA).
  - Nueva pantalla `/c/[plantSlug]/[qrCode]/foto` (acceso desde la carga QR): PIN, foto, revisión fila por fila (confianza, avisos de la IA, fuera de rango en rojo con acción correctiva obligatoria) y confirmación con PIN.
  - `POST /api/planillas/extraer`: valida QR + PIN, límite 30 fotos/planta/hora, guarda la imagen en Storage privado (`planillas`) con su SHA-256 y transcribe con Claude (`claude-opus-5-5`, salida JSON con esquema, fallback automático ante rechazos). No escribe registros.
  - `POST /api/planillas/confirmar`: revalida todo en el servidor antes de escribir, toma la importación de forma atómica (sin doble confirmación) y guarda con `origin = 'foto'`, fecha/firma del papel y referencia a la foto. Mismas alertas/CAPAs que la carga manual.
  - La lógica de carga (QR + PIN, rango, CAPA automática) pasó a `src/lib/registros.ts` y la comparten `/api/registros` y la carga por foto.
  - Tablero y paquete de auditoría usan la fecha de la planilla para cargas por foto (marcadas "FOTO") y muestran la firma del papel.
  - Migración `supabase/migrations/20261211_carga_foto.sql`: tabla `photo_imports` (sin acceso anónimo, no se borra, foto y extracción inmutables, estados controlados), bucket privado, columnas de origen con checks. Probada contra Postgres 16 local.
  - Nueva variable de servidor: `ANTHROPIC_API_KEY`. Sin aplicar en Supabase ni desplegar: requiere OK de Ramiro.
- **[Claude]** Carga por foto apagada por defecto (decisión de Ramiro: carga diaria solo por QR + PIN; la foto queda para contingencia). Se activa con `CARGA_FOTO_HABILITADA=true`; sin eso el botón no aparece y `/api/planillas/*` responde 403. `ANTHROPIC_API_KEY` deja de ser necesaria para desplegar.
- **[Claude]** `/qr`: si un punto de control no tiene token firmado no se genera el QR ni el botón "Abrir formulario" (se muestra "QR sin firmar: no imprimir"), y se avisa si `/api/qr-tokens` responde sin tokens. Se publica junto con los fixes de Antigravity (`?t=` en "Abrir formulario" y aviso de error).
