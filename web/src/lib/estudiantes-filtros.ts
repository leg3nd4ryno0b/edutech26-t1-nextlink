// Filtros y orden de la lista de Estudiantes. Funciones puras (sin React) para poder probarlas.
import { ETAPAS, NOTA_MINIMA, tipoLabels, type Clasificacion, type Grupo } from '@/lib/nextlink';
import type { EstudianteVista } from '@/lib/use-estudiantes';

export type Plazo = 'vencido' | 'urgente' | 'en_plazo' | 'sin_plazo';
export type Filtros = {
  texto: string;
  curso: string; // 'all' o grupo_id
  estado: 'all' | Clasificacion;
  etapa: 'all' | 'sin_caso' | '1' | '2' | '3' | '4' | '5';
  situacion: 'all' | 'sin_caso' | 'NOTA_BAJA' | 'SIN_ENTREGA' | 'FALTA';
  plazo: 'all' | Plazo;
  promedio: 'all' | 'bajo7' | '7a8' | '8mas' | 'sin_notas';
  mensaje: 'all' | 'listo' | 'enviado' | 'respondio' | 'ninguno';
};
export type Orden = 'urgencia' | 'promedio' | 'dias' | 'codigo' | 'curso';
export const FILTROS_VACIOS: Filtros = { texto: '', curso: 'all', estado: 'all', etapa: 'all', situacion: 'all', plazo: 'all', promedio: 'all', mensaje: 'all' };
export const URGENTE_DIAS = 2;

export const estadoLabels: Record<Clasificacion, string> = { attention: 'Necesita atención', following: 'En seguimiento', recovered: 'Recuperado', ok: 'Al día' };
export const plazoLabels: Record<Plazo, string> = { vencido: 'Plazo vencido', urgente: `Vence en ${URGENTE_DIAS} días o menos`, en_plazo: 'En plazo', sin_plazo: 'Sin plazo abierto' };

const casoAbierto = (e: EstudianteVista) => (e.caso?.estado === 'ABIERTO' ? e.caso : undefined);

export function plazoDe(e: EstudianteVista): Plazo {
  const c = casoAbierto(e);
  if (!c || !c.fecha_limite) return 'sin_plazo';
  if (c.vencido) return 'vencido';
  if (c.dias_habiles_restantes !== null && c.dias_habiles_restantes <= URGENTE_DIAS) return 'urgente';
  return 'en_plazo';
}
export function etapaDe(e: EstudianteVista): number | null { return casoAbierto(e)?.etapa_id ?? null; }
export function situacionDe(e: EstudianteVista): string { const c = e.caso; return c ? (tipoLabels[c.tipo] ?? c.tipo) : 'Sin caso'; }

export function cumpleFiltros(e: EstudianteVista, f: Filtros, conBorrador: Set<string>): boolean {
  const t = f.texto.trim().toLowerCase();
  if (t && !`${e.est} ${e.materia ?? ''} ${e.motivo} ${situacionDe(e)}`.toLowerCase().includes(t)) return false;
  if (f.curso !== 'all' && String(e.grupo_id) !== f.curso) return false;
  if (f.estado !== 'all' && e.estado !== f.estado) return false;
  const etapa = etapaDe(e);
  if (f.etapa === 'sin_caso' ? etapa !== null : f.etapa !== 'all' && String(etapa) !== f.etapa) return false;
  if (f.situacion === 'sin_caso' ? Boolean(e.caso) : f.situacion !== 'all' && e.caso?.tipo !== f.situacion) return false;
  if (f.plazo !== 'all' && plazoDe(e) !== f.plazo) return false;
  const p = e.promedio;
  if (f.promedio === 'sin_notas' && p !== null) return false;
  if (f.promedio === 'bajo7' && !(p !== null && p < NOTA_MINIMA)) return false;
  if (f.promedio === '7a8' && !(p !== null && p >= NOTA_MINIMA && p < 8)) return false;
  if (f.promedio === '8mas' && !(p !== null && p >= 8)) return false;
  const listo = conBorrador.has(e.est); const enviado = Boolean(e.ultimoEnvio); const respondio = Boolean(e.ultimoEnvio?.respondio);
  if (f.mensaje === 'listo' && !listo) return false;
  if (f.mensaje === 'enviado' && !enviado) return false;
  if (f.mensaje === 'respondio' && !respondio) return false;
  if (f.mensaje === 'ninguno' && (listo || enviado)) return false;
  return true;
}

