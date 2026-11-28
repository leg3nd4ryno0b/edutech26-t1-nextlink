-- 01_esquema.sql · Seguimiento Docente: tablas, vínculo docente-cuenta, permisos y vistas.
-- Ejecutar completo en el SQL Editor de un proyecto NUEVO de Supabase (como postgres).
-- Se puede ejecutar más de una vez. Ojo: "create table if not exists" NO modifica una tabla
-- que ya exista con otras columnas.
--
-- Modelo de seguridad:
--   * La administración precarga docentes (código + correo institucional) y asignaciones.
--   * El vínculo docentes.user_id lo pone un trigger, solo con el correo confirmado.
--   * RLS en todas las tablas. anon no tiene nada. authenticated lee solo lo suyo.
--   * Solo códigos: sin nombres, necesidades educativas, representantes ni pensiones aquí.

begin;

-- ---------- tablas ----------
create table if not exists public.docentes (
  codigo  text primary key check (codigo ~ '^DOC-[0-9]{2,}$'),
  email   text not null unique check (email = btrim(email) and position('@' in email) > 1),
  user_id uuid unique references auth.users (id) on delete set null
);
create unique index if not exists docentes_email_lower_idx on public.docentes (lower(email));

create table if not exists public.materias (
  nombre text primary key
);

create table if not exists public.estudiantes (
  codigo   text primary key check (codigo ~ '^EST-[0-9]{3,}$'),
  curso    text not null,
  paralelo text not null
);
create index if not exists estudiantes_grupo_idx on public.estudiantes (curso, paralelo);

-- La clave primaria garantiza un solo docente por materia + curso + paralelo.
create table if not exists public.asignaciones (
  docente_codigo text not null references public.docentes (codigo) on update cascade on delete cascade,
  materia        text not null references public.materias (nombre) on update cascade,
  curso          text not null,
  paralelo       text not null,
  primary key (materia, curso, paralelo)
);
create index if not exists asignaciones_docente_idx on public.asignaciones (docente_codigo, materia, curso, paralelo);

create table if not exists public.notas (
  est     text not null references public.estudiantes (codigo) on update cascade on delete cascade,
  materia text not null references public.materias (nombre) on update cascade,
  parcial smallint not null check (parcial between 1 and 3),
  fecha   date not null,
  nota    numeric(4,2) not null check (nota between 0 and 10),
  primary key (est, materia, parcial)
);
create index if not exists notas_materia_idx on public.notas (materia);

create table if not exists public.tareas (
  tarea_id      text primary key,
  est           text not null references public.estudiantes (codigo) on update cascade on delete cascade,
  materia       text not null references public.materias (nombre) on update cascade,
  fecha_limite  date not null,
  fecha_entrega date null,
  estado        text not null check (estado in ('entregada', 'no_entregada', 'pendiente', 'tardia_olvido'))
);
create index if not exists tareas_est_materia_idx on public.tareas (est, materia);
create index if not exists tareas_materia_idx on public.tareas (materia);

create table if not exists public.faltas (
  est     text not null references public.estudiantes (codigo) on update cascade on delete cascade,
  materia text not null references public.materias (nombre) on update cascade,
  fecha   date not null,
  primary key (est, materia, fecha)
);
create index if not exists faltas_materia_idx on public.faltas (materia);

-- Registro de envíos. destinatario es el TIPO de destinatario. texto: solo códigos, nunca correos,
-- teléfonos ni nombres.
create table if not exists public.envios (
  id             bigint generated always as identity primary key,
  ts             timestamptz not null default now(),
  docente_codigo text not null references public.docentes (codigo) on update cascade,
  est            text not null references public.estudiantes (codigo) on update cascade,
  materia        text not null references public.materias (nombre) on update cascade,
  destinatario   text not null,
  texto          text not null,
  canal          text not null,
  estado         text not null
);
-- Valores cerrados. Se crean aparte para que también se apliquen si la tabla ya existía.
-- estado (se registra después del intento; el cliente no puede cambiarlo luego):
--   enviado  = el proveedor aceptó el mensaje
--   fallido  = se intentó y el proveedor lo rechazó o no respondió
--   simulado = demostración: no se envió nada
alter table public.envios drop constraint if exists envios_destinatario_valido;
alter table public.envios add constraint envios_destinatario_valido
  check (destinatario in ('estudiante', 'representante', 'mentoria', 'coordinacion', 'dece'));
