# NextLink · Seguimiento Docente

> **Despliegue en Azure:** la base está en Azure SQL Database. Para la conexión, el firewall y la carga desde Cloud Shell, consulta [README.md](README.md). Los scripts de esta carpeta ya vienen sin `USE` ni `CREATE DATABASE`.

Base de datos para la demo del equipo NextLink en la Hackatón EduTech n8n 2026. El panel docente consulta los datos a través del backend. El backend es el único que se conecta a SQL Server y llama a n8n por webhook para preparar borradores.

```mermaid
flowchart TD
    P["Panel docente"] <-->|"Sesión docente y acciones"| B["Backend"]
    B <-->|"Procedimientos SQL"| S["SQL Server"]
    B <-->|"Contexto mínimo y borrador"| N["n8n"]
    B -->|"Aviso aprobado"| D["Correo o Telegram"]
```

## Arranque en SQL Server

Abra los archivos en SQL Server Management Studio (SSMS) y ejecute cada uno completo, en este orden. Los scripts están preparados para SQL Server 2019 o 2022 y se instalan en una base de desarrollo llamada `NextLinkSeguimiento`.

| Archivo | Resultado |
| --- | --- |
| `01_modelo.sql` | Crea las tablas, claves, restricciones, etapas, plantillas e índices. |
| `02_datos_sinteticos.sql` | Carga los datos normalizados del ZIP de la hackatón. |
| `03_backend.sql` | Crea los procedimientos para el panel, las reglas, las decisiones y el despacho, con permisos por rol de servicio. |
| `04_demo.sql` | Comprueba el flujo con avisos simulados y revierte los cambios. Cambie `@PersistirSituacionInicial` a `1` **después de probar** para conservar los tres casos de la demo listos para el panel. |

Para abrir el panel de la demo use **DOC-01**, grupo **1**, Matemática de **8vo EGB A** y la fecha de demostración **2025-11-10**. Configure la fecha fija en el backend de la demo. En operación normal, el backend pasa la fecha local de Quito (`America/Guayaquil`). Los eventos se registran en UTC.

## Datos y relaciones

| Entidad | Función y vínculo principal |
| --- | --- |
| `Periodo`, `Grupo`, `Matricula` | Identifican el año lectivo, curso, paralelo y estudiantes inscritos. |
| `Docente`, `Materia`, `Asignacion`, `Horario` | Relacionan al docente con la materia y el grupo. El horario original determina la asignación de cada nota. |
| `Estudiante`, `Representante` | Un representante puede corresponder a varios estudiantes. El origen incluye códigos de representante. `Representante` guarda además el correo y el teléfono de la familia. |
| `NotaParcial`, `Asistencia` | Una nota por matrícula, asignación, quimestre y parcial. Una asistencia por matrícula y fecha. |
| `Tarea`, `Entrega`, `DiaNoHabil` | Guardan fechas, entregas y excepciones al calendario hábil. La entrega conserva la nota original y calcula la nota aplicada. |
| `Caso`, `Etapa`, `EventoCaso` | Guardan la evidencia que originó la alerta, su etapa, su cierre y el historial de decisiones. |
| `Mensaje`, `Plantilla` | Guardan borradores, aprobación, descarte, plantillas y estado de despacho. |

Se cargan **240 estudiantes, 14 docentes, 204 representantes, 12 grupos, 84 asignaciones, 420 bloques de horario, 5.040 notas del 1er quimestre, 18.480 registros de asistencia y 3 feriados**. Los CSV son sintéticos y CC0. No se cargan las 5.040 notas del 2º quimestre que trae el CSV: en régimen Sierra ese quimestre empieza en febrero y los datos tienen corte en enero de 2026. `DiaNoHabil` incluye los feriados del 10 de octubre y del 3 y 4 de noviembre, los únicos días de lunes a viernes sin asistencia en el CSV. Se excluyeron pensiones, becas, diagnósticos, género y año de nacimiento del alcance de seguimiento. El origen no trae contactos: se añadieron un correo y un teléfono por representante. Los de REP-001, REP-002 y REP-003 (familias de EST-001, EST-002 y EST-003, los estudiantes de la demo) son correos reales del equipo para probar envíos; los demás usan el dominio reservado `example.com`, que no entrega correo. Los teléfonos (`+593990000001`…) son ficticios con formato de móvil de Ecuador. La base valida el formato de ambos y no admite correos repetidos. Para la demo se designó a DOC-01 como responsable de asistencia de 8vo EGB A. Los otros grupos quedan disponibles para que el colegio asigne responsables según su organización.

