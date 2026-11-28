GO
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO
CREATE OR ALTER FUNCTION dbo.EsHabil(@Fecha date)
RETURNS bit
AS
BEGIN
    RETURN CASE WHEN ((DATEDIFF(day, '19000101', @Fecha) % 7 + 7) % 7) < 5
        AND NOT EXISTS (SELECT 1 FROM dbo.DiaNoHabil WHERE Fecha = @Fecha) THEN 1 ELSE 0 END;
END;
GO
CREATE OR ALTER FUNCTION dbo.QuintoDiaHabil(@Origen date)
RETURNS date
AS
BEGIN
    DECLARE @Dia date = @Origen, @Contados int = 0;
    WHILE @Contados < 5
    BEGIN
        SET @Dia = DATEADD(day, 1, @Dia);
        SET @Contados += dbo.EsHabil(@Dia);
    END;
    RETURN @Dia;
END;
GO
CREATE OR ALTER FUNCTION dbo.DiasHabilesRestantes(@Hoy date, @Limite date)
RETURNS int
AS
BEGIN
    IF @Limite IS NULL RETURN NULL;
    IF @Hoy >= @Limite RETURN 0;
    DECLARE @Dia date = @Hoy, @Contados int = 0;
    WHILE @Dia < @Limite
    BEGIN
        SET @Dia = DATEADD(day, 1, @Dia);
        SET @Contados += dbo.EsHabil(@Dia);
    END;
    RETURN @Contados;
END;
GO
CREATE OR ALTER VIEW dbo.CasoDocente
AS
SELECT c.*, COALESCE(a.DocenteCodigo, g.DocenteAsistencia) AS DocenteCodigo
FROM dbo.Caso c
JOIN dbo.Grupo g ON g.GrupoId = c.GrupoId
LEFT JOIN dbo.Asignacion a ON a.AsignacionId = c.AsignacionId;
GO
CREATE OR ALTER PROCEDURE dbo.CerrarCaso
    @CasoId bigint, @Docente char(6), @Motivo nvarchar(180)
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE dbo.Caso SET Estado = 'RECUPERADO', CerradoUtc = SYSUTCDATETIME(), MotivoCierre = @Motivo
    WHERE CasoId = @CasoId AND Estado = 'ABIERTO';
    IF @@ROWCOUNT = 0 RETURN;

    UPDATE dbo.Mensaje SET Estado = 'CANCELADO'
    WHERE CasoId = @CasoId AND Estado IN ('PENDIENTE','APROBADO')
        AND Tipo <> 'RECONOCIMIENTO';

    INSERT dbo.EventoCaso (CasoId, ActorDocente, Accion, EtapaId)
    SELECT CasoId, @Docente, 'RECUPERADO', EtapaId FROM dbo.Caso WHERE CasoId = @CasoId;

    DECLARE @Solicitud uniqueidentifier = NEWID();
    INSERT dbo.Mensaje (CasoId, SolicitudId, Tipo, EtapaDestino, Canal, TextoBorrador)
    VALUES (@CasoId, @Solicitud, 'RECONOCIMIENTO', 1, 'PANEL',
        N'Reconozca el esfuerzo del estudiante y anímelo a mantener su progreso.');
    INSERT dbo.EventoCaso (CasoId, MensajeId, ActorDocente, Accion, EtapaId)
    VALUES (@CasoId, CONVERT(bigint, SCOPE_IDENTITY()), @Docente, 'PROPUESTO', 1);
END;
GO
CREATE OR ALTER PROCEDURE api.Panel
    @Docente char(6), @Hoy date, @GrupoId int = NULL
AS
BEGIN
    SET NOCOUNT ON;
    IF @Hoy IS NULL THROW 51000, N'Se requiere fecha institucional.', 1;

    SELECT g.GrupoId, g.PeriodoId, g.Curso, g.Paralelo, a.AsignacionId, m.Nombre AS Materia,
        CONVERT(bit, CASE WHEN g.DocenteAsistencia = @Docente THEN 1 ELSE 0 END) AS GestionaAsistencia
    FROM dbo.Grupo g
    LEFT JOIN dbo.Asignacion a ON a.GrupoId = g.GrupoId AND a.DocenteCodigo = @Docente
    LEFT JOIN dbo.Materia m ON m.MateriaId = a.MateriaId
    WHERE (a.AsignacionId IS NOT NULL OR g.DocenteAsistencia = @Docente)
        AND (@GrupoId IS NULL OR g.GrupoId = @GrupoId)
    ORDER BY g.GrupoId, m.Nombre;

    SELECT c.CasoId, c.GrupoId, c.MatriculaId, est.Codigo AS EstudianteCodigo, est.Nombre,
        c.Tipo, c.Estado, etapa.Nombre AS Etapa, c.EtapaId, mat.Nombre AS Materia,
        n.Nota, t.Titulo AS Tarea, c.FechaOrigen, c.FechaLimite, c.MotivoCierre,
        CASE WHEN c.Estado = 'ABIERTO' THEN dbo.DiasHabilesRestantes(@Hoy, c.FechaLimite) END AS DiasHabilesRestantes,
        CONVERT(bit, CASE WHEN c.Estado = 'ABIERTO' AND @Hoy > c.FechaLimite THEN 1 ELSE 0 END) AS Vencido
    FROM dbo.CasoDocente c
    JOIN dbo.Matricula ma ON ma.MatriculaId = c.MatriculaId
    JOIN dbo.Estudiante est ON est.Codigo = ma.EstudianteCodigo
    JOIN dbo.Etapa etapa ON etapa.EtapaId = c.EtapaId
    LEFT JOIN dbo.Asignacion a ON a.AsignacionId = c.AsignacionId
    LEFT JOIN dbo.Materia mat ON mat.MateriaId = a.MateriaId
    LEFT JOIN dbo.NotaParcial n ON n.NotaId = c.NotaId
    LEFT JOIN dbo.Tarea t ON t.TareaId = c.TareaId
    WHERE c.DocenteCodigo = @Docente AND (@GrupoId IS NULL OR c.GrupoId = @GrupoId)
    ORDER BY c.CreadoUtc DESC, c.CasoId DESC;
