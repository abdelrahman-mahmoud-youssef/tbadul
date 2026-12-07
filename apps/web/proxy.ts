import createMiddleware from 'next-intl/middleware';
import { NextRequest, NextResponse } from 'next/server';
import { routing } from './i18n/routing';

const intl = createMiddleware(routing);

const hasSession = (request: NextRequest): boolean =>
  request.cookies.getAll().some((cookie) => cookie.name.endsWith('session_token'));

export default function proxy(request: NextRequest) {
  if (request.nextUrl.pathname === '/' && hasSession(request)) {
    return NextResponse.redirect(new URL('/home', request.url));
  }
  const headers = new Headers(request.headers);
  headers.set('x-request-path', `${request.nextUrl.pathname}${request.nextUrl.search}`);
  return intl(new NextRequest(request, { headers }));
}

export const config = {
  matcher: '/((?!api|_next|_vercel|.*\\..*).*)',
};
