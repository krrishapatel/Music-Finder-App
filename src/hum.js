// The "Hum it" card: records the microphone, then asks the worker for the closest tunes.

const MOST = 20; // seconds

export function setupHumming({ start, stop, status, text, onFound }) {
    const say = (message, on = false) => { text.textContent = message; status.classList.toggle('is-listening', on); };
    if (!navigator.mediaDevices?.getUserMedia || !window.AudioContext || !window.DecompressionStream) {
        start.disabled = true;
        say('This browser can’t listen to humming. Try a newer Chrome or Safari.');
        return;
    }
    let worker = null, session = null;
    const search = (samples, rate) => {
        worker.onmessage = ({ data }) => {
            start.disabled = false;
            if (data.failed) return say('Couldn’t load the melodies. Check your connection and try again.');
            if (data.notes < 7) return say('That was too short or too quiet. Hum about 10 seconds, with “da da da” for each note.');
            say('Not it? Hum a different part, or go a bit slower.');
            onFound(data.found);
        };
        worker.onerror = () => { worker = null; start.disabled = false; say('Couldn’t start the search. Reload the page and try again.'); };
        worker.postMessage({ samples, rate }, [samples.buffer]);
    };

    const finish = () => {
        if (!session) return;
        const { context, stream, chunks, timer } = session;
        session = null;
        clearInterval(timer);
        stream.getTracks().forEach(t => t.stop());
        const rate = context.sampleRate;
        context.close();
        stop.disabled = true;
        const samples = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
        let at = 0;
        for (const c of chunks) { samples.set(c, at); at += c.length; }
        say('comparing it with about 8,000 songs…');
        search(samples, rate);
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
        const began = Date.now();
        const timer = setInterval(() => {
            const s = Math.floor((Date.now() - began) / 1000);
            say(s < 8 ? `listening… ${s}s, keep going` : `listening… ${s}s, stop whenever you like`, true);
            if (s >= MOST) finish();
        }, 250);
        session = { context, stream, chunks, timer };
        stop.disabled = false;
        say('listening… 0s, keep going', true);
    });
    stop.addEventListener('click', finish);
}
