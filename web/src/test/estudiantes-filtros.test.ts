import { describe, expect, it } from 'vitest';
import { aCsv, cumpleFiltros, FILTROS_VACIOS, filtrosActivos, ordenar, plazoDe } from '@/lib/estudiantes-filtros';
import type { Caso, Grupo } from '@/lib/nextlink';
import type { EstudianteVista } from '@/lib/use-estudiantes';

const caso = (over: Partial<Caso> = {}): Caso => ({ caso_id: '1', grupo_id: 1, est: 'EST-001', tipo: 'NOTA_BAJA', estado: 'ABIERTO', etapa: 'DOCENTE', etapa_id: 1, materia: 'Matemática', nota: 6.64, tarea: null, fecha_origen: '2025-11-07', fecha_limite: '2025-11-14', dias_habiles_restantes: 4, vencido: false, motivo_cierre: null, ...over });
const est = (over: Partial<EstudianteVista>): EstudianteVista => ({ est: 'EST-001', grupo_id: 1, materia: 'Matemática', notas: [6, 6.5, 6.6], promedio: 6.37, ultima: 6.6, estado: 'attention', motivo: 'Promedio bajo', ...over });
const grupos: Grupo[] = [
  { grupo_id: 1, curso: '8vo EGB', paralelo: 'A', materia: 'Matemática', asignacion_id: 10, gestiona_asistencia: true },
  { grupo_id: 2, curso: '10mo EGB', paralelo: 'A', materia: 'Matemática', asignacion_id: 11, gestiona_asistencia: false },
];
const nada = new Set<string>();

describe('Plazo del caso', () => {
  it('vencido, urgente (2 días o menos), en plazo y sin plazo', () => {
    expect(plazoDe(est({ caso: caso({ vencido: true }) }))).toBe('vencido');
    expect(plazoDe(est({ caso: caso({ dias_habiles_restantes: 2 }) }))).toBe('urgente');
    expect(plazoDe(est({ caso: caso({ dias_habiles_restantes: 4 }) }))).toBe('en_plazo');
    expect(plazoDe(est({}))).toBe('sin_plazo');
    expect(plazoDe(est({ caso: caso({ estado: 'CERRADO' }) }))).toBe('sin_plazo');
  });
});

describe('Filtros', () => {
  const a = est({ est: 'EST-001', caso: caso({ etapa_id: 2, tipo: 'FALTA' }), estado: 'following' });
  const b = est({ est: 'EST-002', grupo_id: 2, promedio: 8.4, notas: [8, 8.5, 8.7], estado: 'ok' });
  it('sin filtros muestra a todos', () => {
    expect([a, b].filter(e => cumpleFiltros(e, FILTROS_VACIOS, nada))).toHaveLength(2);
  });
  it('filtra por etapa, situación, curso y promedio', () => {
    expect(cumpleFiltros(a, { ...FILTROS_VACIOS, etapa: '2' }, nada)).toBe(true);
    expect(cumpleFiltros(b, { ...FILTROS_VACIOS, etapa: 'sin_caso' }, nada)).toBe(true);
    expect(cumpleFiltros(a, { ...FILTROS_VACIOS, situacion: 'FALTA' }, nada)).toBe(true);
    expect(cumpleFiltros(b, { ...FILTROS_VACIOS, curso: '1' }, nada)).toBe(false);
    expect(cumpleFiltros(b, { ...FILTROS_VACIOS, promedio: '8mas' }, nada)).toBe(true);
    expect(cumpleFiltros(a, { ...FILTROS_VACIOS, promedio: 'bajo7' }, nada)).toBe(true);
  });
  it('filtra por mensaje listo para aprobar', () => {
    expect(cumpleFiltros(b, { ...FILTROS_VACIOS, mensaje: 'listo' }, new Set(['EST-002']))).toBe(true);
    expect(cumpleFiltros(a, { ...FILTROS_VACIOS, mensaje: 'listo' }, new Set(['EST-002']))).toBe(false);
  });
  it('cuenta los filtros activos', () => {
    expect(filtrosActivos({ ...FILTROS_VACIOS, curso: '1', plazo: 'vencido' })).toBe(2);
  });
});

describe('Orden y exportación', () => {
  it('urgencia: primero atención y plazo vencido', () => {
    const lista = ordenar([
      est({ est: 'EST-003', estado: 'ok', promedio: 9 }),
      est({ est: 'EST-002', caso: caso({ dias_habiles_restantes: 4 }) }),
      est({ est: 'EST-001', caso: caso({ vencido: true }) }),
    ], 'urgencia', grupos);
    expect(lista.map(e => e.est)).toEqual(['EST-001', 'EST-002', 'EST-003']);
  });
  it('el CSV tiene cabecera, una fila por estudiante y ningún nombre', () => {
    const csv = aCsv([est({ caso: caso() })], grupos, nada);
    const filas = csv.split('\n');
    expect(filas).toHaveLength(2);
    expect(filas[0]).toContain('codigo,curso,materia,p1,p2,p3,promedio');
    expect(filas[1]).toContain('EST-001,8vo EGB A,Matemática');
  });
});