END;
GO
CREATE OR ALTER PROCEDURE api.NotasDocente
    @Docente char(6), @AsignacionId int, @Quimestre tinyint = NULL, @Parcial tinyint = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SELECT n.NotaId, n.MatriculaId, e.Codigo, e.Nombre, n.Quimestre, n.Parcial, n.Nota
    FROM dbo.NotaParcial n
    JOIN dbo.Asignacion a ON a.AsignacionId = n.AsignacionId
    JOIN dbo.Matricula m ON m.MatriculaId = n.MatriculaId
    JOIN dbo.Estudiante e ON e.Codigo = m.EstudianteCodigo
    WHERE a.DocenteCodigo = @Docente AND a.AsignacionId = @AsignacionId
        AND (@Quimestre IS NULL OR n.Quimestre = @Quimestre)
        AND (@Parcial IS NULL OR n.Parcial = @Parcial)
    ORDER BY e.Codigo, n.Quimestre, n.Parcial;
END;
GO
CREATE OR ALTER PROCEDURE api.TareasDocente
    @Docente char(6), @AsignacionId int = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SELECT t.TareaId, t.AsignacionId, t.GrupoId, t.Titulo, t.FechaVencimiento
    FROM dbo.Tarea t JOIN dbo.Asignacion a ON a.AsignacionId = t.AsignacionId
    WHERE a.DocenteCodigo = @Docente AND (@AsignacionId IS NULL OR t.AsignacionId = @AsignacionId)
    ORDER BY t.FechaVencimiento DESC, t.TareaId DESC;
END;
GO
CREATE OR ALTER PROCEDURE api.EstudiantesGrupo
    @Docente char(6), @GrupoId int
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT EXISTS (SELECT 1 FROM dbo.Asignacion WHERE GrupoId = @GrupoId AND DocenteCodigo = @Docente)
        AND NOT EXISTS (SELECT 1 FROM dbo.Grupo WHERE GrupoId = @GrupoId AND DocenteAsistencia = @Docente)
        THROW 51001, N'Grupo fuera del docente.', 1;
    SELECT m.MatriculaId, e.Codigo, e.Nombre, m.FechaIngreso
    FROM dbo.Matricula m JOIN dbo.Estudiante e ON e.Codigo = m.EstudianteCodigo
    WHERE m.GrupoId = @GrupoId ORDER BY e.Codigo;
END;
GO
CREATE OR ALTER PROCEDURE api.DetalleCaso
    @Docente char(6), @CasoId bigint
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT EXISTS (SELECT 1 FROM dbo.CasoDocente WHERE CasoId = @CasoId AND DocenteCodigo = @Docente)
        THROW 51001, N'Caso fuera de la asignación del docente.', 1;

    SELECT m.MensajeId, m.Tipo, m.EtapaDestino, m.Canal, m.Estado,
        COALESCE(m.TextoAprobado, m.TextoBorrador, p.Texto) AS Texto, m.Variante, m.AprobadoPor,
        m.AprobadoUtc, m.FechaDespachoUtc
    FROM dbo.Mensaje m
    LEFT JOIN dbo.Plantilla p ON p.EtapaId = m.EtapaDestino AND p.Variante = m.Variante AND p.Tipo = m.Tipo
    WHERE m.CasoId = @CasoId ORDER BY m.MensajeId;
    SELECT EventoId, MensajeId, ActorDocente, Accion, EtapaId, FechaUtc
    FROM dbo.EventoCaso WHERE CasoId = @CasoId ORDER BY EventoId;
    SELECT p.EtapaId, p.Variante, p.Tipo, p.Texto
    FROM dbo.Plantilla p CROSS JOIN dbo.Caso c
    WHERE c.CasoId = @CasoId AND (
        (p.EtapaId = c.EtapaId + 1 AND c.Estado = 'ABIERTO')
        OR (p.EtapaId = 1 AND ((p.Tipo = 'RECORDATORIO' AND c.Estado = 'ABIERTO')
            OR (p.Tipo = 'RECONOCIMIENTO' AND c.Estado = 'RECUPERADO'))))
    ORDER BY p.EtapaId, p.Tipo, p.Variante;
