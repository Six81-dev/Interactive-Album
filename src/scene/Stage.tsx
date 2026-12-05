import { Canvas, extend, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import * as THREE from 'three/webgpu'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { useEngine } from '../audio/useEngine'
import type { Album, Palette } from '../content/album'
import { JewelCase } from '../formats/shared/JewelCase'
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
  return (
    <Canvas
      className="stage"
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
        renderer.toneMapping = THREE.AgXToneMapping
        renderer.toneMappingExposure = 1.1
        const isWebGPU = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend === true
        onRendererReady?.({ backend: isWebGPU ? 'WebGPU' : 'WebGL2' })
        return renderer
      }}
    >
      <FitCamera />
      <Environment />
      <PaletteLights palette={palette} quality={quality} />
      <Parallax>
        <JewelCase album={album} palette={palette} quality={quality} />
      </Parallax>
      {quality.shadows && <ShadowCatcher />}
    </Canvas>
  )
}

/**
 * Frames the case for any screen shape: leaves room for the title above and
 * the track list (beside it on wide screens, below it on phones).
 */
function FitCamera() {
  const { camera, size } = useThree()
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera
    const aspect = size.width / size.height
    const portrait = aspect < 1
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2))
    // Fraction of the screen the case may fill.
    const fillW = portrait ? 0.72 : 0.36
    const fillH = portrait ? 0.3 : 0.52
    const distW = 1.5 / (2 * tanHalf * aspect * fillW)
    const distH = 1.3 / (2 * tanHalf * fillH)
    const dist = Math.max(distW, distH)
    const visibleH = 2 * tanHalf * dist
    // Phones: case sits in the upper half, above lyrics and controls.
    // Wide screens: centred between lyrics (left) and track list (right), above the player bar.
    cam.position.set(0, portrait ? -visibleH * 0.17 : -visibleH * 0.04, dist)
    cam.lookAt(cam.position.x, cam.position.y, 0)
    cam.updateProjectionMatrix()
  }, [camera, size])
  return null
}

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
  const target = useRef({ key: new THREE.Color(), rim: new THREE.Color() })

  useEffect(() => {
    // Mix toward white so artwork colours stay truthful.
    target.current.key.set(palette.primary).lerp(new THREE.Color('#ffffff'), 0.55)
    target.current.rim.set(palette.secondary)
  }, [palette])

  useFrame((_, dt) => {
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
    const idleX = Math.sin(t * 0.35) * 0.04
    const idleY = Math.sin(t * 0.27) * 0.08
    g.rotation.x += (pointer.current.y * 0.25 + idleX - g.rotation.x) * k
    g.rotation.y += (pointer.current.x * 0.45 + idleY - 0.18 - g.rotation.y) * k
    g.position.y = Math.sin(t * 0.6) * 0.015
  })
  return <group ref={group}>{children}</group>
}

function ShadowCatcher() {
  return (
    <mesh position={[0, 0, -0.6]} receiveShadow>
      <planeGeometry args={[12, 12]} />
      <shadowMaterial opacity={0.35} />
    </mesh>
  )
}
