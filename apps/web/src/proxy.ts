import { NextResponse, type NextRequest } from 'next/server';

const games = new URL(process.env.GAMES_URL ?? 'http://games.localhost:3001').origin;
const isDev = process.env.NODE_ENV !== 'production';

/** Her sayfaya tek kullanımlık nonce'lu içerik güvenlik politikası. Satır içi betik ancak bu nonce ile çalışır. */
export function proxy(request: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const policy = [
    "default-src 'self'", `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ''}`, "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:", "font-src 'self'", `connect-src 'self'${isDev ? ' ws:' : ''}`,
    "media-src 'self' blob:", `frame-src ${games}`, "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
  ].join('; ');
  const headers = new Headers(request.headers);
  headers.set('x-nonce', nonce);
  headers.set('x-path', request.nextUrl.pathname + request.nextUrl.search);
  headers.set('Content-Security-Policy', policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set('Content-Security-Policy', policy);
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set('Referrer-Policy', 'same-origin'); // etkinleştirme bağlantısındaki belirteç dışarı sızmaz
  response.headers.set('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
  return response;
}

export const config = { matcher: ['/((?!api|_next/static|_next/image|favicon|icon).*)'] };
