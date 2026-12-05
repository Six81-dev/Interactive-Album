# Architecture — *Know Thy Namesake* Interactive Album

> Status: **Design for approval.** Companion to [PLAN.md](PLAN.md). No code yet.

Goal: the highest visual fidelity, depth and immersion a browser can deliver,
while still running smoothly on a phone and degrading gracefully on TVs.

---

## 1. System overview

```mermaid
flowchart TB
    subgraph Build["Build time (GitHub Actions)"]
        RAW["content/<br/>your audio, art, photos"] --> PIPE["Asset pipeline"]
        DOC["Lyrics, scripture, notes<br/>(content/album.json)"] --> PIPE
        PIPE --> OUT["Optimised assets<br/>KTX2 textures, glTF models,<br/>AAC/Opus audio, page renders"]
    end

    subgraph App["Runtime (browser)"]
        SHELL["App shell<br/>React + state machine"]
        SCENE["3D scene<br/>Three.js / React Three Fiber"]
        AUDIO["Audio engine<br/>Web Audio API"]
        QUAL["Quality manager<br/>device tier + live FPS"]
        INPUT["Input<br/>touch, mouse, gyro, TV remote"]
        SHELL --> SCENE
        SHELL --> AUDIO
        INPUT --> SHELL
        AUDIO -- "clock + spectrum" --> SCENE
        QUAL --> SCENE
    end

    OUT --> CDN["GitHub Pages"] --> App
    App --> SW["Service worker<br/>offline cache, installable app"]
```

Three principles drive everything:

1. **The audio clock is the master clock.** Spinning platters, tape reels,
   tonearm position, lyric highlights and audio-reactive light all read the
   same `AudioContext` time, so visuals never drift from the music.
2. **Everything physical is physically based.** Real materials, real light,
   real camera optics, so objects feel touchable.
3. **One experience, scaled by tier.** The same scene renders at Ultra on a
   desktop and Low on a TV browser; nothing is a separate app.

---

## 2. Rendering stack

| Layer | Choice | Why |
|---|---|---|
| Renderer | **Three.js WebGPURenderer**, automatic **WebGL2 fallback** | WebGPU for compute and higher throughput where available; same code everywhere |
| Shaders | **TSL** (Three Shading Language) | One shader source compiles to WebGPU and WebGL2 |
| Scene graph | **React Three Fiber + drei** | Declarative scenes driven by app state |
| Post-processing | Three.js node post-processing (WebGPU) / **pmndrs postprocessing** (WebGL2) | Film-quality effects chain |
| Text in 3D | **SDF text** (troika-three-text) | Lyrics stay razor-sharp at any zoom and can highlight live |
| Animation | **GSAP** timelines + critically damped **springs** | Choreographed set pieces plus natural hand-driven motion |
| Gestures | **@use-gesture** | Drag, flick velocity, pinch, with pointer capture |

### Frame pipeline

```mermaid
flowchart LR
    A["Input + audio clock"] --> B["Simulation<br/>springs, page curl,<br/>platter/reel physics"]
    B --> C["Shadow pass<br/>soft shadows"]
    C --> D["Main PBR pass<br/>IBL + area lights"]
    D --> E["GTAO<br/>contact depth"]
    E --> F["Depth of field<br/>focus on touch point"]
    F --> G["Selective bloom<br/>LEDs, shofar glint"]
    G --> H["Era grade<br/>LUT + film grain"]
    H --> I["AgX tone map<br/>+ SMAA"]
    I --> J["Screen"]
```

---

## 3. Materials — making objects feel real

All materials use `MeshPhysicalMaterial` (or TSL node equivalents).

| Object | Key material features |
|---|---|
| **CD jewel case** | `transmission` + `ior 1.49` + `thickness` for real refraction; clearcoat; micro-scratch roughness map; hinge wear |
| **CD disc** | Custom **diffraction shader**: rainbow bands from view angle × groove tangent (the real CD rainbow), plus `iridescence`; printed label as a separate layer |
| **Vinyl record** | **Anisotropic** highlight along the grooves; visible gaps between tracks in the groove pattern, matching real track lengths; dust and light scuffs |
| **Gatefold sleeve** | Matte card with paper-fibre normal map, ring wear, soft corner fraying, slight misregistration of print colour |
| **Cassette** | Translucent smoked plastic shell (transmission), visible tape pack and spinning hubs inside, screw heads, label paper |
| **Booklet / J-card paper** | Paper grain normal map, gloss (`clearcoat`) for CD-era stock, matte for vinyl-era stock, staple metal on CD spine |
| **Turntable / tape deck / CD player** | Brushed aluminium (anisotropy), wood veneer, rubber mat (`sheen`), emissive LEDs/LCD with bloom |

Textures are 4K masters, compressed to **KTX2 (Basis UASTC)** with
mipmaps; tiers choose 4K / 2K / 1K.

---

## 4. Lighting & atmosphere

- **Image-based lighting** from CC0 HDR environment maps chosen per era
  (warm 70s living room, 80s bedroom at dusk, 90s desk lamp at night).
