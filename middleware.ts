import { createServerClient } from '@supabase/ssr'
import { type NextRequest } from 'next/server'
import createIntlMiddleware from 'next-intl/middleware'
import { routing } from './i18n/routing'
import { backendFetch } from './utils/supabase/transport'

const intlMiddleware = createIntlMiddleware(routing)

export async function middleware(request: NextRequest) {
  const response = intlMiddleware(request)
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  if (!supabaseUrl || !supabaseKey || response.headers.has('location')) return response
  const sessionCookie = 'sb-' + new URL(supabaseUrl).hostname.split('.')[0] + '-auth-token'
  if (!request.cookies.has(sessionCookie) && !request.cookies.has(sessionCookie + '.0')) return response

  let changed = false
  const supabase = createServerClient(supabaseUrl, supabaseKey, {
    global: { fetch: backendFetch(supabaseUrl) },
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookies) {
        cookies.forEach(({ name, value, options }) => {
          if (options.maxAge === 0) request.cookies.delete(name);
          else request.cookies.set(name, value);
          response.cookies.set(name, value, options);
        });
        changed = true;
      },
    },
  })

  // Only refresh the cookie here. Protected pages and actions verify it against Auth.
  await supabase.auth.getSession()

  if (changed) {
    response.headers.set('Cache-Control', 'private, no-store')
    const overrides = new Set(response.headers.get('x-middleware-override-headers')?.split(',').filter(Boolean))
    overrides.add('cookie')
    response.headers.set('x-middleware-override-headers', [...overrides].join(','))
    response.headers.set('x-middleware-request-cookie', request.cookies.toString())
  }
  return response
}

export const config = {
  matcher: [
    '/((?!api/|media/|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
