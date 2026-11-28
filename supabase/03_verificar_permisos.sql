-- 03_verificar_permisos.sql · Prueba los permisos. Pégalo COMPLETO en el SQL Editor y ejecútalo.
-- Requisitos: 01, 02 y los tres CSV importados. Todavía no hace falta 04.
-- El editor puede avisar de operaciones destructivas: es lo esperado, todo termina en ROLLBACK.
-- Ejecuta siempre el archivo entero, nunca una parte seleccionada.
--
-- Todo ocurre dentro de una transacción que termina en ROLLBACK: no deja usuarios, funciones
-- ni filas. (El único rastro posible es un salto en la numeración de envios.id.)
-- docentes.user_id apunta a auth.users, así que se crean usuarios de prueba con uuid falsos
-- DENTRO de la transacción. De paso se prueba el trigger. No se envía ningún correo.
--
-- Si todo pasa, el resultado final es "TODAS LAS VERIFICACIONES DE PERMISOS PASARON".
-- Si algo falla verás un error que empieza con "FALLA:". En ese caso ejecuta:  rollback;

begin;

-- ---------- funciones auxiliares (desaparecen con el rollback) ----------
create function public.verif_ok(p_ok boolean, p_que text) returns void
language plpgsql as $f$
begin
  if p_ok is not true then
    raise exception 'FALLA: %', p_que;
  end if;
end $f$;

-- La sentencia debe ser rechazada por permisos o por RLS (SQLSTATE 42501).
create function public.verif_denegado(p_sql text, p_que text) returns void
language plpgsql as $f$
begin
  begin
    execute p_sql;
  exception when insufficient_privilege then
    return;
  end;
  raise exception 'FALLA: se permitió %', p_que;
end $f$;

-- La sentencia debe ser rechazada por una restricción de valores (check).
create function public.verif_invalido(p_sql text, p_que text) returns void
language plpgsql as $f$
begin
  begin
    execute p_sql;
  exception when check_violation then
    return;
  end;
  raise exception 'FALLA: se aceptó %', p_que;
end $f$;

-- ---------- 0. estructura ----------
select public.verif_ok(not exists (
  select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity
), 'hay tablas de public sin Row Level Security');

select public.verif_ok(not exists (
  select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'f')
     and (has_table_privilege('anon', c.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
          or has_any_column_privilege('anon', c.oid, 'SELECT, INSERT, UPDATE, REFERENCES'))
), 'anon tiene algún privilegio sobre tablas o vistas de public');

select public.verif_ok((
  select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'v' and c.relname in ('mis_estudiantes', 'mi_resumen')
     and c.reloptions @> array['security_invoker=true']
) = 2, 'las vistas deben existir con security_invoker = true');

select public.verif_ok(not exists (
  select 1 from unnest(array['docentes', 'materias', 'estudiantes', 'asignaciones', 'notas', 'tareas', 'faltas']) as t(nombre)
   where has_table_privilege('authenticated', 'public.' || t.nombre, 'INSERT, UPDATE, DELETE, TRUNCATE')
      or has_any_column_privilege('authenticated', 'public.' || t.nombre, 'INSERT, UPDATE')
), 'authenticated puede escribir en una tabla de solo lectura');

select public.verif_ok(
  not has_table_privilege('authenticated', 'public.envios', 'UPDATE, DELETE, TRUNCATE')
  and not has_any_column_privilege('authenticated', 'public.envios', 'UPDATE'),
  'authenticated puede modificar o borrar envios');

select public.verif_ok(not has_function_privilege('anon', 'public.mi_docente_codigo()', 'EXECUTE'),
  'anon puede ejecutar mi_docente_codigo()');

-- ---------- datos cargados ----------
select public.verif_ok((select count(*) from public.docentes) = 14, 'deben existir 14 docentes (ejecuta 02)');
select public.verif_ok((select count(*) from public.estudiantes) = 240, 'deben existir 240 estudiantes (ejecuta 02)');
select public.verif_ok((select count(*) from public.notas) = 5040, 'deben existir 5040 notas (importa csv/notas.csv)');
select public.verif_ok((select count(*) from public.tareas) = 11760, 'deben existir 11760 tareas (importa csv/tareas.csv)');
select public.verif_ok((select count(*) from public.faltas) = 706, 'deben existir 706 faltas (importa csv/faltas.csv)');

-- ---------- 1. usuarios de prueba y trigger ----------
-- Correos de prueba temporales para DOC-01..DOC-03. El rollback restaura los verdaderos.
update public.docentes
   set email = 'verif-' || lower(codigo) || '@verificacion.invalid', user_id = null
 where codigo in ('DOC-01', 'DOC-02', 'DOC-03');

