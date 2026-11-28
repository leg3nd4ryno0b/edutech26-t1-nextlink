import records from '@/data/students.json';
import { getToken } from '@/lib/auth';
export type Status = 'attention' | 'following' | 'recovered';
export type Student = Omit<(typeof records)[number], 'status'> & { status: Status };
export const students = records as Student[];
export const statusLabels: Record<Status, string> = { attention: 'Necesita atención', following: 'En seguimiento', recovered: 'Recuperado' };
export const subjects = ['Matemática', 'Lengua', 'Ciencias', 'Sociales', 'Inglés'];
export const stats = { attention: students.filter(s => s.status === 'attention').length, following: students.filter(s => s.status === 'following').length, recovered: students.filter(s => s.status === 'recovered').length };
// URLs públicas de webhook; nunca colocar claves ni credenciales aquí.
// WEBHOOK_CHAT_URL: URL del Chat Trigger de W-agente-web (opción "Embedded Chat").
export const WEBHOOK_CHAT_URL: string = 'https://nextlink.app.n8n.cloud/webhook/2d72bf99-5627-4d3f-91b4-7e7610c5dca6/chat';
// El agente puede tardar: consulta datos y la base de conocimiento antes de responder.
// Primera consulta del día: Azure SQL despierta en ~60 s y el agente suma su razonamiento.
export const CHAT_TIMEOUT_MS = 120000;
export async function postWebhook(url: string, body: object, timeoutMs = CHAT_TIMEOUT_MS): Promise<unknown> {
  if (!url) throw new Error('Webhook sin configurar');
  const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) throw new Error(`n8n ${response.status}: ${await response.text()}`);
  const text = await response.text();
  if (!text) return null;
  try { return JSON.parse(text); } catch { return text; }
}
// Un identificador de conversación por pestaña: la memoria del agente no se mezcla entre docentes.
let chatSessionId = '';
export function getChatSessionId(): string {
  if (!chatSessionId) chatSessionId = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `s-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return chatSessionId;
}
// Formato del Chat Trigger de n8n. El token viaja en metadata y n8n lo valida antes de usar el agente.
export function buildChatRequest(question: string) {
  const token = getToken();
  return { action: 'sendMessage', sessionId: getChatSessionId(), chatInput: question, ...(token ? { metadata: { token } } : {}) };
}
export function readChatReply(result: unknown): string {
  const first = Array.isArray(result) ? result[0] : result;
  if (typeof first === 'string') return first;
  if (first && typeof first === 'object') {
    const obj = first as Record<string, unknown>;
    const value = obj['output'] ?? obj['reply'] ?? obj['text'];
    if (typeof value === 'string') return value;
  }
  return '';
}
export function localReply(question: string): string {
  if (/plan|8.º|8°/i.test(question)) return 'Para 8.º A, prioriza a EST-001 y EST-003.\n\n1. Conversa con cada estudiante para identificar dificultades.\n2. Propón una actividad de refuerzo de 15 minutos en Matemática y Ciencias.\n3. Revisa las entregas y la asistencia durante los próximos 5 días.\n4. Evalúa el progreso al finalizar la semana.\n\nEST-009 está mejorando; mantén su seguimiento.';
  if (/recordatorio|mensaje/i.test(question)) return 'Borrador para el representante de EST-001:\n\n«Queremos acompañar el progreso académico de su representado. Hemos observado dificultades en Matemática y 3 faltas. ¿Podemos coordinar una conversación para acordar un plan de apoyo?»\n\nEste borrador no se ha enviado. Puedes revisar los mensajes preparados en Por aprobar.';
  return 'Hoy necesitan atención 5 estudiantes. Prioriza:\n\n• EST-004: 5,4 en Matemática; rendimiento bajando.\n• EST-002: 5,8 en Lengua y Literatura y 2 faltas.\n• EST-001: 6,2 en Matemática y 3 faltas.\n• EST-003: 4 faltas y 6,5 en Ciencias Naturales.\n• EST-005: entregas pendientes en Estudios Sociales.\n\nSugiero empezar por una conversación breve y acordar un objetivo para los próximos 5 días.';
}
// Borradores: los de ejemplo son locales; los de n8n vienen de SW-revision (tabla nl_borradores).
export type Draft = { id: string; code: string; recipient: string; reason: string; text: string; source?: 'local' | 'n8n'; estado?: string; plan?: string; razonamiento?: string; citas?: string };

// ---------------------------------------------------------------------------
// API única de la web en n8n (workflow W-web-api): POST /webhook/sd/web con el token de W-login.
// panel y detalle leen la base Azure SQL (api.Panel, api.DetalleCaso). La web nunca se conecta a SQL.
// borradores, aprobar, editar, descartar y revisar usan SW-borradores y SW-revision.
// Se puede cambiar con la variable de entorno VITE_N8N_API_URL. Vacía = modo demostración local.
const ENV = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
export const WEBHOOK_API_URL: string = ENV['VITE_N8N_API_URL'] ?? 'https://nextlink.app.n8n.cloud/webhook/sd/web';
// Azure SQL serverless tarda ~60 s en despertar en la primera consulta.
export const API_TIMEOUT_MS = 90000;
// SW-revision razona cada estudiante con IA (unos 10 s por estudiante).
export const REVISION_TIMEOUT_MS = 150000;
export class SessionExpiredError extends Error {}
export function isApiEnabled(url = WEBHOOK_API_URL): boolean { return Boolean(url) && Boolean(getToken()); }
export async function callApi<T = Record<string, unknown>>(accion: string, body: object = {}, timeoutMs = API_TIMEOUT_MS, url = WEBHOOK_API_URL): Promise<T> {
  const token = getToken();
  if (!url || !token) throw new Error('API sin configurar');
  const result = await postWebhook(url, { ...body, accion, token }, timeoutMs);
  const data = (result && typeof result === 'object' ? result : {}) as { ok?: unknown; error?: unknown; mensaje?: unknown };
  if (data.ok !== true) {
    if (data.error === 'sesion') throw new SessionExpiredError(String(data.mensaje ?? 'Sesión vencida'));
    throw new Error(typeof data.error === 'string' ? data.error : 'n8n no confirmó la acción');
  }
  return result as T;
}

export type Grupo = { grupo_id: number; curso: string; paralelo: string; materia: string | null; asignacion_id: number | null; gestiona_asistencia: boolean };
export type Caso = { caso_id: string; grupo_id: number; est: string; tipo: string; estado: string; etapa: string; etapa_id: number; materia: string | null; nota: number | null; tarea: string | null; fecha_origen: string | null; fecha_limite: string | null; dias_habiles_restantes: number | null; vencido: boolean; motivo_cierre: string | null };
export type Panel = { docente: string; hoy: string; grupos: Grupo[]; casos: Caso[] };
export type DetalleCaso = { caso_id: string; mensajes: { mensaje_id: number; tipo: string; etapa_destino: number; canal: string; estado: string; texto: string | null }[]; eventos: { evento_id: number; accion: string; etapa_id: number; fecha_utc: string; actor: string | null }[]; plantillas: { etapa_id: number; variante: string; tipo: string; texto: string }[] };
export const ETAPAS = ['Docente', 'Mentoría', 'Coordinación académica', 'Representante', 'DECE'];
// Fecha de la demo en la base: los tres casos de la demo están abiertos al 10 de noviembre de 2025.
export const DEMO_HOY = ENV['VITE_DEMO_HOY'] ?? '2025-11-10';

export function fetchPanel(hoy = DEMO_HOY): Promise<Panel> { return callApi<Panel>('panel', { hoy }); }
export function fetchDetalle(casoId: string): Promise<DetalleCaso> { return callApi<DetalleCaso>('detalle', { caso_id: casoId }); }
// Notas del quimestre por estudiante (api.NotasDocente vía W-web-api, acción "notas"). Solo códigos EST.
export type NotaEstudiante = { est: string; p1: number | null; p2: number | null; p3: number | null; promedio: number | null };
export type Notas = { asignacion_id: number; quimestre: number; estudiantes: NotaEstudiante[]; asistencia_disponible?: boolean };
export function fetchNotasEstudiante(asignacionId: number, est?: string, quimestre = 1): Promise<Notas> { return callApi<Notas>('notas', { asignacion_id: asignacionId, quimestre, ...(est ? { est } : {}) }); }
// La asignación (materia) del docente en el grupo del caso; null si solo lleva la asistencia de ese grupo.
export function asignacionDelGrupo(grupos: Grupo[], grupoId: number, materia?: string | null): number | null {
  const delGrupo = grupos.filter(g => g.grupo_id === grupoId && g.asignacion_id != null);
  return (delGrupo.find(g => materia && g.materia === materia) ?? delGrupo[0])?.asignacion_id ?? null;
}
export function formatoNota(n: number | null | undefined): string { return typeof n === 'number' ? n.toFixed(2).replace('.', ',') : '—'; }
export function grupoNombre(grupos: Grupo[], id: number): string { const g = grupos.find(x => x.grupo_id === id); return g ? `${g.curso} ${g.paralelo}` : `Grupo ${id}`; }
export function casoStatus(c: Caso): Status { return c.estado === 'ABIERTO' ? (c.etapa_id <= 1 ? 'attention' : 'following') : 'recovered'; }
const fecha = (d: string | null) => d ? new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`)) : '';
export function casoMotivo(c: Caso): string {
  const plazo = c.vencido ? 'plazo vencido' : c.dias_habiles_restantes !== null ? `quedan ${c.dias_habiles_restantes} días hábiles` : '';
  const partes = c.tipo === 'NOTA_BAJA' ? [`${String(c.nota ?? '').replace('.', ',')} en ${c.materia ?? 'la materia'}`]
    : c.tipo === 'SIN_ENTREGA' ? [`Tarea sin entregar${c.tarea ? `: ${c.tarea}` : ''}`, `debía entregarse el ${fecha(c.fecha_origen)}`]
    : c.tipo === 'FALTA' ? [`Falta del ${fecha(c.fecha_origen)}`] : [c.tipo];
  return [...partes, plazo, `etapa ${ETAPAS[c.etapa_id - 1] ?? c.etapa}`].filter(Boolean).join(' · ');
}
export const accionLabels: Record<string, string> = { ABIERTO: 'Caso abierto', CERRADO: 'Caso cerrado', ESCALADO: 'Caso escalado', APROBADO: 'Mensaje aprobado', ENVIADO: 'Mensaje enviado' };
export const tipoLabels: Record<string, string> = { NOTA_BAJA: 'Nota baja', SIN_ENTREGA: 'Tarea sin entregar', FALTA: 'Falta' };

