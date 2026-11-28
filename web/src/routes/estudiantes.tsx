import { createFileRoute, Link } from '@tanstack/react-router';
import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, ChevronRight, Download, FilterX, MailCheck, MessageSquareReply, RotateCcw, Search, Sparkles, UsersRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PageFooter, StatusBadge, useDrafts, useLive } from '@/components/nextlink/shell';
import { ETAPAS, grupoNombre, NOTA_MINIMA } from '@/lib/nextlink';
import { useEstudiantes, type EstudianteVista } from '@/lib/use-estudiantes';
import { aCsv, cumpleFiltros, estadoLabels, etapaDe, FILTROS_VACIOS, filtrosActivos, ordenar, plazoDe, plazoLabels, situacionDe, URGENTE_DIAS, type Filtros, type Orden } from '@/lib/estudiantes-filtros';

export const Route = createFileRoute('/estudiantes')({
  head: () => ({ meta: [
    { title: 'Estudiantes · NextLink' },
    { name: 'description', content: 'Lista de todos tus estudiantes con su situación, etapa de seguimiento y plazos.' },
    { property: 'og:title', content: 'Estudiantes · NextLink' },
    { property: 'og:description', content: 'Filtra por curso, estado, etapa y plazo.' },
    { property: 'og:type', content: 'website' },
    { name: 'twitter:card', content: 'summary_large_image' },
  ] }),
  component: EstudiantesPage,
});

// Los filtros se recuerdan durante la sesión: al volver de una ficha, la lista queda igual.
const CLAVE_FILTROS = 'nextlink.filtros-estudiantes';
function leerFiltros(): { filtros: Filtros; orden: Orden } {
  try { const raw = typeof window !== 'undefined' ? window.sessionStorage.getItem(CLAVE_FILTROS) : null; if (raw) { const v = JSON.parse(raw); return { filtros: { ...FILTROS_VACIOS, ...v.filtros }, orden: v.orden ?? 'urgencia' }; } } catch { /* filtros por defecto */ }
  return { filtros: FILTROS_VACIOS, orden: 'urgencia' };
}

function EstudiantesPage() {
  const { live } = useLive();
  if (!live) return <><h1 className="page-heading">Estudiantes</h1><p className="page-subtitle">Inicia sesión para ver la lista de tus estudiantes.</p></>;
  return <ListaEstudiantes />;
}

