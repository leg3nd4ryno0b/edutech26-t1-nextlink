import { createFileRoute, Link } from '@tanstack/react-router';
import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Clock, Mail, RotateCcw, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PageFooter, handleApiError, useLive } from '@/components/nextlink/shell';
import { destinatarioLabels, fetchHistorial, type Historial } from '@/lib/nextlink';
export const Route = createFileRoute('/historial')({ head: () => ({ meta: [{ title: 'Historial · NextLink' }, { name: 'description', content: 'Correos que envió el agente con tu aprobación y si el representante respondió.' }] }), component: HistorialPage });
const quito = (iso: string | null) => iso ? new Intl.DateTimeFormat('es-EC', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Guayaquil' }).format(new Date(iso)) : '';
function HistorialPage() {
 const { live } = useLive();
 const [data, setData] = useState<Historial | null>(null); const [loading, setLoading] = useState(live); const [error, setError] = useState(''); const [filtro, setFiltro] = useState<'todos' | 'respondidos' | 'sin'>('todos');
 const load = useCallback(async () => { if (!live) return; setLoading(true); setError(''); try { setData(await fetchHistorial()); } catch (e) { setError(handleApiError(e)); } finally { setLoading(false); } }, [live]);
 useEffect(() => { void load(); }, [load]);
 const lista = (data?.historial ?? []).filter(e => filtro === 'todos' || (filtro === 'respondidos' ? e.respondio : !e.respondio));
 return <>
  <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="page-heading">Historial de envíos</h1>{live && <Button variant="ghost" size="sm" disabled={loading} onClick={() => void load()}><RotateCcw />{loading ? 'Revisando…' : 'Actualizar'}</Button>}</div>
  <p className="page-subtitle">Lo que el agente envió con tu aprobación y si el representante respondió.</p>
  <div className="notice mt-6"><ShieldCheck size={18} className="shrink-0" /><div><strong className="font-semibold">Solo datos sintéticos.</strong><p>Los correos salen a la dirección de prueba del equipo; los destinatarios son ficticios (.test). Las respuestas se leen del mismo hilo de Gmail.</p></div></div>
  {!live && <p className="mt-6 text-sm text-muted-foreground">Inicia sesión para ver el historial real desde n8n.</p>}
  {error && <div role="status" className="mt-4 flex items-center gap-2 text-xs text-muted-foreground"><AlertCircle size={15} />{error}</div>}
  {data && <div className="mt-6 flex flex-wrap gap-2 text-xs">
   {([['todos', `Todos (${data.total})`], ['respondidos', `Respondieron (${data.respondidos})`], ['sin', `Sin respuesta (${data.sin_respuesta})`]] as const).map(([k, label]) => <Button key={k} size="sm" variant={filtro === k ? 'default' : 'outline'} onClick={() => setFiltro(k)}>{label}</Button>)}
   {!data.gmail_revisado && <span className="flex items-center gap-1 text-muted-foreground"><AlertCircle size={13} />No se pudo revisar Gmail; las respuestas pueden faltar.</span>}
  </div>}
  {live && loading && !data && <p role="status" className="py-10 text-center text-xs text-muted-foreground">Leyendo envíos y respuestas desde n8n…</p>}
  <div className="mt-5 grid gap-4">{lista.map(e => <article key={e.id} className="draft-card">
   <div className="flex flex-wrap items-center gap-3"><div className="avatar"><Mail size={18} /></div><div><h2 className="text-sm font-semibold">{destinatarioLabels[e.destinatario] ?? e.destinatario} de <Link to="/estudiante/$codigo" params={{ codigo: e.est }} className="text-primary underline-offset-2 hover:underline">{e.est}</Link></h2><p className="mt-1 text-xs text-muted-foreground">{quito(e.fecha)} · {e.asunto}</p></div>
    <div className="ml-auto flex flex-wrap gap-2 text-[10px]"><span className={`status ${e.estado === 'enviado' ? 'status-following' : 'status-attention'}`}>{e.estado === 'enviado' ? 'Enviado' : 'Simulado'}</span><span className={`status ${e.respondio ? 'status-recovered' : 'status-attention'}`}>{e.respondio ? 'Respondió' : 'Sin respuesta'}</span></div></div>
   {e.respondio ? <p className="mt-4 flex gap-2 rounded-lg bg-muted/40 p-3 text-xs leading-6"><CheckCircle2 size={15} className="mt-1 shrink-0 text-primary" /><span><strong className="font-semibold">Respuesta · {quito(e.respuesta_fecha)}{e.respuestas > 1 ? ` (${e.respuestas} mensajes)` : ''}:</strong> {e.respuesta_resumen || '(sin texto)'}</span></p>
    : <p className="mt-4 flex items-center gap-2 text-xs text-muted-foreground"><Clock size={14} />{e.estado === 'enviado' ? 'Aún no hay respuesta en el hilo.' : 'No salió ningún correo: quedó registrado como simulado.'}</p>}
   <details className="mt-3 text-xs leading-6 text-muted-foreground"><summary className="cursor-pointer font-medium text-foreground">Ver mensaje enviado</summary><p className="mt-2 whitespace-pre-line">{e.texto}</p></details>
  </article>)}
  {data && lista.length === 0 && <p className="py-10 text-center text-sm text-muted-foreground">No hay envíos en este filtro.</p>}</div>
  <PageFooter />
 </>;
}
