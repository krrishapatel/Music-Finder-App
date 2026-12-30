// Adds newer songs to data/melodies.*, after tools/build-melodies.mjs has run:
//   node tools/add-melodies.mjs path/to/Hooktheory.json.gz path/to/bimmuda
// Hooktheory.json.gz: https://github.com/chrisdonahue/sheetsage-data (CC BY-NC-SA 3.0)
// BiMMuDa, a folder with every *_full.mid and the per-song metadata as meta.csv:
//   https://github.com/madelinehamilton/BiMMuDa (CC BY 4.0)
import fs from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { parseMidi } from './midi.mjs';
import { pack, trim } from './build-melodies.mjs';

const [hook, bimmuda] = process.argv.slice(2), out = new URL('../data/', import.meta.url);
const file = name => new URL(name, out), REST = 3; // seconds between two parts of a song

// "if-i-cant-have-you" → "If I Can't Have You"
const SHORT = { cant: 'can’t', dont: 'don’t', wont: 'won’t', im: 'I’m', ive: 'I’ve', youre: 'you’re', its: 'it’s', thats: 'that’s', aint: 'ain’t', didnt: 'didn’t', doesnt: 'doesn’t', isnt: 'isn’t', wasnt: 'wasn’t', theres: 'there’s', whats: 'what’s', youve: 'you’ve', couldnt: 'couldn’t', wouldnt: 'wouldn’t', lets: 'let’s' };
const name = slug => decodeURIComponent(slug.replace(/%(?![0-9a-f]{2})/gi, '%25')).replace(/-+/g, ' ').trim().split(' ').map(w => SHORT[w] || w).map(w => w[0]?.toUpperCase() + w.slice(1)).join(' ');
const title = slug => name(slug.replace(/-*(%28|\()?-?(ft|feat|featuring)-.*$/i, ''));

const songs = new Map();
for (const { hooktheory: about, alignment, annotations } of Object.values(JSON.parse(gunzipSync(fs.readFileSync(hook))))) {
    if (!annotations?.melody || annotations.melody.length < 8) continue;
    const when = alignment?.user, beat = when ? (when.times.at(-1) - when.times[0]) / (when.beats.at(-1) - when.beats[0]) : 0.5;
    const key = `${about.artist}|${about.song}`, song = songs.get(key) || { title: title(about.song), artist: name(about.artist), parts: [] };
    song.parts.push({ at: when?.times[0] ?? 1e6, notes: annotations.melody.map(n => [n.onset * beat, (n.offset - n.onset) * beat, 60 + n.octave * 12 + n.pitch_class]) });
    songs.set(key, song);
}
const list = [...songs.values()].map(({ parts, ...song }) => {
    const notes = [];
    for (const part of parts.sort((a, b) => a.at - b.at)) {
        const last = notes.at(-1), from = last ? last[0] + last[1] + REST : 0, first = part.notes[0][0];
        for (const [t, d, p] of part.notes) notes.push([t - first + from, d, p]);
    }
    return { ...song, notes };
});

if (bimmuda) {
    const rows = fs.readFileSync(`${bimmuda}/meta.csv`, 'utf8').trim().split(/\r?\n/).map(l => [...l.matchAll(/("([^"]|"")*"|[^,]*)(,|$)/g)].map(m => m[1].replace(/^"|"$/g, '').replace(/""/g, '"')));
    const col = want => rows[0].findIndex(h => h.toLowerCase().trim() === want), at = { title: col('title'), artist: col('artist'), year: col('year'), place: col('position') };
    for (const r of rows.slice(1)) {
        const path = `${bimmuda}/${r[at.year]}_0${r[at.place]}_full.mid`;
        if (!fs.existsSync(path)) continue;
        const notes = parseMidi(fs.readFileSync(path)).flatMap(t => t.notes).sort((a, b) => a.t - b.t || b.p - a.p).map(n => [n.t, n.d, n.p]);
        list.push({ title: r[at.title], artist: r[at.artist], notes });
    }
}

const extra = list.filter(s => trim(s.notes).length >= 12);
const bytes = Buffer.concat([gunzipSync(fs.readFileSync(file('melodies.bin.gz'))), pack(extra)]), names = [...JSON.parse(fs.readFileSync(file('melodies.json'))), ...extra.map(s => [s.title, s.artist])];
fs.writeFileSync(file('melodies.bin.gz'), gzipSync(bytes, { level: 9 }));
fs.writeFileSync(file('melodies.json'), JSON.stringify(names));
console.log(`added ${extra.length}, now ${names.length} melodies`);
