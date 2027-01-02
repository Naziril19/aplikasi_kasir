import React, { useId } from 'react'
import { cn } from '@/lib/utils'

interface StoreLogoProps {
  className?: string
  /** Gunakan tampilan monokrom hitam-putih untuk cetak struk thermal */
  mono?: boolean
}

export function StoreLogo({ className, mono = false }: StoreLogoProps) {
  const uid = useId().replace(/:/g, '')
  const bgId = `sp-bg-${uid}`
  const goldId = `sp-gold-${uid}`
  const goldSoftId = `sp-gold-soft-${uid}`
  const creamId = `sp-cream-${uid}`

  const fillBg = mono ? '#FFFFFF' : `url(#${bgId})`
  const strokeOuter = mono ? '#111111' : `url(#${goldId})`
  const strokeInner = mono ? '#111111' : '#F59E0B'
  const fillWrench = mono ? '#111111' : `url(#${creamId})`
  const fillCutout = mono ? '#FFFFFF' : '#2A1810'
  const fillHammerHandle = mono ? '#111111' : `url(#${goldSoftId})`
  const fillHammerHead = mono ? '#111111' : `url(#${goldId})`
  const fillGripLine = mono ? '#FFFFFF' : '#92400E'
  const fillStrikeFace = mono ? '#111111' : '#FEF3C7'

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      fill="none"
      role="img"
      aria-label="Logo Suparman Perkakas"
      className={cn('shrink-0', className)}
    >
      {!mono && (
        <defs>
          <linearGradient id={bgId} x1="10" y1="6" x2="54" y2="58" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#4A2B1D" />
            <stop offset="55%" stopColor="#2F1B12" />
            <stop offset="100%" stopColor="#1E100A" />
          </linearGradient>
          <linearGradient id={goldId} x1="8" y1="4" x2="56" y2="60" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FDE68A" />
            <stop offset="45%" stopColor="#F59E0B" />
            <stop offset="100%" stopColor="#B45309" />
          </linearGradient>
          <linearGradient id={goldSoftId} x1="16" y1="16" x2="48" y2="48" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FEF3C7" />
            <stop offset="100%" stopColor="#F59E0B" />
          </linearGradient>
          <linearGradient id={creamId} x1="18" y1="14" x2="46" y2="50" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="100%" stopColor="#E7DDD2" />
          </linearGradient>
        </defs>
      )}

      {/* Outer Rounded Hex Nut Badge */}
      <path
        d="M27.5 3.6c2.78-1.6 6.22-1.6 9 0l18.3 10.57c2.78 1.6 4.5 4.57 4.5 7.79v20.08c0 3.22-1.72 6.19-4.5 7.79L36.5 60.4c-2.78 1.6-6.22 1.6-9 0L9.2 49.83c-2.78-1.6-4.5-4.57-4.5-7.79V21.96c0-3.22 1.72-6.19 4.5-7.79L27.5 3.6Z"
        fill={fillBg}
        stroke={strokeOuter}
        strokeWidth="2.6"
      />

      {/* Subtle Inner Hairline Ring */}
      <path
        d="M29 8.1c1.85-1.07 4.15-1.07 6 0l15.4 8.89c1.85 1.07 3 3.05 3 5.19v17.64c0 2.14-1.15 4.12-3 5.19L35 53.9c-1.85 1.07-4.15 1.07-6 0l-15.4-8.89c-1.85-1.07-3-3.05-3-5.19V22.18c0-2.14 1.15-4.12 3-5.19L29 8.1Z"
        stroke={strokeInner}
        strokeOpacity={mono ? 0.25 : 0.22}
        strokeWidth="1"
      />

      <g transform="translate(0 -0.4)">
        {/* Crossed Wrench (Cream Ivory) */}
        <g transform="rotate(45 32 32)">
          <rect x="29.3" y="21" width="5.4" height="27.5" rx="2.7" fill={fillWrench} />
          <path
            d="M24.2 18.8c0-4.3 3.5-7.8 7.8-7.8 4.3 0 7.8 3.5 7.8 7.8 0 3.3-2.1 6.2-5.1 7.3v-1.2h-5.4v1.2c-3-1.1-5.1-4-5.1-7.3Z"
            fill={fillWrench}
          />
          <path d="M29.4 10.6h5.2v6.6l-2.6 1.7-2.6-1.7v-6.6Z" fill={fillCutout} />
          <rect
            x="31.2"
            y="38.2"
            width="1.6"
            height="6.8"
            rx="0.8"
            fill={fillCutout}
            fillOpacity={mono ? 0.85 : 0.35}
          />
        </g>

        {/* Crossed Hammer (Brushed Gold) */}
        <g transform="rotate(-45 32 32)">
          <rect x="27.7" y="19.5" width="8.6" height="30.5" rx="4.3" fill={fillCutout} />
          <rect x="29.4" y="20.5" width="5.2" height="28.2" rx="2.6" fill={fillHammerHandle} />
          <rect x="29.4" y="42.2" width="5.2" height="1.2" fill={fillGripLine} fillOpacity={mono ? 0.7 : 0.45} />
          <rect x="29.4" y="44.8" width="5.2" height="1.2" fill={fillGripLine} fillOpacity={mono ? 0.7 : 0.45} />
          <path
            d="M21.4 15.2c0-1.1.9-2 2-2h14.4c2.8 0 5.4 1.3 6.9 3.6.35.53-.02 1.24-.66 1.24h-4.6c-.85 0-1.54.69-1.54 1.54v1.12H26.4v-1.2c0-.9-.72-1.62-1.62-1.62h-1.38c-1.1 0-2-.9-2-2v-.68Z"
            fill={fillHammerHead}
            stroke={fillCutout}
            strokeWidth="1.2"
          />
          <rect x="20.8" y="13.8" width="3.2" height="5.4" rx="1.2" fill={fillStrikeFace} />
        </g>
      </g>
    </svg>
  )
}
