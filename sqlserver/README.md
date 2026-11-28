# Base académica en Azure SQL Database

Base de seguimiento docente de NextLink, desplegada en **Azure SQL Database** con la oferta gratuita de la suscripción *Azure for Students*. El backend (n8n) es el único que se conecta a la base. La web nunca se conecta directamente.

> **Solo datos sintéticos (CC0).** No hay datos reales de estudiantes, familias ni docentes.

## Conexión

| Dato | Valor |
| --- | --- |
| Servidor | `nextlink-francecentral-29921.database.windows.net` |
| Puerto | `1433` (TLS obligatorio) |
| Base de datos | `NextLinkSeguimiento` |
| Región | France Central |
| Grupo de recursos | `rg-nextlink` (suscripción *Azure for Students*) |
| Administrador | Cuenta Microsoft Entra de quien creó el servidor |
| Usuario del backend | `n8n_backend`, con los roles `rol_backend_nextlink` y `rol_despacho_nextlink` |

**Las contraseñas no van en este repositorio.** La del usuario `n8n_backend` vive solo en la credencial de n8n.

Notas sobre la región y el plan:

- *Azure for Students* solo permite cinco regiones: canadacentral, chilecentral, spaincentral, belgiumcentral y francecentral. Chile Central no ofrece la base gratuita, y Canada Central no aceptaba servidores nuevos.
- Con la oferta gratuita, cada mes hay 100.000 vCore‑segundos y 32 GB. Al agotarse, la base **se pausa hasta el mes siguiente**, y no genera cobros.
- Para ahorrar cómputo, cierra las herramientas conectadas (VS Code, SSMS) cuando no las uses. Así la base puede pausarse sola.

### Firewall

| Regla | Para qué |
| --- | --- |
| `AllowAzureServices` (0.0.0.0) | Servicios de Azure, incluida Cloud Shell |
| `CloudShell` | IP de la sesión de Cloud Shell usada en la carga inicial |

Para conectarte desde tu computadora, agrega tu IP en **Portal → servidor SQL → Redes**. Para n8n Cloud, agrega las IP de salida de n8n Cloud que publica la documentación de n8n. Usa el rango completo `0.0.0.0–255.255.255.255` solo de forma temporal, y solo con estos datos sintéticos.

## Conectar n8n

1. Habilita la autenticación SQL. El servidor se creó solo con Microsoft Entra:

   ```bash
   az sql server ad-only-auth disable -g rg-nextlink -n nextlink-francecentral-29921
   ```

2. Crea el usuario del backend. Elige tú la contraseña:

   ```sql
   CREATE USER n8n_backend WITH PASSWORD = '<contraseña fuerte>';
   ALTER ROLE rol_backend_nextlink ADD MEMBER n8n_backend;
   ALTER ROLE rol_despacho_nextlink ADD MEMBER n8n_backend;
   ```

   Con estos roles, el usuario solo puede ejecutar los procedimientos `api.*`. No puede leer las tablas directamente.

3. En n8n, crea la credencial **Microsoft SQL**:
   - Server: `nextlink-francecentral-29921.database.windows.net`
   - Database: `NextLinkSeguimiento`
   - User: `n8n_backend`
   - Port: `1433`
   - TLS: activado

4. Llama a los procedimientos desde el nodo **Microsoft SQL → Execute Query**. Por ejemplo: `EXEC api.Panel ...`. Los parámetros de cada uno están en `03_backend.sql`.

## Scripts

El modelo de datos, las reglas de seguimiento y el guion de la demo están en [`LEEME.md`](LEEME.md).

Ejecuta los scripts en este orden, conectado directamente a `NextLinkSeguimiento`.

| Archivo | Resultado |
| --- | --- |
| `01_modelo.sql` | Tablas, claves, restricciones, etapas, plantillas e índices |
| `02_datos_sinteticos.sql` | Datos normalizados del dataset ficticio de la hackatón |
| `03_backend.sql` | Procedimientos `api.*` y roles `rol_backend_nextlink` / `rol_despacho_nextlink` |
| `04_demo.sql` | Prueba de extremo a extremo que revierte sus cambios. Con `@PersistirSituacionInicial = 1` deja los tres casos de la demo |

Los scripts originales estaban escritos para SQL Server 2019/2022. Para Azure se quitaron `USE master`, `CREATE DATABASE` y `USE NextLinkSeguimiento`, porque Azure SQL Database no permite cambiar de base dentro de una conexión.

### Cargar desde cero (Azure Cloud Shell)

```bash
# sqlcmd (go-sqlcmd de Microsoft)
mkdir -p ~/bin && curl -sL https://github.com/microsoft/go-sqlcmd/releases/latest/download/sqlcmd-linux-amd64.tar.bz2 | tar xj -C ~/bin

S=nextlink-francecentral-29921.database.windows.net
for f in 01_modelo 02_datos_sinteticos 03_backend 04_demo; do
  ~/bin/sqlcmd -S $S -d NextLinkSeguimiento --authentication-method ActiveDirectoryDefault -b -i sqlserver/$f.sql || break
done
```

`ActiveDirectoryDefault` usa la sesión de Azure CLI, así que no hace falta escribir contraseñas.

## Verificación (carga del 28‑nov‑2026)

| Tabla | Filas | Tabla | Filas |
| --- | ---: | --- | ---: |
| Estudiante / Matricula | 240 / 240 | NotaParcial | 5.040 |
| Docente | 14 | Asistencia | 18.480 |
| Representante | 204 | Horario | 420 |
| Grupo | 12 | Asignacion | 84 |
| Materia | 7 | DiaNoHabil | 3 |
| Etapa | 5 | Plantilla | 11 |
| Caso | 3 | EventoCaso | 3 |

- **Procedimientos:** 17.
- **Prueba de la demo:** `04_demo.sql` pasó la prueba completa.
- **Casos de la demo:** quedaron 3 casos abiertos en la etapa Docente (NOTA_BAJA, SIN_ENTREGA y FALTA). Se ven con DOC‑01, grupo 1, en la fecha `2025-11-10`.

Para repetir la verificación:

```sql
SELECT t.name, SUM(p.rows) AS filas
FROM sys.tables t
JOIN sys.partitions p ON p.object_id = t.object_id AND p.index_id IN (0, 1)
GROUP BY t.name ORDER BY t.name;
```
