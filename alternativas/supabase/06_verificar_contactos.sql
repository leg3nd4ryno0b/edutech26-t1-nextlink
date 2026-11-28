-- 06_verificar_contactos.sql · Prueba los permisos de los contactos. Pégalo COMPLETO y ejecútalo.
-- Requisitos: 01, 02, 04 y 05. Sirve antes y después del cambio de correos para la demo con Gmail.
--
-- Termina en ROLLBACK: no deja usuarios, funciones ni filas (como mucho, saltos en la numeración
-- de derivaciones_dece.id). Crea un usuario de prueba con uuid falso dentro de la transacción.
-- No envía ningún correo y no muestra ningún correo ni teléfono.
-- El editor puede avisar de operaciones destructivas: es lo esperado, todo termina en ROLLBACK.
-- Ejecuta siempre el archivo entero, nunca una parte seleccionada.
--
-- Si todo pasa: "TODAS LAS VERIFICACIONES DE CONTACTOS PASARON".
-- Si algo falla verás "FALLA: ..."; ejecuta entonces:  rollback;

begin;

create function public.verif_ok(p_ok boolean, p_que text) returns void
language plpgsql as $f$
begin
  if p_ok is not true then
    raise exception 'FALLA: %', p_que;
  end if;
end $f$;

-- La sentencia debe ser rechazada: permisos o RLS (42501), o una restricción de la tabla.
create function public.verif_rechazado(p_sql text, p_que text) returns void
language plpgsql as $f$
begin
  begin
    execute p_sql;
  exception when insufficient_privilege or check_violation or not_null_violation then
    return;
  end;
  raise exception 'FALLA: se permitió %', p_que;
end $f$;

-- ---------- 0. estructura ----------
select public.verif_ok((
  select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relrowsecurity
     and c.relname in ('docente_perfil', 'representantes', 'estudiante_representante', 'estudiante_contacto', 'personal_apoyo', 'derivaciones_dece')
) = 6, 'las seis tablas nuevas deben tener RLS (ejecuta 04)');

select public.verif_ok(not exists (
  select 1 from pg_policies where schemaname = 'public'
     and tablename in ('docente_perfil', 'representantes', 'estudiante_representante', 'estudiante_contacto', 'personal_apoyo')
), 'una tabla de contactos tiene una política para clientes');

select public.verif_ok(not exists (
  select 1
    from unnest(array['docente_perfil', 'representantes', 'estudiante_representante', 'estudiante_contacto', 'personal_apoyo']) as t(nombre),
         unnest(array['anon', 'authenticated']) as r(rol)
   where has_table_privilege(r.rol, 'public.' || t.nombre, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE')
      or has_any_column_privilege(r.rol, 'public.' || t.nombre, 'SELECT, INSERT, UPDATE')
), 'anon o authenticated tienen privilegios sobre una tabla de contactos');

select public.verif_ok(
  not has_function_privilege('anon', 'public.destinatario_envio(uuid,text,text,text)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.destinatario_envio(uuid,text,text,text)', 'EXECUTE')
  and has_function_privilege('service_role', 'public.destinatario_envio(uuid,text,text,text)', 'EXECUTE'),
  'destinatario_envio debe ser ejecutable solo por service_role');

select public.verif_ok(not exists (
  select 1 from information_schema.columns
   where table_schema = 'public' and table_name = 'derivaciones_dece'
     and column_name not in ('id', 'ts', 'est', 'docente_codigo', 'materia', 'estado', 'confirmado_por_docente')
), 'derivaciones_dece tiene columnas no permitidas');

-- ---------- 1. datos ----------
select public.verif_ok((select count(*) from public.representantes) = 204, 'deben existir 204 representantes (ejecuta 05)');
select public.verif_ok((select count(*) from public.estudiante_representante) = 240, 'deben existir 240 filas estudiante_representante');
select public.verif_ok((select count(*) from public.estudiante_contacto) = 240, 'deben existir 240 filas estudiante_contacto');
select public.verif_ok((select count(*) from public.docente_perfil) = 14, 'deben existir 14 perfiles de docente');
select public.verif_ok((select count(*) from public.personal_apoyo) = 8, 'deben existir 8 contactos de apoyo');

-- Ningún mensaje puede llegar a un tercero: cada correo es @example.com o una variante
-- "base+etiqueta" de UN ÚNICO buzón (el del equipo).
with correos as (
  select correo from public.representantes
  union all select correo from public.estudiante_contacto
  union all select correo from public.personal_apoyo
)
select public.verif_ok(
  count(*) filter (where correo !~ '^[^@]+@example[.]com$' and correo !~ '^[^@+]+[+][^@+]+@[^@+]+$') = 0
  and count(distinct split_part(correo, '+', 1) || '@' || split_part(correo, '@', 2))
      filter (where correo !~ '^[^@]+@example[.]com$') <= 1,
  'hay correos que no son @example.com ni variantes de un único buzón del equipo')
from correos;

-- Los teléfonos falsos los obliga el check de cada tabla (+593000 y seis dígitos).

-- ---------- 2. preparación ----------
update public.docentes set email = 'verif-contactos@verificacion.invalid', user_id = null where codigo = 'DOC-01';
insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', '00000000-0000-4000-a000-0000000000b1', 'authenticated', 'authenticated',
        'verif-contactos@verificacion.invalid', now(), now(), now());
