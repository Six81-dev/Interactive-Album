import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import * as THREE from 'three/webgpu'
import { viewStore, useView } from '../../app/view'
import { useEngine } from '../../audio/useEngine'
import { Booklet, PAGE } from '../../booklet/Booklet'
import type { Album } from '../../content/album'
import type { QualitySettings } from '../../scene/quality'
import { Disc } from './Disc'
import { Discman } from './Discman'
import { CASE_W, JewelCase } from './JewelCase'

// The CD edition (phase 2): jewel case, stapled booklet, disc and a 90s
// portable player. Objects travel between their homes in world space, so the
// booklet lifts out of the lid and the disc flies into the player.

export const DISCMAN_POS = new THREE.Vector3(0, -2.7, 0)
export const READ_POS = new THREE.Vector3(0, 0, 0.9)
const LID_OPEN = -Math.PI * 0.93
const BOOKLET_IN_LID_X = -PAGE / 2 + 0.04

const tmpA = new THREE.Vector3()
const tmpB = new THREE.Vector3()
const qA = new THREE.Quaternion()
const qB = new THREE.Quaternion()
const scale = new THREE.Vector3()
const spinQ = new THREE.Quaternion()
const zAxis = new THREE.Vector3(0, 0, 1)

const m4 = new THREE.Matrix4()
const parentInv = new THREE.Matrix4()
const one = new THREE.Vector3(1, 1, 1)

/** Place an object at a world-space pose, whatever its parent's transform. */
function setWorldPose(obj: THREE.Object3D, pos: THREE.Vector3, quat: THREE.Quaternion) {
  m4.compose(pos, quat, one)
  if (obj.parent) {
    obj.parent.updateWorldMatrix(true, false)
    parentInv.copy(obj.parent.matrixWorld).invert()
    m4.premultiply(parentInv)
  }
  m4.decompose(obj.position, obj.quaternion, obj.scale)
}

/** Ease a value toward a target with a frame-rate independent time constant. */
const ease = (v: number, target: number, dt: number, rate: number) => v + (target - v) * (1 - Math.exp(-dt * rate))

export function CdEdition({ album, quality }: { album: Album; quality: QualitySettings }) {
  const view = useView()
  const engine = useEngine()

  const caseRoot = useRef<THREE.Group>(null)
  const lid = useRef<THREE.Group>(null)
  const lidAnchor = useRef<THREE.Object3D>(null)
  const trayAnchor = useRef<THREE.Object3D>(null)
  const playerAnchor = useRef<THREE.Object3D>(null)
  const booklet = useRef<THREE.Group>(null)
  const disc = useRef<THREE.Group>(null)
  const discman = useRef<THREE.Group>(null)

  const state = useRef({ open: 0, lift: 0, load: 0, spin: 0, spinRate: 0 })

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.1)
    const v = viewStore.get()
    const s = state.current
    s.open = ease(s.open, v === 'case' ? 0 : 1, dt, 3.2)
    s.lift = ease(s.lift, v === 'booklet' ? 1 : 0, dt, 4)
    s.load = ease(s.load, v === 'player' ? 1 : 0, dt, 3)

    // Open the lid and slide the case so the open spread is centred.
    if (lid.current) lid.current.rotation.y = LID_OPEN * smooth(s.open)
    if (caseRoot.current) caseRoot.current.position.x = (CASE_W / 2) * smooth(s.open)

    // Booklet: from the lid to the reading position, with a little arc.
    if (booklet.current && lidAnchor.current) {
      lidAnchor.current.updateWorldMatrix(true, false)
      lidAnchor.current.matrixWorld.decompose(tmpA, qA, scale)
      const t = smooth(s.lift)
      tmpB.copy(READ_POS)
      qB.identity()
      tmpA.lerp(tmpB, t)
      tmpA.z += Math.sin(Math.PI * t) * 0.35
      qA.slerp(qB, t)
      setWorldPose(booklet.current, tmpA, qA)
    }

    // Disc: from the tray into the player, spinning while it plays.
    if (disc.current && trayAnchor.current && playerAnchor.current) {
      trayAnchor.current.updateWorldMatrix(true, false)
      playerAnchor.current.updateWorldMatrix(true, false)
      trayAnchor.current.matrixWorld.decompose(tmpA, qA, scale)
      playerAnchor.current.matrixWorld.decompose(tmpB, qB, scale)
      const t = smooth(s.load)
      tmpA.lerp(tmpB, t)
      tmpA.z += Math.sin(Math.PI * t) * 0.6
      qA.slerp(qB, t)
      const playing = engine.getSnapshot().playing && s.load > 0.97
      // Spins up and down like a real drive rather than snapping.
      s.spinRate = ease(s.spinRate, playing ? 9 : 0, dt, playing ? 1.6 : 0.9)
      s.spin += s.spinRate * dt
      spinQ.setFromAxisAngle(zAxis, -s.spin)
      qA.multiply(spinQ)
      setWorldPose(disc.current, tmpA, qA)
    }

    if (discman.current) discman.current.visible = v === 'player' || s.load > 0.01
  })

  return (
    <>
      <group ref={caseRoot}>
        <JewelCase
          quality={quality}
          lidRef={lid}
          onPress={() => view === 'case' && viewStore.set('open')}
          lidContents={<object3D ref={lidAnchor} position={[BOOKLET_IN_LID_X, 0, 0]} />}
          trayContents={<object3D ref={trayAnchor} />}
        />
      </group>

      <group
        ref={booklet}
        onClick={(e) => {
          if (view === 'booklet') return
          e.stopPropagation()
          viewStore.set(view === 'case' ? 'open' : 'booklet')
        }}
      >
        <Booklet album={album} quality={quality} interactive={view === 'booklet'} />
      </group>

      <group
        ref={disc}
        onClick={(e) => {
          if (view !== 'open') return
          e.stopPropagation()
          viewStore.set('player')
          engine.setEra('cd')
          engine.play()
        }}
      >
        <Disc album={album} castShadow={quality.shadows} />
      </group>

      <group ref={discman} position={DISCMAN_POS}>
        <Discman ref={playerAnchor} castShadow={quality.shadows} onPress={() => engine.toggle()} />
      </group>
    </>
  )
}

const smooth = (t: number) => t * t * (3 - 2 * t)
