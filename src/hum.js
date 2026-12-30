// The "Sing or hum it" card. It records the microphone for the tune, and at the same
// time asks the browser to turn any singing into words. Words are the better clue, so
// the page tries those first.

const MOST = 20; // seconds

// When a song isn't in the list, the best two guesses score about the same. When it
// is, the first is clearly ahead. Measured with tools/measure-sure.mjs.
export const isSure = found => found.length > 1 && found[0].cost < 1.2 && found[0].cost < found[1].cost * 0.9;

// Turns singing into words. English ears hear "tum hi ho" as "he's so good", so where
// the browser can share the microphone (Chrome), one listens in English and one in Hindi.
const Recognition = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
export const hearsBoth = Boolean(Recognition && globalThis.navigator?.userAgentData?.brands?.some(b => b.brand === 'Chromium' && b.version >= 135));

function listener() {
    if (!Recognition) return null;
    const ear = new Recognition();
    ear.interimResults = true;
    ear.continuous = true;
    let heard = '', ended = null, track = null;
    ear.onresult = e => { heard = Array.from(e.results).map(r => r[0].transcript).join(' ').replace(/\s+/g, ' ').trim(); };
    ear.onend = () => ended?.();
    ear.onerror = () => {};
    return {
        get heard() { return heard; },
        start(lang, stream) {
            heard = '';
            ear.lang = lang;
            track = stream?.getAudioTracks()[0].clone();
            try { track ? ear.start(track) : ear.start(); } catch { /* already running */ }
        },
        // The last words arrive a moment after stopping.
        stop: () => new Promise(done => {
            ended = () => { ended = null; track?.stop(); done(heard); };
            setTimeout(() => ended?.(), 1500);
            try { ear.stop(); } catch { ended(); }
        }),
    };
}

export function setupHumming({ start, stop, status, text, language, onHeard }) {
    const say = (message, on = false) => { text.textContent = message; status.classList.toggle('is-listening', on); };
    if (!navigator.mediaDevices?.getUserMedia || !window.AudioContext || !window.DecompressionStream) {
        start.disabled = true;
        say('This browser can’t listen to humming. Try a newer Chrome or Safari.');
        return;
    }
    let worker = null, session = null;
    const ears = (hearsBoth ? [listener(), listener()] : [listener()]).filter(Boolean);
    language.hidden = hearsBoth || !ears.length;
    // The closest tunes, or null when there's too little to go on.
    const matchTune = (samples, rate) => new Promise((done, fail) => {
        worker.onmessage = ({ data }) => data.failed ? fail(new Error('Couldn’t load the melodies. Check your connection and try again.')) : done(data.notes < 7 ? null : data.found);
        worker.onerror = () => { worker = null; fail(new Error('Couldn’t start the search. Reload the page and try again.')); };
        worker.postMessage({ samples, rate }, [samples.buffer]);
    });

    const finish = async () => {
        if (!session) return;
        const { context, stream, chunks, timer } = session;
        session = null;
        clearInterval(timer);
        const heard = Promise.all(ears.map(ear => ear.stop()));
        stream.getTracks().forEach(t => t.stop());
        const rate = context.sampleRate;
        context.close();
        stop.disabled = true;
        const samples = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
        let at = 0;
        for (const c of chunks) { samples.set(c, at); at += c.length; }
        say('looking for it…');
        const tune = matchTune(samples, rate).catch(error => error), words = [...new Set(await heard)].filter(Boolean);
        const message = await onHeard(words, tune);
        start.disabled = false;
        say(message);
    };

    start.addEventListener('click', async () => {
        start.disabled = true;
        if (!worker) { worker = new Worker(new URL('./hum-worker.js', import.meta.url), { type: 'module' }); worker.postMessage({}); }
        let stream;
        try {
            // Phone-call processing treats a steady hum as noise and removes it, so turn it off.
            stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
        } catch {
            start.disabled = false;
            return say('Microphone is blocked. Allow it from the icon in the address bar, then try again.');
        }
        const chunks = [];
        let context;
        try {
            context = new AudioContext();
            await context.audioWorklet.addModule(new URL('./recorder.js', import.meta.url));
        } catch {
            stream.getTracks().forEach(t => t.stop());
            context?.close();
            start.disabled = false;
            return say('Couldn’t start the recorder. Reload the page and try again.');
        }
        const recorder = new AudioWorkletNode(context, 'recorder');
        recorder.port.onmessage = e => chunks.push(e.data);
        context.createMediaStreamSource(stream).connect(recorder);
        await context.resume();
        if (hearsBoth) ['en-US', 'hi-IN'].forEach((lang, i) => ears[i].start(lang, stream));
        else ears[0]?.start(language.value);
        const began = Date.now();
        const timer = setInterval(() => {
            const s = Math.floor((Date.now() - began) / 1000);
            const words = ears.map(ear => ear.heard.split(' ').slice(-6).join(' ')).filter(Boolean).join('” or “');
            say(words ? `hearing “${words}”` : s < 8 ? `listening… ${s}s, keep going` : `listening… ${s}s, stop whenever you like`, true);
            if (s >= MOST) finish();
        }, 250);
        session = { context, stream, chunks, timer };
        stop.disabled = false;
        say('listening… 0s, keep going', true);
    });
    stop.addEventListener('click', finish);
}
