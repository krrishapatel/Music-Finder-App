// How often is a hum recognised? Hums are made up: audio with an off key, a wrong
// speed, sliding and wobbly pitch, missed notes and room noise.
//   node tools/measure-hum.mjs path/to/clean_midi same|other [hums] [seconds] [seed]
// same: hum the tune stored for the song.
// other: hum someone else's version, from a MIDI file whose melody really differs, with only
// the first version searchable.
import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { collect, different, same } from './build-melodies.mjs';
import { hear } from '../src/pitch.js';
import { find, unpack } from '../src/melody.js';
import { hum, random } from './hums.mjs';

const [root, kind = 'same', count = 40, seconds = 10, seed = 1] = process.argv.slice(2);
const rnd = random(Number(seed) * 7919);

const names = JSON.parse(fs.readFileSync(new URL('../data/melodies.json', import.meta.url)));
const all = unpack(gunzipSync(fs.readFileSync(new URL('../data/melodies.bin.gz', import.meta.url))), names), once = new Set();
const songs = kind === 'same' ? all : all.filter(s => { const k = same(s.artist, s.title); return !once.has(k) && once.add(k); });
const known = new Set(names.map(n => n.join('|')));
const pairs = [...collect(root, (a, f) => /\.\d+\.mid$/.test(f) || fs.existsSync(`${root}/${a}/${f.replace('.mid', '.1.mid')}`)).values()].map(v => (kind === 'same' ? v : different(v))).filter(v => v.length > 1 && v[0].named && v[1].named && known.has(`${v[0].title}|${v[0].artist}`));
let first = 0, five = 0, ms = 0;
const cost = { right: [], wrong: [] };
for (let q = 0; q < count; q++) {
    const pair = pairs[Math.floor(rnd() * pairs.length)], n = pair[kind === 'same' ? 0 : 1].notes, at = Math.floor(rnd() * n.length * 0.7);
    const part = n.slice(at).filter(x => x[0] < n[at][0] + Number(seconds));
    if (part.length < 8) { q--; continue; }
    const t = performance.now(), heard = hear(hum(part, rnd), 16000), got = find(songs, heard);
    ms += performance.now() - t;
    const simple = x => x.toLowerCase().replace(/[^a-z0-9]/g, ''), place = got.findIndex(g => simple(g.title) === simple(pair[0].title));
    if (place === 0) first++; if (place >= 0) five++;
    (place === 0 ? cost.right : cost.wrong).push(+got[0]?.cost.toFixed(2));
    if (process.env.SHOW) console.log(place, pair[0].title, `hummed ${part.length} heard ${heard.length}`, got[0]?.title, got[0]?.cost.toFixed(2));
}
console.log(`${kind}: ${count} hums of ${seconds}s, ${songs.length} melodies (${pairs.length} to pick from): first ${first}, top five ${five}, ${Math.round(ms / count)} ms each`);
const mid = a => a.sort((x, y) => x - y)[a.length >> 1];
console.log('typical cost right', mid(cost.right), 'wrong', mid(cost.wrong));