select public.verif_ok((select user_id = '00000000-0000-4000-a000-0000000000b1' from public.docentes where codigo = 'DOC-01'),
  'no se vinculó el usuario de prueba');
update public.docente_perfil set activo = true where docente_codigo = 'DOC-01';

-- Un estudiante de DOC-01 y uno ajeno.
select set_config('verif.est_propio', (
  select min(e.codigo) from public.estudiantes e join public.asignaciones a on a.curso = e.curso and a.paralelo = e.paralelo
   where a.docente_codigo = 'DOC-01' and a.materia = 'Matemática'), true);
select set_config('verif.est_ajeno', (
  select min(e.codigo) from public.estudiantes e join public.asignaciones a on a.curso = e.curso and a.paralelo = e.paralelo
   where a.docente_codigo = 'DOC-02'), true);
update public.representantes set acepta_avisos = true
 where codigo = (select rep from public.estudiante_representante where est = current_setting('verif.est_propio'));

-- Correos esperados (guardados solo en esta transacción).
select set_config('verif.c_estudiante', (select correo from public.estudiante_contacto where est = current_setting('verif.est_propio')), true);
select set_config('verif.c_representante', (
  select r.correo from public.representantes r join public.estudiante_representante er on er.rep = r.codigo
   where er.est = current_setting('verif.est_propio')), true);
select set_config('verif.c_mentoria', (
  select pa.correo from public.personal_apoyo pa join public.estudiantes e on e.curso = pa.curso
   where pa.rol = 'mentoria' and e.codigo = current_setting('verif.est_propio')), true);
select set_config('verif.c_coordinacion', (select correo from public.personal_apoyo where rol = 'coordinacion' and curso is null), true);
select set_config('verif.c_dece', (select correo from public.personal_apoyo where rol = 'dece' and curso is null), true);

-- ---------- 3. authenticated (DOC-01 vinculado) ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000b1","role":"authenticated"}';

select public.verif_ok(public.mi_docente_codigo() = 'DOC-01', 'el usuario de prueba no es DOC-01');

do $do$
declare
  v_tabla text;
begin
  foreach v_tabla in array array['docente_perfil', 'representantes', 'estudiante_representante', 'estudiante_contacto', 'personal_apoyo'] loop
    perform public.verif_rechazado(format('select * from public.%I', v_tabla), 'que authenticated lea ' || v_tabla);
    perform public.verif_rechazado(format('delete from public.%I', v_tabla), 'que authenticated borre en ' || v_tabla);
  end loop;
end $do$;

select public.verif_rechazado(format(
  $q$select * from public.destinatario_envio('00000000-0000-4000-a000-0000000000b1', %L, 'Matemática', 'estudiante')$q$,
  current_setting('verif.est_propio')), 'que authenticated ejecute destinatario_envio');

-- derivaciones_dece: una confirmada y propia sí...
insert into public.derivaciones_dece (est, docente_codigo, materia, confirmado_por_docente)
values (current_setting('verif.est_propio'), 'DOC-01', 'Matemática', true);
select public.verif_ok(exists (
  select 1 from public.derivaciones_dece where est = current_setting('verif.est_propio') and docente_codigo = 'DOC-01' and estado = 'solicitada'
), 'DOC-01 no ve su derivación');
select public.verif_ok(not exists (select 1 from public.derivaciones_dece where docente_codigo <> 'DOC-01'), 'DOC-01 ve derivaciones ajenas');

-- ...sin confirmación no.
select public.verif_rechazado(format(
  $q$insert into public.derivaciones_dece (est, docente_codigo, materia, confirmado_por_docente) values (%L, 'DOC-01', 'Matemática', false)$q$,
  current_setting('verif.est_propio')), 'una derivación con confirmado_por_docente = false');