-- a1: se registra sin confirmar y confirma después.
insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', '00000000-0000-4000-a000-0000000000a1', 'authenticated', 'authenticated',
        'verif-doc-01@verificacion.invalid', null, now(), now());
select public.verif_ok((select user_id is null from public.docentes where codigo = 'DOC-01'),
  'una cuenta sin confirmar quedó vinculada');
update auth.users set email_confirmed_at = now() where id = '00000000-0000-4000-a000-0000000000a1';
select public.verif_ok((select user_id = '00000000-0000-4000-a000-0000000000a1' from public.docentes where codigo = 'DOC-01'),
  'la confirmación posterior no vinculó a DOC-01');

-- a2: creada ya confirmada, con mayúsculas en el correo.
insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', '00000000-0000-4000-a000-0000000000a2', 'authenticated', 'authenticated',
        'Verif-DOC-02@VERIFICACION.invalid', now(), now(), now());
select public.verif_ok((select user_id = '00000000-0000-4000-a000-0000000000a2' from public.docentes where codigo = 'DOC-02'),
  'la inserción confirmada no vinculó a DOC-02');

-- a3: confirmada pero no está en la lista.
insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', '00000000-0000-4000-a000-0000000000a3', 'authenticated', 'authenticated',
        'verif-no-listado@verificacion.invalid', now(), now(), now());
select public.verif_ok(not exists (select 1 from public.docentes where user_id = '00000000-0000-4000-a000-0000000000a3'),
  'una cuenta no listada quedó vinculada');

-- a4: un docente ya vinculado no se reasigna aunque su correo cambie.
insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', '00000000-0000-4000-a000-0000000000a4', 'authenticated', 'authenticated',
        'verif-otro@verificacion.invalid', null, now(), now());
update public.docentes set email = 'verif-otro@verificacion.invalid' where codigo = 'DOC-01';
update auth.users set email_confirmed_at = now() where id = '00000000-0000-4000-a000-0000000000a4';
select public.verif_ok((select user_id = '00000000-0000-4000-a000-0000000000a1' from public.docentes where codigo = 'DOC-01'),
  'DOC-01 se volvió a vincular a otra cuenta');

-- a5: correo listado (DOC-03) pero sin confirmar.
insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', '00000000-0000-4000-a000-0000000000a5', 'authenticated', 'authenticated',
        'verif-doc-03@verificacion.invalid', null, now(), now());
select public.verif_ok((select user_id is null from public.docentes where codigo = 'DOC-03'),
  'DOC-03 quedó vinculado sin confirmar el correo');

-- Valores esperados, calculados como administrador (sin RLS) y guardados solo en esta transacción.
select set_config('verif.' || t.tabla || '_doc01', t.total::text, true)
  from (
    select 'notas' as tabla, count(*) as total from public.notas x
      join public.estudiantes e on e.codigo = x.est
      join public.asignaciones a on a.curso = e.curso and a.paralelo = e.paralelo and a.materia = x.materia
     where a.docente_codigo = 'DOC-01'
    union all
    select 'tareas', count(*) from public.tareas x
      join public.estudiantes e on e.codigo = x.est
      join public.asignaciones a on a.curso = e.curso and a.paralelo = e.paralelo and a.materia = x.materia
     where a.docente_codigo = 'DOC-01'
    union all
    select 'faltas', count(*) from public.faltas x
      join public.estudiantes e on e.codigo = x.est
      join public.asignaciones a on a.curso = e.curso and a.paralelo = e.paralelo and a.materia = x.materia
     where a.docente_codigo = 'DOC-01'
  ) t;

select set_config('verif.est_doc01', (
  select min(e.codigo) from public.estudiantes e join public.asignaciones a on a.curso = e.curso and a.paralelo = e.paralelo
   where a.docente_codigo = 'DOC-01'), true);
select set_config('verif.est_doc02', (
  select min(e.codigo) from public.estudiantes e join public.asignaciones a on a.curso = e.curso and a.paralelo = e.paralelo
   where a.docente_codigo = 'DOC-02'), true);

-- ---------- 2. DOC-01 ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000a1","role":"authenticated"}';

