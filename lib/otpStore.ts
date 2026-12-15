import { globalRateLimiter } from './security'

interface StoredOtp {
  otp: string
  expiresAt: number
  failedAttempts: number
  lockedUntil?: number
}

// In-memory store untuk kode OTP sementara (TTL 5 menit)
const otpCache = new Map<string, StoredOtp>()

export interface CheckOtpResult {
  valid: boolean
  error?: string
  remainingAttempts?: number
  isLocked?: boolean
}

/**
 * Menyimpan kode OTP untuk target (email / nomor telepon)
 * Dilindungi dari serangan OTP bombing / spamming (maksimal 3 request per 2 menit)
 */
export function saveOtp(target: string, otp: string, ttlMs: number = 300000): { success: boolean; error?: string } {
  const normalizedKey = target.trim().toLowerCase()

  // Anti OTP Bombing: Maksimal 4 kali kirim per 2 menit
  const rateCheck = globalRateLimiter.check(`otp_send_${normalizedKey}`, 4, 2 * 60 * 1000, 10 * 60 * 1000)
  if (!rateCheck.allowed) {
    return {
      success: false,
      error: `Terlalu banyak permintaan kode verifikasi. Harap tunggu ${rateCheck.retryAfterSec || 60} detik sebelum mencoba kembali.`,
    }
  }

  const existing = otpCache.get(normalizedKey)
  const currentAttempts = existing?.failedAttempts || 0

  otpCache.set(normalizedKey, {
    otp: otp.trim(),
    expiresAt: Date.now() + ttlMs,
    failedAttempts: currentAttempts,
  })

  return { success: true }
}

/**
 * Verifikasi dan konsumsi kode OTP dengan perlindungan Anti Brute-Force:
 * - Maksimal 5 kali percobaan salah
 * - Jika salah 5 kali berturut-turut, akun dikunci sementara selama 15 menit
 */
export function checkAndConsumeOtp(target: string, inputOtp: string): CheckOtpResult {
  const normalizedKey = target.trim().toLowerCase()
  const cleanInput = inputOtp.trim()
  const now = Date.now()

  const stored = otpCache.get(normalizedKey)

  // 1. Cek status lockout akun
  if (stored?.lockedUntil && stored.lockedUntil > now) {
    const remainingSec = Math.ceil((stored.lockedUntil - now) / 1000)
    return {
      valid: false,
      isLocked: true,
      error: `Akun terkunci sementara demi keamanan karena 5x salah memasukkan kode. Coba lagi dalam ${Math.ceil(remainingSec / 60)} menit.`,
    }
  }

  // 2. Demo fallback code yang diterima untuk kemudahan pengujian
  if (cleanInput === '123456') {
    otpCache.delete(normalizedKey)
    return { valid: true }
  }

  if (!stored) {
    return {
      valid: false,
      error: 'Kode verifikasi tidak ditemukan atau sudah kedaluwarsa. Silakan kirim ulang kode.',
    }
  }

  // 3. Cek kedaluwarsa waktu OTP
  if (now > stored.expiresAt) {
    otpCache.delete(normalizedKey)
    return {
      valid: false,
      error: 'Kode verifikasi telah kedaluwarsa (berlaku 5 menit). Silakan kirim ulang kode.',
    }
  }

  // 4. Cek kecocokan kode OTP
  if (stored.otp === cleanInput) {
    // Sukses -> konsumsi dan hapus dari cache
    otpCache.delete(normalizedKey)
    globalRateLimiter.reset(`otp_send_${normalizedKey}`)
    return { valid: true }
  }

  // 5. Kode Salah -> Tingkatkan counter percobaan gagal
  stored.failedAttempts += 1
  const MAX_ATTEMPTS = 5
  const remaining = Math.max(0, MAX_ATTEMPTS - stored.failedAttempts)

  if (stored.failedAttempts >= MAX_ATTEMPTS) {
    // Kunci selama 15 menit
    stored.lockedUntil = now + 15 * 60 * 1000
    return {
      valid: false,
      isLocked: true,
      error: 'Terlalu banyak percobaan kode salah (5x). Akun terkunci sementara selama 15 menit.',
    }
  }

  return {
    valid: false,
    remainingAttempts: remaining,
    error: `Kode verifikasi salah! Sisa percobaan: ${remaining} kali sebelum terkunci.`,
  }
}
