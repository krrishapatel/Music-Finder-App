import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hindiWords, isHindi } from '../src/hindi.js';
import { lineScore } from '../src/lookup.js';
import { codes, findLine as search, indexSongs, isClear, unpackCodes } from '../src/lines.js';

const findLine = (songs, line) => search(indexSongs(songs, songs.map(s => [...s.codes])), line);
const song = (title, text, hindi) => ({ title, artist: 'A', codes: new Set(codes(text, hindi)) });

test('Hindi words match across scripts and spellings', () => {
    const want = hindiWords('क्योंकि प्यार ज़िंदगी में');
    assert.deepEqual(hindiWords('kyonki pyar jindagi mein'), hindiWords('kyunki pyaar zindagi me'));
    assert.deepEqual(hindiWords('kyunki pyaar zindagi mein'), want);
    assert.equal(lineScore('chai bahut garam hai aaj', 'आज\nचाय बहुत गरम है आज'), 1);
});

test('a two-word title is enough', () => {
    const songs = [song('Kitchen Floor', 'sweep the kitchen floor'), song('Tea', 'the kettle on the kitchen floor')];
    const found = findLine(songs, 'kitchen floor');
    assert.equal(found[0].title, 'Kitchen Floor');
    assert.ok(isClear(found));
    assert.deepEqual(hindiWords('छैंया'), hindiWords('chaiyya'));
});

test('isHindi tells the two apart', () => {
    assert.ok(isHindi('meri chai thandi hai'));
    assert.ok(isHindi('चाय'));
    assert.ok(!isHindi('the tea is getting cold again'));
});


test('findLine puts the song with the line first, even with a wrong word', () => {
    const songs = [song('Tea', 'the kettle sings above the quiet kitchen floor'), song('Rain', 'the rain is on the kitchen window'), song('Road', 'a road that never ends')];
    const found = findLine(songs, 'kettle sings above a quiet kitchen floor');
    assert.equal(found[0].title, 'Tea');
    assert.ok(isClear(findLine(songs, 'kettle sings above the quiet kitchen')));
    assert.deepEqual(findLine(songs, 'completely unrelated words over here'), []);
});

test('unpackCodes reads what the builder writes', () => {
    const c = codes('one two three four'), b = Buffer.alloc(2 + c.length * 2);
    b.writeUInt16LE(c.length); c.forEach((x, i) => b.writeUInt16LE(x, 2 + i * 2));
    const { songs, from, list } = unpackCodes(b, [['T', 'A']]);
    assert.equal(songs[0].title, 'T');
    assert.ok(c.every(x => list[from[x]] === 0 && from[x + 1] === from[x] + 1));
    assert.equal(list.length, c.length);
});

test('the title settles a short line, and fame settles a shared one', () => {
    const text = 'the quiet kitchen floor and the cold cold rain';
    const songs = [song('Something Else', text), song('Cold Rain', text), { ...song('Well Known', text), fame: 0.8 },
        ...Array.from({ length: 60 }, (_, i) => song(`Other ${i}`, `number ${i} walks along the quiet road`))];
    assert.equal(findLine(songs, 'and the cold cold rain')[0].title, 'Cold Rain');
    const shared = findLine(songs, 'the quiet kitchen floor');
    assert.equal(shared[0].title, 'Well Known');
    assert.ok(!isClear(shared));
});
