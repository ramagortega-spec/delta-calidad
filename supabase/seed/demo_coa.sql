-- Delta · Especificaciones de ejemplo para la planta demo (demo-pastas)
-- Requiere 20261213_coa.sql y el seed demo_planta.sql. Se puede correr más de una vez.
-- Las recepciones históricas de la demo quedan como "COA no corresponde" (son anteriores);
-- para mostrar el COA en vivo, cargá una recepción desde el QR eligiendo uno de estos productos.

insert into public.material_specs (plant_id, product, supplier, coa_required, parameters, updated_by_name)
select p.id, s.product, s.supplier, s.coa_required, s.parameters::jsonb, 'Demo'
from public.plants p
cross join (values
  ('Harina 000 x 25 kg', 'Molino Centenario', true,
   '[{"name":"Humedad","unit":"%","min":null,"max":15},{"name":"Cenizas","unit":"%","min":null,"max":0.65},{"name":"Gluten húmedo","unit":"%","min":26,"max":null}]'),
  ('Sémola de trigo candeal x 25 kg', 'Molinos del Plata', true,
   '[{"name":"Humedad","unit":"%","min":null,"max":14.5},{"name":"Proteína","unit":"%","min":11.5,"max":null}]'),
  ('Ricota entera x 5 kg', 'Lácteos del Sur', true,
   '[{"name":"Coliformes totales","unit":"UFC/g","min":null,"max":100},{"name":"pH","unit":"","min":4.8,"max":5.6}]'),
  ('Huevo líquido pasteurizado x 1 L', null, false,
   '[{"name":"Aerobios mesófilos","unit":"UFC/g","min":null,"max":10000}]')
) as s(product, supplier, coa_required, parameters)
where p.slug = 'demo-pastas'
  and not exists (
    select 1 from public.material_specs m where m.plant_id = p.id and m.product = s.product
  );
