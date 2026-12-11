-- =====================================================================
-- Delta · Planta de demo con 60 días de historia ("Pastas La Demo")
-- Para mostrar en demos: tendencias, desvíos con CAPA cerrada, recepciones rechazadas,
-- bitácora del DT y controles que faltan hoy.
--
-- Requisitos: migraciones 20261210, 20261211 (x2) y 20261212_fase_a aplicadas.
-- Uso: pegar TODO en Supabase > SQL Editor y tocar Run, UNA sola vez.
-- Después:
--   1. Darte acceso: select public.add_plant_member('demo-pastas', 'tu@email.com', 'dt', 'Tu Nombre');
--   2. Crear un operario para cargar en vivo durante la demo (el PIN lo elegís vos):
--      select public.create_operator('demo-pastas', 'Operario Demo', '<PIN>');
--   3. Imprimir los QR desde /qr con la planta demo elegida.
--
-- IMPORTANTE: es una planta ficticia. Para escribir fechas pasadas, este script apaga por un
-- momento los triggers que fijan la hora del servidor, SOLO mientras inserta los datos de la
-- planta demo, y los vuelve a prender antes de terminar (todo en una transacción: si algo
-- falla, no queda nada a medias). No usar este método con plantas reales.
-- Los operarios históricos de la demo no tienen PIN utilizable.
-- =====================================================================

begin;
set local search_path = public, extensions;

do $$
begin
  if to_regclass('public.reception_logs') is null or to_regclass('public.dt_activities') is null then
    raise exception 'Falta aplicar la migración 20261212_fase_a.sql';
  end if;
  if exists (select 1 from public.plants where slug = 'demo-pastas') then
    raise exception 'La planta demo-pastas ya existe: este script se corre una sola vez';
  end if;
end $$;

-- Alta de punto de control que funciona si checklist_items es jsonb, json o text[].
create function pg_temp.demo_cp(
  p_plant uuid, p_qr text, p_name text, p_type text, p_min numeric, p_max numeric,
  p_items text[], p_target int, p_freq text)
returns uuid language plpgsql as $$
declare v_type text; v_id uuid;
begin
  select data_type into v_type from information_schema.columns
   where table_schema = 'public' and table_name = 'checkpoints' and column_name = 'checklist_items';
  if v_type = 'jsonb' then
    insert into public.checkpoints (plant_id, qr_code, name, control_type, min_temp, max_temp, checklist_items, daily_target, frequency, active)
    values (p_plant, p_qr, p_name, p_type, p_min, p_max, to_jsonb(p_items), p_target, p_freq, true) returning id into v_id;
  elsif v_type = 'json' then
    insert into public.checkpoints (plant_id, qr_code, name, control_type, min_temp, max_temp, checklist_items, daily_target, frequency, active)
    values (p_plant, p_qr, p_name, p_type, p_min, p_max, array_to_json(p_items), p_target, p_freq, true) returning id into v_id;
  else
    insert into public.checkpoints (plant_id, qr_code, name, control_type, min_temp, max_temp, checklist_items, daily_target, frequency, active)
    values (p_plant, p_qr, p_name, p_type, p_min, p_max, p_items, p_target, p_freq, true) returning id into v_id;
  end if;
  return v_id;
end $$;

alter table public.temperature_logs disable trigger temperature_logs_server_time;
alter table public.poes_logs disable trigger poes_logs_server_time;
alter table public.reception_logs disable trigger reception_logs_server_time;
alter table public.dt_activities disable trigger dt_activities_server_time;
alter table public.capas disable trigger capas_guard_trg;

do $$
declare
  v_plant uuid;
  cam1 uuid; cam2 uuid; frz uuid; poes_elab uuid; poes_env uuid; poes_dep uuid;
  rec_frio uuid; rec_secos uuid; capa_cp uuid;
  op uuid[] := array[]::uuid[];
  opn text[] := array['Alberto Ruiz', 'Juan Pérez', 'Marta Sosa'];
  dt text := 'Lic. Ana Gómez (demo)';
  items_elab text[] := array['Pisos y zócalos limpios', 'Mesadas y equipos sanitizados',
    'Amasadora y laminadora sin restos de masa', 'Utensilios lavados y guardados', 'Lavamanos con jabón y papel'];
  items_env text[] := array['Mesas de envasado sanitizadas', 'Selladora limpia', 'Film y bandejas protegidos', 'Cestos vaciados'];
  items_dep text[] := array['Estanterías limpias y separadas de la pared', 'Sin bolsas rotas ni derrames', 'Cebaderas en su lugar'];
  hoy date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
  d int; dia date; t timestamptz; temp numeric; i int; o int; new_id uuid;