END;
GO
CREATE OR ALTER PROCEDURE api.RegistrarNotaParcial
    @Docente char(6), @AsignacionId int, @MatriculaId int,
    @Quimestre tinyint, @Parcial tinyint, @Nota decimal(4,2), @Hoy date
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    SET ARITHABORT ON;
    DECLARE @Grupo int, @NotaId bigint, @CasoId bigint, @Resultado bigint;
    SELECT @Grupo = GrupoId FROM dbo.Asignacion WHERE AsignacionId = @AsignacionId AND DocenteCodigo = @Docente;
    IF @Grupo IS NULL THROW 51001, N'Asignación fuera del docente.', 1;
    IF @Hoy IS NULL THROW 51000, N'Se requiere fecha institucional.', 1;

    BEGIN TRANSACTION;
    SELECT @NotaId = NotaId FROM dbo.NotaParcial WITH (UPDLOCK, HOLDLOCK)
    WHERE MatriculaId = @MatriculaId AND AsignacionId = @AsignacionId AND Quimestre = @Quimestre AND Parcial = @Parcial;
    IF @NotaId IS NULL
    BEGIN
        INSERT dbo.NotaParcial (MatriculaId, AsignacionId, GrupoId, Quimestre, Parcial, Nota)
        VALUES (@MatriculaId, @AsignacionId, @Grupo, @Quimestre, @Parcial, @Nota);
        SET @NotaId = CONVERT(bigint, SCOPE_IDENTITY());
    END
    ELSE UPDATE dbo.NotaParcial SET Nota = @Nota WHERE NotaId = @NotaId;

    SELECT @CasoId = CasoId FROM dbo.Caso WITH (UPDLOCK, HOLDLOCK) WHERE NotaId = @NotaId AND Estado = 'ABIERTO';
    SET @Resultado = @CasoId;
    IF @Nota < 7 AND @CasoId IS NULL
    BEGIN
        INSERT dbo.Caso (GrupoId, MatriculaId, AsignacionId, NotaId, Tipo, FechaOrigen)
        VALUES (@Grupo, @MatriculaId, @AsignacionId, @NotaId, 'NOTA_BAJA', @Hoy);
        SET @Resultado = CONVERT(bigint, SCOPE_IDENTITY());
        INSERT dbo.EventoCaso (CasoId, ActorDocente, Accion, EtapaId) VALUES (@Resultado, @Docente, 'ABIERTO', 1);
    END;
    IF @Nota >= 7 AND @CasoId IS NOT NULL
        EXEC dbo.CerrarCaso @CasoId, @Docente, N'La nota parcial alcanzó el mínimo de aprobación.';
    COMMIT;
    SELECT @NotaId AS NotaId, @Resultado AS CasoId;
END;
GO
CREATE OR ALTER PROCEDURE api.RegistrarAsistencia
    @Docente char(6), @MatriculaId int, @Fecha date, @Estado varchar(20), @Hoy date
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    SET ARITHABORT ON;
    DECLARE @Grupo int, @CasoId bigint, @EstadoCaso varchar(12);
    SELECT @Grupo = g.GrupoId FROM dbo.Matricula m
    JOIN dbo.Grupo g ON g.GrupoId = m.GrupoId
    WHERE m.MatriculaId = @MatriculaId AND g.DocenteAsistencia = @Docente AND @Fecha >= m.FechaIngreso;
    IF @Grupo IS NULL THROW 51001, N'Asistencia fuera del grupo autorizado o fecha anterior al ingreso.', 1;
    IF @Hoy IS NULL OR @Fecha > @Hoy THROW 51000, N'Fecha de asistencia inválida.', 1;
    IF dbo.EsHabil(@Fecha) = 0 THROW 51000, N'La fecha es fin de semana, feriado o cierre del colegio.', 1;

    BEGIN TRANSACTION;
    IF EXISTS (SELECT 1 FROM dbo.Asistencia WITH (UPDLOCK, HOLDLOCK) WHERE MatriculaId = @MatriculaId AND Fecha = @Fecha)
        UPDATE dbo.Asistencia SET Estado = @Estado WHERE MatriculaId = @MatriculaId AND Fecha = @Fecha;
    ELSE
        INSERT dbo.Asistencia (MatriculaId, Fecha, Estado) VALUES (@MatriculaId, @Fecha, @Estado);

    SELECT @CasoId = CasoId, @EstadoCaso = Estado FROM dbo.Caso WITH (UPDLOCK, HOLDLOCK)
    WHERE MatriculaId = @MatriculaId AND FechaFalta = @Fecha;
    IF @Estado IN ('falta_justificada','falta_injustificada') AND @CasoId IS NULL
    BEGIN
        INSERT dbo.Caso (GrupoId, MatriculaId, FechaFalta, Tipo, FechaOrigen, FechaLimite)
        VALUES (@Grupo, @MatriculaId, @Fecha, 'FALTA', @Fecha, dbo.QuintoDiaHabil(@Fecha));
        SET @CasoId = CONVERT(bigint, SCOPE_IDENTITY());
        INSERT dbo.EventoCaso (CasoId, ActorDocente, Accion, EtapaId) VALUES (@CasoId, @Docente, 'ABIERTO', 1);
    END
    -- Solo hay un caso por falta (UX_Caso_Falta). Si se había cerrado porque el registro se corrigió
    -- y la falta vuelve a registrarse, se reabre ese caso con su plazo original.
    ELSE IF @Estado IN ('falta_justificada','falta_injustificada') AND @EstadoCaso = 'RECUPERADO'
    BEGIN
        UPDATE dbo.Caso SET Estado = 'ABIERTO', CerradoUtc = NULL, MotivoCierre = NULL
        WHERE CasoId = @CasoId;
        UPDATE dbo.Mensaje SET Estado = 'CANCELADO'
        WHERE CasoId = @CasoId AND Tipo = 'RECONOCIMIENTO' AND Estado IN ('PENDIENTE','APROBADO');
        INSERT dbo.EventoCaso (CasoId, ActorDocente, Accion, EtapaId)
        SELECT CasoId, @Docente, 'REABIERTO', EtapaId FROM dbo.Caso WHERE CasoId = @CasoId;
    END;
    IF @Estado IN ('presente','atraso') AND @CasoId IS NOT NULL
        EXEC dbo.CerrarCaso @CasoId, @Docente, N'Se corrigió el registro de asistencia.';
    COMMIT;
    SELECT @CasoId AS CasoId;
