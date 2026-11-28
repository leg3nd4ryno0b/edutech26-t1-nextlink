import { describe, expect, it } from 'vitest';
import { asignacionDelGrupo, formatoNota, type Grupo } from '@/lib/nextlink';

const grupos: Grupo[] = [
  { grupo_id: 1, curso: '8vo EGB', paralelo: 'A', materia: 'Matemática', asignacion_id: 11, gestiona_asistencia: true },
  { grupo_id: 1, curso: '8vo EGB', paralelo: 'A', materia: 'Ciencias Naturales', asignacion_id: 12, gestiona_asistencia: true },
  { grupo_id: 2, curso: '9no EGB', paralelo: 'B', materia: null, asignacion_id: null, gestiona_asistencia: true },
];

describe('Notas en la ficha', () => {
  it('elige la asignación de la materia del caso', () => {
    expect(asignacionDelGrupo(grupos, 1, 'Ciencias Naturales')).toBe(12);
    expect(asignacionDelGrupo(grupos, 1, null)).toBe(11);
  });
  it('sin materia en el grupo no hay notas que pedir', () => {
    expect(asignacionDelGrupo(grupos, 2, null)).toBeNull();
    expect(asignacionDelGrupo(grupos, 9, 'Matemática')).toBeNull();
  });
  it('formatea con coma decimal y guion si falta', () => {
    expect(formatoNota(6.125)).toBe('6,13');
    expect(formatoNota(null)).toBe('—');
  });
});
