// Pure search logic: no DOM, so it can run in the browser or under `node --test`.

// The source list has repeats; keep the first copy of each song.
export function dedupe(list) {
    const seen = new Set();
    return list.filter(song => {
        const key = `${song.title}|${song.artist}`.toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
}

// Lowercase, drop punctuation, and treat "believin'" and "believing" as the same word.
export function words(text) {
    return String(text)
        .toLowerCase()
        .replace(/[’']/g, '')
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter(Boolean)
        .map(w => w.replace(/ing$/, 'in'));
}

// Score one song against a lyric query (already split into words).
export function lyricScore(song, query) {
    const haystack = new Set(words(`${song.title} ${song.lyrics} ${song.artist}`));
    const hits = query.filter(w => haystack.has(w)).length;
    const inTitle = words(song.title).join(' ').includes(query.join(' '));
    return hits / query.length + (inTitle ? 1 : 0);
}

export function searchLyrics(songs, raw) {
    const query = words(raw);
    if (!query.length) return [];
    return songs
        .map(song => ({ song, score: lyricScore(song, query) }))
        .filter(r => r.score >= 0.6)
        .sort((a, b) => b.score - a.score)
        .map(r => r.song);
}

export function descriptionScore(song, query) {
    const fields = [
        [song.description, 3],
        [song.tags.join(' '), 2],
        [song.genre, 2],
        [String(song.year), 2],
        [`${song.title} ${song.artist}`, 1],
    ].map(([text, weight]) => [new Set(words(text)), weight]);
    const decade = `${String(song.year).slice(2, 3)}0s`;
    let score = 0;
    for (const w of query) {
        for (const [set, weight] of fields) if (set.has(w)) score += weight;
        if (w === decade || w === `${String(song.year).slice(0, 3)}0s`) score += 2;
    }
    return score;
}

export function searchDescription(songs, raw) {
    const query = words(raw).filter(w => w.length > 2);
    if (!query.length) return [];
    return songs
        .map(song => ({ song, score: descriptionScore(song, query) }))
        .filter(r => r.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 9)
        .map(r => r.song);
}
