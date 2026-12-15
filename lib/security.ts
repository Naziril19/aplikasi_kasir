/**
 * Karsa / Suparman Perkakas - Core Security & Cyber Attack Defense System
 * 
 * Fitur Keamanan:
 * 1. Deteksi & Pencegahan Serangan SQL Injection (SQLi)
 * 2. Deteksi & Pencegahan Serangan Cross-Site Scripting (XSS)
 * 3. Sanitasi Input PostgREST / Supabase
 * 4. Perlindungan CSRF & Validasi Origin
 * 5. In-Memory Sliding Window Rate Limiter (Anti Brute-Force & DoS)
 * 6. Sanitasi String, HTML, dan Nilai Input Bebas Karakter Berbahaya
 */

// ==============================================================================
// 1. POLA DETEKSI SQL INJECTION (SQLi) & XSS
// ==============================================================================

// Pola kata kunci dan sintaks serangan SQL Injection umum
const SQLI_PATTERNS = [
  // Tautologi Klasik (' OR '1'='1, 1=1, ' OR ''=', dsb.)
  /(?:'|\b)\s*(?:OR|AND)\s+['"\w]+\s*=\s*['"\w]+/i,
  /(?:'|\b)\s*(?:OR|AND)\s+\d+\s*=\s*\d+/i,
  /(?:'|\b)\s*(?:OR|AND)\s+true\s*=\s*true/i,

  // UNION based SQL Injection
  /\bUNION\s+(?:ALL\s+)?SELECT\b/i,

  // Statement chaining & piggybacked queries (drop table, delete, dsb.)
  /;\s*(?:DROP|DELETE|UPDATE|INSERT|CREATE|ALTER|TRUNCATE|EXEC|EXECUTE)\b/i,

  // Komentar SQL berbahaya (-- atau /* */)
  /(?:--[^\r\n]*|\/\*[\s\S]*?\*\/)/,

  // Karakter hex / char injection
  /\b0x[0-9a-fA-F]+\b/,
  /\bCHAR\s*\(\s*\d+\s*\)/i,

  // PostgreSQL system tables & functions exploration
  /\b(?:pg_sleep|pg_user|pg_database|information_schema|current_user|version\(\))\b/i,

  // Dangerous PostgreSQL operators & commands
  /\b(?:COPY\s+.*?FROM\s+PROGRAM|SYSTEM_USER|XP_CMDSHELL)\b/i,
]

// Pola serangan Cross-Site Scripting (XSS)
const XSS_PATTERNS = [
  // Tag script, iframe, object, embed, link, meta
  /<script\b[^>]*>([\s\S]*?)<\/script>/i,
  /<(iframe|object|embed|link|meta|style|base|applet)\b[^>]*>/i,

  // JavaScript pseudo-protocols
  /javascript:[^"']*/i,
  /vbscript:[^"']*/i,
  /data:text\/html[^"']*/i,

  // HTML inline event handlers (onload, onerror, onclick, onmouseover, dsb.)
  /\bon\w+\s*=\s*(?:'[^']*'|"[^"]*"|[^\s>]+)/i,

  // Ekspresi manipulasi DOM / document.cookie
  /document\.(?:cookie|location|write)/i,
  /window\.(?:location|open)/i,
]

// Karakter berbahaya untuk PostgREST filter injection
const POSTGREST_DANGEROUS_CHARS = /[(),\\]/g

// ==============================================================================
// 2. FUNGSI DETEKSI ANCAMAN SIBER
// ==============================================================================

export interface SecurityCheckResult {
  isSafe: boolean
  attackType?: 'SQL_INJECTION' | 'XSS' | 'PATH_TRAVERSAL' | 'NULL_BYTE'
  matchedPattern?: string
}

/**
 * Mendeteksi apakah suatu string mengandung indikasi serangan SQL Injection
 */
export function detectSqlInjection(input: string): boolean {
  if (!input || typeof input !== 'string') return false
  const decoded = safeDecodeUri(input)

  for (const pattern of SQLI_PATTERNS) {
    if (pattern.test(decoded)) {
      return true
    }
  }
  return false
}

/**
 * Mendeteksi apakah suatu string mengandung indikasi serangan XSS
 */
export function detectXss(input: string): boolean {
  if (!input || typeof input !== 'string') return false
  const decoded = safeDecodeUri(input)

  for (const pattern of XSS_PATTERNS) {
    if (pattern.test(decoded)) {
      return true
    }
  }
  return false
}

/**
 * Memeriksa keamanan string menyeluruh (SQLi, XSS, Path Traversal, Null Byte)
 */
export function validateInputSecurity(input: string): SecurityCheckResult {
  if (!input || typeof input !== 'string') {
    return { isSafe: true }
  }

  // 1. Deteksi Null Byte Poisoning
  if (input.includes('\0') || input.includes('%00')) {
    return {
      isSafe: false,
      attackType: 'NULL_BYTE',
      matchedPattern: 'Null byte injection',
    }
  }

  // 2. Deteksi Path Traversal
  if (/(?:\.\.\/|\.\.\\)/.test(input)) {
    return {
      isSafe: false,
      attackType: 'PATH_TRAVERSAL',
      matchedPattern: 'Directory traversal (../)',
    }
  }

  // 3. Deteksi SQL Injection
  if (detectSqlInjection(input)) {
    return {
      isSafe: false,
      attackType: 'SQL_INJECTION',
      matchedPattern: 'SQL keywords/patterns detected',
    }
  }

  // 4. Deteksi XSS
  if (detectXss(input)) {
    return {
      isSafe: false,
      attackType: 'XSS',
      matchedPattern: 'Script/Event handler patterns detected',
    }
  }

  return { isSafe: true }
}

// ==============================================================================
// 3. FUNGSI SANITASI DATA (CLEANERS)
// ==============================================================================

/**
 * Membersihkan string dari karakter berbahaya HTML untuk mencegah XSS
 */
export function escapeHtml(str: string): string {
  if (!str) return ''
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;')
    .replace(/\//g, '&#x2F;')
}

/**
 * Sanitasi string umum: menghapus null bytes, spasi berlebih, dan tag HTML berbahaya
 */
export function sanitizeText(input: unknown, maxLength = 500): string {
  if (input === null || input === undefined) return ''
  let val = String(input)

  // Hapus null bytes
  val = val.replace(/\0/g, '')

  // Hapus tag HTML langsung
  val = val.replace(/<[^>]*>?/gm, '')

  // Normalisasi spasi
  val = val.trim().replace(/\s+/g, ' ')

  // Batasi panjang maksimum untuk mencegah buffer overrun / DoS
  if (val.length > maxLength) {
    val = val.slice(0, maxLength)
  }

  return val
}

/**
 * Sanitasi query pencarian untuk PostgREST Supabase
 * Mencegah filter injection pada .or(), .eq(), dsb.
 */
export function sanitizePostgrestQuery(query: string, maxLength = 100): string {
  if (!query) return ''
  let clean = sanitizeText(query, maxLength)

  // Buang karakter yang merusak struktur sintaks PostgREST
  clean = clean.replace(POSTGREST_DANGEROUS_CHARS, '')

  // Batasi wildcard ganda (% berurutan)
  clean = clean.replace(/%+/g, '%')

  return clean.trim()
}

/**
 * Sanitasi alamat email secara ketat
 */
export function sanitizeEmail(email: string): string {
  if (!email) return ''
  const clean = sanitizeText(email, 120).toLowerCase().replace(/\s/g, '')
  // Hapus karakter berbahaya selain karakter email yang valid
  return clean.replace(/[^a-z0-9._%+-@]/g, '')
}

/**
 * Sanitasi nomor telepon secara ketat (hanya digit angka dan simbol +)
 */
export function sanitizePhone(phone: string): string {
  if (!phone) return ''
  const raw = String(phone).trim()
  const hasPlus = raw.startsWith('+')
  const digits = raw.replace(/\D/g, '')
  return hasPlus ? `+${digits}` : digits
}

/**
 * Sanitasi kode angka OTP (hanya 6 digit angka)
 */
export function sanitizeOtpToken(token: string): string {
  if (!token) return ''
  return String(token).replace(/\D/g, '').slice(0, 6)
}

// ==============================================================================
// 4. RATE LIMITER IN-MEMORY (ANTI BRUTE-FORCE & DoS)
// ==============================================================================

interface RateLimitRecord {
  count: number
  firstRequest: number
  lastRequest: number
  blockedUntil?: number
}

class SlidingWindowRateLimiter {
  private cache = new Map<string, RateLimitRecord>()
  private cleanupInterval: NodeJS.Timeout

  constructor() {
    // Jalankan pembersihan berkala setiap 5 menit agar tidak terjadi memory leak
    this.cleanupInterval = setInterval(() => {
      this.cleanup()
    }, 5 * 60 * 1000)

    if (this.cleanupInterval.unref) {
      this.cleanupInterval.unref()
    }
  }

  /**
   * Periksa limit permintaan untuk suatu key (contoh: IP atau email)
   * @param key Identitas client/target
   * @param maxRequests Batas maksimal request
   * @param windowMs Jendela waktu dalam milidetik (misal 60000 = 1 menit)
   * @param blockDurationMs Durasi blokir jika limit terlampaui (default 15 menit)
   */
  public check(
    key: string,
    maxRequests: number,
    windowMs: number,
    blockDurationMs = 15 * 60 * 1000
  ): {
    allowed: boolean
    remaining: number
    retryAfterSec?: number
    isBlocked?: boolean
  } {
    const now = Date.now()
    const record = this.cache.get(key)

    // Jika sedang dalam masa blokir
    if (record?.blockedUntil && record.blockedUntil > now) {
      const retryAfterSec = Math.ceil((record.blockedUntil - now) / 1000)
      return {
        allowed: false,
        remaining: 0,
        retryAfterSec,
        isBlocked: true,
      }
    }

    if (!record || now - record.firstRequest > windowMs) {
      // Jendela baru
      this.cache.set(key, {
        count: 1,
        firstRequest: now,
        lastRequest: now,
      })
      return { allowed: true, remaining: maxRequests - 1 }
    }

    // Masih dalam jendela waktu
    record.count += 1
    record.lastRequest = now

    if (record.count > maxRequests) {
      // Melewati batas -> aktifkan blokir
      record.blockedUntil = now + blockDurationMs
      const retryAfterSec = Math.ceil(blockDurationMs / 1000)
      return {
        allowed: false,
        remaining: 0,
        retryAfterSec,
        isBlocked: true,
      }
    }

    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - record.count),
    }
  }

  /**
   * Reset limit untuk key tertentu (misalnya setelah login sukses)
   */
  public reset(key: string): void {
    this.cache.delete(key)
  }

  private cleanup(): void {
    const now = Date.now()
    for (const [key, record] of this.cache.entries()) {
      // Hapus jika sudah melewati 30 menit
      if (now - record.lastRequest > 30 * 60 * 1000) {
        this.cache.delete(key)
      }
    }
  }
}

// Instance rate limiter global
export const globalRateLimiter = new SlidingWindowRateLimiter()

// ==============================================================================
// 5. PERLINDUNGAN CSRF (ORIGIN & REFERER CHECK)
// ==============================================================================

/**
 * Validasi apakah Origin/Referer request berasal dari host yang sah
 */
export function verifyCsrfOrigin(request: Request): boolean {
  // Hanya periksa method mutasi
  const method = request.method.toUpperCase()
  if (!['POST', 'PUT', 'DELETE', 'PATCH'].includes(method)) {
    return true
  }

  const origin = request.headers.get('origin')
  const referer = request.headers.get('referer')
  const host = request.headers.get('host')

  if (!host) return true

  // Jika terdapat header origin, pastikan host-nya cocok
  if (origin) {
    try {
      const originHost = new URL(origin).host
      return originHost === host
    } catch {
      return false
    }
  }

  // Jika tidak ada origin, periksa referer
  if (referer) {
    try {
      const refererHost = new URL(referer).host
      return refererHost === host
    } catch {
      return false
    }
  }

  return true
}

// Helper decode URI dengan aman
function safeDecodeUri(uri: string): string {
  try {
    return decodeURIComponent(uri)
  } catch {
    return uri
  }
}
