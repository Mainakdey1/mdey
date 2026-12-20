# Tron mode music

The `tron` command in the chat app plays a track while you're in the Grid.

## Use Daft Punk's "The Grid" (optional)

"The Grid" from the _Tron: Legacy_ soundtrack is a commercial recording, so it
is **not** bundled with this site. If you own a copy, drop it in this folder as:

```
public/music/the-grid.mp3
```

Tron mode checks for that file and loops it automatically. Don't commit the
audio file to a public repo unless you have the rights to distribute it.

## Fallback

If `the-grid.mp3` is missing, Tron mode plays **Grid Protocol** — a small,
original ambient synth piece generated live in the browser with the Web Audio
API (no audio files needed). `tron off` (or clicking the equalizer in the
taskbar) stops the music.
