import { describe, expect, it } from 'vitest';
import { clasificarEstudiante, construirEstudiantes, type Caso, type Grupo } from '@/lib/nextlink';

const caso = (over: Partial<Caso> = {}): Caso => ({ caso_id: '1', grupo_id: 1, est: 'EST-001', tipo: 'NOTA_BAJA', estado: 'ABIERTO', etapa: 'DOCENTE', etapa_id: 1, materia: 'Matemática', nota: 6.64, tarea: null, fecha_origen: '2025-11-07', fecha_limite: '2025-11-14', dias_habiles_restantes: 4, vencido: false, motivo_cierre: null, ...over });

describe('Regla de Eight Academy: se aprueba con 7', () => {
  it('promedio bajo 7 necesita atención', () => {
    expect(clasificarEstudiante([6.5, 6.9, 6.8]).estado).toBe('attention');
  });
  it('promedio exacto de 7 no necesita atención', () => {
    expect(clasificarEstudiante([7, 7, 7]).estado).toBe('ok');
  });
  it('promedio de 7 o más con último parcial bajo 7 queda en seguimiento', () => {
    expect(clasificarEstudiante([8.5, 8, 6.5]).estado).toBe('following');
  });
  it('subir a 7 o más después de un parcial bajo 7 es recuperado', () => {
    expect(clasificarEstudiante([6.6, 7.2, 8]).estado).toBe('recovered');
  });
  it('un caso escalado está en seguimiento aunque el promedio sea bajo', () => {
    expect(clasificarEstudiante([5, 5, 5], caso({ etapa_id: 2 })).estado).toBe('following');
  });
  it('un caso abierto en etapa Docente necesita atención aunque el promedio pase', () => {
    expect(clasificarEstudiante([8, 8, 8], caso({ tipo: 'FALTA' })).estado).toBe('attention');
  });
  it('un caso cerrado con promedio que pasa es recuperado', () => {
    expect(clasificarEstudiante([8, 8, 8], caso({ estado: 'CERRADO' })).estado).toBe('recovered');
  });
});

describe('Lista completa del docente', () => {
  const grupos: Grupo[] = [{ grupo_id: 1, curso: '8vo EGB', paralelo: 'A', materia: 'Matemática', asignacion_id: 10, gestiona_asistencia: true }];
  const notas = { 10: [
    { codigo: 'EST-002', quimestre: 1, parcial: 1, nota: 9 }, { codigo: 'EST-002', quimestre: 1, parcial: 2, nota: 9 },
    { codigo: 'EST-001', quimestre: 1, parcial: 1, nota: 6.64 }, { codigo: 'EST-001', quimestre: 1, parcial: 2, nota: 6.8 },
  ] };
  it('incluye a todos los estudiantes, ordenados por urgencia', () => {
    const lista = construirEstudiantes(grupos, notas, []);
    expect(lista.map(e => [e.est, e.estado])).toEqual([['EST-001', 'attention'], ['EST-002', 'ok']]);
  });
  it('agrega estudiantes que solo tienen un caso (por ejemplo, de asistencia)', () => {
    const lista = construirEstudiantes(grupos, notas, [caso({ est: 'EST-003', tipo: 'FALTA', nota: null })]);
    expect(lista.find(e => e.est === 'EST-003')?.estado).toBe('attention');
  });
});
