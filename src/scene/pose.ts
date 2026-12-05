import * as THREE from 'three/webgpu'

// Small helpers shared by every edition for moving pieces between homes.

const m4 = new THREE.Matrix4()
const parentInv = new THREE.Matrix4()
const one = new THREE.Vector3(1, 1, 1)

/** Place an object at a world-space pose, whatever its parent's transform. */
export function setWorldPose(obj: THREE.Object3D, pos: THREE.Vector3, quat: THREE.Quaternion) {
  m4.compose(pos, quat, one)
  if (obj.parent) {
    obj.parent.updateWorldMatrix(true, false)
    parentInv.copy(obj.parent.matrixWorld).invert()
    m4.premultiply(parentInv)
  }
  m4.decompose(obj.position, obj.quaternion, obj.scale)
}

/** Ease a value toward a target with a frame-rate independent time constant. */
export const ease = (v: number, target: number, dt: number, rate: number) => v + (target - v) * (1 - Math.exp(-dt * rate))

export const smooth = (t: number) => t * t * (3 - 2 * t)

const scratch = new THREE.Vector3()
/** World position and rotation of an anchor object. */
export function worldPose(obj: THREE.Object3D, pos: THREE.Vector3, quat: THREE.Quaternion) {
  obj.updateWorldMatrix(true, false)
  obj.matrixWorld.decompose(pos, quat, scratch)
}
