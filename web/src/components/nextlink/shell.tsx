import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation } from '@tanstack/react-router';
import { BookOpen, CalendarDays, ChevronRight, GraduationCap, LayoutDashboard, Link2, Menu, MessageSquareText, ShieldCheck, Sparkles, UserRound, X, ClipboardCheck, History } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { initialDrafts, fetchDrafts, fetchPanel, isApiEnabled, SessionExpiredError, type Draft, type Panel, type Status, statusLabels } from '@/lib/nextlink';
import { signOut } from '@/lib/auth';
const DraftContext = createContext<{ drafts: Draft[]; setDrafts: React.Dispatch<React.SetStateAction<Draft[]>> } | null>(null);
export function useDrafts() { const context = useContext(DraftContext); if (!context) throw new Error('Draft provider missing'); return context; }
// Datos reales desde n8n (Azure SQL + borradores). Sin sesión o sin URL, la app usa los datos de ejemplo.
type LiveData = { live: boolean; panel: Panel | null; loading: boolean; error: string; draftsLoading: boolean; reloadPanel: () => Promise<void>; reloadDrafts: () => Promise<void> };
const LiveContext = createContext<LiveData | null>(null);
export function useLive() { const context = useContext(LiveContext); if (!context) throw new Error('Live provider missing'); return context; }
// Si n8n dice que la sesión venció, se vuelve al login (sin dejar datos en pantalla).
export function handleApiError(e: unknown): string {
 if (e instanceof SessionExpiredError) { signOut(); try { window.sessionStorage.setItem('nextlink.aviso', 'Tu sesión venció. Vuelve a iniciar sesión.'); } catch { /* sin almacenamiento */ } window.location.reload(); return 'Tu sesión venció.'; }
 return e instanceof Error && e.message && !/^n8n \d/.test(e.message) ? e.message : 'No pudimos conectar con n8n. Intenta de nuevo en un minuto.';
}
export function StatusBadge({status}: {status:Status}) { return <span className={`status status-${status}`} title={status === 'attention' ? 'Priorizar una acción hoy' : status === 'following' ? 'Plan de apoyo en curso' : 'Objetivo de recuperación alcanzado esta semana'}>{statusLabels[status]}</span>; }
export function NextLinkShell({children}: {children:ReactNode}) {
 const [live] = useState(()=>typeof window !== 'undefined' && isApiEnabled());
 const [drafts,setDrafts] = useState<Draft[]>(live ? [] : initialDrafts); const [open,setOpen] = useState(false); const path = useLocation({select:l=>l.pathname});
 const [panel,setPanel] = useState<Panel|null>(null); const [loading,setLoading] = useState(live); const [error,setError] = useState(''); const [draftsLoading,setDraftsLoading] = useState(live);
 const reloadPanel = useCallback(async()=>{ if(!live)return; setLoading(true); setError(''); try{ setPanel(await fetchPanel()); }catch(e){ setError(handleApiError(e)); }finally{ setLoading(false); } },[live]);
 const reloadDrafts = useCallback(async()=>{ if(!live)return; setDraftsLoading(true); try{ setDrafts(await fetchDrafts()); }catch(e){ setError(handleApiError(e)); }finally{ setDraftsLoading(false); } },[live]);
 useEffect(()=>{ void reloadPanel(); void reloadDrafts(); },[reloadPanel,reloadDrafts]);
 const title = path === '/' ? 'Hoy' : path === '/asistente' ? 'Asistente' : path === '/por-aprobar' ? 'Por aprobar' : path === '/historial' ? 'Historial' : path === '/estudiantes' ? 'Estudiantes' : 'Estudiante';
 return <LiveContext.Provider value={{live,panel,loading,error,draftsLoading,reloadPanel,reloadDrafts}}><DraftContext.Provider value={{drafts,setDrafts}}>
 {open && <div className="fixed inset-0 z-20 bg-foreground/20" onClick={()=>setOpen(false)} aria-hidden="true"/>}
 <aside className={`app-sidebar ${open?'open':''}`} aria-label="Navegación principal">
 <Link to="/" className="brand" onClick={()=>setOpen(false)}><span className="brand-mark"><Link2 size={24}/></span><span><span className="brand-name">NextLink<span className="text-primary">.</span></span><span className="brand-caption block">SEGUIMIENTO DOCENTE</span></span></Link>
 <div className="nav-label">Tu espacio de trabajo</div>
 <nav>
 <Link to="/" className={`nav-link ${path==='/'?'active':''}`} onClick={()=>setOpen(false)} aria-current={path==='/'?'page':undefined}><LayoutDashboard size={18}/>Hoy</Link>
 <Link to="/asistente" className={`nav-link ${path==='/asistente'?'active':''}`} onClick={()=>setOpen(false)} aria-current={path==='/asistente'?'page':undefined}><Sparkles size={18}/>Asistente<span className="nav-counter">IA</span></Link>
 <Link to="/por-aprobar" className={`nav-link ${path==='/por-aprobar'?'active':''}`} onClick={()=>setOpen(false)} aria-current={path==='/por-aprobar'?'page':undefined}><ClipboardCheck size={18}/>Por aprobar{drafts.length>0 && <span className="nav-counter">{drafts.length}</span>}</Link>
 <Link to="/historial" className={`nav-link ${path==='/historial'?'active':''}`} onClick={()=>setOpen(false)} aria-current={path==='/historial'?'page':undefined}><History size={18}/>Historial</Link>
 <Link to="/estudiantes" className={`nav-link ${path.startsWith('/estudiante')?'active':''}`} onClick={()=>setOpen(false)} aria-current={path.startsWith('/estudiante')?'page':undefined}><UserRound size={18}/>Estudiantes</Link>
 </nav>
 <div className="sidebar-bottom"><div className="privacy-note"><ShieldCheck className="mb-2 text-primary" size={19}/><p className="font-medium text-foreground">Acompañar, no etiquetar.</p><p>Datos anónimos. Decisiones humanas.</p></div><div className="profile"><div className="avatar"><GraduationCap size={19}/></div><div><p className="text-xs font-semibold">Mi espacio docente</p><p className="mt-1 text-[10px] text-muted-foreground">{live?'Conectado a n8n':'Sesión de demostración'}</p></div></div></div>
 </aside>
 <div className="app-body"><header className="topbar"><div className="flex items-center gap-3"><Button className="menu-toggle" variant="ghost" size="icon" aria-label={open?'Cerrar menú':'Abrir menú'} onClick={()=>setOpen(!open)}>{open?<X/>:<Menu/>}</Button><span className="text-xs text-muted-foreground">Mi espacio</span><ChevronRight size={12} className="text-muted-foreground"/><span className="text-xs font-medium">{title}</span></div><div className="flex items-center gap-6"><span className="topbar-date flex items-center gap-2 text-xs text-muted-foreground"><CalendarDays size={15}/>{new Intl.DateTimeFormat('es',{weekday:'long',day:'numeric',month:'long',...(live?{year:'numeric'}:{}),timeZone:'UTC'}).format(live&&panel?.hoy?new Date(`${panel.hoy}T12:00:00Z`):new Date())}</span><span className="flex items-center gap-1.5 text-[10px] text-muted-foreground"><span className="h-1.5 w-1.5 rounded-full bg-primary"/>{live?'Datos sintéticos · n8n + Azure SQL':'Datos de ejemplo'}</span></div></header><main className="page-content">{children}</main></div>
 </DraftContext.Provider></LiveContext.Provider>;
}
export function PageFooter() { return <footer className="page-footer"><span className="flex items-center gap-1.5"><ShieldCheck size={12}/>La información de tus estudiantes es anónima y privada.</span><span>NextLink · Cada estudiante cuenta.</span></footer>; }
export function WelcomeIllustration() { return <svg className="welcome-illustration" viewBox="0 0 220 130" fill="none" role="img" aria-label="Cuaderno de seguimiento y progreso académico"><path d="M20 109h183" stroke="currentColor" opacity=".2"/><rect x="58" y="20" width="112" height="79" rx="7" fill="var(--card)" stroke="currentColor" strokeWidth="1.4"/><path d="M74 36h34M74 43h23" stroke="currentColor" opacity=".4" strokeLinecap="round"/><rect x="75" y="66" width="12" height="20" rx="2" fill="var(--primary)" opacity=".25"/><rect x="98" y="55" width="12" height="31" rx="2" fill="var(--primary)" opacity=".45"/><rect x="121" y="46" width="12" height="40" rx="2" fill="var(--primary)" opacity=".65"/><rect x="144" y="36" width="12" height="50" rx="2" fill="var(--primary)"/><path d="M45 99h135l10 10H35l10-10Z" fill="var(--card)" stroke="currentColor"/><rect x="25" y="80" width="41" height="29" rx="3" fill="var(--blue-soft)" stroke="var(--blue)"/><path d="M32 87h26M32 92h18M32 98h22" stroke="var(--blue)" opacity=".5"/><circle cx="180" cy="29" r="16" fill="var(--card)" stroke="currentColor"/><path d="m174 29 4 4 8-9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/><path d="M193 66c-10 6-3 15-3 15s10-9 3-15Z" fill="var(--primary)" opacity=".4"/><path d="M182 77c-9-4-12 6-12 6s13 2 12-6Z" fill="var(--primary)" opacity=".6"/><path d="M187 80v20" stroke="currentColor"/><path d="M176 96h22l-3 13h-16l-3-13Z" fill="var(--card)" stroke="currentColor"/></svg>; }
