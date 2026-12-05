# Know Thy Namesake — Interactive Album

An interactive album by **JustJoshNAi**: pick the vinyl, cassette or CD
edition, flick through the booklet, and play the record.

**Live site:** https://six81-dev.github.io/Interactive-Album/

- [PLAN.md](PLAN.md): what is being built, in phases
- [ARCHITECTURE.md](ARCHITECTURE.md): how it is built
- [content/](content/): album files (upload audio, art and photos here)

## The editions

- **Vinyl (1970s):** gatefold sleeve, 12" insert booklet, an LP whose grooves
  are cut from the real song lengths, and a turntable. Lift the tonearm and drop
  it anywhere on the record; turn the record over at the end of side A.
- **Cassette (1980s):** clear case, a fold-out J-card that unfolds panel by
  panel, a tape whose reels wind as the side plays, and a deck with piano keys
  (tap FF/REW to skip, hold to wind) and VU meters.
- **CD (1990s/2000s):** jewel case, stapled booklet with page-curl, a disc with
  a diffraction rainbow, and a portable player.

All three start on a shelf. Switching format keeps the music playing.

## Development

```sh
npm install
npm run dev       # local dev server
npm run build     # production build in dist/
```

Every push to `main` builds and deploys to GitHub Pages.

Useful URL options: `?debug` shows renderer and quality tier,
`?tier=ultra|high|low` forces a quality tier, `?gl=webgl2` forces the WebGL2
fallback, `?pages` shows every booklet page flat as a print proof (`?pages=vinyl` or
`?pages=cassette` for the other print styles), `?tv` forces the lean-back TV
layout (TV browsers get it automatically).
