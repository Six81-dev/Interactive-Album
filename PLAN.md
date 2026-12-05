# Interactive Album — Build Plan

> Status: **Draft for approval.** Nothing is built yet.

An interactive music album that brings back the feeling of holding a physical
release: pick a format, open the case, flick through the booklet, and play
the record. It is built for very high visual quality and touch-first
interaction, and hosted on GitHub Pages so it opens from a link on any device.

---

## Album

| | |
|---|---|
| **Title** | *Know Thy Namesake* |
| **Band** | JustJoshNAi |
| **Genre** | Symphonic power metal |
| **Tracks** | 12, following the book of Joshua in order |
| **Source** | Album concept doc (lyrics, scripture, story beats, art direction) |
| **Audio** | All 12 songs generated (Suno); files to be supplied |

| # | Title | Scripture | Palette |
|---|---|---|---|
| 1 | Be Strong and Courageous | Joshua 1:1-9 | Dawn gold |
| 2 | The Scarlet Cord | Joshua 2 | Night and crimson |
| 3 | Crossing the Jordan | Joshua 3 | Awe, blue and gold |
| 4 | Stones of Remembrance | Joshua 4 | Warm sunset |
| 5 | Commander of the Lord's Army | Joshua 5:13-15 | Holy white |
| 6 | The Walls of Jericho | Joshua 6 | Explosive gold and dust |
| 7 | Achan's Sin | Joshua 7 | Dark, ash and blood red |
| 8 | Ai Restored | Joshua 8 | Smoke and redemption |
| 9 | Sun, Stand Still | Joshua 10:1-15 | Surreal sky |
| 10 | Give Me This Mountain | Joshua 14:6-15 | Rugged and defiant |
| 11 | Not One Promise Failed | Joshua 21:43-45 | Golden peace |
| 12 | As for Me and My House | Joshua 24:14-15 | Covenant and closure |

**Album-specific touches**
- Each track's palette tints the interface while it plays.
- The shofar is the recurring sound and visual motif: for example, a shofar
  call when the case first opens.
- Booklet "behind the song" pages draw on the scripture, story beat and
  notes for each track (call-backs, the Hebrew "Chazak ve'ematz", historical
  details).
- Hidden extra: a secret page tied to the album's title, the name Joshua
  shares with Yeshua.

---

## 1. The experience

1. **Shelf / format picker.** The album sits on a shelf in three editions.
   Tap one to pull it out.
2. **Unboxing.** The case opens with real-feeling motion: the jewel case
   hinge, the record sliding out of the gatefold sleeve, or the cassette case
   snapping open.
3. **The booklet.** Drag pages with a finger. They curl, cast shadows and
   spring back if you let go halfway. Pinch to zoom into photos and artwork.
4. **Playback.** The medium plays itself: the disc spins up, the needle
   drops, the cassette reels turn. The lyrics page for the current song
   highlights in time.
5. **Switch format at any time.** Playback continues where you were.

## 2. Formats & eras

Each format has its own era styling: typography, paper, print quality,
colours, wear, sounds and player behaviour.

| | **Vinyl — 1970s** | **Cassette — 1980s** | **CD — 1990s/2000s** |
|---|---|---|---|
| Packaging | Gatefold sleeve, printed inner sleeve, insert | Clear Norelco case, fold-out J-card | Jewel case, stapled booklet, tray inlay |
| Booklet | Large-format gatefold spread and inner sleeve lyrics | Long accordion J-card unfolding panel by panel | Stapled multi-page booklet, page-curl |
| Print look | Matte card, slight colour misregistration, ring wear | Thin glossy card, saturated colour, fold creases | Glossy, crisp, subtle scuffs on the case |
| Typography | Hand-set serif / psychedelic display | Neon, chrome, geometric sans | Grunge or clean Y2K sans |
| Player | Turntable: tonearm drag to choose a track, 33⅓ spin, crackle | Deck: reels, Play/FF/REW keys with clunk, light hiss | Disc tray, spin-up, LCD track counter |
| Side / order | Side A / Side B (flip the record) | Side A / Side B (flip the tape) | Continuous track list, hidden-track gap |
| Audio flavour (toggleable) | Light vinyl warmth + crackle | Light tape saturation + wow/flutter | Clean |

