'use client'

import React, { useSyncExternalStore } from 'react'
import { Printer, CheckCircle2, RotateCcw, Clock } from 'lucide-react'
import { ProsesTransaksiPayload } from '@/types/pos'
import { formatDateIndo } from '@/lib/utils'
import { ReceiptPaper } from '@/components/pos/ReceiptPaper'

const emptySubscribe = () => () => {}

function formatReceiptNow(): string {
  const now = new Date()
  const currentDate = formatDateIndo(now)
  const currentTime = now.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
  }).replace(':', '.')
  return `${currentDate}, ${currentTime}`
}

interface ReceiptModalProps {
  isOpen: boolean
  onClose: () => void
  transaction: ProsesTransaksiPayload | null
}

export function ReceiptModal({ isOpen, onClose, transaction }: ReceiptModalProps) {
  const nowLabel = useSyncExternalStore(
    emptySubscribe,
    formatReceiptNow,
    () => ''
  )

  if (!isOpen || !transaction) return null

  const isDebt = transaction.metode_pembayaran === 'Hutang'

  const handlePrint = () => {
    window.print()
  }

  const tanggalLabel = transaction.tanggal
    ? `${formatDateIndo(new Date(transaction.tanggal))}, ${new Date(
        transaction.tanggal
      )
        .toLocaleTimeString('id-ID', {
          hour: '2-digit',
          minute: '2-digit',
        })
        .replace(':', '.')}`
    : nowLabel

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl w-full max-w-[420px] shadow-2xl border border-stone-200 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Receipt Header Banner */}
        <div
          className={`px-5 py-4 text-white flex items-center gap-3.5 shrink-0 print:hidden ${
            isDebt ? 'bg-amber-600' : 'bg-emerald-600'
          }`}
        >
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              isDebt ? 'bg-white/15 text-amber-50' : 'bg-white/15 text-emerald-50'
            }`}
          >
            {isDebt ? (
              <Clock className="w-5 h-5" />
            ) : (
              <CheckCircle2 className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0">
            <h3 className="font-bold text-sm sm:text-base leading-tight">
              {isDebt ? 'Transaksi Hutang Tercatat' : 'Transaksi Berhasil!'}
            </h3>
            <p
              className={`text-xs mt-0.5 leading-snug ${
                isDebt ? 'text-amber-100' : 'text-emerald-100'
              }`}
            >
              {isDebt
                ? 'Stok berkurang otomatis · Status: Belum Lunas.'
                : 'Penjualan tersimpan dan stok barang berkurang otomatis.'}
            </p>
          </div>
        </div>

        {/* Scrollable Struk Preview Area */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 bg-[#F4EFE8] print:p-0 print:bg-white">
          <ReceiptPaper
            data={{
              no_struk: transaction.no_struk,
              tanggalLabel,
              catatan: transaction.catatan,
              metode_pembayaran: transaction.metode_pembayaran,
              status_transaksi: isDebt ? 'Belum Lunas' : 'Selesai',
              subtotal: transaction.subtotal,
              diskon: transaction.diskon,
              total_harga: transaction.total_harga,
              uang_diterima: transaction.uang_diterima,
              uang_kembalian: transaction.uang_kembalian,
              items: transaction.items.map((item) => ({
                nama: item.nama_produk,
                jumlah: item.jumlah,
                harga_satuan: item.harga_satuan,
                subtotal: item.subtotal,
              })),
            }}
          />
        </div>

        {/* Modal Buttons */}
        <div className="p-4 bg-white border-t border-stone-200 flex items-center gap-2.5 shrink-0 print:hidden">
          <button
            type="button"
            onClick={handlePrint}
            className="flex-1 py-2.5 px-3 rounded-xl border border-stone-200 text-stone-700 hover:bg-stone-50 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>Cetak Struk</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2.5 px-3 rounded-xl bg-[#3D2314] hover:bg-[#2C190E] text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-sm"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Transaksi Baru</span>
          </button>
        </div>
      </div>
    </div>
  )
}
