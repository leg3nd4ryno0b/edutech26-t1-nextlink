// Puerta de acceso: la app solo se muestra con una sesión de docente vigente.
// OJO: esto controla la pantalla. La seguridad de los datos la hace n8n al validar el token.
import { Fragment, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { AlertCircle, LogOut, UserRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AuthError, AUTH_MESSAGES, getSession, isAuthEnabled, signIn, signOut, type Session } from '@/lib/auth';

export function AuthGate({ children }: { children: ReactNode }) {
  // Sin URL de W-login configurada, la app queda igual que antes (modo demostración).
  if (!isAuthEnabled()) return <>{children}</>;
  return <ProtectedApp>{children}</ProtectedApp>;
}

function ProtectedApp({ children }: { children: ReactNode }) {
  // undefined = comprobando. El servidor (SSR) y el primer render muestran "comprobando": no hay parpadeo.
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    setSession(getSession());
    // Si la sesión vence con la pestaña abierta, se vuelve a pedir el inicio de sesión.
    const timer = window.setInterval(() => { if (!getSession()) setSession(null); }, 60000);
    return () => window.clearInterval(timer);
  }, []);

  function logout() {
    signOut();
    // Recargar borra borradores y conversación en memoria: no pasan al siguiente docente.
    window.location.reload();
  }

  if (session === undefined) {
    return <div role="status" aria-live="polite" className="flex min-h-screen items-center justify-center p-6"><p className="page-subtitle">Comprobando tu acceso…</p></div>;
  }
  if (session === null) return <LoginScreen onSignedIn={setSession} />;

  return (
    <>
      <div className="flex flex-wrap items-center justify-end gap-3 border-b border-border bg-card px-4 py-2">
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <UserRound size={14} />
          {session.nombre ? `${session.nombre} · ` : ''}<strong className="font-semibold">{session.docente}</strong>{session.materia ? ` · ${session.materia}` : ''}
        </span>
        <Button variant="outline" size="sm" onClick={logout}><LogOut />Cerrar sesión</Button>
      </div>
      {/* La clave obliga a montar de nuevo la app si cambia el docente. */}
      <Fragment key={session.docente}>{children}</Fragment>
    </>
  );
}

function LoginScreen({ onSignedIn }: { onSignedIn: (s: Session) => void }) {
  const [codigo, setCodigo] = useState('');
  const [contrasena, setContrasena] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Aviso de sesión vencida que deja la app antes de volver al login (se muestra una sola vez).
  useEffect(() => {
    try { const aviso = window.sessionStorage.getItem('nextlink.aviso'); if (aviso) { setError(aviso); window.sessionStorage.removeItem('nextlink.aviso'); } } catch { /* sin almacenamiento */ }
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      const s = await signIn(codigo, contrasena);
      setContrasena('');
      onSignedIn(s);
    } catch (e) {
      setError(e instanceof AuthError ? e.message : AUTH_MESSAGES.unavailable);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center p-6">
      <h1 className="page-heading">Acceso para docentes</h1>
      <p className="page-subtitle">NextLink · Seguimiento docente</p>
      <form className="mt-6 grid gap-4" method="post" onSubmit={(event) => void submit(event)}>
        <label className="grid gap-1.5 text-sm" htmlFor="auth-codigo">
          Código de docente
          <input id="auth-codigo" name="username" className="field" autoComplete="username" placeholder="DOC-01" required value={codigo} disabled={busy} onChange={(event) => setCodigo(event.target.value)} />
        </label>
        <label className="grid gap-1.5 text-sm" htmlFor="auth-contrasena">
          Contraseña
          <input id="auth-contrasena" name="password" type="password" className="field" autoComplete="current-password" required value={contrasena} disabled={busy} onChange={(event) => setContrasena(event.target.value)} />
        </label>
        {error && <p role="alert" className="flex items-start gap-2 text-xs leading-5 text-destructive"><AlertCircle size={14} className="mt-0.5 shrink-0" />{error}</p>}
        <Button type="submit" className="btn-cta" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</Button>
      </form>
      <p className="mt-6 text-[11px] leading-5 text-muted-foreground">Las cuentas las crea la administración del colegio. Si olvidaste tu contraseña, contacta a coordinación.</p>
    </main>
  );
}