select public.verif_rechazado(format(
  $q$insert into public.derivaciones_dece (est, docente_codigo, materia) values (%L, 'DOC-01', 'Matemática')$q$,
  current_setting('verif.est_propio')), 'una derivación sin el campo de confirmación');
select public.verif_rechazado(format(
  $q$insert into public.derivaciones_dece (est, docente_codigo, materia, confirmado_por_docente) values (%L, 'DOC-01', 'Matemática', true)$q$,
  current_setting('verif.est_ajeno')), 'una derivación de un estudiante ajeno');
select public.verif_rechazado(format(
  $q$insert into public.derivaciones_dece (est, docente_codigo, materia, confirmado_por_docente) values (%L, 'DOC-01', 'Inglés', true)$q$,
  current_setting('verif.est_propio')), 'una derivación en una materia ajena');
select public.verif_rechazado(format(
  $q$insert into public.derivaciones_dece (est, docente_codigo, materia, confirmado_por_docente) values (%L, 'DOC-02', 'Matemática', true)$q$,
  current_setting('verif.est_ajeno')), 'una derivación a nombre de otro docente');
select public.verif_rechazado(format(
  $q$insert into public.derivaciones_dece (est, docente_codigo, materia, confirmado_por_docente, estado) values (%L, 'DOC-01', 'Matemática', true, 'cerrada')$q$,
  current_setting('verif.est_propio')), 'fijar el estado de una derivación');
select public.verif_rechazado($q$update public.derivaciones_dece set estado = 'cerrada'$q$, 'modificar derivaciones');
select public.verif_rechazado($q$delete from public.derivaciones_dece$q$, 'borrar derivaciones');

-- ---------- 4. anon ----------
reset role;
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';

do $do$
declare
  v_tabla text;
begin
  foreach v_tabla in array array['docente_perfil', 'representantes', 'estudiante_representante', 'estudiante_contacto', 'personal_apoyo', 'derivaciones_dece'] loop
    perform public.verif_rechazado(format('select * from public.%I', v_tabla), 'que anon lea ' || v_tabla);
  end loop;
end $do$;
select public.verif_rechazado(
  $q$select * from public.destinatario_envio('00000000-0000-4000-a000-0000000000b1', 'EST-001', 'Matemática', 'estudiante')$q$,
  'que anon ejecute destinatario_envio');

-- ---------- 5. DECE: solo con una derivación confirmada y reciente ----------
reset role;
-- Se apartan las derivaciones de estos dos estudiantes (el rollback las devuelve).
delete from public.derivaciones_dece
 where est in (current_setting('verif.est_propio'), current_setting('verif.est_ajeno'));

set local role service_role;
select public.verif_ok(not exists (
  select 1 from public.destinatario_envio('00000000-0000-4000-a000-0000000000b1', current_setting('verif.est_propio'), 'Matemática', 'dece')
), 'dece respondió sin ninguna derivación');

-- Filas que NO deben habilitar el envío (las crea el administrador para poder fijar ts y estado).
reset role;
insert into public.derivaciones_dece (ts, est, docente_codigo, materia, estado, confirmado_por_docente) values
  (now() - interval '16 minutes', current_setting('verif.est_propio'), 'DOC-01', 'Matemática', 'solicitada', true), -- vencida
  (now(), current_setting('verif.est_propio'), 'DOC-01', 'Matemática', 'recibida', true),                           -- otro estado
  (now(), current_setting('verif.est_propio'), 'DOC-01', 'Matemática', 'cerrada', true),                            -- otro estado
  (now(), current_setting('verif.est_propio'), 'DOC-02', 'Matemática', 'solicitada', true),                         -- otro docente
  (now(), current_setting('verif.est_propio'), 'DOC-01', 'Inglés', 'solicitada', true),                             -- otra materia
  (now(), current_setting('verif.est_ajeno'), 'DOC-01', 'Matemática', 'solicitada', true);                          -- otro estudiante
set local role service_role;
select public.verif_ok(not exists (
  select 1 from public.destinatario_envio('00000000-0000-4000-a000-0000000000b1', current_setting('verif.est_propio'), 'Matemática', 'dece')
), 'dece respondió con una derivación vencida, recibida o cerrada, o de otro docente, materia o estudiante');

