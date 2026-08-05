import {
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
  useCallback,
  useRef,
  useState
} from 'react'

import { isSmartZoomWheel } from '@/lib/trackpad-gestures'

interface Transform {
  scale: number
  x: number
  y: number
}

const MIN_SCALE = 0.25
const MAX_SCALE = 8
const WHEEL_STEP = 1.1
const BUTTON_STEP = 1.25

const clamp = (scale: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale))

/** Compute a scale that fits content into the viewport with optional padding. */
export function computeFitScale(
  contentWidth: number,
  contentHeight: number,
  viewportWidth: number,
  viewportHeight: number,
  padding = 0.92
): number {
  if (contentWidth <= 0 || contentHeight <= 0 || viewportWidth <= 0 || viewportHeight <= 0) {
    return 1
  }

  return clamp(Math.min(viewportWidth / contentWidth, viewportHeight / contentHeight) * padding)
}

/**
 * Headless pan/zoom transform. Wheel zooms toward the cursor, drag pans, buttons
 * zoom toward centre. Returns the transform style plus the surface handlers, so
 * any content (SVG, image, canvas) can be made pan/zoomable.
 */
export function useZoomPan() {
  const [transform, setTransform] = useState<Transform>({ scale: 1, x: 0, y: 0 })
  const drag = useRef<{ x: number; y: number } | null>(null)
  const [panning, setPanning] = useState(false)

  // Zoom toward (cx, cy), measured from the surface centre, keeping that point fixed.
  const zoomAt = useCallback((factor: number, cx = 0, cy = 0) => {
    setTransform(prev => {
      const scale = clamp(prev.scale * factor)
      const k = scale / prev.scale

      return { scale, x: cx - k * (cx - prev.x), y: cy - k * (cy - prev.y) }
    })
  }, [])

  const onWheel = useCallback(
    (event: ReactWheelEvent) => {
      event.preventDefault()

      // macOS smart zoom (two-finger double-tap) → reset, not zoom-in.
      if (isSmartZoomWheel(event)) {
        setTransform({ scale: 1, x: 0, y: 0 })

        return
      }

      const rect = event.currentTarget.getBoundingClientRect()
      const cx = event.clientX - rect.left - rect.width / 2
      const cy = event.clientY - rect.top - rect.height / 2

      zoomAt(event.deltaY < 0 ? WHEEL_STEP : 1 / WHEEL_STEP, cx, cy)
    },
    [zoomAt]
  )

  const onPointerDown = useCallback((event: ReactPointerEvent) => {
    event.currentTarget.setPointerCapture(event.pointerId)
    setTransform(prev => {
      drag.current = { x: event.clientX - prev.x, y: event.clientY - prev.y }

      return prev
    })
    setPanning(true)
  }, [])

  const onPointerMove = useCallback((event: ReactPointerEvent) => {
    if (!drag.current) {
      return
    }

    const start = drag.current

    setTransform(prev => ({ ...prev, x: event.clientX - start.x, y: event.clientY - start.y }))
  }, [])

  const endPan = useCallback(() => {
    drag.current = null
    setPanning(false)
  }, [])

  const reset = useCallback(() => setTransform({ scale: 1, x: 0, y: 0 }), [])
  const zoomIn = useCallback(() => zoomAt(BUTTON_STEP), [zoomAt])
  const zoomOut = useCallback(() => zoomAt(1 / BUTTON_STEP), [zoomAt])

  const fitToView = useCallback(
    (
      contentWidth: number,
      contentHeight: number,
      viewportWidth: number,
      viewportHeight: number,
      padding = 0.92
    ) => {
      const scale = computeFitScale(contentWidth, contentHeight, viewportWidth, viewportHeight, padding)
      setTransform({ scale, x: 0, y: 0 })
      return scale
    },
    []
  )

  const style: CSSProperties = {
    transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})`
  }

  return {
    fitToView,
    panning,
    reset,
    scale: transform.scale,
    stageProps: { onPointerDown, onPointerLeave: endPan, onPointerMove, onPointerUp: endPan, onWheel },
    style,
    zoomIn,
    zoomOut
  }
}
