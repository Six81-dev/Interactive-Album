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
