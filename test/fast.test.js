import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fastFind, find, unpack } from '../src/melody.js';

const wasm = readFileSync(new URL('../src/search.wasm', import.meta.url));
let seed = 9;
const rnd = n => (seed = (seed * 16807) % 2147483647) % n;

// Made-up songs, including empty and very short ones.
const bytes = [], names = [];
for (let s = 0; s < 400; s++) {
    const n = s < 4 ? s : 5 + rnd(300);
    names.push([`Song ${s}`, `Singer ${s % 7}`]);
    bytes.push(n & 255, n >> 8);
    for (let i = 0; i < n; i++) bytes.push(48 + rnd(25), 30 + rnd(70));
}
const file = Uint8Array.from(bytes), songs = unpack(file, names), fast = await fastFind(wasm, file, names);
const hum = n => { let at = 0; return Array.from({ length: n }, () => { const gap = 0.1 + rnd(90) / 100, note = [at, gap * 0.9, 50 + rnd(20) + rnd(10) / 20]; at += gap; return note; }); };

test('the fast search finds the same songs in the same order as the plain one', () => {
    for (const n of [7, 8, 9, 12, 19, 30, 60]) {
        const notes = hum(n), a = find(songs, notes, 20), b = fast(notes, 20);
        assert.deepEqual(b.map(s => [s.title, s.artist]), a.map(s => [s.title, s.artist]));
        b.forEach((s, i) => assert.ok(Math.abs(s.cost - a[i].cost) < 1e-5));
    }
});

test('a second search is not affected by the first', () => {
    const notes = hum(15), first = fast(notes);
    fast(hum(40));
    assert.deepEqual(fast(notes), first);
});
