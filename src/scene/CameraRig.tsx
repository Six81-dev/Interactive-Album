import { useFrame, useThree } from '@react-three/fiber'
import { useRef } from 'react'
import * as THREE from 'three/webgpu'
import { viewStore, type View } from '../app/view'
import { PAGE } from '../booklet/Booklet'
import { bookletStore } from '../booklet/bookletStore'
import { DISCMAN_POS, READ_POS } from '../formats/cd/CdEdition'

// Frames whatever the current view is about, for any screen shape, and glides
// between views like a hand-held camera rather than cutting.

interface Frame {
  centre: THREE.Vector3
  w: number
  h: number
}

function frameFor(view: View): Frame {
  switch (view) {
    case 'case':
      return { centre: new THREE.Vector3(0, 0, 0), w: 1.5, h: 1.3 }
    case 'open':
      return { centre: new THREE.Vector3(0, 0, 0), w: 2.95, h: 1.3 }
    case 'player':
      return { centre: DISCMAN_POS.clone(), w: 1.6, h: 1.65 }
    case 'booklet': {
      const { turned, sheets, zoom } = bookletStore.get()
      const closed = turned === 0 || turned === sheets
      if (closed || zoom === 'spread') return { centre: READ_POS.clone(), w: closed ? PAGE * 1.05 : PAGE * 2.05, h: PAGE * 1.05 }
      const x = zoom === 'left' ? -PAGE / 2 : PAGE / 2
      return { centre: READ_POS.clone().add(new THREE.Vector3(x, 0, 0)), w: PAGE * 1.02, h: PAGE * 1.02 }
    }
  }
}

/** Share of the screen the subject may fill, leaving room for the UI. */
function fill(view: View, portrait: boolean) {
  if (portrait) {
    if (view === 'booklet') return { w: 0.96, h: 0.42, lift: 0.1 }
    if (view === 'open') return { w: 0.94, h: 0.3, lift: 0.17 }
    return { w: 0.74, h: 0.3, lift: 0.17 }
  }
  if (view === 'booklet') return { w: 0.88, h: 0.7, lift: 0.04 }
  if (view === 'open') return { w: 0.46, h: 0.5, lift: 0.04 }
  return { w: 0.36, h: 0.52, lift: 0.04 }
}

export function CameraRig() {
  const { camera, size } = useThree()
  const look = useRef(new THREE.Vector3())
  const first = useRef(true)

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.1)
    const cam = camera as THREE.PerspectiveCamera
    const view = viewStore.get()
    const aspect = size.width / size.height
    const portrait = aspect < 1
    const f = frameFor(view)
    const k = fill(view, portrait)
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2))
    const dist = Math.max(f.w / (2 * tanHalf * aspect * k.w), f.h / (2 * tanHalf * k.h))
    const visibleH = 2 * tanHalf * dist
    const target = f.centre.clone()
    target.y -= visibleH * k.lift
    const pos = target.clone().add(new THREE.Vector3(0, 0, dist))

    const t = first.current ? 1 : 1 - Math.exp(-dt * 3.2)
    first.current = false
    cam.position.lerp(pos, t)
    look.current.lerp(target, t)
    cam.lookAt(look.current)
  })

  return null
}
