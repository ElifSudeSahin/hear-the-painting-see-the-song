# Hear the Painting, See the Song

Every color has a note. Hear famous paintings, draw your own music, and see a song as a picture.
A bridge between sight and sound: for people who cannot see a picture, for people who cannot hear a song, and for anyone curious. Built for **InnovArt 2027**.

**Live demo:** https://elifsudesahin.github.io/hear-the-painting-see-the-song/

Runs entirely in the browser. No server, no account, nothing is uploaded.

## Pages

| Page | What it does |
|---|---|
| `index.html` | Home: what the app is, the color-to-sound rule, access notes |
| `pictures.html` | Gallery of public-domain paintings. Hear the whole picture (Scan, Mood or Fingerprint), or Explore it with mouse, finger or arrow keys. Written description with Read aloud. You can also load your own picture. |
| `songs.html` | Choose a song from your device. It is analysed in the browser and painted as a picture (time left to right, pitch bottom to top, color by note, vividness by loudness). The song plays with a line that follows it. Written description, color key, save as PNG. The saved picture can be loaded on Pictures to hear it back. |
| `draw.html` | Draw with a color picker. Hear each note while drawing, then the whole picture. Works with the keyboard alone. |

## The sound rule (same everywhere)

- Hue picks one of five notes (for Songs this runs backwards: each pitch is matched to the nearest of the five notes and painted in that color): C, D, E, G, A (a pentatonic scale, so everything sounds good together). Hue 0-71 = C, 72-143 = D, 144-215 = E, 216-287 = G, 288-359 = A.
- Saturation sets loudness. Pale colors are soft.
- Height sets the octave: top third = 5, middle = 4, bottom third = 3.
- White, grey and near-black are silent.

Three ways to play a picture: **Scan** (the picture left to right, exactly as it is), **Mood** (a calm piece built from the picture's main colors, brightness and warmth) and **Fingerprint** (a new melody that follows the picture's note pattern).

## Files

```
index.html  pictures.html  draw.html  songs.html   pages (GitHub Pages needs index.html in the root)
src/
  pictures.css  draw.css  songs.css  home.css      styles (pictures.css holds the shared look)
  engine.js                                        color -> note rules, scan, mood, fingerprint (no DOM)
  audio.js                                         the synths (Tone.js)
  pictures.js  draw.js  songs.js                   page logic
images/                                            the five paintings (see below)
```

## The five paintings

Put these files in the `images` folder. Names must match exactly.

| File | Painting | Wikimedia Commons file page |
|---|---|---|
| `starry-night.jpg` | The Starry Night, Van Gogh, 1889 | File:Van_Gogh_-_Starry_Night_-_Google_Art_Project.jpg |
| `water-lilies.jpg` | Water Lilies, Monet | File:Claude_Monet_-_Nymphéas_(Waterlilies)_-_Google_Art_Project.jpg |
| `great-wave.jpg` | The Great Wave off Kanagawa, Hokusai | File:Katsushika_Hokusai_-_The_Great_Wave_off_the_Coast_of_Kanagawa.jpg |
| `the-kiss.jpg` | The Kiss, Klimt, 1907-08 | File:The_Kiss_-_Gustav_Klimt_-_Google_Cultural_Institute.jpg |
| `pearl-earring.jpg` | Girl with a Pearl Earring, Vermeer, c. 1665 | Mauritshuis file on Commons |

Search the file name on commons.wikimedia.org. Before publishing, open each page and check the **Licensing** box says public domain. To change the gallery, edit the `PAINTINGS` list at the top of `src/pictures.js`.

## Run it on your computer

1. Open the folder in VS Code.
2. Open `index.html` and press **Go Live** (Live Server extension) at the bottom right.

Do not double-click the HTML files: the browser then blocks reading the picture's colors.

## Publish with GitHub Pages

1. Create a new public repository on github.com (for example `hear-the-painting-see-the-song`).
2. Upload all files and folders (`src`, `images`), including the five `.jpg` files in `images` (Add file > Upload files, then Commit).
3. Settings > Pages > Source: **Deploy from a branch**, Branch: `main`, folder `/ (root)`, Save.
4. After a minute the site is at `https://elifsudesahin.github.io/hear-the-painting-see-the-song/`. Open it and test the Pictures page.

## Accessibility notes

- Keyboard: Tab through everything. H = hear the whole picture, E = explore, Esc = stop all sound. On the Draw canvas: arrows move, Space puts the pen down or up, Shift moves faster.
- A single live status line says what is playing ("Dark blue -> G3, low").
- No sound starts by itself. Reduced-motion preference is respected.
- Text contrast is at least 4.5:1, interface edges at least 3:1, touch targets at least 44 px.
- Songs: the picture is painted as brush strokes on a dark canvas (dark counts as silent, so the saved PNG still plays on Pictures). Note detection is automatic (FFT), best on songs with a clear melody. Dense or noisy music gives a busier, less exact picture.
- Not covered: testing with every screen reader. Painting descriptions are written by the author.

## Credits

- Sound: [Tone.js](https://tonejs.github.io/) (MIT), loaded from a CDN.
- Fonts: Fraunces and Inter (SIL Open Font Licence), from Google Fonts.
- Paintings: public domain, images from Wikimedia Commons.
- Design and prototype: Figma file "Hear the Painting - See the Song".
- Built by Elif Sude Şahin for InnovArt 2027.

## License

Code: MIT (see `LICENSE`). The paintings are public domain; check each Wikimedia Commons page before reuse.
