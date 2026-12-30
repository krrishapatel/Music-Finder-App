// Turns a recording into notes: [start in seconds, length, pitch in semitones].

export const RATE = 8000;
const HOP = 80, WINDOW = 320, LOW = 60, HIGH = 900; // one reading every 10 ms

// Average neighbouring samples down to 8 kHz. Humming sits far below that.
export function resample(samples, from) {
    const step = from / RATE, out = new Float32Array(Math.floor(samples.length / step));
    for (let i = 0; i < out.length; i++) {
        const a = Math.floor(i * step), b = Math.max(a + 1, Math.floor((i + 1) * step));
        let sum = 0;
        for (let j = a; j < b; j++) sum += samples[j];
        out[i] = sum / (b - a);
    }
    return out;
}

// The YIN method: a hum repeats itself, so find the shortest delay at which the
// sound lines up with itself. Returns pitch (0 when there is none) and loudness.
export function track(x) {
    const most = Math.ceil(RATE / LOW), least = Math.floor(RATE / HIGH);
    const frames = Math.max(0, Math.floor((x.length - WINDOW - most) / HOP));
    const pitch = new Float32Array(frames), loud = new Float32Array(frames), d = new Float32Array(most + 1);
    for (let f = 0; f < frames; f++) {
        const at = f * HOP;
        let energy = 0;
        for (let i = 0; i < WINDOW; i++) energy += x[at + i] ** 2;
        loud[f] = Math.sqrt(energy / WINDOW);
        if (loud[f] < 1e-4) continue;
        let running = 0;
        d[0] = 1;
        for (let lag = 1; lag <= most; lag++) {
            let sum = 0;
            for (let i = 0; i < WINDOW; i++) { const e = x[at + i] - x[at + i + lag]; sum += e * e; }
            running += sum;
            d[lag] = running ? (sum * lag) / running : 1;
        }
        let best = 0;
        for (let lag = least; lag < most; lag++) {
            if (d[lag] < 0.2 && d[lag] <= d[lag + 1]) { best = lag; break; }
        }
        if (!best) continue;
        const a = d[best - 1], b = d[best], c = d[best + 1], bend = a - 2 * b + c;
        pitch[f] = 69 + 12 * Math.log2(RATE / (best + (bend > 0 ? (a - c) / (2 * bend) : 0)) / 440);
    }
    return { pitch, loud };
}

const median = list => [...list].sort((a, b) => a - b)[list.length >> 1];

// Split the pitch line into notes wherever it settles somewhere new, or the sound stops or dips.
export function notes({ pitch, loud }) {
    const peak = [...loud].sort((a, b) => a - b)[Math.floor(loud.length * 0.9)] || 0;
    const smooth = pitch.map((p, i) => {
        if (!p || loud[i] < peak * 0.08) return 0;
        const near = [];
        for (let k = Math.max(0, i - 3); k <= Math.min(pitch.length - 1, i + 3); k++) if (pitch[k]) near.push(pitch[k]);
        return near.length >= 3 ? median(near) : 0;
    });
    const out = [];
    let run = [], start = 0, away = 0, high = 0;
    const close = end => {
        if (run.length >= 6) out.push([start / 100, (end - start) / 100, median(run)]);
        run = []; away = 0; high = 0;
    };
    for (let i = 0; i < smooth.length; i++) {
        const p = smooth[i];
        if (!p) { if (run.length) close(i); continue; }
        if (!run.length) start = i;
        else {
            if (Math.abs(p - median(run.slice(-25))) > 0.7) away++; else away = 0;
            const dip = loud[i] < high * 0.45 && loud[Math.min(loud.length - 1, i + 6)] > loud[i] * 1.5;
            if (away >= 4) { const from = i - away + 1; run.length = Math.max(0, run.length - away + 1); close(from); start = from; }
            else if (dip && run.length > 8) { close(i); start = i; }
        }
        high = Math.max(high * 0.995, loud[i]);
        run.push(p);
    }
    close(smooth.length);
    return out;
}

export const hear = (samples, rate) => notes(track(resample(samples, rate)));
