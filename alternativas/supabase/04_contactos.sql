-- 04_contactos.sql · Contactos para coordinar avisos por correo (Gmail).
-- Ejecutar después de 01 y 02. Se puede ejecutar más de una vez.
--
-- SOLO DATOS SINTÉTICOS (regla del hackatón): correos @example.com y teléfonos que no se pueden marcar.
--
-- Minimización: la web (anon / authenticated) y el LLM nunca ven correos ni teléfonos.
-- Las tablas de contacto tienen RLS sin ninguna política y sin privilegios para clientes.
-- Para enviar, n8n llama a destinatario_envio() con la clave service_role, después de verificar al docente.

begin;

-- El check de teléfono (+593000 y seis dígitos) obliga a usar números falsos.

-- Perfil del docente. Va aparte porque el docente sí puede leer su fila de public.docentes.
-- activo = false bloquea los envíos de ese docente. Para quitarle también la lectura,
-- hay que desvincular la cuenta (docentes.user_id = null).
create table if not exists public.docente_perfil (
  docente_codigo text primary key references public.docentes (codigo) on update cascade on delete cascade,
  telefono       text check (telefono ~ '^\+593000[0-9]{6}$'),
  activo         boolean not null default true
);

create table if not exists public.representantes (
  codigo          text primary key check (codigo ~ '^REP-[0-9]{3,}$'),
  correo          text not null check (position('@' in correo) > 1),
  telefono        text check (telefono ~ '^\+593000[0-9]{6}$'),
  canal_preferido text not null default 'correo' check (canal_preferido in ('correo', 'whatsapp')),
  acepta_avisos   boolean not null default false
);

create table if not exists public.estudiante_representante (
  est text primary key references public.estudiantes (codigo) on update cascade on delete cascade,
  rep text not null references public.representantes (codigo) on update cascade
);
create index if not exists estudiante_representante_rep_idx on public.estudiante_representante (rep);

-- El correo del estudiante NO va en public.estudiantes: esa tabla la leen los docentes.
create table if not exists public.estudiante_contacto (
  est    text primary key references public.estudiantes (codigo) on update cascade on delete cascade,
  correo text not null check (position('@' in correo) > 1)
);

-- Solo contactos institucionales por rol. curso NULL = vale para todos los cursos.
create table if not exists public.personal_apoyo (
  id       bigint generated always as identity primary key,
  rol      text not null check (rol in ('mentoria', 'coordinacion', 'dece')),
  curso    text,
  correo   text not null check (position('@' in correo) > 1),
  telefono text check (telefono ~ '^\+593000[0-9]{6}$')
);
create unique index if not exists personal_apoyo_rol_curso_idx on public.personal_apoyo (rol, coalesce(curso, ''));

create table if not exists public.derivaciones_dece (
  id                     bigint generated always as identity primary key,
  ts                     timestamptz not null default now(),
  est                    text not null references public.estudiantes (codigo) on update cascade,
  docente_codigo         text not null references public.docentes (codigo) on update cascade,
  materia                text not null references public.materias (nombre) on update cascade,
  estado                 text not null default 'solicitada' check (estado in ('solicitada', 'recibida', 'cerrada')),
  confirmado_por_docente boolean not null check (confirmado_por_docente is true)
);
create index if not exists derivaciones_dece_docente_idx on public.derivaciones_dece (docente_codigo, ts desc);
create index if not exists derivaciones_dece_est_idx on public.derivaciones_dece (est, materia);
create index if not exists derivaciones_dece_materia_idx on public.derivaciones_dece (materia);

comment on table public.derivaciones_dece is
  'Registro de que un docente decidió y confirmó derivar a DECE. PROHIBIDO agregar notas de texto libre, diagnósticos o campos de salud o psicológicos de cualquier tipo.';

-- ---------- permisos ----------
revoke all on table
  public.docente_perfil, public.representantes, public.estudiante_representante,
  public.estudiante_contacto, public.personal_apoyo, public.derivaciones_dece
  from public, anon, authenticated;
revoke all on sequence public.personal_apoyo_id_seq, public.derivaciones_dece_id_seq
  from public, anon, authenticated;

