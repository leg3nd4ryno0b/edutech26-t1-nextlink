# Seguimiento Docente: alerta temprana académica con IA

**Equipo NextLink** · Track **T1, Problemáticas de la educación** · Hackatón EduTech n8n 2026, Eight Academy (Quito)

> Detectar a tiempo, actuar con un clic: la IA prepara el seguimiento y el docente decide.

## Problema

En Eight Academy, cuando un estudiante baja sus notas o acumula tareas pendientes, el docente tiene que hacer tres cosas:
1. Revisar a mano las calificaciones en la plataforma académica (Runachay).
2. Decidir a quién avisar: al estudiante, al tutor, a la coordinación académica, al representante o al DECE.
3. Redactar cada mensaje uno por uno.

Es trabajo repetitivo que se acumula con cada curso que tiene a cargo. Por eso las alertas llegan tarde o no llegan, y el estudiante pierde la oportunidad de recuperarse a tiempo.

Además, la normativa de evaluación del MinEduc exige actuar cuando una nota es **menor a 7,00/10**: notificar al representante y aplicar refuerzo pedagógico. Cumplirlo a mano para cada estudiante y cada materia consume horas del docente. *(Acuerdo MINEDEC-2026-00082-A; verificación del texto oficial en curso.)*

**Pregunta del track:** ¿qué impide que un estudiante aprenda, permanezca o se sienta bien en el colegio? → **Que nadie se entere a tiempo de que necesita ayuda.**

## Usuario

- **Usuario principal: el docente** de Eight Academy (Básica Superior y Bachillerato). Es quien detecta, aprueba y envía.
- **Beneficiario: el estudiante**, que recibe apoyo antes de reprobar.
- **Actores del flujo:** el representante, el tutor o mentor, la coordinación académica y el DECE. Reciben notificaciones; no necesitan otra plataforma.

## Evidencia

| Fuente | Qué encontramos | Estado |
|---|---|---|
| Entrevista D1 (docente, código anónimo) | _pendiente_ | 🟡 en curso hoy |
| Entrevista D2 (docente, código anónimo) | _pendiente_ | 🟡 en curso hoy |
| Sitio oficial de Eight Academy | Las notas, tareas, asistencia y comunicados a familias se manejan en Runachay | ✅ público |
| Normativa MinEduc | Con nota < 7,00 corresponde una alerta, avisar al representante y dar refuerzo | 🟡 verificando texto oficial |
| [Banco Mundial: ensayo aleatorizado en 4.000 escuelas de Guatemala](https://www.worldbank.org/en/brief/2025/10/30/guatemala-scalable-early-warning-systems-for-school-dropout-prevention) | Un sistema de alerta temprana redujo el abandono en la transición primaria-secundaria (≈4 % en escuelas asignadas), con un costo menor a USD 3 por estudiante | ✅ fuente oficial |

Las entrevistas se registran con códigos (D1, D2…), sin nombres, en `docs/entrevistas/`.

## Solución

Una **web para el docente** con un agente de IA en **n8n**:

1. **Detecta** a los estudiantes en riesgo: notas < 7,00, tareas pendientes o tendencia a la baja.
2. **Prepara** los mensajes y el plan de refuerzo. El docente **aprueba, edita o descarta** cada uno: la IA nunca envía sola.
3. **Escala** el caso por niveles. Cada nivel lo confirma el docente:

   **Preventivo → Alerta oficial (refuerzo + representante) → Mentoría → Coordinación académica → DECE**

   El DECE se activa solo por decisión humana, con una plantilla neutra y sin contenido sensible generado por IA.
4. **Detiene el flujo** cuando el estudiante se recupera: entrega sus tareas o sube la nota. Entonces propone un mensaje de reconocimiento.

Las interfaces del estudiante y del padre se reemplazan por **notificaciones** (correo o Telegram).

## Arquitectura

```mermaid
flowchart LR
    A[CSV de notas<br/>dataset ficticio] --> B[Web del docente]
    B -->|webhook| C[n8n · W1 Detección<br/>reglas + seudonimización]
    C --> D[AI Agent<br/>OpenAI]
    D --> E[(Google Sheets<br/>casos + bitácora)]
    E --> B
    B -->|docente aprueba| F[n8n · W2 Envío]
    F --> G[Correo / Telegram<br/>estudiante · representante · tutor · coordinación]
    B -->|nueva entrega o nota| H[n8n · W3 Re-evaluación]
    H -->|recuperado| I[Cierre + reconocimiento]
    H -->|sin mejora| J[Propone escalar<br/>docente confirma]
    J --> K[DECE<br/>solo decisión humana]
```

| Pieza | Tecnología |
|---|---|
| Interfaz del docente | Web (HTML/JS) |
| Automatización | n8n Cloud (workflows en `n8n/`) |
| IA | AI Agent de n8n + OpenAI |
| Datos de la demo | Dataset ficticio oficial de la hackatón (`data/`) |
| Registro de casos | Google Sheets |
| Notificaciones | Gmail / Telegram |

## Datos y privacidad

- **Solo datos sintéticos.** Usamos el dataset ficticio oficial (estudiantes EST-###). No usamos datos reales de estudiantes, familias ni docentes.
- **No accedemos a Runachay.** En un uso real, el colegio, que es el responsable de los datos según la LOPDP, autorizaría la carga de un CSV exportado o un convenio de API oficial.
- **Minimización:** la IA recibe solo el código del estudiante, la materia, las notas y los pendientes. Sin nombres.
- **Aprobación humana** en cada paso: no hay decisiones automatizadas sobre menores.
- **Sin datos sensibles del DECE en la IA.**

## Cómo correrlo

_En construcción._ Las instrucciones se completarán en el checkpoint 2.

## Equipo

| Integrante | Rol |
|---|---|
| Julián | n8n e integración |
| Cristopher | Problema, usuario, entrevistas y pitch |
| Isaac | Datos e interfaz web |
