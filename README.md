# Grapalia (antes Delta)

**Ordená todo lo que el papel genera.** Grapalia es un sistema liviano de registros de calidad alimentaria (BPM, POES, control de temperaturas, recepciones, desvíos/CAPAs y carpeta de auditoría verificable) para PyMEs alimentarias y sus Directores Técnicos (DTs). Los procedimientos pueden seguir impresos en planta: Grapalia ordena los registros que se generan alrededor de ellos y le sirve sobre todo a calidad.

El nombre del producto pasó a ser **Grapalia** (decisión de Ramiro, 2026-12-12). La app ya muestra "Grapalia" en pantallas, títulos, correos y términos. El repositorio, las tablas, las variables de entorno, los nombres internos y el dominio de Vercel (`delta-calidad.vercel.app`) siguen diciendo "delta".

## Modelo comercial vigente (decidido el 2026-12-12)
- **Precio**: USD 45 por planta por mes, para todas las plantas, operarios ilimitados. En Argentina se cobra en pesos por Mercado Pago (ver "Cobro con Mercado Pago").
- **Sin costo de instalación**: la configuración a distancia está incluida en el abono.
- **Sin visitas a planta**: el DT configura su planta (puntos de control, operarios, carteles QR) y Ramiro lo acompaña por videollamada. El modelo apunta a ser lo más automatizado posible.
- **IA opcional**: la app funciona completa sin IA. La lectura de COAs y de planillas por foto con IA solo se activa si la planta carga su propia clave de API, y el uso lo paga la planta (ver "IA opcional con la clave de cada planta").

### Pendiente fuera del código
- `PRECIO_PLANTA_ARS` en Vercel tiene que pasar al equivalente en pesos de USD 45. Las suscripciones de Mercado Pago ya creadas mantienen su monto.
- `AVISOS_CORREO_REMITENTE`: si el remitente dice "Delta", cambiarlo (por ejemplo `Grapalia <avisos@dominio>`) cuando haya dominio propio.
- Plantillas de WhatsApp: el texto de abajo ya dice "Grapalia:" para cuando se creen en Meta. Los nombres por defecto siguen siendo `delta_desvio` y `delta_recordatorio`; si se crean con otro nombre, cargarlo en `WHATSAPP_PLANTILLA_DESVIO` y `WHATSAPP_PLANTILLA_RECORDATORIO`.
- Dominio propio con el nombre Grapalia (hoy la app vive en `delta-calidad.vercel.app`).

## Documentación de diseño y negocio
Toda la documentación de producto, modelo de negocio, alcance del MVP y guiones de validación vive en la bóveda de Obsidian:
- `R:\Bovedas\Segundo Cerebro\01-notas\proyectos\Delta\`

## Stack
- **Frontend / Fullstack:** Next.js 15 (App Router) + TypeScript + Tailwind CSS v4
- **Base de datos:** Supabase (Postgres + RLS)
- **Hosting:** Vercel

## Rutas del MVP v0.1
- `/login` — Ingreso del DT / dueño (email y contraseña, Supabase Auth).
- `/` — Tablero del DT / Dueño con KPIs, semáforo diario por equipo/sector, historial, enmiendas y gestión de CAPAs. Requiere login; un DT con varias plantas elige la planta en la barra superior.
- `/c/[plantSlug]/[qrCode]` — Vista mobile-first para operarios al escanear el QR (Temperaturas con alerta + CAPA automática, POES con checklist táctil, y reporte directo de CAPA).
- `/qr` — Generador de carteles QR imprimibles por equipo/sector (requiere login).
- `/auditoria` — Carpeta de inspección por rango de fechas, ordenada por requisito legal, exportable a PDF y a Excel (CSV). "Emitir carpeta verificable" le agrega un QR (requiere login; muestra enmiendas).
- `/informe` — Informe mensual del DT: cumplimiento, desvíos, recepciones, CAPAs y bitácora del DT. Se emite firmado con QR de verificación.
- `/pendientes` — Qué falta cargar en el período en curso (día, semana o mes) en todas las plantas del usuario.
- `/v/[id]` — Verificación pública de un documento emitido (la abre quien escanea el QR del PDF).

## Correr localmente
```powershell
npm install
npm run dev
```
Abrir `http://localhost:3000`. Requiere `.env.local` con `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (ver `.env.example`).


## Seguridad de la carga (desde 2026-12-10)
1. Aplicar `supabase/migrations/20261210_seguridad_carga.sql` en el SQL editor de Supabase.
2. Configurar en `.env.local` y en Vercel: `SUPABASE_SERVICE_ROLE_KEY` y `QR_SIGNING_SECRET` (32+ caracteres; `openssl rand -base64 48`).
3. Dar de alta operarios: `select public.create_operator('slug-de-planta', 'Nombre Apellido', '4821');` (PIN de 4 a 6 dígitos, único por planta).
4. Desplegar y reimprimir los carteles desde `/qr` (los QR viejos no tienen firma y se rechazan).

