# Agente IA del docente: qué hace y cómo se prueba

Todo funciona con **datos ficticios**. Ningún mensaje sale sin que el docente escriba «confirmo».

## Qué cambió
Antes el agente respondía preguntas. Ahora **hace el trabajo**:

1. **Revisa por su cuenta** a los estudiantes en riesgo (los más graves primero).
2. Por cada estudiante, **un analista IA (gpt-5-mini) razona el caso** con las reglas del colegio y las normas, y **cita la fuente**: [KB-R1] plazo de 5 días, [KB-R5] mínimo 7, [ACUERDO-2026-00082-A] aviso a representantes con nota menor a 7, [LOPDP-39] minimización, [LOPDP-20] aprobación humana.
3. Decide el **siguiente paso**, arma un **plan personalizado de 2 semanas** y **redacta el correo** al representante.
4. Todo queda como **borrador**. El docente lo ve, lo **edita** si quiere y lo **aprueba** con «confirmo». Recién ahí sale por Gmail.

## Piezas en n8n
| Pieza | Qué hace | Estado |
|---|---|---|
| [SW-revision](https://nextlink.app.n8n.cloud/workflow/IMAaVix7x1F8gVJK) | Elige casos (regla fija) → la IA razona cada uno → guarda borradores | Publicado |
| [SW-borradores](https://nextlink.app.n8n.cloud/workflow/5ae421ntY8XBXY4y) | listar, ver, editar, descartar, aprobar (solo con «confirmo») | Publicado |
| [SW-enviar](https://nextlink.app.n8n.cloud/workflow/ADtuMb229E6VDwto) | Envía por Gmail con candados y registro | Publicado (Gmail sin conectar, queda "simulado") |
| Tabla `nl_borradores` | Borradores con razonamiento, citas, plan y mensaje | W0-siembra la vacía |
| [W-agente](https://nextlink.app.n8n.cloud/workflow/4lkNGqTplBMcrUmW) | Chat del docente con las herramientas `revisar_estudiantes` y `borradores` | Sin publicar |

## Guion de demo (chat de W-agente)
1. «Revisa a mis 3 estudiantes más críticos y prepárame todo» → resumen por EST con siguiente paso y citas (unos 30 segundos).
2. «Muéstrame el de EST-127» → razonamiento, plan de 2 semanas y correo completo.
3. «Cambia el mensaje de EST-127 para pedir reunión el lunes» → la IA reescribe el borrador.
4. «Confirmo, envía todos» → se envían los de esa revisión y quedan registrados.

## Probado (28-nov, datos ficticios)
- La revisión de 2 estudiantes tardó unos 22 s. EST-127 (promedio 3.19, 8 faltas, tarea vencida) y EST-015 (4.58, en baja) salieron con razonamiento citado, plan y correo al representante.
- Aprobar sin «confirmo» no envía nada. Con «confirmo» se envía y el borrador pasa a "simulado".
- Editar reemplaza el mensaje y lo deja como "editado" hasta que se confirme.
- Si la IA propone el DECE, no se redacta ningún mensaje: queda como "requiere decisión del docente".

## Usar tu propia clave de OpenAI (sin pegarla en el chat)
Hoy los modelos usan los créditos de OpenAI que trae n8n. Es el mismo gpt-5-mini por API. Para usar la clave del equipo:
1. En platform.openai.com › API keys, crea una clave.
2. En n8n › **Credentials** › **Create credential** › **OpenAI**, pega la clave ahí y guarda.
3. Abre el nodo **OpenAI (gpt-5-mini)** en W-agente y en SW-revision, y en **Credential** elige la nueva.
4. Guarda y vuelve a publicar SW-revision.

## Ley y riesgos (no es asesoría legal; fuente: resumen secundario del equipo)
- **Decisiones automatizadas sobre menores (LOPDP arts. 20-21, por verificar):** el diseño las evita. La IA solo propone, y cada envío necesita «confirmo» en código.
- **OpenAI procesa los datos fuera de Ecuador:** con datos ficticios no hay problema. Con datos reales harían falta un contrato de encargo, una base para la transferencia internacional y una evaluación de impacto (arts. 33-36, 42, 47).
- **DECE y datos sensibles:** quedan fuera de la IA. La plantilla es fija y la decisión es del docente.
- El Acuerdo 2026-00082-A viene de prensa especializada (Lexis). Verificarlo antes de presentarlo como oficial.