-- Dentro de los 15 minutos sí.
reset role;
insert into public.derivaciones_dece (ts, est, docente_codigo, materia, confirmado_por_docente)
values (now() - interval '14 minutes', current_setting('verif.est_propio'), 'DOC-01', 'Matemática', true);
set local role service_role;
select public.verif_ok((
  select count(*) = 1 from public.destinatario_envio('00000000-0000-4000-a000-0000000000b1', current_setting('verif.est_propio'), 'Matemática', 'dece')
), 'dece no respondió con una derivación de hace 14 minutos');

-- Y con una creada por el propio docente, como lo hará n8n con su token.
reset role;
delete from public.derivaciones_dece
 where est = current_setting('verif.est_propio') and docente_codigo = 'DOC-01' and materia = 'Matemática' and estado = 'solicitada';
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000b1","role":"authenticated"}';
insert into public.derivaciones_dece (est, docente_codigo, materia, confirmado_por_docente)
values (current_setting('verif.est_propio'), 'DOC-01', 'Matemática', true);

-- ---------- 6. service_role: la función ----------
reset role;
set local role service_role;

-- Estudiante propio: una fila, con el correo correcto, para cada tipo.
do $do$
declare
  v_tipo text;
  v_total bigint;
  v_correo text;
begin
  foreach v_tipo in array array['estudiante', 'representante', 'mentoria', 'coordinacion', 'dece'] loop
    select count(*), min(correo) into v_total, v_correo
      from public.destinatario_envio('00000000-0000-4000-a000-0000000000b1', current_setting('verif.est_propio'), 'Matemática', v_tipo);
    perform public.verif_ok(v_total = 1 and v_correo = current_setting('verif.c_' || v_tipo), 'destinatario incorrecto para ' || v_tipo);

    perform public.verif_ok(not exists (select 1 from public.destinatario_envio('00000000-0000-4000-a000-0000000000b1', current_setting('verif.est_ajeno'), 'Matemática', v_tipo)),
      'devuelve datos de un estudiante ajeno: ' || v_tipo);
    perform public.verif_ok(not exists (select 1 from public.destinatario_envio('00000000-0000-4000-a000-0000000000b1', current_setting('verif.est_propio'), 'Inglés', v_tipo)),
      'devuelve datos en una materia ajena: ' || v_tipo);
    perform public.verif_ok(not exists (select 1 from public.destinatario_envio('00000000-0000-4000-a000-0000000000ff', current_setting('verif.est_propio'), 'Matemática', v_tipo)),
      'devuelve datos a una cuenta sin docente: ' || v_tipo);
    perform public.verif_ok(not exists (select 1 from public.destinatario_envio(null, current_setting('verif.est_propio'), 'Matemática', v_tipo)),
      'devuelve datos con p_user_id nulo: ' || v_tipo);
  end loop;
  perform public.verif_ok(not exists (select 1 from public.destinatario_envio('00000000-0000-4000-a000-0000000000b1', current_setting('verif.est_propio'), 'Matemática', 'otro')),
    'devuelve datos para un tipo desconocido');
end $do$;

-- Representante que no acepta avisos: ninguna fila.
reset role;
update public.representantes set acepta_avisos = false
 where codigo = (select rep from public.estudiante_representante where est = current_setting('verif.est_propio'));
set local role service_role;
select public.verif_ok(not exists (
  select 1 from public.destinatario_envio('00000000-0000-4000-a000-0000000000b1', current_setting('verif.est_propio'), 'Matemática', 'representante')
), 'devuelve un representante que no acepta avisos');

-- Docente inactivo: ninguna fila.
reset role;
update public.docente_perfil set activo = false where docente_codigo = 'DOC-01';
set local role service_role;
select public.verif_ok(not exists (
  select 1 from unnest(array['estudiante', 'mentoria', 'coordinacion', 'dece']) as t(tipo)
   cross join lateral public.destinatario_envio('00000000-0000-4000-a000-0000000000b1', current_setting('verif.est_propio'), 'Matemática', t.tipo) r
), 'un docente inactivo puede obtener destinatarios');

-- ---------- 7. la restricción vale incluso para el administrador ----------
reset role;
select public.verif_rechazado(format(
  $q$insert into public.derivaciones_dece (est, docente_codigo, materia, confirmado_por_docente) values (%L, 'DOC-01', 'Matemática', false)$q$,
  current_setting('verif.est_propio')), 'el check de confirmación (valor false)');
select public.verif_rechazado(format(
  $q$insert into public.derivaciones_dece (est, docente_codigo, materia) values (%L, 'DOC-01', 'Matemática')$q$,
  current_setting('verif.est_propio')), 'la confirmación obligatoria (valor ausente)');

rollback;

select 'TODAS LAS VERIFICACIONES DE CONTACTOS PASARON' as resultado;
