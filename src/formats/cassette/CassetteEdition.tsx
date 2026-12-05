import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three/webgpu'
import { viewStore, useView } from '../../app/view'
import { useEngine } from '../../audio/useEngine'
import type { Album } from '../../content/album'
import { ease, setWorldPose, smooth, worldPose } from '../../scene/pose'
import type { QualitySettings } from '../../scene/quality'
import { roundedSlab } from '../cd/JewelCase'
import { CASSETTE } from '../layout'
import { sideLayout } from '../vinyl/textures'
import { Cassette, type ReelState } from './Cassette'
import { Deck, type Transport } from './Deck'
import { JCard } from './JCard'
import { HUB_R } from './textures'

// The cassette edition (phase 4): a clear Norelco case with the J-card behind
// its lid. Open it and the card and tape come out side by side; unfold the
// card to read it, or put the tape in the deck and press play.

const CASE = { w: 0.7, h: 1.09, d: 0.155 }
const TAPE_SPEED = 0.476 // 4.76 cm/s
const OPEN_LID = 1.9

// Where the card and the tape rest once the case is open.
const CARD_OUT = new THREE.Vector3(-0.5, 0, 0.18)
const TAPE_OUT = new THREE.Vector3(0.58, 0, 0.18)
const CASE_OUT = new THREE.Vector3(0.05, 0.05, -0.9)

const tmpA = new THREE.Vector3()
const tmpB = new THREE.Vector3()
const qA = new THREE.Quaternion()
const qB = new THREE.Quaternion()
const flipQ = new THREE.Quaternion()
const ident = new THREE.Quaternion()
const yAxis = new THREE.Vector3(0, 1, 0)

export function CassetteEdition({ album, quality }: { album: Album; quality: QualitySettings }) {
  const view = useView()
  const engine = useEngine()

  const caseRoot = useRef<THREE.Group>(null)
  const lid = useRef<THREE.Group>(null)
  const cardHome = useRef<THREE.Object3D>(null)
  const tapeHome = useRef<THREE.Object3D>(null)
  const tapeSeat = useRef<THREE.Object3D>(null)
  const card = useRef<THREE.Group>(null)
  const tape = useRef<THREE.Group>(null)
  const deck = useRef<THREE.Group>(null)

  const reels = useRef<ReelState>({ progress: 0, angle: 0 })
  const transport = useRef<Transport>({ wind: 0 })
  const pendingPlay = useRef(false)
  const state = useRef({ open: 0, lift: 0, load: 0, flip: 0, speed: 0 })

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.1)
    const v = viewStore.get()
    const s = state.current
    const snap = engine.getSnapshot()
    s.open = ease(s.open, v === 'case' || v === 'shelf' ? 0 : 1, dt, 3)
    s.lift = ease(s.lift, v === 'booklet' ? 1 : 0, dt, 3.6)
    s.load = ease(s.load, v === 'player' ? 1 : 0, dt, 2.8)
    const flipTarget = engine.sideOf(snap.track) === 'B' && v === 'player' ? 1 : 0
    s.flip = ease(s.flip, flipTarget, dt, 3.2)
    const seated = s.load > 0.97 && Math.abs(s.flip - flipTarget) < 0.02
    if (pendingPlay.current && seated) {
      pendingPlay.current = false
      engine.play()
    }
    if (v !== 'player') pendingPlay.current = false

    const o = smooth(s.open)
    // The lid swings down on its hinge first, then the case steps back.
    if (lid.current) lid.current.rotation.x = OPEN_LID * smooth(Math.min(1, s.open * 1.6))
    if (caseRoot.current) {
      caseRoot.current.position.copy(CASE_OUT).multiplyScalar(o)
      // The empty case would only clutter the view while reading or playing.
      caseRoot.current.visible = s.lift < 0.6 && s.load < 0.6
    }

    // J-card: case → beside it → reading position.
    if (card.current && cardHome.current) {
      worldPose(cardHome.current, tmpA, qA)
      tmpA.lerp(CARD_OUT, o)
      qA.slerp(ident, o)
      const t = smooth(s.lift)
      tmpA.lerp(CASSETTE.read, t)
      tmpA.z += Math.sin(Math.PI * t) * 0.3
      qA.slerp(ident, t)
      setWorldPose(card.current, tmpA, qA)
    }

    // Tape: case → beside it → into the deck, turned over for side B.
    if (tape.current && tapeHome.current && tapeSeat.current) {
      worldPose(tapeHome.current, tmpA, qA)
      tmpA.lerp(TAPE_OUT, o)
      qA.slerp(ident, o)
      worldPose(tapeSeat.current, tmpB, qB)
      const t = smooth(s.load)
      tmpA.lerp(tmpB, t)
      tmpA.z += Math.sin(Math.PI * t) * 0.5 + Math.sin(Math.PI * s.flip) * 0.55
      qA.slerp(qB, t)
      flipQ.setFromAxisAngle(yAxis, Math.PI * smooth(s.flip))
      qA.multiply(flipQ)
      setWorldPose(tape.current, tmpA, qA)
    }

    // Reels: tape runs at 4.76 cm/s while playing, much faster when winding.
    const wind = transport.current.wind
    const run = seated && (snap.playing || wind !== 0) ? (wind !== 0 ? wind * 12 : 1) : 0
    s.speed = ease(s.speed, run, dt, 8)
    reels.current.angle += (s.speed * TAPE_SPEED * dt) / HUB_R
    const side = album.sides[engine.sideOf(snap.track)]
    const { starts, safe, total } = sideLayout(side.map((n) => snap.durations[n - 1] || 0))
    const i = Math.max(0, side.indexOf(snap.track))
    const len = snap.durations[snap.track - 1] || engine.deck.duration || safe[i]
    reels.current.progress = starts[i] + (Math.min(engine.time(), len) / len) * (safe[i] / total)

    if (deck.current) deck.current.visible = v === 'player' || s.load > 0.01
  })

  return (
    <>
      <group ref={caseRoot}>
        <NorelcoCase
          quality={quality}
          lidRef={lid}
          onPress={() => view === 'case' && viewStore.set('open')}
          contents={
            <>
              <object3D ref={cardHome} position={[0, 0, CASE.d / 2 - 0.02]} />
              <object3D ref={tapeHome} position={[0, 0, -0.01]} rotation={[0, 0, Math.PI / 2]} />
            </>
          }
        />
      </group>

      <group
        ref={card}
        onClick={(e) => {
          if (view === 'booklet') return
          e.stopPropagation()
          viewStore.set(view === 'case' ? 'open' : 'booklet')
        }}
      >
        <JCard album={album} quality={quality} interactive={view === 'booklet'} />
      </group>

      <group
        ref={tape}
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
        <Cassette album={album} quality={quality} reels={reels} />
      </group>

      <group ref={deck} position={CASSETTE.player}>
        <Deck ref={tapeSeat} album={album} castShadow={quality.shadows} transport={transport} />
      </group>
    </>
  )
}