END;
GO
CREATE OR ALTER PROCEDURE api.CrearTarea
    @Docente char(6), @AsignacionId int, @Titulo nvarchar(150), @FechaVencimiento date
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Grupo int;
    SELECT @Grupo = GrupoId FROM dbo.Asignacion WHERE AsignacionId = @AsignacionId AND DocenteCodigo = @Docente;
    IF @Grupo IS NULL THROW 51001, N'Asignación fuera del docente.', 1;
    INSERT dbo.Tarea (AsignacionId, GrupoId, Titulo, FechaVencimiento)
    VALUES (@AsignacionId, @Grupo, @Titulo, @FechaVencimiento);
    SELECT CONVERT(bigint, SCOPE_IDENTITY()) AS TareaId;
END;
GO
CREATE OR ALTER PROCEDURE api.DetectarTareasPendientes
    @Docente char(6), @TareaId bigint, @Hoy date
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    SET ARITHABORT ON;
    DECLARE @Asignacion int, @Grupo int, @Vence date;
    DECLARE @Nuevos TABLE (CasoId bigint PRIMARY KEY, MatriculaId int);
    IF @Hoy IS NULL THROW 51000, N'Se requiere fecha institucional.', 1;

    BEGIN TRANSACTION;
    SELECT @Asignacion = t.AsignacionId, @Grupo = t.GrupoId, @Vence = t.FechaVencimiento
    FROM dbo.Tarea t WITH (UPDLOCK, HOLDLOCK)
    JOIN dbo.Asignacion a ON a.AsignacionId = t.AsignacionId
    WHERE t.TareaId = @TareaId AND a.DocenteCodigo = @Docente;
    IF @Grupo IS NULL THROW 51001, N'Tarea fuera de la asignación del docente.', 1;

    IF @Hoy > @Vence
    BEGIN
        DECLARE @Limite date = dbo.QuintoDiaHabil(@Vence);
        INSERT dbo.Caso (GrupoId, MatriculaId, AsignacionId, TareaId, Tipo, FechaOrigen, FechaLimite)
        OUTPUT inserted.CasoId, inserted.MatriculaId INTO @Nuevos
        SELECT @Grupo, m.MatriculaId, @Asignacion, @TareaId, 'SIN_ENTREGA', @Vence, @Limite
        FROM dbo.Matricula m
        LEFT JOIN dbo.Entrega e ON e.TareaId = @TareaId AND e.MatriculaId = m.MatriculaId
        WHERE m.GrupoId = @Grupo AND m.FechaIngreso <= @Vence
            AND (e.MatriculaId IS NULL OR e.FechaEntrega > @Limite)
            AND NOT EXISTS (SELECT 1 FROM dbo.Caso c WHERE c.TareaId = @TareaId AND c.MatriculaId = m.MatriculaId);

        INSERT dbo.EventoCaso (CasoId, ActorDocente, Accion, EtapaId)
        SELECT CasoId, NULL, 'ABIERTO', 1 FROM @Nuevos;
    END;
    COMMIT;
    SELECT CasoId, MatriculaId FROM @Nuevos;
