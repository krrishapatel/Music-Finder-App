// Finds a hummed tune among thousands of melodies.
//
// Nobody hums in the right key or at the right speed, so notes are compared by
// how far the pitch moves and how the gaps between notes change, never by the
// notes themselves. The tune can start anywhere in the song, and a missed,
// extra or split note costs a little instead of ruining the match.

export const gapCode = seconds => Math.max(0, Math.min(127, Math.round((Math.log2(Math.max(0.0625, seconds)) + 4) * 20)));
const SKIP = 1.2, SPLIT = 0.35, WORST = 3, RHYTHM = 0.6;

// The file: for each song a 2-byte count, then two bytes a note (pitch, gap code).
export function unpack(bytes, names) {
    const songs = [];
    let at = 0;
    for (const [title, artist] of names) {
        const n = bytes[at] | (bytes[at + 1] << 8), pitch = new Float32Array(n), gap = new Float32Array(n);
        at += 2;
        for (let i = 0; i < n; i++) { pitch[i] = bytes[at++]; gap[i] = bytes[at++] / 20; }
        songs.push({ title, artist, pitch, gap });
    }
    return songs;
}

export function shape(notes) {
    const n = notes.length, pitch = new Float32Array(n), gap = new Float32Array(n);
    notes.forEach((note, i) => { pitch[i] = note[2]; gap[i] = i + 1 < n ? gapCode(notes[i + 1][0] - note[0]) / 20 : 0; });
    return { pitch, gap };
}

const LONG = 2048;
let now = new Float32Array(LONG), before = new Float32Array(LONG), next = new Float32Array(LONG);

// Average cost per hummed note at the best place in the song. 0 is perfect.
export function distance(hum, song, stop = Infinity) {
    const H = hum.pitch, HG = hum.gap, P = song.pitch, G = song.gap, Q = H.length, N = Math.min(P.length, LONG);
    now.fill(0, 0, N); before.fill(1e6, 0, N);
    for (let i = 1; i < Q; i++) {
        const move = H[i] - H[i - 1], two = i > 1 ? H[i] - H[i - 2] : 0, last = i === Q - 1, turn = HG[i] - HG[i - 1];
        const held = (Math.abs(move) < 0.6 ? SPLIT : SKIP) + Math.min(WORST, Math.abs(move)) * 0.5;
        let low = 1e6;
        for (let j = 0; j < N; j++) {
            let best = now[j] + held;
            if (j > 0) {
                const step = P[j] - P[j - 1];
                let miss = move - step; if (miss < 0) miss = -miss; if (miss > WORST) miss = WORST;
                let time = 0;
                if (!last) { time = turn - G[j] + G[j - 1]; if (time < 0) time = -time; if (time > 1.5) time = 1.5; }
                let cost = now[j - 1] + miss + RHYTHM * time;
                if (cost < best) best = cost;
                if (j > 1) {
                    miss = move - (P[j] - P[j - 2]); if (miss < 0) miss = -miss; if (miss > WORST) miss = WORST;
                    cost = now[j - 2] + miss + (P[j - 1] === P[j - 2] || step === 0 ? SPLIT : SKIP);
                    if (cost < best) best = cost;
                }
                if (i > 1) {
                    miss = two - step; if (miss < 0) miss = -miss; if (miss > WORST) miss = WORST;
                    cost = before[j - 1] + miss + SKIP;
                    if (cost < best) best = cost;
                }
            }
            next[j] = best;
            if (best < low) low = best;
        }
        const old = before; before = now; now = next; next = old;
        if (low > stop * (Q - 1)) return Infinity;
    }
    let best = 1e6;
    for (let j = 0; j < N; j++) if (now[j] < best) best = now[j];
    return best / (Q - 1);
}

// Second look: lay the whole pitch line over the song, at 17 speeds, starting from
// every note, in whichever key fits best. Slower, so only the shortlist gets it.
const FRAME = 0.1, FAR = 2.5, SPEEDS = Array.from({ length: 17 }, (_, i) => 0.7 * 1.045 ** i);

function pitchLine(notes) {
    const from = notes[0][0], last = notes[notes.length - 1], n = Math.min(200, Math.floor((last[0] + last[1] - from) / FRAME)), out = new Float32Array(n);
    for (let i = 0, k = 0; i < n; i++) { while (k + 1 < notes.length && notes[k + 1][0] - from <= i * FRAME) k++; out[i] = notes[k][2]; }
    return out;
}

function overlay(line, song) {
    const P = song.pitch, N = P.length, n = line.length, times = new Float32Array(N + 1), diff = new Float32Array(n);
    for (let i = 0; i < N; i++) times[i + 1] = times[i] + Math.min(2, 2 ** (song.gap[i] - 4));
    let best = FAR;
    for (let a = 0; a < N; a++) {
        for (const speed of SPEEDS) {
            if (times[a] + n * FRAME * speed * 0.8 > times[N]) break;
            let k = a, key = 0;
            for (let i = 0; i < n; i++) {
                const t = times[a] + i * FRAME * speed;
                while (k + 1 < N && times[k + 1] <= t) k++;
                diff[i] = line[i] - P[k]; key += diff[i] / n;
            }
            for (let round = 0; round < 2; round++) {
                let sum = 0, count = 0;
                for (let i = 0; i < n; i++) { const d = diff[i] - key; if (d < FAR && d > -FAR) { sum += d; count++; } }
                if (count) key += sum / count;
            }
            let cost = 0;
            for (let i = 0; i < n && cost < best * n; i++) cost += Math.min(FAR, Math.abs(diff[i] - key));
            if (cost < best * n) best = cost / n;
        }
    }
    return best;
}

const SHORTLIST = 100;

// The closest songs, best first. `cost` shows how close.
export function find(songs, notes, most = 5) {
    const hum = shape(notes);
    let top = [];
    for (const song of songs) {
        const stop = top.length < SHORTLIST ? Infinity : top[top.length - 1].cost;
        const cost = distance(hum, song, stop);
        if (cost >= stop) continue;
        let at = top.length;
        while (at > 0 && top[at - 1].cost > cost) at--;
        top.splice(at, 0, { song, cost });
        if (top.length > SHORTLIST) top.pop();
    }
    const line = pitchLine(notes);
    top = top.map(({ song, cost }) => ({ title: song.title, artist: song.artist, cost: cost + 0.5 * overlay(line, song) })).sort((a, b) => a.cost - b.cost);
    const seen = new Set();
    return top.filter(s => { const k = s.title.toLowerCase().replace(/[^a-z0-9]/g, ''); return !seen.has(k) && seen.add(k); }).slice(0, most);
}
