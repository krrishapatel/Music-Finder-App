import { test } from 'node:test';
import assert from 'node:assert/strict';
import { songsDatabase } from '../src/songs.js';
import { dedupe, editDistance, allowedTypos, wordMatch, searchLyrics, FUZZY_WEIGHT } from '../src/search.js';

const songs = dedupe(songsDatabase);
const top = query => searchLyrics(songs, query)[0]?.title;

test('editDistance counts edits, swaps as one, and stops early past the limit', () => {
    assert.equal(editDistance('kitten', 'sitting'), 3);
    assert.equal(editDistance('twinkel', 'twinkle'), 1);
    assert.equal(editDistance('stars', 'stars'), 0);
    assert.equal(editDistance('', 'abc'), 3);
    assert.equal(editDistance('landslide', 'lanslide'), 1);
    assert.equal(editDistance('a', 'abcdefgh', 2), 3);
});

test('short words get no typo allowance, longer words get more', () => {
    assert.equal(allowedTypos('the'), 0);
    assert.equal(allowedTypos('want'), 0);
    assert.equal(allowedTypos('stars'), 1);
    assert.equal(allowedTypos('landslide'), 2);
});

test('wordMatch scores exact, fuzzy and missing words', () => {
    const haystack = new Set(['caught', 'in', 'a', 'landslide', 'she']);
    assert.equal(wordMatch('landslide', haystack), 1);
    assert.equal(wordMatch('lanslide', haystack), FUZZY_WEIGHT);
    assert.equal(wordMatch('the', haystack), 0);
    assert.equal(wordMatch('volcano', haystack), 0);
    assert.equal(wordMatch('kaught', haystack), 0); // first letter must match
});

test('misspelled lyrics still find the song', () => {
    assert.equal(top('is this the real lief jsut fantsy'), 'Bohemian Rhapsody');
    assert.equal(top('caught in a lanslide no escpe from realty'), 'Bohemian Rhapsody');
    assert.equal(top('small town gril livin in a lonley wrold'), "Don't Stop Believin'");
    assert.equal(top('twinkel twinkel litle star'), 'Twinkle Twinkle Little Star');
});

test('an exact line still ranks above a misspelled match', () => {
    const list = [
        { id: 1, title: 'Typo', artist: 'B', lyrics: 'look at the starz' },
        { id: 2, title: 'Exact', artist: 'A', lyrics: 'look at the stars' },
    ];
    assert.deepEqual(searchLyrics(list, 'look at the stars').map(s => s.id), [2, 1]);
});

test('fuzzy matching does not pull in unrelated songs', () => {
    assert.deepEqual(searchLyrics(songs, 'zzqx vrrp blorf'), []);
    // "want" is too short for typos, so it no longer matches "cant".
    assert.equal(searchLyrics(songs, 'i want you')[0].title, 'Billie Jean');
});