END;
GO
CREATE OR ALTER PROCEDURE api.RegistrarEntrega
    @Docente char(6), @TareaId bigint, @MatriculaId int, @FechaEntrega date, @Hoy date,
    @MotivoAtraso varchar(12) = NULL, @NotaOriginal decimal(4,2) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    SET ARITHABORT ON;
    DECLARE @Asignacion int, @Grupo int, @Vence date, @Limite date, @CasoId bigint;
    IF @Hoy IS NULL OR @FechaEntrega IS NULL OR @FechaEntrega > @Hoy
        THROW 51000, N'Fecha de entrega inválida.', 1;

    BEGIN TRANSACTION;
    SELECT @Asignacion = t.AsignacionId, @Grupo = t.GrupoId, @Vence = t.FechaVencimiento
    FROM dbo.Tarea t WITH (UPDLOCK, HOLDLOCK)
    JOIN dbo.Asignacion a ON a.AsignacionId = t.AsignacionId
    WHERE t.TareaId = @TareaId AND a.DocenteCodigo = @Docente;
    IF @Grupo IS NULL THROW 51001, N'Tarea fuera de la asignación del docente.', 1;
    IF NOT EXISTS (SELECT 1 FROM dbo.Matricula
        WHERE MatriculaId = @MatriculaId AND GrupoId = @Grupo AND FechaIngreso <= @Vence AND FechaIngreso <= @FechaEntrega)
        THROW 51002, N'Matrícula inválida para la tarea.', 1;
    IF (@FechaEntrega <= @Vence AND @MotivoAtraso IS NOT NULL)
        OR (@FechaEntrega > @Vence AND @MotivoAtraso IS NULL)
        THROW 51002, N'El motivo de atraso se registra únicamente en entregas tardías.', 1;

    IF EXISTS (SELECT 1 FROM dbo.Entrega WHERE TareaId = @TareaId AND MatriculaId = @MatriculaId)
    BEGIN
        IF NOT EXISTS (SELECT 1 FROM dbo.Entrega WHERE TareaId = @TareaId AND MatriculaId = @MatriculaId
            AND FechaEntrega = @FechaEntrega AND ISNULL(MotivoAtraso,'') = ISNULL(@MotivoAtraso,''))
            THROW 51002, N'La fecha y el motivo de entrega registrados requieren revisión administrativa.', 1;

        UPDATE dbo.Entrega SET NotaOriginal = COALESCE(@NotaOriginal, NotaOriginal)
        WHERE TareaId = @TareaId AND MatriculaId = @MatriculaId;
    END
    ELSE
        INSERT dbo.Entrega (TareaId, MatriculaId, AsignacionId, GrupoId, FechaEntrega, MotivoAtraso, NotaOriginal)
        VALUES (@TareaId, @MatriculaId, @Asignacion, @Grupo, @FechaEntrega, @MotivoAtraso, @NotaOriginal);

    SELECT @CasoId = CasoId, @Limite = FechaLimite FROM dbo.Caso WITH (UPDLOCK, HOLDLOCK)
    WHERE TareaId = @TareaId AND MatriculaId = @MatriculaId;
    IF @CasoId IS NOT NULL AND @FechaEntrega <= @Limite
        EXEC dbo.CerrarCaso @CasoId, @Docente, N'Entrega registrada dentro del plazo de recuperación.';
    COMMIT;
    SELECT TareaId, MatriculaId, FechaEntrega, NotaOriginal, NotaAplicada
    FROM dbo.Entrega WHERE TareaId = @TareaId AND MatriculaId = @MatriculaId;
END;
GO
CREATE OR ALTER PROCEDURE api.CerrarSeguimiento
    @Docente char(6), @CasoId bigint
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    SET ARITHABORT ON;

    BEGIN TRANSACTION;
    IF NOT EXISTS (SELECT 1 FROM dbo.Caso WITH (UPDLOCK, HOLDLOCK) WHERE CasoId = @CasoId)
        OR NOT EXISTS (SELECT 1 FROM dbo.CasoDocente c WHERE c.CasoId = @CasoId AND c.DocenteCodigo = @Docente
            AND (c.Tipo = 'FALTA' OR (c.Tipo = 'SIN_ENTREGA' AND EXISTS
                (SELECT 1 FROM dbo.Entrega e WHERE e.TareaId = c.TareaId AND e.MatriculaId = c.MatriculaId))))
        THROW 51001, N'Caso fuera del docente o todavía sin evidencia de recuperación que pueda confirmar.', 1;
    EXEC dbo.CerrarCaso @CasoId, @Docente, N'El docente confirmó la recuperación.';
    COMMIT;
END;
GO
CREATE OR ALTER PROCEDURE api.ContextoBorrador
    @Docente char(6), @CasoId bigint, @Hoy date
AS
BEGIN
    SET NOCOUNT ON;
    IF @Hoy IS NULL THROW 51000, N'Se requiere fecha institucional.', 1;
    SELECT CASE WHEN c.Estado = 'RECUPERADO' THEN 'RECONOCIMIENTO'
                WHEN c.Tipo = 'NOTA_BAJA' THEN 'REFUERZO' ELSE c.Tipo END AS Situacion,
           CASE WHEN c.Estado = 'ABIERTO' THEN dbo.DiasHabilesRestantes(@Hoy, c.FechaLimite) END AS DiasHabilesRestantes,
           CONVERT(bit, CASE WHEN c.Estado = 'ABIERTO' AND @Hoy > c.FechaLimite THEN 1 ELSE 0 END) AS Vencido
    FROM dbo.CasoDocente c WHERE c.CasoId = @CasoId AND c.DocenteCodigo = @Docente;