## Reglas de seguimiento

| Situación | Comportamiento |
| --- | --- |
| Nota inferior a 7 | Abre un caso para el docente de la materia cuando se registra o revisa esa nota parcial. La actualización de esa misma nota a 7 o más cierra el caso. |
| Tarea pendiente | Se detecta desde el día siguiente al vencimiento original. Cada caso toma el vencimiento original como inicio del plazo. |
| Falta | Una ausencia justificada o injustificada abre un caso de asistencia diaria para el responsable del grupo. Se recupera por corrección del registro o por confirmación del docente. Si la falta se vuelve a registrar después de corregirla, el caso se reabre con su plazo original. No se admite asistencia en fines de semana ni en fechas de `DiaNoHabil`. |
| Cinco días hábiles | Se cuentan desde el día hábil posterior a la falta o al vencimiento original, de lunes a viernes, omitiendo las fechas de `DiaNoHabil`. El quinto día todavía admite entregas. Inserte feriados y cierres del colegio antes de abrir casos, ya que la fecha límite se guarda al crearlos. |
| Entrega tardía por olvido | El docente registra el motivo `OLVIDO`. La nota aplicada es la menor entre la nota original y 7. Una entrega dentro de los cinco días cierra automáticamente la alerta. Si llega después, el docente puede confirmar el cierre cuando compruebe la recuperación. |
| Escalamiento | Docente → Mentoría → Coordinación académica → Representante → DECE. Cada paso requiere aprobación docente y confirmación de despacho. La plantilla DECE es única y de texto fijo. Los recordatorios y reconocimientos que se aprueben para el estudiante no cambian esa secuencia. |
| Recuperación | Cancela avisos pendientes o aprobados aún disponibles para despacho. Genera una propuesta de reconocimiento para el docente. |

Las filas históricas se cargan como registros académicos. El proceso de detección se ejecuta sobre los registros elegidos para seguimiento y las tareas activas que el backend revise. La demo usa los mismos tres casos que `data/demo/casos_demo.json` del paquete de datos: una nota real y una falta real del CSV ficticio, y un pendiente de una tarea simulada. No modifica ningún registro del CSV.

## Integración del panel y n8n

| Acción del backend | Procedimiento SQL |
| --- | --- |
| Cargar grupos, casos y contador | `api.Panel` |
| Consultar notas y estudiantes | `api.NotasDocente`, `api.EstudiantesGrupo` |
| Inspeccionar historial, avisos y plantillas | `api.DetalleCaso` |
| Registrar notas, asistencia, tareas y entregas | `api.RegistrarNotaParcial`, `api.RegistrarAsistencia`, `api.CrearTarea`, `api.RegistrarEntrega` |
| Revisar tareas vencidas | `api.TareasDocente`, `api.DetectarTareasPendientes` |
| Confirmar recuperación de asistencia o de una entrega fuera de plazo | `api.CerrarSeguimiento` |
| Generar y guardar un borrador | `api.ContextoBorrador`, `api.ProponerMensaje` |
| Aprobar, aprobar con edición o descartar | `api.DecidirMensaje` |
| Despachar avisos aprobados | `api.TomarAviso`, `api.ConfirmarAviso` |

