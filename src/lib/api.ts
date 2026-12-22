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

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { useReauth?: boolean } = {},
): Promise<T> {
  const { useReauth, headers: rawHeaders, ...rest } = options;
  const headers = new Headers(rawHeaders);
  if (!headers.has('Content-Type') && rest.body && typeof rest.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('X-Requested-With', 'SCHOOLDESK');
  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }
  if (useReauth && reauthToken) {
    headers.set('X-Reauth-Token', reauthToken);
  }

  const res = await fetch(path, {
    ...rest,
    headers,
    credentials: 'include',
  });

  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!res.ok) {
    const errObj = data as { error?: string; code?: string } | null;
    throw new ApiError(errObj?.error || `Request failed (${res.status})`, res.status, errObj?.code);
  }

  return data as T;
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

export async function fileToDataUrl(file: File, maxBytes = 2 * 1024 * 1024): Promise<string> {
  if (file.size > maxBytes) {
    throw new Error(`Image must be smaller than ${Math.round(maxBytes / (1024 * 1024))} MB.`);
  }
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.readAsDataURL(file);
  });
}
