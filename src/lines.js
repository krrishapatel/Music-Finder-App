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

// The file: for each song a 2-byte count, then its codes, 2 bytes each.
export function unpackCodes(bytes, names) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let at = 0;
    return names.map(([title, artist, album, year]) => {
        const n = view.getUint16(at, true), set = new Set();
        for (let i = 0; i < n; i++) set.add(view.getUint16(at + 2 + i * 2, true));
        at += 2 + n * 2;
        return { title, artist, album, year, codes: set };
    });
}

// Songs that share the most word pairs with the line. A pair found in many songs
// ("tere bina") says less than a rare one. `share` is how much of the line was found.
export function findLine(songs, line, hindi = false, most = 6) {
    const want = [...new Set(codes(line, hindi))];
    if (want.length < 2) return [];
    const weight = want.map(c => Math.log((songs.length + 1) / (1 + songs.reduce((n, s) => n + s.codes.has(c), 0))) + 0.1), all = weight.reduce((a, b) => a + b, 0);
    return songs
        .map(s => ({ title: s.title, artist: s.artist, album: s.album || '', year: s.year || '', genre: hindi ? 'Bollywood' : '', preview: null, share: want.reduce((n, c, i) => n + (s.codes.has(c) ? weight[i] : 0), 0) / all, hits: want.filter(c => s.codes.has(c)).length }))
        .filter(s => s.hits >= 2 && s.share > 0.25)
        .sort((a, b) => b.share - a.share)
        .slice(0, most);
}

const index = {};
async function load(name) {
    index[name] ??= (async () => {
        const get = async file => { const r = await fetch(new URL(`../data/${file}`, import.meta.url)); if (!r.ok) throw new Error(file); return r; };
        const [bin, names] = await Promise.all([get(`${name}.bin`).then(r => r.arrayBuffer()), get(`${name}.json`).then(r => r.json())]);
        return unpackCodes(new Uint8Array(bin), names);
    })();
    try { return await index[name]; } catch { index[name] = undefined; return []; }
}

export async function nearLines(line) {
    const hindi = isHindi(line), first = findLine(await load(hindi ? 'hindi' : 'english'), line, hindi);
    // "Mere sohneya" has none of the usual Hindi words, so an unknown line gets a second look.
    if (hindi || first[0]?.share > 0.6) return first;
    const second = findLine(await load('hindi'), line, true);
    return (second[0]?.share ?? 0) > (first[0]?.share ?? 0) + 0.1 ? second : first;
}

// Most of the line is there, and no other song comes close.
export const isClear = near => near.length > 0 && near[0].hits >= 3 && near[0].share > 0.6 && near[0].share - (near[1]?.share ?? 0) > 0.2;
