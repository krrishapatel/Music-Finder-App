# Song Stuck in My Head

A website for finding a song you can't name. Sing it, hum it, type a line in English or Hindi, or describe it (mood, era, genre, artist). Plain HTML, CSS and JavaScript modules, no build step.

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

## How it works

One button listens for words and tune at the same time. In Chrome and other recent Chromium browsers it listens in English and Hindi at once, and keeps whichever one matches a song. Other browsers with speech recognition get a language picker, and the rest go by the tune. The words are the better clue, so they're searched first. The tune decides when there are no words. When neither is close, the page says it isn't sure.

### Words

`src/lines.js` searches a word index that ships with the page: 14,105 Hindi songs and 3,972 English hits from 1960 to 2026. For each song it holds a 16-bit code for every pair of neighbouring words. The codes can recognise a line without storing any lyrics. Rare pairs count for more than common ones. A line that contains the song's title gets a boost, bigger for rare titles, and when many songs share a phrase, the better-known one comes first, going by how many people have written out its lyrics and, for some Hindi songs, Wikipedia page views.

The index is a lookup table from each code to the songs that have it, so a line is only checked against songs that share a word pair. Finding a line among the 14,105 Hindi songs takes under a millisecond.

Hindi is compared by sound (`src/hindi.js`), so "kyunki", "kyonki" and "क्योंकि" are the same word.

If no song in the index is a clear match, `src/lookup.js` asks Apple's free music search and checks the top results against their real lyrics from [LRCLIB](https://lrclib.net).

To test the index, each song was indexed from one upload of its lyrics and searched with a random line of 5 to 11 words from another. The Hindi songs were indexed in Hindi script and searched in English letters, against the whole list.

| Line | Lines tested | Right song first | In the top five |
|---|---|---|---|
| English | 2,048 | 94.7% | 97.0% |
| English, where the two uploads differ | 354 | 76.6% | 83.9% |
| English, one word wrong | 1,200 | 89.0% | 95.2% |
| Hindi, typed in English letters | 1,113 | 80.3% | 89.2% |

### Tune

1. **Listen.** `src/pitch.js` finds the pitch of your voice 100 times a second with the YIN method, then splits it into notes wherever the pitch settles somewhere new or the sound dips.
2. **Compare.** `src/melody.js` lines the notes up with 23,963 melodies from about 21,000 songs, up to 2024. It compares how far the pitch moves and how the gaps between notes change, so you don't need the right key or speed, and a missed or extra note costs a little.
3. **Look again.** The closest 100 get a slower check that lays the whole pitch line over the song at 17 speeds.
4. **Decide.** A song is only shown when it's clearly closer than the next one.

Tested on 1,997 computer-made hums, each a different song in a random key and speed, with missed and out-of-tune notes. Each was made from a melody in the list:

| | Result |
|---|---|
| Right song first | 84.6% |
| Right song in the top five | 86.6% |
| Right song shown, after the "not sure" check | 77.6% |
| Wrong song shown | 0.3% |
| Says "not sure" when the song isn't in the list | 95.1% |

Hummed from a different version of the song than the one in the list, the right song came first for 23% of 142 hums. That's why the words are searched first.

Steps 2 and 3 run in WebAssembly (`tools/search.c`), comparing four notes at a time, about four times faster than the same search in JavaScript. Browsers that can't run it use the JavaScript version, and a test checks that both give the same songs.

The tune is matched on your device. Turning singing into words uses the browser's speech recognition, which may send the audio to Google (Chrome) or Apple (Safari).

**Description search** covers a list of 96 songs in `src/songs.js`, scored by how many of your words appear in each description, genre, tags, title and artist.

## Rebuild the data

Download the [Clean MIDI subset](https://colinraffel.com/projects/lmd/) (234 MB), [Hooktheory.json.gz](https://github.com/chrisdonahue/sheetsage-data) (20 MB) and [BiMMuDa](https://github.com/madelinehamilton/BiMMuDa), then:

```bash
node tools/build-melodies.mjs path/to/clean_midi
node tools/add-melodies.mjs path/to/Hooktheory.json.gz path/to/bimmuda
node tools/build-lines.mjs hindi path/to/hindi.jsonl path/to/views.json
node tools/build-lines.mjs english path/to/english.jsonl
node tools/measure-sure.mjs 2000 0 4    # parts 0 to 3
```

## Files

```
index.html
assets/css/
src/main.js               # Entry point
src/ui.js                 # Inputs and result cards
src/hum.js                # Listens for words and tune (recorder.js, hum-worker.js)
src/pitch.js              # Sound to notes
src/melody.js             # Finds the closest melodies
src/search.wasm           # The same search, faster (built from tools/search.c)
src/lines.js              # Finds a line in the word index
src/hindi.js              # Compares Hindi by sound
src/lookup.js             # Lyric search
src/search.js             # Description search and word matching
src/songs.js              # The 96 described songs
data/                     # Melodies and word index
tools/                    # Builds and measures the melodies
test/                     # node --test suites
```

## Credit

Melodies come from:

- The Lakh MIDI Dataset v0.1 by Colin Raffel (CC BY 4.0), made for *Learning-Based Methods for Comparing Sequences, with Applications to Audio-to-MIDI Alignment and Matching*, PhD thesis, 2016.
- Hooktheory's TheoryTab contributors, through the Sheet Sage dataset by Chris Donahue, John Thickstun and Percy Liang (CC BY-NC-SA 3.0).
- BiMMuDa, the Billboard Melodic Music Dataset by Madeline Hamilton and others (CC BY 4.0).

They were shortened to one melody line per version. `data/melodies.*` is shared under CC BY-NC-SA 3.0, for non-commercial use.