select public.verif_ok(public.mi_docente_codigo() = 'DOC-01', 'mi_docente_codigo() no devuelve DOC-01');
select public.verif_ok((select count(*) = 1 and min(codigo) = 'DOC-01' from public.docentes), 'DOC-01 ve otras filas de docentes');
select public.verif_ok((select count(*) = 6 and bool_and(docente_codigo = 'DOC-01') from public.asignaciones), 'DOC-01 debe ver solo sus 6 asignaciones');
select public.verif_ok((select array_agg(nombre) = array['Matemática'] from public.materias), 'DOC-01 debe ver solo Matemática');
select public.verif_ok((select count(*) from public.estudiantes) = 120, 'DOC-01 debe ver 120 estudiantes');
select public.verif_ok((
  select count(*) = 120 and count(distinct est) = 120 and bool_and(materia = 'Matemática') from public.mis_estudiantes
), 'mis_estudiantes: DOC-01 debe tener 120 filas, solo de Matemática');
select public.verif_ok((select count(*) = 120 and bool_and(materia = 'Matemática') from public.mi_resumen), 'mi_resumen: DOC-01 debe tener 120 filas');
select public.verif_ok((
  select count(*) = current_setting('verif.notas_doc01')::bigint and count(*) > 0 and bool_and(materia = 'Matemática') from public.notas
), 'DOC-01 ve notas de más o de menos');
select public.verif_ok((
  select count(*) = current_setting('verif.tareas_doc01')::bigint and count(*) > 0 and bool_and(materia = 'Matemática') from public.tareas
), 'DOC-01 ve tareas de más o de menos');
select public.verif_ok((
  select count(*) = current_setting('verif.faltas_doc01')::bigint and count(*) > 0 and bool_and(materia = 'Matemática') from public.faltas
), 'DOC-01 ve faltas de más o de menos');
select set_config('verif.lista_doc01', (select string_agg(codigo, ',' order by codigo) from public.estudiantes), true);

-- envios: lo propio sí...
insert into public.envios (docente_codigo, est, materia, destinatario, texto, canal, estado)
values ('DOC-01', current_setting('verif.est_doc01'), 'Matemática', 'estudiante', 'VERIFICACION', 'correo', 'simulado');
select public.verif_ok((select count(*) from public.envios where texto = 'VERIFICACION') = 1, 'DOC-01 no ve su propio envío');
select public.verif_ok(not exists (select 1 from public.envios where docente_codigo <> 'DOC-01'), 'DOC-01 ve envíos ajenos');

-- Valores fuera de las listas cerradas (en un envío por lo demás permitido).
select public.verif_invalido(format(
  $q$insert into public.envios (docente_codigo, est, materia, destinatario, texto, canal, estado)
     values ('DOC-01', %L, 'Matemática', 'otro', 'X', 'correo', 'simulado')$q$, current_setting('verif.est_doc01')),
  'un destinatario fuera de la lista');
select public.verif_invalido(format(
  $q$insert into public.envios (docente_codigo, est, materia, destinatario, texto, canal, estado)
     values ('DOC-01', %L, 'Matemática', 'estudiante', 'X', 'sms', 'simulado')$q$, current_setting('verif.est_doc01')),
  'un canal fuera de la lista');
select public.verif_invalido(format(
  $q$insert into public.envios (docente_codigo, est, materia, destinatario, texto, canal, estado)
     values ('DOC-01', %L, 'Matemática', 'estudiante', 'X', 'correo', 'entregado')$q$, current_setting('verif.est_doc01')),
  'un estado fuera de la lista');

-- ...y lo demás no.
select public.verif_denegado(format(
  $q$insert into public.envios (docente_codigo, est, materia, destinatario, texto, canal, estado)
     values ('DOC-01', %L, 'Matemática', 'estudiante', 'X', 'correo', 'simulado')$q$, current_setting('verif.est_doc02')),
  'un envío sobre un estudiante ajeno');
select public.verif_denegado(format(
  $q$insert into public.envios (docente_codigo, est, materia, destinatario, texto, canal, estado)
     values ('DOC-01', %L, 'Inglés', 'estudiante', 'X', 'correo', 'simulado')$q$, current_setting('verif.est_doc01')),
  'un envío en una materia que no enseña');
select public.verif_denegado(format(
  $q$insert into public.envios (docente_codigo, est, materia, destinatario, texto, canal, estado)
     values ('DOC-02', %L, 'Matemática', 'estudiante', 'X', 'correo', 'simulado')$q$, current_setting('verif.est_doc02')),
  'un envío a nombre de otro docente');