alter table public.envios drop constraint if exists envios_canal_valido;
alter table public.envios add constraint envios_canal_valido
  check (canal in ('correo', 'whatsapp', 'telegram'));
alter table public.envios drop constraint if exists envios_estado_valido;
alter table public.envios add constraint envios_estado_valido
  check (estado in ('enviado', 'fallido', 'simulado'));
create index if not exists envios_docente_idx on public.envios (docente_codigo, ts desc);
create index if not exists envios_est_materia_idx on public.envios (est, materia);
create index if not exists envios_materia_idx on public.envios (materia);

-- ---------- vínculo cuenta -> docente ----------
-- Vincula solo cuando el correo queda confirmado: al insertar ya confirmado (p. ej. "Auto Confirm")
-- o en la PRIMERA confirmación posterior. Nunca cambia un vínculo existente.
-- Un cambio de correo de una cuenta ya confirmada no vincula nada.
create or replace function public.vincular_docente()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email_confirmed_at is null or new.email is null then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if old.email_confirmed_at is not null then
      return new;
    end if;
  end if;
  update public.docentes as d
     set user_id = new.id
   where pg_catalog.lower(d.email) = pg_catalog.lower(new.email)
     and d.user_id is null
     and not exists (select 1 from public.docentes as x where x.user_id = new.id);
  return new;
end;
$$;
revoke all on function public.vincular_docente() from public, anon, authenticated;

create or replace trigger vincular_docente_al_confirmar
  after insert or update of email_confirmed_at on auth.users
  for each row
  when (new.email_confirmed_at is not null)
  execute function public.vincular_docente();

-- ---------- helper ----------
-- Código del docente de la sesión actual, o NULL si la cuenta no está vinculada.
create or replace function public.mi_docente_codigo()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select d.codigo from public.docentes as d where d.user_id = (select auth.uid());
$$;
revoke all on function public.mi_docente_codigo() from public, anon;
grant execute on function public.mi_docente_codigo() to authenticated;

-- ---------- permisos ----------
-- Supabase concede privilegios amplios por defecto: se quitan todos y se dan solo los necesarios.
revoke all on table
  public.docentes, public.materias, public.estudiantes, public.asignaciones,
  public.notas, public.tareas, public.faltas, public.envios
  from public, anon, authenticated;
revoke all on sequence public.envios_id_seq from public, anon, authenticated;

grant select on table
  public.docentes, public.materias, public.estudiantes, public.asignaciones,
  public.notas, public.tareas, public.faltas, public.envios
  to authenticated;
-- id y ts los pone la base: el cliente no puede fijarlos.
grant insert (docente_codigo, est, materia, destinatario, texto, canal, estado) on public.envios to authenticated;

-- ---------- Row Level Security ----------
alter table public.docentes     enable row level security;
alter table public.materias     enable row level security;
alter table public.estudiantes  enable row level security;
alter table public.asignaciones enable row level security;
alter table public.notas        enable row level security;
alter table public.tareas       enable row level security;
alter table public.faltas       enable row level security;
alter table public.envios       enable row level security;

drop policy if exists docentes_propio on public.docentes;
create policy docentes_propio on public.docentes
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists asignaciones_propias on public.asignaciones;
create policy asignaciones_propias on public.asignaciones
  for select to authenticated
  using (docente_codigo = (select public.mi_docente_codigo()));

drop policy if exists materias_propias on public.materias;
create policy materias_propias on public.materias
  for select to authenticated
  using (exists (
    select 1 from public.asignaciones a
     where a.docente_codigo = (select public.mi_docente_codigo())
       and a.materia = materias.nombre
  ));