## Carga de planillas en papel por foto (IA)
Desde el QR de cada equipo/sector, "¿Tenés la planilla en papel?" abre `/c/[plantSlug]/[qrCode]/foto`:
1. El operario ingresa su PIN y saca una foto de la planilla (se comprime en el celular a máx. 2000 px).
2. `POST /api/planillas/extraer` valida QR + PIN, guarda la imagen en el bucket privado `planillas` y Claude (`claude-opus-5-5`, con la clave de API de la planta) la transcribe a filas. No crea registros.
3. El operario compara con la foto, corrige, quita o agrega filas y confirma con su PIN (`POST /api/planillas/confirmar`).
4. Se guardan con `origin = 'foto'`, la fecha/hora y firma escritas en el papel (`paper_recorded_at`, `paper_operator_name`) y referencia a la foto (`photo_import_id`). `recorded_at` sigue siendo la hora del servidor. Fuera de rango y desvíos POES abren CAPA igual que la carga manual.

**Apagada por defecto** (decisión 2026-12-10: la carga diaria es solo QR + PIN; la foto queda para contingencia). Cada planta la activa en Ajustes con su propia clave de IA (ver "IA opcional con la clave de cada planta"). Sin eso, el botón no aparece y `/api/planillas/extraer` responde 403.

- La migración `supabase/migrations/20261211_carga_foto.sql` se aplica igual aunque la función esté apagada, porque el login del DT depende de ella.
- Límite: 30 fotos por planta por hora; imágenes de hasta 5 MB.

## Planillas en papel archivadas por foto, sin IA (desde 2026-12-13)
Para la planta que sigue con planillas en papel. No transcribe nada: guarda la foto tal cual para que la carpeta tenga la copia digital.

- **Operario**: en el QR de cualquier punto (menos el de desvíos), "¿Completaste la planilla en papel?" abre `/c/[plantSlug]/[qrCode]/papel`. Elige qué días cubre la hoja (hoy, esta semana u otras fechas), saca la foto y firma con su PIN. Necesita señal (no entra en la cola sin conexión).
- **DT o dueño**: menú **Papel** (`/papel`). Muestra por punto qué días del mes tienen la hoja archivada, el listado con quién la subió, cuándo y su huella SHA-256, y permite subir una foto desde la computadora o anular una equivocada con motivo (no se borra).
- **Carpeta**: la carpeta de inspección (`/auditoria`) y el link del inspector (`/i/[token]`) suman la sección "7. Planillas en papel archivadas" con las fotos que cubren el período. En el link del inspector cada foto se abre con un link temporal de una hora.
- **Huella de los documentos**: versión 5. Entran los campos fijos de cada foto archivada hasta el momento de emitir. Anularla después no cambia la huella (como el estado de una CAPA). Los documentos emitidos antes se siguen verificando con su versión.
- API: `POST /api/papel` (multipart: `foto`, `desde`, `hasta`, `nota`; desde el QR con `plantSlug`, `qrCode`, `token`, `pin`, `dispositivo`; desde el panel con `plantId` y `checkpointId`), `GET /api/papel/[id]/foto`, `POST /api/papel/[id]/anular` (`{ motivo }`).
- Fotos JPG, PNG o WEBP de hasta 5 MB (el teléfono las achica antes), en el bucket privado `planillas` bajo `<planta>/papel/<AAAA-MM>/`. Cada foto cubre hasta 31 días y no puede incluir días futuros. Límite: 60 fotos por planta por hora.
- Migración: `supabase/migrations/20261224_planillas_papel.sql` (idempotente; requiere `20261217_fase_2.sql`). Sin la migración, la pantalla avisa que falta y la carpeta sale sin esa sección. Se exporta con el resto de los datos.

## Procedimientos (POE) con versión y QR de vigencia (desde 2026-12-13)
Los POE siguen impresos en planta. Delta guarda cada versión y dice cuál rige.

- **DT o dueño**: menú **POE** (`/poe`). "Nuevo POE" pide código (ej. `POES-01`, se guarda en mayúsculas), título, desde cuándo rige y el archivo (PDF o foto, hasta 10 MB). "Nueva versión" en un POE existente pide además qué cambió; la versión anterior deja de regir en el mismo momento. "Dar de baja" lo saca de la lista con un motivo. Nada se borra: el historial muestra cada versión con su archivo y su huella SHA-256.
- **Carátula** (`/poe/[id]/caratula`): hoja imprimible para abrochar adelante de la copia, con código, título, versión, desde cuándo rige, qué cambió y un QR.
- **QR de vigencia** (`/vp/[token]`, pública): dice "versión vigente" o "versión no vigente" y, en ese caso, qué versión rige. No muestra el contenido del procedimiento. El token no se adivina y no es el id.
- **Carpeta**: la carpeta de inspección suma la lista maestra (qué versión regía de cada POE al final del período) y los cambios del período. El link del inspector la muestra al momento de crearlo, con un link temporal de una hora a cada archivo.
- **Huella de los documentos**: versión 6. Entran los campos fijos de cada versión publicada hasta el momento de emitir; su reemplazo o baja posterior no cambia la huella. Los documentos emitidos antes se siguen verificando con su versión.
- API: `POST /api/poe` (multipart: `plantId`, `codigo`, `titulo`, `vigenteDesde`, `motivo`, `archivo`), `GET /api/poe/[id]/archivo`, `POST /api/poe/[id]/baja` (`{ motivo }`). La versión la numera la base con `publicar_poe`, que reemplaza la anterior en la misma transacción.
- Migración: `supabase/migrations/20261225_poe_versiones.sql` (idempotente): tabla `poe_documentos`, función `publicar_poe` (solo service role) y bucket privado `poe`. Sin la migración, la pantalla avisa que falta y la carpeta sale sin la lista. Se exporta con el resto de los datos.