type BorradorN8n = { id: string; est: string; curso?: string; estado?: string; destinatario?: string; asunto?: string; mensaje?: string; siguiente_paso?: string; razonamiento?: string; citas?: string; plan?: string };
const destinoLabels: Record<string, string> = { padre: 'Representante', estudiante: 'Estudiante', mentoria: 'Mentoría', coordinacion: 'Coordinación académica', ninguno: 'Decisión del docente' };
export function toDraft(b: BorradorN8n): Draft {
  const destino = destinoLabels[String(b.destinatario ?? 'ninguno')] ?? 'Destinatario';
  return { id: b.id, code: b.est, recipient: `${destino} de ${b.est}`, reason: [b.asunto, b.curso].filter(Boolean).join(' · '), text: String(b.mensaje ?? ''), source: 'n8n', estado: String(b.estado ?? 'pendiente'), plan: String(b.plan ?? ''), razonamiento: String(b.razonamiento ?? ''), citas: String(b.citas ?? '') };
}
export async function fetchDrafts(): Promise<Draft[]> {
  const r = await callApi<{ borradores?: BorradorN8n[] }>('borradores');
  return (r.borradores ?? []).map(toDraft);
}
// Solo el botón "Aprobar y enviar" llama con approved = true. n8n vuelve a exigir la confirmación en código.
export async function decideDraft(draft: Draft, accion: 'aprobar' | 'editar' | 'descartar', approved = false) {
  if (accion === 'aprobar' && !approved) throw new Error('Se requiere aprobación docente');
  return callApi<{ envios?: { est: string; estado: string }[] }>(accion, { est: draft.code, texto: draft.text, ...(accion === 'aprobar' ? { aprobado: true } : {}) });
}
export function runRevision(cantidad = 3) { return callApi<{ total?: number }>('revisar', { cantidad }, REVISION_TIMEOUT_MS); }
export const initialDrafts: Draft[] = [
 {id:'draft-1',code:'EST-001',recipient:'Representante de EST-001',reason:'Rendimiento y asistencia · Matemática',text:'Hola, queremos acompañar el progreso de su representado. Hemos observado una nota de 6,2 en Matemática y 3 faltas recientes. Nos gustaría coordinar una conversación para acordar un plan de apoyo. ¿Podría indicarnos su disponibilidad? Gracias por su colaboración.'},
 {id:'draft-2',code:'EST-002',recipient:'Estudiante EST-002',reason:'Actividad de refuerzo · Lengua y Literatura',text:'Hola, queremos ayudarte a mejorar en Lengua y Literatura. Te proponemos completar una lectura breve y revisar juntos tus dudas esta semana. Cada pequeño avance cuenta. ¿Podemos conversar en la próxima clase?'},
 {id:'draft-3',code:'EST-003',recipient:'Representante de EST-003',reason:'Seguimiento de asistencia · Ciencias Naturales',text:'Hola, hemos registrado 4 faltas recientes y queremos saber si existe alguna dificultad con la que podamos ayudar. Nos gustaría conversar para apoyar la asistencia y recuperar las actividades pendientes. Gracias por acompañarnos.'}
];

