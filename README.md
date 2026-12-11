# Delta

Sistema liviano de **calidad alimentaria sin papel + IA** (BPM, POES, control de temperaturas, desvíos/CAPAs y paquete PDF de auditoría) pensado para PyMEs alimentarias y Directores Técnicos (DTs).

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
2. `POST /api/planillas/extraer` valida QR + PIN, guarda la imagen en el bucket privado `planillas` y Claude (`claude-opus-5-5`) la transcribe a filas. No crea registros.
3. El operario compara con la foto, corrige, quita o agrega filas y confirma con su PIN (`POST /api/planillas/confirmar`).
4. Se guardan con `origin = 'foto'`, la fecha/hora y firma escritas en el papel (`paper_recorded_at`, `paper_operator_name`) y referencia a la foto (`photo_import_id`). `recorded_at` sigue siendo la hora del servidor. Fuera de rango y desvíos POES abren CAPA igual que la carga manual.

**Apagada por defecto** (decisión 2026-12-10: la carga diaria es solo QR + PIN; la foto queda para contingencia). Con la variable sin definir, el botón no aparece y las rutas `/api/planillas/*` responden 403.

Para activarla:
1. Aplicar `supabase/migrations/20261211_carga_foto.sql` (después de la de seguridad; se aplica igual aunque la función esté apagada, porque el login del DT depende de ella).
2. Configurar `CARGA_FOTO_HABILITADA=true` y `ANTHROPIC_API_KEY` en `.env.local` y en Vercel (solo servidor).
3. Límite: 30 fotos por planta por hora; imágenes de hasta 5 MB.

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
