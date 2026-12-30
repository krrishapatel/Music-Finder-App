// Makes a pretend hum: audio with an off key, a wrong speed, sliding and wobbly
// pitch, missed notes and room noise.
export const random = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

export function hum(notes, rnd, rate = 16000) {
    const bell = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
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
