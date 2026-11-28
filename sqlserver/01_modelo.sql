-- Azure SQL Database (también SQL Server 2019/2022). Ejecutar conectado a la base NextLinkSeguimiento; ver sqlserver/README.md.
GO
GO
GO
SET XACT_ABORT ON;
SET ANSI_NULLS ON;
SET ANSI_PADDING ON;
SET ANSI_WARNINGS ON;
SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON;
SET QUOTED_IDENTIFIER ON;
SET NUMERIC_ROUNDABORT OFF;
BEGIN TRANSACTION;

EXEC(N'CREATE SCHEMA api AUTHORIZATION dbo;');

CREATE TABLE dbo.Periodo (
    PeriodoId char(9) NOT NULL PRIMARY KEY
);
CREATE TABLE dbo.Docente (
    Codigo char(6) NOT NULL PRIMARY KEY,
    Nombre nvarchar(100) NOT NULL
);
CREATE TABLE dbo.Materia (
    MateriaId smallint NOT NULL PRIMARY KEY,
    Nombre nvarchar(90) NOT NULL UNIQUE
);
-- Contacto de la familia. Solo lo lee el proceso de despacho (api.TomarAviso); nunca va a n8n.
CREATE TABLE dbo.Representante (
    Codigo char(7) NOT NULL PRIMARY KEY,
    Correo varchar(254) NULL
        CHECK (Correo LIKE '%_@_%._%' AND Correo NOT LIKE '% %' AND Correo NOT LIKE '%@%@%'),
    Telefono varchar(16) NULL   -- formato E.164 de móvil de Ecuador: +5939XXXXXXXX
        CHECK (Telefono LIKE '+5939[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]')
);
CREATE UNIQUE INDEX UX_Representante_Correo ON dbo.Representante(Correo) WHERE Correo IS NOT NULL;
CREATE TABLE dbo.Estudiante (
    Codigo char(7) NOT NULL PRIMARY KEY,
    Nombre nvarchar(100) NOT NULL,
    RepresentanteCodigo char(7) NOT NULL REFERENCES dbo.Representante(Codigo)
);
CREATE TABLE dbo.Grupo (
    GrupoId int NOT NULL PRIMARY KEY,
    PeriodoId char(9) NOT NULL REFERENCES dbo.Periodo(PeriodoId),
    Curso nvarchar(20) NOT NULL,
    Paralelo varchar(8) NOT NULL,
    DocenteAsistencia char(6) NULL REFERENCES dbo.Docente(Codigo),
    UNIQUE (PeriodoId, Curso, Paralelo)
);
CREATE TABLE dbo.Matricula (
    MatriculaId int NOT NULL PRIMARY KEY,
    GrupoId int NOT NULL REFERENCES dbo.Grupo(GrupoId),
    EstudianteCodigo char(7) NOT NULL REFERENCES dbo.Estudiante(Codigo),
    FechaIngreso date NOT NULL,
    UNIQUE (GrupoId, EstudianteCodigo),
    UNIQUE (MatriculaId, GrupoId)
);
CREATE TABLE dbo.Asignacion (
    AsignacionId int NOT NULL PRIMARY KEY,
    GrupoId int NOT NULL REFERENCES dbo.Grupo(GrupoId),
    MateriaId smallint NOT NULL REFERENCES dbo.Materia(MateriaId),
    DocenteCodigo char(6) NOT NULL REFERENCES dbo.Docente(Codigo),
    UNIQUE (GrupoId, MateriaId),
    UNIQUE (AsignacionId, GrupoId)
);
CREATE INDEX IX_Asignacion_Docente ON dbo.Asignacion(DocenteCodigo, GrupoId);
CREATE TABLE dbo.Horario (
    GrupoId int NOT NULL,
    AsignacionId int NOT NULL,
    DiaSemana tinyint NOT NULL CHECK (DiaSemana BETWEEN 1 AND 7),
    HoraInicio time(0) NOT NULL,
    HoraFin time(0) NOT NULL,
    PRIMARY KEY (GrupoId, DiaSemana, HoraInicio),
    FOREIGN KEY (AsignacionId, GrupoId) REFERENCES dbo.Asignacion(AsignacionId, GrupoId),
    CHECK (HoraFin > HoraInicio)
);
CREATE TABLE dbo.NotaParcial (
    NotaId bigint IDENTITY PRIMARY KEY,
    MatriculaId int NOT NULL,
    AsignacionId int NOT NULL,
    GrupoId int NOT NULL,
    Quimestre tinyint NOT NULL CHECK (Quimestre BETWEEN 1 AND 2),
    Parcial tinyint NOT NULL CHECK (Parcial BETWEEN 1 AND 3),
    Nota decimal(4,2) NOT NULL CHECK (Nota BETWEEN 0 AND 10),
    UNIQUE (MatriculaId, AsignacionId, Quimestre, Parcial),
    UNIQUE (NotaId, MatriculaId, AsignacionId, GrupoId),
    FOREIGN KEY (MatriculaId, GrupoId) REFERENCES dbo.Matricula(MatriculaId, GrupoId),
    FOREIGN KEY (AsignacionId, GrupoId) REFERENCES dbo.Asignacion(AsignacionId, GrupoId)
);
CREATE INDEX IX_NotaParcial_Asignacion ON dbo.NotaParcial(AsignacionId, Quimestre, Parcial)
    INCLUDE (MatriculaId, Nota);
