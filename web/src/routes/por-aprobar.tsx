import { createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';
import { Check, CheckCheck, ChevronDown, Pencil, ShieldCheck, Sparkles, Trash2, UserRound, AlertCircle, RotateCcw, Wand2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { PageFooter, handleApiError, useDrafts, useLive } from '@/components/nextlink/shell';
import { decideDraft, runRevision, type Draft } from '@/lib/nextlink';
export const Route=createFileRoute('/por-aprobar')({head:()=>({meta:[{title:'Por aprobar · NextLink'},{name:'description',content:'Revisa, edita y aprueba los mensajes antes de enviarlos a estudiantes y representantes.'},{property:'og:title',content:'Mensajes por aprobar · NextLink'},{property:'og:description',content:'La IA nunca envía nada sin tu aprobación.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary_large_image'}]}),component:Approvals});
function Approvals(){const {drafts,setDrafts}=useDrafts();const {live,draftsLoading,reloadDrafts}=useLive();const [notice,setNotice]=useState('');const [busy,setBusy]=useState<string|null>(null);
 const demoMode=!live;
 async function approve(draft:Draft){
  if(busy)return;setBusy(draft.id);setNotice('');
  try{
   // Única llamada que aprueba: el clic del docente en "Aprobar y enviar". Sin n8n, solo se simula.
   let estado='simulado';
   if(!demoMode){const r=await decideDraft(draft,'aprobar',true);estado=r.envios?.[0]?.estado??'simulado';}
   setDrafts(d=>d.filter(x=>x.id!==draft.id));
   setNotice(demoMode?`Aprobación simulada para ${draft.recipient}. No se envió ningún mensaje real.`:estado==='enviado'?`Mensaje para ${draft.recipient} enviado por correo a la dirección de prueba y registrado.`:`Mensaje para ${draft.recipient} aprobado y registrado como simulado (el correo de prueba no está conectado).`);
  }catch(e){
   setNotice(`${handleApiError(e)} El borrador sigue pendiente. Revisa el registro de envíos antes de reintentar para no duplicar el mensaje.`);
  }finally{setBusy(null);}
 }
 async function discard(draft:Draft){
  if(busy)return;setBusy(draft.id);setNotice('');
  try{ if(!demoMode)await decideDraft(draft,'descartar'); setDrafts(d=>d.filter(x=>x.id!==draft.id)); setNotice(`Borrador para ${draft.recipient} descartado. No se envió ningún mensaje.`); }
  catch(e){ setNotice(handleApiError(e)); }finally{setBusy(null);}
 }
 // Al terminar de editar se guarda el texto en n8n (estado "editado"); sigue sin enviarse.
 async function saveEdit(draft:Draft){
  if(demoMode||busy)return;setBusy(draft.id);
  try{ await decideDraft(draft,'editar'); setNotice(`Cambios guardados para ${draft.recipient}. Aún no se envió nada.`); }
  catch(e){ setNotice(handleApiError(e)); }finally{setBusy(null);}
 }
 async function review(){
  if(busy)return;setBusy('revision');setNotice('La IA está revisando a tus estudiantes más críticos. Puede tardar hasta un minuto…');
  try{ const r=await runRevision(3); await reloadDrafts(); setNotice(`${r.total??0} borradores nuevos listos para tu revisión. Nada se envió.`); }
  catch(e){ setNotice(handleApiError(e)); }finally{setBusy(null);}
 }
 return <><div className="flex flex-wrap items-center justify-between gap-3"><h1 className="page-heading">Tu aprobación hace la diferencia.</h1><div className="flex items-center gap-2">{live&&<><Button variant="outline" size="sm" disabled={busy!==null} onClick={()=>void review()}><Wand2/>{busy==='revision'?'Revisando…':'Preparar borradores con IA'}</Button><Button variant="ghost" size="sm" disabled={busy!==null||draftsLoading} onClick={()=>void reloadDrafts()}><RotateCcw/>Actualizar</Button></>}<span className="rounded-lg border border-border bg-card px-3 py-2 text-xs text-muted-foreground">{drafts.length} pendientes</span></div></div><p className="page-subtitle">Revisa cada mensaje antes de dar el siguiente paso.</p><div className="notice mt-6"><ShieldCheck size={18} className="shrink-0"/><div><strong className="font-semibold">La IA nunca envía nada sin tu aprobación.</strong><p>{demoMode?'Modo de demostración: las aprobaciones se simulan y no contactan a nadie.':'Al aprobar, n8n envía el correo solo a la dirección de prueba del equipo y lo registra. Datos sintéticos.'}</p></div></div>{notice&&<div role="status" className="mt-4 flex items-center gap-2 text-xs text-muted-foreground"><AlertCircle size={15}/>{notice}</div>}<div className="mt-7 grid gap-5">{live&&draftsLoading&&drafts.length===0&&<p role="status" className="py-10 text-center text-xs text-muted-foreground">Cargando borradores desde n8n…</p>}{drafts.map(draft=><DraftCard key={draft.id} draft={draft} busy={busy!==null} onApprove={()=>void approve(draft)} onEdit={text=>setDrafts(d=>d.map(x=>x.id===draft.id?{...x,text}:x))} onEditDone={()=>void saveEdit(draft)} onDiscard={()=>void discard(draft)}/>)}{!draftsLoading&&drafts.length===0&&<div className="py-20 text-center"><CheckCheck className="mx-auto mb-4 text-primary" size={36}/><h2 className="text-xl font-semibold">Todo al día 🎉</h2><p className="mt-3 text-sm text-muted-foreground">{live?'No hay borradores pendientes. Pulsa «Preparar borradores con IA» para revisar a tus estudiantes.':'Hoy no tienes casos pendientes. Gracias por acompañar a tus estudiantes.'}</p></div>}</div><PageFooter/></>;
}
function DraftCard({draft,busy,onApprove,onEdit,onEditDone,onDiscard}:{draft:Draft;busy:boolean;onApprove:()=>void;onEdit:(text:string)=>void;onEditDone:()=>void;onDiscard:()=>void}){const [editing,setEditing]=useState(false);return <article className="draft-card"><div className="flex items-center gap-3"><div className="avatar"><UserRound size={18}/></div><div><h2 className="text-sm font-semibold">{draft.recipient}</h2><p className="mt-1 text-xs text-muted-foreground">{draft.reason}</p></div><span className="ml-auto hidden items-center gap-1 text-[10px] text-primary sm:flex"><Sparkles size={12}/>{draft.source==='n8n'?(draft.estado==='editado'?'Editado por ti':'Preparado por la IA'):'Borrador de ejemplo'}</span></div><label htmlFor={draft.id} className="sr-only">Mensaje para {draft.recipient}</label><textarea id={draft.id} className={`field mt-5 min-h-32 resize-y text-sm leading-7 ${editing?'':'bg-muted/40'}`} readOnly={!editing} value={draft.text} onChange={e=>onEdit(e.target.value)} aria-label={`Mensaje para ${draft.recipient}`}/>{draft.source==='n8n'&&(draft.razonamiento||draft.plan)&&<details className="mt-3 text-xs leading-6 text-muted-foreground"><summary className="cursor-pointer font-medium text-foreground">Por qué lo propone la IA y plan de 2 semanas</summary>{draft.razonamiento&&<p className="mt-2 whitespace-pre-line">{draft.razonamiento}</p>}{draft.plan&&<p className="mt-2 whitespace-pre-line">{draft.plan}</p>}{draft.citas&&<p className="mt-2">Fuentes: {draft.citas}</p>}</details>}<div className="mt-4 flex flex-wrap items-center justify-between gap-3"><p className="flex items-center gap-1.5 text-[10px] text-muted-foreground"><ShieldCheck size={12}/>Pendiente de tu aprobación</p><div className="flex gap-2"><DropdownMenu><DropdownMenuTrigger asChild><Button variant="outline" disabled={busy}>Más opciones<ChevronDown/></Button></DropdownMenuTrigger><DropdownMenuContent align="end"><DropdownMenuItem onSelect={()=>{if(editing)onEditDone();setEditing(!editing);if(!editing)requestAnimationFrame(()=>document.getElementById(draft.id)?.focus());}}><Pencil size={14}/>{editing?'Terminar edición':'Editar'}</DropdownMenuItem><DropdownMenuItem onSelect={onDiscard}><Trash2 size={14}/>Descartar</DropdownMenuItem></DropdownMenuContent></DropdownMenu><Button className="btn-cta" disabled={busy||!draft.text.trim()||draft.estado==='requiere_decision'} onClick={onApprove}><Check/>{busy?'Procesando…':'Aprobar y enviar'}</Button></div></div></article>;}
