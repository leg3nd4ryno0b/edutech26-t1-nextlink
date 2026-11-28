import { afterEach, describe, expect, it, vi } from 'vitest';
import { students, initialDrafts, decideDraft, postWebhook, callApi, casoStatus, casoMotivo, toDraft, SessionExpiredError, type Caso } from '@/lib/nextlink';
import { SESSION_STORAGE_KEY } from '@/lib/auth';
const TOKEN='b'.repeat(64);
function login(){window.sessionStorage.setItem(SESSION_STORAGE_KEY,JSON.stringify({token:TOKEN,docente:'DOC-01',nombre:'',materia:'',expira:new Date(Date.now()+3600_000).toISOString()}));}
afterEach(()=>{vi.unstubAllGlobals();window.sessionStorage.clear();});
describe('Datos docentes y aprobación',()=>{
 it('incluye exactamente EST-001 a EST-012 sin nombres reales',()=>{
  expect(students.map(s=>s.code)).toEqual(Array.from({length:12},(_,i)=>`EST-${String(i+1).padStart(3,'0')}`));
  expect(students.every(s=>!('name' in s)&&!('nombre' in s))).toBe(true);
 });
 it('bloquea envíos sin aprobación explícita del docente',async()=>{
  login();const fetch=vi.fn();vi.stubGlobal('fetch',fetch);
  const draft=initialDrafts[0];if(!draft)throw new Error('Falta borrador');
  await expect(decideDraft(draft,'aprobar',false)).rejects.toThrow('Se requiere aprobación docente');
  expect(fetch).not.toHaveBeenCalled();
 });
 it('envía el texto revisado y el token solo tras aprobación',async()=>{
  login();const fetch=vi.fn().mockResolvedValue(new Response('{"ok":true,"envios":[{"est":"EST-001","estado":"simulado"}]}',{status:200}));vi.stubGlobal('fetch',fetch);
  const draft=initialDrafts[0];if(!draft)throw new Error('Falta borrador');
  await decideDraft({...draft,text:'Texto revisado por el docente'},'aprobar',true);
  expect(fetch).toHaveBeenCalledOnce();
  const call=fetch.mock.calls[0];if(!call)throw new Error('Falta envío');
  const payload=JSON.parse(String((call[1] as RequestInit).body));
  expect(payload).toMatchObject({accion:'aprobar',aprobado:true,est:'EST-001',texto:'Texto revisado por el docente',token:TOKEN});
 });
 it('editar y descartar nunca piden envío',async()=>{
  login();const fetch=vi.fn().mockImplementation(()=>Promise.resolve(new Response('{"ok":true}',{status:200})));vi.stubGlobal('fetch',fetch);
  const draft=initialDrafts[0];if(!draft)throw new Error('Falta borrador');
  await decideDraft(draft,'editar');await decideDraft(draft,'descartar');
  for(const c of fetch.mock.calls){const p=JSON.parse(String((c[1] as RequestInit).body));expect(p.aprobado).toBeUndefined();}
 });
 it('sin sesión no llama a la API',async()=>{
  const fetch=vi.fn();vi.stubGlobal('fetch',fetch);
  await expect(callApi('panel')).rejects.toThrow('API sin configurar');expect(fetch).not.toHaveBeenCalled();
 });
 it('avisa cuando n8n dice que la sesión venció',async()=>{
  login();vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response('{"ok":false,"error":"sesion"}',{status:200})));
  await expect(callApi('panel')).rejects.toBeInstanceOf(SessionExpiredError);
 });
 it('traduce los casos de Azure SQL a estados y motivos legibles',()=>{
  const base:Caso={caso_id:'6',grupo_id:1,est:'EST-002',tipo:'SIN_ENTREGA',estado:'ABIERTO',etapa:'DOCENTE',etapa_id:1,materia:'Matemática',nota:null,tarea:'Fracciones',fecha_origen:'2025-11-07',fecha_limite:'2025-11-14',dias_habiles_restantes:4,vencido:false,motivo_cierre:null};
  expect(casoStatus(base)).toBe('attention');
  expect(casoStatus({...base,etapa_id:2})).toBe('following');
  expect(casoStatus({...base,estado:'RECUPERADO'})).toBe('recovered');
  expect(casoMotivo(base)).toContain('quedan 4 días hábiles');
 });
 it('convierte borradores de n8n sin nombres reales',()=>{
  const d=toDraft({id:'BR-1',est:'EST-127',destinatario:'padre',asunto:'Seguimiento',mensaje:'Hola',curso:'1ro BGU A'});
  expect(d).toMatchObject({code:'EST-127',recipient:'Representante de EST-127',text:'Hola',source:'n8n'});
 });
 it('no realiza solicitudes cuando n8n aún no está configurado',async()=>{
  const fetch=vi.fn();vi.stubGlobal('fetch',fetch);
  await expect(postWebhook('',{message:'Hola'})).rejects.toThrow('Webhook sin configurar');expect(fetch).not.toHaveBeenCalled();
 });
});
