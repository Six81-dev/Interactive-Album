import { useVisuals } from '../visuals/visualsStore'
import { Canvas, extend, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import * as THREE from 'three/webgpu'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { useEngine } from '../audio/useEngine'
import type { Album, Palette } from '../content/album'
import { useFormat, formatStore } from '../app/format'
import { CdEdition } from '../formats/cd/CdEdition'
import { CassetteEdition } from '../formats/cassette/CassetteEdition'
import { VinylEdition } from '../formats/vinyl/VinylEdition'
import { SCALE, SLOTS } from '../formats/layout'
import { Shelf } from './Shelf'
import { ReaderGestures } from './ReaderGestures'
import { Dust } from './Dust'
import type { Format } from '../app/format'
import { viewStore } from '../app/view'
import { CameraRig } from './CameraRig'
import { usePointerParallax } from '../input/parallax'
import type { QualitySettings } from './quality'

// Register the WebGPU build's classes (node materials, lights) for JSX.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
extend(THREE as any)

export interface RendererInfo {
  backend: 'WebGPU' | 'WebGL2'
}

interface StageProps {
  album: Album
  palette: Palette
  quality: QualitySettings
  onRendererReady?: (info: RendererInfo) => void
}

export function Stage({ album, palette, quality, onRendererReady }: StageProps) {
  // The 3D room rests while the visual player covers it.
  const visuals = useVisuals()
  return (
    <Canvas
      className="stage"
      frameloop={visuals ? 'never' : 'always'}
      shadows={quality.shadows ? 'percentage' : false}
      dpr={[1, quality.maxDpr]}
      camera={{ position: [0, 0, 3.4], fov: 35, near: 0.1, far: 50 }}
      gl={async (props) => {
        const renderer = new THREE.WebGPURenderer({
          ...(props as ConstructorParameters<typeof THREE.WebGPURenderer>[0]),
          antialias: true,
          alpha: true,
          // ?gl=webgl2 forces the fallback path (testing, problem devices).
          forceWebGL: new URLSearchParams(location.search).get('gl') === 'webgl2',
        })
        await renderer.init()
        // Neutral keeps printed colours and blacks true to the artwork (AgX
        // greyed them out); highlights still roll off gently.
        renderer.toneMapping = THREE.NeutralToneMapping
        renderer.toneMappingExposure = 1.0
        const isWebGPU = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend === true
        onRendererReady?.({ backend: isWebGPU ? 'WebGPU' : 'WebGL2' })
        return renderer
      }}
    >
      <CameraRig />
      <Environment />
      <PaletteLights palette={palette} quality={quality} />
      <ReaderGestures />
      <Shelf album={album} quality={quality} />
      {quality.tier !== 'low' && <Dust />}
      <Edition album={album} quality={quality} />
    </Canvas>
  )
}

function Edition({ album, quality }: { album: Album; quality: QualitySettings }) {
  const format = useFormat()
  const Piece = format === 'vinyl' ? VinylEdition : format === 'cassette' ? CassetteEdition : CdEdition
  return (
    <Arrival key={format} format={format}>
      <Parallax>
        <Piece album={album} quality={quality} />
      </Parallax>
    </Arrival>
  )
}

/**
 * Carries the edition between its place on the shelf and the table. A newly
 * chosen edition starts on the shelf and is taken down, so switching formats
 * looks like swapping one album for another.
 */
function Arrival({ format, children }: { format: Format; children: React.ReactNode }) {
  const group = useRef<THREE.Group>(null)
  const first = useRef(true)
  useFrame((_, dtRaw) => {
    const g = group.current
    if (!g) return
    const dt = Math.min(dtRaw, 0.1)
    const onShelf = viewStore.get() === 'shelf'
    if (first.current) {
      first.current = false
      // Only the very first edition of a returning visit starts on the table.
      g.position.copy(arrivedOnce || onShelf ? SLOTS[format] : ORIGIN)
      arrivedOnce = true
    }
    const target = onShelf ? SLOTS[format] : ORIGIN
    g.position.lerp(target, 1 - Math.exp(-dt * 3))
  })
  return <group ref={group}>{children}</group>
}
let arrivedOnce = false
const ORIGIN = new THREE.Vector3()

/** Soft studio reflections so glossy surfaces have something to reflect. */
function Environment() {
  const { gl, scene } = useThree()
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl as unknown as THREE.WebGPURenderer)
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    scene.environment = env
    scene.environmentIntensity = 0.55
    return () => {
      env.dispose()
      pmrem.dispose()
      scene.environment = null
    }
  }, [gl, scene])
  return null
}

