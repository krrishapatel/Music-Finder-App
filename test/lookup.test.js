import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findByLine, lineScore, merge, rank } from '../src/lookup.js';

test('lineScore is 1 for the exact line and drops a little for a wrong word', () => {
    const lyrics = 'something before\nthe quiet river runs past my old front door\nsomething after';
    assert.equal(lineScore('river runs past my old', lyrics), 1);
    assert.ok(lineScore('river ran past my old', lyrics) > 0.6);
    assert.ok(lineScore('completely different words here', lyrics) < 0.3);
});

test('merge counts copies of the same song', () => {
    const songs = merge([{ title: 'Home', artist: 'A' }, { title: 'Home (Remastered)', artist: 'A' }, { title: 'Home', artist: 'B' }]);
    assert.deepEqual(songs.map(s => [s.artist, s.copies]), [['A', 2], ['B', 1]]);
});

test('the song with the line beats the song named after it', () => {
    const songs = [{ title: 'River Runs', artist: 'A', copies: 1 }, { title: 'Front Door', artist: 'B', copies: 1 }];
    const lyrics = { A: 'la la la', B: 'the river runs past my door' };
    assert.equal(rank('river runs past my door', songs, s => lyrics[s.artist])[0].artist, 'B');
});

test('findByLine prefers the known version over a cover and survives lyrics being down', async t => {
    const song = (trackName, artistName) => ({ trackName, artistName, releaseDate: '2001-01-01' });
    const reply = data => ({ ok: true, json: async () => data });
    let lyricsUp = true;
    t.mock.method(globalThis, 'fetch', async url => {
        const u = new URL(url), q = u.searchParams;
        if (u.host === 'itunes.apple.com') return reply({ results: q.get('term') === 'front door' ? [song('Front Door', 'Known Band')] : [song('River', 'X'), song('Front Door', 'Cover Singer')] });
        if (!lyricsUp) return { ok: false, status: 429 };
        return reply([{ plainLyrics: q.get('track_name') === 'Front Door' ? 'the river runs past my door' : 'la la' }]);
    });
    assert.equal((await findByLine('river runs past my door'))[0].artist, 'Known Band');
    lyricsUp = false;
    assert.ok((await findByLine('something else')).length > 0);
});
