// Makes data/melodies.bin.gz and data/melodies.json from the Clean MIDI subset of
// the Lakh MIDI Dataset (Colin Raffel, CC-BY 4.0, https://colinraffel.com/projects/lmd/).
//   node tools/build-melodies.mjs path/to/clean_midi
import fs from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { parseMidi } from './midi.mjs';
import { pick } from './pick.mjs';
import { gapCode } from '../src/melody.js';

const MOST = 700; // notes kept per song
export const same = (artist, title) => `${artist.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w && w !== 'the').sort().join(' ')}|${title.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')}`;

// Choruses repeat. Keep the first time through each passage.
export function trim(notes) {
    const seen = new Set(), keep = new Array(notes.length).fill(true), W = 12;
    const key = i => { let k = ''; for (let j = i; j < i + W; j++) k += notes[j + 1][2] - notes[j][2] + ','; return k; };
    const fresh = new Array(notes.length).fill(false);
    for (let i = 0; i + W < notes.length; i++) { const k = key(i); if (!seen.has(k)) { seen.add(k); for (let j = i; j <= i + W; j++) fresh[j] = true; } }
    return notes.filter((_, i) => keep[i] && fresh[i]).slice(0, MOST);
}

export function collect(root, accept = () => true) {
    const songs = new Map();
    for (const artist of fs.readdirSync(root).sort()) {
        const dir = path.join(root, artist);
        if (!fs.statSync(dir).isDirectory()) continue;
        for (const file of fs.readdirSync(dir).sort()) {
            if (!file.endsWith('.mid') || !accept(artist, file)) continue;
            const title = file.replace(/(\.\d+)?\.mid$/, '').replace(/_/g, ' ').trim();
            let best;
            try { best = pick(parseMidi(fs.readFileSync(path.join(dir, file)))); } catch { continue; }
            if (!best || best.s < 4.2) continue;
            const key = same(artist, title);
            if (!songs.has(key)) songs.set(key, []);
            songs.get(key).push({ title, artist, score: best.s, named: best.named, notes: best.notes.map(n => [n.t, n.d, n.p]) });
        }
    }
    for (const v of songs.values()) v.sort((a, b) => b.score - a.score);
    return songs;
}

// Keep versions that really differ. Many files are copies of each other.
const steps = notes => { const s = new Set(); for (let i = 5; i < notes.length; i++) { let k = ''; for (let j = i - 4; j <= i; j++) k += notes[j][2] - notes[j - 1][2] + ','; s.add(k); } return s; };
export function different(versions) {
    const kept = [];
    for (const v of versions) {
        const mine = steps(v.notes);
        if (kept.every(k => { let both = 0; for (const x of mine) if (k.steps.has(x)) both++; return both < 0.7 * Math.min(mine.size, k.steps.size); })) kept.push({ ...v, steps: mine });
    }
    return kept;
}

export function pack(list) {
    const bytes = [];
    for (const { notes } of list) {
        const kept = trim(notes);
        bytes.push(kept.length & 255, kept.length >> 8);
        kept.forEach((n, i) => bytes.push(n[2], i + 1 < kept.length ? gapCode(kept[i + 1][0] - n[0]) : 0));
    }
    return Uint8Array.from(bytes);
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
    const list = [...collect(process.argv[2]).values()].flatMap(v => different(v).slice(0, 2)).filter(s => trim(s.notes).length >= 25);
    const out = new URL('../data/', import.meta.url);
    fs.writeFileSync(new URL('melodies.bin.gz', out), gzipSync(pack(list), { level: 9 }));
    fs.writeFileSync(new URL('melodies.json', out), JSON.stringify(list.map(s => [s.title, s.artist])));
    console.log(`${new Set(list.map(s => same(s.artist, s.title))).size} songs, ${list.length} melodies`);
}
