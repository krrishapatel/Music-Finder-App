// Song Stuck in My Head: the page. Wires the inputs, the singing button and
// the result cards to the search in search.js.

import { words, searchLyrics, searchDescription } from './search.js';
import { fetchPreviewUrl, youtubeSearchUrl } from './api.js';
import { apple, findByLine, songKey } from './lookup.js';
import { isClear, nearLines } from './lines.js';
import { inHindiScript } from './hindi.js';
import { isSure, setupHumming } from './hum.js';

const SAVED_KEY = 'ssimh-saved';

function escapeHTML(text) {
    return String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export class SongSearchApp {
    constructor(songs) {
        this.songs = songs;
        this.$ = id => document.getElementById(id);
        this.lyricsInput = this.$('lyrics-input');
        this.descriptionInput = this.$('description-input');
        this.resultsSection = this.$('results-section');
        this.resultsTitle = this.resultsSection.querySelector('h2');
        this.resultsContainer = this.$('results-container');

        this.audio = new Audio();
        this.playingId = null;
        this.previewCache = new Map();
        this.saved = new Set(JSON.parse(localStorage.getItem(SAVED_KEY) || '[]'));

        // Songs found online get ids after the ones in the list.
        this.found = new Map();
        this.search = 0;

        this.bindSearch(this.lyricsInput, this.$('lyrics-search-btn'), () => this.searchLyrics(this.lyricsInput.value));
        this.bindSearch(this.descriptionInput, this.$('description-search-btn'), () => this.searchDescription(this.descriptionInput.value));
        setupHumming({
            start: this.$('start-hum-btn'), stop: this.$('stop-hum-btn'), status: this.$('hum-status'), text: this.$('hum-text'), language: this.$('sing-language'),
            onHeard: (words, tune) => this.searchSung(words, tune),
        });

        // One listener for every Play / Save / Share button in the results.
        this.resultsContainer.addEventListener('click', event => {
            const btn = event.target.closest('button[data-action]');
            if (!btn) return;
            const id = Number(btn.dataset.id), song = this.songs.find(s => s.id === id) || this.found.get(id);
            if (song) this[btn.dataset.action](song, btn);
        });

        this.audio.addEventListener('ended', () => this.setPlaying(null));
    }

    bindSearch(input, button, run) {
        button.addEventListener('click', run);
        input.addEventListener('keydown', event => {
            if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                run();
            }
        });
    }

    // ---------- searching ----------

    async searchLyrics(raw) {
        if (!words(raw).length && !inHindiScript(raw)) return this.lyricsInput.focus();
        const label = `“${raw.trim()}”`, mine = ++this.search;
        this.show([], label, 'searching…');
        const local = searchLyrics(this.songs, raw);
        try {
            // Apple's order first, then a better one once the lyrics are checked.
            const songs = await findByLine(raw, early => { if (mine === this.search) this.show(this.remember(early), label, 'checking the lyrics…'); });
            if (mine !== this.search) return;
            const best = songs[0]?.match ?? 0;
            this.show(this.remember(songs.filter((s, i) => i === 0 || s.match === null || s.match > best * 0.8).slice(0, 3)), label);
        } catch (e) {
            // The online search is down or busy, so use the list that ships with the page.
            if (mine !== this.search) return;
            if (local.length) this.show(local, label);
            else this.show([], label, 'The song search is busy. Wait a minute and try again.');
        }
    }

    // Give songs found online an id, and use our own notes when it's one from the list.
    remember(songs) {
        return songs.map(song => {
            const key = songKey(song), own = this.songs.find(s => songKey(s) === key);
            if (own) { if (song.preview) this.previewCache.set(own.id, song.preview); return own; }
            let id = [...this.found].find(([, s]) => songKey(s) === key)?.[0];
            if (!id) { id = 100000 + this.found.size; this.found.set(id, { ...song, id }); }
            if (song.preview) this.previewCache.set(id, song.preview);
            return this.found.get(id);
        });
    }

    // Words first, then the tune, and an honest "not sure" when neither is close.
    // Returns the message for the card.
    async searchSung(all, tune) {
        const mine = ++this.search, count = text => text.split(/\s+/).filter(Boolean).length;
        // The language that was really sung is the one whose words belong to a song.
        const heard = (await Promise.all(all.filter(text => count(text) >= 2).map(async text => {
            const near = await nearLines(text);
            return { text, near, score: near.length ? near[0].share * near[0].hits + (isClear(near) ? 5 : 0) : 0 };
        }))).sort((a, b) => b.score - a.score || count(b.text) - count(a.text));
        if (mine !== this.search) return '';
        let busy = false;
        for (const { text, near } of heard) {
            this.show([], `“${text}”`, 'searching…');
            const songs = isClear(near) ? near.map(s => ({ ...s, match: s.share })) : await findByLine(text).catch(() => { busy = true; return []; });
            if (mine !== this.search) return '';
            const best = songs[0]?.match ?? 0;
            if (isClear(near) || (best >= 0.5 && best * count(text) >= 3)) {
                this.lyricsInput.value = text;
                const same = songs.filter(s => (s.match ?? 0) > best * 0.9);
                this.show(this.remember(isClear(near) ? songs.slice(0, 1) : same.slice(0, 3)), `“${text}”`);
                return same.length > 1 && !isClear(near) ? `heard “${text}”. A few songs have those words, so sing a bit more.` : `heard “${text}”. Not it? Fix the words under Lyrics.`;
            }
        }
        const found = await tune;
        if (mine !== this.search) return '';
        if (found instanceof Error) return found.message;
        if (found && isSure(found)) {
            this.showHummed(found.filter(f => f.cost < found[0].cost * 1.2).slice(0, 3));
            return 'Not it? Try again and sing the words.';
        }
        if (busy) {
            this.show([], '', 'The song search is busy');
            return 'Wait a minute, then try again.';
        }
        if (heard.length) this.lyricsInput.value = heard[0].text;
        this.notSure(heard[0]?.text || '');
        return found ? 'Try again with a line you know the words to.' : 'That was too short or too quiet. Try about 10 seconds.';
    }

    // Guessing six random songs helps nobody.
    notSure(heard) {
        this.show([], '', 'Not sure about that one');
        this.resultsContainer.innerHTML = `
            <div class="song-result empty-result">
                <p>${heard ? `I heard “${escapeHTML(heard)}”. If that’s wrong, fix it under Lyrics and search again.` : 'The tune isn’t close enough to any song I know. Sing the words if you remember some, or type them under Lyrics.'}</p>
            </div>`;
    }

    // Tidy each name ("Jackson Michael") and get its preview from Apple.
    async showHummed(songs) {
        const label = 'your hum', mine = ++this.search;
        const plain = songs.map(s => ({ title: s.title, artist: s.artist, album: '', year: '', genre: '' }));
        this.show(this.remember(plain), label, 'closest tunes');
        const same = (a, b) => words(a).filter(w => words(b).includes(w)).length > 0;
        const full = await Promise.all(plain.map(async (s, i) => {
            if (i > 2) return s;
            try { return (await apple(`${s.title} ${s.artist}`, 5)).find(r => same(r.artist, s.artist) && same(r.title, s.title)) || s; } catch (e) { return s; }
        }));
        if (mine === this.search) this.show(this.remember(full), label, 'closest tunes', false);
    }

    searchDescription(raw) {
        if (!words(raw).some(w => w.length > 2)) return this.descriptionInput.focus();
        this.search++;
        this.show(searchDescription(this.songs, raw), `“${raw.trim()}”`);
    }

    show(results, label, note = '', scroll = true) {
        this.resultsContainer.innerHTML = '';
        this.resultsSection.classList.remove('hidden');

        if (!results.length && note) {
            this.resultsTitle.textContent = note;
        } else if (!results.length) {
            this.resultsTitle.textContent = `nothing for ${label}`;
            this.resultsContainer.innerHTML = `
                <div class="song-result empty-result">
                    <p>Nothing matched that. Try a different line, or hum the tune.</p>
                </div>`;
        } else {
            this.resultsTitle.textContent = `${results.length} ${results.length === 1 ? 'match' : 'matches'} for ${label}${note ? `, ${note}` : ''}`;
            this.resultsContainer.innerHTML = results.map(song => this.card(song)).join('');
        }

        if (scroll) this.resultsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    card(song) {
        const firstLine = song.lyrics?.split('.')[0], tags = [song.year, song.genre, song.album].filter(Boolean);
        const saved = this.saved.has(song.id);
        return `
            <div class="song-result">
                <h3 class="song-title">${escapeHTML(song.title)}</h3>
                <p class="song-artist">by ${escapeHTML(song.artist)}</p>
                <div class="song-info">
                    ${tags.map(t => `<span class="song-tag">${escapeHTML(t)}</span>`).join('')}
                </div>
                ${firstLine ? `<div class="song-lyrics">“${escapeHTML(firstLine)}…”</div>` : ''}
                ${song.description ? `<div class="song-description"><small>${escapeHTML(song.description)}</small></div>` : ''}
                <div class="song-actions">
                    <button class="action-btn play-btn${this.playingId === song.id ? ' is-playing' : ''}" data-action="play" data-id="${song.id}">${this.playingId === song.id ? 'Pause' : 'Play'}</button>
                    <button class="action-btn${saved ? ' is-saved' : ''}" data-action="save" data-id="${song.id}">${saved ? 'Saved' : 'Save'}</button>
                    <button class="action-btn" data-action="share" data-id="${song.id}">Share</button>
                </div>
            </div>`;
    }

    // ---------- singing ----------

    // ---------- song actions ----------

    async play(song, btn) {
        if (this.playingId === song.id) {
            this.audio.pause();
            return this.setPlaying(null);
        }

        btn.textContent = 'Loading…';
        let url = this.previewCache.get(song.id);
        if (url === undefined) {
            url = await fetchPreviewUrl(song);
            this.previewCache.set(song.id, url);
        }

        if (!url) {
            btn.textContent = 'Play';
            window.open(youtubeSearchUrl(song), '_blank', 'noopener');
            return;
        }

        this.audio.src = url;
        this.audio.play();
        this.setPlaying(song.id);
    }

    setPlaying(id) {
        this.playingId = id;
        this.resultsContainer.querySelectorAll('.play-btn').forEach(b => {
            const on = Number(b.dataset.id) === id;
            b.textContent = on ? 'Pause' : 'Play';
            b.classList.toggle('is-playing', on);
        });
    }

    save(song, btn) {
        if (this.saved.has(song.id)) this.saved.delete(song.id);
        else this.saved.add(song.id);
        localStorage.setItem(SAVED_KEY, JSON.stringify([...this.saved]));
        const on = this.saved.has(song.id);
        btn.textContent = on ? 'Saved' : 'Save';
        btn.classList.toggle('is-saved', on);
    }

    async share(song, btn) {
        const text = `${song.title} by ${song.artist}`;
        try {
            if (navigator.share) await navigator.share({ title: text, text, url: location.href });
            else {
                await navigator.clipboard.writeText(`${text} (${location.href})`);
                btn.textContent = 'Copied';
                setTimeout(() => (btn.textContent = 'Share'), 1500);
            }
        } catch (e) { /* share sheet closed */ }
    }
}
