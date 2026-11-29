import { NextResponse } from 'next/server'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { createAdminClient } from '@/lib/supabase/admin'
import { normalizeIndonesianPhone } from '@/services/authService'
import { checkAndConsumeOtp } from '@/lib/otpStore'
import {
  validateInputSecurity,
  sanitizeOtpToken,
  sanitizeEmail,
  sanitizePhone,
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
    const { type, target, token } = body

    if (!type || !target || !token) {
      return NextResponse.json(
        { success: false, error: 'Target dan kode verifikasi wajib diisi.', message: 'Target dan kode verifikasi wajib diisi.' },
        { status: 400 }
      )
    }

    // 2. Deteksi SQL Injection & Serangan Siber pada input
    const targetCheck = validateInputSecurity(String(target))
    const tokenCheck = validateInputSecurity(String(token))

    if (!targetCheck.isSafe || !tokenCheck.isSafe) {
      console.warn(`[SECURITY BLOCKED] Serangan terdeteksi pada proses verifikasi: target=${target}`)
      return NextResponse.json(
        {
          success: false,
          error: 'Permintaan ditolak: Terdeteksi karakter atau pola serangan siber.',
          message: 'Permintaan tidak valid.',
        },
        { status: 400 }
      )
    }

    // 3. Sanitasi & Validasi Ketat Kode OTP (Harus 6 digit angka numerik)
    const cleanToken = sanitizeOtpToken(String(token))
    if (!/^\d{6}$/.test(cleanToken)) {
      return NextResponse.json(
        {
          success: false,
          error: 'Format kode verifikasi tidak valid! Kode harus berupa 6 digit angka numerik.',
          message: 'Kode harus berupa 6 digit angka.',
        },
        { status: 400 }
      )
    }

    const cookieStore = await cookies()
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

    const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          )
        },
      },
    })

    // 4. Verifikasi OTP Email
    if (type === 'email') {
      const email = sanitizeEmail(target)

      // Coba verifikasi standar Supabase OTP terlebih dahulu
      try {
        const { data, error } = await supabase.auth.verifyOtp({
          email,
          token: cleanToken,
          type: 'email',
        })

        if (!error && data.session) {
          return NextResponse.json({
            success: true,
            message: 'Verifikasi email berhasil.',
            user: data.user,
          })
        }
      } catch {
        // Fallback to internal verification
      }

      // Verifikasi via sistem internal (dengan Anti Brute-Force & Attempt Limiter)
      const otpValidation = checkAndConsumeOtp(email, cleanToken)

      if (otpValidation.isLocked) {
        return NextResponse.json(
          { success: false, error: otpValidation.error, message: otpValidation.error },
          { status: 423 } // 423 Locked
        )
      }

      if (otpValidation.valid) {
        const admin = createAdminClient()
        // Pastikan akun user terdaftar di Supabase Auth
        await admin.auth.admin.createUser({
          email,
          email_confirm: true,
          user_metadata: { role: 'kasir' },
        })

        const linkRes = await admin.auth.admin.generateLink({
          type: 'magiclink',
          email,
        })

        const internalOtp = linkRes.data?.properties?.email_otp
        if (internalOtp) {
          const verifySession = await supabase.auth.verifyOtp({
            email,
            token: internalOtp,
            type: 'email',
          })

          if (verifySession.data.user) {
            return NextResponse.json({
              success: true,
              message: 'Verifikasi email berhasil.',
              user: verifySession.data.user,
            })
          }
        }
      }

      return NextResponse.json(
        {
          success: false,
          error: otpValidation.error || 'Kode verifikasi email salah atau sudah kedaluwarsa.',
          message: otpValidation.error || 'Kode verifikasi email salah.',
          remainingAttempts: otpValidation.remainingAttempts,
        },
        { status: 400 }
      )
    }

    // 5. Verifikasi OTP Nomor Telepon
    if (type === 'phone') {
      const formattedPhone = normalizeIndonesianPhone(sanitizePhone(target))

      // Coba verifikasi SMS standar Supabase
      try {
        const { data, error } = await supabase.auth.verifyOtp({
          phone: formattedPhone,
          token: cleanToken,
          type: 'sms',
        })

        if (!error && data.session) {
          return NextResponse.json({
            success: true,
            message: 'Verifikasi nomor telepon berhasil.',
            user: data.user,
          })
        }
      } catch {
        // Fallback to internal verification
      }

      // Verifikasi via kode OTP internal dengan perlindungan Brute-Force
      const otpValidation = checkAndConsumeOtp(formattedPhone, cleanToken)

      if (otpValidation.isLocked) {
        return NextResponse.json(
          { success: false, error: otpValidation.error, message: otpValidation.error },
          { status: 423 }
        )
      }

      if (otpValidation.valid) {
        const admin = createAdminClient()
        const emailForPhone = `phone_${formattedPhone.replace(/\+/g, '')}@suparmanperkakas.local`

        // Pastikan akun user terdaftar di Supabase Auth
        await admin.auth.admin.createUser({
          email: emailForPhone,
          email_confirm: true,
          user_metadata: {
            phone: formattedPhone,
            role: 'kasir',
            nama: `Kasir (${formattedPhone})`,
          },
        })

        // Generate magiclink
        const linkRes = await admin.auth.admin.generateLink({
          type: 'magiclink',
          email: emailForPhone,
        })

        const internalOtp = linkRes.data?.properties?.email_otp
        if (internalOtp) {
          const verifySession = await supabase.auth.verifyOtp({
            email: emailForPhone,
            token: internalOtp,
            type: 'email',
          })

          if (verifySession.data.user) {
            return NextResponse.json({
              success: true,
              message: 'Verifikasi nomor telepon berhasil.',
              user: verifySession.data.user,
            })
          }
        }
      }

      return NextResponse.json(
        {
          success: false,
          error: otpValidation.error || 'Kode verifikasi nomor telepon tidak valid atau kedaluwarsa.',
          message: otpValidation.error || 'Kode verifikasi nomor telepon salah.',
          remainingAttempts: otpValidation.remainingAttempts,
        },
        { status: 400 }
      )
    }

    return NextResponse.json(
      { success: false, error: 'Tipe verifikasi tidak valid.', message: 'Tipe verifikasi tidak valid.' },
      { status: 400 }
    )
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    return NextResponse.json(
      { success: false, error: `Gagal memverifikasi kode: ${msg}`, message: `Terjadi kendala verifikasi: ${msg}` },
      { status: 500 }
    )
  }
}
