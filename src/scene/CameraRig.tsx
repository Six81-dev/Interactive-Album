import { useFrame, useThree } from '@react-three/fiber'
import { useRef } from 'react'
import * as THREE from 'three/webgpu'
import { formatStore } from '../app/format'
import { viewStore, type View } from '../app/view'
import { frameFor, SCALE, type Frame } from '../formats/layout'
import { zoomStore } from '../booklet/zoomStore'

// Frames whatever the current view is about, for any screen shape, and glides
// between views like a hand-held camera rather than cutting.

/** Share of the screen the subject may fill, leaving room for the UI. */
function fill(view: View, portrait: boolean) {
  if (portrait) {
    if (view === 'booklet') return { w: 0.96, h: 0.42, lift: 0.1 }
    if (view === 'shelf') return { w: 0.98, h: 0.4, lift: 0.12 }
    if (view === 'open') return { w: 0.94, h: 0.3, lift: 0.17 }
    return { w: 0.74, h: 0.3, lift: 0.17 }
  }
  if (view === 'booklet') return { w: 0.88, h: 0.7, lift: 0.04 }
  if (view === 'shelf') return { w: 0.62, h: 0.62, lift: 0.04 }
  if (view === 'open') return { w: 0.46, h: 0.5, lift: 0.04 }
  return { w: 0.36, h: 0.52, lift: 0.04 }
}

/** The frame the camera aims for, including the reader's zoom. */
export function targetFrame(): Frame {
  const view = viewStore.get()
  const f = frameFor(formatStore.get(), view)
  if (view !== 'booklet') return f
  const z = zoomStore.get()
  return { centre: f.centre.clone().add(new THREE.Vector3(z.x, z.y, 0)), w: f.w / z.scale, h: f.h / z.scale }
}

/** Where the camera goes to show a frame, and how much of the world it sees there. */
export function viewFor(f: Frame, view: View, width: number, height: number, fov: number) {
  const aspect = width / height
  const k = fill(view, aspect < 1)
  const tanHalf = Math.tan(THREE.MathUtils.degToRad(fov / 2))
  const dist = Math.max(f.w / (2 * tanHalf * aspect * k.w), f.h / (2 * tanHalf * k.h))
  const visibleH = 2 * tanHalf * dist
  const target = f.centre.clone()
  target.y -= visibleH * k.lift
  return { target, dist, visibleH, visibleW: visibleH * aspect }
}

export function CameraRig() {
  const { camera, size } = useThree()
  const look = useRef(new THREE.Vector3())
  const first = useRef(true)

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.1)
    const cam = camera as THREE.PerspectiveCamera
    const view = viewStore.get()
    const { target, dist } = viewFor(targetFrame(), view, size.width, size.height, cam.fov)
    const pos = target.clone().add(new THREE.Vector3(0, 0, dist))

    // Glide between views; follow fingers closely while pinching or panning.
    const rate = zoomStore.get().live ? 16 : view === 'booklet' ? 5 : 3.2
    const t = first.current ? 1 : 1 - Math.exp(-dt * rate)
    first.current = false
    cam.position.lerp(pos, t)
    look.current.lerp(target, t)
    cam.lookAt(look.current)

    // Fit the depth range snugly around what is on screen. Phone GPUs have
    // little depth precision to spare, and a near plane far too close to the
    // camera spends it all there, leaving thin layers (pages, sleeves, lids)
    // to flicker through each other.
    const d = cam.position.distanceTo(look.current)
    const sc = SCALE[formatStore.get()]
    const near = Math.max(0.05, d * 0.3)
    const far = d + 4 * sc + 4
    if (Math.abs(cam.near - near) > near * 0.02 || Math.abs(cam.far - far) > far * 0.02) {
      cam.near = near
      cam.far = far
      cam.updateProjectionMatrix()
    }
  })

  return null
}
