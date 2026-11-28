# Base de datos de Seguimiento Docente (Supabase)

> **Es una propuesta fácil de adaptar.** Otra persona del equipo también está preparando la base. Antes de ejecutar nada, acuerden cuál se usa. Estos scripts están pensados para un **proyecto nuevo**: si ya existen tablas con estos nombres y otras columnas, no las modifican y pueden quitarles permisos a su app o dejar visibles columnas de más.

> **Estado:** los archivos SQL **no se han ejecutado** en ninguna base. Se revisaron leyéndolos. La primera prueba real es seguir esta guía y correr las verificaciones (03 y 06).

> **Solo datos sintéticos.** Las reglas del hackatón prohíben datos reales de estudiantes, familias o docentes. Solo hay códigos, correos `@example.com` y teléfonos que no se pueden marcar (`+593000...`). Antes de un uso real con docentes de Eight Academy hacen falta, como mínimo, la autorización del colegio y lo legal descrito en la documentación del proyecto.

## Archivos

| Orden | Archivo | Qué hace |
| --- | --- | --- |
| 1 | `01_esquema.sql` | Tablas, trigger que vincula cuenta y docente, permisos (RLS) y vistas |
| 2 | `02_datos_base.sql` | 7 materias, 14 docentes, 240 estudiantes, 84 asignaciones (**generado**) |
| 3 | `csv/notas.csv`, `csv/tareas.csv`, `csv/faltas.csv` | 5040 notas, 11760 tareas, 706 faltas (**generados**) |
| 4 | `03_verificar_permisos.sql` | Prueba los permisos y no deja nada |
| 5 | `04_contactos.sql` | Contactos, derivaciones a DECE y la función de destinatarios |
| 6 | `05_datos_contactos.sql` | Contactos sintéticos (**generado**) |
| 7 | `06_verificar_contactos.sql` | Prueba los permisos de los contactos y no deja nada |
| | `generar.mjs` | Genera los archivos marcados como **generados** |

## Quién puede hacer qué

| | `anon` (sin sesión) | `authenticated` (con sesión) | `service_role` |
| --- | --- | --- | --- |
| `docentes` | nada | leer su propia fila | solo administración |
| `materias`, `estudiantes`, `asignaciones`, `notas`, `tareas`, `faltas` | nada | leer lo de sus asignaciones | solo administración |
| `envios` | nada | leer y crear los suyos, de sus estudiantes | solo administración |
| `derivaciones_dece` | nada | leer y crear las suyas, confirmadas | solo administración |
| Tablas de contacto | nada | **nada** | solo administración |
| `destinatario_envio()` | nada | **nada** | n8n, solo para enviar |

Una cuenta sin docente vinculado puede iniciar sesión (si Supabase lo permite), pero ve **cero filas**.

`service_role` salta todos los permisos. Estos scripts no le quitan nada: lo que la limita es **dónde se guarda y en qué nodo se usa**.

Las tablas de contacto son `docente_perfil` (teléfono y `activo`), `representantes`, `estudiante_representante`, `estudiante_contacto` y `personal_apoyo` (solo contactos institucionales por rol).

`derivaciones_dece` **no tiene ni debe tener** notas de texto libre, diagnósticos ni campos de salud o psicológicos.

## Paso a paso

Los nombres de los menús de Supabase pueden cambiar un poco.

### 1. Crear el proyecto

1. Entra a <https://supabase.com>, crea una cuenta y pulsa **New project**.
2. Pon un nombre, elige una región y crea la contraseña de la base. Guárdala en un gestor de contraseñas. **No va en el repositorio ni en la web.**
3. Espera a que el proyecto termine de crearse.

### 2. Configurar el acceso (antes de crear usuarios)

En **Authentication**:

