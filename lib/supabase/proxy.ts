import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { validateInputSecurity, verifyCsrfOrigin } from '@/lib/security'

// Helper untuk menerapkan HTTP Security Headers berstandar industri OWASP
function applySecurityHeaders(res: NextResponse): NextResponse {
  res.headers.set('X-Content-Type-Options', 'nosniff')
  res.headers.set('X-Frame-Options', 'DENY')
  res.headers.set('X-XSS-Protection', '1; mode=block')
  res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
  res.headers.set(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=(), browsing-topics=()'
  )
  return res
}

export async function updateSession(request: NextRequest) {
  // 1. Pemeriksaan Keamanan URL & Query Parameter (Deteksi Serangan SQLi, XSS, & Path Traversal)
  const fullUrl = request.nextUrl.toString()
  const searchParamsStr = request.nextUrl.search

  const urlSecurity = validateInputSecurity(fullUrl)
  const searchSecurity = validateInputSecurity(searchParamsStr)

  if (!urlSecurity.isSafe || !searchSecurity.isSafe) {
    const attackType = urlSecurity.attackType || searchSecurity.attackType || 'UNKNOWN'
    console.warn(`[SECURITY PROXY BLOCKED] Upaya serangan ${attackType} pada URL: ${request.nextUrl.pathname}`)
    return applySecurityHeaders(
      new NextResponse(
        JSON.stringify({
          error: 'Permintaan ditolak oleh sistem pertahanan keamanan Karsa Kasir.',
          detail: 'Terdeteksi pola serangan siber mencurigakan.',
        }),
        {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        }
      )
    )
  }

  // 2. Perlindungan CSRF pada Permintaan Mutasi API
  if (request.nextUrl.pathname.startsWith('/api/') && !verifyCsrfOrigin(request)) {
    console.warn(`[SECURITY PROXY BLOCKED] CSRF origin mismatch pada: ${request.nextUrl.pathname}`)
    return applySecurityHeaders(
      new NextResponse(
        JSON.stringify({
          error: 'Akses ditolak: Permintaan tidak sah (CSRF Origin Mismatch).',
        }),
        {
          status: 403,
          headers: { 'Content-Type': 'application/json' },
        }
      )
    )
  }

  let supabaseResponse = NextResponse.next({
    request,
  })

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  // If environment variables are not yet configured, continue request without error
  if (!supabaseUrl || !supabaseAnonKey) {
    return applySecurityHeaders(supabaseResponse)
  }

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
        supabaseResponse = NextResponse.next({
          request,
        })
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        )
      },
    },
  })

  // Refresh auth token if expired
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const { pathname } = request.nextUrl
  const isLoginPage = pathname === '/login'
  const isProtectedPath =
    pathname === '/' ||
    pathname.startsWith('/produk') ||
    pathname.startsWith('/riwayat') ||
    pathname.startsWith('/laporan')

  // Jika belum login dan mengakses halaman kasir/produk/riwayat/laporan -> arahkan ke /login
  if (!user && isProtectedPath) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    return applySecurityHeaders(NextResponse.redirect(url))
  }

  // Jika sudah login dan mengakses /login -> arahkan ke /
  if (user && isLoginPage) {
    const url = request.nextUrl.clone()
    url.pathname = '/'
    return applySecurityHeaders(NextResponse.redirect(url))
  }

  return applySecurityHeaders(supabaseResponse)
}
