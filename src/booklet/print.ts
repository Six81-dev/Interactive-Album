import * as THREE from 'three/webgpu'

// Printed paper and card. Glossy coatings reflect the room as a grey veil
// that washes the ink out, so print uses a soft satin finish with only a
// faint sheen: colours stay deep while the light still shows the surface.

export type Finish = 'satin' | 'matte'

export function printMaterial(map: THREE.Texture | null, finish: Finish = 'satin', side: THREE.Side = THREE.FrontSide) {
  return new THREE.MeshPhysicalMaterial({
    map,
    color: '#ffffff',
    roughness: finish === 'satin' ? 0.55 : 0.85,
    metalness: 0,
    // Ink soaks up light: much less surface reflection than bare plastic.
    specularIntensity: finish === 'satin' ? 0.3 : 0.15,
    envMapIntensity: finish === 'satin' ? 0.16 : 0.1,
    side,
  })
}
