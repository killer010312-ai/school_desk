import { getCachedFirebaseUser, getCachedSession } from './firebaseAuth.ts';
import { handleAcademicAndLearningRoutes } from './firebaseRoutes/academicAndLearningRoutes.ts';
import { handleAdminAndSettingsRoutes } from './firebaseRoutes/adminAndSettingsRoutes.ts';
import { handleDashboardRoute } from './firebaseRoutes/dashboardRoute.ts';
import { handleOperationsRoutes } from './firebaseRoutes/operationsRoutes.ts';
import { handlePublicAndAuthRoutes } from './firebaseRoutes/publicAndAuthRoutes.ts';
import { HttpError, type RouteContext } from './firebaseRoutes/routerTypes.ts';
import { handleWardenRoutes } from './firebaseRoutes/wardenRoutes.ts';

let authToken: string | null = null;
let reauthToken: string | null = null;

export function setAuthToken(token: string | null): void {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

export function setReauthToken(token: string | null): void {
  reauthToken = token;
}

export function getReauthToken(): string | null {
  return reauthToken;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/**
 * Dispatches all /api/* requests directly to Cloud Firestore & Firebase Auth.
 */
export async function apiRequest<T>(
  rawPath: string,
  options: RequestInit & { useReauth?: boolean } = {},
): Promise<T> {
  const url = new URL(rawPath, 'https://schooldesk.local');
  const apiPath = url.pathname.replace(/^\/api/, '') || '/';
  const method = (options.method || 'GET').toUpperCase();

  let body: Record<string, unknown> = {};
  if (typeof options.body === 'string' && options.body.trim()) {
    try {
      body = JSON.parse(options.body) as Record<string, unknown>;
    } catch {
      body = {};
    }
  }

  const ctx: RouteContext = {
    method,
    path: apiPath,
    params: {},
    query: url.searchParams,
    body,
    user: getCachedSession(),
    authUid: getCachedFirebaseUser()?.uid ?? '',
  };

  try {
    const handlers = [
      handlePublicAndAuthRoutes,
      handleDashboardRoute,
      handleAdminAndSettingsRoutes,
      handleAcademicAndLearningRoutes,
      handleOperationsRoutes,
      handleWardenRoutes,
    ];
    for (const handler of handlers) {
      const result = await handler(ctx);
      if (result.matched) {
        return result.data as T;
      }
    }
    throw new ApiError(`Endpoint not implemented: ${method} ${apiPath}`, 404);
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err instanceof HttpError) {
      throw new ApiError(err.message, err.status, err.code);
    }
    const msg = err instanceof Error ? err.message : 'Request failed.';
    if (msg.includes('Missing or insufficient permissions') || msg.includes('PERMISSION_DENIED')) {
      throw new ApiError('You do not have permission to perform this action in Firebase.', 403);
    }
    throw new ApiError(msg, 400);
  }
}

export async function uploadFileRecord(
  file: File,
  entityType: string,
  entityId: number,
): Promise<{ id: number; originalName: string; mimeType: string; sizeBytes: number }> {
  const base64Data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });

  return apiRequest('/api/uploads', {
    method: 'POST',
    body: JSON.stringify({
      originalName: file.name,
      mimeType: file.type || 'application/octet-stream',
      base64Data,
      entityType,
      entityId,
    }),
  });
}

export async function fileToDataUrl(file: File, maxBytes = 150 * 1024): Promise<string> {
  if (file.size > maxBytes) {
    throw new Error(`Image must be smaller than ${Math.round(maxBytes / 1024)} KB for Firestore storage.`);
  }
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.readAsDataURL(file);
  });
}
