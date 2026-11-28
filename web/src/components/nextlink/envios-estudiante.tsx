import { useEffect, useState } from 'react';
import { CheckCircle2, Clock, Mail } from 'lucide-react';
import { handleApiError, useLive } from '@/components/nextlink/shell';
import { destinatarioLabels, fetchHistorial, type Envio } from '@/lib/nextlink';
const quito = (iso: string | null) => iso ? new Intl.DateTimeFormat('es-EC', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Guayaquil' }).format(new Date(iso)) : '';
// Envíos del agente para un EST (nl_envios) y si respondieron en el hilo de Gmail. Uso: <EnviosEstudiante est={codigo}/>
export function EnviosEstudiante({ est }: { est: string }) {
 const { live } = useLive();
 const [envios, setEnvios] = useState<Envio[] | null>(null); const [error, setError] = useState('');
 useEffect(() => { if (!live) return; let vivo = true; setEnvios(null); setError(''); fetchHistorial(est).then(r => { if (vivo) setEnvios(r.historial); }).catch(e => { if (vivo) setError(handleApiError(e)); }); return () => { vivo = false; }; }, [live, est]);
 if (!live) return null;
 return <section className="mt-6"><h2 className="flex items-center gap-2 text-sm font-semibold"><Mail size={16} />Mensajes enviados</h2>
  {error && <p className="mt-2 text-xs text-muted-foreground">{error}</p>}
  {!envios && !error && <p className="mt-2 text-xs text-muted-foreground">Revisando envíos…</p>}
  {envios && envios.length === 0 && <p className="mt-2 text-xs text-muted-foreground">Aún no se ha enviado ningún mensaje para {est}.</p>}
  <ul className="mt-3 grid gap-2">{envios?.map(e => <li key={e.id} className="rounded-lg border border-border p-3 text-xs leading-6">
   <div className="flex flex-wrap items-center gap-2"><strong className="font-semibold">{e.estado === 'enviado' ? 'Mensaje enviado' : 'Envío simulado'} · {destinatarioLabels[e.destinatario] ?? e.destinatario}</strong><span className="text-muted-foreground">{quito(e.fecha)}</span>
    <span className={`status ml-auto ${e.respondio ? 'status-recovered' : 'status-attention'}`}>{e.respondio ? 'Respondió' : 'Sin respuesta'}</span></div>
   {e.respondio ? <p className="mt-1 flex gap-1.5"><CheckCircle2 size={14} className="mt-1 shrink-0 text-primary" />{quito(e.respuesta_fecha)}: {e.respuesta_resumen || '(sin texto)'}</p> : e.estado === 'enviado' && <p className="mt-1 flex items-center gap-1.5 text-muted-foreground"><Clock size={13} />Esperando respuesta.</p>}
  </li>)}</ul></section>;
}