CREATE TABLE dbo.Asistencia (
    MatriculaId int NOT NULL REFERENCES dbo.Matricula(MatriculaId),
    Fecha date NOT NULL,
    Estado varchar(20) NOT NULL CHECK (Estado IN ('presente','atraso','falta_justificada','falta_injustificada')),
    PRIMARY KEY (MatriculaId, Fecha)
);
-- Feriados y cierres adicionales. Por defecto son hábiles lunes a viernes.
CREATE TABLE dbo.DiaNoHabil (
    Fecha date NOT NULL PRIMARY KEY,
    Motivo nvarchar(150) NOT NULL
);
CREATE TABLE dbo.Tarea (
    TareaId bigint IDENTITY PRIMARY KEY,
    AsignacionId int NOT NULL,
    GrupoId int NOT NULL,
    Titulo nvarchar(150) NOT NULL CHECK (LEN(Titulo) > 0),
    FechaVencimiento date NOT NULL,
    UNIQUE (TareaId, AsignacionId, GrupoId),
    FOREIGN KEY (AsignacionId, GrupoId) REFERENCES dbo.Asignacion(AsignacionId, GrupoId)
);
CREATE TABLE dbo.Entrega (
    TareaId bigint NOT NULL,
    MatriculaId int NOT NULL,
    AsignacionId int NOT NULL,
    GrupoId int NOT NULL,
    FechaEntrega date NOT NULL,
    MotivoAtraso varchar(12) NULL CHECK (MotivoAtraso IN ('OLVIDO','OTRO')),
    NotaOriginal decimal(4,2) NULL CHECK (NotaOriginal BETWEEN 0 AND 10),
    NotaAplicada AS CONVERT(decimal(4,2), CASE WHEN MotivoAtraso = 'OLVIDO' AND NotaOriginal > 7 THEN 7 ELSE NotaOriginal END) PERSISTED,
    PRIMARY KEY (TareaId, MatriculaId),
    FOREIGN KEY (TareaId, AsignacionId, GrupoId) REFERENCES dbo.Tarea(TareaId, AsignacionId, GrupoId),
    FOREIGN KEY (MatriculaId, GrupoId) REFERENCES dbo.Matricula(MatriculaId, GrupoId)
);
CREATE TABLE dbo.Etapa (
    EtapaId tinyint NOT NULL PRIMARY KEY,
    Nombre varchar(25) NOT NULL UNIQUE
);
INSERT dbo.Etapa (EtapaId, Nombre) VALUES
    (1,'DOCENTE'), (2,'MENTORIA'), (3,'COORDINACION'), (4,'REPRESENTANTE'), (5,'DECE');
