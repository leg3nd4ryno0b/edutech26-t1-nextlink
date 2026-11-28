// Sesión del docente contra el workflow W-login de n8n.
// La seguridad real está en n8n: cada workflow vuelve a validar el token (hash + vencimiento).
// Aquí solo se guarda la sesión en el navegador y se controla qué pantalla se muestra.

// URL pública del webhook de producción de W-login. Vacía = modo demostración sin login.
export const WEBHOOK_LOGIN_URL: string = 'https://nextlink.app.n8n.cloud/webhook/sd/login';

export const SESSION_STORAGE_KEY = 'nextlink.sesion';
const LOGIN_TIMEOUT_MS = 15000;

export type Session = { token: string; docente: string; nombre: string; materia: string; expira: string };

export class AuthError extends Error {}

export const AUTH_MESSAGES = {
  invalid: 'Código de docente o contraseña incorrectos.',
  unavailable: 'No pudimos conectar con el servidor. Inténtalo de nuevo en unos minutos.',
  disabled: 'El inicio de sesión no está configurado.',
};

export function isAuthEnabled(url = WEBHOOK_LOGIN_URL): boolean {
  return Boolean(url);
}

function storage(): Storage | null {
  // sessionStorage: la sesión se borra al cerrar la pestaña (computadoras compartidas del colegio).
  try { return typeof window === 'undefined' ? null : window.sessionStorage; } catch { return null; }
}

export function getSession(): Session | null {
  const raw = storage()?.getItem(SESSION_STORAGE_KEY);
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as Partial<Session>;
    if (typeof s.token !== 'string' || !/^[a-f0-9]{64}$/.test(s.token) || typeof s.docente !== 'string' || typeof s.expira !== 'string') { clearSession(); return null; }
    if (!(Date.parse(s.expira) > Date.now())) { clearSession(); return null; }
    return { token: s.token, docente: s.docente, nombre: String(s.nombre ?? ''), materia: String(s.materia ?? ''), expira: s.expira };
  } catch { clearSession(); return null; }
}

export function clearSession(): void {
  storage()?.removeItem(SESSION_STORAGE_KEY);
}

export function getToken(): string | null {
  return isAuthEnabled() ? getSession()?.token ?? null : null;
}

export function normalizarCodigo(codigo: string): string {
  return codigo.trim().toUpperCase();
}

export async function signIn(codigo: string, contrasena: string, url = WEBHOOK_LOGIN_URL): Promise<Session> {
  if (!isAuthEnabled(url)) throw new AuthError(AUTH_MESSAGES.disabled);
  const docente = normalizarCodigo(codigo);
  if (!/^DOC-\d{2}$/.test(docente) || contrasena.length < 6) throw new AuthError(AUTH_MESSAGES.invalid);
  let response: Response;
  try {
    response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ docente, contrasena }), signal: AbortSignal.timeout(LOGIN_TIMEOUT_MS) });
  } catch { throw new AuthError(AUTH_MESSAGES.unavailable); }
  let data: unknown = null;
  try { data = await response.json(); } catch { /* respuesta vacía o no JSON */ }
  const d = (data && typeof data === 'object' ? data : {}) as { ok?: unknown; token?: unknown; docente?: unknown; nombre?: unknown; materia?: unknown; expira?: unknown };
  if (d.ok === true && typeof d.token === 'string' && /^[a-f0-9]{64}$/.test(d.token) && typeof d.expira === 'string') {
    const session: Session = { token: d.token, docente: String(d.docente ?? docente), nombre: String(d.nombre ?? ''), materia: String(d.materia ?? ''), expira: d.expira };
    storage()?.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    return session;
  }
  if (response.status >= 500) throw new AuthError(AUTH_MESSAGES.unavailable);
  throw new AuthError(AUTH_MESSAGES.invalid);
}

export function signOut(): void {
  clearSession();
}
