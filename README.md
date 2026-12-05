# Know Thy Namesake — Interactive Album

An interactive album by **JustJoshNAi**: pick the vinyl, cassette or CD
edition, flick through the booklet, and play the record.

**Live site:** https://six81-dev.github.io/Interactive-Album/

- [PLAN.md](PLAN.md): what is being built, in phases
- [ARCHITECTURE.md](ARCHITECTURE.md): how it is built
- [content/](content/): album files (upload audio, art and photos here)

## Development

```sh
npm install
npm run dev       # local dev server
npm run build     # production build in dist/
```

Every push to `main` builds and deploys to GitHub Pages.

Useful URL options: `?debug` shows renderer and quality tier,
`?tier=ultra|high|low` forces a quality tier, `?gl=webgl2` forces the WebGL2
fallback, `?pages` shows every booklet page flat as a print proof.
