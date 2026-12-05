import { useEffect, useRef } from 'react'

/**
 * Normalised tilt input in the range -1..1, from the mouse on desktop or the
 * phone's gyroscope on mobile. Honours reduced-motion.
 */
export function usePointerParallax() {
  const value = useRef({ x: 0, y: 0 })

  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const onPointer = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      value.current.x = (e.clientX / innerWidth) * 2 - 1
      value.current.y = (e.clientY / innerHeight) * 2 - 1
    }
    const onTilt = (e: DeviceOrientationEvent) => {
      if (e.beta == null || e.gamma == null) return
      value.current.x = clamp(e.gamma / 30)
      value.current.y = clamp((e.beta - 45) / 30)
    }

    // iOS asks permission for motion data, and only after a tap.
    const DOE = DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> }
    const onFirstTap = () => {
      DOE.requestPermission?.()
        .then((r) => r === 'granted' && addEventListener('deviceorientation', onTilt))
        .catch(() => {})
    }

    addEventListener('pointermove', onPointer)
    if (DOE.requestPermission) addEventListener('pointerdown', onFirstTap, { once: true })
    else addEventListener('deviceorientation', onTilt)

    return () => {
      removeEventListener('pointermove', onPointer)
      removeEventListener('pointerdown', onFirstTap)
      removeEventListener('deviceorientation', onTilt)
    }
  }, [])

  return value
}

const clamp = (v: number) => Math.max(-1, Math.min(1, v))
