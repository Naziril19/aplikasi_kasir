'use client'

import React, { useState, useRef, useEffect, useCallback } from 'react'
import { ScanBarcode, Loader2, AlertCircle, X } from 'lucide-react'

export type ScannerStatus = 'ready' | 'processing' | 'error'

interface BarcodeScannerInputProps {
  onScan: (barcode: string) => Promise<boolean | void>
  disabled?: boolean
  className?: string
  autoFocus?: boolean
}

export function BarcodeScannerInput({
  onScan,
  disabled = false,
  className = '',
  autoFocus = true,
}: BarcodeScannerInputProps) {
  const [barcodeInput, setBarcodeInput] = useState('')
  const [status, setStatus] = useState<ScannerStatus>('ready')
  const [statusMessage, setStatusMessage] = useState('Scanner Siap')
  const inputRef = useRef<HTMLInputElement>(null)
  const timerRef = useRef<NodeJS.Timeout | null>(null)

  // Focus scanner input on mount if requested
  useEffect(() => {
    if (autoFocus && inputRef.current) {
      inputRef.current.focus()
    }
  }, [autoFocus])

  // Reset status to 'ready' after error timeout
  const resetToReady = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current)
    setStatus('ready')
    setStatusMessage('Scanner Siap')
  }, [])

  // Process barcode submission (from USB HID scanner or manual input + Enter)
  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()

    const rawBarcode = barcodeInput.trim()
    if (!rawBarcode || disabled || status === 'processing') return

    setStatus('processing')
    setStatusMessage('Memproses...')

    try {
      const isSuccess = await onScan(rawBarcode)
      if (isSuccess !== false) {
        setStatus('ready')
        setStatusMessage('Scanner Siap')
        setBarcodeInput('')
      } else {
        setStatus('error')
        setStatusMessage('Barcode Tidak Ditemukan')
        if (timerRef.current) clearTimeout(timerRef.current)
        timerRef.current = setTimeout(() => {
          resetToReady()
        }, 2500)
      }
    } catch {
      setStatus('error')
      setStatusMessage('Gagal Memindai')
      if (timerRef.current) clearTimeout(timerRef.current)
      timerRef.current = setTimeout(() => {
        resetToReady()
      }, 2500)
    } finally {
      // Selalu siap menerima scan berikutnya
      setTimeout(() => {
        if (inputRef.current) {
          inputRef.current.focus()
          inputRef.current.select()
        }
      }, 50)
    }
  }

  // Global Keydown Listener for USB HID Barcode Scanner:
  // Jika kasir memindai saat fokus berada di luar input (tapi tidak sedang mengetik di input lain),
  // otomatis arahkan fokus ke input scanner.
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      // Abaikan jika sedang mengetik di input/textarea lain
      const activeEl = document.activeElement
      if (
        activeEl &&
        (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.getAttribute('contenteditable') === 'true') &&
        activeEl !== inputRef.current
      ) {
        return
      }

      // Jika tombol printable ditekan di luar input, arahkan fokus ke scanner
      if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
        if (inputRef.current && document.activeElement !== inputRef.current) {
          inputRef.current.focus()
        }
      }
    }

    window.addEventListener('keydown', handleGlobalKeyDown)
    return () => {
      window.removeEventListener('keydown', handleGlobalKeyDown)
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [])

  return (
    <div className={`relative flex items-center ${className}`}>
      <form onSubmit={handleSubmit} className="relative w-full flex items-center">
        {/* Ikon Barcode */}
        <div className="absolute left-3.5 top-1/2 -translate-y-1/2 flex items-center gap-1.5 pointer-events-none z-10">
          <ScanBarcode
            className={`w-4 h-4 transition-colors ${
              status === 'ready'
                ? 'text-stone-500'
                : status === 'processing'
                ? 'text-amber-600'
                : 'text-rose-600'
            }`}
          />
        </div>

        {/* Input Barcode */}
        <input
          ref={inputRef}
          type="text"
          value={barcodeInput}
          onChange={(e) => setBarcodeInput(e.target.value)}
          disabled={disabled || status === 'processing'}
          placeholder="Scan barcode produk di sini..."
          style={{ color: '#1c1917' }}
          className={`w-full pl-10 pr-36 py-2 bg-white border rounded-xl text-xs sm:text-sm font-medium font-mono text-stone-900 placeholder:text-stone-400 placeholder:font-sans focus:outline-none shadow-2xs transition-all select-text ${
            status === 'ready'
              ? 'border-[#E8E1D9] focus:ring-2 focus:ring-[#2A1810]/20 focus:border-[#2A1810]'
              : status === 'processing'
              ? 'border-amber-400 ring-2 ring-amber-400/20 bg-amber-50/30'
              : 'border-rose-400 ring-2 ring-rose-400/20 bg-rose-50/30'
          }`}
        />

        {/* Tombol Hapus Input jika ada teks */}
        {barcodeInput && status !== 'processing' && (
          <button
            type="button"
            onClick={() => {
              setBarcodeInput('')
              resetToReady()
              inputRef.current?.focus()
            }}
            className="absolute right-28 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 p-0.5 rounded-full transition-colors cursor-pointer"
            title="Bersihkan input"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}

        {/* Indikator Status Scanner (Hijau: Siap, Kuning: Memproses, Merah: Gagal/Tidak Ditemukan) */}
        <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1.5 px-2 py-0.5 rounded-lg text-[11px] font-semibold tracking-tight pointer-events-none select-none">
          {status === 'ready' && (
            <span className="inline-flex items-center gap-1.5 text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 rounded-md">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>{statusMessage}</span>
            </span>
          )}

          {status === 'processing' && (
            <span className="inline-flex items-center gap-1.5 text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md">
              <Loader2 className="w-3 h-3 animate-spin text-amber-600" />
              <span>{statusMessage}</span>
            </span>
          )}

          {status === 'error' && (
            <span className="inline-flex items-center gap-1.5 text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-md">
              <AlertCircle className="w-3 h-3 text-rose-600" />
              <span>{statusMessage}</span>
            </span>
          )}
        </div>
      </form>
    </div>
  )
}
