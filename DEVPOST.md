# Devpost submission text (copy each section into the form)

## Project name
Hear the Painting, See the Song

## Tagline
Every color has a note: a two-way bridge between pictures and sound, built for people who cannot see and people who cannot hear.

## Inspiration
Art is almost always made for one sense. A painting is locked away from a blind person, and a song is locked away from a deaf person. I wanted one simple rule that works in both directions, so a picture can be heard and a song can be seen.

## What it does
One shared rule connects color and sound: hue picks one of five notes (C D E G A, a pentatonic scale so everything sounds good together), saturation sets loudness, height sets the octave, and white, grey and near-black are silent.

- **Pictures:** five public-domain paintings (and your own images). Hear the whole picture in three ways (Scan, Mood, Fingerprint), explore it by mouse, finger or arrow keys, and read or listen to a written description.
- **Draw:** pick a color, draw, and hear each note while you draw. Works with the keyboard alone.
- **Songs:** choose a song from your device. It is analysed in the browser and painted as a picture of brush strokes: color is the note, height is the pitch, thickness is loudness, with rhythm curls on top and loudness strands below. A written description gives the tempo, register and mood of the song. The saved picture can be loaded on Pictures to hear it back.

## How I built it
Plain HTML, CSS and JavaScript, no backend. Tone.js for sound, the Canvas API for pictures, the Web Audio API to decode songs, and my own FFT for note detection and a loudness-based beat and tempo estimate. Designed in Figma first, with a clickable prototype. Everything runs in the browser, so nothing is uploaded.

## Accessibility
Full keyboard use, a single live status line that says what is playing, no sound that starts by itself, reduced-motion support, text contrast of at least 4.5:1, and touch targets of at least 44 px.

## Challenges
Making the rule work backwards for songs: a real song has many pitches, so each one is matched to the nearest of the five notes. Songs therefore look simpler than they sound. Turning detected notes into something that feels like a painting rather than a chart took several redesigns.

## Honest limits
Painting descriptions are written by me. I tested the keyboard flow but not with every screen reader. Song analysis works best on clear melodies; dense music gives a busier, less exact picture.

## What I learned
One consistent rule is easier to learn than many clever ones, and a written description matters as much as the sound or the picture.

## What's next
Testing with blind and deaf users, more paintings and languages, and a gentler way to hear dense songs.

## Built with
html, css, javascript, tone.js, web-audio-api, canvas, figma

## Links
- Live demo: https://elifsudesahin.github.io/hear-the-painting-see-the-song/
- Code: https://github.com/ElifSudeSahin/hear-the-painting-see-the-song
- Design: https://www.figma.com/design/hIEAcd453BsOc67d6T5JsZ

## 10-minute presentation (3 Jan), suggested flow
1. (1 min) The problem: art is locked to one sense.
2. (1 min) The one rule: color to note, with the table on the Home page.
3. (3 min) Live demo, Pictures: Starry Night with Scan, then Explore with arrow keys, then the written description.
4. (2 min) Live demo, Draw: draw a few strokes, then Hear the whole picture.
5. (2 min) Live demo, Songs: load a clear piano piece, play it, show the picture and the written description.
6. (1 min) Limits, what is next, thank you.
Tip: test sound and the song file on the presenting computer beforehand, and keep a screen recording as a backup.
