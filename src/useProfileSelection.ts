import { useCallback, useRef, useState, type PointerEvent } from 'react'

type Range = { start: number; end: number }
type Press = { id: number; x: number; position: number; dragging: boolean }

function between(a: number, b: number): Range | null {
  return a === b ? null : { start: Math.min(a, b), end: Math.max(a, b) }
}

export function useProfileSelection(distance: number, seek: (d: number) => void) {
  const [anchor, setAnchor] = useState<number | null>(null)
  const [selection, setSelection] = useState<Range | null>(null)
  const [drag, setDrag] = useState<Range | null>(null)
  const press = useRef<Press | null>(null)

  const cancelDrag = useCallback(() => {
    press.current = null
    setDrag(null)
  }, [])

  const select = useCallback(
    (range: Range | null) => {
      cancelDrag()
      setAnchor(null)
      setSelection(range)
    },
    [cancelDrag],
  )

  function mark(position: number) {
    setSelection(anchor === null ? null : between(anchor, position))
    setAnchor(anchor === null ? position : null)
  }

  function position(e: PointerEvent) {
    const rect = e.currentTarget.getBoundingClientRect()
    return Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)) * distance
  }

  function onPointerDown(e: PointerEvent) {
    if (!e.isPrimary || e.button !== 0) return
    const d = position(e)
    e.currentTarget.setPointerCapture(e.pointerId)
    press.current = { id: e.pointerId, x: e.clientX, position: d, dragging: false }
    seek(d)
  }

  function onPointerMove(e: PointerEvent) {
    if (!e.isPrimary || (e.pointerType === 'touch' && !e.buttons)) return
    const d = position(e)
    seek(d)
    const p = press.current
    if (!p || p.id !== e.pointerId) return
    if (Math.abs(e.clientX - p.x) >= 4) p.dragging = true
    if (p.dragging) setDrag(between(p.position, d))
  }

  function onPointerUp(e: PointerEvent) {
    const p = press.current
    if (!p || p.id !== e.pointerId) return
    const d = position(e)
    if (p.dragging || Math.abs(e.clientX - p.x) >= 4) {
      setSelection(between(p.position, d))
      setAnchor(null)
      seek(d)
    } else if (selection) {
      setSelection(null)
    } else mark(p.position)
    cancelDrag()
  }

  return {
    range: drag ?? selection,
    anchor,
    select,
    clear: () => select(null),
    mark,
    handlers: { onPointerDown, onPointerMove, onPointerUp, onLostPointerCapture: cancelDrag },
  }
}
