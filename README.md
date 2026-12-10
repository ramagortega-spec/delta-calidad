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
- `/` — Tablero del DT / Dueño con KPIs, semáforo diario por equipo/sector, historial y gestión de CAPAs.
- `/c/[plantSlug]/[qrCode]` — Vista mobile-first para operarios al escanear el QR (Temperaturas con alerta + CAPA automática, POES con checklist táctil, y reporte directo de CAPA).
- `/qr` — Generador de carteles QR imprimibles por equipo/sector.
- `/auditoria` — Paquete de Auditoría formal por rango de fechas, exportable a PDF en 1 clic.

## Correr localmente
```powershell
npm install
npm run dev
```
Abrir `http://localhost:3000`. Requiere `.env.local` con `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (ver `.env.example`).

## Nota de seguridad para pasar de Demo a Producción multi-cliente
En este MVP v0.1, RLS está habilitado con políticas abiertas para demo y carga QR sin login. Antes de incorporar múltiples clientes pagos, agregar Supabase Auth + tabla `plant_members` (aislamiento por `auth.uid()`) y tokens firmados por QR.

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

Para activarlo:
1. Aplicar `supabase/migrations/20261211_carga_foto.sql` (después de la de seguridad).
2. Configurar `ANTHROPIC_API_KEY` en `.env.local` y en Vercel (solo servidor).
3. Límite: 30 fotos por planta por hora; imágenes de hasta 5 MB.