1. El backend toma `@Docente` de la sesión autenticada. El navegador envía IDs de los recursos y la acción solicitada. SQL vuelve a comprobar la asignación en los procedimientos docentes. Configure el usuario SQL del backend con `rol_backend_nextlink`, y el proceso interno de avisos con `rol_despacho_nextlink`. Ambos roles reciben permisos de ejecución sobre sus procedimientos.
2. Para pedir un borrador, el backend obtiene el contexto de `api.ContextoBorrador` y lo envía al webhook autenticado de n8n. Por ejemplo, `{"situacion":"SIN_ENTREGA","diasHabilesRestantes":4,"vencido":false}`. El backend conserva el ID del caso y un UUID por solicitud. El webhook responde con texto para revisión, por ejemplo `{"texto":"Revisar la actividad pendiente y ofrecer apoyo para completarla."}`.
3. El backend guarda el texto de n8n únicamente en el panel. El docente puede editar el borrador antes de aprobarlo o descartarlo. Para correo y Telegram el docente elige una plantilla institucional neutra. Las notas, identificadores de estudiante, nombres y contactos quedan fuera del webhook; la nota numérica solo se devuelve en operaciones autorizadas del panel docente.
4. Cuando el docente aprueba un aviso externo, el proceso de despacho registra un token de intento y obtiene el texto aprobado. En los avisos a la etapa Representante, `api.TomarAviso` devuelve también `CorreoDestino` y `TelefonoDestino`; en los demás avisos esas columnas vienen vacías. El usuario del backend no puede leer los contactos directamente y nunca se envían a n8n para redactar. En demo confirma `SIMULADO`. Para un envío real, el backend debe resolver el destinatario en un directorio institucional y confirmar el resultado del proveedor. El campo `Rol` distingue estudiante, representante y destinatarios internos. Use `MensajeId` como clave estable de idempotencia si el proveedor lo permite. Confirme `FALLO` solo si el proveedor confirma que no aceptó el envío. Si el resultado queda incierto o un despacho ya estaba en curso al cerrarse el caso, concílielo con el proveedor antes de reintentar. Un despacho ya tomado puede haberse enviado antes del cierre.

[Webhook oficial de n8n](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.webhook/) · [CREATE PROCEDURE en Microsoft Learn](https://learn.microsoft.com/sql/t-sql/statements/create-procedure-transact-sql)

## Qué mostrar al jurado

Abra el panel de **Ana Salazar (DOC-01)** con fecha 10 de noviembre de 2025. Aparecen tres casos abiertos en la etapa Docente:

| Caso | Evidencia y acción | Resultado esperado |
| --- | --- | --- |
| **DEMO-01 · Se recupera** | EST-002 no entregó la tarea simulada que venció el viernes 7. El quinto día hábil es el viernes 14 (quedan 4). Apruebe un plan de refuerzo y registre la entrega del martes 11 con motivo `OLVIDO` y nota original 9. | Caso recuperado, nota aplicada 7 y reconocimiento pendiente de revisión. |
| **DEMO-02 · Escala** | EST-001 tiene 6,64 en Matemática (quimestre 1, parcial 1 del CSV). Apruebe el paso a Mentoría y simule el despacho. | Sigue abierto en Mentoría. |
| **DEMO-03 · Llega a DECE** | EST-003 faltó el 5 de noviembre según el CSV. El quinto día hábil es el miércoles 12 (quedan 2). Simule un recordatorio, que no cambia la etapa, y autorice uno a uno los cuatro pasos. | Sigue abierto y vencido en DECE. |

`04_demo.sql` recorre este guion y además comprueba que subir la nota de EST-001 a 7,20 cancela su recordatorio pendiente, y que una falta corregida y registrada otra vez reabre su caso.

## Verificación

Los cuatro scripts se ejecutaron en SQL Server 2022, tanto con `sqlcmd` como con la configuración de SSMS. `04_demo.sql` pasó todas sus comprobaciones y no dejó cambios con el valor predeterminado; con `@PersistirSituacionInicial = 1`, el panel devuelve los tres casos con las mismas fechas y días restantes que `casos_w1.csv`. También se comprobó que un usuario con `rol_backend_nextlink` solo puede ejecutar sus procedimientos y no puede leer las tablas (contactos incluidos) ni despachar avisos, que el aviso de DEMO-03 a la familia devuelve el correo de REP-003, y que la base rechaza correos mal escritos o repetidos y teléfonos sin formato internacional. La conexión real con el backend y con n8n debe validarse en el entorno del equipo.
