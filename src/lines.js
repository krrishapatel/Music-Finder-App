// Finds well-known songs from a line without asking anyone. The page carries an
// index of its own: for each song, a 16-bit code for every pair of neighbouring
// words. The codes can recognise a line but hold no lyrics.
import { hindiWords, isHindi } from './hindi.js';
import { words } from './search.js';

export function codes(text, hindi = false) {
    const w = (hindi ? hindiWords : words)(text), out = [];
    for (let i = 1; i < w.length; i++) {
        let h = 2166136261;
        for (const c of `${w[i - 1]} ${w[i]}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
        out.push((h ^ (h >>> 16)) & 0xffff);
    }
    return out;
}

// A lookup table, like the index of a book: for each code, the songs that have it.
// `from[c]` to `from[c + 1]` is where code c's songs sit in `list`.
export function indexSongs(songs, sets) {
    const from = new Uint32Array(65537);
    let total = 0;
    for (const set of sets) { total += set.length; for (let i = 0; i < set.length; i++) from[set[i] + 1]++; }
    for (let c = 0; c < 65536; c++) from[c + 1] += from[c];
    const list = new Uint16Array(total), at = from.slice();
    sets.forEach((set, s) => { for (let i = 0; i < set.length; i++) list[at[set[i]]++] = s; });
    return { songs, from, list };
}

// The file: for each song a 2-byte count, then its codes, 2 bytes each, no repeats.
export function unpackCodes(bytes, names) {
    const all = new Uint16Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)), sets = [];
    let at = 0;
    const songs = names.map(([title, artist, album, year, fame = 0]) => {
        const n = all[at++];
        sets.push(all.subarray(at, at += n));
        return { title, artist, album, year, fame };
    });
    return indexSongs(songs, sets);
}

// Songs that share the most word pairs with the line. A pair found in many songs
// ("tere bina") says less than a rare one. `share` is how much of the line was found.
// Fame, from 0 to 1, settles lines that many songs share, like "tere bina kya".
const TITLE = 0.25, FAME = 0.15;
export function findLine({ songs, from, list }, line, hindi = false, most = 6) {
    const want = [...new Set(codes(line, hindi))];
    if (!want.length) return [];
    const weight = want.map(c => Math.log((songs.length + 1) / (1 + from[c + 1] - from[c])) + 0.1), all = weight.reduce((a, b) => a + b, 0);
    // Most people remember the title, so a line that has the whole title in it points to that song.
    // It counts for less when the title is a small part of the line and its words are in many songs.
    const rare = c => { const i = want.indexOf(c); return i < 0 ? 0 : weight[i]; }, rarest = Math.log(songs.length + 1);
    const said = ` ${(hindi ? hindiWords : words)(line).join(' ')} `;
    const shares = new Float64Array(songs.length), counts = new Uint16Array(songs.length), seen = [];
    want.forEach((c, i) => {
        for (let k = from[c]; k < from[c + 1]; k++) { const s = list[k]; if (!counts[s]++) seen.push(s); shares[s] += weight[i] / all; }
    });
    return seen.sort((a, b) => a - b)
        .map(n => {
            const s = songs[n], share = Math.round(shares[n] * 1000) / 1000, hits = counts[n];
            if (share <= 0.25) return null;
            s.name ??= (hindi ? hindiWords : words)(s.title.replace(/[([].*/, ''));
            const named = s.name.length > 1 && said.includes(` ${s.name.join(' ')} `);
            const own = named ? [...new Set(codes(s.title.replace(/[([].*/, ''), hindi))] : [];
            const telling = named ? Math.max(own.length / want.length, Math.min(1, 1.4 * Math.max(...own.map(rare)) / rarest)) ** 2 : 0;
            return { title: s.title, artist: s.artist, album: s.album || '', year: s.year || '', genre: hindi ? 'Bollywood' : '', preview: null, share, hits, named, score: share + TITLE * telling + FAME * (s.fame || 0) };
        })
        .filter(s => s && (s.hits >= 2 || s.named))
        .sort((a, b) => b.score - a.score)
        .slice(0, most);
}

const index = {};
async function load(name) {
    index[name] ??= (async () => {
        const get = async file => { const r = await fetch(new URL(`../data/${file}`, import.meta.url)); if (!r.ok) throw new Error(file); return r; };
        const [bin, names] = await Promise.all([get(`${name}.bin`).then(r => r.arrayBuffer()), get(`${name}.json`).then(r => r.json())]);
        return unpackCodes(new Uint8Array(bin), names);
    })();
    try { return await index[name]; } catch { index[name] = undefined; return indexSongs([], []); }
}

export async function nearLines(line) {
    const hindi = isHindi(line), first = findLine(await load(hindi ? 'hindi' : 'english'), line, hindi);
    // "Mere sohneya" has none of the usual Hindi words, so an unknown line gets a second look.
    if (hindi || first[0]?.share > 0.6) return first;
    const second = findLine(await load('hindi'), line, true);
    return (second[0]?.share ?? 0) > (first[0]?.share ?? 0) + 0.1 ? second : first;
}

// Most of the line is there and no other song comes close, or a long, partly misheard
// stretch still points at one song, or the title itself was sung.
export function isClear([best, next]) {
    if (!best) return false;
    const second = next?.score ?? 0;
    return (best.hits >= 3 && best.share > 0.6 && best.score - second > 0.2) || (best.hits >= 6 && best.share > 0.3 && second < best.score * 0.6) || (best.named && best.share > 0.8 && best.score - second > 0.1);
}