END;
GO
CREATE OR ALTER PROCEDURE api.ProponerMensaje
    @Docente char(6), @CasoId bigint, @SolicitudId uniqueidentifier, @Tipo varchar(16),
    @Texto nvarchar(2000) = NULL, @Canal varchar(10) = 'PANEL'
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    SET ARITHABORT ON;
    DECLARE @Etapa tinyint, @EstadoCaso varchar(12), @Destino tinyint, @MensajeId bigint;

    BEGIN TRANSACTION;
    SELECT @Etapa = EtapaId, @EstadoCaso = Estado FROM dbo.Caso WITH (UPDLOCK, HOLDLOCK) WHERE CasoId = @CasoId;
    IF @Etapa IS NULL OR NOT EXISTS (SELECT 1 FROM dbo.CasoDocente WHERE CasoId = @CasoId AND DocenteCodigo = @Docente)
        THROW 51001, N'Caso fuera del docente.', 1;

    SELECT @MensajeId = MensajeId FROM dbo.Mensaje WHERE SolicitudId = @SolicitudId
        AND CasoId = @CasoId AND Tipo = @Tipo AND Canal = @Canal
        AND ISNULL(TextoBorrador,N'') = ISNULL(@Texto,N'');
    IF @MensajeId IS NOT NULL
    BEGIN
        COMMIT;
        SELECT @MensajeId AS MensajeId;
        RETURN;
    END;

    IF @Tipo = 'ESCALAMIENTO'
    BEGIN
        IF @EstadoCaso <> 'ABIERTO' OR @Etapa >= 5 OR @Texto IS NOT NULL OR @Canal NOT IN ('CORREO','TELEGRAM')
            THROW 51003, N'Etapa o canal inválidos para escalar el caso.', 1;
        SET @Destino = @Etapa + 1;
        IF EXISTS (SELECT 1 FROM dbo.Mensaje WHERE CasoId = @CasoId AND EtapaDestino = @Destino
            AND Estado IN ('PENDIENTE','APROBADO','DESPACHANDO'))
            THROW 51003, N'Ya hay una propuesta vigente para este paso.', 1;
    END
    ELSE
    BEGIN
        IF @Tipo NOT IN ('PLAN','RECORDATORIO','RECONOCIMIENTO')
            OR (@Canal = 'PANEL' AND NULLIF(TRIM(@Texto),N'') IS NULL)
            OR (@Canal <> 'PANEL' AND (@Tipo = 'PLAN' OR @Texto IS NOT NULL))
            OR (@EstadoCaso = 'ABIERTO' AND @Tipo = 'RECONOCIMIENTO')
            OR (@EstadoCaso = 'RECUPERADO' AND @Tipo <> 'RECONOCIMIENTO')
            THROW 51003, N'Tipo, texto o estado incompatibles con el borrador.', 1;
        SET @Destino = 1;
        IF @Canal <> 'PANEL' AND EXISTS (SELECT 1 FROM dbo.Mensaje
            WHERE CasoId = @CasoId AND Tipo = @Tipo AND Canal <> 'PANEL'
                AND Estado IN ('PENDIENTE','APROBADO','DESPACHANDO'))
            THROW 51003, N'Ya hay un aviso vigente para el estudiante.', 1;
    END;

    INSERT dbo.Mensaje (CasoId, SolicitudId, Tipo, EtapaDestino, Canal, TextoBorrador)
    VALUES (@CasoId, @SolicitudId, @Tipo, @Destino, @Canal, @Texto);
    SET @MensajeId = CONVERT(bigint, SCOPE_IDENTITY());
    INSERT dbo.EventoCaso (CasoId, MensajeId, ActorDocente, Accion, EtapaId)
    VALUES (@CasoId, @MensajeId, @Docente, 'PROPUESTO', @Destino);
    COMMIT;
    SELECT @MensajeId AS MensajeId;
