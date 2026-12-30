// Finds a song from any line in it. Apple's free music search knows the words to
// millions of songs, but often puts a song with those words in its title first. So
// the top results are checked against their real lyrics (from LRCLIB) and the one
// that actually has the line moves up.

import { words } from './search.js';
import { hindiWords, inHindiScript, isHindi } from './hindi.js';
import { isClear, nearLines } from './lines.js';

const bare = text => text.replace(/[([].*/, '').replace(/ - .*/, '').trim();
const simple = text => (inHindiScript(text) ? hindiWords : words)(bare(text)).join(' ');
const lead = artist => artist.split(/, | & | feat| ft\./)[0];
export const songKey = song => `${simple(song.title)}|${simple(lead(song.artist))}`;

// How much of the line the lyrics hold, in order: 1 when it is there word for word.
export function lineScore(line, lyrics) {
    const text = Array.isArray(line) ? line.join(' ') : line;
    // Hindi is compared by sound, since its spelling in English letters varies.
    const split = isHindi(text) || inHindiScript(lyrics) ? hindiWords : words, q = split(text), t = split(lyrics);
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
    return songs
        .map((song, i) => {
            const lyrics = lyricsOf(song), match = lyrics ? lineScore(line, lyrics) : null;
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

export async function apple(term, limit = 25, country = 'US') {
    const url = `https://itunes.apple.com/search?${new URLSearchParams({ media: 'music', entity: 'song', limit, term, country })}`;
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
async function fetchLyrics(song, hindi) {
    const key = songKey(song);
    if (!known.has(key)) {
        try {
            const ask = about => getJSON(`https://lrclib.net/api/search?${new URLSearchParams(about)}`, 5000);
            let found = await ask({ track_name: bare(song.title), artist_name: lead(song.artist) });
            // Film songs are filed under the singer, the composer or the actor, so try the title alone.
            if (hindi && !found.some(f => f.plainLyrics)) found = await ask({ track_name: bare(song.title) });
            known.set(key, found.find(f => f.plainLyrics)?.plainLyrics || '');
        } catch { return ''; }
    }
    return known.get(key);
}

// Covers have the right words but are rarely the song you're after.
const isCover = song => /glee cast|kidz bop|karaoke|tribute|cover|nightcore|lullab|made famous|in the style of|piano version|instrumental|remix|mashup|lo-?fi|slowed|reverb|sped up|\b8d\b|flip\b|trending version/i.test(`${song.title} ${song.artist}`);

export const CHECK = 8;

const checkLyrics = (songs, hindi) => Promise.all(songs.map(song => turn(() => fetchLyrics(song, hindi))));
const search = (term, limit) => apple(term, limit).catch(() => []);

// Which bits of a line to try when the whole thing finds nothing.
function pieces(w) {
    if (w.length < 5) return [];
    if (w.length <= 12) { const half = Math.ceil(w.length / 2); return [w.slice(0, half), w.slice(-half)]; }
    // A long stretch of singing: three pieces, from the start, middle and end.
    const mid = (w.length - 7) >> 1;
    return [w.slice(0, 7), w.slice(mid, mid + 7), w.slice(-7)];
}

// Calls `show` with Apple's order right away, then returns a better order once the lyrics are checked.
export async function findByLine(line, show) {
    const lyricsOf = song => known.get(songKey(song)), w = line.trim().split(/\s+/);
    const typed = isHindi(line), near = await nearLines(line), ours = near.map(s => ({ ...s, match: s.share }));
    if (isClear(near)) return ours.slice(0, 1);
    if (near.length) show?.(near.slice(0, 3));

    const online = await apple(line).catch(e => { if (near.length) return []; throw e; });
    const hindi = typed || online.slice(0, CHECK).some(s => /bollywood|indian|hindi|punjabi/i.test(s.genre));
    let songs = merge(online).slice(0, CHECK);
    if (songs.length && !near.length) show?.(songs);
    await checkLyrics(songs, hindi);
    let ranked = rank(line, songs, lyricsOf);

    // Nothing really has the line? One wrong word can throw the search off, so try pieces of it.
    if ((ranked[0]?.match ?? 0) < 0.8 && w.length >= 5) {
        const more = await Promise.all(pieces(w).map(part => search(part.join(' '))));
        // Take turns, so every piece gets checked.
        const mixed = Array.from({ length: 25 }, (_, i) => more.map(m => m[i])).flat().filter(Boolean);
        songs = merge([...songs, ...mixed]).slice(0, CHECK * 2);
        await checkLyrics(songs, hindi);
        ranked = rank(line, songs, lyricsOf);
    }
    if (ours.length && ours[0].share > (ranked[0]?.match ?? 0) - 0.1) {
        const have = new Set(ours.map(songKey));
        return [...ours, ...ranked.filter(s => !have.has(songKey(s)))];
    }

    // A cover has the right words too. Look up the title: the version Apple lists first is the one people know.
    const best = ranked[0];
    if (best && (best.match ?? 0) > 0.5) {
        const title = simple(best.title);
        const versions = merge(await search(title, 15)).filter(s => simple(s.title) === title && !isCover(s)).slice(0, 2);
        await checkLyrics(versions, hindi);
        const original = versions.find(s => (lineScore(line, lyricsOf(s) || '') || 0) >= best.match - 0.15);
        if (original) ranked = [{ ...original, match: lineScore(line, lyricsOf(original)) }, ...ranked.filter(s => songKey(s) !== songKey(original))];
    }
    return ranked;
}
