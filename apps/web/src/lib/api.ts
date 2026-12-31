import type { ApiErrorBody, ErrorCode } from '@gj/shared';

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: ErrorCode | 'NETWORK', message: string, readonly fields: Record<string, string> = {}, readonly requestId?: string) { super(message); }
}

let csrfToken = '';
export const setCsrf = (token: string) => { csrfToken = token; };

function toError(status: number, text: string): ApiError {
  try {
    const body = JSON.parse(text) as ApiErrorBody;
    return new ApiError(status, body.code, body.message, body.fields, body.requestId);
  } catch { return new ApiError(status, 'INTERNAL', status === 502 || status === 504 ? 'Sunucuya şu anda ulaşılamıyor.' : 'Beklenmeyen bir hata oluştu.'); }
}

/** Tarayıcıdan API çağrısı. Hata her zaman ApiError olarak fırlar; alan hataları fields içindedir. */
export async function api<T = void>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  const isForm = options.body instanceof FormData;
  let response: Response;
  try {
    response = await fetch(`/api/v1${path}`, {
      method: options.method ?? (options.body === undefined ? 'GET' : 'POST'), credentials: 'same-origin',
      headers: { ...(csrfToken && { 'x-csrf-token': csrfToken }), ...(options.body !== undefined && !isForm && { 'content-type': 'application/json' }) },
      body: options.body === undefined ? undefined : isForm ? options.body as FormData : JSON.stringify(options.body),
    });
  } catch { throw new ApiError(0, 'NETWORK', 'Bağlantı kurulamadı. İnternetinizi kontrol edip tekrar deneyin.'); }
  const text = await response.text();
  if (!response.ok) throw toError(response.status, text);
  return (text ? JSON.parse(text) : undefined) as T;
}

/** Yükleme ilerlemesi fetch ile okunamadığı için büyük dosyalar XMLHttpRequest ile gider. */
export function upload<T = void>(path: string, form: FormData, onProgress: (percent: number) => void, method = 'POST'): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, `/api/v1${path}`);
    if (csrfToken) xhr.setRequestHeader('x-csrf-token', csrfToken);
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100)); };
    xhr.onload = () => (xhr.status < 300 ? resolve((xhr.responseText ? JSON.parse(xhr.responseText) : undefined) as T) : reject(toError(xhr.status, xhr.responseText)));
    xhr.onerror = () => reject(new ApiError(0, 'NETWORK', 'Yükleme yarıda kesildi. Tekrar deneyin.'));
    xhr.send(form);
  });
}