function ListaEstudiantes() {
  const { grupos, estudiantes, cargando, error, notasError, reintentar } = useEstudiantes();
  const { drafts } = useDrafts();
  const [filtros, setFiltros] = useState<Filtros>(FILTROS_VACIOS);
  const [orden, setOrden] = useState<Orden>('urgencia');
  useEffect(() => { const v = leerFiltros(); setFiltros(v.filtros); setOrden(v.orden); }, []);
  useEffect(() => { try { window.sessionStorage.setItem(CLAVE_FILTROS, JSON.stringify({ filtros, orden })); } catch { /* sin almacenamiento */ } }, [filtros, orden]);
  const set = <K extends keyof Filtros>(k: K, v: Filtros[K]) => setFiltros(f => ({ ...f, [k]: v }));

  const conBorrador = useMemo(() => new Set(drafts.map(d => d.code)), [drafts]);
  const gruposUnicos = grupos.filter((g, i, a) => a.findIndex(x => x.grupo_id === g.grupo_id) === i);
  const visibles = ordenar(estudiantes.filter(e => cumpleFiltros(e, filtros, conBorrador)), orden, grupos);
  const activos = filtrosActivos(filtros);

  // Accesos rápidos: cada uno aplica un filtro de un clic.
  const cuenta = (f: Partial<Filtros>) => estudiantes.filter(e => cumpleFiltros(e, { ...FILTROS_VACIOS, ...f }, conBorrador)).length;
  const rapidos: { label: string; f: Partial<Filtros>; tono: string }[] = [
    { label: 'Necesitan atención', f: { estado: 'attention' }, tono: 'rapido-rosa' },
    { label: 'Plazo vencido', f: { plazo: 'vencido' }, tono: 'rapido-rosa' },
    { label: `Vencen en ≤${URGENTE_DIAS} días`, f: { plazo: 'urgente' }, tono: 'rapido-amarillo' },
    { label: 'En seguimiento', f: { estado: 'following' }, tono: 'rapido-amarillo' },
    { label: 'Mensaje listo para aprobar', f: { mensaje: 'listo' }, tono: 'rapido-azul' },
    { label: 'Recuperados', f: { estado: 'recovered' }, tono: 'rapido-verde' },
  ];

  function exportar() {
    const blob = new Blob(['﻿' + aCsv(visibles, grupos, conBorrador)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob); const a = document.createElement('a');
    a.href = url; a.download = `estudiantes-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); URL.revokeObjectURL(url);
  }

  return <>
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div><h1 className="page-heading">Estudiantes</h1><p className="page-subtitle">Todos tus estudiantes, con su situación, etapa de seguimiento y plazos. Se aprueba con {NOTA_MINIMA}/10.</p></div>
      <div className="flex gap-2"><Button variant="ghost" size="sm" onClick={reintentar} disabled={cargando}><RotateCcw />Actualizar</Button><Button variant="outline" size="sm" onClick={exportar} disabled={cargando || visibles.length === 0}><Download />Exportar CSV</Button></div>
    </div>

    {(error || notasError) && <div role="alert" className="mt-4 flex flex-wrap items-center gap-2 text-xs text-destructive"><AlertCircle size={14} />{error || `No se pudieron leer las notas (${notasError}). Se muestran solo los casos abiertos.`}<Button variant="outline" size="sm" onClick={reintentar}><RotateCcw />Reintentar</Button></div>}

    <div className="rapidos" aria-label="Accesos rápidos">
      {rapidos.map(r => { const n = cuenta(r.f); const activo = (Object.keys(r.f) as (keyof Filtros)[]).every(k => filtros[k] === r.f[k]) && activos === Object.keys(r.f).length;
        return <button type="button" key={r.label} className={`rapido ${r.tono}`} data-active={activo} aria-pressed={activo} onClick={() => setFiltros(activo ? FILTROS_VACIOS : { ...FILTROS_VACIOS, ...r.f })}><span className="rapido-num">{cargando ? '–' : n}</span><span>{r.label}</span></button>; })}
    </div>

    <section className="filtros" aria-label="Filtros">
      <label className="filtro filtro-busqueda"><span className="sr-only">Buscar</span><Search size={14} /><input className="field" maxLength={40} placeholder="Buscar por código, motivo o situación…" value={filtros.texto} onChange={e => set('texto', e.target.value)} /></label>
      <Filtro label="Curso" value={filtros.curso} onChange={v => set('curso', v)} opciones={[['all', 'Todos los cursos'], ...gruposUnicos.map(g => [String(g.grupo_id), `${g.curso} ${g.paralelo}${g.materia ? ` · ${g.materia}` : ''}`] as [string, string])]} />
      <Filtro label="Estado" value={filtros.estado} onChange={v => set('estado', v as Filtros['estado'])} opciones={[['all', 'Todos'], ['attention', estadoLabels.attention], ['following', estadoLabels.following], ['recovered', estadoLabels.recovered], ['ok', estadoLabels.ok]]} />
      <Filtro label="Etapa" value={filtros.etapa} onChange={v => set('etapa', v as Filtros['etapa'])} opciones={[['all', 'Todas'], ...ETAPAS.map((e, i) => [String(i + 1), e] as [string, string]), ['sin_caso', 'Sin caso abierto']]} />
      <Filtro label="Situación" value={filtros.situacion} onChange={v => set('situacion', v as Filtros['situacion'])} opciones={[['all', 'Todas'], ['NOTA_BAJA', 'Nota baja'], ['SIN_ENTREGA', 'Tarea sin entregar'], ['FALTA', 'Falta'], ['sin_caso', 'Sin caso']]} />
      <Filtro label="Plazo" value={filtros.plazo} onChange={v => set('plazo', v as Filtros['plazo'])} opciones={[['all', 'Todos'], ['vencido', plazoLabels.vencido], ['urgente', plazoLabels.urgente], ['en_plazo', plazoLabels.en_plazo], ['sin_plazo', plazoLabels.sin_plazo]]} />
      <Filtro label="Promedio" value={filtros.promedio} onChange={v => set('promedio', v as Filtros['promedio'])} opciones={[['all', 'Todos'], ['bajo7', 'Bajo 7 (no pasa)'], ['7a8', 'De 7 a 7,99'], ['8mas', '8 o más'], ['sin_notas', 'Sin notas']]} />
      <Filtro label="Mensajes" value={filtros.mensaje} onChange={v => set('mensaje', v as Filtros['mensaje'])} opciones={[['all', 'Todos'], ['listo', 'Mensaje listo para aprobar'], ['enviado', 'Mensaje enviado'], ['respondio', 'La familia respondió'], ['ninguno', 'Sin mensajes']]} />
      <Filtro label="Ordenar por" value={orden} onChange={v => setOrden(v as Orden)} opciones={[['urgencia', 'Urgencia'], ['dias', 'Días restantes'], ['promedio', 'Promedio (menor primero)'], ['curso', 'Curso'], ['codigo', 'Código']]} />
    </section>

    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
      <p role="status">{cargando ? 'Leyendo tus estudiantes desde la base de datos…' : `Mostrando ${visibles.length} de ${estudiantes.length} estudiantes`}</p>
      {activos > 0 && <Button variant="ghost" size="sm" onClick={() => setFiltros(FILTROS_VACIOS)}><FilterX />Limpiar filtros ({activos})</Button>}
    </div>

    <div className="tabla-wrap">
      <table className="tabla-estudiantes">
        <thead><tr><th scope="col">Estudiante</th><th scope="col">Parciales y promedio</th><th scope="col">Estado</th><th scope="col">Situación</th><th scope="col">Etapa de seguimiento</th><th scope="col">Inicio</th><th scope="col">Fecha límite</th><th scope="col">Plazo</th><th scope="col">Mensajes</th><th scope="col"><span className="sr-only">Acción</span></th></tr></thead>
        <tbody>
          {!cargando && visibles.map(e => <Fila key={`${e.grupo_id}-${e.est}`} e={e} curso={grupoNombre(grupos, e.grupo_id)} listo={conBorrador.has(e.est)} />)}
        </tbody>
      </table>
      {!cargando && visibles.length === 0 && <div className="py-14 text-center"><UsersRound className="mx-auto mb-3 text-primary" /><h2 className="font-semibold">Ningún estudiante con estos filtros</h2><p className="mt-2 text-xs text-muted-foreground">Prueba quitando algún filtro.</p>{activos > 0 && <Button variant="link" className="mt-2 text-xs" onClick={() => setFiltros(FILTROS_VACIOS)}>Limpiar filtros</Button>}</div>}
    </div>
    <PageFooter />
  </>;
}

function Filtro({ label, value, onChange, opciones }: { label: string; value: string; onChange: (v: string) => void; opciones: [string, string][] }) {
  const activo = value !== 'all' && !(label === 'Ordenar por' && value === 'urgencia');
  return <label className="filtro" data-active={activo}><span className="filtro-label">{label}</span><select className="filter-select" value={value} onChange={e => onChange(e.target.value)}>{opciones.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>;
}

const fmt = (n: number) => n.toFixed(2).replace('.', ',');
const fecha = (d: string | null | undefined) => d ? new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`)) : '—';

function Fila({ e, curso, listo }: { e: EstudianteVista; curso: string; listo: boolean }) {
  const etapa = etapaDe(e); const plazo = plazoDe(e); const c = e.caso?.estado === 'ABIERTO' ? e.caso : undefined;
  return <tr data-estado={e.estado}>
    <td data-label="Estudiante"><div className="font-semibold">{e.est}</div><div className="text-[11px] text-muted-foreground">{curso}{e.materia ? ` · ${e.materia}` : ''}</div></td>
    <td data-label="Parciales y promedio"><div className="notas-mini" aria-label={`Parciales: ${e.notas.map(fmt).join(', ') || 'sin notas'}`}>{e.notas.map((n, i) => <span key={i} className="nota-barra" data-baja={n < NOTA_MINIMA} style={{ height: `${Math.max(8, n * 10)}%` }} title={`Parcial ${i + 1}: ${fmt(n)}`} />)}</div><div className={`text-xs font-semibold ${e.promedio !== null && e.promedio < NOTA_MINIMA ? 'text-destructive' : ''}`}>{e.promedio !== null ? fmt(e.promedio) : 'Sin notas'}</div></td>
    <td data-label="Estado">{e.estado !== 'ok' ? <StatusBadge status={e.estado} /> : <span className="status">Al día</span>}<div className="mt-1 max-w-[220px] text-[11px] leading-4 text-muted-foreground">{e.motivo}</div></td>
    <td data-label="Situación" className="text-xs">{situacionDe(e)}</td>
    <td data-label="Etapa de seguimiento">{etapa ? <div className="etapas" aria-label={`Etapa ${ETAPAS[etapa - 1]}`}>{ETAPAS.map((n, i) => <span key={n} className="etapa-punto" data-estado={i + 1 < etapa ? 'pasada' : i + 1 === etapa ? 'actual' : 'futura'} title={n} />)}<span className="ml-1 text-[11px] font-medium">{ETAPAS[etapa - 1]}</span></div> : <span className="text-[11px] text-muted-foreground">Sin caso abierto</span>}</td>
    <td data-label="Inicio" className="text-xs">{fecha(c?.fecha_origen)}</td>
    <td data-label="Fecha límite" className="text-xs">{fecha(c?.fecha_limite)}</td>
    <td data-label="Plazo"><span className="plazo" data-plazo={plazo}>{plazo === 'vencido' ? 'Vencido' : plazo === 'sin_plazo' ? '—' : `${c?.dias_habiles_restantes} días hábiles`}</span></td>
    <td data-label="Mensajes" className="text-[11px]">{e.ultimoEnvio ? <span className="inline-flex items-center gap-1">{e.ultimoEnvio.respondio ? <><MessageSquareReply size={13} />Familia respondió</> : <><MailCheck size={13} />Enviado</>}</span> : listo ? <span className="inline-flex items-center gap-1 text-primary"><Sparkles size={13} />Listo para aprobar</span> : <span className="text-muted-foreground">—</span>}</td>
    <td><Button asChild variant="outline" size="sm"><Link to="/estudiante/$codigo" params={{ codigo: e.est }}>Ver ficha<ChevronRight /></Link></Button></td>
  </tr>;
}