CREATE TABLE dbo.Caso (
    CasoId bigint IDENTITY PRIMARY KEY,
    GrupoId int NOT NULL,
    MatriculaId int NOT NULL,
    AsignacionId int NULL,
    NotaId bigint NULL,
    TareaId bigint NULL,
    FechaFalta date NULL,
    Tipo varchar(12) NOT NULL CHECK (Tipo IN ('NOTA_BAJA','SIN_ENTREGA','FALTA')),
    Estado varchar(12) NOT NULL DEFAULT 'ABIERTO' CHECK (Estado IN ('ABIERTO','RECUPERADO')),
    EtapaId tinyint NOT NULL DEFAULT 1 REFERENCES dbo.Etapa(EtapaId),
    FechaOrigen date NOT NULL,
    FechaLimite date NULL,
    CreadoUtc datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
    CerradoUtc datetime2(3) NULL,
    MotivoCierre nvarchar(180) NULL,
    FOREIGN KEY (MatriculaId, GrupoId) REFERENCES dbo.Matricula(MatriculaId, GrupoId),
    FOREIGN KEY (NotaId, MatriculaId, AsignacionId, GrupoId) REFERENCES dbo.NotaParcial(NotaId, MatriculaId, AsignacionId, GrupoId),
    FOREIGN KEY (TareaId, AsignacionId, GrupoId) REFERENCES dbo.Tarea(TareaId, AsignacionId, GrupoId),
    FOREIGN KEY (MatriculaId, FechaFalta) REFERENCES dbo.Asistencia(MatriculaId, Fecha),
    CHECK ((Tipo = 'NOTA_BAJA' AND AsignacionId IS NOT NULL AND NotaId IS NOT NULL AND TareaId IS NULL AND FechaFalta IS NULL AND FechaLimite IS NULL)
        OR (Tipo = 'SIN_ENTREGA' AND AsignacionId IS NOT NULL AND NotaId IS NULL AND TareaId IS NOT NULL AND FechaFalta IS NULL AND FechaLimite IS NOT NULL)
        OR (Tipo = 'FALTA' AND AsignacionId IS NULL AND NotaId IS NULL AND TareaId IS NULL AND FechaFalta IS NOT NULL AND FechaFalta = FechaOrigen AND FechaLimite IS NOT NULL)),
    CHECK (FechaLimite IS NULL OR FechaLimite > FechaOrigen),
    CHECK ((Estado = 'ABIERTO' AND CerradoUtc IS NULL AND MotivoCierre IS NULL)
        OR (Estado = 'RECUPERADO' AND CerradoUtc IS NOT NULL AND MotivoCierre IS NOT NULL))
);
CREATE UNIQUE INDEX UX_Caso_NotaAbierta ON dbo.Caso(NotaId)
    WHERE NotaId IS NOT NULL AND Estado = 'ABIERTO';
CREATE UNIQUE INDEX UX_Caso_Tarea ON dbo.Caso(TareaId, MatriculaId) WHERE TareaId IS NOT NULL;
CREATE UNIQUE INDEX UX_Caso_Falta ON dbo.Caso(MatriculaId, FechaFalta) WHERE FechaFalta IS NOT NULL;
CREATE INDEX IX_Caso_Grupo ON dbo.Caso(GrupoId, AsignacionId, Estado);

CREATE TABLE dbo.Plantilla (
    EtapaId tinyint NOT NULL REFERENCES dbo.Etapa(EtapaId),
    Variante tinyint NOT NULL,
    Tipo varchar(16) NOT NULL,
    Texto nvarchar(300) NOT NULL,
    PRIMARY KEY (EtapaId, Variante, Tipo),
    CHECK ((EtapaId = 1 AND Tipo IN ('RECORDATORIO','RECONOCIMIENTO'))
        OR (EtapaId BETWEEN 2 AND 5 AND Tipo = 'ESCALAMIENTO' AND (EtapaId < 5 OR Variante = 1)))
);
INSERT dbo.Plantilla (EtapaId, Variante, Tipo, Texto) VALUES
    (1,1,'RECORDATORIO',N'Revisa tus actividades pendientes. Si necesitas ayuda, contacta a tu docente por el canal institucional.'),
    (1,2,'RECORDATORIO',N'Te invitamos a revisar tus actividades y conversar con tu docente si necesitas apoyo.'),
    (1,1,'RECONOCIMIENTO',N'Gracias por tu esfuerzo. Sigue trabajando con la misma constancia.'),
    (1,2,'RECONOCIMIENTO',N'Reconocemos tu compromiso con las actividades. Comunícate con tu docente si necesitas más apoyo.'),
    (2,1,'ESCALAMIENTO',N'Solicito una revisión de seguimiento escolar. Por favor, continúe por el canal institucional.'),
    (2,2,'ESCALAMIENTO',N'¿Podemos coordinar una revisión de seguimiento escolar por el canal institucional?'),
    (3,1,'ESCALAMIENTO',N'Solicito apoyo para coordinar un seguimiento escolar por el canal institucional.'),
    (3,2,'ESCALAMIENTO',N'Por favor, indique su disponibilidad para revisar un seguimiento escolar.'),
    (4,1,'ESCALAMIENTO',N'Le invitamos a conversar con el colegio sobre el seguimiento escolar. Por favor, contacte al docente por el canal institucional.'),
    (4,2,'ESCALAMIENTO',N'El colegio desea coordinar una conversación de seguimiento escolar. Por favor, indique su disponibilidad.'),
    (5,1,'ESCALAMIENTO',N'Se solicita una revisión de seguimiento escolar. Por favor, comuníquese con el docente por el canal institucional.');

