import '@fontsource/cinzel/600.css'
import '@fontsource/cinzel/700.css'
import '@fontsource/cormorant-garamond/400.css'
import '@fontsource/cormorant-garamond/400-italic.css'
import '@fontsource/cormorant-garamond/600.css'
import '@fontsource/barlow-condensed/500.css'
import '@fontsource/barlow-condensed/600.css'
import '@fontsource/unifrakturcook/700.css'
import '@fontsource/im-fell-english/400.css'
import '@fontsource/im-fell-english/400-italic.css'
import '@fontsource/orbitron/700.css'
import '@fontsource/orbitron/900.css'
import '@fontsource/audiowide/400.css'

// Fonts used when printing pages onto canvases. Canvas text only uses a web
// font once it has loaded, so pages wait for this first.
export const FONTS = {
  display: "'Cinzel', Georgia, serif",
  body: "'Cormorant Garamond', Georgia, serif",
  label: "'Barlow Condensed', 'Arial Narrow', sans-serif",
  blackletter: "'UnifrakturCook', 'Old English Text MT', serif",
  fell: "'IM Fell English', Georgia, serif",
  chrome: "'Orbitron', 'Arial Black', sans-serif",
  wide: "'Audiowide', 'Arial Black', sans-serif",
}

let ready: Promise<void> | null = null

export function fontsReady(): Promise<void> {
  ready ??= Promise.all(
    [
      `600 40px ${FONTS.display}`,
      `700 40px ${FONTS.display}`,
      `400 40px ${FONTS.body}`,
      `italic 400 40px ${FONTS.body}`,
      `600 40px ${FONTS.body}`,
      `500 40px ${FONTS.label}`,
      `600 40px ${FONTS.label}`,
      `700 40px ${FONTS.blackletter}`,
      `400 40px ${FONTS.fell}`,
      `italic 400 40px ${FONTS.fell}`,
      `700 40px ${FONTS.chrome}`,
      `900 40px ${FONTS.chrome}`,
      `400 40px ${FONTS.wide}`,
    ].map((f) => document.fonts.load(f)),
  )
    .then(() => undefined)
    .catch(() => undefined)
  return ready
}
