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

// Edit distance between two words, where an insertion, deletion, substitution
// or swap of two neighbouring letters ("twinkel" for "twinkle") each cost 1.
// Gives up early once it is past `max`.
export function editDistance(a, b, max = Infinity) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    const rows = [Array.from({ length: b.length + 1 }, (_, j) => j)];
    for (let i = 1; i <= a.length; i++) {
        const row = [i];
        let rowMin = i;
        for (let j = 1; j <= b.length; j++) {
            const cost = a[i - 1] === b[j - 1] ? 0 : 1;
            row[j] = Math.min(rows[i - 1][j] + 1, row[j - 1] + 1, rows[i - 1][j - 1] + cost);
            if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
                row[j] = Math.min(row[j], rows[i - 2][j - 2] + 1);
            }
            rowMin = Math.min(rowMin, row[j]);
        }
        if (rowMin > max) return max + 1;
        rows.push(row);
    }
    return rows[a.length][b.length];
}

// How many typos a word can have and still count. Short words must be exact,
// or "want" would match "cant" and every song would score.
export function allowedTypos(word) {
    if (word.length <= 4) return 0;
    if (word.length <= 7) return 1;
    return 2;
}

// A fuzzy hit is worth less than an exact one, so exact lines still rank first.
export const FUZZY_WEIGHT = 0.8;

// 1 for an exact word, FUZZY_WEIGHT for a close misspelling, 0 otherwise.
export function wordMatch(word, haystack) {
    if (haystack.has(word)) return 1;
    const max = allowedTypos(word);
    if (!max) return 0;
    // People rarely get the first letter wrong, and requiring it keeps
    // unrelated words from matching.
    for (const candidate of haystack) {
        if (candidate[0] === word[0] && candidate.length > 3 && editDistance(word, candidate, max) <= max) {
            return FUZZY_WEIGHT;
        }
    }
    return 0;
}

// Score one song against a lyric query (already split into words).
export function lyricScore(song, query) {
    const haystack = new Set(words(`${song.title} ${song.lyrics} ${song.artist}`));
    const hits = query.reduce((sum, w) => sum + wordMatch(w, haystack), 0);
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