END;
GO
CREATE OR ALTER PROCEDURE api.DecidirMensaje
    @Docente char(6), @CasoId bigint, @MensajeId bigint, @Decision varchar(10),
    @TextoEditado nvarchar(2000) = NULL, @Variante tinyint = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    SET ARITHABORT ON;
    DECLARE @Paso tinyint, @EstadoCaso varchar(12), @Destino tinyint, @Tipo varchar(16),
        @Borrador nvarchar(2000), @Accion varchar(24), @Canal varchar(10);
    IF @Decision IS NULL OR @Decision NOT IN ('APROBAR','DESCARTAR')
        THROW 51000, N'Decisión no válida.', 1;

    BEGIN TRANSACTION;
    SELECT @Paso = EtapaId, @EstadoCaso = Estado FROM dbo.Caso WITH (UPDLOCK, HOLDLOCK) WHERE CasoId = @CasoId;
    IF @Paso IS NULL OR NOT EXISTS (SELECT 1 FROM dbo.CasoDocente WHERE CasoId = @CasoId AND DocenteCodigo = @Docente)
        THROW 51001, N'Caso fuera del docente.', 1;

    SELECT @Destino = EtapaDestino, @Tipo = Tipo, @Borrador = TextoBorrador, @Canal = Canal FROM dbo.Mensaje
    WHERE CasoId = @CasoId AND MensajeId = @MensajeId AND Estado = 'PENDIENTE';
    IF @Destino IS NULL THROW 51003, N'El mensaje no está pendiente.', 1;

    IF @Decision = 'DESCARTAR'
    BEGIN
        UPDATE dbo.Mensaje SET Estado = 'DESCARTADO' WHERE MensajeId = @MensajeId;
        SET @Accion = 'DESCARTADO';
    END
    ELSE
    BEGIN
        IF (@EstadoCaso = 'ABIERTO' AND @Tipo = 'RECONOCIMIENTO')
            OR (@EstadoCaso = 'RECUPERADO' AND @Tipo <> 'RECONOCIMIENTO')
            THROW 51003, N'La recuperación cambió el estado del mensaje.', 1;
        IF @Canal <> 'PANEL' AND
            ((@Tipo = 'ESCALAMIENTO' AND @Destino <> @Paso + 1) OR @TextoEditado IS NOT NULL OR NOT EXISTS
                (SELECT 1 FROM dbo.Plantilla WHERE EtapaId = @Destino AND Variante = @Variante AND Tipo = @Tipo))
            THROW 51003, N'Seleccione una plantilla del aviso.', 1;
        IF @Canal = 'PANEL' AND (@Variante IS NOT NULL OR NULLIF(TRIM(COALESCE(@TextoEditado,@Borrador)),N'') IS NULL)
            THROW 51003, N'El mensaje interno requiere texto.', 1;
        UPDATE dbo.Mensaje SET Estado = 'APROBADO', AprobadoPor = @Docente,
            AprobadoUtc = SYSUTCDATETIME(), Variante = @Variante,
            TextoAprobado = CASE WHEN @Canal = 'PANEL' THEN COALESCE(@TextoEditado,@Borrador) END
        WHERE MensajeId = @MensajeId;
        SET @Accion = 'APROBADO';
    END;
    INSERT dbo.EventoCaso (CasoId, MensajeId, ActorDocente, Accion, EtapaId)
    VALUES (@CasoId, @MensajeId, @Docente, @Accion, @Destino);
    COMMIT;
END;
GO
CREATE OR ALTER PROCEDURE api.TomarAviso
    @CasoId bigint, @MensajeId bigint, @EnvioToken uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    SET ARITHABORT ON;
    DECLARE @Paso tinyint, @EstadoCaso varchar(12), @Destino tinyint, @Variante tinyint, @Tipo varchar(16);
    IF @EnvioToken IS NULL THROW 51000, N'Se requiere identificador de despacho.', 1;

    BEGIN TRANSACTION;
    SELECT @Paso = EtapaId, @EstadoCaso = Estado FROM dbo.Caso WITH (UPDLOCK, HOLDLOCK) WHERE CasoId = @CasoId;
    SELECT @Destino = EtapaDestino, @Variante = Variante, @Tipo = Tipo FROM dbo.Mensaje
    WHERE CasoId = @CasoId AND MensajeId = @MensajeId AND Canal <> 'PANEL' AND Estado = 'APROBADO';
    IF @EstadoCaso IS NULL OR @Destino IS NULL OR (@Tipo = 'ESCALAMIENTO' AND @Destino <> @Paso + 1)
        OR (@EstadoCaso = 'ABIERTO' AND @Tipo = 'RECONOCIMIENTO')
        OR (@EstadoCaso = 'RECUPERADO' AND @Tipo <> 'RECONOCIMIENTO')
        THROW 51003, N'Aviso no disponible para despacho.', 1;

    UPDATE dbo.Mensaje SET Estado = 'DESPACHANDO', EnvioToken = @EnvioToken WHERE MensajeId = @MensajeId;
    INSERT dbo.EventoCaso (CasoId, MensajeId, Accion, EtapaId)
    VALUES (@CasoId, @MensajeId, 'DESPACHANDO', @Destino);

    DECLARE @Texto nvarchar(300), @Canal varchar(10), @Representante char(7), @Estudiante char(7),
        @GrupoId int, @Rol varchar(25), @Correo varchar(254), @Telefono varchar(16);
    SELECT @Texto = p.Texto, @Canal = m.Canal, @GrupoId = c.GrupoId,
        @Rol = CASE WHEN @Destino = 1 THEN 'ESTUDIANTE' ELSE etapa.Nombre END,
        @Representante = CASE WHEN etapa.Nombre = 'REPRESENTANTE' THEN e.RepresentanteCodigo END,
        @Estudiante = CASE WHEN @Destino = 1 THEN e.Codigo END,
        -- Solo los avisos a la familia llevan su contacto.
        @Correo = CASE WHEN etapa.Nombre = 'REPRESENTANTE' THEN r.Correo END,
        @Telefono = CASE WHEN etapa.Nombre = 'REPRESENTANTE' THEN r.Telefono END
    FROM dbo.Mensaje m JOIN dbo.Plantilla p ON p.EtapaId = @Destino AND p.Variante = @Variante AND p.Tipo = @Tipo
    JOIN dbo.Etapa etapa ON etapa.EtapaId = @Destino
    JOIN dbo.Caso c ON c.CasoId = m.CasoId
    JOIN dbo.Matricula ma ON ma.MatriculaId = c.MatriculaId
    JOIN dbo.Estudiante e ON e.Codigo = ma.EstudianteCodigo
    JOIN dbo.Representante r ON r.Codigo = e.RepresentanteCodigo
    WHERE m.MensajeId = @MensajeId;
    COMMIT;
    SELECT @MensajeId AS MensajeId, @Canal AS Canal, @Rol AS Rol,
        @GrupoId AS GrupoId, @Representante AS RepresentanteCodigo, @Estudiante AS EstudianteCodigo, @Texto AS Texto,
        @Correo AS CorreoDestino, @Telefono AS TelefonoDestino;
