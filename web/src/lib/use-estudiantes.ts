// Carga compartida de TODOS los estudiantes del docente (Hoy y la lista de Estudiantes usan lo mismo).
// Datos: casos y grupos de api.Panel, notas de api.NotasDocente y envíos aprobados de la acción historial (n8n).
import { useEffect, useState } from 'react';
import { useLive } from '@/components/nextlink/shell';
import { construirEstudiantes, destinatarioLabels, fetchHistorial, fetchNotas, type Clasificacion, type Envio, type EstudianteResumen, type NotaFila } from '@/lib/nextlink';

export type EstudianteVista = EstudianteResumen & { ultimoEnvio?: Envio };

export function useEstudiantes() {
  const { panel, loading, error, reloadPanel } = useLive();
  const casos = panel?.casos ?? []; const grupos = panel?.grupos ?? [];
  const [notas, setNotas] = useState<Record<number, NotaFila[]>>({});
  const [notasError, setNotasError] = useState('');
  const [notasLoading, setNotasLoading] = useState(false);
  const [intento, setIntento] = useState(0);
  const asignaciones = grupos.map(g => g.asignacion_id).filter((x): x is number => typeof x === 'number');
  const clave = asignaciones.join(',');
  useEffect(() => {
    if (!clave) return; let vivo = true; setNotasError(''); setNotasLoading(true);
    Promise.all(asignaciones.map(async id => [id, await fetchNotas(id)] as const))
      .then(par => { if (vivo) setNotas(Object.fromEntries(par)); })
      .catch(e => { if (vivo) { setNotas({}); setNotasError(e instanceof Error ? e.message : 'No se pudieron leer las notas.'); } })
      .finally(() => { if (vivo) setNotasLoading(false); });
    return () => { vivo = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave, intento]);
  // Mensajes ya aprobados y enviados: el docente actuó, el estudiante pasa a seguimiento.
  const [envios, setEnvios] = useState<Envio[]>([]);
  useEffect(() => { if (!panel) return; let vivo = true; fetchHistorial().then(h => { if (vivo) setEnvios(h.historial ?? []); }).catch(() => { /* sin historial la lista sigue funcionando */ }); return () => { vivo = false; }; }, [panel]);
  const ultimoEnvio = new Map<string, Envio>();
  for (const v of envios) if (['enviado', 'simulado'].includes(v.estado) && (!ultimoEnvio.has(v.est) || String(v.fecha) > String(ultimoEnvio.get(v.est)!.fecha))) ultimoEnvio.set(v.est, v);
  const estudiantes: EstudianteVista[] = construirEstudiantes(grupos, notas, casos).map(e => {
    const v = ultimoEnvio.get(e.est);
    if (!v) return e;
    return e.estado === 'attention'
      ? { ...e, ultimoEnvio: v, estado: 'following' as Clasificacion, motivo: `Mensaje enviado a ${(destinatarioLabels[v.destinatario] ?? v.destinatario).toLowerCase()} con tu aprobación · ${e.motivo}` }
      : { ...e, ultimoEnvio: v };
  });
  const reintentar = () => { setIntento(i => i + 1); void reloadPanel(); };
  return { panel, grupos, casos, estudiantes, cargando: (loading && !panel) || notasLoading, error, notasError, reintentar };
}