// ---------- Todos los estudiantes del docente (regla de Eight Academy: se aprueba con 7/10) ----------
export const NOTA_MINIMA = 7;
export type NotaFila = { codigo: string; quimestre: number; parcial: number; nota: number };
export type Clasificacion = 'attention' | 'following' | 'recovered' | 'ok';
export type EstudianteResumen = {
  est: string; grupo_id: number; materia: string | null; notas: number[]; promedio: number | null; ultima: number | null;
  estado: Clasificacion; motivo: string; caso?: Caso;
};
const r2 = (n: number) => Math.round(n * 100) / 100;
const coma = (n: number) => n.toFixed(2).replace('.', ',');
// Reglas visibles, sin puntajes predictivos:
// - Necesita atención: promedio bajo 7 (no alcanza para pasar) o un caso abierto en la etapa Docente.
// - En seguimiento: un caso ya escalado (Mentoría en adelante), o promedio de 7 o más con el último parcial bajo 7.
// - Recuperado: un caso cerrado, o un parcial anterior bajo 7 y ahora último parcial y promedio de 7 o más.
// - Al día: todo lo demás.
export function clasificarEstudiante(notas: number[], caso?: Caso): { estado: Clasificacion; motivo: string; promedio: number | null; ultima: number | null } {
  const validas = notas.filter(n => Number.isFinite(n));
  const promedio = validas.length ? r2(validas.reduce((a, b) => a + b, 0) / validas.length) : null;
  const ultima = validas.length ? validas[validas.length - 1]! : null;
  const abierto = caso?.estado === 'ABIERTO';
  if (abierto && (caso!.etapa_id ?? 1) > 1) return { estado: 'following', motivo: `Caso escalado a ${ETAPAS[caso!.etapa_id - 1] ?? caso!.etapa}`, promedio, ultima };
  if (promedio !== null && promedio < NOTA_MINIMA) return { estado: 'attention', motivo: `Promedio ${coma(promedio)}: no alcanza el 7 para pasar`, promedio, ultima };
  if (abierto) return { estado: 'attention', motivo: casoMotivo(caso!), promedio, ultima };
  if (caso && caso.estado !== 'ABIERTO') return { estado: 'recovered', motivo: 'Caso cerrado', promedio, ultima };
  if (promedio !== null && ultima !== null && ultima < NOTA_MINIMA) return { estado: 'following', motivo: `Último parcial ${coma(ultima)}: bajo 7 aunque el promedio es ${coma(promedio)}`, promedio, ultima };
  if (ultima !== null && validas.slice(0, -1).some(n => n < NOTA_MINIMA)) return { estado: 'recovered', motivo: `Subió a ${coma(ultima)} después de un parcial bajo 7`, promedio, ultima };
  return { estado: 'ok', motivo: promedio !== null ? `Promedio ${coma(promedio)}` : 'Sin notas registradas', promedio, ultima };
}
const PRIORIDAD: Record<Clasificacion, number> = { attention: 0, following: 1, recovered: 2, ok: 3 };
export function construirEstudiantes(grupos: Grupo[], notasPorAsignacion: Record<number, NotaFila[]>, casos: Caso[]): EstudianteResumen[] {
  const out: EstudianteResumen[] = [];
  for (const g of grupos) {
    if (!g.asignacion_id) continue;
    const filas = (notasPorAsignacion[g.asignacion_id] ?? []).slice().sort((a, b) => a.quimestre - b.quimestre || a.parcial - b.parcial);
    const porEst = new Map<string, number[]>();
    for (const f of filas) { const l = porEst.get(f.codigo) ?? []; l.push(Number(f.nota)); porEst.set(f.codigo, l); }
    for (const [est, notas] of porEst) {
      const delEst = casos.filter(c => c.est === est && c.grupo_id === g.grupo_id);
      const caso = delEst.find(c => c.estado === 'ABIERTO') ?? delEst[0];
      const k = clasificarEstudiante(notas, caso);
      out.push({ est, grupo_id: g.grupo_id, materia: g.materia, notas: notas.map(r2), ...k, ...(caso ? { caso } : {}) });
    }
  }
  // Estudiantes con caso (p. ej. asistencia) pero sin notas en las asignaciones leídas.
  for (const c of casos) if (!out.some(e => e.est === c.est)) { const k = clasificarEstudiante([], c); out.push({ est: c.est, grupo_id: c.grupo_id, materia: c.materia, notas: [], ...k, caso: c }); }
  return out.sort((a, b) => PRIORIDAD[a.estado] - PRIORIDAD[b.estado] || (a.promedio ?? 99) - (b.promedio ?? 99) || a.est.localeCompare(b.est));
}
// Notas de una asignación desde n8n (acción "notas" → api.NotasDocente). Solo se usan código, quimestre, parcial y nota.
export async function fetchNotas(asignacionId: number): Promise<NotaFila[]> {
  const r = await callApi<{ notas?: Record<string, unknown>[] }>('notas', { asignacion_id: asignacionId });
  return (r.notas ?? []).map(n => ({ codigo: String(n['codigo'] ?? n['Codigo'] ?? ''), quimestre: Number(n['quimestre'] ?? n['Quimestre'] ?? 1), parcial: Number(n['parcial'] ?? n['Parcial'] ?? 0), nota: Number(n['nota'] ?? n['Nota']) })).filter(n => /^EST-\d{3}$/.test(n.codigo) && Number.isFinite(n.nota));
}
// Historial de envíos (nl_envios) y si el representante respondió en el hilo de Gmail. Solo lectura.
export type Envio = { id: number; fecha: string; est: string; destinatario: string; canal: string; estado: string; asunto: string; texto: string; respondio: boolean; respuestas: number; respuesta_fecha: string | null; respuesta_resumen: string; con_hilo: boolean };
export type Historial = { total: number; enviados: number; simulados: number; respondidos: number; sin_respuesta: number; gmail_revisado: boolean; historial: Envio[] };
export function fetchHistorial(est = ''): Promise<Historial> { return callApi<Historial>('historial', est ? { est } : {}); }
export const destinatarioLabels: Record<string, string> = { padre: 'Representante', estudiante: 'Estudiante', mentoria: 'Mentoría', coordinacion: 'Coordinación académica', dece: 'DECE' };
