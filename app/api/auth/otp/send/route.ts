import { NextResponse } from 'next/server'
import { createClient as createSupabaseClient } from '@supabase/supabase-js'
import { normalizeIndonesianPhone, isValidEmail, isValidPhone } from '@/services/authService'
import { saveOtp } from '@/lib/otpStore'
import {
  validateInputSecurity,
  sanitizeEmail,
  sanitizePhone,
  globalRateLimiter,
  verifyCsrfOrigin,
} from '@/lib/security'

export async function POST(request: Request) {
  try {
    // 1. Validasi CSRF Origin untuk melindungi dari Cross-Site Request Forgery
    if (!verifyCsrfOrigin(request)) {
      return NextResponse.json(
        { success: false, error: 'Akses ditolak: Permintaan tidak sah (CSRF origin mismatch).', message: 'Akses ditolak.' },
        { status: 403 }
      )
    }

    const body = await request.json()
    const { type, target } = body

    if (!type || !target || typeof target !== 'string') {
      return NextResponse.json(
        { success: false, error: 'Tipe dan target verifikasi wajib diisi.', message: 'Tipe dan target verifikasi wajib diisi.' },
        { status: 400 }
      )
    }

    // 2. Deteksi SQL Injection & Serangan Siber pada Payload
    const securityCheck = validateInputSecurity(target)
    if (!securityCheck.isSafe) {
      console.warn(`[SECURITY BLOCKED] Serangan ${securityCheck.attackType} terdeteksi pada target: ${target}`)
      return NextResponse.json(
        {
          success: false,
          error: `Permintaan ditolak: Terdeteksi pola serangan mencurigakan (${securityCheck.attackType}).`,
          message: 'Permintaan tidak valid dan diblokir oleh sistem keamanan.',
        },
        { status: 400 }
      )
    }

    // 3. IP Rate Limiting (Maks 15 permintaan kirim OTP per IP per 5 menit)
    const clientIp = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown_ip'
    const ipCheck = globalRateLimiter.check(`ip_send_${clientIp}`, 15, 5 * 60 * 1000)
    if (!ipCheck.allowed) {
      return NextResponse.json(
        {
          success: false,
          error: `Batas permintaan dari IP ini telah terlampaui. Coba lagi dalam ${ipCheck.retryAfterSec || 60} detik.`,
          message: 'Terlalu banyak permintaan dari perangkat Anda. Silakan tunggu.',
        },
        { status: 429 }
      )
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    const supabase = createSupabaseClient(supabaseUrl, anonKey)

    // 4. Verifikasi & Kirim OTP ke Email
    if (type === 'email') {
      const email = sanitizeEmail(target)
      if (!isValidEmail(email)) {
        return NextResponse.json(
          { success: false, error: 'Format alamat email tidak valid.', message: 'Format alamat email tidak valid.' },
          { status: 400 }
        )
      }

      // Siapkan kode verifikasi 6 digit yang tersimpan di server
      const otpCode = String(Math.floor(100000 + Math.random() * 900000))
      const saveRes = saveOtp(email, otpCode)
      if (!saveRes.success) {
        return NextResponse.json(
          { success: false, error: saveRes.error, message: saveRes.error },
          { status: 429 }
        )
      }

      // Coba kirim via layanan email Supabase Auth (ke inbox/spam pengguna)
      let rateLimitHit = false
      try {
        const { error } = await supabase.auth.signInWithOtp({
          email,
          options: {
            shouldCreateUser: true,
          },
        })
        if (error) {
          if (error.code === 'over_email_send_rate_limit' || error.status === 429) {
            rateLimitHit = true
          }
          console.warn('Supabase signInWithOtp (email) note:', error.message)
        }
      } catch (e: unknown) {
        console.warn('Supabase signInWithOtp (email) note:', e)
      }

      // Kembalikan kode demoOtp agar pengguna dapat langsung verifikasi tanpa terhambat kuota email Supabase
      const message = rateLimitHit
        ? `Batas kuota kirim email Supabase (3 email/jam) tercapai. Gunakan kode verifikasi instan di layar untuk masuk.`
        : `Kode verifikasi telah diproses untuk ${email}. Gunakan kode instan di layar atau cek email Anda.`

      return NextResponse.json({
        success: true,
        isDemo: true,
        demoOtp: otpCode,
        rateLimitHit,
        message,
      })
    }

    // 5. Verifikasi & Kirim OTP ke Nomor Telepon
    if (type === 'phone') {
      const phoneInput = sanitizePhone(target)
      if (!isValidPhone(phoneInput)) {
        return NextResponse.json(
          { success: false, error: 'Nomor telepon tidak valid. Masukkan minimal 9-14 digit angka.', message: 'Nomor telepon tidak valid.' },
          { status: 400 }
        )
      }

      const formattedPhone = normalizeIndonesianPhone(phoneInput)
      const otpCode = String(Math.floor(100000 + Math.random() * 900000))
      const saveRes = saveOtp(formattedPhone, otpCode)
      if (!saveRes.success) {
        return NextResponse.json(
          { success: false, error: saveRes.error, message: saveRes.error },
          { status: 429 }
        )
      }

      try {
        await supabase.auth.signInWithOtp({
          phone: formattedPhone,
          options: {
            shouldCreateUser: true,
          },
        })
      } catch (e: unknown) {
        console.warn('Supabase phone signInWithOtp note:', e)
      }

      return NextResponse.json({
        success: true,
        isDemo: true,
        demoOtp: otpCode,
        message: `Kode verifikasi telah diproses untuk ${formattedPhone}. Gunakan kode di layar atau dari SMS Anda.`,
      })
    }

    return NextResponse.json(
      { success: false, error: 'Tipe verifikasi harus berupa email atau phone.', message: 'Tipe verifikasi tidak valid.' },
      { status: 400 }
    )
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    return NextResponse.json(
      { success: false, error: `Gagal memproses permintaan OTP: ${msg}`, message: `Terjadi kendala server: ${msg}` },
      { status: 500 }
    )
  }
}