## Login del DT y aislamiento por planta (desde 2026-12-11)
1. Aplicar `supabase/migrations/20261211_login_dt.sql` (después de `20261210_seguridad_carga.sql` y `20261211_carga_foto.sql`). A partir de ahí la clave pública no lee ningún dato: el tablero, los carteles y el PDF solo muestran las plantas del usuario logueado (RLS con `plant_members`).
2. En Supabase > Authentication > Sign In / Providers: dejar Email activo y **desactivar "Allow new users to sign up"** (los usuarios los crea el administrador).
3. Crear el usuario del DT en Authentication > Users > Add user > Create new user (email + contraseña, marcar *Auto Confirm User*).
4. Darle acceso a cada planta (o, una vez que el primer DT entra, desde **Ajustes > Usuarios del panel**): `select public.add_plant_member('slug-de-planta', 'dt@ejemplo.com', 'dt', 'Lic. Ana Gómez');` Roles: `dt` y `dueno` (cambian CAPAs y cargan enmiendas) o `lectura` (solo miran y exportan). Para quitar: `select public.remove_plant_member('slug-de-planta', 'dt@ejemplo.com');`
5. Desplegar. Los operarios siguen sin usuario: cargan con QR firmado + PIN.

### Enmiendas
Desde el tablero, en cada registro de temperatura o POES, "Enmendar" crea un registro nuevo que apunta al original, con motivo obligatorio y la firma del usuario. El original no se modifica. El tablero y el PDF muestran el valor vigente, el original, quién enmendó, cuándo y por qué.

## Fase A: recepción, agenda, informe del DT y documentos verificables (desde 2026-12-11)
1. Aplicar `supabase/migrations/20261212_fase_a.sql` (después de las tres anteriores). Es idempotente.
2. Desplegar.
3. Configurar puntos de control y operarios desde **Ajustes** (`/configuracion`). Por SQL sigue funcionando:
   - Frecuencia de un punto (meta por período en `daily_target`):
     `update public.checkpoints set frequency = 'semanal', daily_target = 1 where qr_code = 'POES-DEP';`
   - Punto de recepción (con rango de temperatura si recibe refrigerados; sin rango, la temperatura es opcional):
     `insert into public.checkpoints (plant_id, qr_code, name, control_type, min_temp, max_temp, daily_target, active) select id, 'REC-FRIO', 'Recepción de refrigerados', 'reception', 0, 7, 1, true from public.plants where slug = 'slug-de-planta';`
     (si `checklist_items` es obligatorio en tu esquema, agregá `'[]'`.)
   - Imprimir el cartel nuevo desde `/qr`.
4. Planta de demo (opcional, para mostrar a clientes): correr `supabase/seed/demo_planta.sql` una sola vez y seguir las instrucciones del encabezado (dar acceso con `add_plant_member` y crear un operario de demo con `create_operator`).

## COAs en la recepción (desde 2026-12-11)
1. Aplicar `supabase/migrations/20261213_coa.sql` en Supabase ANTES de desplegar (crea `material_specs`, columnas de COA en `reception_logs` y el bucket privado `coas`). Es idempotente.
2. Desplegar.
3. Cargar especificaciones en **COAs** (`/especificaciones`, roles `dt` o `dueno`): producto, proveedor (opcional), si exige COA y parámetros con mínimo y/o máximo (humedad, pH, recuentos, etc.).
4. En la recepción el operario elige el producto, adjunta el COA (foto o PDF, hasta 4 MB; las fotos se achican en el teléfono) y copia los valores. Si falta un COA obligatorio, un valor sale de especificación o el producto llega vencido, se abre un desvío. Sin lectura con IA.
5. Tablero, carpeta y CSV muestran el estado del COA y el enlace al archivo (link temporal de 2 minutos, solo para miembros de la planta). Cada archivo guarda su SHA-256.
6. Demo (opcional): `supabase/seed/demo_coa.sql` agrega especificaciones a `demo-pastas`.

Los documentos emitidos desde ahora usan el hash versión 2, que incluye el COA de cada recepción. Los emitidos antes se siguen verificando con la versión 1.

### Cómo funciona la verificación
Al emitir un informe o una carpeta, el servidor junta los registros del período que existían en ese instante, calcula un SHA-256 de su contenido (sin el estado de las CAPAs, que cambia) y lo guarda en `issued_documents`. El QR del PDF lleva a `/v/<id>`, que vuelve a juntar lo mismo con el mismo corte y compara. Como los registros son append-only con hora del servidor, el hash solo cambia si alguien altera la base por fuera de Delta.

## Avisos por correo y WhatsApp (desde 2026-12-11)
Delta avisa al DT, al dueño o al encargado cuando se abre un desvío (fuera de rango, POES no conforme, recepción con observaciones o reporte manual) y, una vez por día, qué falta cargar. Hay dos canales, cada uno con su interruptor y **apagados por defecto**: sin `AVISOS_CORREO_HABILITADOS=true` ni `AVISOS_WHATSAPP_HABILITADOS=true` no se encola ni se envía nada. Se puede encender solo el correo y sumar WhatsApp después, sin cambiar código.