Audio effects are optional layers on top of the clean master, with a "clean
audio" switch.

## 3. Booklet contents

Shared content; each format lays it out in its own style.

- Cover and back cover / track list
- Lyrics: one spread per song, with timed highlighting during playback
- Liner notes: the story behind the album and each track
- Photos: full-bleed and polaroid-style placements
- Credits, including a note on the AI tools used in making the music and art
- Optional hidden extras: a secret page or hidden track

## 4. Tech stack

| Area | Choice | Why |
|---|---|---|
| Build | **Vite + TypeScript** | Fast, static output for GitHub Pages |
| UI | **React** | Menus, overlays, state |
| 3D | **Three.js via React Three Fiber + drei** | Cases, discs, turntable, lighting, reflections |
| Page curl | Custom **WebGL vertex shader** on a subdivided page mesh | Real bending pages with dynamic shadows |
| Motion | **GSAP** plus spring physics | Precise, natural animation |
| Gestures | **@use-gesture** | Drag, flick, pinch on touch and mouse |
| Audio | **Web Audio API** (own engine) | Gapless playback, analysers for visuals, crackle/hiss layers |
| Lyrics sync | **.lrc** timestamped files | Standard, easy to make |
| Hosting | **GitHub Pages** via GitHub Actions | Free, a link to open on any device |

**Performance targets:** 60fps on a mid-range phone, first view in under
3 s, and a lower-detail mode for older devices. Audio streams; it is not
downloaded up front.

## 5. Content system

Your music, artwork and text are kept separate from the code. Adding or
changing content means editing one file and dropping in assets, with no code
changes.

```
content/
  album.json          # title, artist, track list, booklet page order
  tracks/01-*.mp3     # audio (plus .lrc lyrics files)
  art/                # cover, back, sleeve, disc label, J-card art
  photos/
  notes/              # liner notes (Markdown)
```

Until you supply your files, the site uses **clearly marked placeholder**
art, audio and text, so the whole experience can be built and tested first.

**Storage note:** GitHub files must each be under 100 MB and a Pages site
under about 1 GB. A full album as high-quality MP3/AAC fits comfortably.
Lossless files would need hosting elsewhere.

## 6. Build phases

Each phase ends with a working link you can try on your phone, then your
approval before the next phase starts.

| Phase | Delivers |
|---|---|
| **0. Foundations** | Project setup, deploy to GitHub Pages, content format, placeholder album |
| **1. Audio engine** | Gapless player, track list, lyrics sync, Media Session (lock-screen controls) |
| **2. CD edition** | Jewel case, stapled booklet with page-curl, disc tray player. This is the reference quality bar. |
| **3. Vinyl edition** | Gatefold, inner sleeve, turntable with tonearm, side flip |
| **4. Cassette edition** | Case, accordion J-card, tape deck, reels, side flip |
| **5. Shelf & switching** | Format picker, unboxing transitions, seamless format switching |
| **6. Polish** | Audio-reactive artwork, sound effects, haptics, wear and lighting details, hidden extras |
| **7. Your content** | Swap in your music, art, lyrics, notes and photos; final tuning |
| **8. Quality pass** | Performance on real devices, accessibility (keyboard, screen reader, reduced motion), code review |

## 7. Decisions

- **Formats:** vinyl, cassette and CD only; no others planned.
- **Booklet length:** as many pages as the content needs.
- **Crackle/hiss:** on by default, with a switch to turn it off.
- **Sharing:** one link for the album; no links to individual tracks or pages.
- **Files:** uploaded straight to `content/` in this repo (see
  `content/README.md`).

### TV and streaming devices

- **TV mode** in the web app: works with arrow keys and TV remotes, larger
  layout for viewing from a sofa, and a lean-back mode that turns booklet
  pages automatically in time with the music.
- Reaches TVs by casting or mirroring (AirPlay, Google Cast, Miracast) or a
  TV's own web browser (Fire TV, Android/Google TV, Samsung, LG).
- **Optional later:** a native Roku channel (simplified 2D version) as a
  separate project.
