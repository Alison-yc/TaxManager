import { useRef, useState, type PointerEvent } from 'react'

export function VatInteractionHandle({ detail }: { detail: boolean }) {
  const [position, setPosition] = useState<{ left: number; top: number }>()
  const [edge, setEdge] = useState<'left' | 'right'>()
  const offset = useRef<{ x: number; y: number } | null>(null)
  const dock = edge ?? (detail ? 'right' : 'left')

  function move(event: PointerEvent<HTMLDivElement>) {
    if (!offset.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return
    const { offsetWidth, offsetHeight } = event.currentTarget
    setPosition({
      left: Math.max(0, Math.min(window.innerWidth - offsetWidth, event.clientX - offset.current.x)),
      top: Math.max(0, Math.min(window.innerHeight - offsetHeight, event.clientY - offset.current.y)),
    })
  }

  function snap(event: PointerEvent<HTMLDivElement>) {
    if (!offset.current) return
    const rect = event.currentTarget.getBoundingClientRect()
    offset.current = null
    setEdge(rect.left + rect.width / 2 < window.innerWidth / 2 ? 'left' : 'right')
    setPosition({ left: -1, top: rect.top })
  }

  return (
    <div
      className={'vat-cum-interaction vat-cum-interaction--' + dock + (detail ? ' vat-cum-interaction--detail' : '')}
      style={position ? {
        top: 'clamp(0px, ' + position.top + 'px, calc(100vh - 92px))',
        bottom: 'auto',
        ...(position.left >= 0 ? { left: position.left, right: 'auto' } : {}),
      } : undefined}
      title="征纳互动，可拖动至屏幕两侧"
      onPointerDown={(event) => {
        if (event.button !== 0 || !event.isPrimary) return
        const rect = event.currentTarget.getBoundingClientRect()
        offset.current = { x: event.clientX - rect.left, y: event.clientY - rect.top }
        event.currentTarget.setPointerCapture(event.pointerId)
      }}
      onPointerMove={move}
      onPointerUp={snap}
      onPointerCancel={snap}
      onLostPointerCapture={snap}
    >
      <span>征纳互动</span><small aria-hidden="true">10</small>
    </div>
  )
}