END;
GO
CREATE OR ALTER PROCEDURE api.ConfirmarAviso
    @CasoId bigint, @MensajeId bigint, @EnvioToken uniqueidentifier, @Resultado varchar(12)
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    SET ARITHABORT ON;
    DECLARE @EstadoCaso varchar(12), @Destino tinyint, @EstadoMensaje varchar(15), @Tipo varchar(16);
    IF @Resultado IS NULL OR @Resultado NOT IN ('ENVIADO','SIMULADO','FALLO')
        THROW 51000, N'Resultado inválido.', 1;

    BEGIN TRANSACTION;
    SELECT @EstadoCaso = Estado FROM dbo.Caso WITH (UPDLOCK, HOLDLOCK) WHERE CasoId = @CasoId;
    SELECT @Destino = EtapaDestino, @EstadoMensaje = Estado, @Tipo = Tipo FROM dbo.Mensaje
    WHERE CasoId = @CasoId AND MensajeId = @MensajeId AND EnvioToken = @EnvioToken;
    IF @EstadoMensaje = @Resultado
    BEGIN
        COMMIT;
        RETURN;
    END;
    IF @EstadoMensaje IS NULL OR @EstadoMensaje <> 'DESPACHANDO'
        THROW 51003, N'Despacho ausente o ya finalizado.', 1;

    IF @Resultado = 'FALLO'
        UPDATE dbo.Mensaje SET Estado = CASE WHEN @EstadoCaso = 'ABIERTO' OR @Tipo = 'RECONOCIMIENTO' THEN 'APROBADO' ELSE 'CANCELADO' END,
            EnvioToken = NULL WHERE MensajeId = @MensajeId;
    ELSE
    BEGIN
        UPDATE dbo.Mensaje SET Estado = @Resultado, FechaDespachoUtc = SYSUTCDATETIME() WHERE MensajeId = @MensajeId;
        IF @Tipo = 'ESCALAMIENTO'
            UPDATE dbo.Caso SET EtapaId = @Destino WHERE CasoId = @CasoId AND Estado = 'ABIERTO';
    END;
    INSERT dbo.EventoCaso (CasoId, MensajeId, Accion, EtapaId)
    VALUES (@CasoId, @MensajeId, @Resultado, @Destino);
    COMMIT;
END;
GO
IF DATABASE_PRINCIPAL_ID(N'rol_backend_nextlink') IS NULL CREATE ROLE rol_backend_nextlink;
GO
GRANT EXECUTE ON OBJECT::api.Panel TO rol_backend_nextlink;
GRANT EXECUTE ON OBJECT::api.NotasDocente TO rol_backend_nextlink;
GRANT EXECUTE ON OBJECT::api.TareasDocente TO rol_backend_nextlink;
GRANT EXECUTE ON OBJECT::api.EstudiantesGrupo TO rol_backend_nextlink;
GRANT EXECUTE ON OBJECT::api.DetalleCaso TO rol_backend_nextlink;
GRANT EXECUTE ON OBJECT::api.RegistrarNotaParcial TO rol_backend_nextlink;
GRANT EXECUTE ON OBJECT::api.RegistrarAsistencia TO rol_backend_nextlink;
GRANT EXECUTE ON OBJECT::api.CrearTarea TO rol_backend_nextlink;
GRANT EXECUTE ON OBJECT::api.DetectarTareasPendientes TO rol_backend_nextlink;
GRANT EXECUTE ON OBJECT::api.RegistrarEntrega TO rol_backend_nextlink;
GRANT EXECUTE ON OBJECT::api.CerrarSeguimiento TO rol_backend_nextlink;
GRANT EXECUTE ON OBJECT::api.ContextoBorrador TO rol_backend_nextlink;
GRANT EXECUTE ON OBJECT::api.ProponerMensaje TO rol_backend_nextlink;
GRANT EXECUTE ON OBJECT::api.DecidirMensaje TO rol_backend_nextlink;
IF DATABASE_PRINCIPAL_ID(N'rol_despacho_nextlink') IS NULL CREATE ROLE rol_despacho_nextlink;
GO
GRANT EXECUTE ON OBJECT::api.TomarAviso TO rol_despacho_nextlink;
GRANT EXECUTE ON OBJECT::api.ConfirmarAviso TO rol_despacho_nextlink;
GO