drop policy if exists estudiantes_propios on public.estudiantes;
create policy estudiantes_propios on public.estudiantes
  for select to authenticated
  using (exists (
    select 1 from public.asignaciones a
     where a.docente_codigo = (select public.mi_docente_codigo())
       and a.curso = estudiantes.curso
       and a.paralelo = estudiantes.paralelo
  ));

drop policy if exists notas_propias on public.notas;
create policy notas_propias on public.notas
  for select to authenticated
  using (exists (
    select 1 from public.estudiantes e
      join public.asignaciones a on a.curso = e.curso and a.paralelo = e.paralelo
     where a.docente_codigo = (select public.mi_docente_codigo())
       and e.codigo = notas.est
       and a.materia = notas.materia
  ));

drop policy if exists tareas_propias on public.tareas;
create policy tareas_propias on public.tareas
  for select to authenticated
  using (exists (
    select 1 from public.estudiantes e
      join public.asignaciones a on a.curso = e.curso and a.paralelo = e.paralelo
     where a.docente_codigo = (select public.mi_docente_codigo())
       and e.codigo = tareas.est
       and a.materia = tareas.materia
  ));

drop policy if exists faltas_propias on public.faltas;
create policy faltas_propias on public.faltas
  for select to authenticated
  using (exists (
    select 1 from public.estudiantes e
      join public.asignaciones a on a.curso = e.curso and a.paralelo = e.paralelo
     where a.docente_codigo = (select public.mi_docente_codigo())
       and e.codigo = faltas.est
       and a.materia = faltas.materia
  ));

drop policy if exists envios_ver_propios on public.envios;
create policy envios_ver_propios on public.envios
  for select to authenticated
  using (docente_codigo = (select public.mi_docente_codigo()));

drop policy if exists envios_crear_propios on public.envios;
create policy envios_crear_propios on public.envios
  for insert to authenticated
  with check (
    docente_codigo = (select public.mi_docente_codigo())
    and exists (
      select 1 from public.estudiantes e
        join public.asignaciones a on a.curso = e.curso and a.paralelo = e.paralelo
       where a.docente_codigo = (select public.mi_docente_codigo())
         and e.codigo = envios.est
         and a.materia = envios.materia
    )
  );
-- Sin políticas ni privilegios de update o delete.

-- ---------- vistas ----------
-- security_invoker: la vista aplica el RLS de quien consulta.
-- Una fila por estudiante y materia que enseño.
create or replace view public.mis_estudiantes
with (security_invoker = true) as
select e.codigo as est, a.materia, e.curso, e.paralelo
  from public.asignaciones a
  join public.estudiantes e on e.curso = a.curso and e.paralelo = a.paralelo
 where a.docente_codigo = (select public.mi_docente_codigo());

-- tareas_pendientes: aún no vencen. tareas_vencidas: vencidas y sin entregar ('no_entregada').
-- Se usa el estado guardado (corte de datos de la demo), no la fecha de hoy.
create or replace view public.mi_resumen
with (security_invoker = true) as
select m.est, m.materia, m.curso, m.paralelo,
       n.p1, n.p2, n.p3, n.promedio, n.bajo_7,
       t.tareas_pendientes, t.tareas_vencidas,
       f.faltas
  from public.mis_estudiantes m
 cross join lateral (
   select max(x.nota) filter (where x.parcial = 1) as p1,
          max(x.nota) filter (where x.parcial = 2) as p2,
          max(x.nota) filter (where x.parcial = 3) as p3,
          round(avg(x.nota), 2) as promedio,
          avg(x.nota) < 7 as bajo_7
     from public.notas x
    where x.est = m.est and x.materia = m.materia
 ) n
 cross join lateral (
   select count(*) filter (where y.estado = 'pendiente') as tareas_pendientes,
          count(*) filter (where y.estado = 'no_entregada') as tareas_vencidas
     from public.tareas y
    where y.est = m.est and y.materia = m.materia
 ) t
 cross join lateral (
   select count(*) as faltas
     from public.faltas z
    where z.est = m.est and z.materia = m.materia
 ) f;

revoke all on table public.mis_estudiantes, public.mi_resumen from public, anon, authenticated;
grant select on table public.mis_estudiantes, public.mi_resumen to authenticated;

commit;