begin
  perform setseed(0.42);

  insert into public.plants (slug, name, industry, location, technical_director, rne)
  values ('demo-pastas', 'Pastas La Demo', 'Fábrica de pastas frescas', 'Quilmes, Buenos Aires', dt, 'RNE 02-000000 (demo)')
  returning id into v_plant;

  -- Operarios históricos: PIN aleatorio no numérico, nadie puede usarlo para cargar.
  for i in 1..3 loop
    insert into public.operators (plant_id, name, pin_hash)
    values (v_plant, opn[i], crypt(gen_random_uuid()::text, gen_salt('bf')))
    returning id into new_id;
    op := op || new_id;
  end loop;

  cam1 := pg_temp.demo_cp(v_plant, 'CAM-PT', 'Cámara de producto terminado', 'temperature', 0, 4, array[]::text[], 2, 'diaria');
  cam2 := pg_temp.demo_cp(v_plant, 'CAM-MP', 'Cámara de materias primas', 'temperature', 0, 5, array[]::text[], 2, 'diaria');
  frz := pg_temp.demo_cp(v_plant, 'FRZ-1', 'Freezer de rellenos', 'temperature', -25, -18, array[]::text[], 1, 'diaria');
  poes_elab := pg_temp.demo_cp(v_plant, 'POES-ELAB', 'Sala de elaboración', 'poes', null, null, items_elab, 2, 'diaria');
  poes_env := pg_temp.demo_cp(v_plant, 'POES-ENV', 'Sala de envasado', 'poes', null, null, items_env, 1, 'diaria');
  poes_dep := pg_temp.demo_cp(v_plant, 'POES-DEP', 'Depósito de secos', 'poes', null, null, items_dep, 1, 'semanal');
  rec_frio := pg_temp.demo_cp(v_plant, 'REC-FRIO', 'Recepción de refrigerados', 'reception', 0, 7, array[]::text[], 1, 'diaria');
  rec_secos := pg_temp.demo_cp(v_plant, 'REC-SECOS', 'Recepción de secos', 'reception', null, null, array[]::text[], 1, 'diaria');
  capa_cp := pg_temp.demo_cp(v_plant, 'DESVIOS', 'Reporte de desvíos', 'capa', null, null, array[]::text[], 0, 'diaria');

  for d in reverse 60..0 loop
    dia := hoy - d;

    -- Temperaturas: cámaras 2 por día, freezer 1 por día. Falta alguno de vez en cuando.
    for i in 1..2 loop
      -- Cámara de producto terminado
      t := ((dia + make_interval(hours => case when i = 1 then 8 else 16 end, mins => (random() * 40)::int))
            at time zone 'America/Argentina/Buenos_Aires');
      if t < now() and (d = 0 or random() > 0.04) then
        o := 1 + (random() * 2)::int;
        if d = 37 and i = 2 then
          insert into public.temperature_logs (plant_id, checkpoint_id, recorded_temp, min_allowed, max_allowed, is_out_of_range,
            operator_id, operator_name, notes, corrective_action, recorded_at)
          values (v_plant, cam1, 6.8, 0, 4, true, op[o], opn[o], 'Puerta quedó entreabierta tras la descarga',
            'Se cerró la puerta y se controló a los 30 min: 3,1 °C', t);
          insert into public.capas (plant_id, checkpoint_id, source, severity, title, description, root_cause, corrective_action,
            responsible, status, reported_by, reported_by_operator_id, due_date, closed_at, created_at)
          values (v_plant, cam1, 'temperature_alert', 'alta', 'Temperatura fuera de rango en Cámara de producto terminado (6.8 °C)',
            'Lectura registrada: 6.8 °C (rango permitido: 0 a 4 °C). Puerta quedó entreabierta tras la descarga.',
            'Cierre automático de la puerta trabado', 'Se reparó el resorte del cierre y se reforzó la instrucción de descarga',
            dt, 'cerrada', opn[o], op[o], dia + 3, t + interval '26 hours', t);
        else
          insert into public.temperature_logs (plant_id, checkpoint_id, recorded_temp, min_allowed, max_allowed, is_out_of_range,
            operator_id, operator_name, recorded_at)
          values (v_plant, cam1, round((1.6 + random() * 1.8)::numeric, 1), 0, 4, false, op[o], opn[o], t);
        end if;
      end if;

      -- Cámara de materias primas
      t := ((dia + make_interval(hours => case when i = 1 then 8 else 16 end, mins => 5 + (random() * 40)::int))
            at time zone 'America/Argentina/Buenos_Aires');
      if t < now() and (d = 0 or random() > 0.05) then
        o := 1 + (random() * 2)::int;
        if d = 12 and i = 1 then
          insert into public.temperature_logs (plant_id, checkpoint_id, recorded_temp, min_allowed, max_allowed, is_out_of_range,
            operator_id, operator_name, notes, corrective_action, recorded_at)
          values (v_plant, cam2, 7.2, 0, 5, true, op[o], opn[o], 'Corte de luz de madrugada',
            'Se trasladó la ricota a la cámara de producto terminado y se avisó al DT', t);
          insert into public.capas (plant_id, checkpoint_id, source, severity, title, description, root_cause, corrective_action,
            responsible, status, reported_by, reported_by_operator_id, due_date, closed_at, created_at)
          values (v_plant, cam2, 'temperature_alert', 'alta', 'Temperatura fuera de rango en Cámara de materias primas (7.2 °C)',
            'Lectura registrada: 7.2 °C (rango permitido: 0 a 5 °C). Corte de luz de madrugada.',
            'Corte de suministro eléctrico sin aviso', 'Producto evaluado por el DT y liberado; se cotiza grupo electrógeno',
            dt, 'cerrada', opn[o], op[o], dia + 2, t + interval '30 hours', t);
        else
          insert into public.temperature_logs (plant_id, checkpoint_id, recorded_temp, min_allowed, max_allowed, is_out_of_range,
            operator_id, operator_name, recorded_at)
          values (v_plant, cam2, round((2.0 + random() * 2.2)::numeric, 1), 0, 5, false, op[o], opn[o], t);
        end if;
      end if;
    end loop;

    -- Freezer
    t := ((dia + make_interval(hours => 9, mins => (random() * 50)::int)) at time zone 'America/Argentina/Buenos_Aires');
    if t < now() and (d = 0 or random() > 0.04) then
      o := 1 + (random() * 2)::int;
      insert into public.temperature_logs (plant_id, checkpoint_id, recorded_temp, min_allowed, max_allowed, is_out_of_range,
        operator_id, operator_name, recorded_at)
      values (v_plant, frz, round((-22 + random() * 3)::numeric, 1), -25, -18, false, op[o], opn[o], t);
    end if;

    -- POES sala de elaboración: pre y post operacional
    for i in 1..2 loop
      t := ((dia + make_interval(hours => case when i = 1 then 7 else 17 end, mins => 20 + (random() * 30)::int))
            at time zone 'America/Argentina/Buenos_Aires');
      if t < now() and (d = 0 or random() > 0.03) then
        o := 1 + (random() * 2)::int;
        insert into public.poes_logs (plant_id, checkpoint_id, shift, items_checked, all_passed, sanitizer_used,
          operator_id, operator_name, notes, recorded_at)
        select v_plant, poes_elab, case when i = 1 then 'Pre-operacional' else 'Post-operacional' end,
               jsonb_agg(jsonb_build_object('item', it, 'ok', not ((d = 44 and i = 1 and n = 3) or (d = 3 and i = 2 and n = 2))) order by n),
               not ((d = 44 and i = 1) or (d = 3 and i = 2)),
               'Amonio cuaternario 200 ppm', op[o], opn[o],
               case when d = 44 and i = 1 then 'Restos de masa en rodillos de la laminadora'
                    when d = 3 and i = 2 then 'Mesada 2 con residuos después del sanitizado' end,
               t
          from unnest(items_elab) with ordinality as x(it, n);
        if d = 44 and i = 1 then
          insert into public.capas (plant_id, checkpoint_id, source, severity, title, description, root_cause, corrective_action,
            responsible, status, reported_by, reported_by_operator_id, due_date, closed_at, created_at)
          values (v_plant, poes_elab, 'poes_alert', 'media', 'Desvío POES en Sala de elaboración (Pre-operacional)',
            'Ítems no conformes: Amasadora y laminadora sin restos de masa. Restos de masa en rodillos de la laminadora.',
            'El turno noche no desarmaba los rodillos para limpiar', 'Re-limpieza; se agregó el desarme de rodillos al instructivo y se capacitó al turno',
            dt, 'cerrada', opn[o], op[o], dia + 5, t + interval '3 days', t);
        elsif d = 3 and i = 2 then
          insert into public.capas (plant_id, checkpoint_id, source, severity, title, description, corrective_action,
            responsible, status, reported_by, reported_by_operator_id, due_date, created_at)
          values (v_plant, poes_elab, 'poes_alert', 'media', 'Desvío POES en Sala de elaboración (Post-operacional)',
            'Ítems no conformes: Mesadas y equipos sanitizados. Mesada 2 con residuos después del sanitizado.',
            'Re-limpieza y verificación inmediata', dt, 'en_curso', opn[o], op[o], dia + 7, t);
        end if;
      end if;
    end loop;

    -- POES sala de envasado
    t := ((dia + make_interval(hours => 15, mins => (random() * 40)::int)) at time zone 'America/Argentina/Buenos_Aires');
    if t < now() and (d = 0 or random() > 0.05) then
      o := 1 + (random() * 2)::int;
      insert into public.poes_logs (plant_id, checkpoint_id, shift, items_checked, all_passed, sanitizer_used,
        operator_id, operator_name, recorded_at)
      select v_plant, poes_env, 'Operacional',
             jsonb_agg(jsonb_build_object('item', it, 'ok', not (d = 19 and n = 2)) order by n),
             d <> 19, 'Alcohol 70%', op[o], opn[o], t
        from unnest(items_env) with ordinality as x(it, n);
      if d = 19 then
        insert into public.capas (plant_id, checkpoint_id, source, severity, title, description, root_cause, corrective_action,
          responsible, status, reported_by, reported_by_operator_id, due_date, closed_at, created_at)
        values (v_plant, poes_env, 'poes_alert', 'media', 'Desvío POES en Sala de envasado (Operacional)',
          'Ítems no conformes: Selladora limpia.', 'Falta de cepillo específico para la mordaza',
          'Se compró cepillo y se sumó al kit de limpieza del sector', dt, 'cerrada', opn[o], op[o], dia + 4, t + interval '2 days', t);
      end if;
    end if;

    -- POES depósito de secos: semanal (lunes)
    if extract(isodow from dia) = 1 then
      t := ((dia + make_interval(hours => 10, mins => (random() * 30)::int)) at time zone 'America/Argentina/Buenos_Aires');
      if t < now() then
        o := 1 + (random() * 2)::int;
        insert into public.poes_logs (plant_id, checkpoint_id, shift, items_checked, all_passed, sanitizer_used,
          operator_id, operator_name, recorded_at)
        select v_plant, poes_dep, 'Semanal', jsonb_agg(jsonb_build_object('item', it, 'ok', true) order by n), true, null, op[o], opn[o], t
          from unnest(items_dep) with ordinality as x(it, n);
      end if;
    end if;

    -- Recepción de secos: cada 3 días
    if d % 3 = 0 then
      t := ((dia + make_interval(hours => 11, mins => (random() * 40)::int)) at time zone 'America/Argentina/Buenos_Aires');
      if t < now() then
        o := 1 + (random() * 2)::int;
        insert into public.reception_logs (plant_id, checkpoint_id, operator_id, operator_name, supplier, product, lot, expiry_date,
          quantity, transport_ok, packaging_ok, label_ok, accepted, recorded_at)
        values (v_plant, rec_secos, op[o], opn[o],
          case when d % 2 = 0 then 'Molino Centenario' else 'Molinos del Plata' end,
          case when d % 2 = 0 then 'Harina 000 x 25 kg' else 'Sémola de trigo candeal x 25 kg' end,
          'L' || to_char(dia - 20, 'YYMMDD'), dia + 180, (20 + (random() * 20)::int) || ' bolsas',
          true, true, true, true, t);
      end if;
    end if;

    -- Recepción de refrigerados: cada 4 días
    if d % 4 = 1 then
      t := ((dia + make_interval(hours => 7, mins => 30 + (random() * 20)::int)) at time zone 'America/Argentina/Buenos_Aires');
      if t < now() then
        o := 1 + (random() * 2)::int;
        if d = 9 then
          insert into public.reception_logs (plant_id, checkpoint_id, operator_id, operator_name, supplier, product, lot, expiry_date,
            quantity, recorded_temp, min_allowed, max_allowed, temp_out_of_range, transport_ok, packaging_ok, label_ok, accepted,
            rejection_reason, recorded_at)
          values (v_plant, rec_frio, op[o], opn[o], 'Lácteos del Sur', 'Ricota entera x 5 kg', 'R' || to_char(dia, 'YYMMDD'), dia + 12,
            '12 baldes', 11.4, 0, 7, true, false, true, true, false, 'Llegó a 11,4 °C en camión sin equipo de frío', t);
          insert into public.capas (plant_id, checkpoint_id, source, severity, title, description, root_cause, corrective_action,
            responsible, status, reported_by, reported_by_operator_id, due_date, closed_at, created_at)
          values (v_plant, rec_frio, 'reception_alert', 'alta', 'Recepción rechazada: Ricota entera x 5 kg (Lácteos del Sur)',
            'Lote R' || to_char(dia, 'YYMMDD') || '. No conforme: transporte, temperatura 11.4 °C (rango 0 a 7 °C). Motivo del rechazo: llegó en camión sin equipo de frío.',
            'El proveedor cambió de transportista', 'Mercadería devuelta; se pidió al proveedor constancia de habilitación del nuevo transporte',
            dt, 'cerrada', opn[o], op[o], dia + 5, t + interval '4 days', t);
        elsif d = 21 then
          insert into public.reception_logs (plant_id, checkpoint_id, operator_id, operator_name, supplier, product, lot, expiry_date,
            quantity, recorded_temp, min_allowed, max_allowed, temp_out_of_range, transport_ok, packaging_ok, label_ok, accepted,
            notes, recorded_at)
          values (v_plant, rec_frio, op[o], opn[o], 'Fiambres Don Luis', 'Jamón cocido x 4 kg', null, dia + 30,
            '6 piezas', 3.9, 0, 7, false, true, true, false, true, 'Etiqueta sin número de lote', t);
          insert into public.capas (plant_id, checkpoint_id, source, severity, title, description, corrective_action,
            responsible, status, reported_by, reported_by_operator_id, due_date, closed_at, created_at)
          values (v_plant, rec_frio, 'reception_alert', 'media', 'Recepción con observaciones: Jamón cocido x 4 kg (Fiambres Don Luis)',
            'No conforme: rótulo. Etiqueta sin número de lote.', 'Se reclamó al proveedor; las entregas siguientes llegaron con lote',
            dt, 'cerrada', opn[o], op[o], dia + 7, t + interval '6 days', t);
        else
          insert into public.reception_logs (plant_id, checkpoint_id, operator_id, operator_name, supplier, product, lot, expiry_date,
            quantity, recorded_temp, min_allowed, max_allowed, temp_out_of_range, transport_ok, packaging_ok, label_ok, accepted, recorded_at)
          values (v_plant, rec_frio, op[o], opn[o],
            case when d % 8 = 1 then 'Lácteos del Sur' else 'Granja Los Aromos' end,
            case when d % 8 = 1 then 'Ricota entera x 5 kg' else 'Huevo fresco x 30 docenas' end,
            'R' || to_char(dia, 'YYMMDD'), dia + case when d % 8 = 1 then 12 else 28 end,
            case when d % 8 = 1 then '10 baldes' else '2 cajones' end,
            round((2.5 + random() * 3)::numeric, 1), 0, 7, false, true, true, true, true, t);
        end if;
      end if;
    end if;

    -- Bitácora del DT
    if extract(isodow from dia) = 4 and d > 0 then
      insert into public.dt_activities (plant_id, author_name, activity_date, kind, description, created_at)
      values (v_plant, dt, dia, 'visita',
        case (d / 7) % 3
          when 0 then 'Recorrida de planta. Registros de temperatura y POES al día; se revisó la rotación de cámara de materias primas.'
          when 1 then 'Recorrida de planta. Se verificó el estado de cebaderas y mallas antiplagas; sin hallazgos.'
          else 'Recorrida de planta. Se revisaron rótulos de producto terminado y vencimientos en cámara.' end,
        (dia + time '18:00') at time zone 'America/Argentina/Buenos_Aires');
    end if;
    if d = 43 then
      insert into public.dt_activities (plant_id, author_name, activity_date, kind, description, created_at)
      values (v_plant, dt, dia, 'capacitacion', 'Capacitación al turno noche: desarme y limpieza de laminadora (4 asistentes, firma en planilla).',
        (dia + time '19:00') at time zone 'America/Argentina/Buenos_Aires');
    elsif d = 30 then
      insert into public.dt_activities (plant_id, author_name, activity_date, kind, description, created_at)
      values (v_plant, dt, dia, 'capacitacion', 'Capacitación BPM: lavado de manos, uso de cofia y manipulación de huevo (6 asistentes).',
        (dia + time '19:00') at time zone 'America/Argentina/Buenos_Aires');
    elsif d = 15 then
      insert into public.dt_activities (plant_id, author_name, activity_date, kind, description, created_at)
      values (v_plant, dt, dia, 'auditoria_interna', 'Auditoría interna BPM (Res. GMC 80/96). 2 observaciones menores: burlete de cámara 2 y orden del depósito.',
        (dia + time '19:00') at time zone 'America/Argentina/Buenos_Aires');
    elsif d = 8 then
      insert into public.dt_activities (plant_id, author_name, activity_date, kind, description, created_at)
      values (v_plant, dt, dia, 'reunion', 'Reunión con el titular: rechazo de ricota de Lácteos del Sur y pedido de grupo electrógeno.',
        (dia + time '19:00') at time zone 'America/Argentina/Buenos_Aires');
    end if;
  end loop;

  -- Desvío reportado a mano, todavía abierto y vencido (para mostrar alertas en la demo)
  t := ((hoy - 6 + time '10:15') at time zone 'America/Argentina/Buenos_Aires');
  insert into public.capas (plant_id, checkpoint_id, source, severity, title, description, corrective_action,
    responsible, status, reported_by, reported_by_operator_id, due_date, created_at)
  values (v_plant, capa_cp, 'manual', 'media', 'Burlete de puerta de cámara de materias primas despegado',
    'Observado en auditoría interna. Entra aire caliente al abrir y se forma condensación en el techo.',
    'Pedir reemplazo del burlete al técnico de frío', dt, 'abierta', opn[2], op[2], hoy - 1, t);
end $$;

alter table public.temperature_logs enable trigger temperature_logs_server_time;
alter table public.poes_logs enable trigger poes_logs_server_time;
alter table public.reception_logs enable trigger reception_logs_server_time;
alter table public.dt_activities enable trigger dt_activities_server_time;
alter table public.capas enable trigger capas_guard_trg;

commit;

-- Control: cantidad de registros cargados en la planta demo
select
  (select count(*) from public.temperature_logs t join public.plants p on p.id = t.plant_id where p.slug = 'demo-pastas') as temperaturas,
  (select count(*) from public.poes_logs t join public.plants p on p.id = t.plant_id where p.slug = 'demo-pastas') as poes,
  (select count(*) from public.reception_logs t join public.plants p on p.id = t.plant_id where p.slug = 'demo-pastas') as recepciones,
  (select count(*) from public.capas t join public.plants p on p.id = t.plant_id where p.slug = 'demo-pastas') as capas,
  (select count(*) from public.dt_activities t join public.plants p on p.id = t.plant_id where p.slug = 'demo-pastas') as bitacora;
