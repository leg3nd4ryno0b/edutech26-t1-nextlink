import { createFileRoute, Link } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Send, ShieldCheck, Sparkles, UserRound, AlertCircle, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useLive } from '@/components/nextlink/shell';
import { casoStatus } from '@/lib/nextlink';
import { buildChatRequest, CHAT_TIMEOUT_MS, localReply, postWebhook, readChatReply, WEBHOOK_CHAT_URL } from '@/lib/nextlink';
export const Route=createFileRoute('/asistente')({head:()=>({meta:[{title:'Asistente · NextLink'},{name:'description',content:'Consulta el progreso académico y prepara planes de acompañamiento con el asistente docente.'},{property:'og:title',content:'Asistente docente · NextLink'},{property:'og:description',content:'Planes de apoyo y recordatorios, siempre bajo tu supervisión.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary_large_image'}]}),component:Assistant});
type Message={role:'user'|'assistant';text:string};
// La memoria de la conversación la guarda n8n por sessionId; no se reenvía el historial.
async function askAgent(question:string,_history:Message[]):Promise<string>{
 const result=await postWebhook(WEBHOOK_CHAT_URL,buildChatRequest(question),CHAT_TIMEOUT_MS);
 const reply=readChatReply(result);
 if(!reply.trim())throw new Error('Respuesta vacía');
 return reply;
}
function Assistant(){
 const [messages,setMessages]=useState<Message[]>([]);const [input,setInput]=useState('');const [busy,setBusy]=useState(false);const [failedQuestion,setFailedQuestion]=useState<string|null>(null);const bottom=useRef<HTMLDivElement>(null);
 const demoMode=!WEBHOOK_CHAT_URL;const {live,panel}=useLive();const atencion=live?(panel?panel.casos.filter(c=>casoStatus(c)==='attention').length:null):5;
 useEffect(()=>{if(messages.length)bottom.current?.scrollIntoView({behavior:'instant',block:'nearest'});},[messages,busy]);
 async function send(text:string,retry=false){
  const question=text.trim();if(!question||busy)return;
  // Al reintentar, la pregunta ya está en la conversación: no se duplica ni va dentro del historial.
  const history=retry?messages.slice(0,-1):messages;
  setFailedQuestion(null);setBusy(true);
  if(!retry){setInput('');setMessages(m=>[...m,{role:'user',text:question}]);}
  try{
   const reply=demoMode?localReply(question):await askAgent(question,history);
   setMessages(m=>[...m,{role:'assistant',text:reply}]);
  }catch{
   // Con n8n configurado nunca se muestra una respuesta de ejemplo.
   setFailedQuestion(question);
  }finally{setBusy(false);}
 }
 return <div className="chat-layout"><div><div className="flex items-center justify-between gap-2"><h1 className="page-heading">Tu asistente docente</h1><span className="flex items-center gap-1.5 text-[11px] text-primary"><Sparkles size={14}/>NextLink IA</span></div><p className="page-subtitle">¿En qué estudiante nos enfocamos hoy?</p><div className="mt-6 flex flex-wrap gap-2">{['¿Qué estudiantes están peor?','Dame un plan para 8vo EGB A','Prepara un recordatorio'].map(q=><Button variant="outline" key={q} className="h-auto min-h-10 whitespace-normal text-left text-xs" disabled={busy} onClick={()=>void send(q)}><Sparkles/>{q}<ArrowRight/></Button>)}</div></div>
 <div className="chat-messages" role="log" aria-label="Conversación con el asistente" aria-live="polite">{messages.length===0?<div className="mx-auto my-auto max-w-md py-14 text-center"><div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-xl bg-brand-soft text-primary"><Sparkles size={27}/></div><h2 className="text-xl font-semibold">Cada conversación, un paso adelante.</h2><p className="mt-3 text-sm leading-7 text-muted-foreground">{atencion===null?'Leyendo tus casos…':atencion===0?'Hoy no tienes casos que necesiten tu decisión.':`Hoy hay ${atencion} ${atencion===1?'caso que necesita':'casos que necesitan'} tu atención.`}<br/>¿Con quién empezamos?</p></div>:messages.map((m,i)=><div className={`chat-message ${m.role==='user'?'user':''}`} key={i}><div className="avatar shrink-0">{m.role==='user'?<UserRound size={17}/>:<Sparkles size={17}/>}</div><div><p className="mb-2 text-[10px] font-medium text-muted-foreground">{m.role==='user'?'Tú':'Asistente NextLink'}</p><div className="chat-bubble">{m.text}</div></div></div>)}{busy&&<p className="flex items-center gap-2 text-xs text-muted-foreground"><Sparkles size={15}/>Preparando una respuesta… la primera del día puede tardar hasta dos minutos.</p>}<div ref={bottom}/></div>
 {demoMode&&messages.length>0&&<p role="status" className="mb-3 flex items-center gap-2 text-xs leading-5 text-muted-foreground"><AlertCircle size={14} className="shrink-0"/>Modo de demostración: n8n no está conectado. Esta es una respuesta de ejemplo.</p>}
 {failedQuestion&&<div role="alert" className="mb-3 flex flex-wrap items-center gap-2 text-xs leading-5 text-destructive"><AlertCircle size={14} className="shrink-0"/><span>El asistente no respondió. No se muestra ninguna respuesta de ejemplo.</span><Button type="button" variant="outline" size="sm" disabled={busy} onClick={()=>void send(failedQuestion,true)}><RotateCcw/>Reintentar</Button></div>}
 <form className="chat-composer" onSubmit={e=>{e.preventDefault();void send(input);}}><label htmlFor="chat-input" className="sr-only">Mensaje para el asistente</label><textarea id="chat-input" rows={2} placeholder="Escribe tu pregunta…" value={input} disabled={busy} onChange={e=>setInput(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();void send(input);}}}/><Button type="submit" disabled={!input.trim()||busy} size="icon" aria-label="Enviar pregunta" title="Enviar pregunta"><Send/></Button></form>
 <div className="mt-3 flex flex-wrap justify-between gap-2 text-[10px] text-muted-foreground"><span className="flex items-center gap-1"><ShieldCheck size={12}/>Sin nombres reales. Sin envíos automáticos.</span><Button asChild variant="link" className="h-auto p-0 text-[10px]"><Link to="/por-aprobar">Revisar mensajes preparados<ArrowRight/></Link></Button></div></div>;
}
