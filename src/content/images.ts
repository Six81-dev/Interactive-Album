import { contentExists, contentUrl } from './album'

// Loads uploaded images once; resolves null when a file hasn't been uploaded
// yet, so callers can draw a placeholder instead.
const cache = new Map<string, Promise<HTMLImageElement | null>>()

export function loadContentImage(path: string): Promise<HTMLImageElement | null> {
  let p = cache.get(path)
  if (!p) {
    p = contentExists(path).then(
      (exists) =>
        exists
          ? new Promise<HTMLImageElement | null>((resolve) => {
              const img = new Image()
              img.crossOrigin = 'anonymous'
              img.decoding = 'async'
              img.onload = () => resolve(img)
              img.onerror = () => resolve(null)
              img.src = contentUrl(path)
            })
          : null,
    )
    cache.set(path, p)
  }
  return p
}
