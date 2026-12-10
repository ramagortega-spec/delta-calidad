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
