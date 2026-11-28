import { afterEach, describe, expect, it, vi } from 'vitest';
import { getSession, signIn, SESSION_STORAGE_KEY, AUTH_MESSAGES } from '@/lib/auth';
import { buildChatRequest, readChatReply } from '@/lib/nextlink';

const TOKEN = 'a'.repeat(64);
const URL_LOGIN = 'https://n8n.example.test/webhook/login';
afterEach(() => { vi.unstubAllGlobals(); window.sessionStorage.clear(); });
const ok = (body: object, status = 200) => vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));

describe('Login con W-login', () => {
  it('guarda la sesión cuando n8n confirma, sin guardar la contraseña', async () => {
    const fetch = ok({ ok: true, token: TOKEN, docente: 'DOC-01', nombre: 'Ana', materia: 'Matemática', expira: new Date(Date.now() + 3600_000).toISOString() });
    vi.stubGlobal('fetch', fetch);
    const s = await signIn(' doc-01 ', 'clave-segura', URL_LOGIN);
    expect(s.docente).toBe('DOC-01');
    expect(JSON.parse(String((fetch.mock.calls[0]?.[1] as RequestInit).body))).toEqual({ docente: 'DOC-01', contrasena: 'clave-segura' });
    expect(window.sessionStorage.getItem(SESSION_STORAGE_KEY)).not.toContain('clave-segura');
  });
  it('rechaza credenciales incorrectas con un mensaje neutro', async () => {
    vi.stubGlobal('fetch', ok({ ok: false }, 401));
    await expect(signIn('DOC-01', 'mala-clave', URL_LOGIN)).rejects.toThrow(AUTH_MESSAGES.invalid);
    expect(window.sessionStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });
  it('no llama a la red con un código mal formado', async () => {
    const fetch = vi.fn(); vi.stubGlobal('fetch', fetch);
    await expect(signIn('DOC-1; drop', 'clave-segura', URL_LOGIN)).rejects.toThrow(AUTH_MESSAGES.invalid);
    expect(fetch).not.toHaveBeenCalled();
  });
  it('descarta una sesión vencida', () => {
    window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({ token: TOKEN, docente: 'DOC-01', expira: new Date(Date.now() - 1000).toISOString() }));
    expect(getSession()).toBeNull();
  });
});

describe('Chat en formato de n8n', () => {
  it('arma el pedido del Chat Trigger y lee la respuesta', () => {
    const req = buildChatRequest('¿Quién está peor?');
    expect(req).toMatchObject({ action: 'sendMessage', chatInput: '¿Quién está peor?' });
    expect(typeof req.sessionId).toBe('string');
    expect(readChatReply({ output: 'Hola' })).toBe('Hola');
    expect(readChatReply([{ output: 'Hola' }])).toBe('Hola');
  });
});
