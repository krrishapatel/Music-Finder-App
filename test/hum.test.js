import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { hear, RATE } from '../src/pitch.js';
import { find, unpack } from '../src/melody.js';

const read = name => fs.readFileSync(new URL(`../data/${name}`, import.meta.url));
const songs = unpack(gunzipSync(read('melodies.bin.gz')), JSON.parse(read('melodies.json')));

// [start, length, pitch] → sound, with a short gap after each note.
function sing(notes, rate = RATE) {
    const last = notes[notes.length - 1], x = new Float32Array(Math.ceil((last[0] + last[1] + 0.3) * rate));
    for (const [t, d, p] of notes) {
        const n = Math.floor((d - 0.04) * rate), step = 2 * Math.PI * 440 * 2 ** ((p - 69) / 12) / rate;
        for (let i = 0; i < n; i++) x[Math.floor(t * rate) + i] = 0.3 * Math.min(1, i / 80, (n - i) / 80) * (Math.sin(step * i) + 0.4 * Math.sin(2 * step * i));
    }
    return x;
}
// Notes of a stored song, from one note to another.
function part(song, from, to) {
    const out = [];
    let t = 0;
    for (let i = from; i < to; i++) { const gap = 2 ** (song.gap[i] - 4); out.push([t, Math.min(gap, 1), song.pitch[i]]); t += gap; }
    return out;
}

test('hear picks out notes and their pitch at any sample rate', () => {
    const scale = [48, 50, 52, 53, 55, 55, 57].map((p, i) => [i * 0.4, 0.4, p]);
    for (const rate of [8000, 44100, 48000]) {
        const heard = hear(sing(scale, rate), rate);
        assert.deepEqual(heard.map(n => Math.round(n[2])), [48, 50, 52, 53, 55, 55, 57]);
        heard.forEach((n, i) => assert.ok(Math.abs(n[0] - i * 0.4) < 0.08));
    }
});

test('silence and noise give no notes', () => {
    assert.equal(hear(new Float32Array(RATE * 2), RATE).length, 0);
    let s = 1;
    const noise = Float32Array.from({ length: RATE * 2 }, () => ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5) * 0.2);
    assert.ok(hear(noise, RATE).length < 3);
});

test('a tune is found in another key, at another speed', () => {
    const song = songs.find(s => s.title === 'Dancing Queen' && s.artist === 'ABBA');
    const notes = part(song, 20, 42).map(([t, d, p]) => [t * 1.2, d * 1.2, p - 5.4]);
    assert.equal(find(songs, notes)[0].title, 'Dancing Queen');
});

test('a missed note and an extra note do not hide the song', () => {
    const song = songs.find(s => s.title === 'Take On Me' && s.artist === 'a-ha');
    const notes = part(song, 30, 54);
    notes.splice(9, 1);
    notes.splice(15, 0, [notes[14][0] + 0.05, 0.1, notes[14][2] + 2]);
    assert.equal(find(songs, notes)[0].title, 'Take On Me');
});
