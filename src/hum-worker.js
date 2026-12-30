// Listens and searches off the main thread, so the page stays smooth.
import { hear } from './pitch.js';
import { fastFind, find, unpack } from './melody.js';

let search;
async function load() {
    const get = async name => { const r = await fetch(new URL(`../data/${name}`, import.meta.url)); if (!r.ok) throw new Error(name); return r; };
    const [bin, names] = await Promise.all([
        get('melodies.bin.gz').then(async r => {
            const raw = new Uint8Array(await r.arrayBuffer());
            // Some servers unzip it on the way.
            if (raw[0] !== 0x1f || raw[1] !== 0x8b) return raw;
            return new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
        }),
        get('melodies.json').then(r => r.json()),
    ]);
    try {
        return await fastFind(await (await get('../src/search.wasm')).arrayBuffer(), bin, names);
    } catch {
        // Older browsers can't run it, so they get the slower search.
        const songs = unpack(bin, names);
        return (notes, most) => find(songs, notes, most);
    }
}

onmessage = async ({ data }) => {
    try {
        search ??= load();
        const look = await search;
        if (!data.samples) return;
        const notes = hear(data.samples, data.rate);
        postMessage({ notes: notes.length, found: notes.length < 7 ? [] : look(notes, 6) });
    } catch {
        search = undefined;
        if (data.samples) postMessage({ failed: true });
    }
};
