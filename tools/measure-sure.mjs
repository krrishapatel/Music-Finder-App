// How often is the first guess right, and does the page know when to say "not sure"?
// Hums one part from each of many different songs. Each hum is also scored as if its
// song weren't in the list, which is what happens with a song we don't have.
//   node tools/measure-sure.mjs [songs] [part] [parts]
import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { hear } from '../src/pitch.js';
import { find, unpack } from '../src/melody.js';
import { isSure } from '../src/hum.js';
import { hum, random } from './hums.mjs';

const [total = 200, part = 0, parts = 1] = process.argv.slice(2).map(Number);
const read = name => fs.readFileSync(new URL(`../data/${name}`, import.meta.url));
const all = unpack(gunzipSync(read('melodies.bin.gz')), JSON.parse(read('melodies.json')));
const key = title => title.toLowerCase().replace(/[^a-z0-9]/g, ''), once = new Set(), order = random(99), rnd = random((part + 1) * 7919);
const songs = all.filter(s => s.pitch.length > 30 && !once.has(key(s.title)) && once.add(key(s.title)))
    .map(s => [order(), s]).sort((a, b) => a[0] - b[0]).map(x => x[1]).slice(0, total).filter((_, i) => i % parts === part);
const n = { hums: 0, first: 0, five: 0, sureRight: 0, sureWrong: 0, sureMissing: 0 };
for (const song of songs) {
    let t = 0, notes = [];
    const tune = Array.from(song.pitch, (p, i) => { const gap = Math.min(2, 2 ** (song.gap[i] - 4)), note = [t, gap * 0.9, p]; t += gap; return note; });
    for (let tries = 0; tries < 20 && notes.length < 8; tries++) { const at = Math.floor(rnd() * tune.length * 0.7); notes = tune.slice(at).filter(x => x[0] < tune[at][0] + 10); }
    if (notes.length < 8) continue;
    const found = find(all, hear(hum(notes, rnd), 16000), 12), place = found.findIndex(f => key(f.title) === key(song.title));
    n.hums++;
    if (place === 0) n.first++;
    if (place >= 0 && place < 5) n.five++;
    if (isSure(found)) n[place === 0 ? 'sureRight' : 'sureWrong']++;
    if (isSure(found.filter(f => key(f.title) !== key(song.title)))) n.sureMissing++;
}
console.log(JSON.stringify(n));
