import * as THREE from 'three/webgpu'
import type { Format } from '../app/format'
import type { View } from '../app/view'
import { bookletStore } from '../booklet/bookletStore'
import { jcardStore } from '../booklet/jcardStore'

// Where each edition's pieces live in the scene, and what the camera frames
// in each view. Real sizes, 1 unit = 10 cm:
//   CD jewel case 14.2 × 12.5 cm, 12 cm disc
//   LP sleeve 31.4 cm square, 30 cm record
//   Cassette case 10.9 × 7 cm, J-card panels 6.4 × 10.2 cm

export interface Frame {
  centre: THREE.Vector3
  w: number
  h: number
}

export const CD = {
  page: 1.2,
  read: new THREE.Vector3(0, 0, 0.9),
  player: new THREE.Vector3(0, -2.7, 0),
}

export const VINYL = {
  sleeve: 3.14,
  page: 3.0,
  read: new THREE.Vector3(0, 0, 2.6),
  player: new THREE.Vector3(0, -7.4, 0),
}

export const CASSETTE = {
  panelW: 0.64,
  panelH: 1.02,
  read: new THREE.Vector3(0, 0, 0.75),
  player: new THREE.Vector3(0, -2.6, 0),
}

/** Rough size of each edition, used to scale lights and shadows. */
export const SCALE: Record<Format, number> = { cd: 1, vinyl: 2.5, cassette: 0.85 }

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

function bookletFrame(read: THREE.Vector3, page: number): Frame {
  const { turned, sheets, zoom } = bookletStore.get()
  const closed = turned === 0 || turned === sheets
  if (closed || zoom === 'spread') return { centre: read.clone(), w: closed ? page * 1.05 : page * 2.05, h: page * 1.05 }
  const x = zoom === 'left' ? -page / 2 : page / 2
  return { centre: read.clone().add(v(x, 0, 0)), w: page * 1.02, h: page * 1.02 }
}

/** The shelf, high above the table, and where each edition stands on it. */
export const SHELF_Y = 6
export const SHELF_PLANK = SHELF_Y - 1.62
export const SLOTS: Record<Format, THREE.Vector3> = {
  vinyl: new THREE.Vector3(-1.45, SHELF_PLANK + VINYL.sleeve / 2, 0),
  cd: new THREE.Vector3(1.05, SHELF_PLANK + 1.25 / 2, 0),
  cassette: new THREE.Vector3(2.55, SHELF_PLANK + 1.09 / 2, 0),
}

export function frameFor(format: Format, view: View): Frame {
  if (view === 'shelf') return { centre: v(0, SHELF_Y, 0), w: 6.9, h: 3.9 }
  if (format === 'vinyl') {
    switch (view) {
      case 'case':
        return { centre: v(0, 0, 0), w: VINYL.sleeve * 1.05, h: VINYL.sleeve * 1.05 }
      case 'open':
        return { centre: v(0.3, 0, 0), w: VINYL.sleeve * 2.45, h: VINYL.sleeve * 1.08 }
      case 'booklet':
        return bookletFrame(VINYL.read, VINYL.page)
      case 'player':
        return { centre: VINYL.player.clone(), w: 4.9, h: 4.0 }
    }
  }
  if (format === 'cassette') {
    switch (view) {
      case 'case':
        return { centre: v(0, 0, 0), w: 0.85, h: 1.25 }
      case 'open':
        return { centre: v(0.05, 0, 0.1), w: 2.3, h: 1.3 }
      case 'booklet': {
        const { panel } = jcardStore.get()
        // Frame the open panel; wide screens see its neighbours too.
        return { centre: CASSETTE.read.clone().add(v(jcardStore.centreX(panel), 0, 0)), w: CASSETTE.panelW * 1.1, h: CASSETTE.panelH * 1.08 }
      }
      case 'player':
        return { centre: CASSETTE.player.clone(), w: 2.5, h: 1.45 }
    }
  }
  switch (view) {
    case 'case':
      return { centre: v(0, 0, 0), w: 1.5, h: 1.3 }
    case 'open':
      return { centre: v(0, 0, 0), w: 2.95, h: 1.3 }
    case 'player':
      return { centre: CD.player.clone(), w: 1.6, h: 1.65 }
    case 'booklet':
      return bookletFrame(CD.read, CD.page)
  }
}