- **Area light key** (rectangular soft box) for soft, realistic highlights
  on glossy surfaces, plus **soft shadows** (PCSS) and **contact shadows**
  under objects.
- **Baked ambient occlusion** on static set pieces; **GTAO** live for
  moving objects and the booklet.
- **Track palette lighting:** each track's palette (dawn gold, night and
  crimson…) smoothly blends the key light colour, environment tint and
  grade.
- **Audio-reactive light:** bass energy gently swells the key light and
  bloom; treble adds shimmer to foil and gloss. Subtle by default: it should
  feel like the room is breathing, not a club.
- **Atmosphere:** dust motes drifting in light beams (GPU particles,
  compute shader on WebGPU), lit by the key light.

---

## 5. Depth & immersion

| Technique | Effect |
|---|---|
| **Gyro parallax** (phone tilt) / mouse parallax | The scene shifts as you move, like holding a real object; reflections slide across the case |
| **Depth of field** | Camera focuses on whatever you touch; background softly blurs |
| **Physical camera moves** | Easing with slight overshoot, as if handheld; no robotic straight lines |
| **Hand-driven physics** | Pages, tonearm and case lid follow your finger with weight and inertia; let go and springs settle them |
| **Spatial sound effects** | Case clicks, page rustles, needle drop and tape clunks are positioned in stereo where they happen on screen |
| **Haptics** | Short vibration on clicks and page turns (Android; iOS has limited web haptics) |
| **Era grade + grain** | Colour LUT and film grain per format, so each edition feels shot on its era's film |

---

## 6. The booklet engine

The centrepiece, so it gets its own design.

```mermaid
flowchart LR
    subgraph Authoring
        L["Page layouts<br/>React + CSS typography"] --> R["Rendered to images<br/>at build time"]
        ART["Artwork + photos"] --> L
    end
    R --> T["Page textures<br/>front + back, 4K KTX2"]
    TX["Lyrics as SDF text<br/>(live, crisp, highlightable)"] --> P
    T --> P["Page mesh<br/>~64×64 subdivisions"]
    D["Finger drag + flick velocity"] --> C["Curl model<br/>cylinder-cone deformation<br/>in vertex shader"]
    C --> P
    P --> S["Self-shadow + shadow<br/>onto the page beneath"]
```

- **Page curl:** pages bend on the GPU around a moving cylinder/cone, the
  standard model for realistic paper turning, with paper stiffness,
  thickness and a slight back-face lag.
- **Release physics:** past halfway, or with a strong flick, the page
  completes the turn; otherwise it springs back.
- **Per-format booklets:**
  - **CD:** stapled booklet, page curl.
  - **Vinyl:** gatefold opens on a hinge; the inner sleeve slides out with
    lyrics printed on it.
  - **Cassette:** the J-card unfolds panel by panel as an accordion.
- **Zoom:** pinch zooms the camera toward the page; textures swap to higher
  mip levels and lyrics stay sharp because they are live SDF text.
- **Lyric sync:** the current line lights like ink catching the light, read
  from timestamped lyric files and driven by the audio clock.
- **Page design** is authored as code-based layouts, rendered to images at
  build time, so typography can be designed with full CSS control and each
  era gets its own type and print style.

---

## 7. Media-player physics

Every player is driven by the audio clock, so what you see is true to what
you hear.

| Format | Visual ↔ audio link |
|---|---|
| **Vinyl** | Platter speed 33⅓ rpm locked to playback; tonearm angle follows the groove radius for the current track position; drag the arm to seek; lift = pause; stop = **spin-down pitch drop** in the audio |
| **Cassette** | Reel hubs spin; **tape pack radii change** realistically as tape moves from one reel to the other; FF/REW speed the reels and play a fast-wind sound; flip the tape for Side B |
| **CD** | Tray slides and disc spins up (visible motion blur); LCD shows track and time; skip/seek with laser-seek click |

---

## 8. Audio engine

```mermaid
flowchart LR
    SRC["Track stream<br/>media element source"] --> EQ["Era tone<br/>EQ filters"]
    EQ --> SAT["Saturation<br/>tape only"]
    SAT --> WOW["Wow & flutter<br/>LFO-modulated delay"]
    WOW --> MIX["Master"]
    NOISE["Crackle / hiss<br/>looped noise layers"] --> MIX
    SFX["Sound effects<br/>spatialised"] --> MIX
    MIX --> AN["Analyser<br/>spectrum + level"]
    AN --> OUTA["Speakers"]
    AN -. "uniforms" .-> VIS["Visuals"]
```

- **Streaming playback:** songs stream rather than fully download; the next
  track preloads near the end for near-gapless transitions.
- **Era colouring** (on by default, switchable):
  - **Vinyl:** crackle, warmth, slight wow.
  - **Cassette:** hiss, gentle saturation, wow and flutter, softened highs.
  - **CD:** clean.
- **Transport realism:** pitch effects on vinyl spin-up/down and tape
  speed-up; button and mechanism sounds.
- **Lock-screen controls** via the Media Session API, with track artwork.
- **Format switch** keeps the playback position and crossfades the era
  colouring.

