import type { UserSession } from '../../shared/types.ts';

export interface RouteContext {
  method: string;
  path: string;
  params: Record<string, string>;
  query: URLSearchParams;
  body: Record<string, unknown>;
  user: UserSession | null;
  authUid: string;
}

export class HttpError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status = 400, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function matchPattern(pattern: string, actualPath: string): Record<string, string> | null {
  const pParts = pattern.split('/').filter(Boolean);
  const aParts = actualPath.split('/').filter(Boolean);
  if (pParts.length !== aParts.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < pParts.length; i++) {
    const pp = pParts[i];
    const ap = aParts[i];
    if (pp.startsWith(':')) {
      params[pp.slice(1)] = decodeURIComponent(ap);
    } else if (pp !== ap) {
      return null;
    }
  }
  return params;
}

export function requireUser(ctx: RouteContext): UserSession {
  if (!ctx.user || !ctx.authUid) {
    throw new HttpError('Authentication required. Please sign in with Google.', 401);
  }
  return ctx.user;
}

export function str(v: unknown, max = 500): string {
  return String(v ?? '').trim().slice(0, max);
}

export function num(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}
