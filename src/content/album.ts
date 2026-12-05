// Album content model. The single source of truth is content/album.json,
// which is served from the site root alongside audio, art and lyrics.

export interface Palette {
  name: string
  primary: string
  secondary: string
  shadow: string
}

export interface Track {
  number: number
  id: string
  title: string
  scripture: string
  story: string
  bpm: number
  mood: string
  palette: Palette
  audio: string
  art: string
  lyrics: string
  sourceNote: string
  linerNote: string
}

export interface Album {
  title: string
  artist: string
  genre: string
  year: number
  description: string
  arc: string
  motifs: string
  cover: string
  back: string
  sides: { A: number[]; B: number[] }
  tracks: Track[]
  credits: [string, string][]
  dedication: string
}

/** Resolve a path inside content/ to a URL on the deployed site. */
export function contentUrl(path: string): string {
  return `${import.meta.env.BASE_URL}${path}`
}

export async function loadAlbum(): Promise<Album> {
  const res = await fetch(contentUrl('album.json'))
  if (!res.ok) throw new Error(`Could not load album.json (${res.status})`)
  return (await res.json()) as Album
}

/** True if a content file has been uploaded (used to fall back to placeholders). */
export async function contentExists(path: string): Promise<boolean> {
  try {
    const res = await fetch(contentUrl(path), { method: 'HEAD' })
    const type = res.headers.get('content-type') ?? ''
    // Dev server answers unknown paths with index.html, so check the type too.
    return res.ok && !type.includes('text/html')
  } catch {
    return false
  }
}
