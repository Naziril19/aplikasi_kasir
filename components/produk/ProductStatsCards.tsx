'use client'

import React, { useEffect, useRef } from 'react'
import { CountUp } from 'countup.js'
import { ProductStats } from '@/types/pos'
import { formatRupiah, formatNumber } from '@/lib/utils'

interface ProductStatsCardsProps {
  stats: ProductStats
}

interface CountUpValueProps {
  value: number
  format?: 'number' | 'currency'
  duration?: number
}

function CountUpValue({
  value,
  format = 'number',
  duration = 1.2,
}: CountUpValueProps) {
  const spanRef = useRef<HTMLSpanElement | null>(null)
  const countUpRef = useRef<CountUp | null>(null)
  const lastValueRef = useRef<number>(value)

  useEffect(() => {
    const el = spanRef.current
    if (!el) return

    const instance = new CountUp(el, value, {
      startVal: 0,
      duration,
      useEasing: true,
      formattingFn: format === 'currency' ? formatRupiah : formatNumber,
    })

    if (!instance.error) {
      countUpRef.current = instance
      lastValueRef.current = value
      instance.start()
    } else {
      el.textContent = format === 'currency' ? formatRupiah(value) : formatNumber(value)
    }

    return () => {
      instance.onDestroy()
      countUpRef.current = null
    }
    // Inisialisasi hanya sekali saat mount (per format/duration)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [format, duration])

  useEffect(() => {
    if (!countUpRef.current) return
    if (lastValueRef.current === value) return
    lastValueRef.current = value
    countUpRef.current.update(value)
  }, [value])

  return (
    <span ref={spanRef}>
      {format === 'currency' ? formatRupiah(0) : formatNumber(0)}
    </span>
  )
}

export function ProductStatsCards({ stats }: ProductStatsCardsProps) {
  return (
    <div className="bg-white border border-[#E8E1D9] rounded-2xl p-5 sm:p-6 shadow-xs mb-6 shrink-0">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)]">
        {/* 1. Total Produk */}
        <div className="flex flex-col justify-between min-w-0 pb-4 sm:pb-5 sm:pr-6 lg:pb-0 lg:pr-6 border-b border-stone-200/80 sm:border-r lg:border-b-0">
          <span className="text-xs text-stone-500 font-medium block mb-2">
            Total Produk
          </span>
          <div className="text-2xl xl:text-[28px] 2xl:text-[32px] font-extrabold text-stone-900 leading-none mb-2 tracking-tight tabular-nums whitespace-nowrap">
            <CountUpValue value={stats.total_produk} duration={1.1} />
          </div>
          <span className="text-xs text-stone-400 font-normal truncate">
            <CountUpValue value={stats.total_unit_stok} duration={1.2} /> total unit stok
          </span>
        </div>

        {/* 2. Nilai Persediaan (HPP) */}
        <div className="flex flex-col justify-between min-w-0 py-4 sm:pt-0 sm:pb-5 sm:pl-6 lg:py-0 lg:px-6 border-b border-stone-200/80 lg:border-r lg:border-b-0">
          <span className="text-xs text-stone-500 font-medium block mb-2">
            Nilai Persediaan (HPP)
          </span>
          <div className="text-2xl xl:text-[28px] 2xl:text-[32px] font-extrabold text-stone-900 leading-none mb-2 tracking-tight tabular-nums whitespace-nowrap">
            <CountUpValue value={stats.nilai_persediaan_hpp} format="currency" duration={1.4} />
          </div>
          <span className="text-xs text-stone-400 font-normal truncate">
            Berdasarkan harga modal aktif
          </span>
        </div>

        {/* 3. Stok Menipis */}
        <div className="flex flex-col justify-between min-w-0 py-4 sm:pt-5 sm:pb-0 sm:pr-6 lg:py-0 lg:px-6 border-b border-stone-200/80 sm:border-b-0 sm:border-r">
          <span className="text-xs text-stone-500 font-medium block mb-2">
            Stok Menipis
          </span>
          <div className="text-2xl xl:text-[28px] 2xl:text-[32px] font-extrabold text-[#C96B1E] leading-none mb-2 tracking-tight tabular-nums whitespace-nowrap">
            <CountUpValue value={stats.stok_menipis} duration={1.0} />
          </div>
          <span className="text-xs text-stone-400 font-normal truncate">
            Produk dengan stok 1–8 unit
          </span>
        </div>

        {/* 4. Stok Habis */}
        <div className="flex flex-col justify-between min-w-0 pt-4 sm:pt-5 sm:pl-6 lg:pt-0 lg:pl-6">
          <span className="text-xs text-stone-500 font-medium block mb-2">
            Stok Habis
          </span>
          <div className="text-2xl xl:text-[28px] 2xl:text-[32px] font-extrabold text-rose-600 leading-none mb-2 tracking-tight tabular-nums whitespace-nowrap">
            <CountUpValue value={stats.stok_habis} duration={1.0} />
          </div>
          <span className="text-xs text-stone-400 font-normal truncate">
            Perlu pengisian ulang segera
          </span>
        </div>
      </div>
    </div>
  )
}
