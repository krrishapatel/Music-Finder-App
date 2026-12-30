// Builds data/hindi.* or data/english.* from a file with one JSON object a line:
//   { "t": title, "f": film, "a": artist, "y": year, "v": [{ "n": title, "a": artist, "al": album, "l": words }] }
// Film is for Hindi songs. Artist and year are for English ones, where they're known up front.
// Two versions with mostly the same words are one song; different words under the
// same title are different songs. Only word-pair codes are kept.
//   node tools/build-lines.mjs hindi|english songs.jsonl [views.json]
// views.json, optional: { title: yearly views of the song's Wikipedia page }, for ranking ties.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { codes } from '../src/lines.js';

const EXTRA = /lo-?fi|slowed|reverb|remix|cover|unplugged|reprise|karaoke|mashup|\bdj\b|version|8d|acoustic|live/i;
export function group(rows, hindi) {
    const songs = [];
    for (const { t, f, a, y, v } of rows) {
        const mine = [];
        for (const x of v) {
            const set = new Set(codes(x.l, hindi));
            if (set.size < 15 || set.size > 900) continue;
            const twin = mine.find(s => { let n = 0; for (const c of set) if (s.first.has(c)) n++; return n / Math.min(set.size, s.first.size) > 0.2; });
            if (twin) { twin.versions.push(x); twin.sets.push(set); } else mine.push({ title: t, film: f, artist: a, year: y, first: set, sets: [set], versions: [x] });
        }
        // For a known artist, the version most people wrote down is the song.
        songs.push(...(a ? mine.sort((p, q) => q.versions.length - p.versions.length).slice(0, 1) : mine));
    }
    for (const s of songs) {
        if (s.artist) continue;
        const plain = s.versions.filter(x => !EXTRA.test(`${x.n} ${x.al}`)), from = plain.length ? plain : s.versions, count = new Map();
        for (const x of from) { const a = x.a.split(/,|&| feat| ft\.?/)[0].trim(); count.set(a, (count.get(a) || 0) + 1); }
        const inFilm = s.film && from.find(x => x.al.toLowerCase().includes(s.film.toLowerCase()));
        s.artist = (inFilm || from.find(x => x.a.startsWith([...count].sort((a, b) => b[1] - a[1])[0][0]))).a.slice(0, 60);
        if (!inFilm) s.film = '';
    }
    // Best known first, so they win ties.
    return songs.sort((p, q) => q.versions.length - p.versions.length);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
    const rows = fs.readFileSync(process.argv[3], 'utf8').split('\n').filter(Boolean).map(JSON.parse), kind = process.argv[2], songs = group(rows, kind === 'hindi'), parts = [], known = new Set();
    const views = Object.fromEntries(Object.entries(process.argv[4] ? JSON.parse(fs.readFileSync(process.argv[4])) : {}).map(([t, n]) => [t.replace(/ \(.*/, '').toLowerCase(), n]));
    // The page is about the best known song with that title, which comes first.
    const fame = s => {
        const t = s.title.toLowerCase(), read = known.has(t) ? 0 : views[t] || 0;
        known.add(t);
        return +Math.min(1, Math.max(Math.log10(read + 1) / 5.5, Math.min(0.4, s.versions.length / 30))).toFixed(2);
    };
    for (const s of songs) {
        const all = [...new Set(s.sets.flatMap(x => [...x]))].slice(0, 1500), b = Buffer.alloc(2 + all.length * 2);
        b.writeUInt16LE(all.length); all.forEach((c, i) => b.writeUInt16LE(c, 2 + i * 2)); parts.push(b);
    }
    fs.writeFileSync(new URL(`../data/${kind}.bin`, import.meta.url), Buffer.concat(parts));
    fs.writeFileSync(new URL(`../data/${kind}.json`, import.meta.url), JSON.stringify(songs.map(s => s.year ? [s.title, s.artist, '', s.year] : [s.title, s.artist, s.film, '', fame(s)])));
    console.log(songs.length, 'songs from', rows.length, 'titles,', Buffer.concat(parts).length, 'bytes');
}
