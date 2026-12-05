import * as THREE from 'three/webgpu'

// Page-curl model (ARCHITECTURE.md §6).
//
// A page is a strip of paper hinged at the spine (x = 0). Each row of the
// mesh is bent independently: the angle of the paper grows from the spine
// toward the free edge, and the row nearest the grabbed point leads, so a
// corner pulled with a finger curls diagonally like real paper. Integrating
// along each row keeps the paper's length fixed, so it never stretches.

export const SEG_X = 40
export const SEG_Y = 16

export interface CurlParams {
  /** 0 = lying flat on the right, 1 = turned flat onto the left. */
  progress: number
  /** Height on the page (0 bottom … 1 top) where it is being held. */
  grabV: number
  /** How strongly the held corner leads (0 = straight turn). */
  lead: number
  /** How much the page bows mid-turn. */
  bend: number
}

/** A flat sheet: x from 0 (spine) to width, y centred, two-sided UVs. */
export function createSheetGeometry(width: number, height: number) {
  const geo = new THREE.BufferGeometry()
  const cols = SEG_X + 1
  const rows = SEG_Y + 1
  const pos = new Float32Array(cols * rows * 3)
  const uv = new Float32Array(cols * rows * 2)
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const k = j * cols + i
      pos[k * 3] = (i / SEG_X) * width
      pos[k * 3 + 1] = (j / SEG_Y - 0.5) * height
      pos[k * 3 + 2] = 0
      uv[k * 2] = i / SEG_X
      uv[k * 2 + 1] = j / SEG_Y
    }
  }
  const index: number[] = []
  for (let j = 0; j < SEG_Y; j++) {
    for (let i = 0; i < SEG_X; i++) {
      const a = j * cols + i
      const b = a + 1
      const c = a + cols
      const d = c + 1
      index.push(a, b, d, a, d, c)
    }
  }
  geo.setIndex(index)
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  geo.computeVertexNormals()
  return geo
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)

export function curlSheet(geo: THREE.BufferGeometry, width: number, c: CurlParams) {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute
  const arr = pos.array as Float32Array
  const cols = SEG_X + 1
  const ds = width / SEG_X
  const swing = Math.sin(Math.PI * clamp01(c.progress))

  for (let j = 0; j <= SEG_Y; j++) {
    const v = j / SEG_Y
    // Rows near the grab point lead the turn.
    const nearness = 1 - Math.min(1, Math.abs(v - c.grabV) * 1.6)
    const pr = clamp01(c.progress + c.lead * (nearness - 0.4) * swing)
    const bow = Math.sin(Math.PI * pr) * c.bend
    let x = 0
    let z = 0
    let k = j * cols
    arr[k * 3] = 0
    arr[k * 3 + 2] = 0
    for (let i = 1; i <= SEG_X; i++) {
      const s = (i - 0.5) / SEG_X
      const phi = Math.PI * clamp01(pr + bow * (s - 0.5))
      x += Math.cos(phi) * ds
      z += Math.sin(phi) * ds
      k = j * cols + i
      arr[k * 3] = x
      arr[k * 3 + 2] = z
    }
  }
  pos.needsUpdate = true
  geo.computeVertexNormals()
  geo.computeBoundingSphere()
}

/** Lay a sheet flat on the right (progress 0) or left (progress 1). */
export function flattenSheet(geo: THREE.BufferGeometry, width: number, turned: boolean) {
  curlSheet(geo, width, { progress: turned ? 1 : 0, grabV: 0.5, lead: 0, bend: 0 })
}