/** The clear plastic box. The lid is hinged along the bottom edge. */
function NorelcoCase({
  quality,
  lidRef,
  contents,
  onPress,
}: {
  quality: QualitySettings
  lidRef: React.Ref<THREE.Group>
  contents: React.ReactNode
  onPress: () => void
}) {
  const geo = useMemo(
    () => ({
      plate: roundedSlab(CASE.w, CASE.h, 0.012, 0.015, 0.004),
      side: new THREE.BoxGeometry(0.012, CASE.h, CASE.d * 0.55),
      top: new THREE.BoxGeometry(CASE.w, 0.012, CASE.d * 0.55),
      post: new THREE.CylinderGeometry(0.03, 0.03, 0.08, 16).rotateX(Math.PI / 2),
    }),
    [],
  )
  useEffect(() => () => Object.values(geo).forEach((g) => g.dispose()), [geo])
  const clear = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#e8eef8',
        transparent: true,
        opacity: 0.14,
        roughness: 0.03,
        clearcoat: 1,
        clearcoatRoughness: 0.02,
        depthWrite: false,
      }),
    [],
  )
  const frosted = useMemo(() => new THREE.MeshPhysicalMaterial({ color: '#dfe6f0', transparent: true, opacity: 0.35, roughness: 0.25 }), [])
  useEffect(
    () => () => {
      clear.dispose()
      frosted.dispose()
    },
    [clear, frosted],
  )
  const back = -CASE.d / 2 + 0.006
  const front = CASE.d / 2 - 0.006
  return (
    <group
      onClick={(e) => {
        e.stopPropagation()
        onPress()
      }}
    >
      {/* Base: back plate with the posts that lock the reels. */}
      <mesh geometry={geo.plate} material={clear} position={[0, 0, back]} />
      {[-0.21, 0.21].map((y) => (
        <mesh key={y} geometry={geo.post} material={frosted} position={[0, y, back + 0.04]} />
      ))}
      {contents}
      {/* Lid: front plate and three walls, hinged at the bottom. */}
      <group ref={lidRef} position={[0, -CASE.h / 2, 0]}>
        <group position={[0, CASE.h / 2, 0]}>
          <mesh geometry={geo.plate} material={clear} position={[0, 0, front]} castShadow={quality.shadows} />
          <mesh geometry={geo.side} material={frosted} position={[-CASE.w / 2, 0, front - CASE.d * 0.27]} />
          <mesh geometry={geo.side} material={frosted} position={[CASE.w / 2, 0, front - CASE.d * 0.27]} />
          <mesh geometry={geo.top} material={frosted} position={[0, CASE.h / 2, front - CASE.d * 0.27]} />
        </group>
      </group>
    </group>
  )
}
