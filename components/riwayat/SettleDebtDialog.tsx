'use client'

import React, { useState } from 'react'
import {
  CheckCircle2,
  HandCoins,
  X,
  Loader2,
  Banknote,
  QrCode,
  Building2,
} from 'lucide-react'
import { Transaksi } from '@/types/pos'
import { formatRupiah, formatNumber, cn } from '@/lib/utils'

type SettlementMethod = 'Tunai' | 'QRIS' | 'Transfer'

interface SettleDebtDialogProps {
  isOpen: boolean
  onClose: () => void
  transaction: Transaksi | null
  onConfirmSettle: (
    id_transaksi: string,
    metodePelunasan: SettlementMethod,
    uangDiterima: number,
    uangKembalian: number,
    catatanPelunasan?: string
  ) => Promise<void>
}

export function SettleDebtDialog({
  isOpen,
  onClose,
  transaction,
  onConfirmSettle,
}: SettleDebtDialogProps) {
  const [method, setMethod] = useState<SettlementMethod>('Tunai')
  const [cashReceived, setCashReceived] = useState<number>(transaction?.total_harga || 0)
  const [note, setNote] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  if (!isOpen || !transaction) return null

  const totalDebt = Number(transaction.total_harga) || 0
  const effectiveCash = method === 'Tunai' ? cashReceived : totalDebt
  const changeAmount = method === 'Tunai' ? Math.max(0, cashReceived - totalDebt) : 0
  const isCashInsufficient = method === 'Tunai' && cashReceived < totalDebt

  const handleCashChange = (valStr: string) => {
    const cleanDigits = valStr.replace(/\D/g, '')
    if (!cleanDigits) {
      setCashReceived(0)
      return
    }
    const parsed = parseInt(cleanDigits, 10) || 0
    setCashReceived(Math.min(parsed, 1_000_000_000))
  }

  const handleConfirm = async () => {
    if (isCashInsufficient) return
    setIsSubmitting(true)
    try {
      await onConfirmSettle(
        transaction.id_transaksi,
        method,
        effectiveCash,
        changeAmount,
        note.trim() || undefined
      )
      setNote('')
      onClose()
    } catch {
      // Handled in caller with toast
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl border border-stone-200 overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 bg-emerald-50/70 border-b border-emerald-100 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-100 flex items-center justify-center text-emerald-700 shrink-0">
              <HandCoins className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-stone-900">Pelunasan Hutang</h3>
              <p className="text-[11px] text-stone-500">
                Ubah status transaksi menjadi Selesai (Lunas)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="p-1 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-200/50 transition-colors cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-4">
          {/* Info Transaksi Hutang */}
          <div className="bg-[#FAF7F2] p-3.5 rounded-xl border border-[#E8E1D9] text-xs space-y-2">
            <div className="flex justify-between">
              <span className="text-stone-500">No. Struk:</span>
              <span className="font-bold text-stone-900">{transaction.no_struk}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-stone-500">Pelanggan:</span>
              <span className="font-semibold text-stone-800">
                {transaction.nama_pelanggan || 'Pelanggan Umum'}
              </span>
            </div>
            {transaction.catatan && (
              <div className="flex justify-between gap-4">
                <span className="text-stone-500 shrink-0">Catatan:</span>
                <span className="text-stone-700 text-right truncate">
                  {transaction.catatan}
                </span>
              </div>
            )}
            <div className="flex justify-between pt-2 border-t border-[#E8E1D9]">
              <span className="font-semibold text-stone-700">Total Hutang:</span>
              <span className="font-extrabold text-amber-700 text-sm">
                {formatRupiah(totalDebt)}
              </span>
            </div>
          </div>

          {/* Pilih Metode Pelunasan */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-stone-700">
              Metode Pembayaran Pelunasan
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'Tunai', label: 'Tunai', icon: Banknote },
                  { id: 'QRIS', label: 'QRIS', icon: QrCode },
                  { id: 'Transfer', label: 'Transfer', icon: Building2 },
                ] as const
              ).map((m) => {
                const isSelected = method === m.id
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setMethod(m.id)
                      if (m.id === 'Tunai' && cashReceived < totalDebt) {
                        setCashReceived(totalDebt)
                      }
                    }}
                    className={cn(
                      'py-2.5 px-2 rounded-xl text-xs font-semibold flex flex-col items-center justify-center gap-1 transition-all cursor-pointer',
                      isSelected
                        ? 'bg-[#3D2314] text-white shadow-xs'
                        : 'bg-white border border-stone-200/90 text-stone-700 hover:bg-stone-50'
                    )}
                  >
                    <m.icon className="w-4 h-4" />
                    <span>{m.label}</span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Nominal Tunai (jika metode Tunai) */}
          {method === 'Tunai' && (
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-stone-700">
                Uang Diterima
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-stone-400">
                  Rp
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={cashReceived > 0 ? formatNumber(cashReceived) : ''}
                  onChange={(e) => handleCashChange(e.target.value)}
                  placeholder="Nominal uang diterima"
                  className="w-full pl-10 pr-4 py-2 bg-stone-50 border border-stone-200/90 rounded-xl text-sm font-semibold text-stone-900 focus:outline-none focus:ring-2 focus:ring-[#3D2314]/20 focus:border-[#3D2314]"
                />
              </div>
              <div className="flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={() => setCashReceived(totalDebt)}
                  className="font-medium text-[#3D2314] hover:underline cursor-pointer"
                >
                  Uang Pas ({formatRupiah(totalDebt)})
                </button>
                <span
                  className={cn(
                    'font-bold',
                    isCashInsufficient
                      ? 'text-rose-600'
                      : changeAmount > 0
                      ? 'text-emerald-600'
                      : 'text-stone-600'
                  )}
                >
                  {isCashInsufficient
                    ? `Kurang ${formatRupiah(totalDebt - cashReceived)}`
                    : `Kembalian: ${formatRupiah(changeAmount)}`}
                </span>
              </div>
            </div>
          )}

          {/* Catatan Pelunasan */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-stone-700">
              Catatan Pelunasan <span className="font-normal text-stone-400">(opsional)</span>
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Contoh: Dibayar via transfer BCA / diterima kasir..."
              className="w-full px-3 py-2 bg-white border border-[#E8E1D9] rounded-xl text-xs text-stone-800 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 shadow-2xs"
            />
          </div>
        </div>

        {/* Action Buttons */}
        <div className="px-6 py-3.5 bg-[#FAF7F2] border-t border-stone-200 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-stone-600 hover:text-stone-900 hover:bg-stone-200/60 transition-colors cursor-pointer disabled:opacity-50"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={isSubmitting || isCashInsufficient}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold shadow-xs transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Memproses...</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Konfirmasi Lunas</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}
