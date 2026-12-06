# Album content: upload your files here

Upload with GitHub's **Add file → Upload files** button, inside the right
folder. Uploading in the browser is limited to **25 MB per file**, so use
MP3 or AAC/M4A for audio, not WAV.

| Folder | What goes in it |
|---|---|
| `audio/` | The 12 songs |
| `art/` | Album cover, track artwork, any other artwork |
| `photos/` | Photos for the booklet |

Lyrics, scripture and track details have already been copied from the album
doc into `lyrics/` and `album.json`, so they don't need uploading.

Exact file names aren't required: I'll rename and match files when I add
them. Names like the ones in each folder's README make it quicker.

`placeholder/` holds stand-in test audio used until the real songs are
uploaded. It can be deleted once every song is in `audio/`.

## Lyric timing (optional)

Lyrics highlight in time with the music. Timing is estimated automatically;
for exact timing, a `.lrc` file next to a lyrics file (same name, `.lrc`
extension) is used instead. These can be generated from the real audio once
it is uploaded.

## Visuals (the slideshow player)

Each song can have its own slideshow in `visuals/track-NN/` (for example
`visuals/track-01/`): the pictures (16:9 JPEGs about 1400 px wide) and a
`shots.json` that says when each picture appears and how it moves.
Songs without one show their cover art with gentle motion instead.

In `shots.json`, each shot has:

- `image`, `start` (seconds into the song)
- `in`: how it arrives — `fade`, `burn` (a flash of light), `dissolve`
  (a glowing edge), `zoom`, or `black` (fades up from black)
- `from` / `to`: where the camera starts and ends, as
  `[across, down, zoom]` with across/down from 0 to 1
- effects, 0 to 1: `rays` (light from the `light` point), `mist`
  (around height `mistY`), `dust`, `embers`, `pulse` and `shake` (move
  with the drums), plus `flicker` `[x, y, strength]` for a candle or fire
  and `water` `[left, top, right, bottom]` for shimmering water
- `warm` (−1 cool to 1 warm) and `sat` (colour, 1 is normal)