/**
 * Key and rim lights that ease toward the current track's palette, and swell
 * gently with the music (bass lifts the key, treble the rim).
 */
function PaletteLights({ palette, quality }: { palette: Palette; quality: QualitySettings }) {
  const engine = useEngine()
  const key = useRef<THREE.DirectionalLight>(null)
  const rim = useRef<THREE.PointLight>(null)
  const catcher = useRef<THREE.Mesh>(null)
  const target = useRef({ key: new THREE.Color(), rim: new THREE.Color() })

  useEffect(() => {
    // Mix toward white so artwork colours stay truthful.
    target.current.key.set(palette.primary).lerp(new THREE.Color('#ffffff'), 0.55)
    target.current.rim.set(palette.secondary)
  }, [palette])

  useFrame((state, dt) => {
    // Lights travel with the camera and scale with the edition, so every
    // view (and every format's size) is lit and shadowed the same way.
    const sc = SCALE[formatStore.get()]
    const c = state.camera.position
    if (key.current) {
      key.current.position.set(c.x + 2.2 * sc, c.y + 2.6 * sc, 3 * sc)
      key.current.target.position.set(c.x, c.y, 0)
      key.current.target.updateMatrixWorld()
      const cam = key.current.shadow.camera
      if (cam.right !== 3 * sc) {
        cam.left = cam.bottom = -3 * sc
        cam.right = cam.top = 3 * sc
        cam.far = 12 * sc
        cam.updateProjectionMatrix()
      }
    }
    if (rim.current) {
      rim.current.position.set(c.x - 2.5 * sc, c.y + 1.2 * sc, -1.5 * sc)
      rim.current.distance = 8 * sc
    }
    if (catcher.current) catcher.current.position.set(c.x, c.y, -0.6 * sc)
    const k = 1 - Math.exp(-dt * 2.5)
    key.current?.color.lerp(target.current.key, k)
    rim.current?.color.lerp(target.current.rim, k)
    const lv = engine.readLevels()
    if (key.current) key.current.intensity = 2.4 + lv.bass * 1.2
    if (rim.current) rim.current.intensity = 6 + lv.treble * 10
  })

  return (
    <>
      <directionalLight
        ref={key}
        position={[2.2, 2.6, 3]}
        intensity={2.4}
        castShadow={quality.shadows}
        shadow-mapSize={[2048, 2048]}
        shadow-radius={6}
        shadow-bias={-0.0004}
      />
      <pointLight ref={rim} position={[-2.5, 1.2, -1.5]} intensity={6} distance={8} />
      <ambientLight intensity={0.08} />
      {quality.shadows && (
        <mesh ref={catcher} receiveShadow>
          <planeGeometry args={[60, 60]} />
          <shadowMaterial opacity={0.35} />
        </mesh>
      )}
    </>
  )
}

/** Gently tilts the scene toward the pointer or phone tilt, like a held object. */
function Parallax({ children }: { children: React.ReactNode }) {
  const group = useRef<THREE.Group>(null)
  const pointer = usePointerParallax()
  useFrame((state, dt) => {
    const g = group.current
    if (!g) return
    const t = state.clock.elapsedTime
    const k = 1 - Math.exp(-dt * 4)
    // Full sway when admiring the case; just a breath while reading or playing.
    const v = viewStore.get()
    const hero = v === 'case'
    const amt = hero ? 1 : v === 'booklet' ? 0.12 : v === 'shelf' ? 0 : 0.35
    const idleX = Math.sin(t * 0.35) * 0.04 * amt
    const idleY = Math.sin(t * 0.27) * 0.08 * amt
    g.rotation.x += (pointer.current.y * 0.25 * amt + idleX - g.rotation.x) * k
    g.rotation.y += (pointer.current.x * 0.45 * amt + idleY - (hero ? 0.18 : 0) - g.rotation.y) * k
    g.position.y = Math.sin(t * 0.6) * 0.015 * amt
  })
  return <group ref={group}>{children}</group>
}
