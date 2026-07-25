import type { ReactNode } from 'react'
import { cn } from '../../lib/utils'

/**
 * Modern iPhone-style frame (Dynamic Island) for WhatsApp template previews.
 * Screen content must use h-full + flex so the chat area can scroll.
 */
interface IPhonePreviewFrameProps {
  children: ReactNode
  className?: string
  /** Outer width in px. */
  width?: number
}

export function IPhonePreviewFrame({
  children,
  className,
  width = 288,
}: IPhonePreviewFrameProps) {
  // iPhone 15 Pro-ish proportions — slightly taller so long templates fit better
  const height = Math.round(width * (20.5 / 9))
  const scale = width / 390
  const outerRadius = Math.round(52 * scale)
  const innerRadius = Math.round(44 * scale)
  const screenRadius = Math.round(40 * scale)
  const bezel = Math.max(8, Math.round(12 * scale))
  const islandW = Math.round(width * 0.28)
  const islandH = Math.max(20, Math.round(30 * scale))
  const islandTop = Math.max(10, Math.round(12 * scale))

  return (
    <div
      className={cn('relative shrink-0', className)}
      style={{ width, height }}
    >
      {/* Chassis */}
      <div
        className="absolute inset-0"
        style={{
          borderRadius: outerRadius,
          padding: bezel,
          background: 'linear-gradient(155deg, #4a4a4c 0%, #2c2c2e 28%, #1c1c1e 55%, #0a0a0a 100%)',
          boxShadow:
            '0 24px 48px rgba(0,0,0,0.28), 0 8px 16px rgba(0,0,0,0.16), inset 0 1px 0 rgba(255,255,255,0.14)',
        }}
      >
        <div
          className="relative flex h-full w-full flex-col overflow-hidden bg-black"
          style={{ borderRadius: innerRadius }}
        >
          {/* Screen — flex column so children can scroll */}
          <div
            className="relative m-[2px] flex min-h-0 flex-1 flex-col overflow-hidden"
            style={{
              borderRadius: screenRadius,
              background: '#e5ddd5',
            }}
          >
            {children}
          </div>

          {/* Dynamic Island */}
          <div
            className="pointer-events-none absolute left-1/2 z-30 -translate-x-1/2 rounded-full bg-black shadow-sm"
            style={{
              top: islandTop,
              width: islandW,
              height: islandH,
            }}
            aria-hidden
          />

          {/* Home indicator */}
          <div
            className="pointer-events-none absolute bottom-[7px] left-1/2 z-30 h-[4px] w-[36%] -translate-x-1/2 rounded-full bg-white/90"
            aria-hidden
          />
        </div>
      </div>

      {/* Side buttons */}
      <div className="absolute -left-[2px] top-[18%] h-6 w-[3px] rounded-l-sm bg-[#3a3a3c]" aria-hidden />
      <div className="absolute -left-[2px] top-[28%] h-10 w-[3px] rounded-l-sm bg-[#3a3a3c]" aria-hidden />
      <div className="absolute -left-[2px] top-[40%] h-10 w-[3px] rounded-l-sm bg-[#3a3a3c]" aria-hidden />
      <div className="absolute -right-[2px] top-[34%] h-14 w-[3px] rounded-r-sm bg-[#3a3a3c]" aria-hidden />
    </div>
  )
}
