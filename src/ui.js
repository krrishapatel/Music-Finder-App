// Song Stuck in My Head: the page. Wires the inputs, the singing button and
// the result cards to the search in search.js.

import { words, searchLyrics, searchDescription } from './search.js';
import { fetchPreviewUrl, youtubeSearchUrl } from './api.js';
import { apple, findByLine, songKey } from './lookup.js';
import { setupHumming } from './hum.js';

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
        this.singStatus = this.$('sing-status');
        this.singText = this.$('sing-text');
        this.startBtn = this.$('start-recording-btn');
        this.stopBtn = this.$('stop-recording-btn');

        this.audio = new Audio();
        this.playingId = null;
        this.previewCache = new Map();
        this.saved = new Set(JSON.parse(localStorage.getItem(SAVED_KEY) || '[]'));

        // Songs found online get ids after the ones in the list.
        this.found = new Map();
        this.search = 0;

        this.bindSearch(this.lyricsInput, this.$('lyrics-search-btn'), () => this.searchLyrics(this.lyricsInput.value));
        this.bindSearch(this.descriptionInput, this.$('description-search-btn'), () => this.searchDescription(this.descriptionInput.value));
        this.setupSinging();
        setupHumming({
            start: this.$('start-hum-btn'), stop: this.$('stop-hum-btn'), status: this.$('hum-status'), text: this.$('hum-text'),
            onFound: songs => this.showHummed(songs),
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
        if (!words(raw).length) return this.lyricsInput.focus();
        const label = `“${raw.trim()}”`, mine = ++this.search;
        this.show([], label, 'searching…');
        const local = searchLyrics(this.songs, raw);
        try {
            // Apple's order first, then a better one once the lyrics are checked.
            const songs = await findByLine(raw, early => { if (mine === this.search) this.show(this.remember(early), label, 'checking the lyrics…'); });
            if (mine !== this.search) return;
            const best = songs[0]?.match ?? 0;
            this.show(this.remember(songs.filter((s, i) => i === 0 || s.match === null || s.match > best - 0.5).slice(0, 6)), label);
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

    setupSinging() {
        const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!Recognition) {
            this.startBtn.disabled = true;
            this.setSingStatus('This browser can’t turn singing into words. Try Chrome or Safari, or type the line instead.');
            return;
        }

        this.recognition = new Recognition();
        this.recognition.lang = 'en-US';
        this.recognition.interimResults = true;
        this.recognition.continuous = true;

        this.recognition.onresult = event => {
            this.heard = Array.from(event.results).map(r => r[0].transcript).join(' ').trim();
            if (this.heard) this.setSingStatus(`hearing “${this.heard}”`, 'listening');
        };
        this.recognition.onerror = event => {
            this.errored = true;
            const msg = event.error === 'not-allowed' || event.error === 'service-not-allowed'
                ? 'Microphone is blocked. Allow it from the icon in the address bar, then try again.'
                : event.error === 'no-speech'
                    ? 'Didn’t catch anything. Sing or say a line a little louder.'
                    : 'Something went wrong listening. Try again.';
            this.setSingStatus(msg);
            this.resetSingButtons();
        };
        this.recognition.onend = () => {
            this.resetSingButtons();
            if (this.errored) return;
            if (this.heard) {
                this.setSingStatus(`heard “${this.heard}”. Sing another line any time.`);
                this.searchLyrics(this.heard);
            } else {
                this.setSingStatus('Didn’t catch any words. No words? Use “Hum it” instead.');
            }
        };

        this.startBtn.addEventListener('click', () => {
            this.heard = '';
            this.errored = false;
            this.startBtn.disabled = true;
            this.stopBtn.disabled = false;
            this.setSingStatus('listening… sing or say a line', 'listening');
            try { this.recognition.start(); } catch (e) { /* already running */ }
        });
        this.stopBtn.addEventListener('click', () => {
            this.stopBtn.disabled = true;
            this.recognition.stop();
        });
    }

    setSingStatus(text, state = '') {
        this.singText.textContent = text;
        this.singStatus.classList.toggle('is-listening', state === 'listening');
    }

    resetSingButtons() {
        this.startBtn.disabled = false;
        this.stopBtn.disabled = true;
    }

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
