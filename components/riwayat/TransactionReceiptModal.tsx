'use client'

import React from 'react'
import { Printer, X } from 'lucide-react'
import { Transaksi } from '@/types/pos'
import { ReceiptPaper } from '@/components/pos/ReceiptPaper'

interface TransactionReceiptModalProps {
  isOpen: boolean
  onClose: () => void
  transaction: Transaksi | null
}

export function TransactionReceiptModal({
  isOpen,
  onClose,
  transaction,
}: TransactionReceiptModalProps) {
  if (!isOpen || !transaction) return null

  const isCancelled =
    transaction.status_transaksi === 'Dibatalkan' || transaction.status_transaksi === 'Batal'
  const isUnpaid =
    !isCancelled &&
    (transaction.status_transaksi === 'Belum Lunas' ||
      transaction.metode_pembayaran === 'Hutang')

  const handlePrint = () => {
    window.print()
  }

  const formatReceiptDate = (dateString: string) => {
    try {
      const d = new Date(dateString)
      const day = d.toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
      const time = d.toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
      }).replace(':', '.')
      return `${day}, ${time}`
    } catch {
      return dateString
    }
  }

  // Hindari menampilkan catatan duplikat jika nama_pelanggan sudah diisi dari catatan
  const displayCatatan =
    transaction.catatan && transaction.catatan !== transaction.nama_pelanggan
      ? transaction.catatan
      : null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl w-full max-w-[420px] shadow-2xl border border-stone-200 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Modal Top Bar (Hidden on print) */}
        <div className="px-5 py-3.5 bg-[#FAF7F2] border-b border-stone-200 flex items-center justify-between shrink-0 print:hidden">
          <div className="flex items-center gap-2">
            <h3 className="font-bold text-sm text-stone-900">Detail Struk Transaksi</h3>
            {isCancelled && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800">
                Dibatalkan
              </span>
            )}
            {isUnpaid && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                Belum Lunas
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-200/50 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Struk Preview Area */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 bg-[#F4EFE8] print:p-0 print:bg-white">
          <ReceiptPaper
            data={{
              no_struk: transaction.no_struk,
              tanggalLabel: formatReceiptDate(transaction.tanggal),
              nama_kasir: transaction.nama_kasir || 'Kasir Toko',
              nama_pelanggan: transaction.nama_pelanggan || 'Pelanggan Umum',
              catatan: displayCatatan,
              metode_pembayaran: transaction.metode_pembayaran,
              status_transaksi: transaction.status_transaksi,
              subtotal: transaction.subtotal,
              diskon: transaction.diskon,
              total_harga: transaction.total_harga,
              uang_diterima: transaction.uang_diterima,
              uang_kembalian: transaction.uang_kembalian,
              alasan_pembatalan: transaction.alasan_pembatalan,
              dibatalkan_pada_label: transaction.dibatalkan_pada
                ? formatReceiptDate(transaction.dibatalkan_pada)
                : null,
              items: (transaction.items || []).map((item) => ({
                nama:
                  item.nama_produk_snapshot ||
                  item.produk?.nama_produk ||
                  'Produk Perkakas',
                jumlah: item.jumlah,
                harga_satuan: item.harga_satuan,
                subtotal: item.subtotal,
              })),
            }}
          />
        </div>

        {/* Modal Action Buttons */}
        <div className="p-4 bg-white border-t border-stone-200 flex items-center justify-end gap-2.5 shrink-0 print:hidden">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl text-xs font-semibold text-stone-600 hover:text-stone-900 hover:bg-stone-100 transition-colors cursor-pointer"
          >
            Tutup
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#3D2314] hover:bg-[#2C190E] text-white rounded-xl text-xs font-bold shadow-sm transition-colors cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>Cetak Struk</span>
          </button>
        </div>
      </div>
    </div>
  )
}
