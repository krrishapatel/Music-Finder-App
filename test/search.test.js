import { test } from 'node:test';
import assert from 'node:assert/strict';
import { songsDatabase } from '../src/songs.js';
import { dedupe, words, lyricScore, searchLyrics, searchDescription } from '../src/search.js';

const songs = dedupe(songsDatabase);
const titles = results => results.map(s => s.title);

test('words lowercases, strips punctuation and folds -ing into -in', () => {
    assert.deepEqual(words("Don't Stop Believing!"), ['dont', 'stop', 'believin']);
    assert.deepEqual(words("believin'"), ['believin']);
    assert.deepEqual(words('  Is this the real-life?  '), ['is', 'this', 'the', 'real', 'life']);
    assert.deepEqual(words('...'), []);
});

test('dedupe keeps the first copy of each title and artist', () => {
    const list = [
        { id: 1, title: 'A', artist: 'X' },
        { id: 2, title: 'a', artist: 'x' },
        { id: 3, title: 'A', artist: 'Y' },
    ];
    assert.deepEqual(dedupe(list).map(s => s.id), [1, 3]);
    assert.equal(songs.length, new Set(songs.map(s => `${s.title}|${s.artist}`.toLowerCase())).size);
});

test('lyricScore is the share of query words found, plus 1 for a title match', () => {
    const song = { title: 'Yellow', artist: 'Coldplay', lyrics: 'Look at the stars, look how they shine for you.' };
    assert.equal(lyricScore(song, words('look at the stars')), 1);
    assert.equal(lyricScore(song, words('look at the moon')), 0.75);
    assert.equal(lyricScore(song, words('yellow')), 2);
});

test('lyric search finds songs from a remembered line', () => {
    assert.equal(searchLyrics(songs, 'is this the real life')[0].title, 'Bohemian Rhapsody');
    assert.equal(searchLyrics(songs, "don't stop believing")[0].title, "Don't Stop Believin'");
    assert.equal(searchLyrics(songs, 'small town girl living in a lonely world')[0].title, "Don't Stop Believin'");
});

test('lyric search ranks a title match above a lyric-only match', () => {
    const list = [
        { id: 1, title: 'Other', artist: 'B', lyrics: 'hello there my friend' },
        { id: 2, title: 'Hello', artist: 'A', lyrics: 'it is me' },
    ];
    assert.deepEqual(searchLyrics(list, 'hello').map(s => s.id), [2, 1]);
});

test('lyric search drops weak matches and empty queries', () => {
    assert.deepEqual(searchLyrics(songs, 'zzqx vrrp blorf'), []);
    assert.deepEqual(searchLyrics(songs, '   '), []);
    assert.deepEqual(searchLyrics(songs, '?!'), []);
});

test('description search weights description, tags and decade', () => {
    const results = searchDescription(songs, '80s rock anthem');
    assert.ok(results.length > 0 && results.length <= 9);
    assert.ok(titles(results).includes("Don't Stop Believin'"));
    for (const s of results.slice(0, 3)) assert.ok(s.year >= 1980 && s.year < 1990 || /rock/i.test(s.genre));
});

test('description search ignores words of two letters or fewer', () => {
    assert.deepEqual(searchDescription(songs, 'a an of'), []);
});
