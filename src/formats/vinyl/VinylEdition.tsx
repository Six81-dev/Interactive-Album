import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import * as THREE from 'three/webgpu'
import { viewStore, useView } from '../../app/view'
import { useEngine } from '../../audio/useEngine'
import { Booklet } from '../../booklet/Booklet'
import type { Album } from '../../content/album'
import { ease, setWorldPose, smooth, worldPose } from '../../scene/pose'
import type { QualitySettings } from '../../scene/quality'
import { VINYL } from '../layout'
import { BOARD_T, Gatefold, SLEEVE } from './Gatefold'
import { Record } from './Record'
import { Turntable, type DeckStatus } from './Turntable'

// The vinyl edition (phase 3): gatefold jacket, 12" insert booklet, the LP
// and a 70s turntable. Open the jacket, slide the record out, put it on the
// platter and drop the needle; at the end of side A, turn it over.

const OPEN = -Math.PI * 0.985
const RPM33 = (33.333 / 60) * Math.PI * 2
const RECORD_OUT = 0.45 // how far the record slides out of its pocket

const tmpA = new THREE.Vector3()
const tmpB = new THREE.Vector3()
const qA = new THREE.Quaternion()
const qB = new THREE.Quaternion()
const spinQ = new THREE.Quaternion()
const flipQ = new THREE.Quaternion()
const zAxis = new THREE.Vector3(0, 0, 1)
const yAxis = new THREE.Vector3(0, 1, 0)

export function VinylEdition({ album, quality }: { album: Album; quality: QualitySettings }) {
  const view = useView()
  const engine = useEngine()

  const sleeve = useRef<THREE.Group>(null)
  const cover = useRef<THREE.Group>(null)
  const bookletHome = useRef<THREE.Object3D>(null)
  const recordHome = useRef<THREE.Object3D>(null)
  const recordSeat = useRef<THREE.Object3D>(null)
  const booklet = useRef<THREE.Group>(null)
  const record = useRef<THREE.Group>(null)
  const deck = useRef<THREE.Group>(null)

  const status = useRef<DeckStatus>({ seated: false })
  const spin = useRef(0)
  /** Play once the record is on the platter, not while it is still flying. */
  const pendingPlay = useRef(false)
  const state = useRef({ open: 0, lift: 0, load: 0, flip: 0, spinRate: 0 })

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.1)
    const v = viewStore.get()
    const s = state.current
    const snap = engine.getSnapshot()
    s.open = ease(s.open, v === 'case' || v === 'shelf' ? 0 : 1, dt, 2.6)
    s.lift = ease(s.lift, v === 'booklet' ? 1 : 0, dt, 3.4)
    s.load = ease(s.load, v === 'player' ? 1 : 0, dt, 2.4)
    // Side B is the record turned over.
    const flipTarget = engine.sideOf(snap.track) === 'B' && v === 'player' ? 1 : 0
    s.flip = ease(s.flip, flipTarget, dt, 3)
    const seated = s.load > 0.97 && Math.abs(s.flip - flipTarget) < 0.02
    status.current.seated = seated
    if (pendingPlay.current && seated) {
      pendingPlay.current = false
      engine.play()
    }
    if (v !== 'player') pendingPlay.current = false

    // Open the jacket like a book and slide it so the spread is centred.
    const o = smooth(s.open)
    if (cover.current) cover.current.rotation.y = OPEN * o
    if (sleeve.current) sleeve.current.position.x = (SLEEVE / 2) * o
    if (recordHome.current) recordHome.current.position.x = RECORD_OUT * o

    // Insert booklet: from inside the front board to the reading position.
    if (booklet.current && bookletHome.current) {
      worldPose(bookletHome.current, tmpA, qA)
      const t = smooth(s.lift)
      tmpB.copy(VINYL.read)
      qB.identity()
      tmpA.lerp(tmpB, t)
      tmpA.z += Math.sin(Math.PI * t) * 1.0
      qA.slerp(qB, t)
      setWorldPose(booklet.current, tmpA, qA)
    }

    // Record: out of its sleeve and onto the platter, spinning with it.
    const playing = snap.playing && seated
    // A direct-drive motor reaches speed in about half a turn; it coasts down slower.
    s.spinRate = ease(s.spinRate, playing ? RPM33 : 0, dt, playing ? 5 : 1.6)
    spin.current += s.spinRate * dt
    if (record.current && recordHome.current && recordSeat.current) {
      worldPose(recordHome.current, tmpA, qA)
      worldPose(recordSeat.current, tmpB, qB)
      const t = smooth(s.load)
      tmpA.lerp(tmpB, t)
      tmpA.z += Math.sin(Math.PI * t) * 1.6 + Math.sin(Math.PI * s.flip) * 1.1
      qA.slerp(qB, t)
      spinQ.setFromAxisAngle(zAxis, -spin.current * t)
      flipQ.setFromAxisAngle(yAxis, Math.PI * smooth(s.flip))
      qA.multiply(spinQ).multiply(flipQ)
      setWorldPose(record.current, tmpA, qA)
    }

    if (deck.current) deck.current.visible = v === 'player' || s.load > 0.01
  })

  return (
    <>
      <group ref={sleeve}>
        <Gatefold
          album={album}
          quality={quality}
          coverRef={cover}
          onPress={() => view === 'case' && viewStore.set('open')}
          coverContents={<object3D ref={bookletHome} position={[VINYL.page / 2, 0, -BOARD_T / 2 - 0.004]} rotation={[0, Math.PI, 0]} />}
          backContents={<object3D ref={recordHome} position={[0, 0, BOARD_T / 2 + 0.02]} />}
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
        <Booklet album={album} quality={quality} interactive={view === 'booklet'} style="vinyl" size={VINYL.page} />
      </group>

      <group
        ref={record}
        onClick={(e) => {
          if (view === 'open') {
            e.stopPropagation()
            viewStore.set('player')
            pendingPlay.current = true
          } else if (view === 'player') {
            e.stopPropagation()
            engine.toggle()
          }
        }}
      >
        <Record album={album} quality={quality} />
      </group>

      <group ref={deck} position={VINYL.player}>
        <Turntable ref={recordSeat} album={album} castShadow={quality.shadows} status={status} spin={spin} />
      </group>
    </>
  )
}
