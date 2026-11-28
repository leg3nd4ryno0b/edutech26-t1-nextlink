-- Demo NextLink: los mismos tres casos que data/demo/casos_demo.json (paquete de datos de Isaac).
--   DEMO-01  EST-002  tarea simulada pendiente → entrega por olvido el 11-nov → RECUPERADO
--   DEMO-02  EST-001  nota real 6,64 (Matemática, Q1 P1)  → escala a Mentoría
--   DEMO-03  EST-003  falta real del 5-nov                 → escala hasta DECE y queda vencido
-- 0 ejecuta la prueba de extremo a extremo y revierte todos los cambios.
-- 1 conserva la situación inicial (tres casos abiertos) para conectarla al panel docente.
GO
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET ANSI_NULLS ON;
SET ANSI_PADDING ON;
SET ANSI_WARNINGS ON;
SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON;
SET QUOTED_IDENTIFIER ON;
SET NUMERIC_ROUNDABORT OFF;
DECLARE @PersistirSituacionInicial bit = 0;

BEGIN TRY
    BEGIN TRANSACTION;

    DECLARE @Docente char(6) = 'DOC-01', @Asignacion int = 1, @Grupo int = 1;
    DECLARE @Hoy date = '20251110', @Vence date = '20251107', @FechaFalta date = '20251105';
    DECLARE @Titulo nvarchar(150) = N'Demo NextLink: ejercicios de fracciones';
    DECLARE @M1 int, @M2 int, @M3 int, @M5 int;
    DECLARE @Tarea bigint, @CasoNota bigint, @CasoTarea bigint, @CasoFalta bigint, @NotaId bigint;
    IF EXISTS (SELECT 1 FROM dbo.Tarea WHERE AsignacionId = @Asignacion AND Titulo = @Titulo)
        THROW 51100, N'La situación inicial de la demo ya fue instalada.', 1;

    SELECT @M1 = MAX(CASE WHEN EstudianteCodigo = 'EST-001' THEN MatriculaId END),
           @M2 = MAX(CASE WHEN EstudianteCodigo = 'EST-002' THEN MatriculaId END),
           @M3 = MAX(CASE WHEN EstudianteCodigo = 'EST-003' THEN MatriculaId END),
           @M5 = MAX(CASE WHEN EstudianteCodigo = 'EST-005' THEN MatriculaId END)
    FROM dbo.Matricula WHERE GrupoId = @Grupo;
    IF @M1 IS NULL OR @M2 IS NULL OR @M3 IS NULL OR @M5 IS NULL
        THROW 51101, N'Faltan estudiantes de 8vo EGB A en la carga.', 1;

    -- Calendario: lunes a viernes menos los feriados de DiaNoHabil (10-oct, 3-nov y 4-nov).
    IF dbo.QuintoDiaHabil(@Vence) <> '20251114' OR dbo.DiasHabilesRestantes(@Hoy, '20251114') <> 4
        OR dbo.QuintoDiaHabil(@FechaFalta) <> '20251112' OR dbo.DiasHabilesRestantes(@Hoy, '20251112') <> 2
        OR dbo.QuintoDiaHabil('20251031') <> '20251111' OR dbo.EsHabil('20251104') <> 0
        THROW 51104, N'El calendario no saltó fines de semana o feriados.', 1;

    -- DEMO-02 · EST-001 conserva la nota 6.64 del CSV. Se activa explícitamente para seguimiento.
    SELECT @NotaId = NotaId FROM dbo.NotaParcial
    WHERE MatriculaId = @M1 AND AsignacionId = @Asignacion AND Quimestre = 1 AND Parcial = 1 AND Nota = 6.64;
    IF @NotaId IS NULL THROW 51101, N'Falta la nota de ejemplo del dataset.', 1;
    EXEC api.RegistrarNotaParcial @Docente, @Asignacion, @M1, 1, 1, 6.64, @Hoy;
    SELECT @CasoNota = CasoId FROM dbo.Caso WHERE NotaId = @NotaId AND Estado = 'ABIERTO';

    -- DEMO-01 · Tarea simulada que vence el viernes 7. El resto del curso entrega a tiempo; EST-002 no.
    EXEC api.CrearTarea @Docente, @Asignacion, @Titulo, @Vence;
    SELECT @Tarea = TareaId FROM dbo.Tarea WHERE Titulo = @Titulo AND AsignacionId = @Asignacion;
    INSERT dbo.Entrega (TareaId, MatriculaId, AsignacionId, GrupoId, FechaEntrega)
    SELECT @Tarea, MatriculaId, @Asignacion, @Grupo, @Vence
    FROM dbo.Matricula WHERE GrupoId = @Grupo AND MatriculaId <> @M2;
    EXEC api.DetectarTareasPendientes @Docente, @Tarea, @Hoy;
    EXEC api.DetectarTareasPendientes @Docente, @Tarea, @Hoy;
    SELECT @CasoTarea = CasoId FROM dbo.Caso WHERE TareaId = @Tarea AND MatriculaId = @M2;
    IF (SELECT COUNT(*) FROM dbo.Caso WHERE TareaId = @Tarea) <> 1
        THROW 51102, N'La tarea debe abrir un solo caso, incluso si se revisa dos veces.', 1;

    -- DEMO-03 · Falta real del CSV: EST-003 faltó el 5-nov. Se activa sin cambiar el registro.
    IF NOT EXISTS (SELECT 1 FROM dbo.Asistencia
        WHERE MatriculaId = @M3 AND Fecha = @FechaFalta AND Estado = 'falta_injustificada')
        THROW 51101, N'Falta la ausencia de ejemplo del dataset.', 1;
    EXEC api.RegistrarAsistencia @Docente, @M3, @FechaFalta, 'falta_injustificada', @Hoy;
    SELECT @CasoFalta = CasoId FROM dbo.Caso WHERE MatriculaId = @M3 AND FechaFalta = @FechaFalta;

    IF @CasoFalta IS NULL OR @CasoNota IS NULL OR @CasoTarea IS NULL
        THROW 51103, N'La demo requiere un caso de cada tipo.', 1;
    IF NOT EXISTS (SELECT 1 FROM dbo.Caso WHERE CasoId = @CasoTarea AND FechaOrigen = @Vence AND FechaLimite = '20251114')
        OR NOT EXISTS (SELECT 1 FROM dbo.Caso WHERE CasoId = @CasoFalta AND FechaOrigen = @FechaFalta AND FechaLimite = '20251112')
        THROW 51104, N'Las fechas límite no coinciden con casos_demo.json.', 1;

    DECLARE @NotasAjena TABLE (NotaId bigint, MatriculaId int, Codigo char(7), Nombre nvarchar(100),
        Quimestre tinyint, Parcial tinyint, Nota decimal(4,2));
    INSERT @NotasAjena EXEC api.NotasDocente 'DOC-02', @Asignacion, 1, 1;
    IF EXISTS (SELECT 1 FROM @NotasAjena) THROW 51105, N'Se devolvieron notas de otra asignación.', 1;
    EXEC api.Panel @Docente, @Hoy, @Grupo;

    IF @PersistirSituacionInicial = 1
    BEGIN
        COMMIT;
        PRINT 'Situación inicial guardada (DEMO-01, DEMO-02, DEMO-03). Panel: DOC-01, grupo 1, fecha 2025-11-10.';
        RETURN;
    END;

    DECLARE @Solicitud uniqueidentifier, @Mensaje bigint, @Token uniqueidentifier;

    -- DEMO-01 · Plan interno aprobado y entrega del martes 11 por olvido: nota 9,00 → 7,00 y recuperación.
    SET @Solicitud = NEWID();
    EXEC api.ProponerMensaje @Docente, @CasoTarea, @Solicitud, 'PLAN',
        N'Repasar fracciones equivalentes y completar dos ejercicios con el docente.';
    SELECT @Mensaje = MensajeId FROM dbo.Mensaje WHERE SolicitudId = @Solicitud;
    EXEC api.DecidirMensaje @Docente, @CasoTarea, @Mensaje, 'APROBAR',
        N'Repasar fracciones equivalentes y resolver tres ejercicios.';
    EXEC api.RegistrarEntrega @Docente, @Tarea, @M2, '20251111', '20251111', 'OLVIDO', 9.00;
    IF NOT EXISTS (SELECT 1 FROM dbo.Entrega WHERE TareaId = @Tarea AND MatriculaId = @M2 AND NotaAplicada = 7)
        THROW 51109, N'Una entrega tardía por olvido debe tener nota máxima 7.', 1;
    IF NOT EXISTS (SELECT 1 FROM dbo.Caso WHERE CasoId = @CasoTarea AND Estado = 'RECUPERADO' AND EtapaId = 1)
        THROW 51110, N'DEMO-01 debe quedar recuperado en la etapa Docente.', 1;

    -- DEMO-02 · El docente aprueba el paso a Mentoría; queda abierto tras el aviso simulado.
    SET @Solicitud = NEWID();
    SET @Token = NEWID();
    EXEC api.ProponerMensaje @Docente, @CasoNota, @Solicitud, 'ESCALAMIENTO', NULL, 'CORREO';
    SELECT @Mensaje = MensajeId FROM dbo.Mensaje WHERE SolicitudId = @Solicitud;
    EXEC api.DecidirMensaje @Docente, @CasoNota, @Mensaje, 'APROBAR', NULL, 1;
    EXEC api.TomarAviso @CasoNota, @Mensaje, @Token;
    EXEC api.ConfirmarAviso @CasoNota, @Mensaje, @Token, 'SIMULADO';
    IF NOT EXISTS (SELECT 1 FROM dbo.Caso WHERE CasoId = @CasoNota AND Estado = 'ABIERTO' AND EtapaId = 2)
        THROW 51107, N'DEMO-02 debe quedar abierto en Mentoría.', 1;

    -- DEMO-03 · Un recordatorio al estudiante no cambia la etapa. Luego, cuatro pasos hasta DECE.
    SET @Solicitud = NEWID();
    SET @Token = NEWID();
    EXEC api.ProponerMensaje @Docente, @CasoFalta, @Solicitud, 'RECORDATORIO', NULL, 'TELEGRAM';
    SELECT @Mensaje = MensajeId FROM dbo.Mensaje WHERE SolicitudId = @Solicitud;
    EXEC api.DecidirMensaje @Docente, @CasoFalta, @Mensaje, 'APROBAR', NULL, 1;
    EXEC api.TomarAviso @CasoFalta, @Mensaje, @Token;
    EXEC api.ConfirmarAviso @CasoFalta, @Mensaje, @Token, 'SIMULADO';
    IF NOT EXISTS (SELECT 1 FROM dbo.Caso WHERE CasoId = @CasoFalta AND EtapaId = 1)
        THROW 51112, N'El recordatorio al estudiante no cambia la etapa de escalamiento.', 1;

    DECLARE @Aviso TABLE (MensajeId bigint, Canal varchar(10), Rol varchar(25), GrupoId int,
        RepresentanteCodigo char(7), EstudianteCodigo char(7), Texto nvarchar(300),
        CorreoDestino varchar(254), TelefonoDestino varchar(16));
    DECLARE @Destino tinyint = 2;
    WHILE @Destino <= 5
    BEGIN
        SET @Solicitud = NEWID();
        SET @Token = NEWID();
        EXEC api.ProponerMensaje @Docente, @CasoFalta, @Solicitud, 'ESCALAMIENTO', NULL, 'CORREO';
        SELECT @Mensaje = MensajeId FROM dbo.Mensaje WHERE SolicitudId = @Solicitud;
        IF NOT EXISTS (SELECT 1 FROM dbo.Mensaje WHERE MensajeId = @Mensaje AND Estado = 'PENDIENTE' AND EtapaDestino = @Destino)
            THROW 51106, N'El aviso debe comenzar pendiente y avanzar de una etapa por vez.', 1;
        EXEC api.DecidirMensaje @Docente, @CasoFalta, @Mensaje, 'APROBAR', NULL, 1;
        DELETE @Aviso;
        INSERT @Aviso EXEC api.TomarAviso @CasoFalta, @Mensaje, @Token;
        -- Solo el aviso a la familia lleva contacto: el de REP-003 (EST-003) es un correo del equipo.
        IF (@Destino = 4 AND NOT EXISTS (SELECT 1 FROM @Aviso WHERE Rol = 'REPRESENTANTE'
                AND RepresentanteCodigo = 'REP-003' AND CorreoDestino = 'julismatias06@gmail.com'
                AND TelefonoDestino = '+593990000003'))
            OR (@Destino <> 4 AND EXISTS (SELECT 1 FROM @Aviso WHERE CorreoDestino IS NOT NULL OR TelefonoDestino IS NOT NULL))
            THROW 51115, N'El despacho debe entregar el contacto solo en el aviso al representante.', 1;
        EXEC api.ConfirmarAviso @CasoFalta, @Mensaje, @Token, 'SIMULADO';
        IF NOT EXISTS (SELECT 1 FROM dbo.Caso WHERE CasoId = @CasoFalta AND EtapaId = @Destino)
            THROW 51107, N'La etapa debe avanzar después de confirmar el despacho.', 1;
        SET @Destino += 1;
    END;
    IF NOT EXISTS (SELECT 1 FROM dbo.Caso WHERE CasoId = @CasoFalta AND Estado = 'ABIERTO' AND EtapaId = 5
        AND CONVERT(date, '20251119') > FechaLimite)
        THROW 51113, N'DEMO-03 debe quedar abierto y vencido en DECE el 19-nov.', 1;

    -- Comprobaciones adicionales (no forman parte del guion del panel).
    -- a) Subir la nota de EST-001 a 7,20 cierra DEMO-02 y cancela su recordatorio pendiente.
    SET @Solicitud = NEWID();
    EXEC api.ProponerMensaje @Docente, @CasoNota, @Solicitud, 'RECORDATORIO', N'Revisar el estado del refuerzo.';
    EXEC api.RegistrarNotaParcial @Docente, @Asignacion, @M1, 1, 1, 7.20, @Hoy;
    IF NOT EXISTS (SELECT 1 FROM dbo.Mensaje WHERE SolicitudId = @Solicitud AND Estado = 'CANCELADO')
        THROW 51108, N'La recuperación debe cancelar los mensajes pendientes.', 1;
    IF (SELECT COUNT(*) FROM dbo.Mensaje WHERE CasoId IN (@CasoTarea, @CasoNota)
        AND Tipo = 'RECONOCIMIENTO' AND Estado = 'PENDIENTE') <> 2
        THROW 51111, N'Las recuperaciones deben generar propuestas de reconocimiento.', 1;

    -- b) Una falta corregida y registrada otra vez reabre su caso.
    DECLARE @CasoReabierto bigint;
    EXEC api.RegistrarAsistencia @Docente, @M5, @Hoy, 'falta_injustificada', @Hoy;
    EXEC api.RegistrarAsistencia @Docente, @M5, @Hoy, 'presente', @Hoy;
    EXEC api.RegistrarAsistencia @Docente, @M5, @Hoy, 'falta_injustificada', @Hoy;
    SELECT @CasoReabierto = CasoId FROM dbo.Caso WHERE MatriculaId = @M5 AND FechaFalta = @Hoy AND Estado = 'ABIERTO';
    IF @CasoReabierto IS NULL
        OR EXISTS (SELECT 1 FROM dbo.Mensaje WHERE CasoId = @CasoReabierto AND Tipo = 'RECONOCIMIENTO' AND Estado = 'PENDIENTE')
        THROW 51114, N'Una falta registrada de nuevo debe reabrir el caso y cancelar el reconocimiento.', 1;

    EXEC api.DetalleCaso @Docente, @CasoFalta;
    EXEC api.Panel @Docente, '20251119', @Grupo;
    ROLLBACK;
    PRINT 'Prueba SQL completada. La simulación no envió avisos ni conservó cambios.';
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK;
    THROW;
END CATCH;
GO