const PRIORIDAD: Record<Clasificacion, number> = { attention: 0, following: 1, recovered: 2, ok: 3 };
const PLAZO_PRIORIDAD: Record<Plazo, number> = { vencido: 0, urgente: 1, en_plazo: 2, sin_plazo: 3 };
export function ordenar(lista: EstudianteVista[], orden: Orden, grupos: Grupo[]): EstudianteVista[] {
  const curso = (id: number) => { const g = grupos.find(x => x.grupo_id === id); return g ? `${g.curso} ${g.paralelo}` : ''; };
  const dias = (e: EstudianteVista) => { const c = casoAbierto(e); return c ? (c.vencido ? -1 : c.dias_habiles_restantes ?? 99) : 999; };
  const prom = (e: EstudianteVista) => e.promedio ?? 99;
  const cmp: Record<Orden, (a: EstudianteVista, b: EstudianteVista) => number> = {
    urgencia: (a, b) => PRIORIDAD[a.estado] - PRIORIDAD[b.estado] || PLAZO_PRIORIDAD[plazoDe(a)] - PLAZO_PRIORIDAD[plazoDe(b)] || prom(a) - prom(b),
    promedio: (a, b) => prom(a) - prom(b),
    dias: (a, b) => dias(a) - dias(b),
    codigo: () => 0,
    curso: (a, b) => curso(a.grupo_id).localeCompare(curso(b.grupo_id), 'es', { numeric: true }),
  };
  return lista.slice().sort((a, b) => cmp[orden](a, b) || a.est.localeCompare(b.est));
}

export function filtrosActivos(f: Filtros): number {
  return (Object.keys(FILTROS_VACIOS) as (keyof Filtros)[]).filter(k => f[k] !== FILTROS_VACIOS[k]).length;
}

// CSV para que el docente lleve la lista a su planificación. Solo códigos y datos académicos (sin nombres).
export function aCsv(lista: EstudianteVista[], grupos: Grupo[], conBorrador: Set<string>): string {
  const curso = (id: number) => { const g = grupos.find(x => x.grupo_id === id); return g ? `${g.curso} ${g.paralelo}` : ''; };
  const q = (v: unknown) => { const s = String(v ?? ''); return /[";,\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const n = (x: number | undefined | null) => (x === undefined || x === null ? '' : x.toFixed(2));
  const cab = ['codigo', 'curso', 'materia', 'p1', 'p2', 'p3', 'promedio', 'estado', 'situacion', 'etapa', 'inicio', 'fecha_limite', 'dias_habiles_restantes', 'plazo', 'mensaje'];
  const filas = lista.map(e => {
    const c = casoAbierto(e); const etapa = etapaDe(e);
    const mensaje = e.ultimoEnvio ? (e.ultimoEnvio.respondio ? 'familia respondió' : 'enviado') : conBorrador.has(e.est) ? 'listo para aprobar' : '';
    return [e.est, curso(e.grupo_id), e.materia ?? '', n(e.notas[0]), n(e.notas[1]), n(e.notas[2]), n(e.promedio), estadoLabels[e.estado], situacionDe(e), etapa ? ETAPAS[etapa - 1] : '', c?.fecha_origen ?? '', c?.fecha_limite ?? '', c ? (c.vencido ? 'vencido' : c.dias_habiles_restantes ?? '') : '', plazoLabels[plazoDe(e)], mensaje].map(q).join(',');
  });
  return [cab.join(','), ...filas].join('\n');
}
