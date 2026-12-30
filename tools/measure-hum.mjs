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

const [root, kind = 'same', count = 40, seconds = 10, seed = 1] = process.argv.slice(2);
let s = Number(seed) * 7919;
const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, bell = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());

export function hum(notes, rate = 16000) {
    const key = Math.floor(rnd() * 12) - 6 + rnd(), speed = 0.8 + rnd() * 0.45, tongue = rnd() < 0.6 ? 0.9 : 0.35;
    const t0 = notes[0][0], mean = notes.reduce((a, n) => a + n[2], 0) / notes.length, octave = Math.round((55 - mean) / 12) * 12;
    let drift = 0;
    const plan = notes.filter(() => rnd() > 0.03).map(n => { drift += bell() * 0.07; return { t: Math.max(0, (n[0] - t0) * speed + bell() * 0.035), d: n[1] * speed, p: n[2] + key + octave + drift + bell() * 0.25 }; }).sort((a, b) => a.t - b.t);
    const end = plan[plan.length - 1].t + 0.6, x = new Float32Array(Math.ceil((end + 0.4) * rate));
    let phase = 0, p = plan[0].p, k = 0, level = 0;
    for (let i = 0; i < x.length; i++) {
        const t = i / rate - 0.2;
        while (k + 1 < plan.length && plan[k + 1].t <= t) k++;
        const n = plan[k], since = t - n.t, until = (plan[k + 1]?.t ?? end) - t;
        p += (n.p - p) * (1 - Math.exp(-1 / (rate * 0.022)));
        const on = t >= 0 && since < Math.max(n.d, 0.12) + 0.15 && t < end;
        const want = on ? (until < 0.035 || since < 0.02 ? 1 - tongue : 1) : 0;
        level += (want - level) * (1 - Math.exp(-1 / (rate * 0.012)));
        phase += 2 * Math.PI * 440 * 2 ** ((p + 0.18 * Math.sin(2 * Math.PI * 5.2 * t) - 69) / 12) / rate;
        x[i] = 0.2 * level * (Math.sin(phase) + 0.5 * Math.sin(2 * phase) + 0.25 * Math.sin(3 * phase) + 0.1 * Math.sin(4 * phase)) + 0.012 * bell();
    }
    return x;
}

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
    const t = performance.now(), heard = hear(hum(part), 16000), got = find(songs, heard);
    ms += performance.now() - t;
    const simple = x => x.toLowerCase().replace(/[^a-z0-9]/g, ''), place = got.findIndex(g => simple(g.title) === simple(pair[0].title));
    if (place === 0) first++; if (place >= 0) five++;
    (place === 0 ? cost.right : cost.wrong).push(+got[0]?.cost.toFixed(2));
    if (process.env.SHOW) console.log(place, pair[0].title, `hummed ${part.length} heard ${heard.length}`, got[0]?.title, got[0]?.cost.toFixed(2));
}
console.log(`${kind}: ${count} hums of ${seconds}s, ${songs.length} melodies (${pairs.length} to pick from): first ${first}, top five ${five}, ${Math.round(ms / count)} ms each`);
const mid = a => a.sort((x, y) => x - y)[a.length >> 1];
console.log('typical cost right', mid(cost.right), 'wrong', mid(cost.wrong));