---

## 9. App state

A state machine (XState) makes every transition deliberate and prevents
broken in-between states.

```mermaid
stateDiagram-v2
    [*] --> Loading
    Loading --> Shelf
    Shelf --> PullOut: choose format
    PullOut --> Opening
    Opening --> Open
    Open --> Booklet: open booklet
    Booklet --> Open: close booklet
    Open --> Shelf: put back
    Open --> Playing: load media
    Playing --> Open: stop / eject

    state Playing {
        [*] --> Play
        Play --> Paused
        Paused --> Play
        Play --> Seeking
        Seeking --> Play
        Play --> FlipSide: end of side
        FlipSide --> Play
    }

    state Booklet {
        [*] --> Browsing
        Browsing --> Zoomed: pinch
        Zoomed --> Browsing
        Browsing --> LeanBack: TV mode
        LeanBack --> Browsing
    }
```

Audio runs as its own actor, so the music keeps playing while you browse
the booklet or switch formats.

---

## 10. Quality tiers

```mermaid
flowchart TD
    START["First load"] --> DET["GPU benchmark +<br/>device detection"]
    DET --> U["Ultra<br/>desktop GPUs"]
    DET --> H["High<br/>recent phones/tablets"]
    DET --> L["Low<br/>TV browsers, older devices"]
    U & H & L --> MON["Live frame-time monitor"]
    MON -- "frames slow" --> DOWN["Lower resolution scale,<br/>then drop effects"]
    MON -- "headroom" --> UP["Raise resolution scale"]
```

| Feature | Ultra | High | Low |
|---|---|---|---|
| Textures | 4K | 2K | 1K |
| Soft shadows | PCSS | PCF soft | Baked |
| Ambient occlusion | GTAO full res | GTAO half res | Baked only |
| Depth of field | Bokeh | Gaussian | Off |
| Bloom / grain / LUT | Yes | Yes | LUT only |
| Jewel case refraction | Full transmission | Full transmission | Faked |
| Dust particles | Compute, thousands | Hundreds | Off |
| Page mesh | 96×96 | 64×64 | 32×32 |

**Reduced motion:** honours the system setting; camera moves become fades,
parallax turns off.

**TV mode:** remote-friendly focus navigation (arrow keys, OK, Back),
10-foot layout, lean-back auto page turning in time with the music, Low or
High tier by benchmark.

---

## 11. Loading strategy

1. **First view (< 3 s):** shelf scene and three album spines only. Small
   models, 1K textures, no audio.
2. **While you browse:** the other formats' assets download in the
   background, lowest detail first.
3. **On selection:** full-detail textures stream in and replace placeholders
   without hitching.
4. **Audio** starts streaming only when play is pressed.
5. **Service worker** caches everything after the first visit: the album
   works offline and can be installed to the home screen like an app.

Models are **glTF with meshopt compression**; textures **KTX2**; audio
**AAC + Opus** at two bitrates.

---

## 12. Asset pipeline

```mermaid
flowchart LR
    U["You upload to content/"] --> GA["GitHub Action"]
    GA --> AU["Audio: loudness check,<br/>AAC + Opus encodes,<br/>waveform + groove data"]
    GA --> IM["Images: resize, colour-manage,<br/>KTX2 at 4K/2K/1K"]
    GA --> PG["Booklet pages:<br/>render layouts to textures"]
    GA --> MD["Models: compress glTF"]
    AU & IM & PG & MD --> DEP["Deploy to GitHub Pages"]
```

- **3D models** (cases, discs, turntable, deck, player, room set pieces) are
  built procedurally in code or with scripted Blender, so there are no
  licensing questions. Environment maps and base textures are CC0.
- **Groove data:** the vinyl groove pattern is generated from the real
  track lengths, so the gaps between songs on the record are where the
  songs actually change.
- Uploading new files to `content/` automatically rebuilds and republishes
  the site.

---

## 13. Code layout

```
src/
  app/          state machine, routing, settings, TV mode
  scene/        renderer setup, camera, lighting, post-processing, tiers
  formats/
    cd/         jewel case, disc, booklet, CD player
    vinyl/      sleeve, gatefold, record, turntable
    cassette/   case, J-card, tape, deck
    shared/     shelf, room, particles
  booklet/      page curl, page physics, lyric sync, zoom
  materials/    TSL shaders: diffraction, grooves, paper, wear
  audio/        engine, era effects, sound effects, media session
  input/        gestures, gyro, keyboard/remote focus
  ui/           overlays, controls, accessibility
content/        your files + album.json
pipeline/       build-time asset processing
tests/          visual snapshots, state machine tests
```

---

## 14. How quality is verified

- **Visual snapshots:** automated screenshots of each format and state on
  every change, compared against approved images.
- **Performance budgets:** frame time, memory and download size checked per
  tier; the build fails if a budget is exceeded.
- **Real-device checks:** you try each phase on your phone (and TV) before
  the next one starts, since cloud browsers can't measure real GPU
  performance.
- **Accessibility:** keyboard/remote navigation, screen-reader labels for
  controls and lyrics, reduced-motion mode.
