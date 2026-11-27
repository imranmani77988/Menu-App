import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { getOrCreateSessionSecret, sqlite } from './db.ts';

export const SESSION_COOKIE_NAME = 'an_admin_session';

interface SessionPayload {
  adminId: string;
  username: string;
  exp: number;
}

export interface AuthenticatedAdmin {
  id: string;
  username: string;
}

export interface AuthedRequest extends Request {
  admin?: AuthenticatedAdmin;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, originalHex] = parts;
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  const originalBuf = Buffer.from(originalHex, 'hex');
  if (derivedBuf.length !== originalBuf.length) return false;
  return crypto.timingSafeEqual(derivedBuf, originalBuf);
}

function signSession(payload: SessionPayload): string {
  const secret = getOrCreateSessionSecret();
  const data = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const secret = getOrCreateSessionSecret();
  const expectedSig = crypto.createHmac('sha256', secret).update(data).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.adminId || !parsed.username || typeof parsed.exp !== 'number') return null;
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie || '';
  const out: Record<string, string> = {};
  for (const pair of header.split(';')) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    const val = pair.slice(idx + 1).trim();
    if (key) {
      out[key] = decodeURIComponent(val);
    }
  }
  return out;
}

export function setSessionCookie(
  req: Request,
  res: Response,
  admin: AuthenticatedAdmin,
  rememberMe: boolean
): void {
  const ttlMs = rememberMe ? 30 * 24 * 60 * 60 * 1000 : 12 * 60 * 60 * 1000;
  const token = signSession({
    adminId: admin.id,
    username: admin.username,
    exp: Date.now() + ttlMs,
  });

  const isHttps =
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https' ||
    (req.headers.origin || '').startsWith('https://');

  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (isHttps) attrs.push('Secure');
  if (rememberMe) {
    attrs.push(`Max-Age=${Math.floor(ttlMs / 1000)}`);
  }

  res.setHeader('Set-Cookie', attrs.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const isHttps =
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https' ||
    (req.headers.origin || '').startsWith('https://');

  const attrs = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (isHttps) attrs.push('Secure');
  res.setHeader('Set-Cookie', attrs.join('; '));
}

export function getSessionAdmin(req: Request): AuthenticatedAdmin | null {
  const cookies = parseCookies(req);
  const raw = cookies[SESSION_COOKIE_NAME];
  if (!raw) return null;
  const payload = verifySessionToken(raw);
  if (!payload) return null;

  const row = sqlite
    .prepare(`SELECT id, username FROM admin_accounts WHERE id = ?`)
    .get(payload.adminId) as { id: string; username: string } | undefined;
  return row ?? null;
}

export function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  const admin = getSessionAdmin(req);
  if (!admin) {
    res.status(401).json({ error: 'Authentication required. Please sign in as an administrator.' });
    return;
  }
  req.admin = admin;
  next();
}
