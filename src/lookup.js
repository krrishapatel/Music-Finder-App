// Finds a song from any line in it. Apple's free music search knows the words to
// millions of songs, but often puts a song with those words in its title first. So
// the top results are checked against their real lyrics (from LRCLIB) and the one
// that actually has the line moves up.

import { words } from './search.js';

const simple = text => words(text.replace(/[([].*/, '').replace(/ - .*/, '')).join(' ');
const lead = artist => artist.split(/, | & | feat| ft\./)[0];
export const songKey = song => `${simple(song.title)}|${simple(lead(song.artist))}`;

// How much of the line the lyrics hold, in order: 1 when it is there word for word.
export function lineScore(line, lyrics) {
    const q = Array.isArray(line) ? line : words(line), t = words(lyrics);
    if (!q.length || !t.length) return 0;
    let best = 0;
    let row = new Array(t.length + 1).fill(0);
    // Best-matching stretch, where a changed, missing or extra word costs half a word.
    for (let i = 1; i <= q.length; i++) {
        const now = [0];
        for (let j = 1; j <= t.length; j++) {
            now[j] = Math.max(0, row[j - 1] + (q[i - 1] === t[j - 1] ? 1 : -0.5), row[j] - 0.5, now[j - 1] - 0.5);
            if (now[j] > best) best = now[j];
        }
        row = now;
    }
    return best / q.length;
}

// Apple returns many copies of a hit (album, single, remaster). Keep the first and count the rest.
export function merge(results) {
    const songs = new Map();
    for (const song of results) {
        const key = songKey(song);
        if (songs.has(key)) songs.get(key).copies++;
        else songs.set(key, { ...song, copies: 1 });
    }
    return [...songs.values()];
}

// Lyrics decide. Between songs that both have the line, the one with more copies is usually the one you mean.
export function rank(line, songs, lyricsOf) {
    const q = words(line);
    return songs
        .map((song, i) => {
            const lyrics = lyricsOf(song), match = lyrics ? lineScore(q, lyrics) : null;
            // No lyrics found means "don't know", so it keeps close to Apple's order.
            return { ...song, match, score: (match ?? 0.62) * 3 + Math.min(song.copies, 5) * 0.12 - i * 0.06 - (isCover(song) ? 1 : 0) };
        })
        .sort((a, b) => b.score - a.score);
}

const getJSON = async (url, wait = 6000) => {
    const res = await fetch(url, { signal: AbortSignal.timeout(wait) });
    if (!res.ok) throw new Error(`${res.status}`);
    return res.json();
};

export async function apple(term, limit = 25) {
    const url = `https://itunes.apple.com/search?${new URLSearchParams({ media: 'music', entity: 'song', limit, term })}`;
    // Apple turns away quick bursts. A short wait is usually enough.
    const again = () => new Promise(go => setTimeout(go, 1200)).then(() => getJSON(url));
    const data = await getJSON(url).catch(again).catch(again);
    return data.results.map(r => ({
        title: r.trackName, artist: r.artistName, album: r.collectionName || '', year: (r.releaseDate || '').slice(0, 4), genre: r.primaryGenreName || '', preview: r.previewUrl || null,
    }));
}

// Run at most three lookups at a time, which is as fast as LRCLIB allows.
let running = 0;
const waiting = [];
async function turn(job) {
    if (running >= 3) await new Promise(go => waiting.push(go));
    running++;
    try { return await job(); } finally { running--; waiting.shift()?.(); }
}

const known = new Map();
async function fetchLyrics(song) {
    const key = songKey(song);
    if (!known.has(key)) {
        try {
            const found = await getJSON(`https://lrclib.net/api/search?${new URLSearchParams({ track_name: song.title.replace(/[([].*/, '').replace(/ - .*/, '').trim(), artist_name: lead(song.artist) })}`, 5000);
            known.set(key, found.find(f => f.plainLyrics)?.plainLyrics || '');
        } catch { return ''; }
    }
    return known.get(key);
}

// Covers have the right words but are rarely the song you're after.
const isCover = song => /glee cast|kidz bop|karaoke|tribute|cover|nightcore|lullab|made famous|in the style of|piano version|instrumental|remix|mashup/i.test(`${song.title} ${song.artist}`);

export const CHECK = 8;

const checkLyrics = songs => Promise.all(songs.map(song => turn(() => fetchLyrics(song))));
const search = (term, limit) => apple(term, limit).catch(() => []);

// Calls `show` with Apple's order right away, then returns a better order once the lyrics are checked.
export async function findByLine(line, show) {
    const lyricsOf = song => known.get(songKey(song)), w = line.trim().split(/\s+/);
    let songs = merge(await apple(line)).slice(0, CHECK);
    if (songs.length) show?.(songs);
    await checkLyrics(songs);
    let ranked = rank(line, songs, lyricsOf);

    // Nothing really has the line? One wrong word can throw the search off, so try each half.
    if ((ranked[0]?.match ?? 0) < 0.8 && w.length >= 5) {
        const half = Math.ceil(w.length / 2);
        const more = await Promise.all([w.slice(0, half), w.slice(-half)].map(part => search(part.join(' '))));
        // Take turns, so both halves get checked.
        const mixed = more[0].flatMap((song, i) => [song, more[1][i]]).concat(more[1].slice(more[0].length)).filter(Boolean);
        songs = merge([...songs, ...mixed]).slice(0, CHECK * 2);
        await checkLyrics(songs);
        ranked = rank(line, songs, lyricsOf);
    }

    // A cover has the right words too. Look up the title: the version Apple lists first is the one people know.
    const best = ranked[0];
    if (best && (best.match ?? 0) > 0.5) {
        const title = simple(best.title);
        const versions = merge(await search(title, 15)).filter(s => simple(s.title) === title && !isCover(s)).slice(0, 2);
        await checkLyrics(versions);
        const original = versions.find(s => (lineScore(line, lyricsOf(s) || '') || 0) >= best.match - 0.15);
        if (original) ranked = [{ ...original, match: lineScore(line, lyricsOf(original)) }, ...ranked.filter(s => songKey(s) !== songKey(original))];
    }
    return ranked;
}