- **Correo**: usa la API de [Resend](https://resend.com/docs/api-reference/emails/send-email) (llamada con `fetch`, sin dependencias nuevas). El plan gratis incluye 3.000 correos por mes y 100 por día (resend.com/pricing, consultado el 11/12/2026).
- **WhatsApp**: usa la WhatsApp Business Cloud API de Meta, sin intermediarios. Meta cobra cada plantilla entregada (en Argentina, unos USD 0,026 por mensaje de categoría utility, tarifa vigente desde el 1/10/2026).

### Correo: lo que hay que crear (una sola vez)
1. Una cuenta en resend.com (plan gratis).
2. Una clave de API en *API Keys*, con permiso *Sending access*.
3. El remitente. Con el remitente de prueba `onboarding@resend.dev` los correos **solo llegan al correo con el que se creó la cuenta de Resend**: sirve para probar, no para los clientes. Para mandar a cualquier destinatario hay que tener un dominio propio (por ejemplo `deltacalidad.com.ar`), agregarlo en *Domains* y cargar en su DNS los registros que muestra Resend (SPF y DKIM) hasta que figure como verificado. `delta-calidad.vercel.app` no sirve, porque su DNS es de Vercel.
4. Con el dominio verificado, el remitente queda, por ejemplo, `Delta <avisos@deltacalidad.com.ar>`.

### WhatsApp (para más adelante): lo que hay que crear en Meta
1. Una cuenta de Meta (Facebook o cuenta administrada) y el registro de desarrollador en developers.facebook.com.
2. Una app nueva con el caso de uso WhatsApp, dentro de un portafolio comercial (Business Manager) de Delta.
3. Un número propio para Delta que **no** esté usado en la app de WhatsApp (o borrar esa cuenta antes). Mientras tanto sirve el número de prueba que Meta crea en la app.
4. Un método de pago en la cuenta de WhatsApp de Meta.
5. Un usuario del sistema en el portafolio, con permisos `whatsapp_business_messaging` y `whatsapp_business_management` sobre la app, y un token permanente.
6. Verificar la empresa en el portafolio cuando haya clientes reales (sin verificar hay límites de números y mensajes).
7. Crear y esperar la aprobación de estas dos plantillas, categoría **Utility**, idioma **Español (ARG)** (`es_AR`):
   - `delta_desvio`
     > Grapalia: hay un desvío nuevo en {{1}}, de severidad {{2}}. Detalle: {{3}}. Podés verlo y gestionarlo en el tablero de Grapalia.

     Ejemplos para Meta: `Pastas La Demo`, `alta`, `Temperatura fuera de rango en Cámara 1 (9.2 °C)`.
   - `delta_recordatorio`
     > Grapalia: en {{1}} todavía falta cargar {{2}}. Los operarios pueden cargarlo desde el QR de cada punto de control.

     Ejemplos para Meta: `Pastas La Demo`, `Cámara 1 (1 registro) y POES Elaboración (1 registro)`.

### Activar
1. Aplicar `supabase/migrations/20261214_avisos.sql` (después de `20261213_coa.sql`). Es idempotente.
2. Configurar en Vercel (solo servidor, nunca con `NEXT_PUBLIC_`):
   - Siempre: `CRON_SECRET` (16+ caracteres; `openssl rand -base64 32`).
   - Correo: `AVISOS_CORREO_HABILITADOS=true`, `RESEND_API_KEY` y `AVISOS_CORREO_REMITENTE`. Opcionales: `AVISOS_CORREO_RESPONDER_A` (a dónde van las respuestas) y `AVISOS_URL_DELTA` (enlace del correo; si falta, se usa el dominio de producción que da Vercel).
   - WhatsApp: `AVISOS_WHATSAPP_HABILITADOS=true`, `WHATSAPP_ACCESS_TOKEN` y `WHATSAPP_PHONE_NUMBER_ID` (el id del número que muestra la app de Meta en *API Setup*, no el teléfono). Opcionales: `WHATSAPP_API_VERSION` (por defecto `v23.0`), `WHATSAPP_IDIOMA` (`es_AR`), `WHATSAPP_PLANTILLA_DESVIO`, `WHATSAPP_PLANTILLA_RECORDATORIO`.
3. Desplegar. `vercel.json` programa `/api/cron/avisos` todos los días a las 19:00 UTC (16:00 en Argentina): encola el recordatorio y reintenta los avisos que fallaron.
4. En **Ajustes > Avisos por correo y WhatsApp** cargar los destinatarios (correo, WhatsApp o los dos; el número va con 549 + área sin 0 + número sin 15) y tocar **Probar**.

### Cómo funciona
- Al abrirse un desvío, Delta responde al operario y recién después (`after()` de Next.js) encola en `avisos_enviados` un aviso por destinatario y por canal encendido, y lo envía. Si el envío falla, la carga no falla: el aviso queda en estado `error` y el cron lo reintenta (hasta 3 intentos en 24 h). Los correos llevan una clave de idempotencia para que un reintento no duplique un correo que Resend ya aceptó.
- Cada destinatario elige si recibe desvíos (y desde qué severidad) y el recordatorio. Un aviso por desvío, persona y canal (clave única); como máximo 20 avisos de desvío por hora por planta (los demás quedan `omitido`).
- Un canal apagado no encola nada: los números de WhatsApp se pueden cargar desde ya y empiezan a recibir cuando se encienda ese canal.
- El recordatorio incluye los puntos diarios con registros pendientes, los semanales de viernes a domingo y los mensuales en los últimos 5 días del mes. Si no falta nada, no se manda.
- El correo dice lo mismo que la plantilla de WhatsApp, con un enlace al tablero (desvío) o a Pendientes (recordatorio).
- Ajustes muestra los últimos 20 avisos con su canal y su estado.

## Fase 1 para las primeras plantas (desde 2026-12-11)
Migración: `supabase/migrations/20261216_fase_1.sql` (idempotente, va después de `20261214_avisos.sql`). Todo lo nuevo queda **apagado** hasta configurar sus variables.

### Registros BPM que faltaban
Seis tipos nuevos de punto de control, con formulario QR + PIN, tablero ("Otros BPM"), informe del DT, carpeta de inspección (sección 6, Res. GMC 80/96) y documentos verificables (versión de hash 3): control de plagas, control de agua (cloro libre), calibración de termómetros, capacitaciones (firma cada asistente con su PIN; los que no tienen PIN se anotan por nombre), limpieza por cambio de línea con alérgenos y carnets de manipulador (no se guarda el DNI). Los no conformes de plagas, agua, calibración y alérgenos abren CAPA. Se guardan en `bpm_logs`, sin cambios ni borrados posibles. Los valores sugeridos (por ejemplo, cloro libre mínimo 0,2 mg/L o tolerancia de calibración de 1 °C) son un punto de partida para revisar con el DT.

### Link temporal para el inspector
En **Carpeta > Link para el inspector**, el DT o el dueño crea un enlace de solo lectura a los registros de un período (7, 15, 30 o 90 días), que vence a las 24, 48 (por defecto), 72 horas o 7 días y se puede revocar. El enlace se muestra una sola vez; la base guarda solo su hash y cada vez que se abre. La página `/i/<token>` no muestra archivos adjuntos ni datos de los operarios más allá de su nombre.

### Prueba gratis sin SQL (`/registro`)
- Se enciende con `PRUEBA_GRATIS_HABILITADA=true`. `PRUEBA_DIAS` fija los días (30 por defecto, de 7 a 90).
- Crea el usuario (DT o dueño), la planta con los puntos de control típicos de su rubro (pastas, lácteos, panificados, carnes u otro, en `src/lib/plantillas.ts`) y entra al panel en Ajustes. Las temperaturas de las plantillas son sugerencias.
- Límites: 5 intentos por hora por IP y `ALTAS_MAX_DIA` altas por día en total (40 por defecto). IP y email se guardan solo como hash.
- `PRUEBA_PLANTA_DEMO` (opcional): slug de una planta de ejemplo (por ejemplo la de `supabase/seed/demo_planta.sql`) que los usuarios de prueba ven en solo lectura. Los usuarios de solo lectura ya no ven los emails de los demás.
- El usuario queda confirmado sin validar el email (todavía no hay dominio para mandar correos). Cuando haya dominio conviene pasar a confirmación por correo.
- Cuando vence la prueba no se bloquea nada: el panel muestra la franja "Tu prueba gratis terminó" con el enlace al plan.

### Cobro con Mercado Pago (`/plan`)
- Precio vigente: **USD 45 por planta por mes**, operarios ilimitados, sin costo de instalación (decisión de Ramiro, 2026-12-12; antes eran USD 30). Está en `PRECIO_USD` (`src/lib/mercadopago.ts`). Mercado Pago cobra en pesos, así que el monto mensual en ARS va en `PRECIO_PLANTA_ARS` y se actualiza a mano. Las suscripciones ya creadas mantienen su monto.
- El DT o el dueño toca **Pagar con Mercado Pago**: Delta crea una suscripción mensual (`POST /preapproval`, sin plan asociado, estado `pending`) y lo manda a pagar. El email tiene que ser el de su cuenta de Mercado Pago.
- `POST /api/mercadopago/webhook` recibe las notificaciones `subscription_preapproval`, verifica la firma (`x-signature`) con `MERCADOPAGO_WEBHOOK_SECRET` y lee el estado de la API. Cada cambio queda en `plan_eventos`. Al volver de Mercado Pago, `/plan` también consulta el estado.
- Lo que hay que crear (una sola vez):
  1. Una cuenta de Mercado Pago de vendedor para Delta.
  2. En *Tus integraciones*, una aplicación; copiar el *Access Token* de producción a `MERCADOPAGO_ACCESS_TOKEN` (para probar, usar primero las credenciales y usuarios de prueba).
  3. En la aplicación, *Webhooks*: URL `https://<dominio>/api/mercadopago/webhook`, evento *Planes y suscripciones*; copiar la clave secreta a `MERCADOPAGO_WEBHOOK_SECRET`.
  4. `PRECIO_PLANTA_ARS` con el monto mensual en pesos.

### Correo con dominio propio
El código de avisos por correo ya está (ver "Avisos por correo y WhatsApp"). Falta comprar el dominio, verificarlo en Resend (registros SPF y DKIM en el DNS), cargar `AVISOS_CORREO_REMITENTE` y encender `AVISOS_CORREO_HABILITADOS`.

## Fase 2: lo que hace difícil reemplazar a Delta (desde 2026-12-11)
Migración: `supabase/migrations/20261217_fase_2.sql` (idempotente, va después de `20261216_fase_1.sql`). Crea el bucket privado `evidencias` (5 MB; JPG, PNG o WEBP). No necesita variables nuevas.

### Trazabilidad y simulacro de retiro (`/trazabilidad`, menú "Lotes")
- El DT o el dueño carga cada **lote producido** (código, producto, elaboración, vencimiento) con sus **insumos**: se eligen de las recepciones aceptadas de los últimos 120 días o se cargan a mano (stock anterior a Delta). Después carga los **despachos** de ese lote (cliente, contacto, fecha, cantidad, remito).
- Nada se borra ni se edita: un error se corrige **anulando** con motivo (queda quién y cuándo) y cargando de nuevo. Un lote con despachos activos no se puede anular.
- **Simulacro de retiro**: se busca un lote de materia prima (con producto o proveedor opcionales) o un lote propio, y Delta muestra en el momento qué lotes lo usaron, a qué clientes se despacharon y un **borrador del aviso a la autoridad sanitaria** para revisar con el DT. "Registrar simulacro" guarda el resultado y el tiempo que llevó (desde la primera búsqueda), o lo marca como retiro real.

### Modo sin conexión para el operario
- La pantalla del QR registra un service worker (`public/sw.js`) que guarda una copia de los QR ya abiertos. Si no hay señal, la lectura queda **guardada en el teléfono** (cola en `localStorage`, hasta 50) y se sube sola al volver la señal o con "Subir ahora".
- Cada envío lleva un `envio_id` único: si llega dos veces se guarda una sola. Se guarda la hora del teléfono (`hora_telefono`) cuando llega más de un minuto tarde, y la carpeta lo marca "SIN SEÑAL". La hora oficial sigue siendo la del servidor. Lo que tiene más de 72 horas se rechaza.
- Límites: cada QR tiene que haberse abierto una vez con señal en ese teléfono; sin señal no se pueden cargar fotos (COA ni foto de POES); el PIN queda guardado en el teléfono hasta que se sube la cola.

### Fotos de evidencia
- **POES**: foto opcional al cargar la limpieza (se guarda con su SHA-256; la carpeta muestra el enlace).
- **Desvíos (CAPA)**: hasta 10 fotos por desvío, con nota, desde la tarjeta del desvío (por ejemplo, al cerrarlo). No se pueden borrar.
- Las fotos se ven por `GET /api/evidencia/[poes|capa]/[id]` (solo miembros, enlace firmado de 2 minutos). El hash de las fotos no entra todavía en el hash de los documentos verificables.

### Exportación completa (Ajustes > Exportar todos los datos)
`GET /api/exportar?plantId=` (DT o dueño) descarga un JSON con la planta, todas sus tablas y la lista de archivos (bucket, ruta y SHA-256). No incluye los hash de PIN ni de tokens.

## Fase 3: proveedores, sensores y lectura de COAs (desde 2026-12-11)
Migración: `supabase/migrations/20261218_fase_3.sql` (idempotente, va después de `20261217_fase_2.sql`). Todo queda apagado hasta activar su variable.

### Portal de proveedores (`/p/[token]`, `PORTAL_PROVEEDORES_HABILITADO=true`)
- En Especificaciones > Portal de proveedores, el DT o el dueño crea un **enlace por proveedor** (vence a los 30, 90, 180 o 365 días; se puede revocar). El enlace se muestra una sola vez.
- El proveedor, sin crear cuenta, sube el **COA de cada entrega** (foto o PDF, producto, lote, vencimiento, fecha de entrega y los valores que pide la especificación). Queda guardado con su SHA-256 y no se puede cambiar ni borrar. Hasta 30 por día por enlace.
- En la recepción, el operario ve "¿El proveedor ya mandó el COA?": al elegirlo se completan proveedor, producto, lote, vencimiento y valores, y no hace falta sacarle foto (funciona también sin señal). Cada COA del proveedor se usa en una sola recepción, y sigue disponible 45 días.
- El panel lista los COAs recibidos de los últimos 60 días, con el certificado (`GET /api/coa-previo/[id]`, solo miembros) y si ya se usó en una recepción.

### Sensores de temperatura (`SENSORES_HABILITADOS=true`)
- En Ajustes > Sensores de temperatura se conecta un equipo a un punto de control de temperatura. Se genera una clave que se muestra una sola vez y se carga en el equipo.
- El equipo manda `POST /api/sensores/lecturas` con `Authorization: Bearer <clave>` y `{"temperatura": 3.8}`, o `{"lecturas": [{"id": "<uuid>", "temperatura": 3.8, "medidoEn": "<ISO>"}]}` para mandar varias (hasta 100 por envío y 500 por hora). Con `id` no se duplican; con `medidoEn` atrasado se guarda la hora del equipo aparte, como en el modo sin conexión.
- Las lecturas entran como registros de temperatura con origen "sensor" (la carpeta las marca SENSOR). Si una sale de rango, se abre un desvío y se avisa; mientras siga abierto uno del mismo punto en las últimas 12 horas, no se abre otro.

### Lectura de COAs con IA (por planta, con su propia clave)
- Botón "Leer los valores con IA" en la recepción y "Completar los valores con IA" en el portal del proveedor. Propone lote, vencimiento y los valores de la especificación; quien carga los revisa contra el certificado antes de guardar. `POST /api/coa/leer` no guarda el archivo.
- Límite: 30 lecturas por hora por planta (tabla `coa_lecturas_ia`, que cuenta cada intento).

### IA opcional con la clave de cada planta (desde 2026-12-12)
Decisión de Ramiro: la IA no puede ser un gasto de Delta. Por eso no hay clave de IA global ni variable de respaldo.
- En **Ajustes > IA de la planta** (solo DT o dueño) se carga una clave de API de Anthropic de la planta y se eligen las funciones: leer COAs y cargar planillas por foto. Las dos empiezan apagadas. Anthropic le cobra el uso a la cuenta de la planta.
- Al guardar, Delta comprueba la clave con Anthropic (lista de modelos, sin gastar tokens), la cifra con AES-256-GCM (llave derivada de `IA_CLAVES_SECRETO`, atada al id de la planta) y la guarda en `plant_ia`. Al navegador solo vuelven los últimos 4 caracteres. Los logs nunca muestran la clave.
- Sin clave o con la función apagada, el botón de IA no aparece y las rutas responden 403 con un aviso en español. Si la clave deja de servir o la cuenta se queda sin saldo, quien carga ve un aviso claro y sigue a mano.
- Migración: `supabase/migrations/20261222_ia_clave_propia.sql` (idempotente). RLS: solo el DT o el dueño leen la fila, y nunca la columna cifrada; escribe solo el servidor. Sin la migración, la IA queda apagada en todas las plantas.
- Variable: `IA_CLAVES_SECRETO` (32+ caracteres, solo servidor). Si se cambia, las claves guardadas dejan de leerse y cada planta tiene que cargarla de nuevo. Ya no se usan `ANTHROPIC_API_KEY`, `COA_IA_HABILITADA` ni `CARGA_FOTO_HABILITADA`.

### Avisos por WhatsApp
Ya estaban programados (ver "Avisos por correo y WhatsApp"); siguen apagados hasta crear la cuenta en Meta y activar `AVISOS_WHATSAPP_HABILITADOS`.

## Problemas de uso diario resueltos (desde 2026-12-11)
Migración: `supabase/migrations/20261219_pin_por_telefono.sql` (idempotente, va después de `20261218_fase_3.sql`). Sin variables nuevas. El código funciona sin la migración: usa el bloqueo anterior y "Cambiar PIN" avisa que falta aplicarla.

- **Bloqueo de PIN por teléfono**: 5 PIN equivocados en 15 minutos bloquean solo ese teléfono por 15 minutos; la planta entera se bloquea recién con 20 en 15 minutos. Antes, 10 errores de cualquiera frenaban la carga de todos. El navegador genera un id al azar por teléfono; la base guarda solo una huella (SHA-256 recortado del id y la IP), nunca la IP. El mensaje dice qué quedó bloqueado y qué hacer.
- **Cambiar PIN** (Ajustes > Operarios): si un operario olvida o comparte su PIN, el DT o el dueño le asigna uno nuevo. Sigue siendo el mismo operario, con su historial; queda la fecha y quién lo cambió (`operators.pin_changed_at`, `pin_changed_by`).
- **Registros sin señal rechazados**: si al subir un registro guardado sin señal el servidor lo rechaza (por ejemplo, PIN equivocado), el operario ingresa su PIN y lo sube de nuevo, con la misma hora del teléfono, sin volver a cargarlo. Lo que pasó más de 72 horas en el teléfono sigue sin poder subirse.
- **Pantalla del operario**: la pantalla de "Registro guardado" ya no ofrece "Ver tablero" a quien no tiene usuario; aviso de valor sospechoso cuando una temperatura está a más de 10 °C del rango (por ejemplo, 45 en vez de 4,5); mensajes claros para PIN incorrecto, bloqueo y cartel de un punto dado de baja.

## Mejora continua (desde 2026-12-11)
Migración: `supabase/migrations/20261220_mejoras_continuas.sql` (idempotente, va después de `20261219_pin_por_telefono.sql`). Sin la migración todo sigue andando: lo nuevo no aparece o avisa que falta aplicarla.

- **Corregir o anular recepciones y registros BPM**: botón "Corregir" en el tablero (DT o dueño). Se corrigen los datos (lote, vencimiento, cantidad, temperatura, decisión) o se anula el registro cargado por error, siempre con motivo y firma. El original no se toca: la corrección queda aparte (tabla `record_corrections`, solo agregar) y la carpeta, el CSV, el enlace del inspector y los documentos emitidos muestran el valor vigente con quién lo cambió, cuándo y por qué. Lo anulado no cuenta en el informe ni en "Qué falta". Los documentos nuevos usan la versión 4 del hash (incluye las correcciones); los emitidos antes se siguen verificando con su versión.
- **Aviso de CAPAs vencidas**: el cron diario avisa el día siguiente al vencimiento y después cada lunes. Quien recibe el recordatorio diario ve todas las vencidas; quien recibe desvíos, solo las que tiene a su nombre. Por WhatsApp necesita una plantilla aprobada en Meta y `WHATSAPP_PLANTILLA_CAPAS` (dos parámetros: planta y lista); sin ella sale solo por correo.
- **Reemplazar un cartel QR** (Ajustes > Puntos de control): para un cartel perdido o robado. El punto recibe un código nuevo y el cartel viejo deja de servir; quien lo escanea ve que el cartel fue reemplazado. El historial del punto no cambia. Los registros sin señal hechos con el cartel viejo quedan rechazados en ese teléfono.
- **Registros pendientes en los teléfonos**: cada teléfono avisa cuántos registros tiene guardados sin señal (o rechazados) y desde cuándo. El tablero los muestra por teléfono y se pone en ámbar si hay rechazados o algo con más de 48 horas (a las 72 ya no se acepta). Un teléfono sin señal no puede avisar: la tarjeta dice cuándo informó por última vez. Los teléfonos reintentan subir cada minuto y al volver a la pantalla.
- **Copia semanal automática** (`RESPALDO_SEMANAL=true`): los domingos el cron guarda la exportación completa de cada planta en el bucket privado `respaldos` y deja las últimas 12. Se descargan desde Ajustes, debajo de "Exportar todo". El plan gratis de Supabase no hace respaldos propios: ver "Plan gratis de Supabase" para guardar la copia también afuera.

## Fin de la prueba gratis y comentarios (desde 2026-12-11)
Migración: `supabase/migrations/20261221_fin_prueba_y_comentarios.sql` (idempotente, va después de `20261220_mejoras_continuas.sql`).

- **Fin de la prueba** (decisión de Ramiro, 2026-12-11): al terminar la prueba hay **7 días de gracia** en los que se sigue cargando, con una franja ámbar en el panel. Después, si la planta no contrató, queda en **solo lectura**: se ve todo, se exporta, se emiten documentos y se crean enlaces para el inspector, pero no se cargan ni cambian registros (QR, foto de planilla, sensores, portal de proveedores, CAPAs, enmiendas, correcciones, bitácora, lotes). La pantalla del operario muestra "Esta planta no puede cargar registros por ahora". Al contratar, vuelve a cargar enseguida. Rige solo para plantas con `prueba_hasta` y sin el plan activo; las plantas dadas de alta a mano no cambian. Interruptor de emergencia: `PRUEBA_SOLO_LECTURA=false`.
- **Aviso por correo** al DT y al dueño 7 días y 1 día antes de que termine la prueba (cron diario, solo con el correo encendido). Cada aviso queda en `plan_eventos` con origen `aviso`, para no repetirlo.
- **Comentarios**: botón de mensaje en la barra del panel y "¿Algo no anda o tenés una idea?" al pie de la pantalla del operario. Se elige el tipo (algo no anda, idea, otro) y se escribe. Se guardan en la tabla `comentarios` (solo agregar, sin acceso de los usuarios) y se leen en `/comentarios`, solo con un correo de `COMENTARIOS_ADMIN_EMAILS`. Si el correo está encendido, cada comentario llega a `COMENTARIOS_CORREO` (o a `CONTACTO_EMAIL`). Límite: 10 por hora por usuario y 20 por hora por planta desde el QR.

## Plan gratis de Supabase (desde 2026-12-11)
Delta arranca sin cobrar, así que se queda en el plan gratis de Supabase (500 MB de base, 1 GB de archivos, sin respaldos, se pausa tras una semana con poca actividad). Sin migraciones.

- **Fotos livianas**: el teléfono achica cada foto antes de subirla. Evidencias (POES y CAPAs): hasta 1280 px, buscando unos 100 KB. COAs y planillas por foto: hasta 1600 px, buscando unos 150 KB para que se lea la letra chica. Nunca baja de 960 px (evidencia) o 1200 px (documento) ni de calidad JPEG 0,5; si no llega al peso, sube la versión más liviana que probó. Los PDF pasan tal cual. Antes eran unos 400 a 800 KB por foto. Interruptor: `NEXT_PUBLIC_FOTOS_LIVIANAS=false` vuelve a lo anterior (pide redeploy). Las fotos ya subidas no cambian. Sin señal, un registro con foto sigue sin poder guardarse en el teléfono.
- **Base siempre activa**: el cron diario hace una consulta liviana a la base antes de todo lo demás (`baseActiva` en la respuesta). Necesita `CRON_SECRET` en Vercel; sin él el cron no corre. Supabase avisa por correo una semana antes de pausar.
- **Copia semanal fuera de Supabase**: con `RESPALDO_SEMANAL=true`, `RESPALDO_GITHUB_REPO` (`usuario/repositorio`, privado) y `RESPALDO_GITHUB_TOKEN` (token fine-grained solo para ese repositorio, permiso Contents: Read and write), la copia de cada domingo se sube también a GitHub como `<planta>/<AAAA-MM-DD>.json.gz`. Se intenta aunque falle el bucket de Supabase. Guarda los registros y la lista de archivos con su SHA-256, no las fotos ni los PDF. Sin las dos variables, no hace nada.