alter table public.docente_perfil           enable row level security;
alter table public.representantes           enable row level security;
alter table public.estudiante_representante enable row level security;
alter table public.estudiante_contacto      enable row level security;
alter table public.personal_apoyo           enable row level security;
alter table public.derivaciones_dece        enable row level security;
-- Las cinco tablas de contacto quedan SIN políticas a propósito.

-- derivaciones_dece: el docente ve y crea solo las suyas. estado y ts los pone la base.
grant select on table public.derivaciones_dece to authenticated;
grant insert (est, docente_codigo, materia, confirmado_por_docente) on public.derivaciones_dece to authenticated;

drop policy if exists derivaciones_ver_propias on public.derivaciones_dece;
create policy derivaciones_ver_propias on public.derivaciones_dece
  for select to authenticated
  using (docente_codigo = (select public.mi_docente_codigo()));

drop policy if exists derivaciones_crear_propias on public.derivaciones_dece;
create policy derivaciones_crear_propias on public.derivaciones_dece
  for insert to authenticated
  with check (
    docente_codigo = (select public.mi_docente_codigo())
    and confirmado_por_docente is true
    and exists (
      select 1 from public.estudiantes e
        join public.asignaciones a on a.curso = e.curso and a.paralelo = e.paralelo
       where a.docente_codigo = (select public.mi_docente_codigo())
         and e.codigo = derivaciones_dece.est
         and a.materia = derivaciones_dece.materia
    )
  );

-- ---------- destinatario de un envío ----------
-- Devuelve una fila solo si p_user_id es un docente activo que enseña p_materia a p_est.
-- Para 'dece' exige además que ese docente haya confirmado la derivación en los últimos 15 minutos:
-- una fila en derivaciones_dece del mismo docente, estudiante y materia, en estado 'solicitada'.
-- p_user_id DEBE salir de /auth/v1/user con el token ya verificado, nunca de la petición.
-- Solo la puede ejecutar service_role (n8n). Su resultado nunca se pasa al LLM.
create or replace function public.destinatario_envio(p_user_id uuid, p_est text, p_materia text, p_tipo text)
returns table (correo text, telefono text, canal_preferido text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_docente text;
  v_curso text;
begin
  select d.codigo, e.curso into v_docente, v_curso
    from public.docentes d
    join public.asignaciones a on a.docente_codigo = d.codigo
    join public.estudiantes e on e.curso = a.curso and e.paralelo = a.paralelo
   where d.user_id = p_user_id
     and e.codigo = p_est
     and a.materia = p_materia
     and not exists (select 1 from public.docente_perfil p where p.docente_codigo = d.codigo and not p.activo);

  if v_docente is null then
    return;
  end if;

  -- DECE solo por decisión humana reciente. ts lo pone la base: el cliente no puede fijarlo.
  if p_tipo = 'dece' and not exists (
    select 1 from public.derivaciones_dece x
     where x.docente_codigo = v_docente
       and x.est = p_est
       and x.materia = p_materia
       and x.estado = 'solicitada'
       and x.confirmado_por_docente
       and x.ts > now() - interval '15 minutes'
  ) then
    return;
  end if;

  if p_tipo = 'estudiante' then
    return query
      select c.correo, null::text, 'correo'::text
        from public.estudiante_contacto c
       where c.est = p_est;
  elsif p_tipo = 'representante' then
    return query
      select r.correo, r.telefono, r.canal_preferido
        from public.estudiante_representante er
        join public.representantes r on r.codigo = er.rep
       where er.est = p_est
         and r.acepta_avisos;
  elsif p_tipo in ('mentoria', 'coordinacion', 'dece') then
    -- Primero el contacto del curso; si no existe, el general (curso NULL).
    return query
      select pa.correo, pa.telefono, 'correo'::text
        from public.personal_apoyo pa
       where pa.rol = p_tipo
         and (pa.curso = v_curso or pa.curso is null)
       order by (pa.curso is null)
       limit 1;
  end if;
end;
$$;
revoke all on function public.destinatario_envio(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.destinatario_envio(uuid, text, text, text) to service_role;

commit;
