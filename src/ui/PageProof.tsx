import { useEffect, useRef, useState } from 'react'
import { loadAlbum, type Album } from '../content/album'
import { bookletPages, drawPage, type PageStyle } from '../booklet/pages'

/** Debug view (?pages): every booklet page laid out flat, like a print proof. */
export function PageProof() {
  const [album, setAlbum] = useState<Album | null>(null)
  useEffect(() => {
    loadAlbum().then(setAlbum)
  }, [])
  if (!album) return null
  const pages = bookletPages(album)
  const style = (new URLSearchParams(location.search).get('pages') || 'cd') as PageStyle
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, 300px)',
        gap: 12,
        padding: 12,
        background: '#333',
        overflow: 'auto',
        height: '100%',
      }}
    >
      {pages.map((p, i) => (
        <Proof key={i} index={i} draw={(ctx) => drawPage(ctx, p, { album, highlightLine: 6, style })} />
      ))}
    </div>
  )
}

function Proof({ index, draw }: { index: number; draw: (ctx: CanvasRenderingContext2D) => Promise<void> }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current!
    c.width = 1024
    c.height = 1024
    draw(c.getContext('2d')!)
  }, [draw])
  return (
    <figure style={{ margin: 0, color: '#ccc', font: '12px sans-serif' }}>
      <canvas ref={ref} style={{ width: 300, height: 300, display: 'block' }} />
      <figcaption>page {index}</figcaption>
    </figure>
  )
}