CREATE TABLE dbo.Mensaje (
    MensajeId bigint IDENTITY PRIMARY KEY,
    CasoId bigint NOT NULL REFERENCES dbo.Caso(CasoId),
    SolicitudId uniqueidentifier NOT NULL UNIQUE,
    Tipo varchar(16) NOT NULL CHECK (Tipo IN ('PLAN','RECORDATORIO','RECONOCIMIENTO','ESCALAMIENTO')),
    EtapaDestino tinyint NOT NULL REFERENCES dbo.Etapa(EtapaId),
    Canal varchar(10) NOT NULL CHECK (Canal IN ('PANEL','CORREO','TELEGRAM')),
    TextoBorrador nvarchar(2000) NULL,
    TextoAprobado nvarchar(2000) NULL,
    Variante tinyint NULL,
    Estado varchar(15) NOT NULL DEFAULT 'PENDIENTE' CHECK (Estado IN
        ('PENDIENTE','APROBADO','DESCARTADO','CANCELADO','DESPACHANDO','ENVIADO','SIMULADO')),
    AprobadoPor char(6) NULL REFERENCES dbo.Docente(Codigo),
    AprobadoUtc datetime2(3) NULL,
    EnvioToken uniqueidentifier NULL,
    FechaDespachoUtc datetime2(3) NULL,
    CreadoUtc datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
    FOREIGN KEY (EtapaDestino, Variante, Tipo) REFERENCES dbo.Plantilla(EtapaId, Variante, Tipo),
    CHECK ((Tipo = 'ESCALAMIENTO' AND EtapaDestino BETWEEN 2 AND 5 AND Canal IN ('CORREO','TELEGRAM') AND TextoBorrador IS NULL AND TextoAprobado IS NULL)
        OR (Tipo IN ('RECORDATORIO','RECONOCIMIENTO') AND EtapaDestino = 1 AND Canal IN ('CORREO','TELEGRAM') AND TextoBorrador IS NULL AND TextoAprobado IS NULL)
        OR (Tipo <> 'ESCALAMIENTO' AND EtapaDestino = 1 AND Canal = 'PANEL' AND TextoBorrador IS NOT NULL AND Variante IS NULL)),
    CHECK (Estado NOT IN ('APROBADO','DESPACHANDO','ENVIADO','SIMULADO')
        OR (AprobadoPor IS NOT NULL AND AprobadoUtc IS NOT NULL
            AND ((Canal = 'PANEL' AND TextoAprobado IS NOT NULL) OR (Canal <> 'PANEL' AND Variante IS NOT NULL)))),
    CHECK ((Estado IN ('DESPACHANDO','ENVIADO','SIMULADO') AND Canal <> 'PANEL' AND EnvioToken IS NOT NULL)
        OR (Estado NOT IN ('DESPACHANDO','ENVIADO','SIMULADO') AND EnvioToken IS NULL)),
    CHECK ((Estado IN ('ENVIADO','SIMULADO') AND FechaDespachoUtc IS NOT NULL)
        OR (Estado NOT IN ('ENVIADO','SIMULADO') AND FechaDespachoUtc IS NULL))
);
CREATE INDEX IX_Mensaje_CasoEstado ON dbo.Mensaje(CasoId, Estado);
CREATE TABLE dbo.EventoCaso (
    EventoId bigint IDENTITY PRIMARY KEY,
    CasoId bigint NOT NULL REFERENCES dbo.Caso(CasoId),
    MensajeId bigint NULL REFERENCES dbo.Mensaje(MensajeId),
    ActorDocente char(6) NULL REFERENCES dbo.Docente(Codigo),
    Accion varchar(24) NOT NULL,
    EtapaId tinyint NOT NULL REFERENCES dbo.Etapa(EtapaId),
    FechaUtc datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME()
);
CREATE INDEX IX_EventoCaso_Caso ON dbo.EventoCaso(CasoId, EventoId);
COMMIT;
GO
