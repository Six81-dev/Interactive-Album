import '@fontsource/cinzel/600.css'
import '@fontsource/cinzel/700.css'
import '@fontsource/cormorant-garamond/400.css'
import '@fontsource/cormorant-garamond/400-italic.css'
import '@fontsource/cormorant-garamond/600.css'
import '@fontsource/barlow-condensed/500.css'
import '@fontsource/barlow-condensed/600.css'

// Fonts used when printing booklet pages onto canvases. Canvas text only uses
// a web font once it has loaded, so pages wait for this first.
export const FONTS = {
  display: "'Cinzel', Georgia, serif",
  body: "'Cormorant Garamond', Georgia, serif",
  label: "'Barlow Condensed', 'Arial Narrow', sans-serif",
}

let ready: Promise<void> | null = null

export function fontsReady(): Promise<void> {
  ready ??= Promise.all([
    document.fonts.load(`600 40px ${FONTS.display}`),
    document.fonts.load(`700 40px ${FONTS.display}`),
    document.fonts.load(`400 40px ${FONTS.body}`),
    document.fonts.load(`italic 400 40px ${FONTS.body}`),
    document.fonts.load(`600 40px ${FONTS.body}`),
    document.fonts.load(`500 40px ${FONTS.label}`),
    document.fonts.load(`600 40px ${FONTS.label}`),
  ])
    .then(() => undefined)
    .catch(() => undefined)
  return ready
}
