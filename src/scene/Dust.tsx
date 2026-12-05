import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three/webgpu'
import { formatStore } from '../app/format'
import { SCALE } from '../formats/layout'

// Dust motes drifting through the lamp light, a few centimetres in front of
// the album. Very faint: something you notice only when you look for it.

const COUNT = 260
const BOX = new THREE.Vector3(2.4, 1.6, 1.2)
const m4 = new THREE.Matrix4()
const v3 = new THREE.Vector3()
const s3 = new THREE.Vector3()

export function Dust() {
  const points = useRef<THREE.InstancedMesh>(null)
  const { geo, mat, vel, pos } = useMemo(() => {
    const pos = new Float32Array(COUNT * 3)
    const vel = new Float32Array(COUNT * 3)
    for (let i = 0; i < COUNT; i++) {
      pos[i * 3] = (Math.random() - 0.5) * BOX.x
      pos[i * 3 + 1] = (Math.random() - 0.5) * BOX.y
      pos[i * 3 + 2] = (Math.random() - 0.5) * BOX.z
      vel[i * 3] = (Math.random() - 0.5) * 0.02
      vel[i * 3 + 1] = -0.004 - Math.random() * 0.01
      vel[i * 3 + 2] = (Math.random() - 0.5) * 0.01
    }
    // Camera-facing quads rather than GL points: point sizes are not
    // available under WebGPU.
    const geo = new THREE.PlaneGeometry(1, 1)
    const c = document.createElement('canvas')
    c.width = c.height = 64
    const g = c.getContext('2d')!
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32)
    r.addColorStop(0, 'rgba(255,240,210,1)')
    r.addColorStop(0.4, 'rgba(255,230,190,0.35)')
    r.addColorStop(1, 'rgba(255,230,190,0)')
    g.fillStyle = r
    g.fillRect(0, 0, 64, 64)
    const map = new THREE.CanvasTexture(c)
    const mat = new THREE.MeshBasicMaterial({
      map,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    return { geo, mat, vel, pos }
  }, [])
  useEffect(
    () => () => {
      geo.dispose()
      mat.map?.dispose()
      mat.dispose()
    },
    [geo, mat],
  )

  useFrame((state, dtRaw) => {
    const p = points.current
    if (!p) return
    const dt = Math.min(dtRaw, 0.1)
    const sc = SCALE[formatStore.get()]
    // The cloud hangs between the camera and the album, wherever it goes.
    const cam = state.camera.position
    p.position.set(cam.x, cam.y, cam.z * 0.55)
    p.scale.setScalar(sc * Math.max(0.6, cam.z / 3))
    const arr = pos
    const t = state.clock.elapsedTime
    for (let i = 0; i < COUNT; i++) {
      const k = i * 3
      arr[k] += (vel[k] + Math.sin(t * 0.3 + i) * 0.004) * dt
      arr[k + 1] += vel[k + 1] * dt
      arr[k + 2] += vel[k + 2] * dt
      for (let j = 0; j < 3; j++) {
        const half = BOX.getComponent(j) / 2
        if (arr[k + j] > half) arr[k + j] -= half * 2
        else if (arr[k + j] < -half) arr[k + j] += half * 2
      }
    }
    // Face the camera; each mote a millimetre or so across.
    for (let i = 0; i < COUNT; i++) {
      m4.compose(v3.set(arr[i * 3], arr[i * 3 + 1], arr[i * 3 + 2]), state.camera.quaternion, s3.setScalar(0.007 * (0.6 + (i % 5) * 0.15)))
      p.setMatrixAt(i, m4)
    }
    p.instanceMatrix.needsUpdate = true
  })

  return <instancedMesh ref={points} args={[geo, mat, COUNT]} frustumCulled={false} />
}