select public.verif_denegado(format(
  $q$insert into public.envios (ts, docente_codigo, est, materia, destinatario, texto, canal, estado)
     values ('2000-01-01', 'DOC-01', %L, 'Matemática', 'estudiante', 'X', 'correo', 'simulado')$q$, current_setting('verif.est_doc01')),
  'fijar la fecha de un envío');
select public.verif_denegado($q$update public.envios set texto = 'X'$q$, 'modificar envios');
select public.verif_denegado($q$delete from public.envios$q$, 'borrar envios');
select public.verif_denegado($q$update public.docentes set user_id = null$q$, 'cambiar docentes.user_id');
select public.verif_denegado($q$update public.docentes set email = 'x@example.com'$q$, 'cambiar docentes.email');
select public.verif_denegado($q$insert into public.docentes (codigo, email) values ('DOC-99', 'x@example.com')$q$, 'crear un docente');
select public.verif_denegado($q$insert into public.asignaciones values ('DOC-01', 'Inglés', 'X', 'Z')$q$, 'asignarse materias');
select public.verif_denegado($q$update public.asignaciones set docente_codigo = 'DOC-01'$q$, 'cambiar asignaciones');
select public.verif_denegado($q$update public.notas set nota = 10$q$, 'cambiar notas');
select public.verif_denegado($q$delete from public.faltas$q$, 'borrar faltas');

-- ---------- 3. DOC-02 ve otros estudiantes ----------
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000a2","role":"authenticated"}';

select public.verif_ok(public.mi_docente_codigo() = 'DOC-02', 'mi_docente_codigo() no devuelve DOC-02');
select public.verif_ok((select count(*) from public.estudiantes) = 120, 'DOC-02 debe ver 120 estudiantes');
select public.verif_ok(not exists (
  select 1 from public.estudiantes where codigo = any (string_to_array(current_setting('verif.lista_doc01'), ','))
), 'DOC-02 ve estudiantes de DOC-01');
select public.verif_ok(not exists (
  select 1 from public.notas where est = any (string_to_array(current_setting('verif.lista_doc01'), ','))
), 'DOC-02 ve notas de estudiantes de DOC-01');
select public.verif_ok(not exists (select 1 from public.envios where docente_codigo <> 'DOC-02'), 'DOC-02 ve envíos ajenos');

-- ---------- 4. cuentas sin docente: cero filas ----------
-- a3 no listada, a4 intento de re-vínculo, a5 sin confirmar.
do $do$
declare
  v_usuario text;
  v_tabla text;
  v_total bigint;
begin
  foreach v_usuario in array array['a3', 'a4', 'a5'] loop
    perform set_config('request.jwt.claims',
      '{"sub":"00000000-0000-4000-a000-0000000000' || v_usuario || '","role":"authenticated"}', true);
    perform public.verif_ok(public.mi_docente_codigo() is null, v_usuario || ' tiene código de docente');
    foreach v_tabla in array array['docentes', 'materias', 'estudiantes', 'asignaciones', 'notas', 'tareas', 'faltas', 'envios', 'mis_estudiantes', 'mi_resumen'] loop
      execute format('select count(*) from public.%I', v_tabla) into v_total;
      perform public.verif_ok(v_total = 0, v_usuario || ' ve filas en ' || v_tabla);
    end loop;
    perform public.verif_denegado(format(
      $q$insert into public.envios (docente_codigo, est, materia, destinatario, texto, canal, estado)
         values ('DOC-01', %L, 'Matemática', 'estudiante', 'X', 'correo', 'simulado')$q$, current_setting('verif.est_doc01')),
      'un envío de la cuenta sin docente ' || v_usuario);
  end loop;
end $do$;

-- ---------- 5. anon: nada ----------
reset role;
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';

do $do$
declare
  v_tabla text;
begin
  foreach v_tabla in array array['docentes', 'materias', 'estudiantes', 'asignaciones', 'notas', 'tareas', 'faltas', 'envios', 'mis_estudiantes', 'mi_resumen'] loop
    perform public.verif_denegado(format('select * from public.%I', v_tabla), 'que anon lea ' || v_tabla);
  end loop;
end $do$;
select public.verif_denegado(
  $q$insert into public.envios (docente_codigo, est, materia, destinatario, texto, canal, estado)
     values ('DOC-01', 'EST-001', 'Matemática', 'estudiante', 'X', 'correo', 'simulado')$q$, 'que anon cree un envío');
select public.verif_denegado('select public.mi_docente_codigo()', 'que anon ejecute mi_docente_codigo()');

reset role;
rollback;

select 'TODAS LAS VERIFICACIONES DE PERMISOS PASARON' as resultado;
