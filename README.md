# Song Stuck in My Head

A website for finding a song you can't name. Hum the tune, type or sing a line, or describe it (mood, era, genre, artist). Plain HTML, CSS and JavaScript modules, no build step.

## Run it

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Tests

The search logic in `src/search.js` has no DOM code, so it runs under Node's built-in test runner (Node 18+, no dependencies):

```bash
npm test
```

## How humming works

Your recording is analysed in the browser and never leaves the device. Only the titles of the top three matches are looked up online, to get previews.

1. **Listen.** `src/pitch.js` finds the pitch of your voice 100 times a second with the YIN method, then splits it into notes wherever the pitch settles somewhere new or the sound dips.
2. **Compare.** `src/melody.js` lines the notes up with 9,949 melodies from about 8,000 songs. It compares how far the pitch moves and how the gaps between notes change, so you don't need the right key or speed, and a missed or extra note costs a little.
3. **Look again.** The closest 100 get a slower check that lays the whole pitch line over the song at 17 speeds.

Results on 200 computer-made hums of 10 seconds, with a wrong key, a speed from 0.8 to 1.25 times the original, wobbly pitch, missed notes and room noise:

| Hummed from | Hums | Found first | In the top five |
|---|---|---|---|
| The melody stored for the song | 100 | 84% | 87% |
| A different version of the song, with only the first one searchable | 100 | 43% | 45% |

A search takes about two seconds on an Apple M4. The melodies are mostly pop and rock from before 2010.

## How lyric search works

`src/lookup.js` asks Apple's free music search for the line, then reads the real lyrics of the top results from [LRCLIB](https://lrclib.net) to see which song has it. If none does, it tries each half of the line, since one wrong word can throw the first search off. If a cover wins, it looks up the best-known version of that title.

Results on one line each from 100 well-known songs, once word for word and once misremembered (words changed, added or dropped at random):

| Line | Found first | In the top five |
|---|---|---|
| Word for word | 87% | 89% |
| Misremembered | 69% | 74% |

**Singing** uses the browser's speech recognition (Chrome and Safari, which may send the audio to Google or Apple) to turn a line into words, then runs the same search. **Description search** covers a list of 96 songs in `src/songs.js`, scored by how many of your words appear in each description, genre, tags, title and artist.

## Rebuild the melodies

Download the [Clean MIDI subset](https://colinraffel.com/projects/lmd/) (234 MB), then:

```bash
node tools/build-melodies.mjs path/to/clean_midi
node tools/measure-hum.mjs path/to/clean_midi same 25 10 201    # seeds 201, 202, 205, 206
node tools/measure-hum.mjs path/to/clean_midi other 25 10 203   # seeds 203, 204, 207, 208
```

## Files

```
index.html
assets/css/
src/main.js               # Entry point
src/ui.js                 # Inputs, singing, result cards
src/hum.js                # Records the microphone (recorder.js, hum-worker.js)
src/pitch.js              # Sound to notes
src/melody.js             # Finds the closest melodies
src/lookup.js             # Lyric search
src/search.js             # Description search and word matching
src/songs.js              # The 96 described songs
data/                     # Melodies, 2.2 MB
tools/                    # Builds and measures the melodies
test/                     # node --test suites
```

## Credit

Melodies come from The Lakh MIDI Dataset v0.1 by Colin Raffel (CC BY 4.0), made for *Learning-Based Methods for Comparing Sequences, with Applications to Audio-to-MIDI Alignment and Matching*, PhD thesis, 2016. They were shortened to one melody line per version.
