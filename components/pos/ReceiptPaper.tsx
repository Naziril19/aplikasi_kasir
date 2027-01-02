'use client'

import React from 'react'
import { AlertTriangle } from 'lucide-react'
import { StoreLogo } from '@/components/pos/StoreLogo'
import { formatRupiah } from '@/lib/utils'

export interface ReceiptPaperItem {
  nama: string
  jumlah: number
  harga_satuan: number
  subtotal: number
}

export interface ReceiptPaperData {
  no_struk: string
  tanggalLabel: string
  nama_kasir?: string | null
  nama_pelanggan?: string | null
  catatan?: string | null
  metode_pembayaran: string
  status_transaksi: 'Selesai' | 'Belum Lunas' | 'Dibatalkan' | 'Batal'
  subtotal: number
  diskon: number
  total_harga: number
  uang_diterima?: number
  uang_kembalian?: number
  alasan_pembatalan?: string | null
  dibatalkan_pada_label?: string | null
  items: ReceiptPaperItem[]
}

interface ReceiptPaperProps {
  data: ReceiptPaperData
}

export function ReceiptPaper({ data }: ReceiptPaperProps) {
  const isCancelled =
    data.status_transaksi === 'Dibatalkan' || data.status_transaksi === 'Batal'
  const isUnpaid = data.status_transaksi === 'Belum Lunas' || data.metode_pembayaran === 'Hutang'
  const totalQty = data.items.reduce((sum, item) => sum + (item.jumlah || 0), 0)

  const docTitle = isUnpaid ? 'NOTA HUTANG' : 'STRUK PEMBAYARAN'

  const statusBadgeClass = isCancelled
    ? 'bg-rose-50 text-rose-700 border-rose-200 print:border-black print:text-black print:bg-white'
    : isUnpaid
    ? 'bg-amber-50 text-amber-800 border-amber-200 print:border-black print:text-black print:bg-white'
    : 'bg-emerald-50 text-emerald-700 border-emerald-200 print:border-black print:text-black print:bg-white'

  const statusLabel = isCancelled
    ? 'Dibatalkan'
    : isUnpaid
    ? 'Belum Lunas'
    : 'Lunas'

  return (
    <div
      id="printable-receipt"
      className="w-full max-w-[340px] mx-auto bg-white rounded-xl border border-[#E8E1D9] shadow-xs print:max-w-full print:rounded-none print:border-0 print:shadow-none text-stone-800 overflow-hidden"
    >
      {/* Top accent strip (screen only) */}
      <div
        className={`h-1 w-full print:hidden ${
          isCancelled
            ? 'bg-rose-500'
            : isUnpaid
            ? 'bg-amber-500'
            : 'bg-[#3D2314]'
        }`}
      />

      <div className="p-5 sm:p-6 print:p-3 space-y-4">
        {/* Banner Pembatalan */}
        {isCancelled && (
          <div className="bg-rose-50 border border-rose-200 text-rose-800 p-2.5 rounded-lg text-center space-y-0.5 print:border-black print:bg-white print:text-black">
            <div className="flex items-center justify-center gap-1.5 font-bold text-[11px] uppercase tracking-wider">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>Transaksi Dibatalkan</span>
            </div>
            {data.dibatalkan_pada_label && (
              <p className="text-[10px] text-rose-600 print:text-black">
                Pada: {data.dibatalkan_pada_label}
              </p>
            )}
            {data.alasan_pembatalan && (
              <p className="text-[10px] text-rose-700 italic break-words print:text-black">
                &quot;{data.alasan_pembatalan}&quot;
              </p>
            )}
          </div>
        )}

        {/* A. Header Toko */}
        <div className="text-center space-y-1.5 pb-3.5 border-b border-dashed border-stone-300">
          <div className="flex justify-center mb-1">
            <StoreLogo className="w-11 h-11 drop-shadow-xs print:hidden" />
            <StoreLogo mono className="hidden print:block w-10 h-10" />
          </div>
          <div>
            <h4 className="font-extrabold text-[15px] tracking-[0.12em] text-stone-950 uppercase leading-tight">
              Suparman Perkakas
            </h4>
            <p className="text-[11px] font-medium text-stone-500 mt-0.5">
              Toko Perkakas &amp; Alat Bangunan
            </p>
          </div>
          <p className="text-[10px] text-stone-400 leading-relaxed max-w-[260px] mx-auto">
            Jl. Stroberi Raya Indah BMI No.17 A i.2, Bojongmalaka, Kec. Baleendah,
            Kab. Bandung, Jawa Barat 40375
          </p>
          <div className="pt-1">
            <span className="inline-block px-2.5 py-0.5 rounded-full bg-stone-100 text-stone-700 text-[10px] font-bold tracking-[0.14em] uppercase print:bg-white print:border print:border-black print:text-black">
              {docTitle}
            </span>
          </div>
        </div>

        {/* B. Informasi Transaksi */}
        <dl className="grid grid-cols-[84px_1fr] gap-x-2.5 gap-y-1.5 text-[11px] pb-3.5 border-b border-dashed border-stone-300">
          <dt className="text-stone-400">No. Struk</dt>
          <dd className="text-right font-mono font-bold text-stone-900 tabular-nums break-all">
            {data.no_struk}
          </dd>

          <dt className="text-stone-400">Waktu</dt>
          <dd className="text-right font-medium text-stone-700 tabular-nums">
            {data.tanggalLabel}
          </dd>

          {data.nama_kasir && (
            <>
              <dt className="text-stone-400">Kasir</dt>
              <dd className="text-right font-medium text-stone-700 break-words">
                {data.nama_kasir}
              </dd>
            </>
          )}

          {data.nama_pelanggan && (
            <>
              <dt className="text-stone-400">Pelanggan</dt>
              <dd className="text-right font-semibold text-stone-900 break-words">
                {data.nama_pelanggan}
              </dd>
            </>
          )}

          {data.catatan && (
            <>
              <dt className="text-stone-400">Catatan</dt>
              <dd className="text-right text-stone-600 break-words leading-snug">
                {data.catatan}
              </dd>
            </>
          )}
        </dl>

        {/* C. Daftar Barang */}
        <div className="pb-3.5 border-b border-dashed border-stone-300 space-y-2.5">
          <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-stone-400">
            <span>Item ({totalQty})</span>
            <span>Subtotal</span>
          </div>

          <div className="space-y-2.5">
            {data.items.map((item, idx) => (
              <div key={idx} className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-[12px] font-semibold text-stone-900 leading-snug break-words">
                    {item.nama}
                  </p>
                  <p className="text-[10.5px] font-mono text-stone-400 tabular-nums mt-0.5">
                    {item.jumlah} × {formatRupiah(item.harga_satuan)}
                  </p>
                </div>
                <span className="text-[12px] font-mono font-semibold text-stone-900 tabular-nums whitespace-nowrap shrink-0">
                  {formatRupiah(item.subtotal)}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* D. Ringkasan Biaya */}
        <div className="space-y-1.5 pb-3.5 border-b border-dashed border-stone-300 text-[11.5px]">
          <div className="flex items-center justify-between text-stone-500">
            <span>Subtotal</span>
            <span className="font-mono tabular-nums text-stone-700">
              {formatRupiah(data.subtotal)}
            </span>
          </div>

          {data.diskon > 0 && (
            <div className="flex items-center justify-between text-emerald-700 font-medium print:text-black">
              <span>Diskon</span>
              <span className="font-mono tabular-nums">
                - {formatRupiah(data.diskon)}
              </span>
            </div>
          )}

          <div className="flex items-baseline justify-between pt-2.5 mt-1 border-t border-stone-200">
            <span className="text-[12px] font-bold text-stone-900 uppercase tracking-wide">
              Total
            </span>
            <span className="text-[17px] font-extrabold font-mono text-stone-950 tabular-nums tracking-tight">
              {formatRupiah(data.total_harga)}
            </span>
          </div>
        </div>

        {/* E. Detail Pembayaran */}
        <div className="space-y-2 pb-3.5 border-b border-dashed border-stone-300 text-[11.5px]">
          <div className="flex items-center justify-between">
            <span className="text-stone-500">Metode Bayar</span>
            <span className="font-semibold text-stone-900">{data.metode_pembayaran}</span>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-stone-500">Status</span>
            <span
              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusBadgeClass}`}
            >
              {statusLabel}
            </span>
          </div>

          {data.metode_pembayaran === 'Tunai' && !isUnpaid && (
            <>
              <div className="flex items-center justify-between text-stone-500">
                <span>Uang Diterima</span>
                <span className="font-mono tabular-nums text-stone-800">
                  {formatRupiah(data.uang_diterima ?? data.total_harga)}
                </span>
              </div>
              <div className="flex items-center justify-between font-bold text-stone-900">
                <span>Kembalian</span>
                <span className="font-mono tabular-nums text-emerald-700 print:text-black">
                  {formatRupiah(data.uang_kembalian ?? 0)}
                </span>
              </div>
            </>
          )}

          {isUnpaid && !isCancelled && (
            <div className="flex items-center justify-between font-bold text-amber-800 bg-amber-50/80 border border-amber-200/70 rounded-lg px-2.5 py-1.5 print:bg-white print:border-black print:text-black">
              <span className="text-[11px]">Sisa Hutang</span>
              <span className="font-mono tabular-nums text-[12px]">
                {formatRupiah(data.total_harga)}
              </span>
            </div>
          )}
        </div>

        {/* F. Footer */}
        <div className="text-center space-y-1 pt-0.5">
          <p className="text-[11px] font-semibold text-stone-700">
            Terima kasih telah berbelanja!
          </p>
          <p className="text-[10px] text-stone-400 leading-relaxed">
            {isUnpaid
              ? 'Harap simpan nota ini sebagai bukti catatan hutang.'
              : 'Simpan struk ini sebagai bukti pembayaran yang sah.'}
          </p>
        </div>
      </div>
    </div>
  )
}