1. Proveedor **Email**: activado.
2. **Confirm email: ACTIVADO.** Es obligatorio. Si se apaga, cualquiera que conozca el correo de un docente puede registrarse como él y la base lo vinculará.
3. **Anonymous sign-ins** y los demás proveedores (Google, teléfono, etc.): desactivados.
4. Longitud mínima de contraseña: 8 o más. La web ya exige 8, pero quien manda es este ajuste.
5. **URL Configuration > Site URL:** la dirección de la web. El enlace de confirmación vuelve ahí.
6. **Allow new users to sign up: DESACTIVADO** (ver el paso 8).

Sobre el correo de Supabase: el servicio de correo incluido **solo envía a direcciones de los miembros de tu organización en Supabase** y tiene un límite muy bajo ([documentación](https://supabase.com/docs/guides/auth/auth-smtp)). Con `@example.com` no llega nada. Para la demo no se necesita correo: las cuentas se crean y confirman desde el panel (paso 7).

### 3. Ejecutar los SQL

En **SQL Editor > New query**, copia el contenido **completo** de cada archivo y pulsa **Run**, en este orden:

1. `01_esquema.sql`
2. `02_datos_base.sql`

Si el editor avisa de operaciones peligrosas (por ejemplo, por `drop policy`), lee el aviso: en un proyecto nuevo es lo esperado.

### 4. Importar los CSV

Para `notas`, `tareas` y `faltas`:

1. **Table Editor**, abre la tabla.
2. **Insert > Import data from CSV** y elige el archivo con el mismo nombre en `csv/`.
3. Revisa que los encabezados coincidan con las columnas y confirma.

No abras ni guardes los CSV con Excel: puede dañar las tildes y las fechas.

**`fecha_entrega` vacía debe quedar como NULL** (2665 filas de `tareas.csv`):

- Si la pantalla de importación muestra **Set empty cells as NULL** (o **Treat empty cells as NULL**), activa la opción e incluye `fecha_entrega`.
- Si aparece el error `invalid input syntax for type date: ""`, tu versión del panel no convierte las celdas vacías. Usa este rodeo en el SQL Editor:

  ```sql
  -- Antes de importar
  truncate public.tareas;
  alter table public.tareas alter column fecha_entrega type text;
  ```

  Importa `tareas.csv` y **enseguida** ejecuta:

  ```sql
  alter table public.tareas
    alter column fecha_entrega type date using nullif(fecha_entrega, '')::date;
  ```

Comprueba el resultado:

```sql
select (select count(*) from public.notas)  as notas,   -- 5040
       (select count(*) from public.tareas) as tareas,  -- 11760
       (select count(*) from public.faltas) as faltas,  -- 706
       (select count(*) from public.tareas where fecha_entrega is null) as sin_entrega;  -- 2665
```

La importación va por partes: si falla a la mitad puede quedar incompleta. Vacía esa tabla (`truncate public.notas;`, `public.tareas` o `public.faltas`) y repite.

### 5. Verificar los permisos

Pega **todo** `03_verificar_permisos.sql` en una consulta nueva y ejecútalo.

El SQL Editor puede avisar de **operaciones destructivas** en `03` y `06`: tienen `update` y `delete` de prueba. **Es lo esperado, porque todo termina en `rollback`.** Confirma solo si pegaste el archivo **completo**, con su `begin` y su `rollback`. Nunca ejecutes una parte seleccionada.

- Bien: aparece `TODAS LAS VERIFICACIONES DE PERMISOS PASARON`.
- Mal: aparece un error. Si empieza con `FALLA:`, dice qué permiso no se cumple. Ejecuta `rollback;` y no sigas hasta arreglarlo.

Prueba que DOC-01 ve sus 120 estudiantes y solo Matemática, que DOC-02 ve otros, que una cuenta sin docente ve 0 filas, que no se puede crear un envío de un estudiante ajeno y que `anon` no tiene acceso.

Como `docentes.user_id` apunta a `auth.users`, crea usuarios de prueba con uuid falsos **dentro de una transacción que termina en `rollback`**. No queda nada y no se envían correos. Lo único que puede quedar es un salto en la numeración de `envios.id`. Si tu proyecto tiene otros triggers sobre `auth.users`, también se disparan durante la prueba.

#### Después de cualquier cambio de esquema

**Las tablas y funciones que se creen después reciben los permisos por defecto de Supabase:** `anon` y `authenticated` pueden quedar con acceso, y una tabla creada por SQL puede quedar sin RLS. Por cada objeto nuevo, activa RLS, quita los permisos y concede solo lo necesario:

```sql
alter table public.mi_tabla enable row level security;
revoke all on table public.mi_tabla from public, anon, authenticated;
revoke all on function public.mi_funcion(text) from public, anon, authenticated;
```

Una vista nueva necesita además `with (security_invoker = true)`.

**Vuelve a ejecutar `03` después de cada cambio de esquema** (y `06` si usas contactos). Pero `03` no lo cubre todo: detecta tablas sin RLS y permisos de `anon` sobre tablas y vistas. **No revisa funciones ni secuencias nuevas, ni qué puede hacer `authenticated` con una tabla nueva.** Eso revísalo a mano.

### 6. Contactos

Ejecuta en orden: `04_contactos.sql`, `05_datos_contactos.sql` y `06_verificar_contactos.sql` (completo). El último debe mostrar `TODAS LAS VERIFICACIONES DE CONTACTOS PASARON`. Sobre el aviso de operaciones destructivas en `06`, ver el paso 5.

| Tabla | Filas |
| --- | --- |
| `docente_perfil` | 14 |
| `representantes` | 204 (185 aceptan avisos; los hermanos comparten representante) |
| `estudiante_representante` | 240 |
| `estudiante_contacto` | 240 |
| `personal_apoyo` | 8 (mentoría por cada uno de los 6 cursos, coordinación y DECE) |

Los códigos `REP-###` vienen del dataset. Todo lo demás (correos, teléfonos y `acepta_avisos`) es inventado. Los representantes con código terminado en 0 quedan en "no acepta avisos", salvo los de los cuatro estudiantes del escenario de demo, que siempre aceptan.

`06` revisa las cantidades exactas. Si agregas o cambias contactos, ajusta esos números.

### 7. Crear el usuario de la demo

No hace falta ningún correo real:

1. **Authentication > Users > Add user > Create new user**.
2. Correo: `doc01@example.com`.
3. Contraseña: **la escribe en ese momento la persona que va a usar la cuenta.** No la guardes en el repositorio ni la envíes por chat.
4. Marca **Auto Confirm User** y crea el usuario.

El trigger lo vincula. Compruébalo (debe decir `true`):

```sql
select codigo, user_id is not null as vinculado from public.docentes where codigo = 'DOC-01';
```

#### Usar otro correo para DOC-01

No es necesario para la demo. Si lo haces, **debe ser el buzón de un integrante del equipo, nunca el de un docente real.** Hazlo **antes** de crear la cuenta. En una consulta nueva (el correo se escribe solo allí, **nunca** en un archivo del repositorio):

```sql
update public.docentes
   set email = lower('CORREO_DE_UN_INTEGRANTE_DEL_EQUIPO'), user_id = null
 where codigo = 'DOC-01';
```

`user_id = null` desvincula la cuenta anterior, si la había. Cambiar solo el correo **no** quita el acceso a quien ya estaba vinculado.

#### Si la cuenta se creó antes de poner el correo

El trigger solo actúa al crear la cuenta confirmada o al confirmarla por primera vez. Si ya estaba confirmada, la administración puede vincularla así, **después de comprobar que la cuenta es de esa persona**:

```sql
update public.docentes d
   set user_id = u.id
  from auth.users u
 where d.codigo = 'DOC-01'
   and d.user_id is null
   and u.email_confirmed_at is not null
   and lower(u.email) = lower(d.email);
```

#### Quitar el acceso a un docente

```sql
update public.docentes set user_id = null where codigo = 'DOC-01';
```

Después, borra o bloquea el usuario en **Authentication > Users**. Si no, y si se vuelve a crear con ese correo, se vinculará de nuevo. `docente_perfil.activo = false` **solo bloquea los envíos**, no la lectura.

Para cambiar quién dicta una materia, cambia la fila en `asignaciones`.

### 8. Registro público: dejarlo desactivado

**Allow new users to sign up: DESACTIVADO.** Con docentes reales no se abre el registro: **la administración crea cada cuenta** en **Authentication > Users > Add user > Create new user**, marca **Auto Confirm User**, y el docente escribe su contraseña en persona. El trigger vincula la cuenta si el correo coincide con el de `docentes`.

**Por qué:** con el registro abierto, alguien que conozca el correo de un docente puede registrarlo primero **con su propia contraseña**. La cuenta queda sin confirmar. Si el docente abre el enlace de confirmación, la cuenta se confirma y se vincula, **y la contraseña sigue siendo la del intruso**: Supabase no la cambia cuando alguien se vuelve a registrar sobre una cuenta sin confirmar ([código de Supabase Auth](https://github.com/supabase/auth/blob/master/internal/api/signup.go), revisado el 27-nov-2026). Además, cualquiera podría crear cuentas (verían 0 filas) y gastar el límite de correos.

Con el registro desactivado, la pestaña "Activar mi cuenta" de la web responde "La activación en línea no está disponible. Contacta a la administración." Es lo esperado.

La web **no tiene** todavía recuperación de contraseña ni pantalla para aceptar invitaciones: el flujo "Invite user" de Supabase no sirve con ella tal como está.

### 9. Qué valores van en la web

En `lovable-correcciones/src/lib/auth.ts` (ver `lovable-correcciones/INSTRUCCIONES-AUTH.md`). Los encuentras en **Project Settings** (API / API Keys).

| Valor | ¿Va en la web? |
| --- | --- |
| URL del proyecto (`SUPABASE_URL`) | Sí. Es pública por diseño |
| Clave `anon` o `publishable` (`SUPABASE_ANON_KEY`) | Sí. Es pública por diseño; los datos los protege RLS |
| Clave `service_role` o `secret` (`sb_secret_...`) | **Nunca** en la web ni en el repositorio |
| Contraseña de la base | **Nunca** |

## Cómo verifica el agente (n8n) quién es el profesor

Para quien arma los workflows. La regla: **la identidad sale solo del token verificado.**

### Pasos

1. **Entrada:** la web llama a un nodo **Webhook** con `Authorization: Bearer <access_token>`. El **Chat Trigger no se usa para la web**. En el Webhook, configura los orígenes permitidos (CORS) con la dirección de la web y comprueba que el navegador pueda enviar la cabecera `Authorization`.
2. **Verificar el token:** nodo **HTTP Request**, llamado por ejemplo `Verificar usuario`.
   - `GET {SUPABASE_URL}/auth/v1/user`
   - Cabecera `apikey`: la clave anon.
   - Cabecera `Authorization`: por expresión, la que llegó. Ejemplo, si el nodo de entrada se llama `Webhook`: `{{ $('Webhook').first().json.headers.authorization }}`.
   - En **Options > Add option > Response**, activa **Include Response Headers and Status** y **Never Error**. Así el nodo entrega `statusCode` y `body`, y no se detiene con un 401. En el JSON del nodo queda:

     ```json
     "options": { "response": { "response": { "fullResponse": true, "neverError": true } } }
     ```

   - Después, un nodo **IF** con **las dos** condiciones unidas con **AND**:
     - Número: `{{ $json.statusCode }}` **is equal to** `200`
     - Texto: `{{ $json.body?.id }}` **is not empty**
   - La rama **false** va a **Respond to Webhook** con **401** y termina. Solo la rama **true** continúa.
   - **Never Error** cubre las respuestas HTTP de error, no los fallos de red. En **Settings** del nodo elige **On Error: Continue**, para que ese caso llegue al IF y también responda 401.
3. **Todas las lecturas de datos** van a `/rest/v1/...` con **el mismo token del usuario** más la clave anon. Así RLS aplica los permisos. **Sin `service_role`.**
   - `GET /rest/v1/mi_resumen?select=*`
   - `GET /rest/v1/mis_estudiantes?select=est,materia,curso,paralelo`
   - `GET /rest/v1/notas?select=materia,parcial,nota&est=eq.EST-001`
   - Si un parámetro viene del modelo, valídalo (`^EST-[0-9]{3}$`) y envíalo como *query parameter* del nodo, sin pegarlo en la URL.
   - La API de Supabase suele cortar cada respuesta en 1000 filas. Filtra o pagina.
4. **Código del docente:** `GET /rest/v1/docentes?select=codigo` con el token del usuario. RLS devuelve solo su fila. **Si llega vacío, responde 403.** **Nunca** tomes el código del cuerpo de la petición, del texto del chat ni de `$fromAI`.
5. **El token no pasa por la IA:**
   - A los subworkflows se les pasa **por expresión** (un campo de entrada definido por ti, nunca con `$fromAI`).
   - No va en el prompt del LLM, ni en el mensaje del agente, ni en la memoria, ni en las respuestas de herramientas.
   - No le pases al agente el elemento completo del Webhook (incluye las cabeceras). Dale solo el texto del mensaje.
   - El `sessionId` de la memoria empieza con el id del usuario verificado, para que nadie pueda leer la conversación de otro mandando un id ajeno. Ejemplo, con la respuesta completa del paso 2 el id está en `body.id`: `{{ $('Verificar usuario').first().json.body.id }}:{{ $('Webhook').first().json.body.sessionId }}`.
   - La web hoy envía `message`, `students` e `history`, sin `sessionId`. No uses `students` para decidir nada y trata `history` como texto no confiable.

### No guardar los tokens en las ejecuciones

n8n puede **guardar en el historial de ejecuciones** las cabeceras y datos de cada nodo, incluidos los tokens (y, en el envío, los correos). Un token sirve hasta que vence.

En **cada** workflow y subworkflow que los toque, en **Settings** del workflow:

- Save successful production executions: **Do not save**
- Save failed production executions: **Do not save**
- Save manual executions: **No**
- Save execution progress: **No**

En el JSON del workflow:

```json
"settings": {
  "saveDataSuccessExecution": "none",
  "saveDataErrorExecution": "none",
  "saveManualExecutions": false,
  "saveExecutionProgress": false
}
```

En un n8n propio también existen las variables `EXECUTIONS_DATA_SAVE_ON_SUCCESS=none`, `EXECUTIONS_DATA_SAVE_ON_ERROR=none`, `EXECUTIONS_DATA_SAVE_MANUAL_EXECUTIONS=false` y `EXECUTIONS_DATA_SAVE_ON_PROGRESS=false`.

Al depurar, no copies tokens en capturas, datos fijados (*pinned data*), registros ni mensajes de error. Revisa también los workflows de error y las herramientas de trazas de la IA. Antes de exportar un workflow, revisa que el JSON no tenga datos fijados.

### Envíos por correo (único uso de `service_role`)

Los correos no están al alcance del token del docente. Para enviar:

1. Verifica el token (paso 2). El `user_id` es `body.id` de la respuesta de `/auth/v1/user`: `{{ $('Verificar usuario').first().json.body.id }}`. **Nunca sale de la petición.**
2. El docente debe haber aprobado ese mensaje.
3. Nodo HTTP Request: `POST {SUPABASE_URL}/rest/v1/rpc/destinatario_envio`, con este cuerpo:

   ```json
   { "p_user_id": "<id verificado>", "p_est": "EST-001", "p_materia": "Matemática", "p_tipo": "representante" }
   ```

   `p_tipo`: `estudiante`, `representante`, `mentoria`, `coordinacion` o `dece`.

   **La clave `service_role` (o `sb_secret_...`) va solo en una credencial de n8n. Nunca la escribas en las cabeceras del nodo:** quedaría en el JSON exportado, y este repositorio es público.

   - **Opción recomendada:** en el nodo, **Authentication: Predefined Credential Type**, y **Credential Type: Supabase API**. En la credencial se llenan **Host** (la URL del proyecto, sin `/rest/v1`) y la clave secreta, en el campo **Service Role Secret** o **Secret Key** según la versión de n8n. La URL completa igual se escribe en el nodo. En n8n 2.49.8 esta credencial envía las cabeceras `apikey` y `Authorization: Bearer` con esa clave.
   - **Alternativa:** **Authentication: Generic Credential Type > Custom Auth**. El texto siguiente se escribe en la **credencial**, no en el nodo:

     ```json
     { "headers": { "apikey": "<clave>", "Authorization": "Bearer <clave>" } }
     ```

     Con una clave nueva `sb_secret_...`, usa solo `apikey`: `{ "headers": { "apikey": "<clave>" } }`. Si con la opción recomendada una clave `sb_secret_...` da error de autenticación, usa esta forma.

   **Ninguna cabecera del nodo puede contener la clave escrita a mano. Antes de exportar, busca `service_role`, `sb_secret` y `eyJ` en el JSON.** Si algo aparece, revísalo antes de subirlo: no puede haber claves secretas ni tokens de usuario. Si una clave secreta llegó a un archivo subido, cámbiala en Supabase: borrar el archivo no basta.

   Usa esa credencial **solo en este nodo**. Nunca para leer datos del agente y **nunca como herramienta del agente**.
4. Respuesta `[]`: **no envíes** (no es su estudiante o materia, la cuenta o el docente no valen, el representante no acepta avisos, falta una derivación a DECE reciente, o no hay contacto).
5. La respuesta trae `correo`, `telefono` y `canal_preferido`. Va **directo** al nodo de Gmail. **El nodo de Gmail nunca es una herramienta del agente y nunca toma destinatarios (Para, CC o CCO) de `$fromAI`.** **Los correos nunca se envían al LLM**, ni a la memoria, ni a la web, ni a `envios`.
6. Registra el envío en `envios` con **el token del docente** (no con `service_role`): `POST /rest/v1/envios` con `docente_codigo, est, materia, destinatario, texto, canal, estado`. En `texto` solo códigos. No envíes `id` ni `ts`. La base rechaza cualquier otro valor en estas columnas:

   | Columna | Valores permitidos |
   | --- | --- |
   | `destinatario` | `estudiante`, `representante`, `mentoria`, `coordinacion`, `dece` (es el tipo, no un correo ni un código) |
   | `canal` | `correo`, `whatsapp`, `telegram` (que un valor esté permitido no significa que el canal esté implementado) |
   | `estado` | `enviado` (el proveedor aceptó el mensaje), `fallido` (se intentó y lo rechazó o no respondió), `simulado` (demo: no se envió nada) |

   El docente no puede modificar un envío: regístralo **después** del intento, ya con su estado final.
7. **DECE:** solo por decisión humana. Cuando el docente lo confirme **él mismo**, registra la confirmación con **su token**: `POST /rest/v1/derivaciones_dece` con `{ "est", "docente_codigo", "materia", "confirmado_por_docente": true }`. Luego llama a la función con `p_tipo = "dece"`. **La base lo exige:** solo devuelve el contacto si hay una derivación de ese docente, estudiante y materia, en estado `solicitada`, creada hace **menos de 15 minutos**. Si pasaron más, el docente confirma otra vez. Durante esos 15 minutos la función no cuenta los envíos: el workflow debe evitar duplicados. Crear la derivación **nunca es una herramienta del agente**. El `W-aprobar.json` revisado el 27-nov-2026 rechaza los mensajes del DECE; no cambies eso sin acordarlo.

### Demo con Gmail: que nada llegue a terceros

La administración reescribe **todos los correos de contacto** como variantes de **un solo buzón del equipo**. En una consulta nueva del SQL Editor, reemplaza `CUENTA_DEL_EQUIPO` (las 3 veces) por la parte anterior a `@gmail.com`. **No guardes la dirección real en ningún archivo.**

```sql
begin;
update public.representantes
   set correo = 'CUENTA_DEL_EQUIPO+' || regexp_replace(split_part(correo, '@', 1), '^.*[+]', '') || '@gmail.com';
update public.estudiante_contacto
   set correo = 'CUENTA_DEL_EQUIPO+' || regexp_replace(split_part(correo, '@', 1), '^.*[+]', '') || '@gmail.com';
update public.personal_apoyo
   set correo = 'CUENTA_DEL_EQUIPO+' || regexp_replace(split_part(correo, '@', 1), '^.*[+]', '') || '@gmail.com';
commit;
```

- `rep001@example.com` pasa a `CUENTA_DEL_EQUIPO+rep001@gmail.com` y llega al buzón del equipo.
- **Después ejecuta `06_verificar_contactos.sql` otra vez:** falla si queda algún correo que no sea `@example.com` o una variante del mismo buzón. No puede saber si ese buzón es del equipo: **revisa tú la dirección** antes del primer envío.
- No cambia `docentes.email`, que es el correo de inicio de sesión.
- Volver a ejecutar `05` **no** deshace el cambio (no pisa filas). Para volver a los correos falsos:

  ```sql
  update public.representantes      set correo = regexp_replace(split_part(correo, '@', 1), '^.*[+]', '') || '@example.com';
  update public.estudiante_contacto set correo = regexp_replace(split_part(correo, '@', 1), '^.*[+]', '') || '@example.com';
  update public.personal_apoyo      set correo = regexp_replace(split_part(correo, '@', 1), '^.*[+]', '') || '@example.com';
  ```

- En Gmail, el campo "Para" sale **solo** de la función. Sin CC ni CCO tomados del mensaje o del modelo.
- **El nodo de Gmail nunca es una herramienta del agente y nunca toma destinatarios de `$fromAI`.** El agente solo redacta; el envío es un paso fijo del workflow, después de la aprobación del docente.

### WhatsApp (más adelante, no implementado)

Un mensaje de WhatsApp no trae el token del docente. Haría falta un vínculo **verificado** entre número y docente, y un diseño de autorización distinto. No se debe identificar a nadie solo porque diga quién es. No está implementado. Los teléfonos cargados son falsos y no se pueden marcar.

## Adaptar a otra base

Si el equipo usa otro esquema, esto es lo que los demás necesitan:

- **Web:** `GET /rest/v1/docentes?select=codigo` devuelve solo la fila propia o `[]`. Los nombres están en la constante `DOCENTE_SCHEMA` de `auth.ts`.
- **n8n (lectura):** las vistas `mis_estudiantes` y `mi_resumen` y las tablas con RLS. En `mi_resumen`, `tareas_vencidas` equivale a `pendientes` de `data/seed/resumen.csv` y `tareas_pendientes` son las que aún no vencen.
- **n8n (envío):** `destinatario_envio(p_user_id, p_est, p_materia, p_tipo)`.

## Volver a generar los datos

Desde la carpeta `repo-t1`:

```
node supabase/generar.mjs --dataset <ruta-al-dataset>
```

Lee `data/seed/` y del dataset solo `horarios.csv`, `docentes.csv` (código) y `estudiantes.csv` (código, curso, paralelo y código de representante). No tiene dependencias ni azar: da el mismo resultado cada vez. Opciones: `--seed <carpeta>` y `--out <carpeta>`.

Los scripts de datos (`02`, `05`) no pisan filas que ya existan. Para cargar datos corregidos hay que borrar antes las filas afectadas.

## Problemas comunes

| Problema | Qué revisar |
| --- | --- |
| El docente entra y ve "no está asignada" | ¿Correo igual en `docentes.email`? ¿Cuenta confirmada? ¿Se creó antes de poner el correo? (paso 7) |
| `violates foreign key constraint` al importar | Ejecuta antes `02_datos_base.sql` |
| `duplicate key` al importar | La tabla ya tiene datos: `truncate` de esa tabla y repite |
| "La activación en línea no está disponible" | Es lo esperado con el registro desactivado: la administración crea la cuenta (pasos 7 y 8) |
| `03` o `06` dejan la sesión en error | Ejecuta `rollback;` |
